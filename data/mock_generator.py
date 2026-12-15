"""WP-1: Wind Power Engineering Technical Preparation Demo Dataset Generator.

Generates 5 realistic parallel wind power projects (>= 65 WBS task nodes) and
8 department resource pools with Bladed/Sesam compute limits, strictly validated
against shared/schemas.py.
"""

from __future__ import annotations

import json
import sys
from pathlib import Path
from typing import Dict, List

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from shared.schemas import ProjectInfo, ResourceCapacity, TaskMode, TaskNode


def build_resources() -> List[ResourceCapacity]:
    return [
        ResourceCapacity(
            department="风能",
            regular_hours_per_day=16.0,
            max_overtime_hours_per_day=8.0,
            max_compute_cores=128,
            hourly_overtime_cost_wan=0.18,
        ),
        ResourceCapacity(
            department="塔架",
            regular_hours_per_day=24.0,
            max_overtime_hours_per_day=8.0,
            max_compute_cores=64,
            hourly_overtime_cost_wan=0.15,
        ),
        ResourceCapacity(
            department="机械",
            regular_hours_per_day=24.0,
            max_overtime_hours_per_day=8.0,
            max_compute_cores=0,
            hourly_overtime_cost_wan=0.14,
        ),
        ResourceCapacity(
            department="叶片",
            regular_hours_per_day=20.0,
            max_overtime_hours_per_day=8.0,
            max_compute_cores=0,
            hourly_overtime_cost_wan=0.15,
        ),
        ResourceCapacity(
            department="控制",
            regular_hours_per_day=24.0,
            max_overtime_hours_per_day=8.0,
            max_compute_cores=0,
            hourly_overtime_cost_wan=0.14,
        ),
        ResourceCapacity(
            department="电气",
            regular_hours_per_day=24.0,
            max_overtime_hours_per_day=8.0,
            max_compute_cores=0,
            hourly_overtime_cost_wan=0.14,
        ),
        ResourceCapacity(
            department="智慧",
            regular_hours_per_day=16.0,
            max_overtime_hours_per_day=8.0,
            max_compute_cores=0,
            hourly_overtime_cost_wan=0.14,
        ),
        ResourceCapacity(
            department="工艺",
            regular_hours_per_day=20.0,
            max_overtime_hours_per_day=8.0,
            max_compute_cores=0,
            hourly_overtime_cost_wan=0.12,
        ),
    ]


def build_projects() -> List[ProjectInfo]:
    return [
        ProjectInfo(
            project_id="DF-2026-001",
            project_name="华润内蒙古苏尼特150MW陆上常规项目",
            turbine_platform="DEW-5.0MW",
            tower_type="钢塔",
            turbine_count=30,
            is_overseas=False,
            has_over_contract=False,
            is_what_if_candidate=False,
            importance_weight=2.0,
            contract_value_wan=32000.0,
            daily_penalty_rate=0.0003,
            t0_level1_day=1,
            t0_level2_day=14,
            delivery_deadlines={"叶片": 68, "塔筒": 62, "锚栓": 52, "整机": 78},
        ),
        ProjectInfo(
            project_id="DF-2026-002",
            project_name="华能云南大理100MW高湍流复杂山地项目",
            turbine_platform="DEW-5.0MW",
            tower_type="钢塔",
            turbine_count=20,
            is_overseas=False,
            has_over_contract=False,
            is_what_if_candidate=False,
            importance_weight=3.5,
            contract_value_wan=24000.0,
            daily_penalty_rate=0.0004,
            t0_level1_day=1,
            t0_level2_day=16,
            delivery_deadlines={"叶片": 62, "塔筒": 58, "锚栓": 48, "整机": 72},
        ),
        ProjectInfo(
            project_id="DF-2026-003",
            project_name="国家电投山东菏泽180MW混塔大风场项目",
            turbine_platform="DEW-5.0MW",
            tower_type="混塔",
            turbine_count=36,
            is_overseas=False,
            has_over_contract=False,
            is_what_if_candidate=False,
            importance_weight=4.0,
            contract_value_wan=41000.0,
            daily_penalty_rate=0.0005,
            t0_level1_day=1,
            t0_level2_day=15,
            delivery_deadlines={"叶片": 65, "塔筒": 55, "锚栓": 46, "整机": 74},
        ),
        ProjectInfo(
            project_id="DF-2026-004",
            project_name="三峡福建近海200MW海上风电项目",
            turbine_platform="DEW-10MW-Offshore",
            tower_type="单桩基础",
            turbine_count=20,
            is_overseas=False,
            has_over_contract=True,
            is_what_if_candidate=True,
            importance_weight=5.0,
            contract_value_wan=75000.0,
            daily_penalty_rate=0.0005,
            t0_level1_day=4,
            t0_level2_day=18,
            delivery_deadlines={"叶片": 60, "塔筒": 56, "锚栓": 45, "整机": 70},
        ),
        ProjectInfo(
            project_id="DF-2026-005",
            project_name="乌兹别克斯坦海外风电120MW项目",
            turbine_platform="DEW-5.0MW",
            tower_type="钢塔",
            turbine_count=24,
            is_overseas=True,
            has_over_contract=True,
            is_what_if_candidate=False,
            importance_weight=3.0,
            contract_value_wan=30000.0,
            daily_penalty_rate=0.0004,
            t0_level1_day=2,
            t0_level2_day=15,
            delivery_deadlines={"叶片": 68, "塔筒": 62, "锚栓": 52, "整机": 78},
        ),
    ]


def _make_modes(
    normal_days: int,
    hours_per_day: float,
    cores: int = 0,
    min_days: int = 1,
    parallel_delta: int = 2,
    parallel_cost: float = 4.0,
    expedite_delta: int = 3,
    expedite_cost: float = 8.0,
) -> List[TaskMode]:
    p_days = max(min_days, normal_days - parallel_delta)
    e_days = max(min_days, normal_days - expedite_delta)
    return [
        TaskMode(
            mode_id="normal",
            duration_days=normal_days,
            man_hours_per_day=hours_per_day,
            compute_cores_needed=cores,
            extra_cost_wan=0.0,
        ),
        TaskMode(
            mode_id="parallel",
            duration_days=p_days,
            man_hours_per_day=round(hours_per_day * 1.1, 1),
            compute_cores_needed=cores,
            extra_cost_wan=parallel_cost if p_days < normal_days else 3.0,
        ),
        TaskMode(
            mode_id="expedite",
            duration_days=e_days,
            man_hours_per_day=round(hours_per_day * 1.25, 1),
            compute_cores_needed=max(0, int(cores * 0.75)) if cores > 0 else 0,
            extra_cost_wan=expedite_cost if e_days < normal_days else 6.0,
        ),
    ]


def _build_project_tasks(proj: ProjectInfo) -> List[TaskNode]:
    pid = proj.project_id
    t0 = proj.t0_level1_day

    # Project-specific technical parameters
    is_dali = pid == "DF-2026-002"
    is_heze = pid == "DF-2026-003"
    is_offshore = pid == "DF-2026-004"
    is_uzbek = pid == "DF-2026-005"

    load_days = 12 if is_dali else (11 if is_offshore else 7)
    load_cores = 64 if is_dali else (80 if is_offshore else 48)
    load_hours = 8.0 if (is_dali or is_offshore) else 6.0

    # T01: Level-1 Kickoff & Config Freeze (Frozen zone for active projects starting day 1-3)
    t01_start = t0
    t01_end = t01_start + 3

    # T02: Wind Load Calculation (Bottleneck: 风能)
    t02_start = t01_end
    t02_end = t02_start + load_days

    # T03: Foundation Load & Anchor Bolt BOM (塔架)
    t03_start = t02_end
    t03_dur = 5 if not is_offshore else 7
    t03_end = t03_start + t03_dur

    # T04: Tower Shell Drawing (塔架) — Heze has external input delay (+8d -> day 19)
    t04_ext_day = 19 if is_heze else None
    t04_ext_name = "混塔供应商三维模型" if is_heze else None
    t04_start = max(t03_end, t04_ext_day) if t04_ext_day else t03_end
    t04_dur = 6 if is_heze else (7 if is_offshore else 5)
    t04_end = t04_start + t04_dur

    # T05: Third-Party Load Certification (风能, rigid 15-20 days for Dali/Offshore, 6d internal review for others)
    t05_start = t02_end
    t05_dur = 20 if is_dali else (15 if is_offshore else 6)
    t05_end = t05_start + t05_dur

    # T06: Long-Lead BOM Release (机械)
    t06_preds = [f"{pid}_T05"] if (is_dali or is_offshore) else [f"{pid}_T02"]
    t06_start = t05_end if (is_dali or is_offshore) else t02_end
    t06_dur = 2 if is_dali else 4
    t06_end = t06_start + t06_dur

    # T07: Blade BOM & Aerodynamic Adaptation (叶片)
    t07_start = t02_end
    t07_dur = 6 if is_offshore else 5
    t07_end = t07_start + t07_dur

    # T08: Elevator & Tower Internals Selection (机械 — supply chain/bidding)
    t08_start = t03_end
    t08_dur = 5
    t08_end = t08_start + t08_dur

    # T09: Level-2 Kickoff & Major Components BOM (机械 — Uzbek +5d overseas/over-contract handled by WP-2 rules too)
    t09_start = max(proj.t0_level2_day, t06_end)
    t09_dur = 6
    t09_end = t09_start + t09_dur

    # T10: Control Strategy & Grid Compliance (控制)
    t10_start = t02_end
    t10_dur = 8 if (is_offshore or is_uzbek) else 5
    t10_end = t10_start + t10_dur

    # T11: Electrical Cabinet & Submarine/Grid Interface (电气)
    t11_start = t06_end
    t11_dur = 7 if is_offshore else 5
    t11_end = t11_start + t11_dur

    # T12: Wind Farm Communication Diagram (智慧 — N>30 triggers +7d -> 14d in WP-2 rules)
    t12_ext_day = t0 + 4
    t12_start = max(t01_end, t12_ext_day)
    t12_dur = 7
    t12_end = t12_start + t12_dur

    # T13: Assembly Process & Packaging Plan (工艺)
    t13_start = max(t04_end, t09_end)
    t13_dur = 4
    t13_end = t13_start + t13_dur

    # Baseline due days (T平) tuned so Case 1 is green, Case 2/3/5 exhibit realistic yellow/red deviations
    due_shift = 4 if pid == "DF-2026-001" else (-2 if is_dali else (-3 if is_heze else (-1 if is_offshore else 0)))

    raw_specs = [
        dict(
            idx="T01",
            wbs="S1-一启配置冻结",
            name="一级启动会纪要与技术配置冻结",
            stage="主线-一启",
            dept="机械",
            dep="顺序依赖项",
            preds=[],
            ext_day=None,
            ext_name=None,
            min_days=2,
            lead=0,
            due=t01_end + 1,
            start=t01_start,
            end=t01_end,
            modes=_make_modes(3, 6.0, 0, min_days=2, parallel_delta=1, parallel_cost=3.0, expedite_delta=1, expedite_cost=6.0),
        ),
        dict(
            idx="T02",
            wbs="S2-载荷输出",
            name="风能整机DLC载荷仿真与输出" + ("(气水伺服耦合)" if is_offshore else ("(高湍流复杂山地)" if is_dali else "")),
            stage="主线-一启",
            dept="风能",
            dep="顺序依赖项",
            preds=[f"{pid}_T01"],
            ext_day=None,
            ext_name=None,
            min_days=5 if not is_dali else 8,
            lead=25,
            due=t02_end + (3 if pid == "DF-2026-001" else (-4 if is_dali else (-1 if is_offshore else 1))),
            start=t02_start,
            end=t02_end,
            modes=_make_modes(load_days, load_hours, load_cores, min_days=5 if not is_dali else 8, parallel_delta=2, parallel_cost=4.5, expedite_delta=4, expedite_cost=10.5),
        ),
        dict(
            idx="T03",
            wbs="S2-基础载荷与锚栓BOM",
            name="基础载荷报告与锚栓组件BOM发布",
            stage="主线-基础塔筒",
            dept="塔架",
            dep="顺序依赖项",
            preds=[f"{pid}_T02"],
            ext_day=None,
            ext_name=None,
            min_days=3,
            lead=22,
            due=t03_end + (3 if pid == "DF-2026-001" else due_shift),
            start=t03_start,
            end=t03_end,
            modes=_make_modes(t03_dur, 8.0, 24, min_days=3, parallel_delta=1, parallel_cost=3.5, expedite_delta=2, expedite_cost=7.5),
        ),
        dict(
            idx="T04",
            wbs="S3-混塔筒体图" if is_heze else "S3-塔筒筒体图",
            name="混塔筒体生产图纸发布" if is_heze else ("单桩过渡段生产图纸发布" if is_offshore else "钢塔筒体生产图纸发布"),
            stage="主线-基础塔筒",
            dept="塔架",
            dep="外部触发并行项" if is_heze else "顺序依赖项",
            preds=[f"{pid}_T03"],
            ext_day=t04_ext_day,
            ext_name=t04_ext_name,
            min_days=4,
            lead=30,
            due=18 if is_heze else (t04_end + (4 if pid == "DF-2026-001" else due_shift)),
            start=t04_start,
            end=t04_end,
            modes=_make_modes(t04_dur, 8.0, 24, min_days=4, parallel_delta=1, parallel_cost=4.0, expedite_delta=2, expedite_cost=8.5),
        ),
        dict(
            idx="T05",
            wbs="S2-第三方载荷校核",
            name="第三方认证机构载荷校核" if (is_dali or is_offshore) else "内部载荷复核与归档",
            stage="主线-一启",
            dept="风能",
            dep="顺序依赖项",
            preds=[f"{pid}_T02"],
            ext_day=None,
            ext_name=None,
            min_days=15 if (is_dali or is_offshore) else 4,
            lead=0,
            due=t05_end + (3 if pid == "DF-2026-001" else (-6 if is_dali else (-3 if is_offshore else 2))),
            start=t05_start,
            end=t05_end,
            modes=_make_modes(t05_dur, 4.0, 32 if (is_dali or is_offshore) else 16, min_days=15 if (is_dali or is_offshore) else 4, parallel_delta=2, parallel_cost=5.0, expedite_delta=5, expedite_cost=12.0),
        ),
        dict(
            idx="T06",
            wbs="S2-长周期BOM定版",
            name="主轴承/齿轮箱/发电机长周期BOM定版",
            stage="主线-二启主要BOM",
            dept="机械",
            dep="顺序依赖项",
            preds=t06_preds,
            ext_day=None,
            ext_name=None,
            min_days=2,
            lead=28,
            due=t06_end + (3 if pid == "DF-2026-001" else (-6 if is_dali else due_shift)),
            start=t06_start,
            end=t06_end,
            modes=_make_modes(t06_dur, 6.0, 0, min_days=2, parallel_delta=1, parallel_cost=3.5, expedite_delta=2, expedite_cost=7.0),
        ),
        dict(
            idx="T07",
            wbs="S3-叶片BOM发布",
            name="叶片气动结构适配与BOM发布",
            stage="主线-二启主要BOM",
            dept="叶片",
            dep="顺序依赖项",
            preds=[f"{pid}_T02"],
            ext_day=None,
            ext_name=None,
            min_days=3,
            lead=32,
            due=t07_end + (4 if pid == "DF-2026-001" else due_shift),
            start=t07_start,
            end=t07_end,
            modes=_make_modes(t07_dur, 6.0, 0, min_days=3, parallel_delta=1, parallel_cost=3.5, expedite_delta=2, expedite_cost=7.5),
        ),
        dict(
            idx="T08",
            wbs="S3-电梯附件定标",
            name="塔筒免爬器/电梯及附件接口定标",
            stage="主线-电梯附件",
            dept="机械",
            dep="顺序依赖项",
            preds=[f"{pid}_T03"],
            ext_day=None,
            ext_name=None,
            min_days=3,
            lead=18,
            due=t08_end + (3 if pid == "DF-2026-001" else 0),
            start=t08_start,
            end=t08_end,
            modes=_make_modes(t08_dur, 5.0, 0, min_days=3, parallel_delta=1, parallel_cost=3.0, expedite_delta=2, expedite_cost=6.0),
        ),
        dict(
            idx="T09",
            wbs="S4-二启主要BOM",
            name="二级启动会主要部件BOM发布" + ("(海外防沙尘/超合同专项)" if is_uzbek else ""),
            stage="主线-二启主要BOM",
            dept="机械",
            dep="顺序依赖项",
            preds=[f"{pid}_T06", f"{pid}_T08"],
            ext_day=None,
            ext_name=None,
            min_days=4,
            lead=24,
            due=t09_end + (4 if pid == "DF-2026-001" else (-2 if is_uzbek else due_shift)),
            start=t09_start,
            end=t09_end,
            modes=_make_modes(t09_dur, 8.0, 0, min_days=4, parallel_delta=2, parallel_cost=4.5, expedite_delta=2, expedite_cost=8.5),
        ),
        dict(
            idx="T10",
            wbs="P1-控制策略适配",
            name="控制策略与并网导则仿真适配",
            stage="并行支线",
            dept="控制",
            dep="顺序依赖项",
            preds=[f"{pid}_T02"],
            ext_day=None,
            ext_name=None,
            min_days=3,
            lead=0,
            due=t10_end + (3 if pid == "DF-2026-001" else 0),
            start=t10_start,
            end=t10_end,
            modes=_make_modes(t10_dur, 6.0, 0, min_days=3, parallel_delta=2, parallel_cost=3.5, expedite_delta=3, expedite_cost=7.0),
        ),
        dict(
            idx="T11",
            wbs="P2-电气一次图纸",
            name="电气柜体及海缆/变流接口图纸" if is_offshore else "电气柜体与并网接口图纸",
            stage="并行支线",
            dept="电气",
            dep="顺序依赖项",
            preds=[f"{pid}_T06"],
            ext_day=None,
            ext_name=None,
            min_days=3,
            lead=15,
            due=t11_end + (3 if pid == "DF-2026-001" else 0),
            start=t11_start,
            end=t11_end,
            modes=_make_modes(t11_dur, 6.0, 0, min_days=3, parallel_delta=1, parallel_cost=3.0, expedite_delta=2, expedite_cost=6.5),
        ),
        dict(
            idx="T12",
            wbs="P4-风场通讯图",
            name="风场通讯图初版与SCADA点表",
            stage="并行支线",
            dept="智慧",
            dep="外部触发并行项",
            preds=[f"{pid}_T01"],
            ext_day=t12_ext_day,
            ext_name="光缆路由图",
            min_days=5,
            lead=0,
            due=t12_end + (4 if pid == "DF-2026-001" else (-1 if is_heze else 2)),
            start=t12_start,
            end=t12_end,
            modes=_make_modes(t12_dur, 5.0, 0, min_days=5, parallel_delta=1, parallel_cost=3.0, expedite_delta=2, expedite_cost=6.0),
        ),
        dict(
            idx="T13",
            wbs="P5-工艺总装方案",
            name="机舱总装工艺与发运包装方案",
            stage="并行支线",
            dept="工艺",
            dep="顺序依赖项",
            preds=[f"{pid}_T04", f"{pid}_T09"],
            ext_day=None,
            ext_name=None,
            min_days=2,
            lead=12,
            due=t13_end + (4 if pid == "DF-2026-001" else due_shift),
            start=t13_start,
            end=t13_end,
            modes=_make_modes(t13_dur, 6.0, 0, min_days=2, parallel_delta=1, parallel_cost=3.0, expedite_delta=2, expedite_cost=6.0),
        ),
    ]

    tasks: List[TaskNode] = []
    for sp in raw_specs:
        task_id = f"{pid}_{sp['idx']}"
        tasks.append(
            TaskNode(
                task_id=task_id,
                project_id=pid,
                wbs_code=sp["wbs"],
                task_name=sp["name"],
                stage=sp["stage"],
                department=sp["dept"],
                dependency_type=sp["dep"],
                predecessors=sp["preds"],
                external_input_day=sp["ext_day"],
                external_input_name=sp["ext_name"],
                min_physical_days=sp["min_days"],
                supply_lead_days=sp["lead"],
                baseline_due_day=sp["due"],
                planned_start=sp["start"],
                planned_end=sp["end"],
                is_critical=sp["idx"] in {"T01", "T02", "T03", "T04", "T05", "T06", "T09", "T13"},
                is_frozen=(sp["start"] <= 3) and (not proj.is_what_if_candidate),
                modes=sp["modes"],
            )
        )
    return tasks


def generate_dataset(output_path: Path | None = None) -> Dict:
    projects = build_projects()
    resources = build_resources()
    tasks: List[TaskNode] = []
    for p in projects:
        tasks.extend(_build_project_tasks(p))

    dataset = {
        "projects": [p.model_dump() for p in projects],
        "resources": [r.model_dump() for r in resources],
        "tasks": [t.model_dump() for t in tasks],
    }

    if output_path is None:
        output_path = ROOT / "data" / "wind_demo_dataset.json"
    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_text(json.dumps(dataset, ensure_ascii=False, indent=2), encoding="utf-8")
    return dataset


if __name__ == "__main__":
    data = generate_dataset()
    # Strict Pydantic re-validation check
    projs = [ProjectInfo(**p) for p in data["projects"]]
    res = [ResourceCapacity(**r) for r in data["resources"]]
    tks = [TaskNode(**t) for t in data["tasks"]]
    frozen_cnt = sum(1 for t in tks if t.is_frozen)
    print(
        f"[WP-1 OK] Generated {len(projs)} projects, {len(res)} resources, "
        f"{len(tks)} tasks ({frozen_cnt} frozen)."
    )
