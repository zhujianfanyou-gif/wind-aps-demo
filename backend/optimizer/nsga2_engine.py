"""WP-3: NSGA-II Multi-Objective Optimization Engine + TOC Heuristic + Pareto Anchor Tagging."""

from __future__ import annotations

from collections import defaultdict
import time
from typing import Dict, List, Optional, Tuple
import numpy as np

from backend.optimizer.cost_calculator import calculate_solution_costs
from backend.optimizer.cpsat_repair import repair_schedule_with_cpsat, verify_hard_constraints
from backend.rules.schedule_rules import compute_daily_resource_load
from shared.schemas import OptimizationSolution, ProjectInfo, ResourceCapacity, TaskNode

MODE_NAMES = ["normal", "parallel", "expedite"]


def _topological_order(tasks: List[TaskNode]) -> List[str]:
    task_map = {t.task_id: t for t in tasks}
    indeg = {t.task_id: 0 for t in tasks}
    children: Dict[str, List[str]] = defaultdict(list)
    for t in tasks:
        for p in t.predecessors:
            if p in task_map:
                indeg[t.task_id] += 1
                children[p].append(t.task_id)
    ready = [tid for tid, d in indeg.items() if d == 0]
    order: List[str] = []
    while ready:
        cur = ready.pop(0)
        order.append(cur)
        for nxt in children[cur]:
            indeg[nxt] -= 1
            if indeg[nxt] == 0:
                ready.append(nxt)
    return order


def _decode_sgs(
    projects: List[ProjectInfo],
    tasks: List[TaskNode],
    resources: List[ResourceCapacity],
    priority: np.ndarray,
    mode_idx: np.ndarray,
    horizon: int = 120,
) -> Tuple[Dict[str, Tuple[int, int]], Dict[str, str]]:
    """Fast Serial Schedule Generation Scheme (SGS) respecting all hard constraints."""
    proj_map = {p.project_id: p for p in projects}
    res_map = {r.department: r for r in resources}
    task_ids = [t.task_id for t in tasks]
    task_map = {t.task_id: t for t in tasks}
    idx_map = {tid: i for i, tid in enumerate(task_ids)}

    selected_modes = {
        tid: ("normal" if task_map[tid].is_frozen else MODE_NAMES[int(mode_idx[idx_map[tid]]) % 3])
        for tid in task_ids
    }

    # Pre-allocate frozen tasks first
    schedule: Dict[str, Tuple[int, int]] = {}
    used_hours: Dict[str, np.ndarray] = {r.department: np.zeros(horizon + 5, dtype=float) for r in resources}
    used_cores: Dict[str, np.ndarray] = {r.department: np.zeros(horizon + 5, dtype=int) for r in resources}

    def _allocate(t: TaskNode, s: int, dur: int, hours: float, cores: int):
        schedule[t.task_id] = (s, s + dur)
        used_hours[t.department][s : s + dur] += hours
        if cores > 0:
            used_cores[t.department][s : s + dur] += cores

    for t in tasks:
        if t.is_frozen:
            m = next((x for x in t.modes if x.mode_id == selected_modes[t.task_id]), t.modes[0])
            _allocate(t, t.planned_start, m.duration_days, m.man_hours_per_day, m.compute_cores_needed)

    unscheduled = {t.task_id for t in tasks if not t.is_frozen}
    while unscheduled:
        eligible = [
            tid for tid in unscheduled
            if all((p not in task_map) or (p in schedule) for p in task_map[tid].predecessors)
        ]
        if not eligible:
            eligible = list(unscheduled)
        # Highest priority gene first
        best_tid = max(eligible, key=lambda tid: float(priority[idx_map[tid]]))
        unscheduled.remove(best_tid)

        t = task_map[best_tid]
        m = next((x for x in t.modes if x.mode_id == selected_modes[best_tid]), t.modes[0])
        dur = max(1, m.duration_days)
        cap = res_map[t.department]
        max_h = cap.regular_hours_per_day + cap.max_overtime_hours_per_day
        max_c = cap.max_compute_cores

        es = max((schedule[p][1] for p in t.predecessors if p in schedule), default=proj_map[t.project_id].t0_level1_day)
        if t.wbs_code.startswith("S4-"):
            es = max(es, proj_map[t.project_id].t0_level2_day)
        if t.external_input_day is not None:
            es = max(es, t.external_input_day)

        s = max(1, es)
        while s + dur < horizon:
            h_ok = np.all(used_hours[t.department][s : s + dur] + m.man_hours_per_day <= max_h + 1e-6)
            c_ok = (max_c == 0) or (m.compute_cores_needed == 0) or np.all(
                used_cores[t.department][s : s + dur] + m.compute_cores_needed <= max_c
            )
            if h_ok and c_ok:
                break
            s += 1
        _allocate(t, s, dur, m.man_hours_per_day, m.compute_cores_needed)

    return schedule, selected_modes


def _evaluate_objectives(
    projects: List[ProjectInfo],
    tasks: List[TaskNode],
    resources: List[ResourceCapacity],
    schedule: Dict[str, Tuple[int, int]],
    selected_modes: Dict[str, str],
) -> Tuple[Tuple[float, float, float, float], float, float, float, Dict[str, List[float]], List[Dict]]:
    proj_map = {p.project_id: p for p in projects}
    task_map = {t.task_id: t for t in tasks}

    f1_weighted_delay = 0.0
    f4_stability = 0.0
    scheduled_tasks: List[Dict] = []
    dept_day_platforms: Dict[Tuple[str, int], set] = defaultdict(set)

    for t in tasks:
        s, e = schedule[t.task_id]
        mode_id = selected_modes[t.task_id]
        m = next((x for x in t.modes if x.mode_id == mode_id), t.modes[0])
        res_delay = max(0, e - t.baseline_due_day)
        proj = proj_map[t.project_id]

        if t.is_critical or res_delay > 0:
            f1_weighted_delay += proj.importance_weight * res_delay

        # Buffer zone (Day 4..10) movement penalty
        if 4 <= t.planned_start <= 10:
            f4_stability += abs(s - t.planned_start) * 1.5

        for d in range(s, min(e, 31)):
            dept_day_platforms[(t.department, d)].add(proj.turbine_platform)

        scheduled_tasks.append(
            {
                "task_id": t.task_id,
                "project_id": t.project_id,
                "wbs_code": t.wbs_code,
                "task_name": t.task_name,
                "department": t.department,
                "stage": t.stage,
                "start": s,
                "end": e,
                "planned_start": t.planned_start,
                "planned_end": t.planned_end,
                "baseline_due_day": t.baseline_due_day,
                "selected_mode": mode_id,
                "extra_cost_wan": m.extra_cost_wan,
                "residual_delay": res_delay,
                "is_critical": t.is_critical,
                "is_frozen": t.is_frozen,
                "external_input_day": t.external_input_day,
                "external_input_name": t.external_input_name,
                "predecessors": t.predecessors,
            }
        )

    # Cross-platform switching loss
    for (_, _), plats in dept_day_platforms.items():
        if len(plats) > 1:
            f4_stability += (len(plats) - 1) * 2.0

    c_exp, c_chg, c_pen = calculate_solution_costs(projects, scheduled_tasks, task_map)
    f2_cost = round(c_exp + c_chg, 2)

    daily_load = compute_daily_resource_load(
        tasks, resources, horizon=30, selected_modes=selected_modes, schedule_override=schedule
    )
    f3_var = 0.0
    for dept in (r.department for r in resources):
        arr = np.array(daily_load[dept], dtype=float)
        f3_var += float(np.var(arr))
    f3_var = round(f3_var / 100.0, 2)

    objs = (round(f1_weighted_delay, 2), f2_cost, f3_var, round(f4_stability, 2))
    return objs, c_exp, c_chg, c_pen, daily_load, scheduled_tasks


def _fast_non_dominated_sort(objs: List[Tuple[float, float, float, float]]) -> List[List[int]]:
    n = len(objs)
    S = [[] for _ in range(n)]
    n_dom = [0] * n
    fronts: List[List[int]] = [[]]

    for p in range(n):
        for q in range(n):
            if p == q:
                continue
            op, oq = objs[p], objs[q]
            if all(a <= b for a, b in zip(op, oq)) and any(a < b for a, b in zip(op, oq)):
                S[p].append(q)
            elif all(b <= a for a, b in zip(op, oq)) and any(b < a for a, b in zip(op, oq)):
                n_dom[p] += 1
        if n_dom[p] == 0:
            fronts[0].append(p)

    i = 0
    while i < len(fronts) and fronts[i]:
        nxt: List[int] = []
        for p in fronts[i]:
            for q in S[p]:
                n_dom[q] -= 1
                if n_dom[q] == 0:
                    nxt.append(q)
        i += 1
        if nxt:
            fronts.append(nxt)
    return fronts


def _crowding_distance(front: List[int], objs: List[Tuple[float, float, float, float]]) -> Dict[int, float]:
    dist = {idx: 0.0 for idx in front}
    if len(front) <= 2:
        for idx in front:
            dist[idx] = float("inf")
        return dist
    for m in range(4):
        sorted_f = sorted(front, key=lambda idx: objs[idx][m])
        dist[sorted_f[0]] = float("inf")
        dist[sorted_f[-1]] = float("inf")
        min_v = objs[sorted_f[0]][m]
        max_v = objs[sorted_f[-1]][m]
        span = max_v - min_v
        if span <= 1e-9:
            continue
        for k in range(1, len(sorted_f) - 1):
            dist[sorted_f[k]] += (objs[sorted_f[k + 1]][m] - objs[sorted_f[k - 1]][m]) / span
    return dist


def run_nsga2_optimization(
    projects: List[ProjectInfo],
    tasks: List[TaskNode],
    resources: List[ResourceCapacity],
    locked_tasks: Optional[Dict[str, int]] = None,
    pop_size: int = 24,
    generations: int = 28,
    seed: int = 42,
    on_progress=None,
) -> Dict:
    """Run TOC-seeded NSGA-II + CP-SAT repair, returning 8-15 Pareto solutions tagged A/B/C + real solve_trace."""
    t_total_start = time.perf_counter()
    rng = np.random.default_rng(seed)
    n_tasks = len(tasks)
    proj_map = {p.project_id: p for p in projects}
    locked_tasks = locked_tasks or {}

    # Quick feasibility check with CP-SAT if user explicitly locked tasks
    if locked_tasks:
        probe = repair_schedule_with_cpsat(
            projects, tasks, resources, {t.task_id: "normal" for t in tasks}, locked_tasks=locked_tasks
        )
        if not probe["feasible"]:
            return {"feasible": False, "diagnosis": probe["diagnosis"], "solutions": [], "solve_trace": None}

    t_toc_start = time.perf_counter()

    # TOC bottleneck priority base vector
    toc_priority = np.array(
        [
            (1.0 if t.department in ("风能", "塔架") else 0.5)
            + proj_map[t.project_id].importance_weight * 0.2
            + (0.3 if t.is_critical else 0.0)
            for t in tasks
        ],
        dtype=float,
    )
    toc_priority = toc_priority / (np.max(toc_priority) + 1e-9)

    # Initialize population: 20% TOC heuristic seeds + diverse mode profiles + random
    population: List[Tuple[np.ndarray, np.ndarray]] = []
    # Seed 1: Pure normal (Guarantees F2 = 0 anchor for Plan B)
    population.append((toc_priority.copy(), np.zeros(n_tasks, dtype=int)))
    # Seed 2: Aggressive expedite on critical/bottleneck tasks (Guarantees low F1 anchor for Plan A)
    mode_a = np.array([2 if (t.is_critical or t.department in ("风能", "塔架")) else 0 for t in tasks], dtype=int)
    population.append((toc_priority.copy(), mode_a))
    # Seed 3: Balanced parallel/expedite on delayed critical tasks (Plan C seed)
    mode_c = np.array(
        [2 if (t.department == "风能" and t.planned_end > t.baseline_due_day) else (1 if t.planned_end > t.baseline_due_day else 0) for t in tasks],
        dtype=int,
    )
    population.append((toc_priority.copy(), mode_c))

    n_toc = max(3, int(pop_size * 0.2))
    while len(population) < n_toc:
        p_vec = np.clip(toc_priority + rng.normal(0, 0.12, n_tasks), 0.0, 1.0)
        m_vec = rng.choice([0, 1, 2], size=n_tasks, p=[0.6, 0.25, 0.15])
        population.append((p_vec, m_vec))

    while len(population) < pop_size:
        p_vec = rng.random(n_tasks)
        p_zero = float(rng.uniform(0.35, 0.95))
        p_rem = 1.0 - p_zero
        m_vec = rng.choice([0, 1, 2], size=n_tasks, p=[p_zero, p_rem * 0.5, p_rem * 0.5])
        population.append((p_vec, m_vec))

    def eval_ind(ind):
        sched, modes = _decode_sgs(projects, tasks, resources, ind[0], ind[1])
        objs, _, _, _, _, _ = _evaluate_objectives(projects, tasks, resources, sched, modes)
        return objs

    pop_objs = [eval_ind(ind) for ind in population]
    t_toc_ms = round((time.perf_counter() - t_toc_start) * 1000.0, 1)

    def _snapshot_gen(gen_idx: int, cur_objs: List[Tuple[float, float, float, float]]) -> Dict:
        f0 = _fast_non_dominated_sort(cur_objs)[0]
        pts_seen = set()
        pts: List[List[float]] = []
        pts_3d: List[List[float]] = []
        for idx in sorted(f0, key=lambda i: (cur_objs[i][0], cur_objs[i][1])):
            sig = (cur_objs[idx][0], cur_objs[idx][1])
            if sig not in pts_seen:
                pts_seen.add(sig)
                pts.append([cur_objs[idx][0], cur_objs[idx][1]])
                pts_3d.append([cur_objs[idx][0], cur_objs[idx][1], cur_objs[idx][2]])
            if len(pts) >= 15:
                break
        return {
            "gen": gen_idx,
            "best_f1": min(cur_objs[i][0] for i in f0),
            "best_f2": min(cur_objs[i][1] for i in f0),
            "best_f3": min(cur_objs[i][2] for i in f0),
            "front0_size": len(pts),
            "front0_points": pts,
            "front0_points_3d": pts_3d,
        }

    snap0 = _snapshot_gen(0, pop_objs)
    generation_history: List[Dict] = [snap0]
    if on_progress:
        on_progress("stage", {"stage": "toc_init", "ms": t_toc_ms, "gen": 0, "total_gens": generations, "snapshot": snap0})
    t_nsga_start = time.perf_counter()

    for gen_num in range(1, generations + 1):
        offspring: List[Tuple[np.ndarray, np.ndarray]] = []
        fronts = _fast_non_dominated_sort(pop_objs)
        rank = {}
        for r_i, f in enumerate(fronts):
            for idx in f:
                rank[idx] = r_i

        while len(offspring) < pop_size:
            i1, i2 = rng.integers(0, pop_size, size=2)
            p1 = population[i1 if rank[i1] <= rank[i2] else i2]
            j1, j2 = rng.integers(0, pop_size, size=2)
            p2 = population[j1 if rank[j1] <= rank[j2] else j2]

            mask = rng.random(n_tasks) < 0.5
            c_prio = np.where(mask, p1[0], p2[0])
            c_mode = np.where(mask, p1[1], p2[1])

            # Mutation
            mut_p = rng.random(n_tasks) < 0.12
            c_prio = np.clip(c_prio + mut_p * rng.normal(0, 0.15, n_tasks), 0.0, 1.0)
            mut_m = rng.random(n_tasks) < 0.08
            c_mode = np.where(mut_m, rng.integers(0, 3, size=n_tasks), c_mode)
            offspring.append((c_prio, c_mode))

        combined = population + offspring
        comb_objs = pop_objs + [eval_ind(ind) for ind in offspring]
        fronts = _fast_non_dominated_sort(comb_objs)

        next_pop: List[Tuple[np.ndarray, np.ndarray]] = []
        next_objs: List[Tuple[float, float, float, float]] = []
        for f in fronts:
            if len(next_pop) + len(f) <= pop_size:
                for idx in f:
                    next_pop.append(combined[idx])
                    next_objs.append(comb_objs[idx])
            else:
                cd = _crowding_distance(f, comb_objs)
                f_sorted = sorted(f, key=lambda idx: cd[idx], reverse=True)
                for idx in f_sorted[: pop_size - len(next_pop)]:
                    next_pop.append(combined[idx])
                    next_objs.append(comb_objs[idx])
                break
        population = next_pop
        pop_objs = next_objs
        snap = _snapshot_gen(gen_num, pop_objs)
        generation_history.append(snap)
        if on_progress:
            on_progress("gen", {"gen": gen_num, "total_gens": generations, "snapshot": snap})

    t_nsga_ms = round((time.perf_counter() - t_nsga_start) * 1000.0, 1)

    # Extract deduplicated Pareto front (8..15 candidates) & repair/verify with CP-SAT
    t_cpsat_start = time.perf_counter()
    fronts = _fast_non_dominated_sort(pop_objs)
    candidate_indices: List[int] = []
    for f in fronts:
        cd = _crowding_distance(f, pop_objs)
        for idx in sorted(f, key=lambda x: cd[x], reverse=True):
            candidate_indices.append(idx)
            if len(candidate_indices) >= 15:
                break
        if len(candidate_indices) >= 12:
            break

    seen_sig = set()
    solutions: List[OptimizationSolution] = []
    cpsat_repair_log: List[Dict] = []
    for cand_no, idx in enumerate(candidate_indices, start=1):
        p_vec, m_vec = population[idx]
        selected_modes = {
            tasks[k].task_id: ("normal" if tasks[k].is_frozen else MODE_NAMES[int(m_vec[k]) % 3])
            for k in range(n_tasks)
        }
        prio_map = {tasks[k].task_id: float(p_vec[k]) for k in range(n_tasks)}

        # CP-SAT exact repair & verification
        t_c0 = time.perf_counter()
        rep = repair_schedule_with_cpsat(
            projects, tasks, resources, selected_modes, priority_weights=prio_map, locked_tasks=locked_tasks, time_limit_sec=0.8
        )
        c_ms = round((time.perf_counter() - t_c0) * 1000.0, 1)
        if not rep["feasible"]:
            cpsat_repair_log.append(
                {"candidate_idx": cand_no, "feasible": False, "solve_ms": c_ms, "hard_violations": -1, "f1": None, "f2": None, "kept": False, "reason": "不可行"}
            )
            continue
        sched = rep["schedule"]
        viols = verify_hard_constraints(tasks, resources, sched, selected_modes)
        if viols:
            cpsat_repair_log.append(
                {"candidate_idx": cand_no, "feasible": True, "solve_ms": c_ms, "hard_violations": len(viols), "f1": None, "f2": None, "kept": False, "reason": "硬约束复核未通过"}
            )
            continue

        objs, c_exp, c_chg, c_pen, daily_load, scheduled_tasks = _evaluate_objectives(
            projects, tasks, resources, sched, selected_modes
        )
        sig = (objs[0], objs[1])
        if sig in seen_sig:
            cpsat_repair_log.append(
                {"candidate_idx": cand_no, "feasible": True, "solve_ms": c_ms, "hard_violations": 0, "f1": objs[0], "f2": objs[1], "kept": False, "reason": "前沿坐标去重"}
            )
            continue
        seen_sig.add(sig)
        cpsat_repair_log.append(
            {"candidate_idx": cand_no, "feasible": True, "solve_ms": c_ms, "hard_violations": 0, "f1": objs[0], "f2": objs[1], "f3": objs[2], "kept": True, "reason": "入围前沿"}
        )
        if on_progress:
            on_progress(
                "cpsat",
                {
                    "candidate_idx": cand_no,
                    "total_candidates": len(candidate_indices),
                    "solve_ms": c_ms,
                    "hard_violations": 0,
                    "f1": objs[0],
                    "f2": objs[1],
                    "f3": objs[2],
                },
            )

        solutions.append(
            OptimizationSolution(
                solution_id=f"sol_{len(solutions) + 1}",
                tag="帕累托前沿解",
                f1_weighted_delay=objs[0],
                f2_total_extra_cost_wan=objs[1],
                f3_load_variance=objs[2],
                f4_stability_penalty=objs[3],
                c_expedite_wan=c_exp,
                c_change_wan=c_chg,
                c_penalty_wan=c_pen,
                scheduled_tasks=scheduled_tasks,
                daily_resource_load=daily_load,
            )
        )
        if len(solutions) >= 12:
            break

    t_cpsat_ms = round((time.perf_counter() - t_cpsat_start) * 1000.0, 1)
    t_anchor_start = time.perf_counter()

    if not solutions:
        return {"feasible": False, "diagnosis": "未能找到满足全部硬约束的可行解，请适当放宽锁定条件。", "solutions": [], "solve_trace": None}

    # Tag 3 Pareto anchors: Plan A (min F1), Plan B (min F2), Plan C (normalized knee point)
    sol_a = min(solutions, key=lambda s: (s.f1_weighted_delay, s.f2_total_extra_cost_wan))
    sol_b = min(solutions, key=lambda s: (s.f2_total_extra_cost_wan, s.f1_weighted_delay))

    f1_vals = [s.f1_weighted_delay for s in solutions]
    f2_vals = [s.f2_total_extra_cost_wan for s in solutions]
    f3_vals = [s.f3_load_variance for s in solutions]

    def _norm(v, vals):
        lo, hi = min(vals), max(vals)
        return (v - lo) / (hi - lo) if hi > lo else 0.0

    remaining = [s for s in solutions if s not in (sol_a, sol_b)] or solutions
    sol_c = min(
        remaining,
        key=lambda s: (
            _norm(s.f1_weighted_delay, f1_vals) ** 2
            + _norm(s.f2_total_extra_cost_wan, f2_vals) ** 2
            + _norm(s.f3_load_variance, f3_vals) ** 2
        ),
    )

    sol_a.solution_id = "sol_A"
    sol_a.tag = "方案A-保交期"
    sol_b.solution_id = "sol_B"
    sol_b.tag = "方案B-保成本"
    sol_c.solution_id = "sol_C"
    sol_c.tag = "方案C-折中平衡"

    # Sort nicely: A, C, B first then others
    ordered = [sol_a, sol_c, sol_b] + [s for s in solutions if s not in (sol_a, sol_b, sol_c)]
    # Deduplicate in case < 3 distinct solutions
    dedup: List[OptimizationSolution] = []
    seen_ids = set()
    for s in ordered:
        if s.solution_id not in seen_ids:
            seen_ids.add(s.solution_id)
            dedup.append(s)

    t_anchor_ms = round((time.perf_counter() - t_anchor_start) * 1000.0, 1)
    t_total_ms = round((time.perf_counter() - t_total_start) * 1000.0, 1)

    solve_trace = {
        "pop_size": pop_size,
        "generations": generations,
        "stage_timings_ms": {
            "toc_init": t_toc_ms,
            "nsga2_evolution": t_nsga_ms,
            "cpsat_repair": t_cpsat_ms,
            "anchor_tagging": t_anchor_ms,
            "total": t_total_ms,
        },
        "generation_history": generation_history,
        "cpsat_repair_log": cpsat_repair_log,
        "ideal_point": {
            "min_f1": min(f1_vals),
            "min_f2": min(f2_vals),
            "min_f3": min(f3_vals),
        },
    }

    return {"feasible": True, "diagnosis": None, "solutions": dedup, "solve_trace": solve_trace}
