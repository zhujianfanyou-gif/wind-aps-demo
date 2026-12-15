// P2: 5-Step Executive Briefing Mode (汇报模式)
// Hides sidebar, switches to dark mode, enlarges typography slightly,
// provides bottom 5-step stepper (<- / -> keys, Esc to exit) with <=30-char captions.

import { store } from "./store.js";

const STEPS = [
  {
    view: "overview",
    title: "1. 多项目撞车态势",
    caption: "4 个在执风电项目汇聚，风能算力与人力峰值达 162.5%，菏泽混塔亮红灯。",
  },
  {
    view: "rd_flow",
    title: "2. 研发链路与卡点",
    caption: "BU-1 风参评估联动 16 档 BOM 与里程碑 A，精准锁定混塔提资滞后卡点。",
  },
  {
    view: "optimize",
    title: "3. 算法求解与方案博弈",
    caption: "NSGA-II 与 CP-SAT 输出 12 个 0 违规帕累托解，A/B/C 三笔明白账一目了然。",
    autoOptimize: true,
  },
  {
    view: "optimize",
    title: "4. 海上 10MW 紧急插单",
    caption: "插入三峡福建 200MW 海上项目，瞬间量化新增赶工成本与常规项目顺延冲击。",
    autoWhatIf: true,
  },
  {
    view: "schedule",
    title: "5. 合规会签与 V1.0 冻结",
    caption: "SVG 甘特图防呆拦截 + 四项合规自检 + 9 方联签，受控冻结 V1.0 终版基线。",
  },
];

let active = false;
let stepIdx = 0;
let prevTheme = "dark";

export function initBriefingMode({ switchView, runOptimization, showToast }) {
  const btn = document.getElementById("btnBriefing");
  const bar = document.getElementById("briefingStepper");
  if (!btn || !bar) return;

  async function applyStep(idx) {
    stepIdx = Math.max(0, Math.min(STEPS.length - 1, idx));
    const st = STEPS[stepIdx];

    if (st.autoOptimize && !store.get().solutions.length) {
      await runOptimization();
    }
    if (st.autoWhatIf && !store.get().includeWhatIf) {
      store.set({ includeWhatIf: true });
      await runOptimization();
    }

    switchView(st.view);
    renderBar();
  }

  function renderBar() {
    const st = STEPS[stepIdx];
    const dots = STEPS.map(
      (x, i) => `
      <button data-bstep="${i}" class="px-2.5 py-1 rounded text-xs font-medium border"
        style="background:${i === stepIdx ? "var(--brand)" : "var(--bg-elevated)"}; color:${i === stepIdx ? "#fff" : "var(--text-secondary)"}; border-color:${i === stepIdx ? "var(--brand-border)" : "var(--border-default)"};">
        ${x.title}
      </button>`
    ).join("");

    bar.innerHTML = `
      <div class="max-w-[1440px] mx-auto px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
        <div class="flex items-center gap-2">
          <span class="badge badge-ok">汇报模式 ${stepIdx + 1}/${STEPS.length}</span>
          <span class="text-sm font-medium" style="color: var(--text-primary);">${st.caption}</span>
        </div>
        <div class="flex flex-wrap items-center gap-1.5">
          ${dots}
          <button id="btnExitBriefing" class="btn btn-secondary ml-2" style="height:28px;">退出 (Esc)</button>
        </div>
      </div>`;

    bar.querySelectorAll("[data-bstep]").forEach((b) => {
      b.addEventListener("click", () => applyStep(Number(b.dataset.bstep)));
    });
    bar.querySelector("#btnExitBriefing")?.addEventListener("click", exit);
  }

  function enter() {
    if (active) return;
    active = true;
    prevTheme = store.get().theme;
    store.set({ theme: "dark" });
    document.getElementById("leftNav")?.classList.add("hidden");
    bar.classList.remove("hidden");
    showToast("已进入总师汇报模式（使用 ← / → 键切换步骤，Esc 退出）", "info");
    applyStep(0);
  }

  function exit() {
    if (!active) return;
    active = false;
    document.getElementById("leftNav")?.classList.remove("hidden");
    bar.classList.add("hidden");
    store.set({ theme: prevTheme });
  }

  btn.addEventListener("click", () => (active ? exit() : enter()));

  window.addEventListener("keydown", (e) => {
    if (!active) return;
    if (e.key === "Escape") exit();
    else if (e.key === "ArrowRight") applyStep(stepIdx + 1);
    else if (e.key === "ArrowLeft") applyStep(stepIdx - 1);
  });
}
