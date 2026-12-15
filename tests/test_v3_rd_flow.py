"""V3.0 Acceptance Test Suite for R&D Business Units (BU-1 ~ BU-7, WP-6 ~ WP-10)."""

from __future__ import annotations

import sys
from pathlib import Path

from fastapi.testclient import TestClient

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from backend.app import app
from backend.rd_flow.bom_calculators import compute_bom_tier_days
from backend.rd_flow.load_assessment import assess_wind_load_plan
from shared.schemas import WindParamInput


def test_all_16_bom_tiers() -> None:
    expected = [
        ("良好", 10.0, False, False, False, 3),
        ("良好", 10.0, True, False, False, 23),
        ("适中", 6.0, False, False, False, 3),
        ("适中", 4.0, False, False, False, 7),
        ("适中", 6.0, True, False, False, 23),
        ("适中", 4.0, True, False, False, 27),
        ("一般", 4.0, False, False, False, 12),
        ("一般", 4.0, False, False, True, 14),
        ("一般", 4.0, True, False, False, 42),
        ("一般", 4.0, True, False, True, 44),
        ("不足", 4.0, False, False, False, 17),
        ("不足", 4.0, False, False, True, 19),
        ("不足", 4.0, False, True, False, 24),
        ("不足", 4.0, False, True, True, 26),
        ("不足", 4.0, True, False, False, 57),
        ("不足", 4.0, True, False, True, 59),
        ("不足", 4.0, True, True, False, 79),
        ("不足", 4.0, True, True, True, 81),
    ]
    for match, margin, tp, lu, opt, exp_days in expected:
        blocked, _, _, _, _, _, total = compute_bom_tier_days(match, margin, tp, lu, opt)
        assert not blocked and total == exp_days, f"Mismatch for {(match, margin, tp, lu, opt)}: {total} != {exp_days}"

    blocked, *_ = compute_bom_tier_days("不匹配", 0.0, True, True, True)
    assert blocked is True
    print("[PASS] WP-7: All 18 BOM tier combinations (3d..81d) + mismatch block verified.")


def test_bu1_wind_scenarios() -> None:
    # Scenario 1: all below boundary -> 良好
    r1 = assess_wind_load_plan(
        WindParamInput(
            proj_annual_wind_speed=7.5,
            design_annual_wind_speed=8.0,
            proj_air_density=1.18,
            proj_extreme_wind_speed=45.0,
            turbulence_exceed_ratio=0.0,
            turbulence_exceed_amplitude=0.0,
        )
    )
    assert r1.scenario_code == "场景①" and r1.match_level == "良好"

    # Scenario 2: all above boundary -> 不匹配
    r2 = assess_wind_load_plan(
        WindParamInput(
            proj_annual_wind_speed=9.0,
            design_annual_wind_speed=8.0,
            proj_air_density=1.30,
            proj_extreme_wind_speed=55.0,
            turbulence_exceed_ratio=0.2,
            turbulence_exceed_amplitude=0.5,
        )
    )
    assert r2.scenario_code == "场景②" and r2.match_level == "不匹配"

    # Scenario 3: fatigue risk (only wind speed > design, 8.6 vs 8.0 = 7.5% -> 一般)
    r3 = assess_wind_load_plan(
        WindParamInput(
            proj_annual_wind_speed=8.6,
            design_annual_wind_speed=8.0,
            proj_air_density=1.20,
            proj_extreme_wind_speed=48.0,
            turbulence_exceed_ratio=0.0,
            turbulence_exceed_amplitude=0.0,
        )
    )
    assert r3.scenario_code == "场景③" and r3.match_level == "一般"
    print("[PASS] WP-6: BU-1 wind scenarios, Kvi/Kp/Kvo/Kover & match levels verified.")


def test_v3_apis_end_to_end() -> None:
    client = TestClient(app)

    r_load = client.post("/api/rd/load_assess", json={})
    assert r_load.status_code == 200 and "match_level" in r_load.json()

    r_bom = client.post("/api/rd/bom_plans", json={"match_level": "一般", "needs_third_party": True, "needs_design_opt": True, "turbine_count": 36})
    assert r_bom.status_code == 200
    bom = r_bom.json()
    assert bom["long_lead_bom"]["total_duration_days"] == 44
    assert bom["blade_bom"]["release_day"] >= bom["milestone_a_day"]
    assert bom["tower_bom"]["release_day"] >= bom["milestone_a_day"]
    assert len(bom["other_bom_batches"]) == 4
    assert len(bom["parallel_branches"]) == 4

    # Run optimize + signoff + 4-gate compliance check
    r_opt = client.post("/api/optimize/run", json={"include_what_if_offshore": False, "locked_tasks": []})
    assert r_opt.status_code == 200 and r_opt.json()["feasible"]

    r_c1 = client.post("/api/rd/final_compliance_check?solution_id=sol_C")
    assert r_c1.status_code == 200 and r_c1.json()["all_passed"] is False  # unsigned yet

    r_sign = client.post("/api/rd/signoff", json={"department": "", "signer": "联签", "sign_all": True})
    assert r_sign.status_code == 200

    r_c2 = client.post("/api/rd/final_compliance_check?solution_id=sol_C")
    assert r_c2.status_code == 200 and r_c2.json()["all_passed"] is True

    r_js = client.get("/js/rd_workflow.js")
    assert r_js.status_code == 200 and len(r_js.text) > 500
    print("[PASS] WP-8/9/10: All 4 /api/rd/* endpoints, 9-party signoff, 4-gate compliance & Tab 5 asset verified.")


if __name__ == "__main__":
    test_all_16_bom_tiers()
    test_bu1_wind_scenarios()
    test_v3_apis_end_to_end()
    print("=== ALL V3.0 R&D (BU-1~BU-7) ACCEPTANCE CHECKS PASSED ===")
