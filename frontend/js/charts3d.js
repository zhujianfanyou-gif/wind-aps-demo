// WebGL 3D Visualizations powered by Apache ECharts-GL (Zero-Build CDN)
// 1. Live 3D Pareto Objective Space (F1 Delay x F2 Cost x F3 Load Variance)
// 2. Interactive 3D Multi-Resource Load Terrain (Day 1..30 x 8 Depts+Compute x Load %)

let pareto3D = null;
let terrain3D = null;

function cssVar(name, fallback) {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;
}

function get3DTheme() {
  const isDark = document.documentElement.getAttribute("data-theme") !== "light";
  return {
    isDark,
    text: cssVar("--text-primary", isDark ? "#e8eef7" : "#0f1c30"),
    sub: cssVar("--text-secondary", isDark ? "#9cb0cc" : "#43556e"),
    grid: isDark ? "rgba(148,163,184,0.18)" : "rgba(15,23,42,0.12)",
    axis: isDark ? "#324666" : "#94a3b8",
    brand: "#003990",
    accent: "#3898ec",
    ok: "#22c55e",
    warn: "#f59e0b",
    risk: "#ef4444",
  };
}

function ensureChart(ref, containerId) {
  const el = document.getElementById(containerId);
  if (!el || typeof echarts === "undefined") return null;
  if (ref && ref.getDom() === el) return ref;
  if (ref) ref.dispose();
  return echarts.init(el);
}

/**
 * Render or live-update the 3D Pareto Objective Space (F1 x F2 x F3).
 * Accepts either live SSE streaming points (points3D = [[f1,f2,f3],...])
 * or finalized OptimizationSolution[] with A/B/C anchors + ideal point.
 */
export function renderPareto3D(containerId, { livePoints = null, solutions = null, idealPoint = null, genLabel = "" }) {
  pareto3D = ensureChart(pareto3D, containerId);
  if (!pareto3D) return;
  const c = get3DTheme();

  const series = [];

  if (livePoints && livePoints.length) {
    series.push({
      name: genLabel || "实时演化前沿",
      type: "scatter3D",
      symbolSize: 10,
      data: livePoints,
      itemStyle: {
        color: c.accent,
        opacity: 0.92,
        borderColor: "#ffffff",
        borderWidth: 0.8,
      },
    });
  }

  if (solutions && solutions.length) {
    const others = [];
    const anchors = [];
    for (const s of solutions) {
      const pt = {
        name: s.tag,
        value: [s.f1_weighted_delay, s.f2_total_extra_cost_wan, s.f3_load_variance],
        raw: s,
      };
      if (["sol_A", "sol_B", "sol_C"].includes(s.solution_id)) {
        anchors.push({
          ...pt,
          itemStyle: {
            color: s.solution_id === "sol_A" ? "#3b82f6" : s.solution_id === "sol_B" ? "#10b981" : "#f59e0b",
            borderColor: "#ffffff",
            borderWidth: 1.5,
          },
        });
      } else {
        others.push(pt);
      }
    }

    series.push({
      name: "帕累托前沿解",
      type: "scatter3D",
      symbolSize: 9,
      data: others,
      itemStyle: { color: c.accent, opacity: 0.78 },
    });

    series.push({
      name: "A / B / C 决策锚点",
      type: "scatter3D",
      symbolSize: 18,
      data: anchors,
      label: {
        show: true,
        distance: 4,
        formatter: (p) => p.data.name.replace("方案", ""),
        textStyle: { color: c.text, fontSize: 11, fontWeight: 700, backgroundColor: "transparent" },
      },
    });

    // 3D polyline connecting sorted frontier
    const sorted = [...solutions].sort((a, b) => a.f1_weighted_delay - b.f1_weighted_delay);
    series.push({
      name: "前沿轨迹",
      type: "line3D",
      data: sorted.map((s) => [s.f1_weighted_delay, s.f2_total_extra_cost_wan, s.f3_load_variance]),
      lineStyle: { color: c.accent, width: 2, opacity: 0.65 },
    });

    if (idealPoint) {
      const solC = solutions.find((s) => s.solution_id === "sol_C");
      series.push({
        name: "理想点",
        type: "scatter3D",
        symbol: "diamond",
        symbolSize: 14,
        data: [[idealPoint.min_f1, idealPoint.min_f2, idealPoint.min_f3]],
        itemStyle: { color: c.ok },
      });
      if (solC) {
        series.push({
          name: "膝点距离向量",
          type: "line3D",
          data: [
            [idealPoint.min_f1, idealPoint.min_f2, idealPoint.min_f3],
            [solC.f1_weighted_delay, solC.f2_total_extra_cost_wan, solC.f3_load_variance],
          ],
          lineStyle: { color: c.ok, width: 2 },
        });
      }
    }
  }

  pareto3D.setOption(
    {
      backgroundColor: "transparent",
      tooltip: {
        formatter: (p) => {
          const v = p.value || [];
          if (p.data?.raw) {
            const s = p.data.raw;
            return `<b>${s.tag}</b><br/>F1 加权延误：${s.f1_weighted_delay}<br/>F2 成本：${s.f2_total_extra_cost_wan} 万<br/>F3 负荷方差：${s.f3_load_variance}<br/>C违约：${s.c_penalty_wan} 万`;
          }
          return `${p.seriesName}<br/>F1=${v[0]} · F2=${v[1]}万 · F3=${v[2]}`;
        },
      },
      xAxis3D: {
        name: "F1 延误",
        type: "value",
        nameTextStyle: { color: c.sub, fontSize: 11 },
        axisLabel: { color: c.sub, fontSize: 10 },
        axisLine: { lineStyle: { color: c.axis } },
        splitLine: { lineStyle: { color: c.grid } },
      },
      yAxis3D: {
        name: "F2 成本(万)",
        type: "value",
        nameTextStyle: { color: c.sub, fontSize: 11 },
        axisLabel: { color: c.sub, fontSize: 10 },
        axisLine: { lineStyle: { color: c.axis } },
        splitLine: { lineStyle: { color: c.grid } },
      },
      zAxis3D: {
        name: "F3 方差",
        type: "value",
        nameTextStyle: { color: c.sub, fontSize: 11 },
        axisLabel: { color: c.sub, fontSize: 10 },
        axisLine: { lineStyle: { color: c.axis } },
        splitLine: { lineStyle: { color: c.grid } },
      },
      grid3D: {
        boxWidth: 110,
        boxDepth: 90,
        boxHeight: 75,
        viewControl: {
          autoRotate: true,
          autoRotateSpeed: 6,
          distance: 210,
          alpha: 24,
          beta: 38,
        },
        light: {
          main: { intensity: 1.2, shadow: true },
          ambient: { intensity: 0.45 },
        },
      },
      series,
    },
    true
  );
}

/**
 * Render 3D Multi-Resource Load Terrain (bar3D: Day 1..30 x Department x Load %).
 */
export function renderResourceTerrain3D(containerId, loadMap, label = "") {
  terrain3D = ensureChart(terrain3D, containerId);
  if (!terrain3D || !loadMap) return;
  const c = get3DTheme();

  const rawDepts = Object.keys(loadMap);
  const depts = [...rawDepts.filter((d) => !d.includes("算力")), ...rawDepts.filter((d) => d.includes("算力"))];
  const days = Array.from({ length: 30 }, (_, i) => `D${i + 1}`);
  const data = [];

  depts.forEach((dept, yIdx) => {
    const arr = loadMap[dept] || [];
    for (let xIdx = 0; xIdx < 30; xIdx++) {
      const val = Number(arr[xIdx] ?? 0);
      data.push([xIdx, yIdx, val]);
    }
  });

  terrain3D.setOption(
    {
      backgroundColor: "transparent",
      tooltip: {
        formatter: (p) => {
          const [dIdx, yIdx, val] = p.value;
          const st = val > 100 ? "过载爆表 (>100%)" : val >= 85 ? "满载 (85–100%)" : "正常 (<85%)";
          return `<b>${depts[yIdx]}</b> · ${days[dIdx]}<br/>负荷率：<b>${val}%</b>（${st}）`;
        },
      },
      visualMap: {
        max: 165,
        min: 0,
        inRange: {
          color: ["#142033", "#003990", "#3898ec", "#22c55e", "#f59e0b", "#ef4444"],
        },
        textStyle: { color: c.sub, fontSize: 10 },
        right: 8,
        top: 16,
      },
      xAxis3D: {
        name: "工作日",
        type: "category",
        data: days,
        nameTextStyle: { color: c.sub, fontSize: 10 },
        axisLabel: { color: c.sub, fontSize: 9, interval: 4 },
        axisLine: { lineStyle: { color: c.axis } },
      },
      yAxis3D: {
        name: "专业/算力",
        type: "category",
        data: depts,
        nameTextStyle: { color: c.sub, fontSize: 10 },
        axisLabel: { color: c.text, fontSize: 10, interval: 0 },
        axisLine: { lineStyle: { color: c.axis } },
      },
      zAxis3D: {
        name: "负荷率(%)",
        type: "value",
        max: 170,
        nameTextStyle: { color: c.sub, fontSize: 10 },
        axisLabel: { color: c.sub, fontSize: 10 },
        axisLine: { lineStyle: { color: c.axis } },
        splitLine: { lineStyle: { color: c.grid } },
      },
      grid3D: {
        boxWidth: 165,
        boxDepth: 85,
        boxHeight: 68,
        viewControl: {
          autoRotate: false,
          distance: 235,
          alpha: 28,
          beta: 26,
        },
        light: {
          main: { intensity: 1.25, shadow: true },
          ambient: { intensity: 0.4 },
        },
      },
      series: [
        {
          name: label || "3D 资源负荷地形",
          type: "bar3D",
          data,
          shading: "lambert",
          bevelSize: 0.15,
          emphasis: {
            label: { show: false },
            itemStyle: { color: "#38bdf8" },
          },
        },
      ],
    },
    true
  );
}

export function resize3DCharts() {
  pareto3D?.resize();
  terrain3D?.resize();
}
