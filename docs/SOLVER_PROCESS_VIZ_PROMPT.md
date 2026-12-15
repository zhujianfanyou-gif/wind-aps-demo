# 补充提示词：APS 优化求解过程真实可视化（后端真实埋点 + 前端演化回放）

> **定位**：作为 `FRONTEND_REDESIGN_PROMPT.md` 与 `FRONTEND_MODEL_EXPLAINER_PROMPT.md` 的补充任务包，专门解决“算法求解过程黑盒化”问题，让总师和计划员直观看到 **TOC 启发式初始化 → NSGA-II 28 代帕累托前沿推进 → OR-Tools CP-SAT 齿轮组硬约束修复 → A/B/C 膝点标定** 的**真实计算过程**。
>
> **铁律**：**绝不造假数据、绝不画虚假收敛动画**。所有演化点位、收敛曲线与 CP-SAT 修复耗时必须来自后端真实求解过程中采集的 `solve_trace`。

---

## 一、 后端最小化真实埋点（向后兼容，不破坏现有 11 个 API 契约）

### 1.1 `backend/optimizer/nsga2_engine.py`
在 `run_nsga2_optimization()` 中增加轻量级真实追踪对象 `solve_trace`（开销 < 5ms）：
- `stage_timings_ms`: 各阶段真实耗时 `{ "toc_init": float, "nsga2_evolution": float, "cpsat_repair": float, "anchor_tagging": float, "total": float }`；
- `generation_history`: 数组，记录 `gen = 0, 1, ..., generations` 每一代的真实指标：
  ```json
  {
    "gen": 0,
    "best_f1": 154.5,
    "best_f2": 0.0,
    "best_f3": 14.2,
    "front0_size": 9,
    "front0_points": [[154.5, 287.5], [1222.5, 50.0], [1565.0, 0.0]]
  }
  ```
  （为控制 JSON 体积，`front0_points` 可每代记录前 15 个去重非支配前沿点 `[f1, f2]`）；
- `cpsat_repair_log`: 数组，记录送入 CP-SAT 修复的每个候选解的真实结果：
  ```json
  {
    "candidate_idx": 1,
    "feasible": true,
    "solve_ms": 18.4,
    "hard_violations": 0,
    "f1": 154.5,
    "f2": 287.5,
    "kept": true
  }
  ```
- `ideal_point`: `{ "min_f1": float, "min_f2": float, "min_f3": float }`，用于前端画膝点 C 到理想点的真实欧氏距离线。

### 1.2 `backend/app.py`
- `POST /api/optimize/run` 返回值中仅追加一个可选字段 `"solve_trace": res.get("solve_trace")`，原有 `feasible / diagnosis / solutions / before_load / what_if_impact` 字段结构 100% 保持不变。

---

## 二、 前端求解过程可视化设计（工业仪表风格，东方蓝 `#003990`）

在 **④ 优化决策页**（帕累托三联图下方新增可折叠面板 **「算法求解过程回放（TOC → NSGA-II → CP-SAT）」**）及 **⑥ 模型原理 §5** 中统一复用该组件：

### 2.1 顶部：四阶段真实耗时流水线条
- 横向 4 个精密工艺块，显示真实毫秒耗时（等宽字体 `tabular-nums`）：
  1. `1. TOC 瓶颈启发式`（`xx ms` · 注入 3 确定性种子 + 瓶颈优先种群）
  2. `2. NSGA-II 演化`（`xx ms` · 24 种群 × 28 代非支配排序）
  3. `3. CP-SAT 齿轮组修复`（`xx ms` · 逐解校验人力/算力/依赖/冻结区，0 违规）
  4. `4. A/B/C 膝点标定`（`xx ms` · 归一化理想点欧氏距离排序）

### 2.2 左侧（55%）：帕累托前沿逐代推进回放图（ECharts）
- **交互控制栏**：`[播放 / 暂停]` 按钮 + 代数滑块（`Gen 0` ～ `Gen 28`）+ 速度切换（`1x / 2x`）+ 当前代数等宽读数（如 `Gen 14 / 28 · 前沿解数 11`）。
- **视觉表达**：
  - 淡灰色保留 `Gen 0` 初始前沿轮廓作为参照底影；
  - 东方蓝（`#003990`）高亮当前播放代数 `Gen k` 的非支配前沿散点与折线；
  - 播放至末代（`Gen 28`）时，自动叠加标出经 CP-SAT 修复通过的 **A / B / C 三个锚点** 与理想点虚线。

### 2.3 右侧（45%）：真实多目标收敛曲线（ECharts 双 Y 轴折线）
- X 轴：`Gen 0` ～ `Gen 28`（与左侧滑块联动，显示当前播放代数的竖向基准标线 `markLine`）；
- 左 Y 轴：`best_f1`（最优加权延误，东方蓝实线）；
- 右 Y 轴：`best_f3`（最优负荷方差，琥珀色虚线）与 `front0_size`（前沿解规模，浅灰细柱）。

### 2.4 底部：CP-SAT 齿轮组修复审计条
- 紧凑单行或折叠表格，展示每个送审候选解的：`候选编号`、`CP-SAT 求解耗时(ms)`、`硬约束违规数（严格为 0 标绿）`、`最终入围状态（入围 / 去重淘汰）`。

---

## 三、 设计约束与验收标准
1. **零构建、零 Emoji**：沿用 `tokens.css` 双主题变量与 1.5px 线性 SVG 图标（播放/暂停/重置图标）。
2. **未求解空状态**：未点击「运行 APS 优化」前，展示简短占位提示与「运行 APS 优化」按钮，不渲染任何假曲线。
3. **测试兼容**：新增 `solve_trace` 后，`tests/test_e2e_integration.py` 与 `tests/test_v3_rd_flow.py` 必须 100% 通过，且新增断言验证 `len(solve_trace["generation_history"]) == 29`（Gen 0..28）与 `all(x["hard_violations"] == 0 for x in cpsat_repair_log if x["kept"])`。
