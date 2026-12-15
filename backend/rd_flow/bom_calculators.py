"""WP-7 (BU-2 / BU-3 / BU-4): 16-Tier BOM Lead-Time Matrix, Milestone A Convergence & Tower Drawing Chain."""

from __future__ import annotations

from typing import List, Tuple

from shared.schemas import BomPlanInput, SingleBomPlan, TowerDrawingNode


def compute_bom_tier_days(
    match_level: str,
    safety_margin_pct: float,
    needs_third_party: bool,
    needs_load_update: bool,
    needs_design_opt: bool,
) -> Tuple[bool, str, int, int, int, int, int]:
    """Exact 16-tier BOM duration lookup per BU-2/BU-3/BU-4 rules.

    Returns:
        (blocked, check_mode, internal_days, third_party_days, load_update_days, opt_rev_days, total_days)
    """
    if match_level == "不匹配":
        return True, "不匹配-反馈改型", 0, 0, 0, 0, 0

    base_rev = 2  # 标准出图与技术条件发布固定 2 天

    if match_level == "良好":
        internal = 1
        tp = 20 if needs_third_party else 0
        load_upd = 0
        opt_rev = base_rev
        mode = "载荷对比（无需校核）"
    elif match_level == "适中":
        if safety_margin_pct > 5.0:
            internal = 1
            mode = "重点工况比对（安全余量>5%，免校核）"
        else:
            internal = 5
            mode = "重点工况校核（安全余量≤5%，无迭代）"
        tp = 20 if needs_third_party else 0
        load_upd = 0
        opt_rev = base_rev
    elif match_level == "一般":
        internal = 10
        tp = 30 if needs_third_party else 0
        load_upd = 0
        opt_rev = base_rev + (2 if needs_design_opt else 0)
        mode = "全工况校核（1-2轮迭代）"
    else:  # 不足
        internal = 15
        load_upd = 7 if needs_load_update else 0
        if needs_third_party:
            tp = 55 if needs_load_update else 40
        else:
            tp = 0
        opt_rev = base_rev + (2 if needs_design_opt else 0)
        mode = "优化后全工况校核（2-3轮迭代）"

    total = internal + load_upd + tp + opt_rev
    return False, mode, internal, tp, load_upd, opt_rev, total


def build_tower_drawing_chain(inp: BomPlanInput) -> List[TowerDrawingNode]:
    """Build BU-4 tower & anchor bolt drawing/signoff chain (parallel to strength check)."""
    # Hybrid/truss towers start from model readiness date
    base_start = (
        max(inp.load_output_day, inp.tower_model_ready_day or inp.load_output_day)
        if inp.tower_type in ("混塔", "桁架塔")
        else inp.load_output_day
    )

    nodes: List[TowerDrawingNode] = [
        TowerDrawingNode(
            name="锚栓组件图（招标用）",
            start_day=base_start,
            end_day=base_start + 3,
            rule="基础载荷后 +3 天",
        ),
        TowerDrawingNode(
            name="塔筒招标图（招标用）",
            start_day=base_start,
            end_day=base_start + 3,
            rule="塔筒载荷后 +3 天",
        ),
    ]

    # Anchor clamp length -> supplier drawing -> signoff -> tower shell drawing -> bolts
    clamp_start = max(base_start, inp.foundation_req_day)
    clamp_end = clamp_start + 4  # 3-5 天取标准中值 4 天
    supplier_end = clamp_end + 2
    signoff_end = supplier_end + 2
    shell_end = signoff_end + 2
    bolt_end = shell_end + 3

    nodes.extend(
        [
            TowerDrawingNode(name="锚栓夹持长度确认", start_day=clamp_start, end_day=clamp_end, rule="基础设计要求后 3–5 天"),
            TowerDrawingNode(name="锚栓生产图纸（厂家提供）", start_day=clamp_end, end_day=supplier_end, rule="夹持长度确认后 +2 天"),
            TowerDrawingNode(name="锚栓生产图纸-会签版", start_day=supplier_end, end_day=signoff_end, rule="厂家图纸后 +2 天"),
            TowerDrawingNode(name="塔筒筒体生产图纸", start_day=signoff_end, end_day=shell_end, rule="会签版后 +2 天"),
            TowerDrawingNode(name="塔筒连接螺栓BOM", start_day=shell_end, end_day=bolt_end, rule="筒体生产图纸后 +3 天"),
        ]
    )

    # Elevator layout -> attachments & cables
    elev = inp.elevator_plan_day
    top_bot_end = elev + 15
    cable_len_end = top_bot_end + 2
    cable_bom_end = cable_len_end + 3
    full_attach_end = elev + 20

    nodes.extend(
        [
            TowerDrawingNode(name="电气固定柱及顶底段附件图", start_day=elev, end_day=top_bot_end, rule="电梯布置方案后 +15 天"),
            TowerDrawingNode(name="塔筒内电缆长度确认", start_day=top_bot_end, end_day=cable_len_end, rule="顶底段附件图后 +2 天"),
            TowerDrawingNode(name="塔筒控制/动力/防雷电缆BOM", start_day=cable_len_end, end_day=cable_bom_end, rule="电缆长度确认后 +3 天"),
            TowerDrawingNode(name="塔筒附件全套图纸", start_day=elev, end_day=full_attach_end, rule="电梯布置方案后 +20 天"),
        ]
    )
    return nodes


def calculate_core_bom_plans(inp: BomPlanInput) -> Tuple[SingleBomPlan, SingleBomPlan, SingleBomPlan, int, List[TowerDrawingNode]]:
    """Calculate BU-2 Long-Lead, BU-3 Blade, BU-4 Tower BOM plans with Milestone A convergence."""
    blocked, mode, internal, tp, load_upd, opt_rev, total = compute_bom_tier_days(
        inp.match_level,
        inp.safety_margin_pct,
        inp.needs_third_party,
        inp.needs_load_update,
        inp.needs_design_opt,
    )

    if blocked:
        empty = lambda btype: SingleBomPlan(
            bom_type=btype,
            blocked=True,
            check_mode=mode,
            internal_check_days=0,
            third_party_days=0,
            load_update_days=0,
            opt_revision_days=0,
            total_duration_days=0,
            release_day=inp.load_output_day,
            note="机组不匹配，已阻断BOM排程，请先反馈更改机型/叶型/塔型后重算。",
        )
        return empty("长周期部件BOM"), empty("叶片BOM"), empty("塔筒BOM"), inp.load_output_day, []

    # BU-2: Long-Lead BOM (轮毂/机架/主轴/轴承座/主轴轴承/偏变轴承/齿轮箱)
    long_lead = SingleBomPlan(
        bom_type="长周期部件BOM",
        check_mode=mode,
        internal_check_days=internal,
        third_party_days=tp,
        load_update_days=load_upd,
        opt_revision_days=opt_rev,
        total_duration_days=total,
        release_day=inp.load_output_day + total,
        note="覆盖轮毂、机架、主轴、轴承座、主轴轴承、偏变轴承及齿轮箱",
    )

    # BU-3: Blade BOM (add 5d outsourced blade review if applicable)
    blade_extra = 5 if inp.is_outsourced_blade else 0
    blade_check_end = inp.load_output_day + internal + load_upd + tp + blade_extra

    # BU-4: Tower BOM (hybrid/truss starts from tower_model_ready_day)
    tower_start = (
        max(inp.load_output_day, inp.tower_model_ready_day or inp.load_output_day)
        if inp.tower_type in ("混塔", "桁架塔")
        else inp.load_output_day
    )
    tower_check_end = tower_start + internal + load_upd + tp
    drawing_chain = build_tower_drawing_chain(inp)
    drawing_chain_end = max((n.end_day for n in drawing_chain), default=tower_start)

    # Milestone A: parallel/coupled convergence of Blade & Tower checks
    milestone_a_day = max(blade_check_end, tower_check_end)

    blade_release = max(inp.load_output_day + total + blade_extra, milestone_a_day + opt_rev)
    blade_bom = SingleBomPlan(
        bom_type="叶片BOM",
        check_mode=mode + (" + 外购叶片复核5天" if inp.is_outsourced_blade else ""),
        internal_check_days=internal + blade_extra,
        third_party_days=tp,
        load_update_days=load_upd,
        opt_revision_days=opt_rev,
        total_duration_days=blade_release - inp.load_output_day,
        release_day=blade_release,
        note=f"受里程碑A（D{milestone_a_day}，叶片与塔筒耦合收敛）约束，不得早于收敛日发布",
    )

    tower_release = max(milestone_a_day, drawing_chain_end) + opt_rev
    tower_bom = SingleBomPlan(
        bom_type="塔筒BOM",
        check_mode=mode,
        internal_check_days=internal,
        third_party_days=tp,
        load_update_days=load_upd,
        opt_revision_days=opt_rev,
        total_duration_days=tower_release - tower_start,
        release_day=tower_release,
        note=f"取 max(里程碑A D{milestone_a_day}, 图纸链路完工 D{drawing_chain_end}) + {opt_rev}天改图发布",
    )

    return long_lead, blade_bom, tower_bom, milestone_a_day, drawing_chain
