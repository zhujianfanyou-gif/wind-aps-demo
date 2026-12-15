// WP-5: Interactive Guarded Gantt Chart with Frozen Zone & Drag/Nudge Validation

const MODE_BADGE = {
  normal: { text: "常规", cls: "bg-slate-600 text-white" },
  parallel: { text: "并行", cls: "bg-amber-600 text-white" },
  expedite: { text: "云算力加急", cls: "bg-blue-600 text-white" },
};

export function renderGanttChart(containerId, solution, projects, onAdjustTask) {
  const container = document.getElementById(containerId);
  if (!container) return;

  if (!solution || !solution.scheduled_tasks?.length) {
    container.innerHTML = `<div class="p-8 text-center text-slate-500">请先点击顶部【运行多目标 APS 优化】生成排期方案。</div>`;
    return;
  }

  const projMap = Object.fromEntries((projects || []).map((p) => [p.project_id, p]));
  const maxDay = Math.max(
    36,
    ...solution.scheduled_tasks.map((t) => Number(t.end || 30) + 2)
  );
  const dayWidth = 26;
  const totalWidth = maxDay * dayWidth;

  // Group tasks by project
  const grouped = {};
  for (const st of solution.scheduled_tasks) {
    if (!grouped[st.project_id]) grouped[st.project_id] = [];
    grouped[st.project_id].push(st);
  }

  const headerDays = Array.from({ length: maxDay }, (_, i) => {
    const d = i + 1;
    const isFrozen = d <= 3;
    return `<div style="width:${dayWidth}px" class="shrink-0 text-center text-[10px] py-1 border-r border-slate-200 ${
      isFrozen ? "bg-slate-200 text-slate-700 font-bold" : "text-slate-500"
    }">D${d}</div>`;
  }).join("");

  let rowsHtml = "";
  for (const [pid, tasks] of Object.entries(grouped)) {
    const p = projMap[pid];
    rowsHtml += `
      <div class="bg-slate-100 border-y border-slate-200 px-3 py-1.5 text-xs font-bold text-slate-800 flex items-center justify-between">
        <span>${pid} · ${p ? p.project_name : ""} (${p ? p.turbine_platform : ""})</span>
        <span class="text-slate-500 font-normal">任务数: ${tasks.length}</span>
      </div>
    `;

    for (const st of tasks) {
      const leftPx = Math.max(0, (st.start - 1) * dayWidth);
      const widthPx = Math.max(dayWidth, (st.end - st.start) * dayWidth);
      const badge = MODE_BADGE[st.selected_mode] || MODE_BADGE.normal;
      const barColor = st.is_frozen
        ? "bg-slate-500"
        : st.residual_delay > 5
        ? "bg-red-500"
        : st.residual_delay > 0
        ? "bg-amber-500"
        : "bg-sky-600";

      const extMarker =
        st.external_input_day != null
          ? `<div title="外部提资「${st.external_input_name || "外部输入"}」到位日 D${st.external_input_day}"
               style="left:${Math.max(0, (st.external_input_day - 1) * dayWidth - 4)}px"
               class="absolute top-1 z-20 text-xs select-none cursor-help">📌</div>`
          : "";

      rowsHtml += `
        <div class="flex border-b border-slate-100 hover:bg-blue-50/40 transition-colors">
          <div class="w-80 shrink-0 px-3 py-1.5 border-r border-slate-200 flex items-center justify-between gap-1 text-xs">
            <div class="truncate">
              <span class="inline-block px-1.5 py-0.5 rounded text-[10px] bg-slate-100 text-slate-700 mr-1">${st.department}</span>
              <span class="font-medium text-slate-800" title="${st.task_name}">${st.wbs_code}</span>
              ${st.is_frozen ? '<span class="ml-1 text-[10px] text-slate-500">[冻结]</span>' : ""}
            </div>
            <div class="flex items-center gap-1 shrink-0">
              <button data-nudge="-1" data-tid="${st.task_id}" data-start="${st.start}"
                class="gantt-nudge px-1.5 py-0.5 rounded bg-slate-200 hover:bg-slate-300 text-[10px] text-slate-800" title="提前1天（触发防呆校验）">-1天</button>
              <button data-nudge="1" data-tid="${st.task_id}" data-start="${st.start}"
                class="gantt-nudge px-1.5 py-0.5 rounded bg-slate-200 hover:bg-slate-300 text-[10px] text-slate-800" title="顺延1天（触发防呆校验）">+1天</button>
            </div>
          </div>
          <div class="relative flex-1 overflow-hidden" style="min-width:${totalWidth}px; height:34px;">
            <div style="width:${3 * dayWidth}px" class="frozen-zone absolute inset-y-0 left-0 border-r border-dashed border-slate-400 pointer-events-none"></div>
            ${extMarker}
            <div style="left:${leftPx}px; width:${widthPx}px"
              class="absolute top-1.5 h-6 rounded ${barColor} text-white text-[10px] px-1.5 flex items-center justify-between shadow-sm overflow-hidden whitespace-nowrap"
              title="${st.task_name} | D${st.start}~D${st.end} | 模式:${badge.text} | 残余延误:${st.residual_delay}天">
              <span class="truncate">D${st.start}-D${st.end} ${st.task_name}</span>
              <span class="ml-1 px-1 rounded ${badge.cls} text-[9px] shrink-0">${badge.text}</span>
            </div>
          </div>
        </div>
      `;
    }
  }

  container.innerHTML = `
    <div class="overflow-x-auto border border-slate-200 rounded-lg bg-white">
      <div class="min-w-max">
        <div class="flex border-b border-slate-300 bg-slate-50 sticky top-0 z-10">
          <div class="w-80 shrink-0 px-3 py-1.5 border-r border-slate-200 text-xs font-bold text-slate-700 flex items-center justify-between">
            <span>任务节点 / 责任专业</span>
            <span class="text-[10px] font-normal text-slate-500">防呆微调</span>
          </div>
          <div class="flex" style="width:${totalWidth}px">${headerDays}</div>
        </div>
        ${rowsHtml}
      </div>
    </div>
  `;

  container.querySelectorAll(".gantt-nudge").forEach((btn) => {
    btn.addEventListener("click", () => {
      const tid = btn.getAttribute("data-tid");
      const curStart = Number(btn.getAttribute("data-start"));
      const delta = Number(btn.getAttribute("data-nudge"));
      if (typeof onAdjustTask === "function") {
        onAdjustTask(tid, curStart + delta);
      }
    });
  });
}
