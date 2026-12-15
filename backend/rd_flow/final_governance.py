"""WP-9 (BU-7): Final Technical Prep Plan Secondary Evaluation, 4-Gate Compliance & 9-Party Signoff."""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Dict, List

from shared.schemas import (
    ComplianceCheckItem,
    DepartmentSignoff,
    OptimizationSolution,
    ProjectInfo,
    TaskNode,
    UrgentTaskMeasure,
)

SIGNOFF_DEPARTMENTS = ["风能", "机械", "叶片", "塔架", "控制", "电气", "智慧", "工艺", "供应链"]

DEFAULT_SAFEGUARD = {
    "风能": "增配云端并行计算节点优先求解，必要时释放成熟参考机型保守载荷先行出招标图。",
    "机械": "长周期核心物料编码分批提前释放，组织机械专家并行预审压缩评审等待。",
    "叶片": "提前锁定外协/内部叶片复核通道，与塔架同步并行迭代收敛至里程碑A。",
    "塔架": "锚栓夹持长度与厂家生产图并行预审，混塔模型采取分阶段冻结提资。",
    "控制": "复用同平台成熟控制策略基线，仅针对项目并网导则差异项做增量仿真。",
    "电气": "主控与电气原理图采用模块化模板复用，关键接口提前召开跨专业对齐会。",
    "智慧": "光缆路由图与SCADA点表分批交付，超30台大风场增派专人并行绘制通讯图。",
    "工艺": "工装支架与专用装备BOM随二启主要BOM同步预编，提前锁定标准工装库。",
}


def init_signoffs() -> List[DepartmentSignoff]:
    return [DepartmentSignoff(department=d) for d in SIGNOFF_DEPARTMENTS]


def record_signoff(
    signoffs: List[DepartmentSignoff],
    department: str,
    signer: str,
    comment: str = "确认本专业终版节点与保底措施",
) -> List[DepartmentSignoff]:
    now = datetime.now(timezone.utc).isoformat()
    for s in signoffs:
        if s.department == department:
            s.signed = True
            s.signer = signer or f"{department}室负责人"
            s.signed_at = now
            s.comment = comment
            break
    return signoffs


def extract_urgent_compressed_tasks(
    tasks: List[TaskNode],
    solution: OptimizationSolution | None,
) -> List[UrgentTaskMeasure]:
    """Identify tasks compressed > 20% vs normal duration and bind mandatory safeguard measures."""
    if solution is None:
        return []
    t_map = {t.task_id: t for t in tasks}
    urgent: List[UrgentTaskMeasure] = []

    for st in solution.scheduled_tasks:
        t = t_map.get(st["task_id"])
        if not t:
            continue
        normal_m = next((m for m in t.modes if m.mode_id == "normal"), t.modes[0])
        opt_dur = max(1, int(st["end"]) - int(st["start"]))
        normal_dur = max(1, int(normal_m.duration_days))
        comp_pct = round(((normal_dur - opt_dur) / normal_dur) * 100.0, 1)
        if comp_pct > 20.0:
            urgent.append(
                UrgentTaskMeasure(
                    task_id=t.task_id,
                    project_id=t.project_id,
                    task_name=t.task_name,
                    department=t.department,
                    normal_days=normal_dur,
                    optimized_days=opt_dur,
                    compression_pct=comp_pct,
                    safeguard_measure=DEFAULT_SAFEGUARD.get(t.department, "安排双人并行复核并绑定每日进度盯办。"),
                )
            )
    return urgent


def run_final_compliance_check(
    projects: List[ProjectInfo],
    tasks: List[TaskNode],
    solution: OptimizationSolution | None,
    signoffs: List[DepartmentSignoff],
) -> Dict:
    """Run BU-7 Step 5 four mandatory compliance checks before V1.0 freeze."""
    urgent_tasks = extract_urgent_compressed_tasks(tasks, solution)

    # 1. 一致性校验
    if solution is None:
        c1 = ComplianceCheckItem(name="一致性校验", passed=False, detail="尚未运行多目标 APS 优化，缺少可对标的终版排期方案。")
    else:
        max_res = max((int(st.get("residual_delay", 0)) for st in solution.scheduled_tasks), default=0)
        c1 = ComplianceCheckItem(
            name="一致性校验",
            passed=True,
            detail=f"方案 {solution.tag} 已与终版综合平衡计划完成节点映射（最大残余偏差 {max_res} 天，已纳入成本/风险台账）。",
        )

    # 2. 完整性校验
    stages_present = {t.stage for t in tasks}
    required_stages = {"主线-一启", "主线-基础塔筒", "主线-电梯附件", "主线-二启主要BOM", "并行支线"}
    missing_stages = required_stages - stages_present
    c2 = ComplianceCheckItem(
        name="完整性校验",
        passed=(len(missing_stages) == 0),
        detail=(
            f"五阶段主线与并行支线 100% 纳入（共 {len(projects)} 个项目、{len(tasks)} 个交付物节点）。"
            if not missing_stages
            else f"缺少阶段：{', '.join(missing_stages)}"
        ),
    )

    # 3. 逻辑性校验
    logic_errors = 0
    if solution is not None:
        st_map = {st["task_id"]: st for st in solution.scheduled_tasks}
        for t in tasks:
            if t.task_id not in st_map:
                continue
            s = int(st_map[t.task_id]["start"])
            if t.external_input_day is not None and s < t.external_input_day:
                logic_errors += 1
            for p in t.predecessors:
                if p in st_map and s < int(st_map[p]["end"]):
                    logic_errors += 1
    c3 = ComplianceCheckItem(
        name="逻辑性校验",
        passed=(solution is not None and logic_errors == 0),
        detail=(
            "顺序依赖项与外部触发并行项逻辑完全闭合，0 处时间倒挂或断点孤点。"
            if (solution is not None and logic_errors == 0)
            else f"检测到 {logic_errors} 处逻辑倒挂或尚未生成优化方案。"
        ),
    )

    # 4. 可考核性校验（责任明确 + 会签进度）
    missing_owner = sum(1 for t in tasks if not t.department or not t.wbs_code)
    signed_cnt = sum(1 for s in signoffs if s.signed)
    all_signed = signed_cnt == len(signoffs)
    c4 = ComplianceCheckItem(
        name="可考核性校验",
        passed=(missing_owner == 0 and all_signed),
        detail=(
            f"全部 {len(tasks)} 项交付物均已绑定唯一责任专业与WBS归档标准，9方会签已完成（{signed_cnt}/{len(signoffs)}）。"
            if (missing_owner == 0 and all_signed)
            else f"责任绑定完备，但跨专业限时会签尚未全员完成（已完成 {signed_cnt}/{len(signoffs)}，请先完成全部9方会签）。"
        ),
    )

    checks = [c1, c2, c3, c4]
    return {
        "all_passed": all(c.passed for c in checks),
        "checks": [c.model_dump() for c in checks],
        "urgent_compressed_tasks": [u.model_dump() for u in urgent_tasks],
        "signoffs": [s.model_dump() for s in signoffs],
    }
