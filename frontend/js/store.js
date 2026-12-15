// P0: Centralized Reactive Store for DEC Wind APS Cockpit

const savedTheme = (() => {
  try {
    return localStorage.getItem("dec_aps_theme") || "dark";
  } catch {
    return "dark";
  }
})();

const state = {
  theme: savedTheme,
  activeView: "overview", // overview | rd_flow | resources | optimize | schedule
  sidebarCollapsed: false,
  includeWhatIf: false,
  dataset: null,
  analysis: null,
  beforeLoad: null,
  solutions: [],
  selectedSolutionId: null,
  whatIfImpact: null,
  solveTrace: null,
  diagnosis: null,
  lastOptimizeSec: null,
  heatmapMode: "before", // before | after | diff
  compliance: null,
  baselineStatus: "草稿态",
  baselineRecord: null,
};

const listeners = new Set();

export const store = {
  get() {
    return state;
  },
  set(patch) {
    Object.assign(state, patch);
    if (patch.theme) {
      document.documentElement.setAttribute("data-theme", patch.theme);
      try {
        localStorage.setItem("dec_aps_theme", patch.theme);
      } catch {}
    }
    listeners.forEach((fn) => fn(state, patch));
  },
  subscribe(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },
  getSelectedSolution() {
    return state.solutions.find((s) => s.solution_id === state.selectedSolutionId) || null;
  },
};

document.documentElement.setAttribute("data-theme", state.theme);
