from typing import Dict, List, Literal, Optional
from pydantic import BaseModel


class ProjectInfo(BaseModel):
    project_id: str                 # 工程号，如 "DF-2026-003"
    project_name: str               # 如 "国家电投山东菏泽180MW混塔项目"
    turbine_platform: str           # 机型平台，如 "DEW-5.0MW" / "DEW-10MW-Offshore"
    tower_type: Literal["钢塔", "混塔", "桁架塔", "单桩基础"]
    turbine_count: int              # 机组台数 N（N>30触发通讯图+7天）
    is_overseas: bool = False       # 是否海外项目
    has_over_contract: bool = False # 是否有超合同需求
    is_what_if_candidate: bool = False # 是否为紧急插单模拟候选项目
    importance_weight: float        # 项目重要性权重 W重要 (1.0 ~ 5.0)
    contract_value_wan: float       # 合同总价（万元）
    daily_penalty_rate: float       # 日逾期违约金率（如 0.0005 表示万分之五）
    t0_level1_day: int              # 一级启动会纪要签发日（相对第0天）
    t0_level2_day: int              # 二级启动会纪要签发日
    delivery_deadlines: Dict[str, int] # 叶片/塔筒/锚栓/整机合同交货日


class TaskMode(BaseModel):
    mode_id: Literal["normal", "parallel", "expedite"]
    duration_days: int              # 该模式下的工期（天）
    man_hours_per_day: float        # 每日需专业工程师工时
    compute_cores_needed: int = 0   # 需仿真算力核数（Bladed/Sesam）
    extra_cost_wan: float = 0.0     # 启用该模式的额外成本（万元）


class TaskNode(BaseModel):
    task_id: str                    # 全局唯一ID，如 "DF-2026-003_T04"
    project_id: str
    wbs_code: str                   # 如 "S2-载荷输出", "S3-混塔筒体图", "P4-风场通讯图"
    task_name: str
    stage: Literal["主线-一启", "主线-基础塔筒", "主线-电梯附件", "主线-二启主要BOM", "并行支线"]
    department: Literal["风能", "机械", "叶片", "塔架", "控制", "电气", "智慧", "工艺"]
    dependency_type: Literal["顺序依赖项", "外部触发并行项"]
    predecessors: List[str]         # 前置 task_id 列表
    external_input_day: Optional[int] = None # 外部提资预计到位日
    external_input_name: Optional[str] = None
    min_physical_days: int          # 刚性物理最短周期底线
    supply_lead_days: int = 0       # 对应供应链采购制造周期 L供（用于算ΔL）
    baseline_due_day: int           # 《初版综合平衡计划》要求最晚完成日 T平
    planned_start: int              # 初始排期开始日
    planned_end: int                # 初始排期完成日 T技
    is_critical: bool = False       # 是否关键路径
    is_frozen: bool = False         # 是否落入冻结区（未来1-3天）
    modes: List[TaskMode]           # 可选执行模式列表


class ResourceCapacity(BaseModel):
    department: str
    regular_hours_per_day: float    # 常规可用工时 H常
    max_overtime_hours_per_day: float # 最大加班/外协扩容工时 H扩
    max_compute_cores: int = 0      # 仿真算力上限（风能/塔架适用）
    hourly_overtime_cost_wan: float # 单位加班/外协成本（万元/人日）


class DeviationItem(BaseModel):
    task_id: str
    project_id: str
    task_name: str
    department: str
    planned_end: int                # T技
    baseline_due_day: int           # T平
    delta_t: int                    # 显性偏差 ΔT = T技 - T平
    delta_l: int                    # 隐性供货缓冲缺口 ΔL
    alert_level: Literal["绿色", "黄色", "红色"]
    root_cause_type: Optional[Literal["外部输入滞后", "供应链与定标卡点", "技术校核与非标适配", "多项目并行资源冲突"]] = None
    root_cause_detail: str = ""
    upstream_blocker_id: Optional[str] = None


class OptimizationSolution(BaseModel):
    solution_id: str
    tag: Literal["方案A-保交期", "方案B-保成本", "方案C-折中平衡", "帕累托前沿解"]
    f1_weighted_delay: float        # 目标F1：加权总延误天数
    f2_total_extra_cost_wan: float  # 目标F2：C赶工 + C变更（万元）
    f3_load_variance: float         # 目标F3：全院专业负荷方差
    f4_stability_penalty: float     # 目标F4：跨机型切换与计划变动惩罚
    c_expedite_wan: float           # 加急赶工与外协成本 C赶工
    c_change_wan: float             # 变更与抢工溢价成本 C变更
    c_penalty_wan: float            # 残余延误违约风险成本 C违约
    scheduled_tasks: List[Dict]     # 每个任务的优化后 start, end, selected_mode, residual_delay
    daily_resource_load: Dict[str, List[float]] # 各专业每日负荷率序列（画热力图）


# ── V3.0 R&D Business Unit (BU-1 ~ BU-7) Contracts ──────────────────────────

MatchLevel = Literal["良好", "适中", "一般", "不足", "不匹配"]


class WindParamInput(BaseModel):
    project_id: str = "DF-2026-003"
    project_name: str = "国家电投山东菏泽180MW混塔大风场项目"
    turbine_platform: str = "DEW-5.0MW"
    tower_type: Literal["钢塔", "混塔", "桁架塔", "单桩基础"] = "混塔"
    t0_level1_day: int = 1
    # Project vs Design boundary wind parameters
    proj_annual_wind_speed: float = 8.4      # m/s
    design_annual_wind_speed: float = 8.0    # m/s
    proj_air_density: float = 1.21           # kg/m3
    design_air_density: float = 1.225        # kg/m3
    proj_extreme_wind_speed: float = 48.0    # m/s
    design_extreme_wind_speed: float = 50.0  # m/s
    turbulence_exceed_ratio: float = 0.08    # Rover (0~1)
    turbulence_exceed_amplitude: float = 0.4 # mean(aover) (0~1)
    history_fit_strength_ok: bool = True     # 历史最接近项目强度是否满足
    # Load calculation workload parameters
    t_modeling_days: float = 1.5
    dlc_case_count: int = 1200
    hours_per_case: float = 0.25             # 单工况耗时（核·小时）
    parallel_cores: int = 64                 # 可用并行核数
    t_postprocess_days: float = 1.2
    t_review_days: float = 1.5
    t_buffer_days: float = 0.8


class LoadAssessmentResult(BaseModel):
    project_id: str
    scenario_code: str                       # 场景① ~ 场景⑤
    scenario_desc: str
    k_vi: float                              # 年均风速偏差率
    k_p: float                               # 空气密度偏差率
    k_vo: float                              # 极端风速偏差率
    k_over: float                            # 湍流超限度 Rover * mean(aover)
    match_level: MatchLevel
    calc_compute_days: float                 # (N工况*t单工况)/P并行 折算天数
    non_review_days: float                   # 不含评审总周期
    review_days: float
    total_days: float
    exceeds_7d_limit: bool
    exceeds_2d_review_limit: bool
    load_output_day: int                     # 载荷初版输出日
    recommendations: List[str]


class BomPlanInput(BaseModel):
    project_id: str = "DF-2026-003"
    match_level: MatchLevel = "一般"
    load_output_day: int = 8
    safety_margin_pct: float = 4.0           # 部件强度安全余量 (%)
    needs_third_party: bool = True
    needs_load_update: bool = False
    needs_design_opt: bool = True
    is_outsourced_blade: bool = False
    tower_type: Literal["钢塔", "混塔", "桁架塔", "单桩基础"] = "混塔"
    tower_model_ready_day: Optional[int] = 15
    foundation_req_day: int = 10
    elevator_plan_day: int = 12
    # BU-5 Other Major BOM inputs
    t0_level2_day: int = 15
    option_count: int = 3
    has_multi_platform: bool = False
    has_over_contract: bool = False
    is_new_platform_first: bool = False
    is_overseas: bool = False
    special_review_increment_days: int = 5
    turbine_count: int = 36
    cable_route_day: int = 6
    logo_vector_day: int = 8
    project_confirm_days: int = 3
    hoisting_plan_day: int = 65
    bid_config_list_day: int = 22


class SingleBomPlan(BaseModel):
    bom_type: Literal["长周期部件BOM", "叶片BOM", "塔筒BOM"]
    blocked: bool = False
    check_mode: str
    internal_check_days: int
    third_party_days: int
    load_update_days: int
    opt_revision_days: int
    total_duration_days: int
    release_day: int
    note: str = ""


class TowerDrawingNode(BaseModel):
    name: str
    start_day: int
    end_day: int
    rule: str


class OtherBomBatch(BaseModel):
    batch_name: str
    scope_summary: str
    due_day: int
    rule_formula: str


class FullBomPlanResponse(BaseModel):
    project_id: str
    match_level: MatchLevel
    blocked_for_redesign: bool
    long_lead_bom: SingleBomPlan
    blade_bom: SingleBomPlan
    tower_bom: SingleBomPlan
    milestone_a_day: int
    tower_drawing_chain: List[TowerDrawingNode]
    other_bom_scenario: str
    other_bom_batches: List[OtherBomBatch]
    parallel_branches: List[OtherBomBatch]


class ComplianceCheckItem(BaseModel):
    name: Literal["一致性校验", "完整性校验", "逻辑性校验", "可考核性校验"]
    passed: bool
    detail: str


class UrgentTaskMeasure(BaseModel):
    task_id: str
    project_id: str
    task_name: str
    department: str
    normal_days: int
    optimized_days: int
    compression_pct: float
    safeguard_measure: str


class DepartmentSignoff(BaseModel):
    department: str
    signed: bool = False
    signer: str = ""
    signed_at: Optional[str] = None
    comment: str = ""

