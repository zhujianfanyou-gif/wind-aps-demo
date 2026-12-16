// P0: Centralized Reactive Store for DEC Wind APS Cockpit

const savedTheme = (() => {
  try {
    return localStorage.getItem("dec_aps_theme") || "dark";
  } catch {
    return "dark";
  }
})();

const savedRole = (() => {
  try {
    return localStorage.getItem("dec_aps_role") || "planner";
  } catch {
    return "planner";
  }
})();

const savedDept = (() => {
  try {
    return localStorage.getItem("dec_aps_dept") || "风能";
  } catch {
    return "风能";
  }
})();

const state = {
  theme: savedTheme,
  role: savedRole, // planner | engineer | executive
  engineerDept: savedDept,
  activeView: savedRole === "engineer" ? "my_tasks" : "overview", // overview | my_tasks | rd_flow | resources | optimize | schedule | explainer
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
    if (patch.role) {
      try {
        localStorage.setItem("dec_aps_role", patch.role);
      } catch {}
    }
    if (patch.engineerDept) {
      try {
        localStorage.setItem("dec_aps_dept", patch.engineerDept);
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
