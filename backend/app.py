"""WP-4: FastAPI Backend Orchestration, Governance APIs & Static Frontend Hosting."""

from __future__ import annotations

import csv
import io
import json
import queue
import threading
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional, Union
from urllib.parse import quote

from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from backend.optimizer.nsga2_engine import run_nsga2_optimization
from backend.rd_flow.bom_calculators import calculate_core_bom_plans
from backend.rd_flow.final_governance import init_signoffs, record_signoff, run_final_compliance_check
from backend.rd_flow.load_assessment import assess_wind_load_plan
from backend.rd_flow.other_bom_scheduler import schedule_other_major_boms
from backend.rules.root_cause import generate_expedite_list, trace_root_causes
from backend.rules.schedule_rules import (
    compute_daily_resource_load,
    evaluate_deviations,
    run_deterministic_schedule,
)
from shared.schemas import (
    BomPlanInput,
    DepartmentSignoff,
    FullBomPlanResponse,
    OptimizationSolution,
    ProjectInfo,
    ResourceCapacity,
    TaskNode,
    WindParamInput,
)

ROOT = Path(__file__).resolve().parents[1]
DATASET_PATH = ROOT / "data" / "wind_demo_dataset.json"
FRONTEND_DIR = ROOT / "frontend"

app = FastAPI(
    title="风电工程技术准备 APS 多目标排期决策舱 API",
    version="2.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class OptimizeRequest(BaseModel):
    include_what_if_offshore: bool = False
    locked_tasks: Union[List[Dict[str, Any]], Dict[str, int]] = Field(default_factory=list)


class ValidateDragRequest(BaseModel):
    solution_id: str
    task_id: str
    new_start: int


class BaselineApproveRequest(BaseModel):
    solution_id: str
    approver: str = "项目计划员-张工"
    comment: str = "同意采用推荐平衡方案并冻结发布 V1.0 基线"


class SignoffRequest(BaseModel):
    department: str
    signer: str = ""
    comment: str = "确认本专业终版节点与保底措施"
    sign_all: bool = False


class AppState:
    def __init__(self) -> None:
        self.all_projects: List[ProjectInfo] = []
        self.resources: List[ResourceCapacity] = []
        self.all_tasks: List[TaskNode] = []
        self.solutions: Dict[str, OptimizationSolution] = {}
        self.base_sol_c_cache: Optional[OptimizationSolution] = None
        self.last_include_what_if: bool = False
        self.baseline_status: str = "草稿态"
        self.baseline_record: Optional[Dict[str, Any]] = None
        self.audit_log: List[Dict[str, Any]] = []
        self.signoffs: List[DepartmentSignoff] = init_signoffs()
        self.reload()

    def reload(self) -> None:
        raw = json.loads(DATASET_PATH.read_text(encoding="utf-8"))
        self.all_projects = [ProjectInfo(**p) for p in raw["projects"]]
        self.resources = [ResourceCapacity(**r) for r in raw["resources"]]
        raw_tasks = [TaskNode(**t) for t in raw["tasks"]]
        self.all_tasks = run_deterministic_schedule(self.all_projects, raw_tasks)
        self.solutions = {}
        self.base_sol_c_cache = None
        self.last_include_what_if = False
        self.baseline_status = "草稿态"
        self.baseline_record = None
        self.audit_log = []
        self.signoffs = init_signoffs()

    def get_active_subset(self, include_what_if: bool = False):
        if include_what_if:
            projs = list(self.all_projects)
        else:
            projs = [p for p in self.all_projects if not p.is_what_if_candidate]
        pids = {p.project_id for p in projs}
        tasks = [t for t in self.all_tasks if t.project_id in pids]
        return projs, tasks


state = AppState()


def _parse_locked_tasks(locked_raw: Union[List[Dict[str, Any]], Dict[str, int]]) -> Dict[str, int]:
    if isinstance(locked_raw, dict):
        return {str(k): int(v) for k, v in locked_raw.items()}
    result: Dict[str, int] = {}
    for item in locked_raw:
        if isinstance(item, dict) and "task_id" in item and ("start" in item or "new_start" in item):
            result[str(item["task_id"])] = int(item.get("start", item.get("new_start")))
    return result


def _build_dependency_chains(tasks: List[TaskNode]) -> Dict[str, List[Dict[str, Any]]]:
    t_map = {t.task_id: t for t in tasks}
    chains: Dict[str, List[Dict[str, Any]]] = {}

    def walk(tid: str, seen: set) -> List[Dict[str, Any]]:
        if tid in seen or tid not in t_map:
            return []
        seen.add(tid)
        t = t_map[tid]
        nodes: List[Dict[str, Any]] = []
        for p in t.predecessors:
            nodes.extend(walk(p, seen))
        nodes.append(
            {
                "task_id": t.task_id,
                "wbs_code": t.wbs_code,
                "task_name": t.task_name,
                "department": t.department,
                "planned_start": t.planned_start,
                "planned_end": t.planned_end,
                "external_input_day": t.external_input_day,
                "external_input_name": t.external_input_name,
            }
        )
        return nodes

    for t in tasks:
        chains[t.task_id] = walk(t.task_id, set())
    return chains


@app.get("/api/dataset")
def get_dataset(include_what_if_offshore: bool = Query(default=False)):
    active_projects, active_tasks = state.get_active_subset(include_what_if_offshore)
    what_if_candidates = [p.model_dump() for p in state.all_projects if p.is_what_if_candidate]
    before_load = compute_daily_resource_load(active_tasks, state.resources, horizon=30)
    return {
        "active_projects": [p.model_dump() for p in active_projects],
        "what_if_candidates": what_if_candidates,
        "resources": [r.model_dump() for r in state.resources],
        "tasks": [t.model_dump() for t in active_tasks],
        "before_load": before_load,
        "baseline_status": state.baseline_status,
        "baseline_record": state.baseline_record,
    }


@app.post("/api/dataset/reset")
def reset_dataset():
    state.reload()
    return {
        "status": "ok",
        "message": "演示数据集已重置，优化缓存与基线锁定状态已清空。",
        "baseline_status": state.baseline_status,
    }


@app.post("/api/analyze/deviations")
def analyze_deviations(include_what_if_offshore: bool = Query(default=False)):
    active_projects, active_tasks = state.get_active_subset(include_what_if_offshore)
    deviations = evaluate_deviations(active_projects, active_tasks, state.resources)
    deviations = trace_root_causes(deviations, active_tasks, state.resources, active_projects)
    expedite_list = generate_expedite_list(deviations, active_tasks)
    load = compute_daily_resource_load(active_tasks, state.resources, horizon=30)

    # Identify peak bottleneck department
    peak_dept = "风能"
    peak_val = 0.0
    for dept, series in load.items():
        if dept == "Bladed/Sesam算力":
            continue
        m = max(series) if series else 0.0
        if m > peak_val:
            peak_val = m
            peak_dept = dept

    red_cnt = sum(1 for d in deviations if d.alert_level == "红色")
    yellow_cnt = sum(1 for d in deviations if d.alert_level == "黄色")
    green_cnt = sum(1 for d in deviations if d.alert_level == "绿色")

    return {
        "deviations": [d.model_dump() for d in deviations],
        "summary": {
            "active_project_count": len(active_projects),
            "red_count": red_cnt,
            "yellow_count": yellow_cnt,
            "green_count": green_cnt,
            "bottleneck_department": peak_dept,
            "bottleneck_peak_load_pct": peak_val,
        },
        "expedite_list": expedite_list,
        "dependency_chains": _build_dependency_chains(active_tasks),
    }


@app.post("/api/optimize/run")
def optimize_run(req: OptimizeRequest):
    active_projects, active_tasks = state.get_active_subset(req.include_what_if_offshore)
    locked = _parse_locked_tasks(req.locked_tasks)
    before_load = compute_daily_resource_load(active_tasks, state.resources, horizon=30)

    res = run_nsga2_optimization(active_projects, active_tasks, state.resources, locked_tasks=locked)
    if not res["feasible"]:
        return {
            "feasible": False,
            "diagnosis": res["diagnosis"],
            "solutions": [],
            "before_load": before_load,
            "what_if_impact": None,
        }

    solutions: List[OptimizationSolution] = res["solutions"]
    state.solutions = {s.solution_id: s for s in solutions}
    state.last_include_what_if = req.include_what_if_offshore
    if not req.include_what_if_offshore:
        state.base_sol_c_cache = next((s for s in solutions if s.solution_id == "sol_C"), solutions[0])

    what_if_impact = None
    if req.include_what_if_offshore:
        base_sol_c = state.base_sol_c_cache
        if base_sol_c is None:
            base_projs, base_tasks = state.get_active_subset(False)
            base_res = run_nsga2_optimization(base_projs, base_tasks, state.resources, pop_size=18, generations=15)
            base_sol_c = (
                next((s for s in base_res["solutions"] if s.solution_id == "sol_C"), base_res["solutions"][0])
                if base_res["feasible"] and base_res["solutions"]
                else None
            )
            state.base_sol_c_cache = base_sol_c
        sol_c_new = next((s for s in solutions if s.solution_id == "sol_C"), solutions[0])
        added_cost = round(sol_c_new.f2_total_extra_cost_wan - (base_sol_c.f2_total_extra_cost_wan if base_sol_c else 0.0), 2)
        affected = []
        if base_sol_c:
            base_end_map = {st["task_id"]: st["end"] for st in base_sol_c.scheduled_tasks}
            proj_shift: Dict[str, int] = {}
            for st in sol_c_new.scheduled_tasks:
                tid = st["task_id"]
                if tid in base_end_map:
                    diff = st["end"] - base_end_map[tid]
                    if diff > 0:
                        proj_shift[st["project_id"]] = max(proj_shift.get(st["project_id"], 0), diff)
            p_name_map = {p.project_id: p.project_name for p in state.all_projects}
            affected = [
                {"project_id": pid, "project_name": p_name_map.get(pid, pid), "shifted_days": days}
                for pid, days in proj_shift.items()
            ]
        what_if_impact = {
            "inserted_project": "DF-2026-004 三峡福建近海200MW海上风电项目",
            "added_extra_cost_wan": max(0.0, added_cost),
            "new_total_extra_cost_wan": sol_c_new.f2_total_extra_cost_wan,
            "affected_projects": affected,
        }

    return {
        "feasible": True,
        "diagnosis": None,
        "solutions": [s.model_dump() for s in solutions],
        "before_load": before_load,
        "what_if_impact": what_if_impact,
        "solve_trace": res.get("solve_trace"),
    }


@app.get("/api/optimize/stream")
def optimize_stream(include_what_if_offshore: bool = Query(default=False)):
    """Real-time SSE stream emitting live TOC / NSGA-II generation / CP-SAT repair events."""
    active_projects, active_tasks = state.get_active_subset(include_what_if_offshore)
    before_load = compute_daily_resource_load(active_tasks, state.resources, horizon=30)
    ev_queue: "queue.Queue[Optional[str]]" = queue.Queue()

    def emit(event_name: str, payload: Dict[str, Any]) -> None:
        ev_queue.put(f"event: {event_name}\ndata: {json.dumps(payload, ensure_ascii=False)}\n\n")

    def worker() -> None:
        try:
            res = run_nsga2_optimization(
                active_projects,
                active_tasks,
                state.resources,
                on_progress=lambda ev, data: emit(ev, data),
            )
            if not res["feasible"]:
                emit("complete", {"feasible": False, "diagnosis": res["diagnosis"], "solutions": [], "before_load": before_load})
                return

            solutions: List[OptimizationSolution] = res["solutions"]
            state.solutions = {s.solution_id: s for s in solutions}
            state.last_include_what_if = include_what_if_offshore
            if not include_what_if_offshore:
                state.base_sol_c_cache = next((s for s in solutions if s.solution_id == "sol_C"), solutions[0])

            what_if_impact = None
            if include_what_if_offshore:
                base_sol_c = state.base_sol_c_cache
                if base_sol_c is None:
                    base_projs, base_tasks = state.get_active_subset(False)
                    base_res = run_nsga2_optimization(base_projs, base_tasks, state.resources, pop_size=18, generations=15)
                    base_sol_c = (
                        next((s for s in base_res["solutions"] if s.solution_id == "sol_C"), base_res["solutions"][0])
                        if base_res["feasible"] and base_res["solutions"]
                        else None
                    )
                    state.base_sol_c_cache = base_sol_c
                sol_c_new = next((s for s in solutions if s.solution_id == "sol_C"), solutions[0])
                added_cost = round(sol_c_new.f2_total_extra_cost_wan - (base_sol_c.f2_total_extra_cost_wan if base_sol_c else 0.0), 2)
                affected = []
                if base_sol_c:
                    base_end_map = {st["task_id"]: st["end"] for st in base_sol_c.scheduled_tasks}
                    proj_shift: Dict[str, int] = {}
                    for st in sol_c_new.scheduled_tasks:
                        tid = st["task_id"]
                        if tid in base_end_map:
                            diff = st["end"] - base_end_map[tid]
                            if diff > 0:
                                proj_shift[st["project_id"]] = max(proj_shift.get(st["project_id"], 0), diff)
                    p_name_map = {p.project_id: p.project_name for p in state.all_projects}
                    affected = [
                        {"project_id": pid, "project_name": p_name_map.get(pid, pid), "shifted_days": days}
                        for pid, days in proj_shift.items()
                    ]
                what_if_impact = {
                    "inserted_project": "DF-2026-004 三峡福建近海200MW海上风电项目",
                    "added_extra_cost_wan": max(0.0, added_cost),
                    "new_total_extra_cost_wan": sol_c_new.f2_total_extra_cost_wan,
                    "affected_projects": affected,
                }

            emit(
                "complete",
                {
                    "feasible": True,
                    "diagnosis": None,
                    "solutions": [s.model_dump() for s in solutions],
                    "before_load": before_load,
                    "what_if_impact": what_if_impact,
                    "solve_trace": res.get("solve_trace"),
                },
            )
        except Exception as exc:
            emit("error_msg", {"detail": str(exc)})
        finally:
            ev_queue.put(None)

    threading.Thread(target=worker, daemon=True).start()

    def event_gen():
        while True:
            item = ev_queue.get()
            if item is None:
                break
            yield item

    return StreamingResponse(
        event_gen(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


@app.post("/api/gantt/validate_drag")
def validate_drag(req: ValidateDragRequest):
    if req.solution_id not in state.solutions:
        raise HTTPException(status_code=404, detail=f"未找到方案 {req.solution_id}，请先运行多目标 APS 优化。")

    sol = state.solutions[req.solution_id]
    _, active_tasks = state.get_active_subset(state.last_include_what_if)
    task_map = {t.task_id: t for t in active_tasks}
    res_map = {r.department: r for r in state.resources}

    if req.task_id not in task_map:
        raise HTTPException(status_code=404, detail=f"未找到任务 {req.task_id}")

    t = task_map[req.task_id]
    st_map = {st["task_id"]: st for st in sol.scheduled_tasks}
    target_st = st_map[req.task_id]
    dur = target_st["end"] - target_st["start"]
    new_start = int(req.new_start)
    new_end = new_start + dur

    warnings: List[str] = []

    # Rule 1: Frozen zone
    if t.is_frozen or new_start <= 3:
        warnings.append(
            f"违反时间栅栏冻结区规则：任务[{t.wbs_code}]落入未来1-3天冻结区（目标开始日 D{new_start} <= D3），禁止自动或随意挪动。"
        )

    # Rule 2: Predecessor dependency inversion
    for pred_id in t.predecessors:
        if pred_id in st_map and new_start < st_map[pred_id]["end"]:
            warnings.append(
                f"违反顺序依赖硬约束：前置任务[{pred_id}]完工日为 D{st_map[pred_id]['end']}，目标开工日 D{new_start} 导致依赖倒挂。"
            )

    # Rule 3: External input readiness
    if t.external_input_day is not None and new_start < t.external_input_day:
        warnings.append(
            f"违反外部提资齐套约束：「{t.external_input_name or '外部输入'}」预计 D{t.external_input_day} 到位，不可提前至 D{new_start} 开工。"
        )

    # Rule 4: Department manpower & compute overload check
    cap = res_map[t.department]
    max_h = cap.regular_hours_per_day + cap.max_overtime_hours_per_day
    max_c = cap.max_compute_cores

    for day in range(max(1, new_start), new_end):
        total_h = 0.0
        total_c = 0
        for st in sol.scheduled_tasks:
            st_obj = task_map[st["task_id"]]
            if st_obj.department != t.department:
                continue
            s_d = new_start if st["task_id"] == req.task_id else st["start"]
            e_d = new_end if st["task_id"] == req.task_id else st["end"]
            if s_d <= day < e_d:
                m = next((x for x in st_obj.modes if x.mode_id == st["selected_mode"]), st_obj.modes[0])
                total_h += m.man_hours_per_day
                total_c += m.compute_cores_needed
        if total_h > max_h + 1e-6:
            warnings.append(
                f"违反有限能力约束：移至 D{day} 后，{t.department}专业日总工时达 {total_h:.1f}h，超出 H常+H扩 上限（{max_h:.0f}h）。"
            )
            break
        if max_c > 0 and total_c > max_c:
            warnings.append(
                f"违反算力齿轮组约束：移至 D{day} 后，{t.department}专业算力占用达 {total_c}核，超出上限（{max_c}核）。"
            )
            break

    valid = len(warnings) == 0
    updated_load = None
    if valid:
        target_st["start"] = new_start
        target_st["end"] = new_end
        target_st["residual_delay"] = max(0, new_end - t.baseline_due_day)
        sched_override = {st["task_id"]: (st["start"], st["end"]) for st in sol.scheduled_tasks}
        modes_override = {st["task_id"]: st["selected_mode"] for st in sol.scheduled_tasks}
        updated_load = compute_daily_resource_load(
            active_tasks, state.resources, horizon=30, selected_modes=modes_override, schedule_override=sched_override
        )
        sol.daily_resource_load = updated_load

    return {
        "valid": valid,
        "warnings": warnings,
        "new_start": new_start,
        "new_end": new_end,
        "daily_resource_load": updated_load,
    }


@app.post("/api/baseline/approve")
def approve_baseline(req: BaselineApproveRequest):
    if req.solution_id not in state.solutions:
        raise HTTPException(status_code=404, detail=f"未找到方案 {req.solution_id}，请先运行多目标 APS 优化。")

    sol = state.solutions[req.solution_id]
    record = {
        "version": "V1.0",
        "solution_id": sol.solution_id,
        "solution_tag": sol.tag,
        "approver": req.approver,
        "comment": req.comment,
        "approved_at": datetime.now(timezone.utc).isoformat(),
    }
    state.baseline_status = "V1.0 基线已冻结"
    state.baseline_record = record
    state.audit_log.append(record)
    return {
        "status": "approved",
        "baseline_status": state.baseline_status,
        "record": record,
        "audit_log_count": len(state.audit_log),
    }


@app.get("/api/export/decision_table")
def export_decision_table(solution_id: str = Query(default="sol_C")):
    if solution_id not in state.solutions:
        raise HTTPException(status_code=404, detail=f"未找到方案 {solution_id}，请先运行多目标 APS 优化。")

    sol = state.solutions[solution_id]
    active_projects, active_tasks = state.get_active_subset(state.last_include_what_if)
    proj_map = {p.project_id: p for p in active_projects}
    devs = trace_root_causes(
        evaluate_deviations(active_projects, active_tasks, state.resources),
        active_tasks,
        state.resources,
        active_projects,
    )
    dev_map = {d.task_id: d for d in devs}

    buf = io.StringIO()
    # UTF-8 BOM for Excel Chinese compatibility
    buf.write("\ufeff")
    writer = csv.writer(buf)
    writer.writerow(
        [
            "工程号",
            "项目名称",
            "交付物名称",
            "责任专业",
            "原计划日期",
            "平衡基准日期",
            "初始偏差天数",
            "优化后日期",
            "残余延误天数",
            "执行模式",
            "预警等级",
            "根因分类",
            "赶工成本(万元)",
            "变更溢价(万元)",
            "违约风险(万元)",
        ]
    )

    for st in sol.scheduled_tasks:
        pid = st["project_id"]
        proj = proj_map[pid]
        dev = dev_map.get(st["task_id"])
        mode = st["selected_mode"]
        c_exp = st["extra_cost_wan"] if mode == "expedite" else 0.0
        c_chg = st["extra_cost_wan"] if mode == "parallel" else 0.0
        res_delay = int(st["residual_delay"])
        c_pen = round(proj.contract_value_wan * proj.daily_penalty_rate * res_delay, 2) if (st["is_critical"] and res_delay > 0) else 0.0

        writer.writerow(
            [
                pid,
                proj.project_name,
                st["task_name"],
                st["department"],
                f"D{st['planned_end']}",
                f"D{st['baseline_due_day']}",
                dev.delta_t if dev else (st["planned_end"] - st["baseline_due_day"]),
                f"D{st['end']}",
                res_delay,
                mode,
                dev.alert_level if dev else "绿色",
                (dev.root_cause_type or "无") if dev else "无",
                f"{c_exp:.2f}",
                f"{c_chg:.2f}",
                f"{c_pen:.2f}",
            ]
        )

    csv_bytes = buf.getvalue().encode("utf-8")
    filename = quote(f"技术准备计划偏差与成本决策表_{solution_id}.csv")
    return StreamingResponse(
        io.BytesIO(csv_bytes),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f"attachment; filename*=UTF-8''{filename}"},
    )


# ── V3.0 R&D Business Unit (BU-1 ~ BU-7) Endpoints ──────────────────────────

@app.post("/api/rd/load_assess")
def rd_load_assess(req: WindParamInput):
    return assess_wind_load_plan(req).model_dump()


@app.post("/api/rd/bom_plans")
def rd_bom_plans(req: BomPlanInput):
    long_lead, blade_bom, tower_bom, milestone_a, drawing_chain = calculate_core_bom_plans(req)
    scenario, batches, parallel_branches = schedule_other_major_boms(req)
    resp = FullBomPlanResponse(
        project_id=req.project_id,
        match_level=req.match_level,
        blocked_for_redesign=(req.match_level == "不匹配"),
        long_lead_bom=long_lead,
        blade_bom=blade_bom,
        tower_bom=tower_bom,
        milestone_a_day=milestone_a,
        tower_drawing_chain=drawing_chain,
        other_bom_scenario=scenario,
        other_bom_batches=batches,
        parallel_branches=parallel_branches,
    )
    return resp.model_dump()


@app.post("/api/rd/final_compliance_check")
def rd_final_compliance_check(solution_id: str = Query(default="sol_C")):
    active_projects, active_tasks = state.get_active_subset(state.last_include_what_if)
    sol = state.solutions.get(solution_id) or (next(iter(state.solutions.values()), None))
    return run_final_compliance_check(active_projects, active_tasks, sol, state.signoffs)


@app.post("/api/rd/signoff")
def rd_signoff(req: SignoffRequest):
    if req.sign_all:
        for s in state.signoffs:
            if not s.signed:
                record_signoff(state.signoffs, s.department, req.signer or f"{s.department}室负责人", req.comment)
    else:
        record_signoff(state.signoffs, req.department, req.signer, req.comment)
    return {"signoffs": [s.model_dump() for s in state.signoffs]}


if FRONTEND_DIR.exists():
    app.mount("/", StaticFiles(directory=str(FRONTEND_DIR), html=True), name="frontend")
