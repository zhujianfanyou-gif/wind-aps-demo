"""WP-3: OR-Tools CP-SAT Multi-Resource Gearbox Repair & Infeasible Relaxation Diagnosis."""

from __future__ import annotations

from collections import defaultdict
from typing import Dict, List, Optional, Tuple

from ortools.sat.python import cp_model

from shared.schemas import ProjectInfo, ResourceCapacity, TaskNode


def _get_mode(task: TaskNode, mode_id: str):
    return next((m for m in task.modes if m.mode_id == mode_id), task.modes[0])


def repair_schedule_with_cpsat(
    projects: List[ProjectInfo],
    tasks: List[TaskNode],
    resources: List[ResourceCapacity],
    selected_modes: Dict[str, str],
    priority_weights: Optional[Dict[str, float]] = None,
    locked_tasks: Optional[Dict[str, int]] = None,
    horizon: int = 120,
    time_limit_sec: float = 2.0,
) -> Dict:
    """Repair a candidate schedule with CP-SAT ensuring 0 hard-constraint violations.

    Returns:
        {"feasible": True, "schedule": {task_id: (start, end)}, "diagnosis": None}
        or on INFEASIBLE:
        {"feasible": False, "schedule": {}, "diagnosis": "...中文松弛诊断..."}
    """
    proj_map = {p.project_id: p for p in projects}
    task_map = {t.task_id: t for t in tasks}
    res_map = {r.department: r for r in resources}
    locked_tasks = locked_tasks or {}

    model = cp_model.CpModel()
    starts: Dict[str, cp_model.IntVar] = {}
    ends: Dict[str, cp_model.IntVar] = {}
    intervals: Dict[str, cp_model.IntervalVar] = {}
    tardiness_vars: List[cp_model.LinearExpr] = []

    dept_intervals: Dict[str, List[cp_model.IntervalVar]] = defaultdict(list)
    dept_demands: Dict[str, List[int]] = defaultdict(list)
    core_intervals: Dict[str, List[cp_model.IntervalVar]] = defaultdict(list)
    core_demands: Dict[str, List[int]] = defaultdict(list)

    for t in tasks:
        mode = _get_mode(t, selected_modes.get(t.task_id, "normal"))
        dur = max(1, int(mode.duration_days))
        lb = max(1, t.external_input_day or 1)
        if t.wbs_code.startswith("S4-"):
            lb = max(lb, proj_map[t.project_id].t0_level2_day)
        else:
            lb = max(lb, proj_map[t.project_id].t0_level1_day)

        if t.is_frozen:
            s = model.NewIntVar(t.planned_start, t.planned_start, f"s_{t.task_id}")
        elif t.task_id in locked_tasks:
            lock_day = int(locked_tasks[t.task_id])
            s = model.NewIntVar(lock_day, lock_day, f"s_{t.task_id}")
        else:
            s = model.NewIntVar(lb, horizon - dur, f"s_{t.task_id}")

        e = model.NewIntVar(1, horizon, f"e_{t.task_id}")
        iv = model.NewIntervalVar(s, dur, e, f"iv_{t.task_id}")

        starts[t.task_id] = s
        ends[t.task_id] = e
        intervals[t.task_id] = iv

        # Tardiness variable
        tard = model.NewIntVar(0, horizon, f"tard_{t.task_id}")
        model.Add(tard >= e - t.baseline_due_day)
        w = int(round(proj_map[t.project_id].importance_weight * 10))
        if t.is_critical:
            w *= 2
        tardiness_vars.append(w * tard)

        # Gentle tie-breaker using priority weight & early start
        p_bias = int(round((1.0 - (priority_weights or {}).get(t.task_id, 0.5)) * 3))
        tardiness_vars.append(p_bias * s)

        # Resource demands (scaled x10 for integer cumulative)
        h_scaled = int(round(mode.man_hours_per_day * 10))
        if h_scaled > 0 and t.department in res_map:
            dept_intervals[t.department].append(iv)
            dept_demands[t.department].append(h_scaled)
        if mode.compute_cores_needed > 0 and t.department in res_map and res_map[t.department].max_compute_cores > 0:
            core_intervals[t.department].append(iv)
            core_demands[t.department].append(int(mode.compute_cores_needed))

    # Precedence hard constraints
    for t in tasks:
        for pred_id in t.predecessors:
            if pred_id in ends:
                model.Add(starts[t.task_id] >= ends[pred_id])

    # Gearbox cumulative resource constraints (Manpower + Compute Cores)
    for dept, ivs in dept_intervals.items():
        cap = res_map[dept]
        max_h = int(round((cap.regular_hours_per_day + cap.max_overtime_hours_per_day) * 10))
        model.AddCumulative(ivs, dept_demands[dept], max_h)

    for dept, ivs in core_intervals.items():
        cap = res_map[dept]
        model.AddCumulative(ivs, core_demands[dept], int(cap.max_compute_cores))

    model.Minimize(sum(tardiness_vars))

    solver = cp_model.CpSolver()
    solver.parameters.max_time_in_seconds = time_limit_sec
    solver.parameters.num_search_workers = 4
    status = solver.Solve(model)

    if status in (cp_model.OPTIMAL, cp_model.FEASIBLE):
        sched = {tid: (int(solver.Value(starts[tid])), int(solver.Value(ends[tid]))) for tid in starts}
        return {"feasible": True, "schedule": sched, "diagnosis": None}

    # Infeasible: run minimum-slack relaxation diagnosis (never crash with 500)
    diagnosis = _diagnose_infeasibility(projects, tasks, resources, selected_modes, locked_tasks, horizon)
    return {"feasible": False, "schedule": {}, "diagnosis": diagnosis}


def _diagnose_infeasibility(
    projects: List[ProjectInfo],
    tasks: List[TaskNode],
    resources: List[ResourceCapacity],
    selected_modes: Dict[str, str],
    locked_tasks: Dict[str, int],
    horizon: int,
) -> str:
    """Build a relaxed CP-SAT model with slack variables to pinpoint conflicts."""
    res_map = {r.department: r for r in resources}
    model = cp_model.CpModel()
    starts: Dict[str, cp_model.IntVar] = {}
    ends: Dict[str, cp_model.IntVar] = {}
    slacks: List[Tuple[str, cp_model.IntVar]] = []

    for t in tasks:
        mode = _get_mode(t, selected_modes.get(t.task_id, "normal"))
        dur = max(1, int(mode.duration_days))
        s = model.NewIntVar(1, horizon - dur, f"rs_{t.task_id}")
        e = model.NewIntVar(1, horizon, f"re_{t.task_id}")
        model.Add(e == s + dur)
        starts[t.task_id] = s
        ends[t.task_id] = e

        if t.task_id in locked_tasks:
            lock_day = int(locked_tasks[t.task_id])
            sl = model.NewIntVar(0, horizon, f"sl_lock_{t.task_id}")
            model.Add(s - lock_day <= sl)
            model.Add(lock_day - s <= sl)
            slacks.append((f"人工锁定任务[{t.task_id}]需松弛偏移", sl))
        if t.external_input_day is not None:
            sl_ext = model.NewIntVar(0, horizon, f"sl_ext_{t.task_id}")
            model.Add(s + sl_ext >= t.external_input_day)
            slacks.append((f"外部提资[{t.task_id}]需提前到位", sl_ext))

    for t in tasks:
        for pred_id in t.predecessors:
            if pred_id in ends:
                sl_p = model.NewIntVar(0, horizon, f"sl_p_{pred_id}_{t.task_id}")
                model.Add(starts[t.task_id] + sl_p >= ends[pred_id])
                slacks.append((f"工序依赖[{pred_id}->{t.task_id}]存在倒挂", sl_p))

    model.Minimize(sum(v for _, v in slacks))
    solver = cp_model.CpSolver()
    solver.parameters.max_time_in_seconds = 1.5
    status = solver.Solve(model)

    issues: List[str] = []
    if status in (cp_model.OPTIMAL, cp_model.FEASIBLE):
        for label, var in slacks:
            val = int(solver.Value(var))
            if val > 0:
                issues.append(f"{label} {val} 天")

    if not issues:
        bottlenecks = [r.department for r in resources if r.max_compute_cores > 0]
        return (
            f"冲突诊断：当前锁定任务与 {'/'.join(bottlenecks)} 专业人力/仿真算力上限冲突，"
            "建议解锁部分非冻结任务或对瓶颈任务启用云端算力加急模式（expedite）。"
        )
    return "冲突诊断（CP-SAT最小松弛求解）：" + "；".join(issues[:4]) + "。"


def verify_hard_constraints(
    tasks: List[TaskNode],
    resources: List[ResourceCapacity],
    schedule: Dict[str, Tuple[int, int]],
    selected_modes: Dict[str, str],
) -> List[str]:
    """Verify 0 violations across precedence, external input, frozen zone, manpower & compute."""
    violations: List[str] = []
    res_map = {r.department: r for r in resources}
    daily_hours: Dict[Tuple[str, int], float] = defaultdict(float)
    daily_cores: Dict[Tuple[str, int], int] = defaultdict(int)

    for t in tasks:
        if t.task_id not in schedule:
            violations.append(f"Missing schedule for {t.task_id}")
            continue
        s, e = schedule[t.task_id]
        if t.is_frozen and s != t.planned_start:
            violations.append(f"Frozen violation on {t.task_id}: {s} != {t.planned_start}")
        if t.external_input_day is not None and s < t.external_input_day:
            violations.append(f"External input violation on {t.task_id}: {s} < {t.external_input_day}")
        for pred_id in t.predecessors:
            if pred_id in schedule and s < schedule[pred_id][1]:
                violations.append(f"Precedence violation {pred_id}->{t.task_id}: {s} < {schedule[pred_id][1]}")

        mode = _get_mode(t, selected_modes.get(t.task_id, "normal"))
        for d in range(s, e):
            daily_hours[(t.department, d)] += mode.man_hours_per_day
            daily_cores[(t.department, d)] += mode.compute_cores_needed

    for (dept, d), h in daily_hours.items():
        cap = res_map[dept]
        if h > cap.regular_hours_per_day + cap.max_overtime_hours_per_day + 1e-6:
            violations.append(f"Hours overload {dept} D{d}: {h:.1f} > {cap.regular_hours_per_day + cap.max_overtime_hours_per_day:.1f}")
    for (dept, d), c in daily_cores.items():
        cap = res_map[dept]
        if cap.max_compute_cores > 0 and c > cap.max_compute_cores:
            violations.append(f"Compute overload {dept} D{d}: {c} > {cap.max_compute_cores}")

    return violations
