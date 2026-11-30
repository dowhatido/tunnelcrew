---
schema: design-pipeline.motion-foundation.v0.1
name: TunnelCrew 深空激光点云工作台动效规范
posture: minimal
primitiveRegistry: design-pipeline.motion-primitives.v1
---

# TunnelCrew 动效契约规范（MOTION.md · v2.0）

## 动效主张

TunnelCrew v2.0 是一台深空曜石精密激光工程工作站，界面动效坚持克制理性（minimal），仅服务于四项明确工程语义：建立三维点云隧道与报告数字的空间对焦一致性、通过受控激光断面扫频指示 MMS 激光点云巡检状态、在多智能体协作与 `E-401` 验算纠偏中呈现状态跃迁、以及在按需滑出抽屉与原生 `<dialog>` 弹层切换时消除画面跳变。核心读数与表格数值永不因装饰位移。

## 动效原则

- **频率门第一法则**：高频操作（环号定位、筛选芯片连点、列表行悬停）不做位移动画，仅保留 120ms 至 140ms 的按压与微光反馈；偶发结构变化（左侧 `MotionDrawer` 滑出、右侧检查器折叠、原生 `<dialog>` 顶层进出场、三维相机对焦）使用可打断的标准过渡。
- **时长与曲线铁律**：常规 UI 过渡严格控制在 120ms 至 260ms（严禁超过 300ms）；进场统一使用强减速曲线 `cubic-bezier(0.23, 1, 0.32, 1)`，抽屉滑动使用 `cubic-bezier(0.32, 0.72, 0, 1)`，界面永不使用 `ease-in`。
- **安全属性边界**：界面动画仅驱动 `transform`、`opacity` 以及原生顶层 `display` / `overlay`（配合独立 `transition-behavior: allow-discrete` 与 `@starting-style`），严禁 `transition: all`，严禁从 `scale(0)` 缩放（弹窗起点不低于 `scale(0.95)`）。
- **可打断优先**：三维画布上任一 `pointerdown` 输入立即中断正在执行的相机 `transform.orbit` 自动定位，将控制权零延迟交还用户；`motion/react` 滑动胶囊支持快速连点重定向。

## 动效词汇

本工作台严格沿用注册原语表 `design-pipeline.motion-primitives.v1` 中的三项核心原语：

- primitive: transform.orbit
  - 业务用途：点击三维 OpenCV 病害标框、报告锚点或故障异常环（如第 112 环 / 第 144 环）时，Three.js 相机沿平滑轨道对焦至目标环，并在封面与工作台切换时无缝平移复用同一 WebGL 实例。
  - 参数边界：强减速三次缓动，时长 480ms 至 680ms，任一指针按下即刻中止。
- primitive: reveal.trim-line
  - 业务用途：二维国标图 C.0.13 展布图选中环高亮框、视觉面板 OpenCV 测量标注切换与三维选中环双发丝钴蓝激光环指示。
  - 参数边界：160ms 至 240ms 快速切换，不循环闪烁。
- primitive: response.spring-settle
  - 业务用途：基于 `motion/react` 实现的顶栏与检查器滑动胶囊（`layoutId`）、左侧 `336px` `MotionDrawer` 滑入滑出、右侧检查器收起展开，以及原生 `<dialog>` 顶层缩放淡入。
  - 参数边界：无多余回弹，收敛时长不超过 260ms。

## 程序化动效

Three.js 三维视口内仅允许两项数据驱动与有界工程模拟的程序化动效，严禁无工程语义的随机漂浮星尘：

- **生成器标识**：`procedural.lidar-scan-and-recolor`（结构化激光点云断面扫频波 + 管片环带确定性纠偏着色）
- **绑定参数与范围**：
  - 35,000+ 激光点严格采样于错缝管片内外壁与病害点位（固定确定性种子 `seed = 7882020`，零非确定漂移）；
  - 钴蓝激光断面扫频环沿隧道 Z 轴以恒速 `11.5 m/s` 有界巡航并调制邻近点云亮度，同步驱动 `uScanZ` 着色器统一变量；
  - 屏幕空间 OpenCV 病害标框通过 `requestAnimationFrame` 直接写 DOM `transform: translate3d`，零逐帧 React 状态重渲染。
- **性能熔断与降级预算**：高环数算例（如 582 环）自动按总点数上限自适应每环采样密度维持流畅 60fps；WebGL 不可用时无报错自动切换二维国标展布图。
- **减弱动效替代**：检测到 `prefers-reduced-motion: reduce` 时，立即关闭激光断面扫频与封面微幅漂移，点云保持静态高对比呈现。

## 运行时策略

- **常规界面层**：`motion/react`（包裹 `<MotionConfig reducedMotion="user">`）驱动滑动胶囊与左侧 `MotionDrawer`；原生 CSS `@starting-style` + `transition-behavior: allow-discrete` 驱动 4 个原生 `<dialog>` 弹窗（并内置非支持浏览器 `data-closing` 动画等待回退）；所有悬停反馈均包裹 `@media (hover: hover) and (pointer: fine)`。
- **三维画布层**：单一持久挂载的 `TunnelCanvas3D` WebGL 渲染循环直接更新着色器 uniform、实例颜色缓冲与 OpenCV 标框投影，避免任意状态变化触发场景重建。
- **二维与无 WebGL 降级层**：无 WebGL 或主动切至 `二维展布图` 时展示暗色 CAD 矢量展布矩阵，筛选直接作用于真实渲染单元格。

## 减弱动效

当操作系统或浏览器启用 `prefers-reduced-motion: reduce` 时，执行语义等价降级：

- 三维相机 `transform.orbit` 直接瞬时切换至目标位姿；
- 激光点云断面扫频波与封面微幅镜头漂移停止，保留完整点云与 OpenCV 标框静态高对比显示；
- 左侧抽屉、滑动胶囊与原生 `<dialog>` 弹窗移除位移与缩放，回退为 `100ms` 纯透明度淡入淡出；
- 全部语义颜色、国标等级状态与四级溯源功能零损失。

## 来源决策

采纳：采纳 `design-pipeline` 注册原语、`motion-spec` 有界程序化与减弱动效契约、`design-forge` 频率门与曲线硬数值、`codex-bridge_ui_layouts` 的 `tabs`/`motion-drawer` 交互结构，以及 `modern-web-guidance` `animate-to-from-top-layer` 顶层动画规范。
拒绝：拒绝无边界循环呼吸光晕、非 GPU 布局属性动画、`transition: all`、`ease-in` 进场以及无关装饰粒子群。
