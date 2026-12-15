// Real APS Solver Process Visualization (TOC -> NSGA-II -> CP-SAT -> A/B/C Tagging)
// Uses 100% real backend solve_trace data — zero fabricated convergence animations.

let evoChart = null;
let convChart = null;
let playTimer = null;

const traceUI = {
  genIdx: 0,
  playing: false,
  speedMs: 280, // 1x = 280ms/gen, 2x = 140ms/gen
};

function cssVar(name, fallback) {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;
}

function stopPlayback() {
  if (playTimer) {
    clearInterval(playTimer);
    playTimer = null;
  }
  traceUI.playing = false;
}

export function renderSolverTracePanel(containerId, solveTrace, solutions) {
  const host = document.getElementById(containerId);
  if (!host) return;
  stopPlayback();

  if (!solveTrace || !solveTrace.generation_history?.length) {
    host.innerHTML = `<div class="p-4 text-xs text-center" style="color: var(--text-muted);">运行 APS 优化后，此处将展示 TOC 启发式、NSGA-II 逐代前沿推进与 CP-SAT 修复的真实求解过程。</div>`;
    return;
  }

  const hist = solveTrace.generation_history;
  const maxGen = hist.length - 1;
  traceUI.genIdx = maxGen; // Start on final converged generation, user can play from Gen 0 or scrub

  const tm = solveTrace.stage_timings_ms || {};
  const stages = [
    ["1. TOC 瓶颈启发式", `${tm.toc_init ?? "-"} ms`, `种群 ${solveTrace.pop_size} · 3 确定性种子`],
    ["2. NSGA-II 多代演化", `${tm.nsga2_evolution ?? "-"} ms`, `${solveTrace.generations} 代非支配排序`],
    ["3. CP-SAT 齿轮组修复", `${tm.cpsat_repair ?? "-"} ms`, `${(solveTrace.cpsat_repair_log || []).filter((x) => x.kept).length} 个 0 违规解`],
    ["4. A/B/C 膝点标定", `${tm.anchor_tagging ?? "-"} ms`, `总耗时 ${tm.total ?? "-"} ms`],
  ];

  const auditRows = (solveTrace.cpsat_repair_log || [])
    .map(
      (r) => `
      <tr>
        <td class="num">#${r.candidate_idx}</td>
        <td class="num">${r.solve_ms} ms</td>
        <td class="num" style="color:${r.hard_violations === 0 ? "var(--ok)" : "var(--risk)"};">${r.hard_violations === 0 ? "0 违规" : `${r.hard_violations} 违规`}</td>
        <td class="num">${r.f1 != null ? r.f1 : "-"}</td>
        <td class="num">${r.f2 != null ? `${r.f2}万` : "-"}</td>
        <td><span class="badge ${r.kept ? "badge-ok" : "badge-neutral"}">${r.reason}</span></td>
      </tr>`
    )
    .join("");

  host.innerHTML = `
    <div class="space-y-4">
      <!-- 4-Stage Real Millisecond Pipeline -->
      <div class="grid grid-cols-2 lg:grid-cols-4 gap-2 text-xs">
        ${stages
          .map(
            ([t, ms, sub]) => `
          <div class="p-2.5 rounded border" style="background: var(--bg-subtle); border-color: var(--border-default);">
            <div class="flex items-center justify-between">
              <span class="font-semibold">${t}</span>
              <span class="num font-bold" style="color: var(--brand-accent);">${ms}</span>
            </div>
            <div class="text-[11px] mt-0.5" style="color: var(--text-muted);">${sub}</div>
          </div>`
          )
          .join("")}
      </div>

      <!-- Playback Controls -->
      <div class="flex flex-wrap items-center justify-between gap-3 px-3 py-2 rounded border text-xs" style="background: var(--bg-subtle); border-color: var(--border-default);">
        <div class="flex items-center gap-2">
          <button id="btnTracePlay" class="btn btn-primary" style="height:28px; padding:0 10px;">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><polygon points="6 4 20 12 6 20 6 4"></polygon></svg>
            <span id="tracePlayLabel">播放演化</span>
          </button>
          <button id="btnTraceSpeed" class="btn btn-secondary num" style="height:28px; padding:0 8px;">1x</button>
        </div>
        <div class="flex-1 min-w-[200px] flex items-center gap-3">
          <span class="num text-[11px]" style="color: var(--text-muted);">Gen 0</span>
          <input id="traceGenSlider" type="range" min="0" max="${maxGen}" value="${traceUI.genIdx}" class="flex-1 accent-[#003990]" />
          <span class="num text-[11px]" style="color: var(--text-muted);">Gen ${maxGen}</span>
        </div>
        <div id="traceGenReadout" class="num font-semibold" style="color: var(--brand-accent);"></div>
      </div>

      <!-- Two Charts: Left Frontier Evolution Playback (55%), Right Convergence Curve (45%) -->
      <div class="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div class="lg:col-span-7 rounded border p-2" style="border-color: var(--border-default);">
          <div class="text-xs font-semibold px-2 pt-1" style="color: var(--text-secondary);">真实帕累托前沿逐代推进（灰虚线 = Gen 0 初始前沿，东方蓝 = 当前代数）</div>
          <div id="solverEvoChart" class="w-full h-[280px]"></div>
        </div>
        <div class="lg:col-span-5 rounded border p-2" style="border-color: var(--border-default);">
          <div class="text-xs font-semibold px-2 pt-1" style="color: var(--text-secondary);">真实多目标收敛曲线（F1 延误 / F3 负荷方差 / 前沿规模）</div>
          <div id="solverConvChart" class="w-full h-[280px]"></div>
        </div>
      </div>

      <!-- CP-SAT Gearbox Repair Audit Log -->
      <details class="rounded border" style="border-color: var(--border-default);">
        <summary class="px-3 py-2 text-xs font-semibold cursor-pointer" style="color: var(--text-secondary);">
          OR-Tools CP-SAT 齿轮组逐解修复审计日志（共 ${(solveTrace.cpsat_repair_log || []).length} 个候选解）
        </summary>
        <div class="overflow-x-auto max-h-52 overflow-y-auto">
          <table class="data-table">
            <thead><tr><th>候选</th><th>CP-SAT 耗时</th><th>硬约束校验</th><th>F1 延误</th><th>F2 成本</th><th>结论</th></tr></thead>
            <tbody>${auditRows}</tbody>
          </table>
        </div>
      </details>
    </div>`;

  const slider = document.getElementById("traceGenSlider");
  const playBtn = document.getElementById("btnTracePlay");
  const speedBtn = document.getElementById("btnTraceSpeed");

  function drawFrame(genIndex) {
    traceUI.genIdx = genIndex;
    if (slider) slider.value = String(genIndex);
    const frame = hist[genIndex];
    const readout = document.getElementById("traceGenReadout");
    if (readout) {
      readout.textContent = `Gen ${frame.gen} / ${maxGen} · 前沿解 ${frame.front0_size} · 最优 F1=${frame.best_f1}`;
    }
    renderEvoChart(hist, genIndex, solutions, solveTrace.ideal_point);
    renderConvChart(hist, genIndex);
  }

  slider?.addEventListener("input", () => {
    stopPlayback();
    document.getElementById("tracePlayLabel").textContent = "播放演化";
    drawFrame(Number(slider.value));
  });

  speedBtn?.addEventListener("click", () => {
    traceUI.speedMs = traceUI.speedMs === 280 ? 140 : 280;
    speedBtn.textContent = traceUI.speedMs === 280 ? "1x" : "2x";
    if (traceUI.playing) {
      clearInterval(playTimer);
      playTimer = setInterval(stepForward, traceUI.speedMs);
    }
  });

  function stepForward() {
    if (traceUI.genIdx >= maxGen) {
      stopPlayback();
      const lbl = document.getElementById("tracePlayLabel");
      if (lbl) lbl.textContent = "重新播放";
      return;
    }
    drawFrame(traceUI.genIdx + 1);
  }

  playBtn?.addEventListener("click", () => {
    const lbl = document.getElementById("tracePlayLabel");
    if (traceUI.playing) {
      stopPlayback();
      if (lbl) lbl.textContent = "继续播放";
      return;
    }
    if (traceUI.genIdx >= maxGen) traceUI.genIdx = 0;
    traceUI.playing = true;
    if (lbl) lbl.textContent = "暂停";
    drawFrame(traceUI.genIdx);
    playTimer = setInterval(stepForward, traceUI.speedMs);
  });

  drawFrame(traceUI.genIdx);
}

function renderEvoChart(hist, genIdx, solutions, idealPoint) {
  const el = document.getElementById("solverEvoChart");
  if (!el || typeof echarts === "undefined") return;
  if (!evoChart || evoChart.getDom() !== el) {
    if (evoChart) evoChart.dispose();
    evoChart = echarts.init(el);
  }
  const sub = cssVar("--text-secondary", "#9cb0cc");
  const grid = cssVar("--grid-line", "rgba(148,163,184,0.12)");
  const gen0Pts = hist[0].front0_points || [];
  const curPts = hist[genIdx].front0_points || [];
  const isFinal = genIdx === hist.length - 1;

  const series = [
    {
      name: "Gen 0 初始前沿",
      type: "line",
      data: gen0Pts,
      symbol: "circle",
      symbolSize: 5,
      lineStyle: { color: "#64748b", type: "dashed", width: 1.2 },
      itemStyle: { color: "#64748b" },
    },
    {
      name: `Gen ${genIdx} 非支配前沿`,
      type: "line",
      data: curPts,
      symbol: "circle",
      symbolSize: 8,
      lineStyle: { color: "#3898ec", width: 2 },
      itemStyle: { color: "#003990", borderColor: "#3898ec", borderWidth: 1.5 },
    },
  ];

  if (isFinal && solutions?.length) {
    const anchors = ["sol_A", "sol_C", "sol_B"]
      .map((id) => solutions.find((s) => s.solution_id === id))
      .filter(Boolean);
    series.push({
      name: "CP-SAT 确认锚点",
      type: "scatter",
      symbolSize: 14,
      itemStyle: { color: "#f59e0b" },
      label: { show: true, position: "top", formatter: (p) => p.data.name, color: sub, fontSize: 10 },
      data: anchors.map((a) => ({ name: a.tag.replace("方案", ""), value: [a.f1_weighted_delay, a.f2_total_extra_cost_wan] })),
    });
    if (idealPoint) {
      series.push({
        name: "理想点",
        type: "scatter",
        symbol: "diamond",
        symbolSize: 11,
        itemStyle: { color: "#22c55e" },
        data: [[idealPoint.min_f1, idealPoint.min_f2]],
      });
    }
  }

  evoChart.setOption(
    {
      backgroundColor: "transparent",
      animationDurationUpdate: 180,
      tooltip: { trigger: "item" },
      legend: { bottom: 0, textStyle: { color: sub, fontSize: 10 }, itemWidth: 10, itemHeight: 8 },
      grid: { top: 20, left: 48, right: 20, bottom: 42 },
      xAxis: { type: "value", name: "F1", nameTextStyle: { color: sub, fontSize: 10 }, axisLabel: { color: sub, fontSize: 10 }, splitLine: { lineStyle: { color: grid } } },
      yAxis: { type: "value", name: "F2(万)", nameTextStyle: { color: sub, fontSize: 10 }, axisLabel: { color: sub, fontSize: 10 }, splitLine: { lineStyle: { color: grid } } },
      series,
    },
    true
  );
}

function renderConvChart(hist, genIdx) {
  const el = document.getElementById("solverConvChart");
  if (!el || typeof echarts === "undefined") return;
  if (!convChart || convChart.getDom() !== el) {
    if (convChart) convChart.dispose();
    convChart = echarts.init(el);
  }
  const sub = cssVar("--text-secondary", "#9cb0cc");
  const grid = cssVar("--grid-line", "rgba(148,163,184,0.12)");
  const gens = hist.map((h) => `G${h.gen}`);

  convChart.setOption(
    {
      backgroundColor: "transparent",
      animation: false,
      tooltip: { trigger: "axis" },
      legend: { bottom: 0, textStyle: { color: sub, fontSize: 10 }, itemWidth: 10, itemHeight: 8 },
      grid: { top: 20, left: 44, right: 44, bottom: 42 },
      xAxis: { type: "category", data: gens, axisLabel: { color: sub, fontSize: 10, fontFamily: "JetBrains Mono, monospace" } },
      yAxis: [
        { type: "value", name: "F1", nameTextStyle: { color: sub, fontSize: 10 }, axisLabel: { color: sub, fontSize: 10 }, splitLine: { lineStyle: { color: grid } } },
        { type: "value", name: "F3/解数", nameTextStyle: { color: sub, fontSize: 10 }, axisLabel: { color: sub, fontSize: 10 }, splitLine: { show: false } },
      ],
      series: [
        {
          name: "最优 F1 延误",
          type: "line",
          yAxisIndex: 0,
          symbol: "none",
          lineStyle: { color: "#3898ec", width: 2 },
          data: hist.map((h) => h.best_f1),
          markLine: {
            symbol: "none",
            silent: true,
            lineStyle: { color: "#f59e0b", type: "dashed", width: 1.5 },
            label: { show: false },
            data: [{ xAxis: genIdx }],
          },
        },
        {
          name: "最优 F3 方差",
          type: "line",
          yAxisIndex: 1,
          symbol: "none",
          lineStyle: { color: "#f59e0b", type: "dashed", width: 1.5 },
          data: hist.map((h) => h.best_f3),
        },
        {
          name: "前沿解数",
          type: "bar",
          yAxisIndex: 1,
          barWidth: 6,
          itemStyle: { color: "rgba(148,163,184,0.28)" },
          data: hist.map((h) => h.front0_size),
        },
      ],
    },
    true
  );
}

export function resizeSolverTraceCharts() {
  evoChart?.resize();
  convChart?.resize();
}
