---
name: "TunnelCrew 盾构隧道多智能体健康诊断工作台"
version: "4.0"
register: product
dials:
  soul: 6
  spectacle: 3
  density: 4
palette:
  canvas: "#F5F7FA"
  surface: "#FFFFFF"
  surface_subtle: "#F8FAFC"
  optical_stage: "#131B29"
  border: "#E2E8F0"
  ink_primary: "#0F172A"
  ink_secondary: "#475569"
  ink_muted: "#526075"
  accent: "#2563EB"
  accent_hover: "#1D4ED8"
  accent_soft: "#EFF6FF"
  grade_1: "#047857"
  grade_2: "#0369A1"
  grade_3: "#92400E"
  grade_4: "#C2410C"
  grade_5: "#DC2626"
typography:
  sans: "system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', 'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', 'Noto Sans CJK SC', sans-serif"
  mono: "ui-monospace, 'SFMono-Regular', Menlo, Monaco, Consolas, monospace"
radii:
  panel: "14px"
  card: "12px"
  control: "8px"
  badge: "9999px"
---

# TunnelCrew 视觉与交互设计宪法（DESIGN.md · v4.0）

> 本文档依据 `design-pipeline` 经项目负责人确认的混搭选型（`layout=dir-3` 居中单主轴舒展结构 × `color=dir-1` 现代冷白精密工程配色 × 保留原版 Three.js 三维激光点云引擎并适配深石板光学视口）与 `design-forge` 产品工艺标准制定，是 `tunnelcrew/web/` 的唯一视觉与交互事实源。

## Product Context

- **Real brands**: none
- **产品定位**：TunnelCrew 是面向城市轨道交通盾构隧道结构运维与科研核查的**全中文、极简清晰、多智能体协作健康诊断桌面工作台**。
- **核心受众**：城市轨道交通隧道结构运维工程师与科研/工程评审人员（桌面端主力视口 `1440×900` 与 `1280×800`）。
- **核心作业（First-Principles Core Action）**：在清晰不头晕的 3 页结构（`工作台` / `评估报告` / `归档与工具`）中，完成选算例与现场照片 → 实时观看大白话 4 步多智能体协作与自动查错打回重写 → 对低把握照片做大图人工确认 → 在全景 Three.js 激光点云与宽幅 9 段国标报告之间双向联动溯源，并下载脱机复算验证包。
- **明确边界**：
  - 彻底移除「答辩引导模式 / 3 分钟答辩剧本」浮窗与入口；
  - 前端可见文案全部使用通俗中文，禁止“自愈 / E-401 / 归因路由 / 门禁沙箱 / 对拍锁数”等技术黑话，严禁 `Mock`、`原型`、`占位`、`API`、`接口`、`字段`、`待核验`、`开发中`、`—` 与 emoji；
  - 图标唯一来源为 **Lucide React**，零外部字体依赖。

## Overview

### Design Read
`Reading this as: 居中单主轴现代冷白精密工程工作台（3 主页分工 + 全景 Three.js 光学暗箱 3D 视口 + 大白话多智能体协作卡） for 地铁结构运维工程师与科研核查人员, with a Braun / Leica 现代冷白工程制图台（#F5F7FA 冷白基底、#FFFFFF 实色卡片、1px 清晰细线、#2563EB 精密工程蓝单主色、#131B29 深石板三维激光视口） language, leaning toward 高可读、低按钮、零噪音的现代精密工程工作台.`
`Design Read: register=product · SOUL=6 · SPECTACLE=3 · DENSITY=4`

### 反默认与反过载原则
- **彻底告别暗黑大屏堆砌与小字墙**：全站不再把 15 个功能硬塞进单屏，主界面每屏仅保留核心主任务与极少明确按钮，正文字号统一 `14px~15px`，核心结论 `30px~34px`，辅助说明不低于 `13px`，零 `<12px` 字号。
- **外围界面克制清晰 + 3D 引擎原汁原味**：外围业务界面严格遵守 `register=product` 高可读冷白实色标准；原版 Three.js 激光点云、双钢轨、错缝剖切管片与 OpenCV 标框引擎完整保留在居中全景深石板光学视口（`#131B29`）内，并支持一键放大全屏与切换二维展布。

## Colors

| 令牌名 | 色值 | 角色 | 对比度与约束 |
| :--- | :--- | :--- | :--- |
| `--bg-canvas` | `#F5F7FA` | 页面冷白基底 | 声明 `<meta name="color-scheme" content="light">` |
| `--surface` | `#FFFFFF` | 主卡片与顶栏实色承载面 | 搭配 `1px solid #E2E8F0` 细边，零玻璃叠层 |
| `--surface-subtle` | `#F8FAFC` | 表格头、次级说明槽位 | 柔和分层，无卡片套卡片 |
| `--optical-stage` | `#131B29` | Three.js 3D 激光点云与 2D 光学视口底色 | 与冷白工程蓝自然衔接，衬托红/蓝激光点云 |
| `--ink-primary` | `#0F172A` | 主标题、核心读数、正文 | 相对 `#FFFFFF` 对比度 `17.9:1`（AAA） |
| `--ink-secondary` | `#475569` | 次级说明、副标题 | 相对 `#FFFFFF` 对比度 `7.5:1`（AAA） |
| `--ink-muted` | `#526075` | 辅助标注、时间戳 | 相对 `#F5F7FA` 对比度 `5.9:1`（AA+） |
| `--accent` | `#2563EB` | 全站唯一主按钮与激活导航态 | 悬停 `#1D4ED8`（仅精确指针设备生效） |
| `--grade-1` ~ `--grade-5` | `#047857 / #0369A1 / #92400E / #C2410C / #DC2626` | 国标五级语义状态色 | 白底及对应柔色胶囊底上均满足 `≥4.5:1` |

## Typography

- **字体栈**：系统 CJK 无衬线栈为主，等宽字体栈专用于数值、环号、公式与代码，所有数据列强制 `font-variant-numeric: tabular-nums` 且右对齐。
- **字阶规范（零 `<12px`）**：
  - 页面核心结论（唯一 `<h1>`）：`30px~34px`，字重 `700~800`，行高 `1.2`；
  - 卡片标题（`<h2>`）：`17px~18px`，字重 `700`；
  - 正文、按钮、协作步骤：`14px~15px`，行高 `1.55~1.65`；
  - 辅助说明、角标、刻度：`13px`（全站下限，严禁低于 `12px`）。

## Layout & Spacing

1. **极简顶栏（固定 `62px`，居中 `max-w-[1180px]`，仅 4 组元素）**：品牌与算例选择下拉 + 3 个主页面导航（`工作台` ｜ `评估报告` ｜ `归档与工具`）+ 唯一随状态切换的主动作按钮（`开始诊断` / `终止运行` / `去确认照片`）。
2. **页面 1 · `工作台`（居中 `max-w-[1180px]` 单主轴舒展流）**：
   - 顶部大结论区（结论标题 + 状态/归档区分徽标 + 快捷入口按钮）；
   - 中央全景视口卡片（默认高度 `360px` 嵌装原版 Three.js 3D 隧道，顶栏 4 个简洁切换按钮：`点云混合 / 剖切模型 / 二维展开 / 放大全屏`；582 环提供 `28px` 高热力定位滑窗）；
   - 当触发照片人工确认门禁时，可平滑切换至宽画幅照片与 OpenCV 测宽框核对视图（支持多图连续「下一张」）；
   - 下方左右双卡（`1.35fr : 1fr`）：左卡展示 **大白话 4 步多智能体协作与自动查错打回重算过程**（点「查看修改对比」弹出源码红绿差异）；右卡随状态展示 **待确认照片 / 数据与影像准备（含增删清空）/ 当前选中环详情与报告交付**。
3. **页面 2 · `评估报告`（居中 `max-w-[1240px]` 宽屏阅读架构）**：左侧 `240px` 9 章目录与导出交付区 + 右侧宽幅主阅读区（三体系对比表、云-Copula 五维图、TSI 582 环量纲纠偏与第 41 组重拟合、9 段完整报告正文与可点击锚点）+ 点击锚点按需展开的四级溯源侧抽屉（算式 / 国标原条文 / 代码行高亮 / 模型调用记录）。
4. **页面 3 · `归档与工具`（居中 `max-w-[1180px]` 三分区卡片）**：`历史归档与双运行对比` ｜ `稳定性压测与查错演练` ｜ `国标条款库与模型设置`。

## Components

- 统一使用 `web/src/components/ui/Primitives.tsx` 基础原语（`Button`、`Badge`、`NativeDialog`、`EmptyState`）与 `web/src/components/v4/` 页面组件（`TopNavBar`、`MultiAgentCard`、`VisionReviewBox`、`CodeDiffDialog`、`WorkbenchPage`、`ReportPage`、`ToolsPage`）。
- 图形与可视化引擎复用 `TunnelCanvas3D.tsx`（原版 Three.js 激光点云/剖切管片/双轨/OpenCV 标框，背景适配 `#131B29`）与 `UnfoldCanvas2D.tsx`（冷白国标管片展开图）。
- 图标全站锁定唯一来源 **Lucide**（`24×24` 网格、`stroke-width: 2`）。
- 全局 `:focus-visible` `2px solid #2563EB` 外环；所有可点击控件高度 `≥32px`（热力滑窗 `≥28px`）；所有原生 `<dialog>` 标题使用 `<h2>` 保证全站仅 1 个 `<h1>`；所有表单输入均具显式可见 `<label>` 关联；`hover:` 统一通过 Tailwind `future.hoverOnlyWhenSupported` 门控。

## Do's and Don'ts

- **Do**：用 100% 大白话呈现 4 个智能体的分工协作与「查出误差→打回重写→全部核对一致」闭环；保持正文 `14px–15px`、辅助说明 `13px`，表格数值右对齐 `tabular-nums`，按钮数量与层级克制清晰。
- **Do**：在非 3D 区域坚持冷白实色画板（`#F5F7FA` / `#FFFFFF` + `1px solid #E2E8F0`），仅在 3D 光学视口与代码区块使用深石板蓝 `#131B29` 形成高反差工程焦段。
- **Don't**：严禁在可见界面出现 `<12px` 小字、超过 1 个主 CTA、「3 分钟答辩引导」浮窗、「自愈 / E-401 / 归因路由 / 门禁沙箱 / Mock / 原型 / 占位 / API / 接口 / 字段 / 待核验 / 开发中」等黑名单词汇或 emoji。
- **Don't**：严禁在「二维展开」模式下让 Three.js 画布遮挡 SVG，也严禁在无证据数据时伪造病害或定级结论。

## Source Decisions

- **Adopted（采用来源特征）**：
  - 采用 `dir-3`（单轴居中三页式骨架、`max-w-[1180px]`、上方全景 3D 视口 + 下方左右双卡结构）与 `dir-1`（现代冷白画板 `#F5F7FA` / `#FFFFFF`、细实线边框 `#E2E8F0`、单精度钴蓝强调色 `#2563EB`）。
  - 采用实采参考站点（Foxglove / Speckle）的冷静工程信息层级与右侧按需展开抽屉逻辑，并完整保留原版 TunnelCrew Three.js 激光点云、错缝管片剖切与双轨（底色适配深石板蓝 `#131B29`）。
- **Rejected（明确剔除特征）**：
  - 剔除 `app/02` 风格中的大面积毛玻璃叠层（`backdrop-filter`）与高噪点暗色全屏监控大屏压迫感；
  - 剔除 `dir-3` 原先的深黑底/暖纸底配色方案，以及旧版 v3.1 的密集 `<12px` 小字、高密度顶部/底部按钮堆积、「3 分钟答辩引导」浮窗和工程黑话文案（「自愈」「E-401」「归因路由」「门禁沙箱」）。
- **关键工程裁决**：前端代码与状态从单一巨型 `App.tsx` 解耦为 `hooks/useTunnelCrew.ts` + `components/v4/*`；25 个后端 `/api/*` 契约与 16 项 pytest 回归保持零破坏，仅修复 `backend/agents.py` 2 处报告 Markdown 缩进与历史报告术语残留。
