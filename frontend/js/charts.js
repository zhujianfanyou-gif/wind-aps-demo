// P0: Theme-Aware ECharts Visualizations
// 1. Three-State Resource Load Heatmap (Before / After / Diff)
// 2. Pareto Frontier Scatter + Frontier Polyline
// 3. 4-Objective Radar Chart (Plan A / B / C)
// 4. Three Clear Accounts Stacked Cost Bar Chart (C赶工 / C变更 / C违约)

let heatmapChart = null;
let paretoChart = null;
let radarChart = null;
let costChart = null;

function cssVar(name, fallback) {
  const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return v || fallback;
}

function getThemeColors() {
  return {
    text: cssVar("--text-primary", "#e8eef7"),
    subtext: cssVar("--text-secondary", "#9cb0cc"),
    muted: cssVar("--text-muted", "#6c82a3"),
    border: cssVar("--border-default", "#223047"),
    grid: cssVar("--grid-line", "rgba(148,163,184,0.12)"),
    surface: cssVar("--bg-surface", "#121a29"),
    subtle: cssVar("--bg-subtle", "#0e1624"),
    ok: cssVar("--ok", "#22c55e"),
    warn: cssVar("--warn", "#f59e0b"),
    risk: cssVar("--risk", "#ef4444"),
    planA: cssVar("--plan-a", "#3b82f6"),
    planB: cssVar("--plan-b", "#10b981"),
    planC: cssVar("--plan-c", "#f59e0b"),
    accent: cssVar("--brand-accent", "#3898ec"),
  };
}

function initOrGet(ref, containerId) {
  const el = document.getElementById(containerId);
  if (!el || typeof echarts === "undefined") return null;
  if (ref && ref.getDom() === el) return ref;
  if (ref) ref.dispose();
  return echarts.init(el);
}

export function renderResourceHeatmap(containerId, beforeMap, afterMap, mode = "before", planTag = "") {
  heatmapChart = initOrGet(heatmapChart, containerId);
  if (!heatmapChart) return;

  const c = getThemeColors();
  const baseMap = mode === "after" && afterMap ? afterMap : beforeMap;
  if (!baseMap) return;

  const rawDepts = Object.keys(baseMap);
  // Keep compute row at bottom with clear separation
  const manpowerDepts = rawDepts.filter((d) => !d.includes("算力"));
  const computeDepts = rawDepts.filter((d) => d.includes("算力"));
  const depts = [...computeDepts, ...manpowerDepts];
  const days = Array.from({ length: 30 }, (_, i) => `D${i + 1}`);

  const data = [];
  depts.forEach((dept, yIdx) => {
    const bArr = (beforeMap && beforeMap[dept]) || [];
    const aArr = (afterMap && afterMap[dept]) || [];
    for (let xIdx = 0; xIdx < 30; xIdx++) {
      let val = Number(bArr[xIdx] ?? 0);
      if (mode === "after" && afterMap) val = Number(aArr[xIdx] ?? 0);
      if (mode === "diff" && afterMap) val = Number((Number(aArr[xIdx] ?? 0) - Number(bArr[xIdx] ?? 0)).toFixed(1));
      data.push([xIdx, yIdx, val]);
    }
  });

  const isDiff = mode === "diff";
  const visualMap = isDiff
    ? {
        type: "piecewise",
        orient: "horizontal",
        left: "center",
        bottom: 4,
        textStyle: { color: c.subtext, fontSize: 11 },
        pieces: [
          { lte: -20, label: "削峰显著 (≤-20%)", color: "#0284c7" },
          { gt: -20, lt: -0.1, label: "负荷下降", color: "#38bdf8" },
          { gte: -0.1, lte: 0.1, label: "无变化", color: c.subtle },
          { gt: 0.1, lt: 20, label: "填谷上升", color: "#fbbf24" },
          { gte: 20, label: "负荷显著上升", color: c.risk },
        ],
      }
    : {
        type: "piecewise",
        orient: "horizontal",
        left: "center",
        bottom: 4,
        textStyle: { color: c.subtext, fontSize: 11 },
        pieces: [
          { max: 0.1, label: "空闲 (0%)", color: c.subtle },
          { gt: 0.1, lt: 85, label: "正常 (<85%)", color: "#1e4b3a" },
          { gte: 85, lte: 100, label: "满载 (85–100%)", color: c.warn },
          { gt: 100, label: "过载 (>100%)", color: c.risk },
        ],
      };

  const modeLabel =
    mode === "after" ? `优化后 · ${planTag}` : mode === "diff" ? `差值（优化后 - 优化前）· ${planTag}` : "优化前 · 初始排期";

  heatmapChart.setOption(
    {
      backgroundColor: "transparent",
      tooltip: {
        position: "top",
        backgroundColor: c.surface,
        borderColor: c.border,
        textStyle: { color: c.text, fontSize: 12 },
        formatter: (p) => {
          const [dIdx, yIdx, val] = p.value;
          const dName = depts[yIdx];
          if (isDiff) {
            const sign = val > 0 ? "+" : "";
            return `<b>${dName}</b> · ${days[dIdx]}<br/>负荷变化：<b>${sign}${val}%</b><br/><span style="color:${c.muted}">齿轮组同步约束：该日人力与算力须同时满足</span>`;
          }
          const st = val > 100 ? "过载 (>100%)" : val >= 85 ? "满载 (85–100%)" : "正常 (<85%)";
          return `<b>${dName}</b> · ${days[dIdx]}<br/>日负荷率：<b>${val}%</b>（${st}）<br/><span style="color:${c.muted}">齿轮组同步约束：该日人力与算力须同时满足</span>`;
        },
      },
      axisPointer: {
        link: [{ xAxisIndex: "all" }],
      },
      grid: { top: 28, left: 132, right: 20, bottom: 52 },
      xAxis: {
        type: "category",
        data: days,
        axisLine: { lineStyle: { color: c.border } },
        axisLabel: { color: c.subtext, fontSize: 11, fontFamily: "JetBrains Mono, monospace" },
        axisPointer: { show: true, type: "shadow", shadowStyle: { color: "rgba(56,152,236,0.12)" } },
      },
      yAxis: {
        type: "category",
        data: depts,
        axisLine: { lineStyle: { color: c.border } },
        axisLabel: {
          color: (val) => (val.includes("算力") ? c.accent : c.text),
          fontWeight: (val) => (val.includes("算力") ? 600 : 400),
          fontSize: 12,
        },
      },
      visualMap,
      series: [
        {
          name: modeLabel,
          type: "heatmap",
          data,
          itemStyle: { borderColor: c.surface, borderWidth: 1 },
          label: {
            show: true,
            fontSize: 10,
            fontFamily: "JetBrains Mono, monospace",
            color: "#ffffff",
            formatter: (p) => {
              const v = p.value[2];
              if (isDiff) return Math.abs(v) >= 15 ? `${v > 0 ? "+" : ""}${Math.round(v)}` : "";
              return v >= 85 ? `${Math.round(v)}` : "";
            },
          },
        },
      ],
    },
    true
  );
}

export function renderParetoChart(containerId, solutions, selectedId, onSelect) {
  paretoChart = initOrGet(paretoChart, containerId);
  if (!paretoChart) return;
  const c = getThemeColors();

  const sortedAll = [...(solutions || [])].sort((a, b) => a.f1_weighted_delay - b.f1_weighted_delay);
  const frontierLine = sortedAll.map((s) => [s.f1_weighted_delay, s.f2_total_extra_cost_wan]);

  const colorOf = (id) =>
    id === "sol_A" ? c.planA : id === "sol_B" ? c.planB : id === "sol_C" ? c.planC : c.muted;

  const anchors = [];
  const others = [];
  for (const s of sortedAll) {
    const isSel = s.solution_id === selectedId;
    const item = {
      name: s.tag,
      solutionId: s.solution_id,
      value: [s.f1_weighted_delay, s.f2_total_extra_cost_wan],
      raw: s,
      itemStyle: {
        color: ["sol_A", "sol_B", "sol_C"].includes(s.solution_id) ? colorOf(s.solution_id) : "transparent",
        borderColor: isSel ? c.text : colorOf(s.solution_id),
        borderWidth: isSel ? 2.5 : 1.5,
      },
    };
    if (["sol_A", "sol_B", "sol_C"].includes(s.solution_id)) anchors.push(item);
    else others.push(item);
  }

  paretoChart.setOption(
    {
      backgroundColor: "transparent",
      tooltip: {
        trigger: "item",
        backgroundColor: c.surface,
        borderColor: c.border,
        textStyle: { color: c.text, fontSize: 12 },
        formatter: (p) => {
          if (!p.data?.raw) return "";
          const s = p.data.raw;
          return [
            `<b>${s.tag}</b> (${s.solution_id})`,
            `F1 加权延误：<b>${s.f1_weighted_delay}</b>`,
            `F2 额外成本：<b>${s.f2_total_extra_cost_wan} 万元</b>`,
            `C违约 敞口：<b>${s.c_penalty_wan} 万元</b>`,
          ].join("<br/>");
        },
      },
      grid: { top: 28, left: 56, right: 24, bottom: 44 },
      xAxis: {
        name: "F1 加权延误",
        nameLocation: "middle",
        nameGap: 26,
        nameTextStyle: { color: c.subtext, fontSize: 11 },
        type: "value",
        axisLabel: { color: c.subtext, fontSize: 11, fontFamily: "JetBrains Mono, monospace" },
        splitLine: { lineStyle: { color: c.grid } },
      },
      yAxis: {
        name: "F2 成本(万元)",
        nameTextStyle: { color: c.subtext, fontSize: 11 },
        type: "value",
        axisLabel: { color: c.subtext, fontSize: 11, fontFamily: "JetBrains Mono, monospace" },
        splitLine: { lineStyle: { color: c.grid } },
      },
      series: [
        {
          name: "帕累托前沿",
          type: "line",
          data: frontierLine,
          smooth: false,
          symbol: "none",
          lineStyle: { color: c.border, width: 1.5, type: "dashed" },
          silent: true,
        },
        {
          name: "非支配前沿解",
          type: "scatter",
          symbolSize: 10,
          data: others,
        },
        {
          name: "A/B/C 锚点",
          type: "scatter",
          symbolSize: 18,
          data: anchors,
          label: {
            show: true,
            position: "top",
            formatter: (p) => p.data.name.replace("方案", ""),
            color: c.text,
            fontSize: 11,
            fontWeight: 600,
          },
        },
      ],
    },
    true
  );

  paretoChart.off("click");
  paretoChart.on("click", (params) => {
    if (params?.data?.solutionId && typeof onSelect === "function") {
      onSelect(params.data.solutionId);
    }
  });
}

export function renderRadarChart(containerId, solutions) {
  radarChart = initOrGet(radarChart, containerId);
  if (!radarChart) return;
  const c = getThemeColors();
  const anchors = ["sol_A", "sol_C", "sol_B"]
    .map((id) => (solutions || []).find((s) => s.solution_id === id))
    .filter(Boolean);
  if (!anchors.length) return;

  const keys = ["f1_weighted_delay", "f2_total_extra_cost_wan", "f3_load_variance", "f4_stability_penalty"];
  const maxes = keys.map((k) => Math.max(...anchors.map((a) => Number(a[k] || 0)), 1));

  // Normalize so higher score on radar = better (100 - normalized cost/delay)
  const scoreOf = (val, maxV) => Number((100 - (val / maxV) * 85).toFixed(1));

  const colorMap = { sol_A: c.planA, sol_B: c.planB, sol_C: c.planC };
  const seriesData = anchors.map((s) => ({
    name: s.tag,
    value: keys.map((k, i) => scoreOf(Number(s[k] || 0), maxes[i])),
    raw: s,
    lineStyle: { color: colorMap[s.solution_id], width: 2 },
    itemStyle: { color: colorMap[s.solution_id] },
    areaStyle: { color: colorMap[s.solution_id], opacity: 0.1 },
  }));

  radarChart.setOption(
    {
      backgroundColor: "transparent",
      tooltip: {
        backgroundColor: c.surface,
        borderColor: c.border,
        textStyle: { color: c.text, fontSize: 12 },
        formatter: (p) => {
          const s = p.data.raw;
          return [
            `<b>${s.tag}</b>（原始指标，越小越优）`,
            `F1 加权延误：${s.f1_weighted_delay}`,
            `F2 额外成本：${s.f2_total_extra_cost_wan} 万元`,
            `F3 负荷方差：${s.f3_load_variance}`,
            `F4 稳定性惩罚：${s.f4_stability_penalty}`,
          ].join("<br/>");
        },
      },
      legend: {
        bottom: 2,
        textStyle: { color: c.subtext, fontSize: 11 },
        itemWidth: 10,
        itemHeight: 10,
      },
      radar: {
        radius: "62%",
        center: ["50%", "46%"],
        indicator: [
          { name: "交期保障(F1)", max: 100 },
          { name: "成本控制(F2)", max: 100 },
          { name: "负荷均衡(F3)", max: 100 },
          { name: "计划稳定(F4)", max: 100 },
        ],
        axisName: { color: c.subtext, fontSize: 11 },
        splitLine: { lineStyle: { color: c.grid } },
        splitArea: { show: false },
        axisLine: { lineStyle: { color: c.grid } },
      },
      series: [{ type: "radar", data: seriesData }],
    },
    true
  );
}

export function renderCostStackedChart(containerId, solutions) {
  costChart = initOrGet(costChart, containerId);
  if (!costChart) return;
  const c = getThemeColors();
  const anchors = ["sol_A", "sol_C", "sol_B"]
    .map((id) => (solutions || []).find((s) => s.solution_id === id))
    .filter(Boolean);
  if (!anchors.length) return;

  const labels = anchors.map((s) => s.tag.replace("方案", ""));
  const expData = anchors.map((s) => s.c_expedite_wan);
  const chgData = anchors.map((s) => s.c_change_wan);
  const penData = anchors.map((s) => s.c_penalty_wan);

  costChart.setOption(
    {
      backgroundColor: "transparent",
      tooltip: {
        trigger: "axis",
        axisPointer: { type: "shadow" },
        backgroundColor: c.surface,
        borderColor: c.border,
        textStyle: { color: c.text, fontSize: 12 },
      },
      legend: {
        bottom: 2,
        textStyle: { color: c.subtext, fontSize: 11 },
        itemWidth: 10,
        itemHeight: 10,
      },
      grid: { top: 28, left: 48, right: 16, bottom: 48 },
      xAxis: {
        type: "category",
        data: labels,
        axisLabel: { color: c.text, fontSize: 11 },
        axisLine: { lineStyle: { color: c.border } },
      },
      yAxis: {
        type: "value",
        name: "万元",
        nameTextStyle: { color: c.subtext, fontSize: 11 },
        axisLabel: { color: c.subtext, fontSize: 11, fontFamily: "JetBrains Mono, monospace" },
        splitLine: { lineStyle: { color: c.grid } },
      },
      series: [
        { name: "C赶工", type: "bar", stack: "cost", barWidth: 28, itemStyle: { color: c.planA }, data: expData },
        { name: "C变更", type: "bar", stack: "cost", barWidth: 28, itemStyle: { color: c.warn }, data: chgData },
        {
          name: "C违约",
          type: "bar",
          stack: "cost",
          barWidth: 28,
          itemStyle: { color: c.risk },
          data: penData,
          label: {
            show: true,
            position: "top",
            color: c.text,
            fontSize: 11,
            fontFamily: "JetBrains Mono, monospace",
            formatter: (p) => {
              const i = p.dataIndex;
              const sum = (expData[i] + chgData[i] + penData[i]).toFixed(1);
              return `${sum}`;
            },
          },
        },
      ],
    },
    true
  );
}

export function resizeCharts() {
  heatmapChart?.resize();
  paretoChart?.resize();
  radarChart?.resize();
  costChart?.resize();
}
