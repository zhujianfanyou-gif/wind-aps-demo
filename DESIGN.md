---
name: 东方风电技术准备 APS 调度工作台
description: 面向东方电气风电工程技术准备的精密工业调度与多目标排期决策系统
colors:
  dongfang-blue: "#003990"
  dongfang-blue-hover: "#0a4db8"
  steel-cyan: "#3898ec"
  obsidian-canvas: "#0b111d"
  slate-surface: "#121a29"
  slate-elevated: "#182235"
  slate-subtle: "#0e1624"
  slate-border: "#223047"
  slate-border-strong: "#324666"
  ink-primary: "#e8eef7"
  ink-secondary: "#a4b8d4"
  ink-muted: "#8397b5"
  status-ok: "#22c55e"
  status-warn: "#f59e0b"
  status-risk: "#ef4444"
  plan-a: "#3b82f6"
  plan-b: "#10b981"
  plan-c: "#f59e0b"
typography:
  display:
    fontFamily: "PingFang SC, Microsoft YaHei, Noto Sans SC, system-ui, sans-serif"
    fontSize: "1.125rem"
    fontWeight: 600
    lineHeight: 1.3
    letterSpacing: "-0.01em"
  kpi:
    fontFamily: "JetBrains Mono, IBM Plex Mono, ui-monospace, monospace"
    fontSize: "1.75rem"
    fontWeight: 700
    lineHeight: 1
    fontFeature: "tnum"
  title:
    fontFamily: "PingFang SC, Microsoft YaHei, Noto Sans SC, system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 600
    lineHeight: 1.4
  body:
    fontFamily: "PingFang SC, Microsoft YaHei, Noto Sans SC, system-ui, sans-serif"
    fontSize: "0.8125rem"
    fontWeight: 400
    lineHeight: 1.5
  label-mono:
    fontFamily: "JetBrains Mono, IBM Plex Mono, ui-monospace, monospace"
    fontSize: "0.75rem"
    fontWeight: 500
    lineHeight: 1.4
    fontFeature: "tnum"
rounded:
  base: "4px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "12px"
  lg: "16px"
  xl: "24px"
components:
  button-primary:
    backgroundColor: "{colors.dongfang-blue}"
    textColor: "#ffffff"
    rounded: "{rounded.base}"
    padding: "0 12px"
    height: "32px"
  button-primary-hover:
    backgroundColor: "{colors.dongfang-blue-hover}"
  button-secondary:
    backgroundColor: "{colors.slate-elevated}"
    textColor: "{colors.ink-primary}"
    rounded: "{rounded.base}"
    padding: "0 12px"
    height: "32px"
  panel:
    backgroundColor: "{colors.slate-surface}"
    textColor: "{colors.ink-primary}"
    rounded: "{rounded.base}"
    padding: "{spacing.lg}"
---

# Design System: 东方风电技术准备 APS 调度工作台

## Overview

**Creative North Star: "精密工程调度台（Precision Engineering Dispatch Console）"**

本设计系统服务于东方风电（DEC）内部真实技术准备排程作业与跨专业协同会签。整体语言追求工业仪表的克制、精确与秩序感：以 1px 结构线、等宽对齐的工程数据、语义明确的红/黄/绿三档状态色为核心，拒绝互联网营销风的渐变大色块、玻璃拟态、系统 Emoji 与无意义的装饰动画。

界面默认采用深蓝黑「调度模式（Dark）」适配高密度长时间读表与会议室投屏，同时提供冷灰白「作业模式（Light）」适配日常办公表单填报，两套主题通过 CSS 语义变量无缝切换。

**Key Characteristics:**
- 东方蓝 `#003990` 贯穿品牌标识、主操作按钮、活动导航与优化后实条
- 4px 统一微圆角与 1px 细线分隔，杜绝卡片嵌套与重阴影堆叠
- 所有天数（`D19`）、偏差（`+7天`）、金额（`万元`）与百分比强制启用 `tabular-nums` 等宽对齐
- 1.5px 统一线宽的线性 SVG 图标，零 Emoji

## Colors

以深沉工业蓝为品牌锚点，中性灰阶承载信息密度，三档状态色严格专色专用。

### Primary
- **Dongfang Blue (`#003990`)**: 东方蓝主色，用于顶栏 3px 品牌标识线、主按钮、SVG 图标底色与优化后甘特图实条。
- **Dongfang Blue Hover (`#0a4db8`)**: 主按钮悬停态。
- **Steel Cyan (`#3898ec`)**: 钢青高亮色，用于面板标题竖条、焦点环（`:focus-visible`）、关键路径依赖连线与 3D 演化前沿高亮。

### Secondary（帕累托三方案固定色）
- **Plan A Blue (`#3b82f6` / 浅色 `#003990`)**: 方案 A · 保交期专属指代色。
- **Plan B Emerald (`#10b981` / 浅色 `#0f766e`)**: 方案 B · 保成本专属指代色。
- **Plan C Amber (`#f59e0b` / 浅色 `#d97706`)**: 方案 C · 折中平衡专属指代色。

### Neutral（调度暗色 / 作业浅色）
- **Obsidian Canvas (`#0b111d` / 浅色 `#f2f5f9`)**: 全局画布底色。
- **Slate Surface (`#121a29` / 浅色 `#ffffff`)**: 面板与导航底色。
- **Slate Elevated (`#182235` / 浅色 `#f8fafc`)**: 悬停行、次级按钮与表格高亮行。
- **Slate Border (`#223047` / 浅色 `#d6dfe9`)**: 1px 结构边框与分割线。
- **Ink Primary / Secondary / Muted**: 主文字 `#e8eef7`（浅 `#0f1c30`）、次级 `#a4b8d4`（浅 `#43556e`）、辅助 `#8397b5`（浅 `#556780`），均满足 WCAG AA 对比度。

### Semantic（仅用于状态表达）
- **Status OK (`#22c55e` / 浅色 `#15803d`)**: 绿灯正常、合规通过、负荷 `< 85%`。
- **Status Warn (`#f59e0b` / 浅色 `#b45309`)**: 黄灯一般偏差、满载 `85%–100%`、D1–D3 冻结区提示。
- **Status Risk (`#ef4444` / 浅色 `#b91c1c`)**: 红灯重大偏差、过载 `> 100%`、防呆拦截与阻断态。

### Named Rules
**The Status-Only Color Rule.** 红、黄、绿三色只能用于偏差等级、资源负荷阈值、防呆校验与合规通过态，禁止作为普通装饰或按钮背景。

## Typography

**Body / Display Fonts:** `"PingFang SC", "Microsoft YaHei", "Noto Sans SC", system-ui, -apple-system, sans-serif`；**Mono / Numeric Font:** `"JetBrains Mono", "IBM Plex Mono", ui-monospace, monospace`（全局 `.num` 强制 `font-variant-numeric: tabular-nums`）。

### Hierarchy
- **Display（系统标题）**: `600`, `16px–18px`, `line-height: 1.3`, `tracking: -0.01em` — 顶栏系统名称，与正文形成清晰层级落差。
- **KPI（关键指标大数字）**: `700`, `28px`, `line-height: 1`, `tabular-nums` — 仅用于全局态势 4 张核心 KPI 数值。
- **Title（面板标题）**: `600`, `14px`, `line-height: 1.4` — 左侧固定 2px 钢青竖条标识。
- **Body（正文与表格）**: `400`, `13px`, `line-height: 1.5` — 表格行、表单标签与流程说明。
- **Label-Mono（标签与编码）**: `500`, `12px`, `tabular-nums` — 工程号（`DF-2026-003`）、`D19`、`ΔT`、`万元`。

## Layout

- **桌面端主框架**：顶栏（`56px` 固定高度）+ 左侧业务主线导航（`240px` / `w-60`，`1024px` 以下折叠为抽屉）+ 右侧自适应 12 列主工作区（`16px` 内边距与模块间距）。
- **视口适配**：以 `1280px–1440px` 企业桌面端为基准，同时保障 `390px` 移动端 KPI 2×2 网格与表格横向滚动不溢出。
- **基准间距**：`4 / 8 / 12 / 16 / 24px`。

## Elevation & Depth

采用 **扁平结构分层（Flat Tonal Layering）**：通过 `Canvas → Surface → Elevated` 三阶底色明暗差与 `1px solid var(--border-default)` 区分层级。

- **Panel Shadow**: `0 1px 2px rgba(0, 0, 0, 0.35)`（浅色 `rgba(15, 28, 48, 0.06)`），仅作微弱边缘定界，不使用重投影或发光外轮廓。
- **Overlays**: 抽屉、下拉菜单与审批弹窗位于 `z-40 / z-50`，依赖 `1px` 强边框与半透明遮罩 `rgba(0,0,0,0.6)` 隔离焦点。

## Shapes

- **统一微圆角**：全局 `--radius: 4px`，用于面板、按钮、输入框、状态徽章与甘特图任务条。
- **工程底纹**：D1–D3 冻结区采用 `-45deg` 半透明斜线底纹（`.frozen-zone`），配合虚线边界清晰标示不可挪动区域。
- **节点语义形状**：SVG 流程图谱中普通业务单元用 4px 圆角矩形，**里程碑 A（叶片/塔筒耦合收敛）**专用菱形节点。

## Components

- **Buttons（`.btn-primary` / `.btn-secondary`）**：高 `32px`，水平内边距 `12px`，`4px` 圆角；主按钮使用东方蓝 `#003990`，禁用态降不透明度至 `0.45` 并显示 `not-allowed` 光标及 `title` 不可用原因。
- **Panels（`.panel`）**：`1px` 边框、`4px` 圆角、内边距 `16px`，内部通过分割线（`border-b`）或间距组织列表，禁止在 `.panel` 内再套带边框圆角卡片。
- **Badges（`.badge-*`）**：`white-space: nowrap` 单行不折行，`2px 8px` 内边距，带同色系浅底与 `1px` 边框。
- **Data Tables（`.data-table`）**：粘性表头（`--bg-subtle`），行高紧凑，工程号/专业/ΔT 强制不折行。
- **SVG Gantt & ECharts**：甘特图支持基线影条、关键路径连线、真拖拽与 200ms 防呆弹回；ECharts（2D 热力图、帕累托、雷达、堆叠柱状与 WebGL 3D）全部通过 `getComputedStyle` 实时读取 CSS Token 适配双主题。

## Do's and Don'ts

- **Do**：始终使用 `tokens.css` 的语义变量和 `tabular-nums` 对齐所有数字；用按钮禁用态 + 一句话 `title` 提示引导用户下一步。
- **Do**：保持桌面端表单与表格的紧凑高信息密度，确保关键操作（运行优化、切换方案、防呆微调、导出 CSV）在 2 次点击内可达。
- **Don't**：严禁使用系统 Emoji、单边粗色条、重阴影、霓虹发光、玻璃拟态或卡片套卡片。
- **Don't**：严禁在前端编造虚假算法进度百分比或虚拟收敛曲线。
