# TunnelCrew 项目当前状态（Project Status）

- **最后更新**：2026-11-30
- **当前阶段**：`handoff`（已完成需求、设计宪法、素材整理、治理归档与阶段 1 核心数学模块；新对话直接进入 `implementation`）
- **活跃 Change**：`CHG-20261130-tunnelcrew-v1-build`（风险等级 `L2`，状态 `in_progress`，已获用户批准）
- **唯一工作目录**：`/Users/qingchen/Downloads/隧检/tunnelcrew/`

## 已完成里程碑

1. **治理与设计基线全绿**：`AGENTS.md`、`docs/PRD.md`（v2.1）、`DESIGN.md`（方向 A 浅色精密工程仪器台 + 1 屏极简封面入口）、`MOTION.md`、`docs/context-archive-20261130.md` 均已落盘并通过自动化门禁。
2. **演示素材就绪且真值隔离**：`data/demo_photos/raw/` 已齐备 9 张精选原图（含 6 张 TTD 工业红外图 + 2 张同济上海地铁高清图 + 1 张公有领域剥落露筋图）与 `manifest.json`；6 张离线评测真值 mask 已物理隔离至 `tests/eval_gt_masks/`。
3. **运行环境与阶段 1 核心数学底座已创建并冒烟通过**：
   - `.venv/`（继承系统 `cv2/PIL/numpy/openpyxl`，已安装 `fastapi/uvicorn/pydantic/httpx/python-multipart/pytest`）；
   - `backend/rules/cecs788_v1.json`、`backend/rules_loader.py`、`backend/tunnel_sdk.py`、`backend/calc_oracle.py` 已实现并通过冒烟校验（81 环第 112 环 `4.5->5`、582 环 `TSI=3.97` 与云-Copula `Ⅰ [0.9333, 0.0667]`、极危 `X5` 剥落 `Ⅴ`）。

## 阻塞与环境注意点

1. **本地模型凭据已就绪（根目录 `.env`）**：用户已将 DeepSeek 凭据与配置写入项目根目录 `/Users/qingchen/Downloads/隧检/tunnelcrew/.env`（权限 `0600`，已被 `.gitignore` 忽略，包含变量 `DEEPSEEK_API_KEY`、`DEEPSEEK_BASE_URL`、`DEEPSEEK_MODEL`）；阶段 2 实现 `backend/providers.py` 时请自动解析加载该 `.env` 文件，切勿读取打印或提交明文。
2. **端口 8000 占用提醒**：旧版队友参考项目 `tunnel_agent/web.py` 之前曾在本机 `127.0.0.1:8000` 启动；新对话启动 `tunnelcrew` 后端前请先检查并释放 8000 端口（或确认旧进程已停止）。
2. **外部浏览器红线**：本机前端验收必须仅使用 `/Applications/ego lite.app`（`ego-browser` CLI），严禁启动 Chrome / Safari / Playwright / Puppeteer。
3. **严禁批量/递归删除**：不得执行 `rm -rf` / `rm -r` / 通配符删除；绝不修改父目录下 `tunnel_agent/`、`需要实现的目标/` 与 `隧道病害素材/`。

## 下一阶段（新对话直接从这里开始）

- **目标阶段**：`implementation`（沿 `CHG-20261130-tunnelcrew-v1-build` 继续完成阶段 1 收尾 → 阶段 2 → 阶段 3 → 阶段 4）
- **第一步任务**：依据 `docs/context-archive-20261130.md` 中已核验的 81 环官方表 2 台账生成 `data/datasets/{case1_cecs81.csv, case2_shanghai582.csv, case3_boundary_redline.csv}` 并编写运行 `tests/test_stage1_truth.py`。
