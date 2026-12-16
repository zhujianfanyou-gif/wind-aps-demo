// Practical Business Workbench for Department Engineers ("我的任务与时间窗")
// Focuses on: Which tasks belong to my department, start/end window, remaining buffer (ΔT & ΔL),
// upstream blockers, department-scoped KPIs, quick filters, and 1-click signoff.

import { api } from "./api_client.js";
import { store } from "./store.js";

const MODE_META = {
  normal: { text: "常规推进", cls: "badge-neutral" },
  parallel: { text: "并行抢工", cls: "badge-warn" },
  expedite: { text: "加班/云算力加急", style: "border-color: var(--brand-border); background: var(--brand-soft); color: var(--brand-accent);" },
};

const engFilter = {
  onlyAlert: false,
  projectId: "",
};

export function renderEngineerWorkbench({ openTraceDrawer, refreshCompliance, showToast }) {
  const host = document.getElementById("myTasksRoot");
  if (!host) return;

  const s = store.get();
  if (!s.dataset || !s.analysis) {
    host.innerHTML = `<div class="panel p-8 text-center text-xs" style="color: var(--text-muted);">正在载入专业任务台账...</div>`;
    return;
  }

  const depts = (s.dataset.resources || []).map((r) => r.department);
  const curDept = depts.includes(s.engineerDept) ? s.engineerDept : depts[0] || "风能";
  const sol = store.getSelectedSolution();
  const projMap = Object.fromEntries((s.dataset.active_projects || []).map((p) => [p.project_id, p]));
  const devMap = Object.fromEntries((s.analysis.deviations || []).map((d) => [d.task_id, d]));
  const optMap = sol ? Object.fromEntries(sol.scheduled_tasks.map((t) => [t.task_id, t])) : {};

  // Filter tasks for selected department
  const deptTasks = (s.dataset.tasks || [])
    .filter((t) => t.department === curDept)
    .map((t) => {
      const opt = optMap[t.task_id];
      const dev = devMap[t.task_id];
      const start = opt ? opt.start : t.planned_start;
      const end = opt ? opt.end : t.planned_end;
      const delay = opt ? opt.residual_delay : Math.max(0, dev ? dev.delta_t : t.planned_end - t.baseline_due_day);
      const deltaL = dev ? dev.delta_l : 0;
      const bufferDays = t.baseline_due_day - end;
      const mode = opt ? opt.selected_mode : "normal";
      const alert = opt
        ? delay > 5 || deltaL > 5
          ? "红色"
          : delay > 0 || deltaL > 0
          ? "黄色"
          : "绿色"
        : dev?.alert_level || "绿色";
      return { raw: t, proj: projMap[t.project_id], dev, start, end, delay, deltaL, bufferDays, mode, alert };
    })
    .sort((a, b) => a.start - b.start || b.delay - a.delay);

  const deptProjIds = [...new Set(deptTasks.map((x) => x.raw.project_id))];
  const urgentCount = deptTasks.filter((x) => x.alert !== "绿色").length;
  const loadSeries = (sol ? sol.daily_resource_load[curDept] : s.beforeLoad?.[curDept]) || [0];
  const peakLoad = Math.max(...loadSeries);
  const resInfo = (s.dataset.resources || []).find((r) => r.department === curDept);

  // Compute cores load if department uses Bladed/Sesam compute
  const computeSeries = (sol ? sol.daily_resource_load["Bladed/Sesam算力"] : s.beforeLoad?.["Bladed/Sesam算力"]) || null;
  const computePeak = resInfo?.max_compute_cores && computeSeries ? Math.max(...computeSeries) : null;

  const signoffObj = (s.compliance?.signoffs || []).find((x) => x.department === curDept);
  const isSigned = Boolean(signoffObj?.signed);
  const deptUrgentComp = (s.compliance?.urgent_compressed_tasks || []).filter((u) => u.department === curDept);

  const visibleTasks = deptTasks.filter(
    (x) =>
      (!engFilter.onlyAlert || x.alert !== "绿色") &&
      (!engFilter.projectId || x.raw.project_id === engFilter.projectId)
  );

  const deptOptions = depts
    .map((d) => `<option value="${d}" ${d === curDept ? "selected" : ""}>${d}专业</option>`)
    .join("");

  const projFilterOptions =
    `<option value="">全部涉及项目 (${deptProjIds.length})</option>` +
    deptProjIds
      .map((pid) => `<option value="${pid}" ${pid === engFilter.projectId ? "selected" : ""}>${pid} ${projMap[pid]?.project_name || ""}</option>`)
      .join("");

  const rowsHtml = visibleTasks.length
    ? visibleTasks
        .map((x) => {
          const t = x.raw;
          const fenceLabel = t.is_frozen
            ? `<span class="badge badge-neutral">D1–D3 冻结锁定</span>`
            : x.start <= 10
            ? `<span class="badge badge-warn">D4–D10 缓冲微调</span>`
            : `<span class="badge badge-ok">自由优化区</span>`;

          const bufMain =
            x.bufferDays >= 0
              ? `<span style="color: var(--ok);">富余 ${x.bufferDays} 天</span>`
              : `<span style="color: var(--risk); font-weight:600;">延误 ${Math.abs(x.bufferDays)} 天</span>`;
          const bufSub = x.deltaL > 0 ? `<div class="text-[10px]" style="color: var(--warn);">采购缺口 ΔL=+${x.deltaL}天</div>` : "";

          const blockerText = t.external_input_day
            ? `外部提资「${t.external_input_name || "输入"}」(D${t.external_input_day})`
            : x.dev?.root_cause_type || "上游顺序衔接正常";

          const alertCls = x.alert === "红色" ? "badge-risk" : x.alert === "黄色" ? "badge-warn" : "badge-ok";
          const mMeta = MODE_META[x.mode] || MODE_META.normal;

          return `
            <tr class="cursor-pointer" data-eng-tid="${t.task_id}">
              <td class="num whitespace-nowrap">
                <div class="font-semibold" style="color: var(--brand-accent);">${t.project_id}</div>
                <div class="text-[11px] truncate max-w-[140px]" style="color: var(--text-muted);" title="${x.proj?.project_name || ""}">${x.proj?.project_name || ""}</div>
              </td>
              <td>
                <div class="font-medium">${t.task_name}</div>
                <div class="text-[11px] num" style="color: var(--text-muted);">${t.wbs_code} · ${t.stage}</div>
              </td>
              <td class="num whitespace-nowrap font-semibold">D${x.start} – D${x.end} <span class="text-[11px] font-normal" style="color: var(--text-muted);">(${x.end - x.start}天)</span></td>
              <td class="num whitespace-nowrap">D${t.baseline_due_day}</td>
              <td class="num whitespace-nowrap">${bufMain}${bufSub}</td>
              <td class="whitespace-nowrap"><span class="badge ${alertCls}">${x.alert}</span></td>
              <td class="whitespace-nowrap">${fenceLabel}</td>
              <td class="text-xs max-w-[180px] truncate" title="${blockerText}">${blockerText}</td>
              <td class="whitespace-nowrap"><span class="badge ${mMeta.cls || ""}" style="${mMeta.style || ""}">${mMeta.text}</span></td>
            </tr>`;
        })
        .join("")
    : `<tr><td colspan="9" class="text-center py-6 text-xs" style="color: var(--text-muted);">当前筛选条件下无匹配任务</td></tr>`;

  host.innerHTML = `
    <!-- 专业选择与限时会签条 -->
    <div class="panel p-4 flex flex-wrap items-center justify-between gap-3">
      <div class="flex flex-wrap items-center gap-3">
        <label class="text-xs font-semibold flex items-center gap-2">
          <span>当前查看专业室：</span>
          <select id="engDeptSelect" class="ctrl-input font-semibold">${deptOptions}</select>
        </label>
        <span class="text-xs" style="color: var(--text-muted);">
          标准日可用工时 <b class="num">${resInfo?.regular_hours_per_day || 16}h</b>（加班上限 +<b class="num">${resInfo?.max_overtime_hours_per_day || 8}h</b>）
          ${resInfo?.max_compute_cores ? `· 仿真算力上限 <b class="num">${resInfo.max_compute_cores} 核</b>` : ""}
        </span>
      </div>
      <div class="flex flex-wrap items-center gap-2">
        ${deptUrgentComp.length ? `<span class="badge badge-warn">含 ${deptUrgentComp.length} 项工期压缩&gt;20%紧迫节点</span>` : ""}
        <span class="badge ${isSigned ? "badge-ok" : "badge-warn"}">${isSigned ? `${curDept}专业已完成会签` : `${curDept}专业待会签（1工作日内）`}</span>
        <button id="btnEngSignoff" class="btn btn-primary" ${isSigned ? "disabled" : ""}>
          ${isSigned ? "已会签确认" : `确认${curDept}专业会签`}
        </button>
      </div>
    </div>

    <!-- 3 张工程师核心 KPI -->
    <div class="grid grid-cols-1 md:grid-cols-3 gap-3">
      <div class="panel p-4">
        <div class="text-xs" style="color: var(--text-secondary);">我名下待完成交付物</div>
        <div class="mt-1 flex items-baseline gap-1">
          <span class="num text-[28px] font-bold leading-none">${deptTasks.length}</span>
          <span class="text-xs" style="color: var(--text-muted);">项任务</span>
        </div>
        <div class="mt-2 text-[11px]" style="color: var(--text-muted);">本专业实际参与 ${deptProjIds.length} 个风电项目</div>
      </div>

      <div class="panel p-4">
        <div class="text-xs" style="color: var(--warn);">需重点盯办（红/黄延误或供货缺口）</div>
        <div class="mt-1 flex items-baseline gap-1">
          <span class="num text-[28px] font-bold leading-none" style="color:${urgentCount > 0 ? "var(--risk)" : "var(--ok)"};">${urgentCount}</span>
          <span class="text-xs" style="color: var(--text-muted);">项</span>
        </div>
        <div class="mt-2 text-[11px]" style="color: var(--text-muted);">点击下方任一任务行可查看上游前置依赖</div>
      </div>

      <div class="panel p-4">
        <div class="text-xs" style="color: var(--brand-accent);">${curDept}专业峰值人力负荷</div>
        <div class="mt-1 flex items-baseline gap-1">
          <span class="num text-[28px] font-bold leading-none" style="color:${peakLoad > 100 ? "var(--risk)" : peakLoad >= 85 ? "var(--warn)" : "var(--ok)"};">${peakLoad}</span>
          <span class="text-xs" style="color: var(--text-muted);">%</span>
          ${computePeak != null ? `<span class="ml-2 text-xs num" style="color: var(--text-secondary);">算力峰值 ${computePeak}%</span>` : ""}
        </div>
        <div class="mt-2 text-[11px]" style="color: var(--text-muted);">${sol ? `当前展示：${sol.tag}` : "当前为优化前初始排期（运行优化可自动削峰）"}</div>
      </div>
    </div>

    <!-- 我的任务与时间窗明细表 -->
    <div class="panel">
      <div class="panel-header flex-wrap gap-2">
        <h2 class="panel-title">${curDept}专业 · 我的任务清单与可用时间窗</h2>
        <div class="flex flex-wrap items-center gap-2 text-xs">
          <label class="inline-flex items-center gap-1.5 cursor-pointer">
            <input id="chkEngAlertOnly" type="checkbox" ${engFilter.onlyAlert ? "checked" : ""} class="accent-[#003990]" />
            <span>仅看红/黄延误项</span>
          </label>
          <select id="selEngProj" class="ctrl-input">${projFilterOptions}</select>
        </div>
      </div>
      <div class="overflow-x-auto">
        <table class="data-table">
          <thead>
            <tr>
              <th>工程号 / 项目</th>
              <th>WBS 与交付物</th>
              <th>计划执行时间窗</th>
              <th>要求完成日(T平)</th>
              <th>剩余缓冲 / 延误</th>
              <th>状态</th>
              <th>时间栅栏</th>
              <th>上游前置卡点</th>
              <th>执行方式</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      </div>
    </div>
  `;

  document.getElementById("engDeptSelect")?.addEventListener("change", (e) => {
    engFilter.projectId = "";
    store.set({ engineerDept: e.target.value });
    renderEngineerWorkbench({ openTraceDrawer, refreshCompliance, showToast });
  });

  document.getElementById("chkEngAlertOnly")?.addEventListener("change", (e) => {
    engFilter.onlyAlert = e.target.checked;
    renderEngineerWorkbench({ openTraceDrawer, refreshCompliance, showToast });
  });

  document.getElementById("selEngProj")?.addEventListener("change", (e) => {
    engFilter.projectId = e.target.value;
    renderEngineerWorkbench({ openTraceDrawer, refreshCompliance, showToast });
  });

  document.getElementById("btnEngSignoff")?.addEventListener("click", async () => {
    try {
      await api.submitSignoff({ department: curDept, signer: `${curDept}室工程师`, sign_all: false });
      showToast(`${curDept}专业会签确认完成`, "success");
      if (refreshCompliance) await refreshCompliance();
      renderEngineerWorkbench({ openTraceDrawer, refreshCompliance, showToast });
    } catch (err) {
      showToast(err.message, "error");
    }
  });

  host.querySelectorAll("tr[data-eng-tid]").forEach((tr) => {
    tr.addEventListener("click", () => {
      const dev = devMap[tr.dataset.engTid];
      if (dev && openTraceDrawer) openTraceDrawer(dev);
    });
  });
}
