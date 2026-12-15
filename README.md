# 风电工程技术准备多项目并行多目标排期优化系统（APS 增强版）

基于 **确定性规则引擎 + TOC 瓶颈启发式 + NSGA-II 多目标寻优 + OR-Tools CP-SAT 齿轮组约束修复** 的轻量化可演示风电 APS 决策舱原型。

## 技术栈
- 后端与算法：Python 3.10+ / FastAPI / Uvicorn / Pydantic v2 / OR-Tools / NumPy
- 前端决策舱：原生 HTML5 + TailwindCSS (CDN) + ECharts 5 (CDN) + 模块化 ES6 JS（零构建）

## 快速启动
```bash
pip install -r requirements.txt
python data/mock_generator.py
uvicorn backend.app:app --reload --port 8000
```
启动后访问 `http://localhost:8000`（API 文档见 `http://localhost:8000/docs`）。
