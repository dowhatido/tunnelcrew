# TunnelCrew 项目当前状态（Project Status）

- **最后更新**：2026-11-30
- **当前阶段**：`completed`（TunnelCrew v2.0 深空曜石激光点云工作台全栈交付、后端 12/12 单测与 `ego lite` 8000 端口全八态真机验收通过）
- **最近 Change**：`CHG-20261130-tunnelcrew-v1-build`（风险等级 `L2`，状态 `completed`）+ v2.0 前端视觉与三维激光点云工作台大改版（经 `baoyu-design` 原型确认后一比一落地正式 React 生产环境）
- **唯一工作目录**：`/Users/qingchen/Downloads/隧检/tunnelcrew/`
- **本地服务地址**：`http://127.0.0.1:8000/`（8000 端口 `uvicorn backend.app:app` 驻留运行中，托管最新 `web/dist/` 构建产物）

## 已交付里程碑

1. **阶段 1 · 真相底座与黄金算例（全绿）**：
   - `backend/rules/cecs788_v1.json`、`backend/rules_loader.py`、`backend/tunnel_sdk.py`、`backend/calc_oracle.py` 完整落地并修复衬砌面积 `100m²` 归一化。
   - `data/datasets/` 落地 3 套标准 16 列黄金算例（`case1_cecs81` 81 环表 2、`case2_shanghai582` 582 环实测、`case3_boundary_redline` 24 环边界与 5.0.12 红线集）。
2. **阶段 2 · 确定性 Harness、视觉双引擎与 FastAPI（全绿）**：
   - 完成 `backend/{storage,providers,dataset_loader,vision,ast_sandbox,verifier,trace,agents,orchestrator,app}.py` 与 `tests/test_stage2_harness.py`。
   - `.venv/bin/pytest -q tests/` 全部 12 项测试稳定通过；根目录 `.env` DeepSeek 实网探活验证通过（`deepseek-flash`、`sk-...5110`、`VERIFIED`、`903ms`）。
   - `data/runs.db` 预置 2 条真实 81 环归档（一次通过 + `E-401` 两轮纠偏自愈，`TSI = 3.01`、`110~160 环` 5 级大修段），支撑断网 10 秒内切换离线回放。
3. **v2.0 前端深空曜石精密激光工程台大改版（全工具链真跑、0 错误构建）**：
   - 先通过 `baoyu-design` + `design-forge` + `design-pipeline` + `modern-web-guidance` + `codex-bridge_ui_layouts` 在 `designs/tunnelcrew-obsidian-v2/` 构建高保真交互原型并获用户真机确认（`approved`）；
   - 一比一迁移至 `web/`（React 18 + TypeScript + Tailwind CSS + `motion` + Lucide + Three.js），产出新版哈希产物 `index-CYsBuRrm.js` / `index-9IMvgiY9.css`；
   - 全屏 `100vw × 100dvh` 深空曜石三维主视口支持 `点云混合 / 纯点云 / 实模剖切 / 二维展布图` 四视图、35,000+ 结构化 GLSL 激光点云与断面扫频波、透视剖切管片 + 道床双钢轨、实时三维投影 OpenCV 病害检测标框、左侧 `44px` 工具轨 + `MotionDrawer` 侧滑抽屉、底部悬浮遥测胶囊、右侧可折叠发丝检查器与 4 个原生 `<dialog>` 暗色弹窗。
4. **`ego lite` 8000 端口生产环境双视口全八态验收（100% PASS）**：
   - 在 `1440×900` 与 `1280×800` 视口实测验证封面页、81 环实时 SSE 自愈回放（`5 级` / `110~160 环` / `3.01` / `Ⅳ 级` / `零偏差通过`）、纯激光点云 + 第 112 环四级溯源 + 四类产物下载（全部 HTTP 200）、真实 `P06` OpenCV 视觉分析与 HITL 人工复核卡、二维展布图 5 级真实筛选（SVG 单元格 `486 -> 258 -> 486`）、原生 `<dialog>` 代码差异与脱敏模型配置弹窗；全程控制台 0 报错、0 横向溢出、顶栏对齐偏差 0px、0 黑名单词/emoji/长破折号。

## 持续遵守的工程红线

1. **凭据与安全隔离**：根目录 `.env`（权限 `0600`）已被 `.gitignore` 严格忽略，严禁读取打印或提交明文；子进程沙箱彻底剥离全部宿主机环境变量密钥。
2. **外部浏览器红线**：后续真实页面验证仅使用 `/Applications/ego lite.app`（`ego-browser` CLI），严禁唤起其他外部浏览器。
3. **文件与只读保护红线**：严禁修改 `../tunnel_agent/`、`../需要实现的目标/`、`../隧道病害素材/`；严禁执行 `rm -rf` / `rm -r` / 通配符删除。
