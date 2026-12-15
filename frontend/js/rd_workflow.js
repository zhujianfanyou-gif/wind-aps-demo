// WP-10: R&D Full-Flow Calculation Workbench (BU-1 ~ BU-7)
import { api } from "./api_client.js";

export function initRdWorkflowTab(getSelectedSolutionId, showToast) {
  const runBtn = document.getElementById("btnRunRdCalc");
  const checkBtn = document.getElementById("btnRunCompliance");
  const signAllBtn = document.getElementById("btnSignAllDepts");
  if (!runBtn) return;

  async function runFullRdCalc() {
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

    try {
      const loadRes = await api.assessWindLoad(loadPayload);
      renderLoadResult(loadRes);

      const bomPayload = {
        project_id: loadPayload.project_id,
        match_level: loadRes.match_level,
        load_output_day: loadRes.load_output_day,
        safety_margin_pct: Number(document.getElementById("rdMargin").value),
        needs_third_party: document.getElementById("rdThirdParty").checked,
        needs_load_update: document.getElementById("rdLoadUpdate").checked,
        needs_design_opt: document.getElementById("rdDesignOpt").checked,
        is_outsourced_blade: document.getElementById("rdOutsourcedBlade").checked,
        tower_type: loadPayload.tower_type,
        tower_model_ready_day: Number(document.getElementById("rdTowerModelDay").value),
        turbine_count: Number(document.getElementById("rdTurbineCount").value),
        option_count: Number(document.getElementById("rdOptionCount").value),
        is_overseas: document.getElementById("rdOverseas").checked,
        has_over_contract: document.getElementById("rdOverContract").checked,
      };
      const bomRes = await api.computeBomPlans(bomPayload);
      renderBomResult(bomRes);
      await refreshCompliance();
    } catch (e) {
      showToast(e.message, "error");
    }
  }

  function renderLoadResult(r) {
    const matchCls =
      r.match_level === "良好"
        ? "bg-emerald-100 text-emerald-800"
        : r.match_level === "适中"
        ? "bg-blue-100 text-blue-800"
        : r.match_level === "一般"
        ? "bg-amber-100 text-amber-800"
        : "bg-red-100 text-red-800";
    document.getElementById("rdLoadOutput").innerHTML = `
      <div class="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200">
        <div>
          <span class="font-bold text-slate-800">${r.scenario_code}</span> ·
          <span class="text-slate-600">${r.scenario_desc}</span>
        </div>
        <span class="px-2.5 py-0.5 rounded-full font-bold text-xs ${matchCls}">匹配度：${r.match_level}</span>
      </div>
      <div class="grid grid-cols-2 md:grid-cols-5 gap-2 my-3 text-center">
        <div class="bg-slate-50 rounded p-2"><div class="text-[10px] text-slate-500">Kvi 风速偏差</div><div class="font-bold">${r.k_vi}%</div></div>
        <div class="bg-slate-50 rounded p-2"><div class="text-[10px] text-slate-500">Kp 密度偏差</div><div class="font-bold">${r.k_p}%</div></div>
        <div class="bg-slate-50 rounded p-2"><div class="text-[10px] text-slate-500">Kvo 极端风速</div><div class="font-bold">${r.k_vo}%</div></div>
        <div class="bg-slate-50 rounded p-2"><div class="text-[10px] text-slate-500">Kover 湍流超限</div><div class="font-bold">${r.k_over}%</div></div>
        <div class="bg-blue-50 rounded p-2"><div class="text-[10px] text-blue-600">载荷输出日</div><div class="font-bold text-blue-800">D${r.load_output_day} (${r.total_days}天)</div></div>
      </div>
      <div class="text-xs space-y-1">
        <div>周期明细：非评审 <b>${r.non_review_days}天</b>（${r.exceeds_7d_limit ? '<span class="text-red-600 font-bold">超7天红线!</span>' : '<span class="text-emerald-600">≤7天达标</span>'}）｜评审 <b>${r.review_days}天</b>（${r.exceeds_2d_review_limit ? '<span class="text-red-600 font-bold">超2天红线!</span>' : '<span class="text-emerald-600">≤2天达标</span>'}）</div>
        ${r.recommendations.map((x) => `<div class="text-slate-700">• ${x}</div>`).join("")}
      </div>
    `;
  }

  function renderBomResult(b) {
    const cards = [b.long_lead_bom, b.blade_bom, b.tower_bom]
      .map(
        (x) => `
      <div class="rounded-lg border p-3 ${x.blocked ? "border-red-300 bg-red-50" : "border-slate-200 bg-slate-50"}">
        <div class="flex justify-between items-center">
          <span class="font-bold text-slate-800">${x.bom_type}</span>
          <span class="font-bold ${x.blocked ? "text-red-600" : "text-blue-700"}">${x.blocked ? "已阻断改型" : `D${x.release_day} (${x.total_duration_days}天)`}</span>
        </div>
        <div class="text-[11px] text-slate-600 mt-1">${x.check_mode}</div>
        <div class="text-[10px] text-slate-500 mt-1">内校 ${x.internal_check_days}d + 第三方 ${x.third_party_days}d + 载荷更新 ${x.load_update_days}d + 改图 ${x.opt_revision_days}d</div>
        <div class="text-[10px] text-slate-600 mt-1">${x.note}</div>
      </div>`
      )
      .join("");

    const batchesHtml = b.other_bom_batches
      .map(
        (x) => `<div class="flex justify-between py-1 border-b border-slate-100"><span><b>${x.batch_name}</b>（${x.rule_formula}）</span><span class="font-bold text-blue-700">D${x.due_day}</span></div>`
      )
      .join("");

    const branchesHtml = b.parallel_branches
      .map(
        (x) => `<div class="flex justify-between py-1 border-b border-slate-100"><span><b>${x.batch_name}</b>（${x.rule_formula}）</span><span class="font-bold text-emerald-700">D${x.due_day}</span></div>`
      )
      .join("");

    document.getElementById("rdBomOutput").innerHTML = `
      <div class="mb-2 flex items-center justify-between text-xs">
        <span class="font-bold text-slate-800">BU-2/3/4 16档期量矩阵 & 里程碑A收敛（叶片/塔筒耦合收敛日：<b class="text-orange-600">D${b.milestone_a_day}</b>）</span>
        <span class="px-2 py-0.5 rounded bg-indigo-100 text-indigo-800 font-semibold">BU-5 场景：${b.other_bom_scenario}</span>
      </div>
      <div class="grid grid-cols-1 md:grid-cols-3 gap-3 mb-4">${cards}</div>
      <div class="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
        <div class="bg-white border border-slate-200 rounded-lg p-3">
          <div class="font-bold text-slate-700 mb-2">BU-5 四批次主线BOM排期</div>
          ${batchesHtml}
        </div>
        <div class="bg-white border border-slate-200 rounded-lg p-3">
          <div class="font-bold text-slate-700 mb-2">BU-5 独立并行支线（不占主线工期）</div>
          ${branchesHtml}
        </div>
      </div>
    `;
  }

  async function refreshCompliance() {
    try {
      const solId = getSelectedSolutionId() || "sol_C";
      const res = await api.finalComplianceCheck(solId);
      const checksHtml = res.checks
        .map(
          (c) => `
        <div class="p-2.5 rounded border ${c.passed ? "border-emerald-200 bg-emerald-50" : "border-amber-300 bg-amber-50"}">
          <div class="font-bold text-xs ${c.passed ? "text-emerald-800" : "text-amber-900"}">${c.passed ? "✅" : "⚠️"} ${c.name}</div>
          <div class="text-[11px] text-slate-700 mt-0.5">${c.detail}</div>
        </div>`
        )
        .join("");

      const signoffsHtml = res.signoffs
        .map(
          (s) => `
        <button data-dept="${s.department}" class="btn-sign-dept px-2.5 py-1.5 rounded border text-xs ${
            s.signed ? "bg-emerald-600 text-white border-emerald-600" : "bg-white text-slate-700 border-slate-300 hover:bg-slate-50"
          }">
          ${s.signed ? "✓ " : "○ "}${s.department}
        </button>`
        )
        .join("");

      const urgentHtml = res.urgent_compressed_tasks.length
        ? res.urgent_compressed_tasks
            .slice(0, 6)
            .map(
              (u) => `<div class="p-2 rounded bg-orange-50 border border-orange-200 text-[11px]"><b>[${u.project_id}] ${u.task_name}</b>（${u.department}，压缩 ${u.compression_pct}%：${u.normal_days}d→${u.optimized_days}d）｜保底措施：${u.safeguard_measure}</div>`
            )
            .join("")
        : `<div class="text-xs text-slate-500">当前未运行优化或无压缩超 20% 的紧迫节点。</div>`;

      document.getElementById("rdComplianceOutput").innerHTML = `
        <div class="grid grid-cols-1 md:grid-cols-2 gap-2 mb-3">${checksHtml}</div>
        <div class="mb-3">
          <div class="text-xs font-bold text-slate-700 mb-1.5">BU-7 跨专业 1 工作日限时会签（点击单个专业或右上角一键会签）</div>
          <div class="flex flex-wrap gap-2">${signoffsHtml}</div>
        </div>
        <div>
          <div class="text-xs font-bold text-slate-700 mb-1.5">工期压缩 &gt;20% 紧迫节点保底措施绑定（共 ${res.urgent_compressed_tasks.length} 项）</div>
          <div class="space-y-1.5">${urgentHtml}</div>
        </div>
      `;

      document.querySelectorAll(".btn-sign-dept").forEach((b) => {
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

  runBtn.addEventListener("click", runFullRdCalc);
  checkBtn?.addEventListener("click", refreshCompliance);
  signAllBtn?.addEventListener("click", async () => {
    await api.submitSignoff({ department: "", signer: "各专业室负责人联签", sign_all: true });
    showToast("9方跨专业会签已全部确认通过！", "success");
    await refreshCompliance();
  });

  // Initial render
  runFullRdCalc();
}
