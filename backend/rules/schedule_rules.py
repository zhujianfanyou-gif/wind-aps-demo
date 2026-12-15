"""WP-2: Deterministic Schedule Rules, Implicit Constraints, CPM & Deviation Alerts."""

from __future__ import annotations

from collections import defaultdict, deque
from typing import Dict, List, Tuple

from shared.schemas import DeviationItem, ProjectInfo, ResourceCapacity, TaskNode


def _get_normal_mode(task: TaskNode):
    for m in task.modes:
        if m.mode_id == "normal":
            return m
    return task.modes[0]


def _match_delivery_deadline(project: ProjectInfo, task: TaskNode) -> int:
    name = f"{task.wbs_code} {task.task_name}"
    if "叶片" in name and "叶片" in project.delivery_deadlines:
        return project.delivery_deadlines["叶片"]
    if "锚栓" in name and "锚栓" in project.delivery_deadlines:
        return project.delivery_deadlines["锚栓"]
    if ("塔筒" in name or "混塔" in name or "单桩" in name or "筒体" in name) and "塔筒" in project.delivery_deadlines:
        return project.delivery_deadlines["塔筒"]
    return project.delivery_deadlines.get("整机", 75)


def run_deterministic_schedule(
    projects: List[ProjectInfo],
    tasks: List[TaskNode],
) -> List[TaskNode]:
    """Run deterministic topological forward/backward pass + implicit rules + CPM."""
    proj_map: Dict[str, ProjectInfo] = {p.project_id: p for p in projects}
    cloned: List[TaskNode] = [t.model_copy(deep=True) for t in tasks]
    by_project: Dict[str, List[TaskNode]] = defaultdict(list)
    for t in cloned:
        by_project[t.project_id].append(t)

    result: List[TaskNode] = []

    for pid, proj_tasks in by_project.items():
        proj = proj_map[pid]
        t_map: Dict[str, TaskNode] = {t.task_id: t for t in proj_tasks}

        # 1. Apply implicit domain rules to normal duration (idempotent)
        for t in proj_tasks:
            normal_mode = _get_normal_mode(t)
            # Rule 1: N > 30 turbines -> wind farm communication diagram +7 days (7 -> 14d)
            if proj.turbine_count > 30 and ("风场通讯图" in t.task_name or "风场通讯图" in t.wbs_code):
                if normal_mode.duration_days < 14:
                    normal_mode.duration_days = 14
                    for m in t.modes:
                        if m.mode_id == "parallel":
                            m.duration_days = max(t.min_physical_days, 12)
                        elif m.mode_id == "expedite":
                            m.duration_days = max(t.min_physical_days, 10)
            # Rule 2: Overseas or over-contract -> Level-2 major BOM +5 days special review
            if (proj.is_overseas or proj.has_over_contract) and "二启主要BOM" in t.wbs_code:
                if normal_mode.duration_days < 11:
                    normal_mode.duration_days = 11
                    for m in t.modes:
                        if m.mode_id == "parallel":
                            m.duration_days = max(t.min_physical_days, 9)
                        elif m.mode_id == "expedite":
                            m.duration_days = max(t.min_physical_days, 8)

        # 2. Topological sort (Kahn's algorithm)
        indeg: Dict[str, int] = {t.task_id: 0 for t in proj_tasks}
        children: Dict[str, List[str]] = defaultdict(list)
        for t in proj_tasks:
            for pred_id in t.predecessors:
                if pred_id in t_map:
                    indeg[t.task_id] += 1
                    children[pred_id].append(t.task_id)

        queue = deque([tid for tid, deg in indeg.items() if deg == 0])
        topo_order: List[str] = []
        while queue:
            cur = queue.popleft()
            topo_order.append(cur)
            for nxt in children[cur]:
                indeg[nxt] -= 1
                if indeg[nxt] == 0:
                    queue.append(nxt)

        # Forward pass (ES / EF)
        for tid in topo_order:
            t = t_map[tid]
            dur = _get_normal_mode(t).duration_days
            pred_end = max((t_map[p].planned_end for p in t.predecessors if p in t_map), default=proj.t0_level1_day)
            if t.wbs_code.startswith("S4-"):
                pred_end = max(pred_end, proj.t0_level2_day)
            if t.dependency_type == "外部触发并行项" and t.external_input_day is not None:
                start = max(pred_end, t.external_input_day)
            else:
                start = pred_end
            t.planned_start = start
            t.planned_end = start + dur
            t.is_frozen = (t.planned_start <= 3) and (not proj.is_what_if_candidate)

        # Backward pass (LS / LF) for CPM Total Float
        project_finish = max((t.planned_end for t in proj_tasks), default=proj.t0_level1_day)
        latest_finish: Dict[str, int] = {}
        latest_start: Dict[str, int] = {}
        for tid in reversed(topo_order):
            t = t_map[tid]
            dur = _get_normal_mode(t).duration_days
            if not children[tid]:
                lf = project_finish
            else:
                lf = min(latest_start[c] for c in children[tid])
            ls = lf - dur
            latest_finish[tid] = lf
            latest_start[tid] = ls
            total_float = ls - t.planned_start
            # Also treat major tower/load/BOM nodes with red/yellow due pressure as critical if float <= 2
            t.is_critical = (total_float <= 0) or (t.task_id.endswith("_T04") and t.external_input_day is not None)

        result.extend(proj_tasks)

    return result


def compute_daily_resource_load(
    tasks: List[TaskNode],
    resources: List[ResourceCapacity],
    horizon: int = 30,
    selected_modes: Dict[str, str] | None = None,
    schedule_override: Dict[str, Tuple[int, int]] | None = None,
) -> Dict[str, List[float]]:
    """Compute daily load percentage (0..200+) for 8 departments + Bladed/Sesam compute."""
    res_map = {r.department: r for r in resources}
    dept_hours: Dict[str, List[float]] = {r.department: [0.0] * horizon for r in resources}
    compute_cores: List[float] = [0.0] * horizon
    total_compute_cap = sum(r.max_compute_cores for r in resources) or 128

    for t in tasks:
        if schedule_override and t.task_id in schedule_override:
            start, end = schedule_override[t.task_id]
        else:
            start, end = t.planned_start, t.planned_end

        mode_id = selected_modes.get(t.task_id, "normal") if selected_modes else "normal"
        mode = next((m for m in t.modes if m.mode_id == mode_id), t.modes[0])

        for day in range(max(1, start), min(horizon + 1, end)):
            idx = day - 1
            if t.department in dept_hours:
                dept_hours[t.department][idx] += mode.man_hours_per_day
            if mode.compute_cores_needed > 0:
                compute_cores[idx] += mode.compute_cores_needed

    load_pct: Dict[str, List[float]] = {}
    for dept, daily in dept_hours.items():
        cap = res_map[dept].regular_hours_per_day or 1.0
        load_pct[dept] = [round((h / cap) * 100.0, 1) for h in daily]

    load_pct["Bladed/Sesam算力"] = [round((c / total_compute_cap) * 100.0, 1) for c in compute_cores]
    return load_pct


def evaluate_deviations(
    projects: List[ProjectInfo],
    tasks: List[TaskNode],
    resources: List[ResourceCapacity],
) -> List[DeviationItem]:
    """Evaluate explicit delay delta_t, implicit supply buffer gap delta_l, and R/Y/G alerts."""
    proj_map = {p.project_id: p for p in projects}
    deviations: List[DeviationItem] = []

    for t in tasks:
        proj = proj_map[t.project_id]
        delta_t = t.planned_end - t.baseline_due_day

        if t.supply_lead_days > 0:
            contract_delivery = _match_delivery_deadline(proj, t)
            delta_l = t.supply_lead_days - (contract_delivery - t.planned_end)
        else:
            delta_l = 0

        if delta_t <= 0 and delta_l <= 0:
            alert = "绿色"
        elif t.is_critical:
            alert = "红色" if (delta_t > 5 or delta_l > 5) else "黄色"
        else:
            alert = "红色" if (delta_t > 10 or delta_l > 10) else ("黄色" if (delta_t > 0 or delta_l > 0) else "绿色")

        deviations.append(
            DeviationItem(
                task_id=t.task_id,
                project_id=t.project_id,
                task_name=t.task_name,
                department=t.department,
                planned_end=t.planned_end,
                baseline_due_day=t.baseline_due_day,
                delta_t=delta_t,
                delta_l=max(0, delta_l),
                alert_level=alert,
            )
        )

    return deviations
