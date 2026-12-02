---
name: "TunnelCrew 盾构隧道多智能体健康诊断系统落地页"
version: "1.0"
register: brand
project_id: "projects/2427967992042053397"
dials:
  soul: 7
  spectacle: 7
  density: 5
palette:
  canvas: "#F4F7FB"
  surface: "#FFFFFF"
  surface_subtle: "#EEF3F9"
  optical_stage: "#131B29"
  border: "#DCE3EE"
  ink_primary: "#0E1726"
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

# Design System: TunnelCrew Landing Page
**Project ID:** projects/2427967992042053397

> 本文档同时遵循 `/design-md` 语义化视觉设计说明书规范、`/design-forge`（`register=brand · SOUL=7 · SPECTACLE=7 · DENSITY=5`）品味标准与 `/design-pipeline` 基础宪法结构，作为 `tunnelcrew/landing/` 的唯一设计事实源；不改动工作台原有 `tunnelcrew/DESIGN.md`。

## Product Context

- **Real brands**: none
- **产品定位**：TunnelCrew 是面向城市轨道交通盾构隧道结构运维与科研核查的确定性多智能体健康诊断与三维数字孪生平台。本落地页用于向地铁运维工程方与竞赛/科研评审专家在 60 秒内证明“为什么传统自由协作多智能体不敢签发工程报告，以及 TunnelCrew 如何用确定性底座把每一环算到可复算、可追责”。
- **目标视口**：桌面端主力 `1440×900` 与 `1280×800`，平板 `768×1024`，完整适配移动端 `375×812`（零横向溢出、触摸目标 `≥44px`）。
- **核心物证资产**：真实 Three.js 盾构隧道 6 块错缝管片激光点云引擎、TACK Tunnel Data 与同济大学真实隧道病害实拍图及 OpenCV 标注图、国标 `T/CECS 788-2020` 官方 81 环黄金算例、上海地铁 582 环三体系实测数据与 3 轮多智能体真实改码 Diff。

## Overview

### Design Read
`Reading this as: 工程级产品落地页 (Landing Page) for 地铁盾构运维工程方与竞赛/科研评审专家, with a 精密测绘仪器级克制工程叙事（避开 AI 紫光大屏与暖纸文艺腔双层俗套） language, leaning toward 与 v4.0 工作台一脉相承的冷白工程画板 + 首屏真实 Three.js 盾构激光点云视口 + 真实数据与实拍物证叙事.`
`Design Read: register=brand · SOUL=7 · SPECTACLE=7 · DENSITY=5`

### 1. Visual Theme & Atmosphere
整体氛围为**“冷静、克制、以物证说话的精密测绘仪器画板”**。页面采用向钴蓝微偏的冷白工程纸基底，配合清晰锐利的 1px 细线分隔与极轻度的微粒纸感，消除“暗黑紫光 AI 营销大屏”和“暖米衬线文艺腔”两种流俗。视觉能量集中在首屏右侧与检视区的**深石板蓝光学暗箱**内：真实 60fps 运转的盾构隧道激光点云与高对比度病害红段在深色光学腔内清晰显影，外围界面则保持绝对通透的高可读性，让访客从落地页点进工作台时获得零割裂的品牌延续感。

## Colors

### 2. Color Palette & Roles

| 语义名称 | 色值 | 功能角色与对比度约束 |
| :--- | :--- | :--- |
| 测绘冷白画布（Instrument Mist） | `#F4F7FB` | 主页面基底，微带冷蓝偏色，避免纯白刺眼；搭配 `<meta name="color-scheme" content="light">` |
| 实色面板白（Archival Surface） | `#FFFFFF` | 顶部导航、账本表格、交互检视面板主承载面，搭配 `1px solid #DCE3EE` 细线 |
| 次级冷灰槽位（Survey Trough） | `#EEF3F9` | 区块交替底色、表头与次级数据带，提供不依赖卡片套卡片的层次分离 |
| 深石板光学暗箱（Optical Slate） | `#131B29` | 专用于 Three.js 三维激光点云视口、实拍影像检视框与源码红绿对比窗口 |
| 精密细线（Hairline Slate） | `#DCE3EE` | 1px 结构边线与表格横线，提供制图台般的几何秩序 |
| 深岩墨黑（Deep Ink） | `#0E1726` | 主标题、核心数字读数、正文主字，相对 `#FFFFFF` 对比度 `17.9:1`（AAA） |
| 石板次墨（Secondary Ink） | `#475569` | 副标题、段落说明、辅助正文，相对 `#FFFFFF` 对比度 `7.5:1`（AAA） |
| 静默标注灰（Muted Ink） | `#526075` | 脚注、数据来源与辅助刻度，相对 `#F4F7FB` 对比度 `5.8:1`（AA+） |
| 精密钴蓝（Precision Cobalt） | `#2563EB` | 全站唯一主强调色，锁定主按钮、激活态指示与顶部滚动进度线；悬停 `#1D4ED8` |
| 钴蓝柔底（Cobalt Tint） | `#EFF6FF` | 选中状态高亮与关键结论提示柔底 |
| 国标五级状态色（Grade 1 至 5） | `#047857` / `#0369A1` / `#92400E` / `#C2410C` / `#DC2626` | 严格绑定 1 至 5 级结构健康度与 5.0.12 安全红线，白底与柔底均满足 `≥4.5:1` |

## Typography

### 3. Typography Rules
- **字体体系**：主文本采用原生系统简体中文无衬线栈（`PingFang SC` / `Hiragino Sans GB` / `Microsoft YaHei` / `Noto Sans CJK SC`），零外部字体阻断加载；所有环号、毫米读数、TSI 分数、代码行与公式全部采用系统等宽字体栈，并强制启用 `font-variant-numeric: tabular-nums` 确保数字纵列对齐不跳动。
- **字阶与尺度张力（全站零 `<12px`）**：
  - 首屏核心主标题（唯一 `<h1>`）：`clamp(34px, 4.1vw, 52px)`，字重 `800`，行高 `1.18`，字距 `-0.02em`（适配 CJK 大字不互相碰撞）；
  - 章节主标题（`<h2>`）：`clamp(24px, 2.5vw, 34px)`，字重 `700`，行高 `1.25`；
  - 负空间宣言大字：`clamp(22px, 2.4vw, 32px)`，字重 `600`，行高 `1.45`；
  - 子模块标题（`<h3>`）：`18px`，字重 `700`，行高 `1.35`；
  - 正文与操作文案：`15px`，字重 `400`，行高 `1.65`；
  - 辅助说明、表格刻度与数据来源：`13px`（全站严格下限，绝不低于 `12px`）。

## Layout & Spacing

### 5. Layout Principles
- **单轴克制容器**：正文内容居中约束在 `max-w-[1220px]`，左右保留对称工程页边距（桌面 `32px`，移动 `20px`），区块纵向留白保持 `88px` 至 `112px` 的舒展节奏，绝不挤满一屏。
- **七段式密度交替与地面切换（严格满足 W1 至 W5）**：
  1. `hero`（`#F4F7FB` · 中高密度 · `opens`）：非对称 `5:7` 首屏，左文右真 3D 光学暗箱，首屏即呈现全场最强视觉信号。
  2. `contrast-ledger`（`#FFFFFF` · 高密度 · `builds`）：顶刊 DisasTeller 痛点与 TunnelCrew 确定性解法逐行对照账本表（拒绝三等宽卡片网格）。
  3. `split-doctrine`（`#EEF3F9` · 稀疏留白 · `rests`）：刻意留白的单句架构分权宣言节，制造阅读喘息。
  4. `agent-loop`（`#FFFFFF` · 中密度 · `builds`）：左四步大白话协作步骤 + 右三轮真实查错重写源码 Diff 交互剧场。
  5. `vision-evidence`（`#F4F7FB` · 中高密度 · `builds`）：真实实拍隧道病害影像与 OpenCV 叠加对比 + 无标尺/红线人工确认门禁演示。
  6. `truth-bench`（`#FFFFFF` · 高密度 · `builds`）：81 环与 582 环黄金算例一键切换 + 四级溯源穿透核查面板。
  7. `launch-close`（`#EEF3F9` · 稀疏持稳 · `lands`）：静态收束、三页工作台分工总览、唯一主行动按钮直达工作台 + 原生 `<dialog>` 脱机验证清单。

## Components

### 4. Component Stylings
- **Buttons（按钮）**：采用利落的微圆角矩形（`8px`），触摸高度桌面 `≥40px`、移动 `≥44px`。主按钮仅保留全站单一精密钴蓝 `#2563EB`（白字），悬停微沉至 `#1D4ED8` 并仅在支持精确悬停的设备上生效；按下统一 `scale(0.97)` 即时反馈（`140ms`）；所有按钮一律为“动词 + 宾语”明确表达（如「进入诊断工作台」「暂停激光扫描」「切换至 582 环算例」）。
- **Cards / Optical Viewports（承载面与光学暗箱）**：常规信息容器使用柔和圆角（`12px` 至 `14px`）、实色背景与 `1px solid #DCE3EE` 细线，搭配极轻染色阴影 `0 1px 2px rgba(14, 23, 38, 0.04), 0 12px 30px -18px rgba(14, 23, 38, 0.12)`，不使用无依据的毛玻璃叠层；Three.js 视口与源码对比区统一使用深石板蓝 `#131B29` 面板与低饱和内描边 `rgba(148, 163, 184, 0.22)`。
- **Interactive Controls & Dialogs（切换器与原生弹窗）**：算例切换、轮次切换、原图/标注切换与四级溯源选项卡均采用实色分段容器（`8px` 内角，选中态纯白浮片 + `1px` 细边），触发后渲染区域真实更新；脱机验证清单使用原生 HTML `<dialog>` 承载并配清晰 `<h2>` 标题与 `Esc`/遮罩关闭。
- **Icons（唯一图标规范）**：全站 100% 锁定 **Lucide React**（`24×24` 网格、`strokeWidth={2}`、圆头端点），与文字同排强制 `items-center` 垂直居中对齐（偏差 `≤1px`），严禁混入第三方 SVG 或 emoji。

## Do's and Don'ts

- **Do**：用真实 Three.js 引擎、真实实拍照片、真实 81 环/582 环国标数据与真实改码 Diff 撑起每一屏物证；所有文案采用大白话简体中文与全角标点。
- **Do**：为首屏 Three.js 扫描环提供显式“暂停扫描 / 继续扫描”键盘可达按钮，并启用 `content-visibility: auto` 离屏暂停渲染与 WebGL 不可用 SVG 降级。
- **Don't**：严禁出现 em-dash（`—`）、分隔 en-dash（`–`）、emoji、渐变文字、AI 紫光、假截图、无来源数字、技术黑话（“自愈 / E-401 / 归因路由 / 门禁沙箱”）及开发态词汇（`Mock / 原型 / 占位 / API / 接口 / 字段 / 待核验 / 开发中`）。
- **Don't**：严禁出现 `<12px` 字号、重复 `id`、装饰性假按钮或被 CSS `display` 覆盖失效的 `[hidden]` 元素。

## Source Decisions

- **Adopted（承接资产）**：承接 `projects/2427967992042053397`（Stitch `v3-dir-1-white-collab`）与 `tunnelcrew/DESIGN.md` v4.0 的冷白工程画板（`#F4F7FB` / `#FFFFFF` / `#2563EB`）及深石板光学视口（`#131B29`）基因；直接复用项目已验证的 6 块错缝盾构管片 Three.js 点云建模方法与 `data/demo_photos/` 真实病害影像。
- **Rejected（明确剔除）**：剔除 Stitch 初始模板中的 `Inter` / `Space Grotesk` 外链依赖与 `Material Symbols` 图标，改用零阻塞系统 CJK 字体与全站唯一 Lucide React 图标；剔除暗黑 AI 紫光大屏与暖宣衬线两种模板俗套。
