"""Architect End-to-End Integration Acceptance Suite (WP-1 through WP-5)."""

from __future__ import annotations

import json
import sys
import time
from pathlib import Path

from fastapi.testclient import TestClient

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from backend.app import app
from backend.optimizer.cpsat_repair import repair_schedule_with_cpsat, verify_hard_constraints
from backend.rules.schedule_rules import run_deterministic_schedule
from shared.schemas import ProjectInfo, ResourceCapacity, TaskNode


def run_all_acceptance_checks() -> None:
    client = TestClient(app)

    # 1. WP-1 Dataset & Schema Check
    raw = json.loads((ROOT / "data" / "wind_demo_dataset.json").read_text(encoding="utf-8"))
    projects = [ProjectInfo(**p) for p in raw["projects"]]
    resources = [ResourceCapacity(**r) for r in raw["resources"]]
    tasks = [TaskNode(**t) for t in raw["tasks"]]
    assert len(projects) == 5, "Expected 5 wind projects"
    assert len(resources) == 8, "Expected 8 department resource pools"
    assert len(tasks) >= 60, f"Expected >= 60 tasks, got {len(tasks)}"
    assert any(t.is_frozen for t in tasks), "Expected frozen zone tasks"
    print(f"[PASS] WP-1: {len(projects)} projects, {len(resources)} resources, {len(tasks)} tasks validated.")

    # 2. WP-2 Deterministic Rules & Root-Cause Check
    r_dev = client.post("/api/analyze/deviations")
    assert r_dev.status_code == 200
    dev_data = r_dev.json()
    devs = {d["task_id"]: d for d in dev_data["deviations"]}
    assert devs["DF-2026-003_T04"]["alert_level"] == "红色"
    assert devs["DF-2026-003_T04"]["root_cause_type"] == "外部输入滞后"
    assert dev_data["summary"]["bottleneck_peak_load_pct"] > 115.0
    assert len(dev_data["expedite_list"]) >= 1
    print(
        f"[PASS] WP-2: Red={dev_data['summary']['red_count']}, Yellow={dev_data['summary']['yellow_count']}, "
        f"Bottleneck={dev_data['summary']['bottleneck_department']} ({dev_data['summary']['bottleneck_peak_load_pct']}%)."
    )

    # 3. WP-3 Multi-Objective Optimization + What-If Offshore + CP-SAT Hard Constraints
    t0 = time.perf_counter()
    r_opt = client.post("/api/optimize/run", json={"include_what_if_offshore": True, "locked_tasks": []})
    elapsed = time.perf_counter() - t0
    assert r_opt.status_code == 200
    opt_data = r_opt.json()
    assert opt_data["feasible"] is True
    assert opt_data["what_if_impact"] is not None
    trace = opt_data.get("solve_trace")
    assert trace is not None and len(trace["generation_history"]) == 29
    assert all(x["hard_violations"] == 0 for x in trace["cpsat_repair_log"] if x["kept"])
    sol_by_tag = {s["tag"]: s for s in opt_data["solutions"]}
    assert {"方案A-保交期", "方案B-保成本", "方案C-折中平衡"}.issubset(sol_by_tag.keys())
    assert sol_by_tag["方案A-保交期"]["f1_weighted_delay"] <= sol_by_tag["方案B-保成本"]["f1_weighted_delay"]
    assert sol_by_tag["方案B-保成本"]["f2_total_extra_cost_wan"] <= sol_by_tag["方案A-保交期"]["f2_total_extra_cost_wan"]

    sched_tasks_all = run_deterministic_schedule(projects, tasks)
    for tag in ("方案A-保交期", "方案B-保成本", "方案C-折中平衡"):
        s = sol_by_tag[tag]
        sched = {st["task_id"]: (st["start"], st["end"]) for st in s["scheduled_tasks"]}
        modes = {st["task_id"]: st["selected_mode"] for st in s["scheduled_tasks"]}
        viols = verify_hard_constraints(sched_tasks_all, resources, sched, modes)
        assert len(viols) == 0, f"{tag} hard constraint violations: {viols}"

    inf = repair_schedule_with_cpsat(
        projects,
        sched_tasks_all,
        resources,
        {t.task_id: "normal" for t in sched_tasks_all},
        locked_tasks={"DF-2026-003_T04": 2},
    )
    assert inf["feasible"] is False and "冲突诊断" in inf["diagnosis"]
    print(f"[PASS] WP-3: {len(opt_data['solutions'])} Pareto solutions in {elapsed:.2f}s, 0 hard violations, relaxation OK.")

    # 4. WP-4 Drag Guard, Baseline Approval, CSV Export & Reset
    r_drag = client.post(
        "/api/gantt/validate_drag",
        json={"solution_id": "sol_C", "task_id": "DF-2026-003_T04", "new_start": 2},
    )
    assert r_drag.status_code == 200 and r_drag.json()["valid"] is False

    r_app = client.post(
        "/api/baseline/approve",
        json={"solution_id": "sol_C", "approver": "项目计划员-张工", "comment": "同意采用方案C"},
    )
    assert r_app.status_code == 200 and r_app.json()["baseline_status"] == "V1.0 基线已冻结"

    r_csv = client.get("/api/export/decision_table?solution_id=sol_C")
    assert r_csv.status_code == 200 and r_csv.content.startswith(b"\xef\xbb\xbf")
    csv_text = r_csv.content.decode("utf-8-sig")
    for col in ("工程号", "项目名称", "赶工成本(万元)", "变更溢价(万元)", "违约风险(万元)"):
        assert col in csv_text

    r_reset = client.post("/api/dataset/reset")
    assert r_reset.status_code == 200 and r_reset.json()["baseline_status"] == "草稿态"
    print("[PASS] WP-4: Drag guard, Maker-Checker V1.0 freeze, UTF-8 BOM CSV export & reset passed.")

    # 5. WP-5 Frontend Static Hosting Check
    for path in ("/", "/js/api_client.js", "/js/charts.js", "/js/gantt.js"):
        r_fe = client.get(path)
        assert r_fe.status_code == 200 and len(r_fe.text) > 200, f"Frontend asset failed: {path}"
    print("[PASS] WP-5: Frontend HTML and ES6 modules served cleanly by FastAPI.")
    print("=== ALL WP-1 TO WP-5 E2E ACCEPTANCE CHECKS PASSED ===")


if __name__ == "__main__":
    run_all_acceptance_checks()
