---
schema: design-pipeline.motion-foundation.v0.1
name: "TunnelCrew v4.2 Motion Contract"
version: "4.2"
posture: minimal
register: product
primitiveRegistry: design-pipeline.motion-primitives.v1
---

# TunnelCrew 动效契约（MOTION.md · v4.2）

## 动效主张

遵循 `design-forge`（`register=product`）与 `design-pipeline` 动效克制原则：工程数据不因装饰而移动，动效仅服务于统一单页应用内的**冷白首屏激光扫描展示**、**680ms 共享三维视口空间过渡（`/` ↔ `/app/` 无刷新衔接）**、三主页切换、溯源抽屉展开、原生弹窗入退场与多智能体步骤状态反馈，100% 运行在 GPU 合成层（`transform` / `opacity`）。

## 动效原则

1. **共享三维视口空间过渡（`/` ↔ `/app/`）**：冷白首屏（Concept A）右侧与工作台左上角 8:4 驾驶舱共享同一常驻 `TunnelCanvas3D` 实例。触发「进入工作台」时，首屏文案与底部预设坞在 `220ms` 内淡出微升，同时常驻 3D 容器通过 `transform` 与包围盒插值在 `680ms cubic-bezier(0.22, 1, 0.36, 1)` 内平滑停靠至工作台左上视口槽位，并同步插值相机视角，实现零页面刷新切换；点击顶栏 `TunnelCrew` 品牌标识时反向平滑返回 `/` 首屏。
2. **三主页面切换（工作台 / 评估报告 / 归档与工具）**：仅作 `140ms` 轻量 `opacity` 淡入，零大幅位移，避免高频切换眩晕。
3. **原生弹窗（源码修改对比 / 放大全屏 3D 视口）**：使用原生 `<dialog>` 搭配 `opacity` 与 `transform: translateY(8px) scale(0.985)`，入场 `220ms`、退场 `160ms`（退场快于入场），所有关闭按钮统一走退场收口。
4. **多智能体协作步骤卡与内容切换（`.panel-swap`）**：进行中步骤展示柔和呼吸点（`opacity` 脉冲），发现偏差打回重算时以淡入展开琥珀提示卡，3 轮源码对比与基准切换使用合成层 `@keyframes` 淡入微移，严禁跳动或闪烁。
5. **性能约束**：严禁对 `width`、`height`、`top`、`left`、`margin`、`padding` 做过渡动画；所有 `:hover` 样式经 `@media (hover: hover) and (pointer: fine)` 门控。

## 动效词汇

- `primitive: transform.orbit` — 用于三维盾构隧道视口绕选中环中心的相机平滑轨道聚焦、预设视角切换（全景巡检 / 112 环纠偏 / 152 环红线）及 `/` ↔ `/app/` 空间停靠同步相机插值（渲染层：`webgl`，驱动：`state`）。
- `primitive: reveal.trim-line` — 用于冷白首屏激光波前线框转实体扫描、滚动阅读进度条与云-Copula 比例条的确定性长度揭示（渲染层：`css` / `svg` / `webgl`，强制使用 `transform: scaleX()` 或着色器/波前坐标，驱动：`scroll` / `state` / `time`）。

| 令牌 | 参数 | 适用场景 |
| :--- | :--- | :--- |
| `--ease-out-ui` | `cubic-bezier(0.22, 1, 0.36, 1)` | 680ms 共享 3D 空间停靠、页面切换、溯源抽屉滑入、原生弹窗入场 |
| `--ease-fast` | `cubic-bezier(0.2, 0, 0, 1)` | 按钮按压反馈、标签页指示线 |
| `--dur-fast` | `140ms` | 按钮微按压（`scale(0.98)`）、聚焦环与色变 |
| `--dur-exit` | `160ms` | 弹窗与抽屉退场收口 |
| `--dur-normal` | `220ms` | 弹窗入场、首屏退场淡隐、抽屉展开、协作卡片状态切换与面板内容切换（`.panel-swap`） |
| `--dur-bar` | `320ms` | 云-Copula 柱状比例条（强制使用 `transform: scaleX()`，禁止动画化 `width`） |
| `--dur-morph` | `680ms` | 共享 3D 隧道从 `/` 首屏右侧平滑停靠至 `/app/` 左上工作台槽位（及反向返回） |

## 程序化动效

- **生成器 ID**：`tunnelcrew.laser-scan-ring`（冷白测绘首屏激光波前扫描与工作台三维点云聚焦）
- **参数与范围**：扫描轴向范围 `z ∈ [-45, +45] m`（标定 89.6m 81 环盾构几何）、巡航周期 `6.0 s`（默认，可手动暂停）、阻尼系数 `0.08`、像素比上限 `min(devicePixelRatio, 2)`
- **确定性**：无随机抖动，基于连续时间相位与固定几何坐标计算，支持亮白测绘与暗场光学双主题无闪烁切换
- **渲染层与预算**：Three.js WebGL 常驻单画布，主线程帧预算 ≤16ms，页面不可见或组件卸载时完整释放帧循环与显存
- **减弱动效替代**：系统开启 `prefers-reduced-motion: reduce` 时立即暂停自动激光波前扫描与惯性循环，仅保留完整静止 81 环点云并响应用户手动拖拽与点击切环

## 运行时策略

- **CSS / WAAPI（`supported`）**：承担界面微交互、56px 顶栏状态胶囊切换、面板切换（`.panel-swap`）、原生 `<dialog>` 入退场、比例条 `scaleX()` 过渡及共享 3D 外壳 `680ms` 空间位移。
- **WebGL / Three.js（`supported`）**：由单一常驻 `TunnelCanvas3D` 实例承载 `/` 冷白测绘首屏与 `/app/` 左上 8:4 驾驶舱视口，支持亮白/暗场双主题，具备显式生命周期清理与降级策略。
- **禁用策略（`unsupported`）**：不在普通工程表格与数据卡片上引入高耗能粒子、霓虹紫渐变或滤镜动画。

## 减弱动效

遵循 `design-pipeline` `UC-06` 规范，在 `@media (prefers-reduced-motion: reduce)` 下执行**减弱而非一刀切抹除反馈**的回退替代方案（fallback）：
- 跳过 `680ms` 共享 3D 空间飞行位移动画，回退为 `150ms` 轻量 `opacity` 淡入切换；
- 禁用所有位移动画（`translate` / `scale` / `transform` 过渡）、装饰性循环脉冲与 3D 激光自动波前巡航扫描；
- 禁用云-Copula 柱状比例条与进度条的缩放过渡，回退为直接呈现最终比例；
- 以温和的 `opacity` 淡入/淡出（≤120ms–150ms）、色彩状态切换（`background-color` / `border-color` / `color`）与清晰的键盘焦点环作为静态替代反馈，确保操作状态、顺序与反馈完整可感知。

## 来源决策

证据分类：`authored`（由 TunnelCrew 项目自主定义，匹配冷白测绘首屏 Concept A 与 8:4 精密工程驾驶舱视觉系统）
采纳：采用 `design-pipeline.motion-primitives.v1` 中的 `transform.orbit` 与 `reveal.trim-line` 语义分类、克制时长体系（140ms / 160ms / 220ms / 320ms / 680ms）与 GPU 合成层约束。
未采用：拒绝任何第三方动效库的源码复制、暗黑霓虹炫技粒子/弹性弹跳效果以及 `prefers-reduced-motion` 下的一刀切 0.01ms 反馈抹除。
洁净室声明：`codeCopied: false`，全部 CSS 与 WebGL 实现均为本项目原创。
