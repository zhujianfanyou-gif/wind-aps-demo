// WP-5: ECharts Resource Load Heatmap & Pareto Frontier Scatter Chart

let heatmapChart = null;
let paretoChart = null;

export function renderResourceHeatmap(containerId, loadMap, titleSuffix = "") {
  const el = document.getElementById(containerId);
  if (!el || typeof echarts === "undefined") return;
  if (!heatmapChart) {
    heatmapChart = echarts.init(el);
    window.addEventListener("resize", () => heatmapChart?.resize());
  }

  const depts = Object.keys(loadMap || {});
  const days = Array.from({ length: 30 }, (_, i) => `D${i + 1}`);
  const data = [];
  depts.forEach((dept, yIdx) => {
    const series = loadMap[dept] || [];
    for (let xIdx = 0; xIdx < 30; xIdx++) {
      data.push([xIdx, yIdx, Number(series[xIdx] ?? 0)]);
    }
  });

  heatmapChart.setOption({
    title: {
      text: `多维共享资源日负荷热力图 ${titleSuffix}`,
      left: 12,
      top: 6,
      textStyle: { fontSize: 14, color: "#0f172a", fontWeight: 600 },
    },
    tooltip: {
      position: "top",
      formatter: (p) => {
        const [dIdx, yIdx, val] = p.value;
        const status = val > 100 ? "🔴 过载爆表" : val >= 85 ? "🟡 满载预警" : "🟢 正常区间";
        return `<b>${depts[yIdx]}</b> · ${days[dIdx]}<br/>负荷率：<b>${val}%</b> (${status})`;
      },
    },
    grid: { top: 48, left: 130, right: 30, bottom: 56 },
    xAxis: { type: "category", data: days, splitArea: { show: true } },
    yAxis: { type: "category", data: depts, splitArea: { show: true } },
    visualMap: {
      type: "piecewise",
      orient: "horizontal",
      left: "center",
      bottom: 4,
      pieces: [
        { max: 0.1, label: "空闲 (0%)", color: "#f1f5f9" },
        { gt: 0.1, lt: 85, label: "正常 (<85%)", color: "#22c55e" },
        { gte: 85, lte: 100, label: "满载 (85%-100%)", color: "#f59e0b" },
        { gt: 100, label: "过载 (>100%)", color: "#ef4444" },
      ],
    },
    series: [
      {
        name: "日负荷率(%)",
        type: "heatmap",
        data,
        label: {
          show: true,
          fontSize: 10,
          formatter: (p) => (p.value[2] >= 85 ? `${Math.round(p.value[2])}` : ""),
          color: "#ffffff",
        },
        emphasis: { itemStyle: { shadowBlur: 8, shadowColor: "rgba(0,0,0,0.3)" } },
      },
    ],
  });
}

export function renderParetoChart(containerId, solutions, selectedId, onSelect) {
  const el = document.getElementById(containerId);
  if (!el || typeof echarts === "undefined") return;
  if (!paretoChart) {
    paretoChart = echarts.init(el);
    window.addEventListener("resize", () => paretoChart?.resize());
  }

  const anchors = [];
  const others = [];
  for (const s of solutions || []) {
    const item = {
      name: s.tag,
      solutionId: s.solution_id,
      value: [s.f1_weighted_delay, s.f2_total_extra_cost_wan, s.f3_load_variance],
      raw: s,
      itemStyle: {
        color:
          s.solution_id === "sol_A"
            ? "#2563eb"
            : s.solution_id === "sol_B"
            ? "#16a34a"
            : s.solution_id === "sol_C"
            ? "#f59e0b"
            : "#64748b",
        borderColor: s.solution_id === selectedId ? "#0f172a" : "#ffffff",
        borderWidth: s.solution_id === selectedId ? 3 : 1.5,
      },
    };
    if (["sol_A", "sol_B", "sol_C"].includes(s.solution_id)) {
      anchors.push(item);
    } else {
      others.push(item);
    }
  }

  paretoChart.setOption({
    title: {
      text: "多目标帕累托前沿决策散点图（F1 延误 vs F2 成本）",
      left: 10,
      top: 6,
      textStyle: { fontSize: 14, color: "#0f172a", fontWeight: 600 },
    },
    tooltip: {
      trigger: "item",
      formatter: (p) => {
        const s = p.data.raw;
        return [
          `<b>${s.tag} (${s.solution_id})</b>`,
          `F1 加权延误：<b>${s.f1_weighted_delay}</b>`,
          `F2 赶工+变更成本：<b>${s.f2_total_extra_cost_wan} 万元</b> (赶工 ${s.c_expedite_wan} + 变更 ${s.c_change_wan})`,
          `C违约 风险敞口：<b>${s.c_penalty_wan} 万元</b>`,
          `F3 负荷方差：${s.f3_load_variance} | F4 稳定性惩罚：${s.f4_stability_penalty}`,
        ].join("<br/>");
      },
    },
    grid: { top: 52, left: 68, right: 32, bottom: 52 },
    xAxis: {
      name: "F1 加权总延误天数",
      nameLocation: "middle",
      nameGap: 30,
      type: "value",
      splitLine: { lineStyle: { type: "dashed", color: "#e2e8f0" } },
    },
    yAxis: {
      name: "F2 额外成本(万元)",
      type: "value",
      splitLine: { lineStyle: { type: "dashed", color: "#e2e8f0" } },
    },
    series: [
      {
        name: "帕累托前沿解",
        type: "scatter",
        data: others,
        symbolSize: (val) => Math.max(12, Math.min(26, 12 + (val[2] || 0) * 0.25)),
      },
      {
        name: "A/B/C 标准锚点方案",
        type: "scatter",
        symbol: "pin",
        symbolSize: 36,
        data: anchors,
        label: {
          show: true,
          position: "top",
          formatter: (p) => p.data.name,
          fontSize: 11,
          fontWeight: 600,
          color: "#0f172a",
        },
      },
    ],
  });

  paretoChart.off("click");
  paretoChart.on("click", (params) => {
    if (params?.data?.solutionId && typeof onSelect === "function") {
      onSelect(params.data.solutionId);
    }
  });
}

export function resizeCharts() {
  heatmapChart?.resize();
  paretoChart?.resize();
}
