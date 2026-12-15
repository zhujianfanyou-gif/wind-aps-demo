"""WP-6 (BU-1): Wind Parameter Match Assessment & Load Calculation Cycle Engine."""

from __future__ import annotations

import math
from typing import List

from shared.schemas import LoadAssessmentResult, WindParamInput


def assess_wind_load_plan(inp: WindParamInput) -> LoadAssessmentResult:
    """Evaluate wind boundary scenarios (①~⑤), 4 deviation coefficients, match level & T周期."""
    k_vi = (inp.proj_annual_wind_speed - inp.design_annual_wind_speed) / max(inp.design_annual_wind_speed, 1e-6)
    k_p = (inp.proj_air_density - inp.design_air_density) / max(inp.design_air_density, 1e-6)
    k_vo = (inp.proj_extreme_wind_speed - inp.design_extreme_wind_speed) / max(inp.design_extreme_wind_speed, 1e-6)
    k_over = inp.turbulence_exceed_ratio * inp.turbulence_exceed_amplitude

    v_over = inp.proj_annual_wind_speed > inp.design_annual_wind_speed
    p_over = inp.proj_air_density > inp.design_air_density
    turb_over = k_over > 0.0
    vext_over = inp.proj_extreme_wind_speed > inp.design_extreme_wind_speed

    # Classify scenarios ① ~ ⑤ per BU-1 Step 2 rules
    if (not v_over) and (not p_over) and (not turb_over) and (not vext_over):
        scenario_code = "场景①"
        scenario_desc = "项目风参全面低于机组设计安全边界"
        match_level = "良好"
    elif v_over and p_over and turb_over and vext_over:
        scenario_code = "场景②"
        scenario_desc = "项目风参全面高于机组设计安全边界"
        match_level = "不匹配"
    elif v_over and (not p_over) and (not turb_over) and (not vext_over):
        scenario_code = "场景③"
        scenario_desc = "疲劳强度存在风险（仅年平均风速超设计边界）"
        if k_vi < 0.05:
            match_level = "适中"
        elif k_vi <= 0.10:
            match_level = "一般"
        else:
            match_level = "不足"
    elif (not v_over) and (not p_over) and (not turb_over) and vext_over:
        scenario_code = "场景④"
        scenario_desc = "极限强度存在风险（仅极端风速超设计边界）"
        if k_vo < 0.05:
            match_level = "适中"
        elif k_vo <= 0.10:
            match_level = "一般"
        else:
            match_level = "不足"
    else:
        scenario_code = "场景⑤"
        scenario_desc = "多维风参混合超限，结合历史最接近项目载荷综合评估"
        metrics = [max(0.0, k_vi), max(0.0, k_p), max(0.0, k_vo), max(0.0, k_over)]
        in_5_10 = sum(1 for m in metrics if 0.05 <= m <= 0.10)
        gt_10 = sum(1 for m in metrics if m > 0.10)
        if not inp.history_fit_strength_ok or gt_10 >= 2:
            match_level = "不匹配"
        elif gt_10 == 1 or in_5_10 >= 3:
            match_level = "不足"
        elif in_5_10 >= 1:
            match_level = "适中"
        else:
            match_level = "良好"

    # Workload cycle formula: T周期 = T建模 + (N工况 * t单工况)/P并行 + T后处理 + T评审 + T缓冲
    # Convert core-hours / parallel_cores into working days (24h/day cluster run)
    compute_hours = (inp.dlc_case_count * inp.hours_per_case) / max(inp.parallel_cores, 1)
    calc_compute_days = round(compute_hours / 24.0, 2)
    non_review_days = round(
        inp.t_modeling_days + calc_compute_days + inp.t_postprocess_days + inp.t_buffer_days, 2
    )
    review_days = round(inp.t_review_days, 2)
    total_days = round(non_review_days + review_days, 2)

    exceeds_7d = non_review_days > 7.0
    exceeds_2d = review_days > 2.0
    load_output_day = inp.t0_level1_day + int(math.ceil(total_days))

    recs: List[str] = []
    if match_level == "不匹配":
        recs.append("【阻断建议】机组设计边界与项目风参不匹配，建议立即反馈更改机型/叶型方案，或启动控制降载重新评估。")
    elif match_level in ("一般", "不足"):
        recs.append("【降载优先】建议先执行控制策略降载优化后再传递强度校核，减少多轮迭代返工风险。")
    if exceeds_7d:
        recs.append(
            f"【超7天红线】不含评审周期达 {non_review_days} 天（>7天红线），建议增配云端并行核数（当前 {inp.parallel_cores} 核）或分批先出关键工况包络。"
        )
    if exceeds_2d:
        recs.append(f"【超2天评审红线】评审准备+评审周期 {review_days} 天（>2天红线），建议提前组织并行预审。")
    if not recs:
        recs.append("载荷计算周期与机组匹配度均满足管理红线，可按期纳入项目计划基线。")

    return LoadAssessmentResult(
        project_id=inp.project_id,
        scenario_code=scenario_code,
        scenario_desc=scenario_desc,
        k_vi=round(k_vi * 100.0, 2),
        k_p=round(k_p * 100.0, 2),
        k_vo=round(k_vo * 100.0, 2),
        k_over=round(k_over * 100.0, 2),
        match_level=match_level,
        calc_compute_days=calc_compute_days,
        non_review_days=non_review_days,
        review_days=review_days,
        total_days=total_days,
        exceeds_7d_limit=exceeds_7d,
        exceeds_2d_review_limit=exceeds_2d,
        load_output_day=load_output_day,
        recommendations=recs,
    )
