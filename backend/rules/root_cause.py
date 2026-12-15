"""WP-2: Upstream Dependency Root-Cause Tracer & Expedite List Generator."""

from __future__ import annotations

from typing import Dict, List, Optional, Tuple

from shared.schemas import DeviationItem, ProjectInfo, ResourceCapacity, TaskNode


def _daily_usage_maps(
    tasks: List[TaskNode],
    resources: List[ResourceCapacity],
    horizon: int = 60,
) -> Tuple[Dict[str, List[float]], Dict[str, List[int]]]:
    dept_hours: Dict[str, List[float]] = {r.department: [0.0] * horizon for r in resources}
    dept_cores: Dict[str, List[int]] = {r.department: [0] * horizon for r in resources}
    for t in tasks:
        normal = next((m for m in t.modes if m.mode_id == "normal"), t.modes[0])
        for d in range(max(1, t.planned_start), min(horizon + 1, t.planned_end)):
            idx = d - 1
            if t.department in dept_hours:
                dept_hours[t.department][idx] += normal.man_hours_per_day
                dept_cores[t.department][idx] += normal.compute_cores_needed
    return dept_hours, dept_cores


def _is_resource_overloaded(
    task: TaskNode,
    res_map: Dict[str, ResourceCapacity],
    dept_hours: Dict[str, List[float]],
    dept_cores: Dict[str, List[int]],
) -> Tuple[bool, float, int]:
    cap = res_map.get(task.department)
    if not cap:
        return False, 0.0, 0
    max_h = 0.0
    max_c = 0
    for d in range(max(1, task.planned_start), min(len(dept_hours[task.department]) + 1, task.planned_end)):
        max_h = max(max_h, dept_hours[task.department][d - 1])
        max_c = max(max_c, dept_cores[task.department][d - 1])
    overloaded = (max_h > cap.regular_hours_per_day) or (cap.max_compute_cores > 0 and max_c > cap.max_compute_cores)
    return overloaded, max_h, max_c


def _trace_upstream_chain(
    task_id: str,
    task_map: Dict[str, TaskNode],
    dev_map: Dict[str, DeviationItem],
    visited: Optional[set] = None,
) -> List[TaskNode]:
    """Recursively trace upstream delayed/external-blocked tasks."""
    if visited is None:
        visited = set()
    if task_id in visited or task_id not in task_map:
        return []
    visited.add(task_id)
    cur = task_map[task_id]
    chain = [cur]
    for pred_id in cur.predecessors:
        pred = task_map.get(pred_id)
        if not pred:
            continue
        pred_dev = dev_map.get(pred_id)
        if (pred_dev and pred_dev.alert_level in ("黄色", "红色")) or pred.external_input_day is not None:
            chain.extend(_trace_upstream_chain(pred_id, task_map, dev_map, visited))
    return chain


def trace_root_causes(
    deviations: List[DeviationItem],
    tasks: List[TaskNode],
    resources: List[ResourceCapacity],
    projects: Optional[List[ProjectInfo]] = None,
) -> List[DeviationItem]:
    """Classify root causes for all Yellow/Red deviations by recursive upstream tracing."""
    task_map = {t.task_id: t for t in tasks}
    dev_map = {d.task_id: d for d in deviations}
    res_map = {r.department: r for r in resources}
    proj_map = {p.project_id: p for p in (projects or [])}
    dept_hours, dept_cores = _daily_usage_maps(tasks, resources)

    for dev in deviations:
        if dev.alert_level == "绿色":
            dev.root_cause_type = None
            dev.root_cause_detail = "计划正常，无偏差风险"
            dev.upstream_blocker_id = None
            continue

        task = task_map[dev.task_id]
        chain = _trace_upstream_chain(dev.task_id, task_map, dev_map)
        # Pick the most severe upstream blocker (prefer external input or highest delta_t)
        blocker = max(
            chain,
            key=lambda n: (
                1 if (n.external_input_day is not None and n.external_input_day >= 12) else 0,
                dev_map[n.task_id].delta_t if n.task_id in dev_map else 0,
            ),
        ) if chain else task
        proj = proj_map.get(task.project_id)

        # Priority 1: External input delay on self or upstream
        ext_node = next(
            (
                n for n in chain
                if n.external_input_day is not None
                and (n.external_input_day >= 12 or "混塔" in (n.external_input_name or ""))
            ),
            None,
        )
        overloaded, max_h, max_c = _is_resource_overloaded(task, res_map, dept_hours, dept_cores)
        cap = res_map.get(task.department)

        if ext_node is not None:
            dev.root_cause_type = "外部输入滞后"
            dev.upstream_blocker_id = ext_node.task_id
            dev.root_cause_detail = (
                f"上游节点[{ext_node.wbs_code}]受外部提资「{ext_node.external_input_name or '外部输入'}」"
                f"预计第{ext_node.external_input_day}天到位滞后制约，导致顺延ΔT={dev.delta_t}天"
            )
        elif any(k in (blocker.task_name + task.task_name) for k in ("电梯", "定标", "免爬器", "外购")):
            dev.root_cause_type = "供应链与定标卡点"
            dev.upstream_blocker_id = blocker.task_id
            dev.root_cause_detail = f"受[{blocker.wbs_code}]供应链/附件定标周期制约，导致交付偏差ΔT={dev.delta_t}天"
        elif overloaded and cap is not None:
            dev.root_cause_type = "多项目并行资源冲突"
            dev.upstream_blocker_id = task.task_id
            core_msg = f"、算力峰值{max_c}/{cap.max_compute_cores}核" if cap.max_compute_cores > 0 else ""
            dev.root_cause_detail = (
                f"{task.department}专业在执行窗[D{task.planned_start}-D{task.planned_end}]发生多项目并行撞车"
                f"（日工时峰值{max_h:.1f}/{cap.regular_hours_per_day:.0f}h{core_msg}）"
            )
        elif any(
            k in (blocker.task_name + task.task_name)
            for k in ("第三方", "高湍流", "海上", "海外", "防沙尘", "超合同", "通讯图", "气水")
        ) or (proj and (proj.is_overseas or proj.has_over_contract or proj.turbine_count > 30)):
            dev.root_cause_type = "技术校核与非标适配"
            dev.upstream_blocker_id = blocker.task_id
            dev.root_cause_detail = (
                f"受[{blocker.wbs_code}]复杂工况/第三方校核或非标专项规则触发影响（ΔT={dev.delta_t}天，ΔL={dev.delta_l}天）"
            )
        else:
            dev.root_cause_type = "多项目并行资源冲突"
            dev.upstream_blocker_id = blocker.task_id
            dev.root_cause_detail = f"受上游[{blocker.wbs_code}]传递延误与并行资源排期挤压，ΔT={dev.delta_t}天"

    return deviations


def generate_expedite_list(
    deviations: List[DeviationItem],
    tasks: List[TaskNode],
) -> List[Dict]:
    """Generate 《外部提资与供应链卡点催办清单》."""
    task_map = {t.task_id: t for t in tasks}
    seen = set()
    expedite_list: List[Dict] = []

    for dev in deviations:
        if dev.root_cause_type not in ("外部输入滞后", "供应链与定标卡点"):
            continue
        blocker_id = dev.upstream_blocker_id or dev.task_id
        if blocker_id in seen or blocker_id not in task_map:
            continue
        seen.add(blocker_id)
        t = task_map[blocker_id]
        est_day = t.external_input_day if t.external_input_day is not None else t.planned_start
        suggested_day = max(1, est_day - max(1, dev.delta_t))
        expedite_list.append(
            {
                "project_id": t.project_id,
                "task_id": t.task_id,
                "department": t.department,
                "root_cause_type": dev.root_cause_type,
                "item_name": t.external_input_name or t.task_name,
                "estimated_arrival_day": est_day,
                "recommended_latest_day": suggested_day,
                "impact_delta_t": dev.delta_t,
            }
        )

    return expedite_list
