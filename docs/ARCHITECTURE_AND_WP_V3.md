# V3.0 详细架构设计与开发任务包（WP-6 ～ WP-10）

## 一、 V3.0 增量架构分层

```text
frontend/
  index.html                     # 新增 Tab 5：研发全流程计算引擎（BU-1～BU-7）
  js/rd_workflow.js              # 【WP-10】风参评估、16档BOM矩阵、里程碑A、四批次与终版会签交互

backend/
  app.py                         # 【WP-9】新增 4 个 /api/rd/* 路由
  rd_flow/
    __init__.py
    load_assessment.py           # 【WP-6】BU-1 风参5场景、4系数、5档匹配度与载荷期量公式引擎
    bom_calculators.py           # 【WP-7】BU-2/3/4 16档BOM期量矩阵、里程碑A收敛与塔筒图纸链路
    other_bom_scheduler.py       # 【WP-8】BU-5 4场景判定、4批次正排与4条独立并行支线
    final_governance.py          # 【WP-9】BU-7 压缩>20%紧迫节点检测、9方限时会签与四项合规自检

shared/
  schemas.py                     # 【WP-6】扩展 V3.0 Pydantic 契约模型
```

## 二、 开发任务包清单（下发执行）

| 任务包 | 交付文件 | 核心验收标准 |
| :--- | :--- | :--- |
| **WP-6** | `shared/schemas.py`, `backend/rd_flow/load_assessment.py` | 精确覆盖 BU-1 5 类风参场景、4 系数、5 档匹配度、`T周期` 公式及 7天/2天红线告警 |
| **WP-7** | `backend/rd_flow/bom_calculators.py` | 16 档 BOM 期量（3～81 天）100% 精准匹配；验证里程碑 A 收敛与塔筒图纸/电梯附件链路 |
| **WP-8** | `backend/rd_flow/other_bom_scheduler.py` | 4 类项目场景自动判定、4 批次主线正排、`N>30` 通讯图 14 天及吊装前 -15 天倒排 |
| **WP-9** | `backend/rd_flow/final_governance.py`, `backend/app.py` | 压缩 >20% 紧迫节点识别、9 方会签状态机、4 项合规自检、4 个 `/api/rd/*` REST 接口通过 TestClient |
| **WP-10** | `frontend/js/rd_workflow.js`, `frontend/index.html`, `tests/test_v3_rd_flow.py` | Tab 5 交互完整、零 JS 报错、V2.0 + V3.0 全量 E2E 验收通过并推送 GitHub |
