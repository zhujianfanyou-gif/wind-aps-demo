"""WP-3: Three-Category Residual Conflict Cost Calculator (C赶工, C变更, C违约)."""

from __future__ import annotations

from collections import defaultdict
from typing import Dict, List, Tuple

from shared.schemas import ProjectInfo, TaskNode


def calculate_solution_costs(
    projects: List[ProjectInfo],
    scheduled_tasks: List[Dict],
    task_map: Dict[str, TaskNode] | None = None,
) -> Tuple[float, float, float]:
    """Calculate (c_expedite_wan, c_change_wan, c_penalty_wan).

    - c_expedite_wan: sum of extra_cost_wan for tasks using 'expedite' mode.
    - c_change_wan:   sum of extra_cost_wan for tasks using 'parallel' mode.
    - c_penalty_wan:  sum over projects of (contract_value_wan * daily_penalty_rate * project_residual_delay).
    """
    proj_map = {p.project_id: p for p in projects}
    c_expedite = 0.0
    c_change = 0.0
    project_max_delay: Dict[str, int] = defaultdict(int)

    for st in scheduled_tasks:
        mode = st.get("selected_mode", "normal")
        extra_cost = float(st.get("extra_cost_wan", 0.0))
        if extra_cost == 0.0 and task_map and st["task_id"] in task_map:
            t_obj = task_map[st["task_id"]]
            m_obj = next((m for m in t_obj.modes if m.mode_id == mode), t_obj.modes[0])
            extra_cost = m_obj.extra_cost_wan

        if mode == "expedite":
            c_expedite += extra_cost
        elif mode == "parallel":
            c_change += extra_cost

        res_delay = int(st.get("residual_delay", 0))
        pid = st["project_id"]
        is_crit = bool(st.get("is_critical", True))
        if is_crit and res_delay > project_max_delay[pid]:
            project_max_delay[pid] = res_delay

    c_penalty = 0.0
    for pid, max_delay in project_max_delay.items():
        if max_delay > 0 and pid in proj_map:
            p = proj_map[pid]
            c_penalty += p.contract_value_wan * p.daily_penalty_rate * max_delay

    return round(c_expedite, 2), round(c_change, 2), round(c_penalty, 2)
