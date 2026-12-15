// P1: R&D Full-Flow Interactive SVG Topology & Calculation Workbench (BU-1 ~ BU-7)
import { api } from "./api_client.js";
import { store } from "./store.js";

let debounceTimer = null;

export function initRdWorkflowTab(getSelectedSolutionId, showToast, onJumpPrinciple) {
  const runBtn = document.getElementById("btnRunRdCalc");
  const checkBtn = document.getElementById("btnRunCompliance");
  const signAllBtn = document.getElementById("btnSignAllDepts");
  if (!runBtn) return;

  function readInputs() {
    const loadPayload = {
      project_id: document.getElementById("rdProjId").value,
      tower_type: document.getElementById("rdTowerType").value,
      t0_level1_day: 1,
      proj_annual_wind_speed: Number(document.getElementById("rdProjWind").value),
      design_annual_wind_speed: Number(document.getElementById("rdDesignWind").value),
      proj_air_density: Number(document.getElementById("rdProjRho").value),
      design_air_density: 1.225,
      proj_extreme_wind_speed: Number(document.getElementById("rdProjVext").value),
      design_extreme_wind_speed: 50.0,
      turbulence_exceed_ratio: Number(document.getElementById("rdRover").value),
      turbulence_exceed_amplitude: Number(document.getElementById("rdAover").value),
      dlc_case_count: Number(document.getElementById("rdDlcCount").value),
      parallel_cores: Number(document.getElementById("rdCores").value),
    };
    const bomExtra = {
      safety_margin_pct: Number(document.getElementById("rdMargin").value),
      needs_third_party: document.getElementById("rdThirdParty").checked,
      needs_load_update: document.getElementById("rdLoadUpdate").checked,
      needs_design_opt: document.getElementById("rdDesignOpt").checked,
      is_outsourced_blade: document.getElementById("rdOutsourcedBlade").checked,
      tower_model_ready_day: Number(document.getElementById("rdTowerModelDay").value),
      turbine_count: Number(document.getElementById("rdTurbineCount").value),
      option_count: Number(document.getElementById("rdOptionCount").value),
      is_overseas: document.getElementById("rdOverseas").checked,
      has_over_contract: document.getElementById("rdOverContract").checked,
    };
    return { loadPayload, bomExtra };
  }

  async function runFullRdCalc() {
    const { loadPayload, bomExtra } = readInputs();
    try {
      const loadRes = await api.assessWindLoad(loadPayload);
      const bomRes = await api.computeBomPlans({
        project_id: loadPayload.project_id,
        match_level: loadRes.match_level,
        load_output_day: loadRes.load_output_day,
        tower_type: loadPayload.tower_type,
        ...bomExtra,
      });
      store.set({ lastRdLoad: loadRes, lastRdBom: bomRes, lastRdInput: { ...loadPayload, ...bomExtra } });
      renderFlowTopology(loadRes, bomRes);
      renderLoadResult(loadRes);
      renderBomResult(bomRes);
      await refreshCompliance();
    } catch (e) {
      showToast(e.message, "error");
    }
  }

  function scheduleAutoCalc() {
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(runFullRdCalc, 300);
  }

  function renderFlowTopology(loadRes, bomRes) {
    const box = document.getElementById("rdFlowTopology");
    if (!box) return;
    const blocked = bomRes.blocked_for_redesign;
    const b1Stroke = loadRes.exceeds_7d_limit || blocked ? "var(--risk)" : "var(--brand-accent)";
    const bomStroke = blocked ? "var(--risk)" : "var(--brand-accent)";
    const bomDash = blocked ? 'stroke-dasharray="4,3"' : "";
    const downstreamOpacity = blocked ? 0.38 : 1;
    const b5Max = Math.max(...bomRes.other_bom_batches.map((b) => b.due_day));

    box.innerHTML = `
      <svg viewBox="0 0 980 156" class="w-full h-auto" style="min-width:740px;">
        <defs>
          <marker id="flowArr" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto">
            <path d="M0,1 L7,4 L0,7 Z" fill="var(--text-muted)" />
          </marker>
        </defs>
        <!-- Connectors -->
        <path d="M 155 78 L 210 30 M 155 78 L 210 78 M 155 78 L 210 126" fill="none" stroke="var(--text-muted)" stroke-width="1.3" marker-end="url(#flowArr)" />
        <path d="M 365 78 L 430 78 M 365 126 L 430 88" fill="none" stroke="var(--warn)" stroke-width="1.5" marker-end="url(#flowArr)" />
        <path d="M 365 30 L 560 72" fill="none" stroke="var(--text-muted)" stroke-width="1.2" marker-end="url(#flowArr)" />
        <path d="M 505 78 L 560 78" fill="none" stroke="var(--text-muted)" stroke-width="1.4" marker-end="url(#flowArr)" />
        <path d="M 715 78 L 760 78" fill="none" stroke="var(--text-muted)" stroke-width="1.4" marker-end="url(#flowArr)" />
        <path d="M 855 78 L 892 78" fill="none" stroke="var(--text-muted)" stroke-width="1.4" marker-end="url(#flowArr)" />

        <!-- BU-1 -->
        <g>
          <rect x="12" y="48" width="142" height="60" rx="4" fill="var(--bg-elevated)" stroke="${b1Stroke}" stroke-width="1.5" />
          <text x="22" y="68" font-size="11" font-weight="600" fill="var(--text-primary)">BU-1 载荷初版</text>
          <text x="22" y="85" font-size="10" fill="var(--text-secondary)">匹配度：${loadRes.match_level}</text>
          <text x="22" y="100" font-size="11" font-family="JetBrains Mono, monospace" fill="${b1Stroke}">D${loadRes.load_output_day} (${loadRes.total_days}d)</text>
        </g>

        <!-- BU-2 / BU-3 / BU-4 -->
        <g>
          <rect x="214" y="10" width="150" height="38" rx="4" fill="var(--bg-elevated)" stroke="${bomStroke}" ${bomDash} stroke-width="1.3" />
          <text x="224" y="26" font-size="11" font-weight="600" fill="var(--text-primary)">BU-2 长周期BOM</text>
          <text x="224" y="41" font-size="10" font-family="JetBrains Mono, monospace" fill="${bomStroke}">${blocked ? "阻断：需反馈改型" : `D${bomRes.long_lead_bom.release_day} (${bomRes.long_lead_bom.total_duration_days}d)`}</text>

          <rect x="214" y="59" width="150" height="38" rx="4" fill="var(--bg-elevated)" stroke="${bomStroke}" ${bomDash} stroke-width="1.3" />
          <text x="224" y="75" font-size="11" font-weight="600" fill="var(--text-primary)">BU-3 叶片BOM</text>
          <text x="224" y="90" font-size="10" font-family="JetBrains Mono, monospace" fill="${bomStroke}">${blocked ? "阻断：需反馈改型" : `D${bomRes.blade_bom.release_day} (${bomRes.blade_bom.total_duration_days}d)`}</text>

          <rect x="214" y="108" width="150" height="38" rx="4" fill="var(--bg-elevated)" stroke="${bomStroke}" ${bomDash} stroke-width="1.3" />
          <text x="224" y="124" font-size="11" font-weight="600" fill="var(--text-primary)">BU-4 塔筒BOM</text>
          <text x="224" y="139" font-size="10" font-family="JetBrains Mono, monospace" fill="${bomStroke}">${blocked ? "阻断：需反馈改型" : `D${bomRes.tower_bom.release_day} (${bomRes.tower_bom.total_duration_days}d)`}</text>
        </g>

        <!-- Milestone A Diamond -->
        <g opacity="${downstreamOpacity}">
          <polygon points="468,46 504,78 468,110 432,78" fill="var(--warn-bg)" stroke="var(--warn)" stroke-width="1.6" />
          <text x="468" y="74" text-anchor="middle" font-size="10" font-weight="700" fill="var(--warn)">里程碑 A</text>
          <text x="468" y="89" text-anchor="middle" font-size="10" font-family="JetBrains Mono, monospace" fill="var(--text-primary)">D${bomRes.milestone_a_day}</text>
          <text x="468" y="124" text-anchor="middle" font-size="9" fill="var(--text-muted)">叶片/塔筒耦合收敛</text>
        </g>

        <!-- BU-5 -->
        <g opacity="${downstreamOpacity}">
          <rect x="564" y="48" width="150" height="60" rx="4" fill="var(--bg-elevated)" stroke="var(--brand-accent)" stroke-width="1.3" />
          <text x="574" y="68" font-size="11" font-weight="600" fill="var(--text-primary)">BU-5 四批次+支线</text>
          <text x="574" y="84" font-size="10" fill="var(--text-secondary)">${bomRes.other_bom_scenario}</text>
          <text x="574" y="99" font-size="10" font-family="JetBrains Mono, monospace" fill="var(--brand-accent)">收口 D${b5Max}</text>
        </g>

        <!-- BU-6 & BU-7 -->
        <g opacity="${downstreamOpacity}">
          <rect x="764" y="54" width="90" height="48" rx="4" fill="var(--bg-elevated)" stroke="var(--border-strong)" stroke-width="1.2" />
          <text x="809" y="75" text-anchor="middle" font-size="11" font-weight="600" fill="var(--text-primary)">BU-6 偏差</text>
          <text x="809" y="91" text-anchor="middle" font-size="10" fill="var(--text-muted)">ΔT/ΔL寻优</text>

          <rect x="896" y="54" width="76" height="48" rx="4" fill="var(--brand-soft)" stroke="var(--brand-border)" stroke-width="1.3" />
          <text x="934" y="75" text-anchor="middle" font-size="11" font-weight="600" fill="var(--text-primary)">BU-7</text>
          <text x="934" y="91" text-anchor="middle" font-size="10" fill="var(--text-secondary)">V1.0发布</text>
        </g>
      </svg>`;
  }

  function renderLoadResult(r) {
    const levels = ["良好", "适中", "一般", "不足", "不匹配"];
    const gaugeHtml = levels
      .map((lv) => {
        const active = lv === r.match_level;
        const col = lv === "良好" ? "var(--ok)" : lv === "适中" ? "var(--brand-accent)" : lv === "一般" ? "var(--warn)" : "var(--risk)";
        return `<div class="flex-1 text-center py-1 rounded text-[11px] font-semibold border" style="border-color:${active ? col : "var(--border-default)"}; background:${active ? col : "var(--bg-subtle)"}; color:${active ? "#fff" : "var(--text-muted)"};">${lv}</div>`;
      })
      .join("");

    const metrics = [
      { k: "Kvi 年均风速", v: r.k_vi },
      { k: "Kp 空气密度", v: r.k_p },
      { k: "Kvo 极端风速", v: r.k_vo },
      { k: "Kover 湍流超限", v: r.k_over },
    ];
    const barsHtml = metrics
      .map((m) => {
        const pct = Math.min(100, (Math.abs(m.v) / 15) * 100);
        const col = m.v > 10 ? "var(--risk)" : m.v >= 5 ? "var(--warn)" : m.v > 0 ? "var(--brand-accent)" : "var(--ok)";
        return `
          <div class="grid grid-cols-12 items-center gap-2 text-xs">
            <span class="col-span-3" style="color: var(--text-secondary);">${m.k}</span>
            <div class="col-span-7 relative h-3 rounded overflow-hidden" style="background: var(--bg-subtle);">
              <div style="left:33.3%" class="absolute inset-y-0 w-px bg-amber-500/60" title="5% 阈值"></div>
              <div style="left:66.6%" class="absolute inset-y-0 w-px bg-red-500/70" title="10% 阈值"></div>
              <div style="width:${pct}%; background:${col};" class="h-full"></div>
            </div>
            <span class="col-span-2 num text-right font-semibold" style="color:${col};">${m.v > 0 ? "+" : ""}${m.v}%</span>
          </div>`;
      })
      .join("");

    const nonRevPct = Math.min(100, (r.non_review_days / 10) * 100);
    const revPct = Math.min(100, (r.review_days / 4) * 100);

    document.getElementById("rdLoadOutput").innerHTML = `
      <div class="flex flex-wrap items-center justify-between gap-2 pb-2 mb-3 border-b" style="border-color: var(--border-default);">
        <div class="font-semibold">BU-1 风参评估：${r.scenario_code} · <span style="color: var(--text-secondary);">${r.scenario_desc}</span></div>
        <div class="num text-xs">载荷输出日：<b style="color: var(--brand-accent);">D${r.load_output_day}</b>（总计 ${r.total_days} 天）</div>
      </div>
      <div class="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div class="lg:col-span-6 space-y-2">
          <div class="text-[11px]" style="color: var(--text-muted);">四轴偏差条形图（竖线：5% / 10% 阈值）</div>
          ${barsHtml}
        </div>
        <div class="lg:col-span-6 space-y-3">
          <div>
            <div class="text-[11px] mb-1" style="color: var(--text-muted);">机组匹配度五档刻度</div>
            <div class="flex gap-1.5">${gaugeHtml}</div>
          </div>
          <div class="space-y-1.5 text-xs">
            <div class="flex justify-between"><span>非评审总周期（红线 ≤ 7 天）</span><span class="num font-semibold" style="color:${r.exceeds_7d_limit ? "var(--risk)" : "var(--ok)"};">${r.non_review_days} 天</span></div>
            <div class="relative h-2 rounded overflow-hidden" style="background: var(--bg-subtle);">
              <div style="left:70%" class="absolute inset-y-0 w-0.5 bg-red-500"></div>
              <div style="width:${nonRevPct}%; background:${r.exceeds_7d_limit ? "var(--risk)" : "var(--brand-accent)"};" class="h-full"></div>
            </div>
            <div class="flex justify-between"><span>评审周期（红线 ≤ 2 天）</span><span class="num font-semibold" style="color:${r.exceeds_2d_review_limit ? "var(--risk)" : "var(--ok)"};">${r.review_days} 天</span></div>
            <div class="relative h-2 rounded overflow-hidden" style="background: var(--bg-subtle);">
              <div style="left:50%" class="absolute inset-y-0 w-0.5 bg-red-500"></div>
              <div style="width:${revPct}%; background:${r.exceeds_2d_review_limit ? "var(--risk)" : "var(--ok)"};" class="h-full"></div>
            </div>
          </div>
          <div class="text-[11px] space-y-0.5" style="color: var(--text-secondary);">
            ${r.recommendations.slice(0, 2).map((x) => `<div>• ${x}</div>`).join("")}
          </div>
        </div>
      </div>`;
  }

  function renderBomResult(b) {
    const cards = [b.long_lead_bom, b.blade_bom, b.tower_bom]
      .map((x) => {
        const tot = Math.max(1, x.total_duration_days);
        const seg = (val, col, lbl) =>
          val > 0 ? `<div title="${lbl} ${val}天" style="width:${(val / tot) * 100}%; background:${col};" class="h-full"></div>` : "";
        return `
          <div class="p-3 rounded border" style="background: var(--bg-subtle); border-color:${x.blocked ? "var(--risk)" : "var(--border-default)"};">
            <div class="flex justify-between items-center">
              <span class="font-semibold">${x.bom_type}</span>
              <span class="num font-bold text-sm" style="color:${x.blocked ? "var(--risk)" : "var(--brand-accent)"};">${x.blocked ? "已阻断" : `D${x.release_day} · ${x.total_duration_days}d`}</span>
            </div>
            <div class="text-[11px] mt-1" style="color: var(--text-secondary);">${x.check_mode}</div>
            <div class="h-2 rounded overflow-hidden flex my-2" style="background: var(--bg-elevated);">
              ${seg(x.internal_check_days, "#003990", "内校")}
              ${seg(x.load_update_days, "#f59e0b", "载荷更新")}
              ${seg(x.third_party_days, "#ef4444", "第三方")}
              ${seg(x.opt_revision_days, "#10b981", "改图")}
            </div>
            <div class="num text-[10px]" style="color: var(--text-muted);">内校 ${x.internal_check_days}d + 载荷更新 ${x.load_update_days}d + 第三方 ${x.third_party_days}d + 改图 ${x.opt_revision_days}d</div>
          </div>`;
      })
      .join("");

    // Mini Gantt for Tower Drawing Chain
    const maxTD = Math.max(35, ...(b.tower_drawing_chain || []).map((n) => n.end_day + 2));
    const chainRows = (b.tower_drawing_chain || [])
      .slice(0, 6)
      .map((n) => {
        const l = ((n.start_day - 1) / maxTD) * 100;
        const w = Math.max(4, ((n.end_day - n.start_day) / maxTD) * 100);
        return `
          <div class="grid grid-cols-12 items-center gap-2 text-[11px]">
            <span class="col-span-4 truncate" title="${n.rule}">${n.name}</span>
            <div class="col-span-6 relative h-2.5 rounded" style="background: var(--bg-subtle);">
              <div style="left:${l}%; width:${w}%; background: var(--brand-accent);" class="absolute inset-y-0 rounded"></div>
            </div>
            <span class="col-span-2 num text-right" style="color: var(--text-muted);">D${n.start_day}–D${n.end_day}</span>
          </div>`;
      })
      .join("");

    const batchesHtml = b.other_bom_batches
      .map((x) => `<div class="flex justify-between py-1.5 border-b" style="border-color: var(--border-default);"><span><b>${x.batch_name}</b> <span style="color: var(--text-muted);">(${x.rule_formula})</span></span><span class="num font-bold" style="color: var(--brand-accent);">D${x.due_day}</span></div>`)
      .join("");

    const branchesHtml = b.parallel_branches
      .map((x) => `<div class="flex justify-between py-1.5 border-b" style="border-color: var(--border-default);"><span><b>${x.batch_name}</b> <span style="color: var(--text-muted);">(${x.rule_formula})</span></span><span class="num font-bold" style="color: var(--ok);">D${x.due_day}</span></div>`)
      .join("");

    document.getElementById("rdBomOutput").innerHTML = `
      <div class="flex flex-wrap items-center justify-between gap-2 mb-3">
        <span class="font-semibold">BU-2/3/4 16档期量矩阵与里程碑 A（耦合收敛：<b class="num" style="color: var(--warn);">D${b.milestone_a_day}</b>）</span>
        <span class="badge badge-neutral">BU-5 场景：${b.other_bom_scenario}</span>
      </div>
      <div class="grid grid-cols-1 md:grid-cols-3 gap-3 mb-4">${cards}</div>
      ${chainRows ? `<div class="p-3 rounded border mb-4 space-y-1.5" style="border-color: var(--border-default);"><div class="text-xs font-semibold mb-1">BU-4 塔筒图纸与锚栓会签链路（并行推进）</div>${chainRows}</div>` : ""}
      <div class="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
        <div class="p-3 rounded border" style="border-color: var(--border-default);">
          <div class="font-semibold mb-1.5">BU-5 四批次主线 BOM 排期</div>
          ${batchesHtml}
        </div>
        <div class="p-3 rounded border" style="border-color: var(--border-default);">
          <div class="font-semibold mb-1.5">BU-5 独立并行支线（不占主线工期）</div>
          ${branchesHtml}
        </div>
      </div>`;
  }

  async function refreshCompliance() {
    const out = document.getElementById("rdComplianceOutput");
    if (!out) return;
    try {
      const solId = getSelectedSolutionId() || "sol_C";
      const res = await api.finalComplianceCheck(solId);
      store.set({ compliance: res });

      const approveBtn = document.getElementById("btnOpenApprove");
      if (approveBtn) {
        approveBtn.disabled = !res.all_passed;
        approveBtn.title = res.all_passed
          ? "4 项合规自检与 9 方会签已全部通过，可冻结 V1.0 基线"
          : "存在未通过的合规自检项或未完成 9 方会签";
      }

      const checksHtml = res.checks
        .map(
          (c) => `
        <div class="p-2.5 rounded border" style="border-color:${c.passed ? "var(--ok-border)" : "var(--warn-border)"}; background:${c.passed ? "var(--ok-bg)" : "var(--warn-bg)"};">
          <div class="font-semibold text-xs" style="color:${c.passed ? "var(--ok)" : "var(--warn)"};">${c.passed ? "[通过]" : "[待完成]"} ${c.name}</div>
          <div class="text-[11px] mt-0.5" style="color: var(--text-primary);">${c.detail}</div>
        </div>`
        )
        .join("");

      const signoffsHtml = res.signoffs
        .map(
          (s) => `
        <button data-dept="${s.department}" class="btn-sign-dept px-2.5 py-1 rounded border text-xs font-medium"
          style="background:${s.signed ? "var(--brand)" : "transparent"}; color:${s.signed ? "#fff" : "var(--text-secondary)"}; border-color:${s.signed ? "var(--brand-border)" : "var(--border-default)"};">
          ${s.signed ? "已签 · " : ""}${s.department}
        </button>`
        )
        .join("");

      const urgentHtml = res.urgent_compressed_tasks.length
        ? res.urgent_compressed_tasks
            .slice(0, 3)
            .map(
              (u) => `<div class="p-2 rounded border text-[11px]" style="border-color: var(--warn-border); background: var(--warn-bg);"><b>[${u.project_id}] ${u.task_name}</b>（${u.department}，压缩 <span class="num">${u.compression_pct}%</span>：<span class="num">${u.normal_days}d→${u.optimized_days}d</span>）｜保底措施：${u.safeguard_measure}</div>`
            )
            .join("")
        : `<div class="text-xs" style="color: var(--text-muted);">当前无工期压缩超过 20% 的紧迫节点。</div>`;

      out.innerHTML = `
        <div class="grid grid-cols-1 md:grid-cols-2 gap-2 mb-3">${checksHtml}</div>
        <div class="mb-3">
          <div class="text-xs font-semibold mb-1.5" style="color: var(--text-secondary);">9 方跨专业 1 工作日限时会签</div>
          <div class="flex flex-wrap gap-1.5">${signoffsHtml}</div>
        </div>
        <div>
          <div class="text-xs font-semibold mb-1.5" style="color: var(--text-secondary);">工期压缩 &gt;20% 紧迫节点保底措施（共 ${res.urgent_compressed_tasks.length} 项）</div>
          <div class="space-y-1.5">${urgentHtml}</div>
        </div>`;

      out.querySelectorAll(".btn-sign-dept").forEach((b) => {
        b.addEventListener("click", async () => {
          await api.submitSignoff({ department: b.dataset.dept, signer: `${b.dataset.dept}室负责人`, sign_all: false });
          showToast(`${b.dataset.dept} 会签确认完成`, "success");
          await refreshCompliance();
        });
      });
    } catch (e) {
      showToast(e.message, "error");
    }
  }

  // Bind 300ms debounced auto-recalc on all RD inputs
  const rdContainer = document.getElementById("view-rd_flow");
  rdContainer?.querySelectorAll("input, select").forEach((el) => {
    el.addEventListener("input", scheduleAutoCalc);
    el.addEventListener("change", scheduleAutoCalc);
  });

  runBtn.addEventListener("click", runFullRdCalc);
  checkBtn?.addEventListener("click", refreshCompliance);
  signAllBtn?.addEventListener("click", async () => {
    await api.submitSignoff({ department: "", signer: "各专业室负责人联签", sign_all: true });
    showToast("9 方跨专业会签已全部确认通过", "success");
    await refreshCompliance();
  });

  runFullRdCalc();
  return { refreshCompliance, runFullRdCalc };
}
