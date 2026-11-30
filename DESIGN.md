---
name: "TunnelCrew 盾构隧道激光点云健康诊断三维工作台"
version: "2.0"
register: product
dials:
  soul: 8
  spectacle: 9
  density: 6
palette:
  canvas: "#090B0F"
  surface: "rgba(14, 18, 25, 0.78)"
  surface_solid: "#12161E"
  recessed: "rgba(6, 8, 12, 0.64)"
  ink_primary: "#F1F4F8"
  ink_secondary: "#98A4B5"
  ink_muted: "#627084"
  accent: "#3B82F6"
  accent_hover: "#60A5FA"
  accent_soft: "rgba(59, 130, 246, 0.14)"
  grade_1: "#3E9B76"
  grade_2: "#3D8FA6"
  grade_3: "#D4963A"
  grade_4: "#DF6B3B"
  grade_5: "#E5484D"
typography:
  sans: "system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', 'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', 'Noto Sans CJK SC', sans-serif"
  mono: "ui-monospace, 'SFMono-Regular', Menlo, Monaco, Consolas, monospace"
radii:
  panel: "12px"
  control: "8px"
  tag: "6px"
  badge: "9999px"
---

# TunnelCrew 视觉与交互设计宪法（DESIGN.md · v2.0）

> 本文档由 `baoyu-design` 高保真交互原型（[designs/tunnelcrew-obsidian-v2/TunnelCrew-Workstation-v2.html](designs/tunnelcrew-obsidian-v2/TunnelCrew-Workstation-v2.html) 经用户真机确认通过）、`design-forge`、`design-pipeline`、`modern-web-guidance` 与 `codex-bridge_ui_layouts` 共同沉淀，作为 `tunnelcrew/web/` 的唯一视觉事实源。

## Product Context

> 产品背景与真实作业上下文

- **Real brands**: none
- **产品定位**：TunnelCrew 是面向城市轨道交通盾构隧道结构运维与人工智能竞赛答辩的**全中文深空曜石精密工程三维工作台**。
- **核心受众**：
  1. **一线地铁运维与土木结构工程师**：在三维激光点云与剖切隧道中定位病害环号、核查国标 `T/CECS 788-2020` 分级依据、安全红线告警与可核查的算式及代码证据；
  2. **多智能体竞赛评委**：在 3 至 5 分钟现场演示内，直观审阅全屏三维激光点云与 OpenCV 坏点方框、多智能体确定性验算自愈闭环、视觉人工复核门禁与四级溯源。
- **唯一核心作业（First-Principles Core Action）**：在桌面端全屏三维主视口（`100vw × 100dvh`，适配 `1280px` 与 `1440px`）中，**以三维激光点云与实模剖切隧道为唯一视觉重心，借助三维 OpenCV 病害方框定位异常环，追踪多智能体推演与验算纠偏，完成低置信度照片人工复核，并穿透报告数字至国标条款与验算脚本行号**。
- **运行与交付边界**：
  - 桌面单页工程工作台，全中文界面，图标唯一来源为 **Lucide React**，零 emoji，零内部开发术语暴露。
  - 前端技术栈：React 18 + TypeScript + Vite + Tailwind CSS + `motion` (`motion/react`) + Three.js，静态产物由本机 FastAPI 托管于 `http://127.0.0.1:8000/`。

## Overview

> 审美定调、Design Read 与反默认声明

### Design Read（动手前唯一仪式）

`Reading this as: 全屏三维深空工程工作站（1 屏海报级封面 + 全屏 HUD 工作台 + 二维国标展布图） for 地铁结构运维工程师与人工智能竞赛评委, with a Apple Pro / Blender / Palantir Foundry 深空曜石精密仪器台（#090B0F 曜石基底、半透明石墨玻璃浮层、精密钴蓝单强调色、真实激光点云与 OpenCV 坏点标框） language, leaning toward 深空精密激光测量工作站.`
`Design Read: register=product · SOUL=8 · SPECTACLE=9 · DENSITY=6`

### 两层反默认检查（Anti-Default Discipline）

- **拒绝第一层俗套**：拒绝廉价智慧大屏的“纯黑 `#000000` + 彩虹荧光霓虹边框 + 杂乱随机星尘 + 八宫格图表堆砌”，以及 AI 产品泛滥的深紫渐变光晕。
- **拒绝第二层俗套**：拒绝 v1.0 曾陷入的“平庸浅灰白卡片套娃 B 端中台 + 粗糙实心红柱子”——满屏灰框白盒导致画面没有视觉重心、3D 隧道被挤压在狭小中栏失去震撼力。
- **确立独特气质（深空曜石激光工程台 · Obsidian LiDAR Metrology Workstation）**：全屏 `100vw × 100dvh` 深空曜石视口成为唯一主角，内部呈现透视剖切错缝管片、真实混凝土道床、枕木与拉丝双钢轨、35,000+ 结构化 MMS 激光点云粒子、纵深钴蓝激光断面扫频波，以及锁定在病害粒子簇上的三维 OpenCV 四角检测标框；外围仅以极细发丝玻璃浮层静默退后。

## Colors

> 色彩体系（零纯白 `#FFFFFF` / 零纯黑 `#000000`，中性色微偏冷钢蓝，全站锁定单强调色，暗底正文对比度严格 ≥ AA 4.5:1）

### 表面与墨色层级

| 令牌名 | 名称与色值 | 功能角色 | 对比度与使用约束 |
| :--- | :--- | :--- | :--- |
| `--bg-canvas` | 深空曜石 (`#090B0F`) | 全屏三维主视口与页面基底 | 声明 `<meta name="color-scheme" content="dark">` 与 `:root { color-scheme: dark; }` 防白闪 |
| `--surface-glass` | 石墨透玻 (`rgba(14, 18, 25, 0.78)`) | 顶部浮条、底部遥测胶囊、侧滑抽屉、右侧检查器 | 配 `backdrop-filter: blur(20px) saturate(1.18)` 与 `1px` 发丝描边；`prefers-reduced-transparency` 降级至 `#12161E` |
| `--surface-recessed` | 暗槽黑 (`rgba(6, 8, 12, 0.64)`) | 分段胶囊底槽、输入框、代码段底色 | 营造精密仪器的凹槽深度 |
| `--hairline` | 极细微光 (`rgba(255, 255, 255, 0.085)`) | 发丝分隔线、控件边框 | 取代一切厚重灰框卡片套娃 |
| `--ink-primary` | 仪器冷白 (`#F1F4F8`) | 主标题、核心读数、代码高亮 | 相对 `#090B0F` 对比度 `17.8:1`（AAA） |
| `--ink-secondary` | 钛银次墨 (`#98A4B5`) | 正文说明、时间轴描述、表格内容 | 相对 `#090B0F` 对比度 `7.4:1`（AA+） |
| `--ink-muted` | 刻度暗灰 (`#627084`) | 辅助刻度、行号、未激活次标 | 仅用于非关键辅助刻度 |

### 单主强调色锁全页

| 令牌名 | 名称与色值 | 功能角色 | 使用约束 |
| :--- | :--- | :--- | :--- |
| `--accent` | 精密钴蓝 (`#3B82F6`) | 全站唯一主操作按钮、选中环双发丝激光环、激光扫频波、激活锚点 | 严禁漂移至 AI 紫或荧光青 |
| `--accent-hover` | 亮钴蓝 (`#60A5FA`) | 主按钮悬停与代码锚点高亮 | 仅在 `@media (hover: hover) and (pointer: fine)` 生效 |
| `--accent-soft` | 钴雾底 (`rgba(59, 130, 246, 0.14)`) | 选中列表项、激活筛选芯片底色 | 搭配 `rgba(59, 130, 246, 0.42)` 发丝描边 |

### 五级国标语义状态色（严格 ≤ 5 种，暗底重新标定）

| 语义等级 | 主色（名称与色值） | 典型映射场景 |
| :--- | :--- | :--- |
| 1 级（优 / 通过） | 翡翠岩绿 (`#3E9B76`) | 1 级健康环、独立验算零偏差通过、探活成功 |
| 2 级（良 / 正常） | 钢青绿 (`#3D8FA6`) | 2 级健康环、安全门禁与常规阶段 |
| 3 级（中 / 待复核） | 仪器琥珀 (`#D4963A`) | 3 级对策区段、OpenCV 低置信待人工复核（HITL 琥珀标框） |
| 4 级（差 / 偏差预警） | 熔铜橙 (`#DF6B3B`) | 4 级健康环、`E-401` 偏差虚线标框、云-Copula Ⅳ 级 |
| 5 级（危 / 红线阻断） | 精密警红 (`#E5484D`) | 5 级大修段（110~160 环）、5.0.12 安全红线、OpenCV 危重红框 |

### Three.js 三维点云、剖切管片与 OpenCV 标框材质

- **透视剖切管片（`hybrid` 默认态）**：面向镜头象限开口剖切，保留其余错缝管片为半透明建筑暗灰材质（`opacity: 0.34, depthWrite: false`）与环形接缝细线，透出内部混凝土整体道床、枕木、拉丝双钢轨（`metalness: 0.88, roughness: 0.26`）与顶部接触网汇流排。
- **结构化激光点云（GLSL `THREE.Points`）**：35,000+ 按错缝环带采样的激光扫描点 + 病害位点高密发光点簇 + 沿 Z 轴巡航的精密钴蓝激光断面扫频波。
- **三维实时投影 OpenCV 病害标框（`#opencv-hud-layer`）**：每帧直接投影三维病害坐标至屏幕空间（直接写 `transform: translate3d`，零 React 逐帧重渲染），绘制 OpenCV 四角括号、中心准星与置信度/物理量标牌，并内置屏幕空间 AABB 防碰撞裁剪。

## Typography

> 字体与中文排版规范（严格遵守 CJK Typography Contract）

- **零下载系统字体栈**：无衬线 `system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans CJK SC", sans-serif`；等宽数字与代码 `ui-monospace, "SFMono-Regular", Menlo, Monaco, Consolas, monospace`（强制 `font-variant-numeric: tabular-nums`）。
- **尺度阶梯**：封面主标 `clamp(30px, 3vw, 42px)` / 字重 `600` / 行高 `1.18`；正文 `13px` / 行高 `1.5-1.65` / `letter-spacing: 0` / `line-break: strict`；不使用合成斜体，硬禁 `—` 长破折号与 emoji。

## Layout & Spacing

> 全屏单一视觉重心 HUD 空间架构（`1280px` 最小视口，`1440×900` 黄金画幅，全程零横向溢出）

1. **1 屏海报级封面（Entry View）**：与工作台共享单一 `100vw × 100dvh` WebGL 画布；顶部 `60px` 极细品牌条 + 左下角无卡片编辑排版主标与双 CTA（`进入三维诊断工作台` / `观看 81 环自愈回放`）+ 右下角精密几何参数微读数。
2. **顶部单行悬浮控制条（固定高度 `48px`）**：左侧品牌返回 + 单一算例上下文胶囊（带状态色点，点击呼出左侧抽屉）；中部 `motion/react` 滑动胶囊四视图切换（`点云混合 / 纯点云 / 实模剖切 / 二维展布图`）+ `OpenCV 标框` 开关；右侧故障演练选择器 + `自愈回放` + 唯一主 CTA `开始诊断` + 设置图标。
3. **左边缘极细工具轨（`44px`）+ 按需滑出 `MotionDrawer`（`336px`）**：常态仅占 `44px`（算例库 / 病害影像 / 历史归档 / 复位视角 / 国标条款），点击后按需滑出 `336px` 半透明抽屉，支持表格导入、实拍上传分析与双历史运行对比，按 `Esc` 或点击遮罩轻关闭。
4. **底部居中悬浮遥测与筛选胶囊（固定高度 `54px`）**：5 项核心读数（区间综合等级 / 5 级大修环段 / TSI 指数 / 云-Copula 等级 / 独立验算状态）以发丝竖线分隔 + 等级过滤芯片（`全部 / 5 级 / 红线 / 重置筛选`）+ 环号快速定位；右侧检查器收起时自动居中。
5. **右侧可折叠悬浮检查器（`356px`，支持收起为边缘展开标签）**：`motion/react` 三段滑动 Tab（`诊断流 / 视觉复核 / 报告溯源`），采用发丝分隔行与克制光标聚光悬停（零白盒套娃），完整覆盖实时协作流、OpenCV 实拍标注与工程师 HITL 复核卡、报告锚点四级溯源与四类产物下载。
6. **二维国标展布图（`二维展布图`）**：深空暗底 CAD 精密矩阵，上下预留安全间距与顶底浮条零相交，筛选芯片真实过滤渲染 SVG 单元格数量。

## Elevation & Depth

- `z-0`：全屏 Three.js WebGL 激光点云与剖切隧道主画布；
- `z-2 / z-3`：内联 SVG `feTurbulence` 极细胶片颗粒（`opacity: 0.032`）与径向暗角聚焦层；
- `z-4`：三维投影 OpenCV 病害检测标框层；
- `z-6`：二维国标图 C.0.13 展布图覆盖层；
- `z-16 / z-18`：顶部控制条、左侧 `44px` 工具轨、底部悬浮遥测胶囊与右侧检查器；
- `z-20 / z-30`：封面层与左侧滑出 `MotionDrawer`；
- Top Layer：原生 `<dialog>` 弹窗（模型配置 / 红绿代码差异 / 双运行对比 / 国标条款），带模糊暗幕背景与 `overscroll-behavior: contain` 滚动隔离。

## Shapes

- 悬浮面板与抽屉：`12px`；原生 `<dialog>` 弹窗：`14px`；按钮与输入控件：`8px`；微标签与筛选芯片：`6px`；状态胶囊：`9999px`（严格同心圆角体系）。

## Components

- **图标唯一源**：全站 100% 使用 `lucide-react`（`24×24` 网格、`strokeWidth={2}`），零手绘功能图标与 emoji。
- **隐藏兜底**：全局 `[hidden] { display: none !important; }`。
- **现代原生弹窗**：4 个弹窗统一采用原生 `<dialog>` + `showModal()` + `closedby="any"`（含指针边界降级）+ `@starting-style` 与独立 `transition-behavior: allow-discrete`。
- **滚动条定制**：使用标准 `scrollbar-color` / `scrollbar-width: thin`，并在 `@supports not (scrollbar-color: auto)` 中重置 `scrollbar-width: auto` 兼容旧版 WebKit。

## Do's and Don'ts

### 必须做到（Do's）

- 全中文工程措辞，按钮“动词 + 宾语”；真实浏览器 `ego lite` 逐图复核默认、运行/回放、HITL 确认、空态与错误/弹窗五态；交互生效性必须读真实渲染结果（如 SVG 单元格计数与几何边界）。

### 严格禁止（Don'ts）

- 严禁前端可见文字出现 `Mock`、`原型`、`占位`、`API`、`接口`、`字段`、`待核验`、`开发中`、`TODO`、`output/`、`generated_code/`、`JSON`、`SSE`、`SQLite`、emoji、em-dash（`—`）；严禁纯 `#FFFFFF`/`#000000`、AI 紫光渐变、无意义假按钮与厚重卡片套娃。

## Source Decisions

- **Adopted（采纳）**：
  - 采纳 `baoyu-design` 产出的高保真交互原型 `designs/tunnelcrew-obsidian-v2/TunnelCrew-Workstation-v2.html`（已获用户确认 `approved`）；
  - 采纳 `codex-bridge_ui_layouts` 的 `tabs`（`motion/react` `layoutId` 滑动胶囊）、`motion-drawer`（侧滑抽屉）与 `spotlight-cards`（克制光标聚光悬停）交互模式；
  - 采纳 `modern-web-guidance` 的 `dark-mode`、`dialog`、`animate-to-from-top-layer` 与 `customize-scrollbar-color-and-thickness` 规范；
  - 采纳 `design-forge`（`DIALS` / `STANDARDS` / `LAW`）与 `design-pipeline`（`cjk-typography` / `good-css` / `taste-skill`）标准。
- **Rejected（拒绝）**：
  - 拒绝 v1.0 的浅灰三栏挤压布局与粗糙实心管片渲染（缺乏视觉重心与工程震撼力）；
  - 拒绝廉价荧光霓虹大屏与无数据意义的背景星尘。
