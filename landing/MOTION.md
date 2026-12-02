---
schema: design-pipeline.motion-foundation.v0.1
name: TunnelCrew 落地页动效宪法
posture: expressive
primitiveRegistry: design-pipeline.motion-primitives.v1
---

# TunnelCrew 落地页动效宪法（MOTION.md）

## 动效主张

本落地页采用“精密测绘仪器式克制动效”语言（authored）：动效只服务于首屏盾构隧道三维激光点云巡航、滚动叙事进度指示、章节入场节奏以及真实交互反馈，绝不为静态数据添加无意义漂浮或装饰性闪烁，让访客在 60 秒内直观建立对确定性工程系统的信任。

## 动效原则

- **频率门与目的唯一**：高频切换控件保持瞬时或极短响应（`140ms` 按压反馈 `scale(0.97)`），章节揭示与弹窗过渡不超过 `640ms`，UI 交互缓动统一使用强 `ease-out`（`cubic-bezier(0.23, 1, 0.32, 1)`），严禁使用 `ease-in` 与 `scale(0)` 起点。
- **合成层优先**：所有 CSS 过渡与滚动映射仅动画化 `transform` 与 `opacity`，严禁动画化 `width`、`height`、`top`、`left`、`margin`、`padding` 与 `transition: all`。
- **可见暂停与离屏节能**：首屏连续运转的 Three.js 激光扫描环必须配备键盘可达的“暂停扫描 / 继续扫描”按钮（WCAG 2.2.2，文案切换时不叠加 `aria-pressed`），且在视口离开渲染范围时通过 `content-visibility: auto` 与 `contentvisibilityautostatechange`（含 `IntersectionObserver` 降级）自动暂停渲染循环。
- **闪烁安全**：全站严禁任何超过每秒 3 次的明暗闪烁（WCAG 2.3.1）。

## 动效词汇

- `primitive: response.spring-settle`：用于按钮按压反馈（`140ms`）、算例/轮次/溯源选项卡切换面板（`220ms`）、原生 `<dialog>` 入退场（`@starting-style` + `transition-behavior: allow-discrete`）与 Three.js 预设视角平滑聚焦（`560ms` `cubic-bezier(0.77, 0, 0.175, 1)`）。
- `primitive: reveal.trim-line`：用于顶部固定滚动进度线（原生 CSS `animation-timeline: scroll(root)` 驱动 `scaleX(0 -> 1)`，不支持浏览器回退至被动滚动映射）与章节首屏外入场揭示（`IntersectionObserver` 驱动 `translateY(20px) -> 0` + `opacity 0 -> 1`）。

## 程序化动效

- **生成器标识**：`tunnel.laser-scan-sweep`（首屏 Three.js 盾构隧道纵轴扫描环，authored）。
- **参数与范围**：扫描纵轴区间 `z ∈ [-44.0, +44.0]`（单位米，对应第 `100` 至 `180` 环），默认巡航速率 `8.5 m/s`（周期约 `10.3s`），固定随机种子 `seed = 7882020` 用于生成 6 块错缝管片激光点云分布，保证每次打开点云形态完全一致。
- **采样与预算**：渲染设备像素比封顶 `min(devicePixelRatio, 2)`，帧率目标 `60fps`，通过离屏事件钩子在不可见时暂停 `requestAnimationFrame`，单帧绘制点数控制在 `≤18000` 点确保中端设备流畅运行。
- **减弱动效替代**：当系统开启 `prefers-reduced-motion: reduce` 或用户点击“暂停扫描”时，扫描环静止停靠于第 `122` 环超限断面处，仅响应用户手动拖拽与预设视角点击。

## 运行时策略

- **CSS 过渡与滚动时间线**：`supported`，承担顶部滚动进度条（优先原生 `animation-timeline: scroll(root)`，不支持时用轻量被动监听器回退 `scaleX`）、按钮按压反馈（仅精确指针设备 `@media (hover: hover) and (pointer: fine)` 启用悬停态）与原生 `<dialog>` 离散入退场。
- **IntersectionObserver**：`supported`，承担非首屏章节一次性入场揭示与旧浏览器的离屏渲染暂停降级。
- **Three.js WebGL**：`supported`（配有清晰 2D SVG 盾构管片断面展开图作为 WebGL 不可用时的 `degraded` 降级方案），生命周期严格绑定组件挂载/卸载与离屏暂停事件，释放全部几何体、材质与渲染器上下文。

## 减弱动效

- 严格按规则分场景定义替代与降级方案（reduced-motion substitute / fallback），严禁使用全局 `* { animation-duration: 0.01ms !important; }` 粗暴清零。
- 顶部滚动进度条与循环呼吸效果采用 `@media (prefers-reduced-motion: no-preference)` 显式启用，减弱动效偏好下的替代方案（substitute）为静态固定状态指示。
- 章节揭示区块在 `@media (prefers-reduced-motion: reduce)` 下直接回退（fallback）为终态渲染（`opacity: 1`、`transform: none`），避免内容停留在不可见状态。
- 保留链接与按钮的颜色/背景反馈过渡，仅移除空间位移、缩放与自动巡航。

## 来源决策

- Adopted: 承接 TunnelCrew v4.0 工作台 `tunnelcrew/MOTION.md` 的精密工程克制基调演进为落地页 `expressive` 档位（authored），补足原生 CSS Scroll-Driven 进度线、显式暂停按钮与 `content-visibility: auto` 离屏节能策略。
- Rejected: 剔除第三方重型滚屏劫持库、无触发源漂浮装饰、AI 粒子流背景与高于 `20px` 的高斯模糊动画。
