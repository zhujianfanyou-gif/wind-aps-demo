// P1: Industrial SVG Gantt Chart
// Features: Collapsible project groups, Day/Week zoom, D1-D3 Frozen Zone,
// Baseline shadow bars, SVG dependency arrows (critical / all), Critical Path highlight,
// External input markers, True horizontal drag + /api/gantt/validate_drag snap-back & warning bubble,
// Keyboard <-/-> nudge, Rich hover card (ΔT, mode, extra_cost_wan).

const MODE_LABEL = {
  normal: { text: "常规", color: "#64748b" },
  parallel: { text: "并行", color: "#f59e0b" },
  expedite: { text: "加急", color: "#3898ec" },
};

const ganttUI = {
  zoom: "day", // day | week
  showAllDeps: false,
  highlightCritical: false,
  collapsedProjects: new Set(),
  selectedTaskId: null,
};

export function renderGanttChart(containerId, solution, projects, onAdjustTask) {
  const container = document.getElementById(containerId);
  if (!container) return;

  if (!solution || !solution.scheduled_tasks?.length) {
    container.innerHTML = `
      <div class="panel p-10 text-center space-y-2">
        <div class="text-sm font-semibold">尚未生成优化排程方案</div>
        <div class="text-xs" style="color: var(--text-muted);">请先点击顶栏「运行 APS 优化」，再查看交互式甘特图与防呆微调。</div>
      </div>`;
    return;
  }

  const projMap = Object.fromEntries((projects || []).map((p) => [p.project_id, p]));
  const maxDay = Math.max(
    40,
    ...solution.scheduled_tasks.map((t) => Math.max(Number(t.end || 30), Number(t.planned_end || 30)) + 4)
  );
  const dayW = ganttUI.zoom === "week" ? 16 : 26;
  const totalW = maxDay * dayW;
  const rowH = 36;
  const headerH = 28;
  const groupH = 30;

  // Group tasks by project
  const grouped = {};
  for (const st of solution.scheduled_tasks) {
    if (!grouped[st.project_id]) grouped[st.project_id] = [];
    grouped[st.project_id].push(st);
  }

  // Build visible flat rows for coordinated left-tree & right-SVG rendering
  const rows = [];
  const taskRowCenter = {};
  let yCursor = headerH;

  for (const [pid, tasks] of Object.entries(grouped)) {
    const collapsed = ganttUI.collapsedProjects.has(pid);
    rows.push({ type: "group", pid, proj: projMap[pid], count: tasks.length, collapsed, y: yCursor, h: groupH });
    yCursor += groupH;
    if (!collapsed) {
      for (const st of tasks) {
        rows.push({ type: "task", st, y: yCursor, h: rowH });
        taskRowCenter[st.task_id] = {
          y: yCursor + rowH / 2,
          startX: (st.start - 1) * dayW,
          endX: (st.end - 1) * dayW,
          st,
        };
        yCursor += rowH;
      }
    }
  }
  const svgH = Math.max(240, yCursor + 8);

  // Toolbar
  const toolbarHtml = `
    <div class="panel-header flex-wrap gap-2">
      <div class="flex items-center gap-3 text-xs">
        <span class="font-semibold">SVG 排程甘特图</span>
        <span style="color: var(--text-muted);">上方实条 = 优化后 · 下方灰影条 = 原计划 · 拖拽或选中后按 ←/→ 键微调</span>
      </div>
      <div class="flex flex-wrap items-center gap-3 text-xs">
        <label class="inline-flex items-center gap-1.5 cursor-pointer">
          <input id="chkGanttCrit" type="checkbox" ${ganttUI.highlightCritical ? "checked" : ""} class="accent-[#003990]" />
          <span>高亮关键路径</span>
        </label>
        <label class="inline-flex items-center gap-1.5 cursor-pointer">
          <input id="chkGanttAllDeps" type="checkbox" ${ganttUI.showAllDeps ? "checked" : ""} class="accent-[#003990]" />
          <span>显示全部依赖线</span>
        </label>
        <div class="inline-flex rounded border overflow-hidden" style="border-color: var(--border-default);">
          <button data-gzoom="day" class="gzoom-btn px-2.5 py-0.5 ${ganttUI.zoom === "day" ? "btn-primary" : "btn-secondary"}" style="height:24px; border:0;">日视图</button>
          <button data-gzoom="week" class="gzoom-btn px-2.5 py-0.5 ${ganttUI.zoom === "week" ? "btn-primary" : "btn-secondary"}" style="height:24px; border:0;">周视图</button>
        </div>
      </div>
    </div>`;

  // Left tree rows
  const leftRowsHtml = rows
    .map((r) => {
      if (r.type === "group") {
        return `
          <div data-toggle-proj="${r.pid}" style="height:${r.h}px; background: var(--bg-subtle); border-bottom: 1px solid var(--border-default);"
            class="px-3 flex items-center justify-between text-xs font-semibold cursor-pointer select-none">
            <span class="truncate">
              <span class="num mr-1" style="color: var(--brand-accent);">${r.collapsed ? "+" : "−"} ${r.pid}</span>
              <span>${r.proj ? r.proj.project_name : ""}</span>
            </span>
            <span class="num text-[11px]" style="color: var(--text-muted);">${r.count}</span>
          </div>`;
      }
      const st = r.st;
      const m = MODE_LABEL[st.selected_mode] || MODE_LABEL.normal;
      const isSel = ganttUI.selectedTaskId === st.task_id;
      const dim = ganttUI.highlightCritical && !st.is_critical ? "opacity-35" : "";
      return `
        <div data-sel-task="${st.task_id}" style="height:${r.h}px; border-bottom: 1px solid var(--border-default); background: ${isSel ? "var(--brand-soft)" : "transparent"};"
          class="px-3 flex items-center justify-between gap-1 text-xs cursor-pointer ${dim}">
          <div class="truncate flex items-center gap-1.5 min-w-0">
            <span class="px-1 py-0.5 rounded text-[10px] border shrink-0" style="border-color: var(--border-default); color: var(--text-secondary);">${st.department}</span>
            <span class="truncate font-medium" title="${st.task_name}">${st.wbs_code}</span>
          </div>
          <span class="px-1.5 py-0.5 rounded text-[10px] border shrink-0" style="border-color:${m.color}; color:${m.color};">${m.text}</span>
        </div>`;
    })
    .join("");

  // SVG grid lines & header ticks
  let svgGrid = "";
  let svgHeader = "";
  for (let d = 1; d <= maxDay; d++) {
    const x = (d - 1) * dayW;
    const isWeekTick = d === 1 || d % 5 === 0;
    svgGrid += `<line x1="${x}" y1="${headerH}" x2="${x}" y2="${svgH}" stroke="var(--grid-line)" stroke-width="1" />`;
    if (ganttUI.zoom === "day" || isWeekTick) {
      svgHeader += `<text x="${x + dayW / 2}" y="18" text-anchor="middle" font-size="10" font-family="JetBrains Mono, monospace" fill="${d <= 3 ? "var(--warn)" : "var(--text-muted)"}">D${d}</text>`;
    }
  }

  // Frozen zone D1-D3 hatch pattern
  const frozenW = 3 * dayW;
  const svgDefs = `
    <defs>
      <pattern id="frozenHatch" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
        <line x1="0" y1="0" x2="0" y2="8" stroke="rgba(148,163,184,0.22)" stroke-width="3" />
      </pattern>
      <marker id="depArrow" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="5" markerHeight="5" orient="auto">
        <path d="M0,1 L7,4 L0,7 Z" fill="var(--brand-accent)" />
      </marker>
    </defs>`;

  // Horizontal row bands
  let svgBands = "";
  for (const r of rows) {
    if (r.type === "group") {
      svgBands += `<rect x="0" y="${r.y}" width="${totalW}" height="${r.h}" fill="var(--bg-subtle)" />`;
    }
    svgBands += `<line x1="0" y1="${r.y + r.h}" x2="${totalW}" y2="${r.y + r.h}" stroke="var(--border-default)" stroke-width="0.7" />`;
  }

  // SVG Dependency lines (orthogonal elbows)
  let svgDeps = "";
  for (const r of rows) {
    if (r.type !== "task") continue;
    const st = r.st;
    if (!ganttUI.showAllDeps && !st.is_critical) continue;
    const dst = taskRowCenter[st.task_id];
    for (const pid of st.predecessors || []) {
      const src = taskRowCenter[pid];
      if (!src || !dst) continue;
      const midX = Math.max(src.endX + 6, dst.startX - 6);
      const opacity = st.is_critical ? 0.72 : 0.3;
      svgDeps += `<path d="M ${src.endX} ${src.y} L ${midX} ${src.y} L ${midX} ${dst.y} L ${dst.startX} ${dst.y}" fill="none" stroke="var(--brand-accent)" stroke-opacity="${opacity}" stroke-width="1.2" marker-end="url(#depArrow)" />`;
    }
  }

  // Task bars (baseline shadow + optimized bar + external input marker)
  let svgBars = "";
  for (const r of rows) {
    if (r.type !== "task") continue;
    const st = r.st;
    const optX = Math.max(0, (st.start - 1) * dayW);
    const optW = Math.max(dayW, (st.end - st.start) * dayW);
    const baseX = Math.max(0, (st.planned_start - 1) * dayW);
    const baseW = Math.max(dayW, (st.planned_end - st.planned_start) * dayW);

    const fill = st.is_frozen
      ? "#475569"
      : st.residual_delay > 5
      ? "var(--risk)"
      : st.residual_delay > 0
      ? "var(--warn)"
      : "#003990";
    const opacity = ganttUI.highlightCritical && !st.is_critical ? 0.32 : 1;
    const cursor = st.is_frozen ? "not-allowed" : "grab";

    // External input marker (inverted triangle + dashed drop line)
    let extSvg = "";
    if (st.external_input_day != null) {
      const ex = (st.external_input_day - 1) * dayW;
      extSvg = `
        <line x1="${ex}" y1="${r.y + 3}" x2="${ex}" y2="${r.y + r.h - 2}" stroke="var(--warn)" stroke-width="1" stroke-dasharray="2,2" />
        <polygon points="${ex - 4},${r.y + 2} ${ex + 4},${r.y + 2} ${ex},${r.y + 8}" fill="var(--warn)">
          <title>外部提资「${st.external_input_name || "外部输入"}」到位日 D${st.external_input_day}</title>
        </polygon>`;
    }

    svgBars += `
      <g class="gantt-task-group" data-tid="${st.task_id}" data-start="${st.start}" data-frozen="${st.is_frozen}" opacity="${opacity}" style="cursor:${cursor};">
        ${extSvg}
        <!-- Baseline Shadow Bar (Original Plan) -->
        <rect x="${baseX}" y="${r.y + 24}" width="${baseW}" height="4" rx="2" fill="var(--text-muted)" opacity="0.45" />
        <!-- Optimized Bar -->
        <rect class="gantt-opt-bar" x="${optX}" y="${r.y + 7}" width="${optW}" height="15" rx="3" fill="${fill}" stroke="${ganttUI.selectedTaskId === st.task_id ? "#ffffff" : "none"}" stroke-width="1.5" />
        <text class="gantt-bar-label" x="${optX + 5}" y="${r.y + 18}" font-size="10" font-family="JetBrains Mono, monospace" fill="#ffffff" pointer-events="none">D${st.start}-D${st.end}</text>
      </g>`;
  }

  container.innerHTML = `
    <div class="panel overflow-hidden relative">
      ${toolbarHtml}
      <div class="flex overflow-x-auto relative" id="ganttScrollWrap">
        <div class="w-72 shrink-0 border-r" style="border-color: var(--border-default);">
          <div style="height:${headerH}px; background: var(--bg-subtle); border-bottom: 1px solid var(--border-default);"
            class="px-3 flex items-center justify-between text-[11px] font-semibold" >
            <span style="color: var(--text-secondary);">项目 / WBS / 专业</span>
            <span style="color: var(--text-muted);">模式</span>
          </div>
          ${leftRowsHtml}
        </div>
        <div class="flex-1 overflow-x-auto relative">
          <svg id="ganttSvg" width="${totalW}" height="${svgH}" style="display:block; user-select:none;">
            ${svgDefs}
            <rect x="0" y="0" width="${totalW}" height="${headerH}" fill="var(--bg-subtle)" />
            <rect x="0" y="${headerH}" width="${frozenW}" height="${svgH - headerH}" fill="url(#frozenHatch)" />
            <line x1="${frozenW}" y1="0" x2="${frozenW}" y2="${svgH}" stroke="var(--warn)" stroke-width="1" stroke-dasharray="3,3" />
            ${svgGrid}
            ${svgBands}
            ${svgHeader}
            ${svgDeps}
            ${svgBars}
          </svg>
          <div id="ganttHoverTip" class="hidden fixed z-50 panel px-3 py-2 text-xs pointer-events-none max-w-xs"></div>
          <div id="ganttWarnBubble" class="hidden fixed z-50 panel px-3 py-2 text-xs max-w-sm" style="border-color: var(--risk); background: var(--bg-surface); color: var(--risk);"></div>
        </div>
      </div>
    </div>`;

  // Bind toolbar
  container.querySelector("#chkGanttCrit")?.addEventListener("change", (e) => {
    ganttUI.highlightCritical = e.target.checked;
    renderGanttChart(containerId, solution, projects, onAdjustTask);
  });
  container.querySelector("#chkGanttAllDeps")?.addEventListener("change", (e) => {
    ganttUI.showAllDeps = e.target.checked;
    renderGanttChart(containerId, solution, projects, onAdjustTask);
  });
  container.querySelectorAll(".gzoom-btn").forEach((b) => {
    b.addEventListener("click", () => {
      ganttUI.zoom = b.dataset.gzoom;
      renderGanttChart(containerId, solution, projects, onAdjustTask);
    });
  });
  container.querySelectorAll("[data-toggle-proj]").forEach((el) => {
    el.addEventListener("click", () => {
      const pid = el.dataset.toggleProj;
      if (ganttUI.collapsedProjects.has(pid)) ganttUI.collapsedProjects.delete(pid);
      else ganttUI.collapsedProjects.add(pid);
      renderGanttChart(containerId, solution, projects, onAdjustTask);
    });
  });
  container.querySelectorAll("[data-sel-task]").forEach((el) => {
    el.addEventListener("click", () => {
      ganttUI.selectedTaskId = el.dataset.selTask;
      renderGanttChart(containerId, solution, projects, onAdjustTask);
    });
  });

  // Hover card + True Horizontal Drag
  const hoverTip = container.querySelector("#ganttHoverTip");
  const warnBubble = container.querySelector("#ganttWarnBubble");
  const taskById = Object.fromEntries(solution.scheduled_tasks.map((t) => [t.task_id, t]));

  container.querySelectorAll(".gantt-task-group").forEach((g) => {
    const tid = g.dataset.tid;
    const st = taskById[tid];
    const isFrozen = g.dataset.frozen === "true";

    g.addEventListener("mouseenter", (e) => {
      if (!st || !hoverTip) return;
      const m = MODE_LABEL[st.selected_mode] || MODE_LABEL.normal;
      const deltaT = st.end - st.baseline_due_day;
      hoverTip.innerHTML = `
        <div class="font-semibold">${st.wbs_code} · ${st.task_name}</div>
        <div class="num mt-1" style="color: var(--text-secondary);">
          优化后：D${st.start}–D${st.end} ｜ 原计划：D${st.planned_start}–D${st.planned_end}<br/>
          ΔT：<b>${deltaT > 0 ? "+" : ""}${deltaT}天</b> ｜ 模式：<b>${m.text}</b> ｜ 附加成本：<b>${Number(st.extra_cost_wan || 0).toFixed(1)} 万元</b>
        </div>
        ${st.is_frozen ? `<div class="mt-1" style="color: var(--warn);">冻结区任务（D1–D3），禁止拖拽</div>` : ""}`;
      hoverTip.style.left = `${e.clientX + 14}px`;
      hoverTip.style.top = `${e.clientY + 14}px`;
      hoverTip.classList.remove("hidden");
    });

    g.addEventListener("mousemove", (e) => {
      if (hoverTip && !hoverTip.classList.contains("hidden")) {
        hoverTip.style.left = `${e.clientX + 14}px`;
        hoverTip.style.top = `${e.clientY + 14}px`;
      }
    });

    g.addEventListener("mouseleave", () => hoverTip?.classList.add("hidden"));

    g.addEventListener("mousedown", (downEvt) => {
      ganttUI.selectedTaskId = tid;
      if (isFrozen) {
        if (warnBubble) {
          warnBubble.textContent = `冻结区保护：任务 ${st.wbs_code} 位于 D1–D3 冻结区，禁止拖拽挪动。`;
          warnBubble.style.left = `${downEvt.clientX + 12}px`;
          warnBubble.style.top = `${downEvt.clientY - 36}px`;
          warnBubble.classList.remove("hidden");
          setTimeout(() => warnBubble.classList.add("hidden"), 2800);
        }
        return;
      }

      downEvt.preventDefault();
      const startX = downEvt.clientX;
      let deltaDays = 0;

      const onMove = (moveEvt) => {
        const dx = moveEvt.clientX - startX;
        deltaDays = Math.round(dx / dayW);
        g.setAttribute("transform", `translate(${deltaDays * dayW}, 0)`);
        const lbl = g.querySelector(".gantt-bar-label");
        if (lbl) lbl.textContent = `D${st.start + deltaDays}-D${st.end + deltaDays}`;
      };

      const onUp = async (upEvt) => {
        window.removeEventListener("mousemove", onMove);
        window.removeEventListener("mouseup", onUp);
        if (deltaDays === 0) return;

        const targetStart = st.start + deltaDays;
        const result = onAdjustTask ? await onAdjustTask(tid, targetStart, { silentToast: true }) : { valid: false };
        if (!result || !result.valid) {
          // Smooth 200ms snap-back + warning bubble
          g.style.transition = "transform 200ms ease";
          g.setAttribute("transform", "translate(0, 0)");
          const lbl = g.querySelector(".gantt-bar-label");
          if (lbl) lbl.textContent = `D${st.start}-D${st.end}`;
          setTimeout(() => { g.style.transition = ""; }, 220);

          if (warnBubble && result?.warnings?.length) {
            warnBubble.innerHTML = `<div class="font-semibold mb-1">防呆校验拦截（已弹回原位）</div>` + result.warnings.map((w) => `<div>• ${w}</div>`).join("");
            warnBubble.style.left = `${Math.min(window.innerWidth - 360, upEvt.clientX + 12)}px`;
            warnBubble.style.top = `${Math.max(60, upEvt.clientY - 40)}px`;
            warnBubble.classList.remove("hidden");
            setTimeout(() => warnBubble.classList.add("hidden"), 4500);
          }
        }
      };

      window.addEventListener("mousemove", onMove);
      window.addEventListener("mouseup", onUp);
    });
  });

  // Keyboard <- / -> nudge for selected task
  if (!window._decGanttKeyBound) {
    window._decGanttKeyBound = true;
    window.addEventListener("keydown", (e) => {
      if (e.target && ["INPUT", "TEXTAREA", "SELECT"].includes(e.target.tagName)) return;
      if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
      if (!ganttUI.selectedTaskId || !window._decGanttNudgeHandler) return;
      e.preventDefault();
      window._decGanttNudgeHandler(ganttUI.selectedTaskId, e.key === "ArrowRight" ? 1 : -1);
    });
  }
  window._decGanttNudgeHandler = (tid, delta) => {
    const st = taskById[tid];
    if (!st || st.is_frozen) return;
    if (onAdjustTask) onAdjustTask(tid, st.start + delta);
  };
}
