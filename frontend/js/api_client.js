// WP-5: REST API Client wrapping all 7 FastAPI endpoints
const API_BASE = "";

async function request(url, options = {}) {
  const res = await fetch(`${API_BASE}${url}`, {
    headers: { "Content-Type": "application/json", ...(options.headers || {}) },
    ...options,
  });
  if (!res.ok) {
    let detail = res.statusText;
    try {
      const body = await res.json();
      detail = body.detail || JSON.stringify(body);
    } catch {}
    throw new Error(`API ${url} 失败 (${res.status}): ${detail}`);
  }
  return res.json();
}

export const api = {
  getDataset(includeWhatIf = false) {
    return request(`/api/dataset?include_what_if_offshore=${includeWhatIf}`);
  },
  resetDataset() {
    return request("/api/dataset/reset", { method: "POST" });
  },
  analyzeDeviations(includeWhatIf = false) {
    return request(`/api/analyze/deviations?include_what_if_offshore=${includeWhatIf}`, {
      method: "POST",
    });
  },
  runOptimize(includeWhatIf = false, lockedTasks = []) {
    return request("/api/optimize/run", {
      method: "POST",
      body: JSON.stringify({
        include_what_if_offshore: includeWhatIf,
        locked_tasks: lockedTasks,
      }),
    });
  },
  validateDrag(solutionId, taskId, newStart) {
    return request("/api/gantt/validate_drag", {
      method: "POST",
      body: JSON.stringify({
        solution_id: solutionId,
        task_id: taskId,
        new_start: newStart,
      }),
    });
  },
  approveBaseline(solutionId, approver, comment) {
    return request("/api/baseline/approve", {
      method: "POST",
      body: JSON.stringify({
        solution_id: solutionId,
        approver,
        comment,
      }),
    });
  },
  getExportUrl(solutionId) {
    return `${API_BASE}/api/export/decision_table?solution_id=${encodeURIComponent(solutionId)}`;
  },
  assessWindLoad(payload) {
    return request("/api/rd/load_assess", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },
  computeBomPlans(payload) {
    return request("/api/rd/bom_plans", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },
  finalComplianceCheck(solutionId = "sol_C") {
    return request(`/api/rd/final_compliance_check?solution_id=${encodeURIComponent(solutionId)}`, {
      method: "POST",
    });
  },
  submitSignoff(payload) {
    return request("/api/rd/signoff", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },
};
