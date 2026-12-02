---
name: "TunnelCrew v4.0 Motion Contract"
version: "4.0"
register: product
---

# TunnelCrew 动效契约（MOTION.md · v4.0）

> 遵循 `design-forge`（`register=product`）与 `design-pipeline` 动效克制原则：数据不因装饰而移动，动效仅服务于页面切换、抽屉展开、弹窗入退场与多智能体步骤状态反馈，100% 运行在 GPU 合成层（`transform` / `opacity`），并在 `prefers-reduced-motion: reduce` 下自动降级为即时切换。

## 1. 时长与缓动令牌

| 令牌 | 参数 | 适用场景 |
| :--- | :--- | :--- |
| `--ease-out-ui` | `cubic-bezier(0.22, 1, 0.36, 1)` | 页面切换、溯源抽屉滑入、原生弹窗入场 |
| `--ease-fast` | `cubic-bezier(0.2, 0, 0, 1)` | 按钮按压反馈、标签页指示线 |
| `--dur-fast` | `140ms` | 按钮微按压（`scale(0.98)`）、聚焦环与色变 |
| `--dur-normal` | `220ms` | 弹窗入退场、抽屉展开/收起、协作卡片状态切换 |
| `--dur-bar` | `320ms` | 云-Copula 柱状比例条（强制使用 `transform: scaleX()`，禁止动画化 `width`） |

## 2. 核心交互动效清单

1. **三主页面切换（工作台 / 评估报告 / 归档与工具）**：仅作 `140ms` 轻量 `opacity` 淡入，零大幅位移，避免频繁切换眩晕。
2. **原生弹窗（源码修改对比 / 放大全屏 3D 视口）**：使用原生 `<dialog>` 搭配 `opacity` 与 `transform: translateY(8px) scale(0.985)` 入退场，所有关闭按钮统一走退场收口。
3. **多智能体协作步骤卡**：进行中步骤展示柔和呼吸点（`opacity` 脉冲），发现偏差打回重算时以淡入展开琥珀提示卡，严禁跳动或闪烁。
4. **3D 激光点云视口（Three.js）**：沿隧道 Z 轴平稳巡航的双蓝光扫描环与选中环相机平滑聚焦；当系统开启「减弱动态效果」时暂停自动巡航扫频，仅响应用户手动拖拽与点击。

## 3. 性能与降级红线

- 严禁对 `width`、`height`、`top`、`left`、`margin`、`padding` 做过渡动画；
- 所有 `:hover` 样式经 `@media (hover: hover) and (pointer: fine)` 门控；
- `@media (prefers-reduced-motion: reduce)` 下全局过渡与动画时长降为 `0.01ms`。
