// P1.5: Model Explainer Page (6. 模型原理) — 3-Layer Progressive Disclosure:
// One-liner -> Real-data SVG/ECharts Diagram -> Collapsible KaTeX Math Definition.
// Strictly verified against backend/rules, backend/optimizer, and backend/rd_flow.

import { store } from "./store.js";

let envelopeChart = null;
let resEnvelopeChart = null;
let kneeChart = null;

function cssVar(name, fallback) {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;
}

function renderTex(latex) {
  if (typeof katex !== "undefined") {
    try {
      return katex.renderToString(latex, { displayMode: true, throwOnError: false });
    } catch {}
  }
  return `<pre class="num text-xs overflow-x-auto">${latex}</pre>`;
}

const GLOSSARY = [
  ["ΔT（显性偏差）", "计划完成日 T技 减去综合平衡计划要求日 T平，正值表示滞后天数。"],
  ["ΔL（隐性缓冲缺口）", "供应链采购制造周期 L供 减去剩余交货窗口 (T交 - T技)，正值表示采购时间不足。"],
  ["关键路径（CPM）", "总浮动时间 TF = LS - ES ≤ 0 的任务链，任何延误都会直接推迟项目完工。"],
  ["冻结区（D1–D3）", "未来 1–3 个工作日已派发任务，算法锁定起止日，甘特图禁止拖拽。"],
  ["缓冲调整区（D4–D10）", "未来 4–10 个工作日任务，允许微调但会在 F4 中施加变动惩罚。"],
  ["齿轮组约束", "同一时间窗内人力工时与 Bladed/Sesam 算力核数必须同步满足上限。"],
  ["H常 / H扩", "各专业每日可用常规工时（H常）与最大加班/外协扩容工时（H扩）。"],
  ["帕累托前沿", "四目标互不支配的非支配解集，无法在不恶化其他目标的前提下继续改进单一目标。"],
  ["膝点（方案 C）", "归一化 (F1, F2, F3) 后距理想点 (0, 0, 0) 欧氏距离最小的折中平衡解。"],
  ["C赶工 / C变更 / C违约", "加急模式费用 / 并行模式溢价 / 关键里程碑残余延误对应的合同违约风险敞口。"],
  ["CP-SAT", "Google OR-Tools 整数约束规划求解器，用于精确修复齿轮组硬约束与无解松弛诊断。"],
  ["NSGA-II", "带精英策略的快速非支配排序遗传算法（默认种群 24、迭代 28 代）。"],
  ["TOC 瓶颈启发式", "按风能/塔架瓶颈与项目重要性降序生成初始种群，加速帕累托前沿收敛。"],
  ["里程碑 A", "叶片校核与塔筒校核并行耦合的迭代收敛节点，两者 BOM 发布均不得早于该日。"],
  ["V1.0 基线", "经 4 项合规自检与 9 方限时会签后冻结的唯一受控终版技术准备计划。"],
];

const BOM_MATRIX_ROWS = [
  { label: "良好", match: "良好", marginGt5: true, loadUpd: false, cells: [3, 3, 23, 23] },
  { label: "适中（余量>5%）", match: "适中", marginGt5: true, loadUpd: false, cells: [3, 3, 23, 23] },
  { label: "适中（余量≤5%）", match: "适中", marginGt5: false, loadUpd: false, cells: [7, 7, 27, 27] },
  { label: "一般", match: "一般", marginGt5: false, loadUpd: false, cells: [12, 14, 42, 44] },
  { label: "不足（不更新载荷）", match: "不足", marginGt5: false, loadUpd: false, cells: [17, 19, 57, 59] },
  { label: "不足（需更新载荷）", match: "不足", marginGt5: false, loadUpd: true, cells: [24, 26, 79, 81] },
];

export function renderCapacityEnvelope(containerId, dept = "风能") {
  const el = document.getElementById(containerId);
  if (!el || typeof echarts === "undefined") return;
  const s = store.get();
  if (!s.dataset || !s.beforeLoad) return;

  const isResView = containerId === "resEnvelopeChart";
  let chart = isResView ? resEnvelopeChart : envelopeChart;
  if (!chart || chart.getDom() !== el) {
    if (chart) chart.dispose();
    chart = echarts.init(el);
    if (isResView) resEnvelopeChart = chart;
    else envelopeChart = chart;
  }

  const resObj = (s.dataset.resources || []).find((r) => r.department === dept);
  const hReg = resObj ? resObj.regular_hours_per_day : 16;
  const hMax = resObj ? resObj.regular_hours_per_day + resObj.max_overtime_hours_per_day : 24;
  const sol = store.getSelectedSolution();

  const bPct = s.beforeLoad[dept] || Array(30).fill(0);
  const aPct = sol ? sol.daily_resource_load[dept] || Array(30).fill(0) : null;
  const bHours = bPct.map((p) => Number(((p / 100) * hReg).toFixed(1)));
  const aHours = aPct ? aPct.map((p) => Number(((p / 100) * hReg).toFixed(1))) : null;
  const days = Array.from({ length: 30 }, (_, i) => `D${i + 1}`);

  const text = cssVar("--text-primary", "#e8eef7");
  const sub = cssVar("--text-secondary", "#9cb0cc");
  const grid = cssVar("--grid-line", "rgba(148,163,184,0.12)");
  const risk = cssVar("--risk", "#ef4444");
  const warn = cssVar("--warn", "#f59e0b");

  const series = [
    {
      name: "优化前需求工时",
      type: "bar",
      barGap: "-60%",
      itemStyle: { color: "rgba(148,163,184,0.35)" },
      data: bHours,
      markLine: {
        symbol: "none",
        label: { color: sub, fontSize: 10, formatter: "{b}: {c}h" },
        data: [
          { yAxis: hReg, name: "H常", lineStyle: { color: warn, type: "dashed" } },
          { yAxis: hMax, name: "H常+H扩", lineStyle: { color: risk, width: 1.5 } },
        ],
      },
    },
  ];
  if (aHours) {
    series.push({
      name: `优化后 (${sol.tag})`,
      type: "bar",
      itemStyle: { color: "#003990" },
      data: aHours,
    });
  }

  chart.setOption(
    {
      backgroundColor: "transparent",
      tooltip: { trigger: "axis", axisPointer: { type: "shadow" } },
      legend: { top: 0, right: 8, textStyle: { color: sub, fontSize: 11 } },
      grid: { top: 32, left: 46, right: 64, bottom: 26 },
      xAxis: { type: "category", data: days, axisLabel: { color: sub, fontSize: 10, fontFamily: "JetBrains Mono, monospace" } },
      yAxis: { type: "value", name: "人时/天", nameTextStyle: { color: sub, fontSize: 10 }, axisLabel: { color: sub, fontSize: 10 }, splitLine: { lineStyle: { color: grid } } },
      series,
    },
    true
  );
}

export function renderModelExplainerPage(anchorId = null) {
  const host = document.getElementById("modelExplainerRoot");
  if (!host) return;
  const s = store.get();
  const sol = store.getSelectedSolution();
  const nProj = s.dataset ? s.dataset.active_projects.length : 4;
  const nTasks = s.dataset ? s.dataset.tasks.length : 52;
  const nRes = s.dataset ? s.dataset.resources.length : 8;
  const windCores = (s.dataset?.resources || []).find((r) => r.department === "风能")?.max_compute_cores || 128;

  // Real Heze T04 example for §2
  const hezeT04 = (s.analysis?.deviations || []).find((d) => d.task_id === "DF-2026-003_T04");
  const tTech = hezeT04 ? hezeT04.planned_end : 25;
  const tBase = hezeT04 ? hezeT04.baseline_due_day : 18;
  const dT = hezeT04 ? hezeT04.delta_t : 7;
  const dL = hezeT04 ? hezeT04.delta_l : 0;

  // Active BOM matrix cell from lastRdInput / lastRdLoad
  const rdIn = s.lastRdInput || { safety_margin_pct: 4, needs_third_party: true, needs_load_update: false, needs_design_opt: true };
  const rdMatch = s.lastRdLoad?.match_level || "一般";
  const activeCol = (rdIn.needs_third_party ? 2 : 0) + (rdIn.needs_design_opt ? 1 : 0);

  const bomMatrixHtml = BOM_MATRIX_ROWS.map((row) => {
    const rowHit =
      row.match === rdMatch &&
      (rdMatch !== "适中" || row.marginGt5 === (rdIn.safety_margin_pct > 5)) &&
      (rdMatch !== "不足" || row.loadUpd === Boolean(rdIn.needs_load_update));
    return `
      <tr>
        <td class="font-medium">${row.label}</td>
        ${row.cells
          .map((d, ci) => {
            const hit = rowHit && ci === activeCol;
            const alpha = Math.min(0.65, 0.1 + (d / 85) * 0.55);
            return `<td class="num text-center" style="background: rgba(0,57,144,${alpha.toFixed(2)}); ${hit ? "outline: 2px solid #3898ec; font-weight:700; color:#fff;" : ""}">${d}天</td>`;
          })
          .join("")}
      </tr>`;
  }).join("");

  const mathDetails = (title, tex, note = "") => `
    <details class="mt-3 rounded border p-3" style="border-color: var(--border-default); background: var(--bg-subtle);">
      <summary class="text-xs font-semibold cursor-pointer" style="color: var(--brand-accent);">展开数学定义 · ${title}</summary>
      <div class="mt-2 overflow-x-auto">${renderTex(tex)}</div>
      ${note ? `<div class="mt-2 text-[11px]" style="color: var(--text-muted);">${note}</div>` : ""}
    </details>`;

  host.innerHTML = `
    <!-- §1 模型全景图 -->
    <div id="exp-panorama" class="panel p-4 space-y-3">
      <h2 class="panel-title">1. 模型全景图</h2>
      <p class="text-xs" style="color: var(--text-secondary);">把 ${nProj} 个在执风电项目、${nTasks} 个技术准备节点、${nRes} 个专业与仿真算力放进同一张约束网，找出“又快、又省、又不压垮人”的排期。</p>
      <svg viewBox="0 0 960 120" class="w-full h-auto" style="min-width:700px;">
        <defs><marker id="pArr" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto"><path d="M0,1 L7,4 L0,7 Z" fill="var(--brand-accent)"/></marker></defs>
        <g cursor="pointer" onclick="document.getElementById('exp-rules').scrollIntoView({behavior:'smooth'})">
          <rect x="10" y="14" width="195" height="86" rx="4" fill="var(--bg-elevated)" stroke="#003990" stroke-width="1.5"/>
          <text x="22" y="34" font-size="12" font-weight="700" fill="var(--text-primary)">输入层</text>
          <text x="22" y="54" font-size="11" fill="var(--text-secondary)">${nProj} 项目 · ${nTasks} 节点</text>
          <text x="22" y="72" font-size="11" fill="var(--text-secondary)">${nRes} 专业 · ${windCores} 核算力</text>
          <text x="22" y="90" font-size="10" font-family="JetBrains Mono" fill="var(--text-muted)">TaskNode[]</text>
        </g>
        <line x1="205" y1="57" x2="255" y2="57" stroke="var(--brand-accent)" stroke-width="1.5" marker-end="url(#pArr)"/>
        <g cursor="pointer" onclick="document.getElementById('exp-rules').scrollIntoView({behavior:'smooth'})">
          <rect x="258" y="14" width="195" height="86" rx="4" fill="var(--bg-elevated)" stroke="#003990" stroke-width="1.5"/>
          <text x="270" y="34" font-size="12" font-weight="700" fill="var(--text-primary)">规则层（确定性）</text>
          <text x="270" y="54" font-size="11" fill="var(--text-secondary)">正倒排 + CPM 关键路径</text>
          <text x="270" y="72" font-size="11" fill="var(--text-secondary)">隐性规则 + ΔT/ΔL 预警</text>
          <text x="270" y="90" font-size="10" font-family="JetBrains Mono" fill="var(--text-muted)">DeviationItem[]</text>
        </g>
        <line x1="453" y1="57" x2="503" y2="57" stroke="var(--brand-accent)" stroke-width="1.5" marker-end="url(#pArr)"/>
        <g cursor="pointer" onclick="document.getElementById('exp-objectives').scrollIntoView({behavior:'smooth'})">
          <rect x="506" y="14" width="205" height="86" rx="4" fill="var(--bg-elevated)" stroke="#003990" stroke-width="1.5"/>
          <text x="518" y="34" font-size="12" font-weight="700" fill="var(--text-primary)">优化层（APS 引擎）</text>
          <text x="518" y="54" font-size="11" fill="var(--text-secondary)">NSGA-II 四目标帕累托</text>
          <text x="518" y="72" font-size="11" fill="var(--text-secondary)">CP-SAT 齿轮组修复 + 松弛</text>
          <text x="518" y="90" font-size="10" font-family="JetBrains Mono" fill="var(--text-muted)">OptimizationSolution[]</text>
        </g>
        <line x1="711" y1="57" x2="758" y2="57" stroke="var(--brand-accent)" stroke-width="1.5" marker-end="url(#pArr)"/>
        <g cursor="pointer" onclick="document.getElementById('exp-rd').scrollIntoView({behavior:'smooth'})">
          <rect x="761" y="14" width="188" height="86" rx="4" fill="var(--brand-soft)" stroke="var(--brand-border)" stroke-width="1.5"/>
          <text x="773" y="34" font-size="12" font-weight="700" fill="var(--text-primary)">决策与发布层</text>
          <text x="773" y="54" font-size="11" fill="var(--text-secondary)">A/B/C 三方案与明白账</text>
          <text x="773" y="72" font-size="11" fill="var(--text-secondary)">4 项合规 + 9 方会签</text>
          <text x="773" y="90" font-size="10" font-family="JetBrains Mono" fill="var(--text-muted)">CSV / V1.0 基线</text>
        </g>
      </svg>
    </div>

    <!-- §2 规则层 -->
    <div id="exp-rules" class="panel p-4 space-y-3">
      <h2 class="panel-title">2. 规则层：偏差识别与三级预警（schedule_rules.py）</h2>
      <p class="text-xs" style="color: var(--text-secondary);">先用确定性规则算出每个交付物“按现在的排法会晚几天、给采购留的时间够不够”。</p>
      <div class="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
        <div class="p-3 rounded border space-y-2" style="border-color: var(--border-default); background: var(--bg-subtle);">
          <div class="font-semibold">真实案例时间轴：菏泽混塔 DF-2026-003_T04（混塔筒体图）</div>
          <div class="num">平衡要求 T平 = D${tBase} → 计划完成 T技 = D${tTech} → <b style="color: var(--risk);">显性偏差 ΔT = +${dT} 天</b>（隐性缺口 ΔL = ${dL} 天）</div>
          <div class="text-[11px]" style="color: var(--text-muted);">因混塔供应商三维模型外部提资晚到 D19，导致关键路径 ΔT > 5 天，触发红色重大偏差。</div>
        </div>
        <div class="grid grid-cols-2 gap-2">
          <div class="p-3 rounded border" style="border-color: var(--border-default); background: var(--bg-subtle);">
            <div class="font-semibold">隐性规则 1：大风场通讯图</div>
            <div class="mt-1" style="color: var(--text-secondary);">N &gt; 30 台 → 周期 7 天自动增至 <b class="num">14 天</b>（案例：菏泽 36 台）</div>
          </div>
          <div class="p-3 rounded border" style="border-color: var(--border-default); background: var(--bg-subtle);">
            <div class="font-semibold">隐性规则 2：海外/超合同</div>
            <div class="mt-1" style="color: var(--text-secondary);">二启主要 BOM 自动叠加 <b class="num">+5 天</b>专项评审（案例：乌兹别克）</div>
          </div>
        </div>
      </div>
      ${mathDetails(
        "ΔT / ΔL 与三级预警判定",
        String.raw`\Delta T_i = T^{\text{技}}_i - T^{\text{平}}_i,\quad \Delta L_i = L^{\text{供}}_i - (T^{\text{交}}_{p(i)} - T^{\text{技}}_i),\quad TF_i = LS_i - ES_i \le 0 \Rightarrow i\in\mathcal{C}`,
        "绿：ΔT≤0且ΔL≤0；红：关键路径 ΔT>5或ΔL>5（非关键 >10）；其余为黄。"
      )}
    </div>

    <!-- §3 四大互斥目标 -->
    <div id="exp-objectives" class="panel p-4 space-y-3">
      <h2 class="panel-title">3. 优化层（一）：四大互斥目标与三笔明白账（nsga2_engine.py / cost_calculator.py）</h2>
      <p class="text-xs" style="color: var(--text-secondary);">同时追求四件事：少延误、少花钱、别压垮专业、别天天大改计划——它们互相牵制，所以输出帕累托前沿而非单一解。</p>
      <div class="p-3 rounded border text-xs" style="border-color: var(--border-default); background: var(--bg-subtle);">
        ${
          sol
            ? `<div class="flex flex-wrap justify-between gap-2">
                <span>当前方案 <b>${sol.tag}</b> 明白账拆解：</span>
                <span class="num">F2 = C赶工(<b>${sol.c_expedite_wan}万</b>) + C变更(<b>${sol.c_change_wan}万</b>) = <b>${sol.f2_total_extra_cost_wan}万</b> ｜ 独立风险敞口 C违约 = <b style="color: var(--risk);">${sol.c_penalty_wan}万</b></span>
               </div>`
            : `<span style="color: var(--text-muted);">运行 APS 优化后，此处将显示当前方案的真实三笔明白账拆解。</span>`
        }
      </div>
      ${mathDetails(
        "四目标函数 F1–F4 与违约风险敞口",
        String.raw`\min F_1=\sum w_{p(i)}r_i,\quad \min F_2=C^{\text{赶工}}+C^{\text{变更}},\quad \min F_3=\frac{1}{100}\sum_k \operatorname{Var}(\rho_{k,t}),\quad \min F_4=\sum_{4\le s_i^0\le 10}1.5|s_i-s_i^0|+\sum 2(|\mathcal{P}_{k,t}|-1)^+`,
        "C违约 = Σ V_p · λ_p · max(r_i) 不参与 F2 寻优，专门作为决策对比中的违约风险敞口。"
      )}
    </div>

    <!-- §4 齿轮组硬约束与容量包络图 -->
    <div id="exp-gearbox" class="panel p-4 space-y-3">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <h2 class="panel-title">4. 优化层（二）：CP-SAT 齿轮组硬约束与容量包络（cpsat_repair.py）</h2>
        <select id="expEnvDept" class="ctrl-input">
          <option value="风能" selected>风能（核心瓶颈）</option>
          <option value="塔架">塔架（次瓶颈）</option>
          <option value="机械">机械</option>
          <option value="叶片">叶片</option>
        </select>
      </div>
      <p class="text-xs" style="color: var(--text-secondary);">任何一个方案都必须同时咬合“工序依赖、外部提资、冻结区、人力容量、算力容量”五个硬约束齿，缺一不可。</p>
      <div class="grid grid-cols-2 md:grid-cols-5 gap-2 text-xs text-center">
        ${["工序依赖", "外部提资", "D1–D3冻结区", "人力 Cumulative", "算力 Cumulative"]
          .map(
            (n) => `<div class="p-2.5 rounded border" style="border-color: var(--ok-border); background: var(--ok-bg);"><div class="font-semibold">${n}</div><div class="num text-[11px] mt-0.5" style="color: var(--ok);">${sol ? "CP-SAT 0 违规" : "硬约束已建模"}</div></div>`
          )
          .join("")}
      </div>
      <div id="expEnvelopeChart" class="w-full h-[260px]"></div>
      <div class="p-2.5 rounded border text-xs" style="border-color: var(--warn-border); background: var(--warn-bg);">
        <b>无解最小松弛诊断示例</b>：当人为强锁冲突里程碑触发 INFEASIBLE 时，不报 500 异常，而是求解最小松弛量并输出中文诊断——例如：「冲突诊断（CP-SAT最小松弛求解）：人工锁定任务[DF-2026-003_T04]需松弛偏移 14 天；外部提资[DF-2026-003_T04]需提前到位 3 天。」
      </div>
      ${mathDetails(
        "CP-SAT 累积容量约束与松弛模型",
        String.raw`s_j \ge e_i,\quad s_i \ge D_i^{\text{ext}},\quad \sum_{k(i)=k} h_i(m_i) \le H^{\text{常}}_k + H^{\text{扩}}_k,\quad \sum_{k(i)=k} g_i(m_i) \le G_k`,
        "无解时对锁定/提资/依赖引入非负松弛变量 σ ≥ 0，求解 min Σσ 定位冲突源。"
      )}
    </div>

    <!-- §5 求解流程与前沿解析 -->
    <div id="exp-solver" class="panel p-4 space-y-3">
      <h2 class="panel-title">5. 优化层（三）：TOC + NSGA-II + CP-SAT 求解流水线</h2>
      <p class="text-xs" style="color: var(--text-secondary);">先用瓶颈优先启发式种下高质量起点，再通过非支配排序演化，最后由 CP-SAT 逐个把关并标定 A/B/C 锚点。</p>
      <div class="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div class="lg:col-span-6 space-y-1.5 text-xs">
          ${[
            ["1. TOC 瓶颈启发式初始化", "风能/塔架优先 + 3 确定性种子（全常规/关键加急/分级加速）"],
            ["2. NSGA-II 演化", "种群 24 × 迭代 28 代（优先级变异 12% / 模式变异 8%）"],
            ["3. SGS 串行调度解码", "按拓扑优先级逐一放置任务，初步满足依赖与容量"],
            ["4. 非支配排序 + 拥挤距离", "保留分布均匀的前沿候选解（最多 12 个）"],
            ["5. CP-SAT 精确修复复核", "硬约束违规数严格 = 0，否则淘汰"],
            ["6. A / B / C 锚点打标", "A = min F1；B = min F2；C = 距理想点最近膝点"],
          ]
            .map(
              ([t, d]) => `<div class="p-2 rounded border flex justify-between gap-2" style="border-color: var(--border-default); background: var(--bg-subtle);"><b>${t}</b><span class="num text-[11px]" style="color: var(--text-muted);">${d}</span></div>`
            )
            .join("")}
        </div>
        <div class="lg:col-span-6">
          <div id="expKneeChart" class="w-full h-[250px]"></div>
          <div class="text-[11px] text-center" style="color: var(--text-muted);">前沿解析图：虚线展示方案 C（膝点）距理想点 (min F1, min F2) 的平衡距离</div>
        </div>
      </div>
      ${mathDetails(
        "膝点（方案 C）欧氏距离定义",
        String.raw`x_C = \arg\min_{x\in\mathcal{P}\setminus\{A,B\}} \left(\tilde{F}_1(x)^2 + \tilde{F}_2(x)^2 + \tilde{F}_3(x)^2\right),\qquad \tilde{F}_k = \frac{F_k - \min F_k}{\max F_k - \min F_k}`,
        "参数来源：backend/optimizer/nsga2_engine.py 默认值（pop_size=24, generations=28）。"
      )}
    </div>

    <!-- §6 研发业务单元规则与 16 档 BOM 矩阵 -->
    <div id="exp-rd" class="panel p-4 space-y-3">
      <h2 class="panel-title">6. 研发业务单元计算规则（BU-1～BU-5）与 16 档 BOM 查找矩阵</h2>
      <p class="text-xs" style="color: var(--text-secondary);">从项目风参出发，自动推算载荷周期、16 档 BOM 发布日、里程碑 A 耦合收敛与 BU-5 四批次排期（蓝框为当前工作台命中档位）。</p>
      <div class="overflow-x-auto">
        <table class="data-table">
          <thead>
            <tr>
              <th>匹配度 / 场景档位</th>
              <th class="text-center">无第三方 · 无优化</th>
              <th class="text-center">无第三方 · 需优化</th>
              <th class="text-center">需第三方 · 无优化</th>
              <th class="text-center">需第三方 · 需优化</th>
            </tr>
          </thead>
          <tbody>${bomMatrixHtml}</tbody>
        </table>
      </div>
      ${mathDetails(
        "风参系数、载荷周期与里程碑 A 公式",
        String.raw`K_{vi}=\frac{V_{proj}-V_{design}}{V_{design}},\quad T_{\text{周期}}=T_{\text{建模}}+\frac{N_{\text{工况}}\cdot t_{\text{单工况}}}{24\,P_{\text{并行}}}+T_{\text{后处理}}+T_{\text{缓冲}}+T_{\text{评审}},\quad D_A=\max(D^{\text{叶片}}_{\text{校核}},\,D^{\text{塔筒}}_{\text{校核}})`,
        "硬性红线：不含评审 ≤ 7 天；评审 ≤ 2 天；远程监控 BOM 在 N>30 台时通讯图由 7 天变为 14 天。"
      )}
    </div>

    <!-- §7 术语速查 -->
    <div id="exp-glossary" class="panel p-4 space-y-3">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <h2 class="panel-title">7. 核心术语速查</h2>
        <input id="glossarySearch" placeholder="输入关键词过滤术语（如 膝点 / 齿轮组 / ΔL）..." class="ctrl-input w-64" />
      </div>
      <div class="overflow-x-auto">
        <table class="data-table">
          <thead><tr><th class="w-48">术语</th><th>业务与模型含义</th></tr></thead>
          <tbody id="glossaryBody">
            ${GLOSSARY.map(([k, v]) => `<tr><td class="font-semibold">${k}</td><td style="color: var(--text-secondary);">${v}</td></tr>`).join("")}
          </tbody>
        </table>
      </div>
    </div>`;

  // Bind capacity envelope dept selector
  const sel = document.getElementById("expEnvDept");
  sel?.addEventListener("change", () => renderCapacityEnvelope("expEnvelopeChart", sel.value));
  renderCapacityEnvelope("expEnvelopeChart", sel?.value || "风能");

  // Render Knee Ideal-Point Chart
  renderKneeIdealChart("expKneeChart", s.solutions);

  // Glossary search filter
  const searchEl = document.getElementById("glossarySearch");
  searchEl?.addEventListener("input", () => {
    const q = searchEl.value.trim().toLowerCase();
    const rows = GLOSSARY.filter(([k, v]) => !q || k.toLowerCase().includes(q) || v.toLowerCase().includes(q));
    document.getElementById("glossaryBody").innerHTML = rows
      .map(([k, v]) => `<tr><td class="font-semibold">${k}</td><td style="color: var(--text-secondary);">${v}</td></tr>`)
      .join("");
  });

  if (anchorId) {
    setTimeout(() => document.getElementById(anchorId)?.scrollIntoView({ behavior: "smooth" }), 80);
  }
}

function renderKneeIdealChart(containerId, solutions) {
  const el = document.getElementById(containerId);
  if (!el || typeof echarts === "undefined") return;
  if (!solutions || !solutions.length) {
    el.innerHTML = `<div class="h-full flex items-center justify-center text-xs rounded border" style="border-color: var(--border-default); color: var(--text-muted);">运行 APS 优化后显示真实 12 解前沿与膝点理想距离</div>`;
    return;
  }
  if (!kneeChart || kneeChart.getDom() !== el) {
    if (kneeChart) kneeChart.dispose();
    kneeChart = echarts.init(el);
  }
  const sub = cssVar("--text-secondary", "#9cb0cc");
  const grid = cssVar("--grid-line", "rgba(148,163,184,0.12)");
  const minF1 = Math.min(...solutions.map((x) => x.f1_weighted_delay));
  const minF2 = Math.min(...solutions.map((x) => x.f2_total_extra_cost_wan));
  const solC = solutions.find((x) => x.solution_id === "sol_C") || solutions[0];

  kneeChart.setOption(
    {
      backgroundColor: "transparent",
      grid: { top: 24, left: 48, right: 20, bottom: 36 },
      xAxis: { type: "value", name: "F1", nameTextStyle: { color: sub, fontSize: 10 }, axisLabel: { color: sub, fontSize: 10 }, splitLine: { lineStyle: { color: grid } } },
      yAxis: { type: "value", name: "F2(万)", nameTextStyle: { color: sub, fontSize: 10 }, axisLabel: { color: sub, fontSize: 10 }, splitLine: { lineStyle: { color: grid } } },
      series: [
        {
          type: "scatter",
          symbolSize: 8,
          itemStyle: { color: "#64748b" },
          data: solutions.map((x) => [x.f1_weighted_delay, x.f2_total_extra_cost_wan]),
        },
        {
          type: "scatter",
          symbolSize: 14,
          itemStyle: { color: "#f59e0b" },
          label: { show: true, position: "top", formatter: "膝点 C", color: "#f59e0b", fontSize: 11 },
          data: [[solC.f1_weighted_delay, solC.f2_total_extra_cost_wan]],
        },
        {
          type: "scatter",
          symbol: "diamond",
          symbolSize: 12,
          itemStyle: { color: "#22c55e" },
          label: { show: true, position: "right", formatter: "理想点", color: "#22c55e", fontSize: 10 },
          data: [[minF1, minF2]],
        },
        {
          type: "line",
          symbol: "none",
          lineStyle: { color: "#22c55e", type: "dashed", width: 1.5 },
          data: [
            [minF1, minF2],
            [solC.f1_weighted_delay, solC.f2_total_extra_cost_wan],
          ],
        },
      ],
    },
    true
  );
}

export function resizeExplainerCharts() {
  envelopeChart?.resize();
  resEnvelopeChart?.resize();
  kneeChart?.resize();
}
