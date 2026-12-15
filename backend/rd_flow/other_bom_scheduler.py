"""WP-8 (BU-5): Other Major Components 4-Scenario / 4-Batch & Independent Parallel Branch Scheduler."""

from __future__ import annotations

from typing import List, Tuple

from shared.schemas import BomPlanInput, OtherBomBatch


def schedule_other_major_boms(inp: BomPlanInput) -> Tuple[str, List[OtherBomBatch], List[OtherBomBatch]]:
    """Classify project scenario (4 classes) and compute 4 main batches + 4 parallel branches."""
    t0 = inp.t0_level2_day

    if inp.is_overseas:
        scenario = "海外项目"
        inc1 = inp.special_review_increment_days
        inc2 = inp.special_review_increment_days
        inc3 = inp.special_review_increment_days
        b4_delta = 5
    elif inp.has_over_contract or inp.is_new_platform_first:
        scenario = "超合同/新机型首台套项目"
        inc1 = inp.special_review_increment_days
        inc2 = inp.special_review_increment_days
        inc3 = inp.special_review_increment_days
        b4_delta = 5
    elif inp.option_count >= 3 or inp.has_multi_platform:
        scenario = "多选配混排项目"
        inc1 = 2
        inc2 = 2
        inc3 = 3
        b4_delta = 5
    else:
        scenario = "常规标准项目"
        inc1 = 0
        inc2 = 0
        inc3 = 0
        b4_delta = 3

    b1_due = t0 + 3 + inc1
    b2_due = t0 + 5 + inc2
    b3_due = t0 + 7 + inc3
    b4_due = b2_due + b4_delta

    batches = [
        OtherBomBatch(
            batch_name="第一批次：主要部件类BOM",
            scope_summary="吊装方式、变桨/滑环、三大状态监测、机械5项、控制6项、电气8项",
            due_day=b1_due,
            rule_formula=f"T0(D{t0}) + 3天" + (f" + {inc1}天({scenario}缓冲/专项)" if inc1 else ""),
        ),
        OtherBomBatch(
            batch_name="第二批次：主要部件BOM整体定版",
            scope_summary="全量主要部件接口收口与整体定版",
            due_day=b2_due,
            rule_formula=f"T0(D{t0}) + 5天" + (f" + {inc2}天({scenario}缓冲/专项)" if inc2 else ""),
        ),
        OtherBomBatch(
            batch_name="第三批次：辅控与原理图类BOM",
            scope_summary="主控原理图、视频监控、无线网络、纵向加密、辅助变、盐雾过滤、智慧螺栓等",
            due_day=b3_due,
            rule_formula=f"T0(D{t0}) + 7天" + (f" + {inc3}天({scenario}适配/专项)" if inc3 else ""),
        ),
        OtherBomBatch(
            batch_name="第四批次：工艺与工装类BOM",
            scope_summary="机械工装支架BOM、机械专用装备BOM",
            due_day=b4_due,
            rule_formula=f"第二批次定版(D{b2_due}) + {b4_delta}天",
        ),
    ]

    comm_days = 14 if inp.turbine_count > 30 else 7
    remote_due = inp.cable_route_day + comm_days + inp.project_confirm_days + 7
    logo_due = inp.logo_vector_day + 3 + inp.project_confirm_days + 1 + 1
    hoist_handover_due = max(1, inp.hoisting_plan_day - 15)
    site_process_due = inp.bid_config_list_day + 15

    parallel_branches = [
        OtherBomBatch(
            batch_name="并行支线1：远程监控系统BOM",
            scope_summary=f"风场通讯图初版({comm_days}天，N={inp.turbine_count}台) → 项目确认 → 7天定版",
            due_day=remote_due,
            rule_formula=f"光缆路由(D{inp.cable_route_day}) + {comm_days}天 + 确认{inp.project_confirm_days}天 + 7天",
        ),
        OtherBomBatch(
            batch_name="并行支线2：机舱LOGO与视觉BOM",
            scope_summary="3天初稿 → 项目确认 → 1天定版 → 1天传供应链",
            due_day=logo_due,
            rule_formula=f"LOGO矢量图(D{inp.logo_vector_day}) + 3天 + 确认{inp.project_confirm_days}天 + 2天",
        ),
        OtherBomBatch(
            batch_name="并行支线3：供安调/业主技术提资清单",
            scope_summary="面向现场吊装与业主验收的技术资料包",
            due_day=hoist_handover_due,
            rule_formula=f"计划吊装日(D{inp.hoisting_plan_day}) - 15天（倒排）",
        ),
        OtherBomBatch(
            batch_name="并行支线4：现场工艺文件目录",
            scope_summary="随定标配置清单衔接输出",
            due_day=site_process_due,
            rule_formula=f"定标配置清单日(D{inp.bid_config_list_day}) + 15天",
        ),
    ]

    return scenario, batches, parallel_branches
