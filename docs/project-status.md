# TunnelCrew 项目当前状态（Project Status）

- **最后更新**：2026-11-30
- **当前阶段**：`completed`（TunnelCrew v1.0 全栈研发、自动化测试与 `ego lite` 双视口五态真机验收全部通过）
- **最近 Change**：`CHG-20261130-tunnelcrew-v1-build`（风险等级 `L2`，状态 `completed`）
- **唯一工作目录**：`/Users/qingchen/Downloads/隧检/tunnelcrew/`
- **本地服务地址**：`http://127.0.0.1:8000/`（8000 端口 `uvicorn backend.app:app` 驻留运行中，托管最新 `web/dist/` 构建产物）

## 已交付里程碑（v1.0 全栈闭环）

1. **阶段 1 · 真相底座与黄金算例（全绿）**：
   - `backend/rules/cecs788_v1.json`、`backend/rules_loader.py`、`backend/tunnel_sdk.py`、`backend/calc_oracle.py` 完整落地并修复衬砌面积 `100m²` 归一化。
   - `data/datasets/` 落地 3 套标准 16 列黄金算例（`case1_cecs81` 81 环表 2、`case2_shanghai582` 582 环实测、`case3_boundary_redline` 24 环边界与 5.0.12 红线集）。
2. **阶段 2 · 确定性 Harness、视觉双引擎与 FastAPI（全绿）**：
   - 完成 `backend/{storage,providers,dataset_loader,vision,ast_sandbox,verifier,trace,agents,orchestrator,app}.py` 与 `tests/test_stage2_harness.py`。
   - `.venv/bin/pytest -q tests/` 全部 12 项测试稳定通过（约 3.5 秒，测试上传目录隔离零污染）；根目录 `.env` DeepSeek 实网探活验证通过（`deepseek-flash`、`sk-...5110`、`VERIFIED`、`903ms`）。
   - `data/runs.db` 预置 2 条真实 81 环归档（一次通过 + `E-401` 两轮纠偏自愈，`TSI = 3.01`、`110~160 环` 5 级大修段），支撑断网 10 秒内切换离线回放。
3. **阶段 3 · 全中文三维工作台与 1 屏封面落地页（0 错误构建）**：
   - `web/` 基于 React 18 + TypeScript + Tailwind CSS + Lucide + Three.js 构建，产出带哈希版本号的 `web/dist/`（`index-2wN3-ZJ0.js` / `index-BVzGUmBn.css`）。
   - 封面页与工作台共用单一 Three.js 3D 隧道实例，支持三维半剖 / 三维整环 / 二维图 C.0.13 展布图（无 WebGL 自动降级）、SSE 四幕纠偏变色、视觉人工复核卡（HITL）、四级溯源穿透、四类产物下载与 4 个按需弹窗。
4. **阶段 4 · `ego lite` 真机双视口五态验收（100% PASS）**：
   - 在 `1440×900` 与 `1280×800` 视口逐项验证 1 屏封面、81 环回放、3D/2D 切换与 5 级真实筛选（SVG 单元格 `503 -> 273 -> 503`）、第 112 环四级溯源、`P06` 视觉 HITL 复核与全部弹窗；控制台 0 报错、0 横向溢出、0 可见黑名单词与 0 emoji/em-dash，首轮检出的 7 项缺陷已全部修复并复验归零。

## 持续遵守的工程红线

1. **凭据与安全隔离**：根目录 `.env`（权限 `0600`）已被 `.gitignore` 严格忽略，严禁读取打印或提交明文；子进程沙箱彻底剥离全部宿主机环境变量密钥。
2. **外部浏览器红线**：后续真实页面验证仅使用 `/Applications/ego lite.app`（`ego-browser` CLI），严禁唤起其他外部浏览器。
3. **文件与只读保护红线**：严禁修改 `../tunnel_agent/`、`../需要实现的目标/`、`../隧道病害素材/`；严禁执行 `rm -rf` / `rm -r` / 通配符删除。
