# 技术设计：TunnelCrew v1.0 全栈确定性多智能体工作台实现

## 已确认目标与约束

- 关联 Change：`CHG-20261130-tunnelcrew-v1-build`（L2，已批准）。
- 产品与视觉唯一事实源：`docs/PRD.md`（v2.1）、`DESIGN.md`（方向 A 浅色精密工程仪器台 + 1 屏极简封面入口）、`MOTION.md`（minimal 动效契约）、`AGENTS.md`。
- 核心工程约束：纯 Python 确定性状态机 Harness（不引入 CrewAI / LangChain）、三方法 5 级兼容体系（`T/CECS 788-2020` / `TSI` / `云-Copula`）、React 18 + TypeScript + Tailwind + Lucide + Three.js 前端由 FastAPI 静态托管、单文件 SQLite WAL 审计落库、仅监听 `127.0.0.1:8000`。

## 影响范围

- 新建后端目录 `backend/`：`rules/cecs788_v1.json`、`rules_loader.py`、`tunnel_sdk.py`、`calc_oracle.py`（已落盘）以及待建的 `storage.py`、`providers.py`、`dataset_loader.py`、`vision.py`、`ast_sandbox.py`、`verifier.py`、`trace.py`、`agents.py`、`orchestrator.py`、`app.py`。
- 新建数据目录 `data/`：`demo_photos/`（已就绪）、`datasets/`（3 套黄金算例）、运行期动态生成的 `runs.db` / `runs/` / `vision_out/`（均已加入 `.gitignore`）。
- 新建前端目录 `web/`：Vite + React 18 + TypeScript + Tailwind CSS + Lucide + Three.js 单页应用（含 1 屏封面入口组件与工作台组件）。
- 新建测试目录 `tests/`：`eval_gt_masks/`（已隔离）、`test_stage1_truth.py`、`test_stage2_harness.py`。
- 零影响区域：父目录 `../tunnel_agent/` 与原始资料完全只读不触碰。

## 方案与数据流

1. **输入与规则校验流**：启动时 `rules_loader.py` 强校验 `cecs788_v1.json`（不合法直接 `E-001` 拒绝）；用户选择 3 套黄金算例或上传 CSV/XLSX 后，`dataset_loader.py` 校验字段、区分 0 与缺失、执行 `mm` 与 `‰D` 物理量纲守卫并生成 `input_sha256`。
2. **视觉双引擎与人工复核流**：用户加载演示图或上传照片后，`vision.py` 经 `BaseDefectDetector` 调用多模态视觉模型 + OpenCV ROI 分割与距离变换骨架测宽生成标注图；若置信度低于 0.75、缺少 `mm_per_pixel`、命中 5.0.12 红线或处于纯文本降级模式，编排器将任务挂起至 `AWAITING_VISION_CONFIRM`，等待人工确认/修正/驳回后再推入台账。
3. **确定性编排与三层验算闭环**：`orchestrator.py` 持有进程级单任务锁与 13 状态机：Planner 输出不超过 4 步的 JSON 计划，Coder 生成带 `# @rule[条款ID]` 锚点的 80 至 150 行 `calc_agent.py`，经 `ast_sandbox.py` 静态白名单门禁与 20 秒 / 512MB 净化环境子进程执行，再由 `verifier.py` 依次执行 Schema、不变量与 `calc_oracle.py` 逐项对拍；若失败则唤醒隐藏轮次的 Reviewer 归因，在最多 3 轮内退回修复并生成红绿 unified diff，超限收敛至 `FAILED`。
4. **锁数报告与四向联动前端**：验算通过后 Reporter 产出国标 6.4.3 九段式中文报告并经确定性后置锁数核验，四产物写盘算 `sha256` 存入 SQLite；前端通过统一 8 字段 SSE 事件流实时驱动 3D 错缝管片四幕着色纠偏，并支持 3D/2D 展布图、报告数字、国标条文与 `calc_agent.py` 行号的四级溯源联动。

## 数据模型与契约

- **SQLite WAL 五张只追加表（`data/runs.db`）**：`runs`（含 `id, input_sha256, rules_version, status, rounds, fault_mode, started_at, ended_at, is_archived`）、`events`（8 字段 SSE 审计流）、`llm_calls`（供应商/模型/Token/延迟/错误码/脱敏摘要）、`code_revisions`（各轮源码/锚点/AST 结果/unified diff/沙箱耗时）、`artifacts`（四产物路径与 `sha256`）。
- **核心 REST 与 SSE 接口**：严格遵循 `docs/PRD.md` 定义的 13 个标准端点（`/api/providers`, `/api/providers/probe`, `/api/rules`, `/api/datasets`, `/api/vision/analyze`, `/api/runs`, `/api/runs/{id}/confirm-vision`, `/api/runs/{id}/cancel`, `/api/runs/{id}/events`, `/api/runs/{id}/trace`, `/api/runs/{id}/diff`, `/api/runs/{id}/artifacts/{name}`, `/api/runs/{id}/replay`）以及演示照片只读辅助端点（`/api/demo-photos`, `/api/demo-photos/raw/{name}`, `/api/vision/annotated/{name}`）。

## 安全、权限与隐私

- 服务端仅绑定本机回环 `127.0.0.1`，所有写请求中间件强校验 `Host` 与 `Origin` 为回环地址，外部来源直接返回 HTTP 403 防 CSRF。
- API Key 读取优先级为环境变量高于 `0600` 权限本地文件 `data/.provider_secrets.json`（已 `.gitignore`），所有响应、日志、数据库仅返回脱敏掩码；修改 `base_url` 强制清空旧 Key 防止密钥外泄。
- 沙箱子进程以 `python3 -I` 启动并剥离全部宿主机环境变量密钥；AST 门禁白名单仅允许纯计算模块与 `tunnel_sdk`，拦截任意文件越界、网络或子进程调用。
- 下载端点严格限定 4 个白名单文件名并附加 `X-Content-Type-Options: nosniff`；推理模块严禁读取 `tests/eval_gt_masks/`。

## 方案对比与取舍

- **纯 Python 状态机 Harness 对比 CrewAI/LangChain**：选择纯 Python 状态机，原因在于竞赛与工程审计算力要求 100% 确定性流转、精确 3 轮硬上限与零黑盒隐藏重试，开发与排障成本更低。
- **Three.js `InstancedMesh` 程序化建模对比外部 `.glb` 模型**：选择程序化生成错缝 6 块管片，原因在于可按任意环数动态实例化、按单环单块精准实时变色且零外部重资产加载延迟。
- **1 屏封面页与工作台共用 3D 画布对比独立多页官网**：选择共用同一个 Three.js 画布实例的 1 屏封面层，既满足答辩开场海报质感又避免页面切换销毁重建与工期膨胀。

## 性能、可靠性与可观测性

- 单步模型请求超时上限 25 秒（瞬时 429/5xx/超时最多重试 1 次），沙箱执行硬超时 20 秒，单次运行总墙钟上限 120 秒（人工复核期间暂停计时）。
- 3D 场景采用实例化渲染确保 1 至 200 环稳跑 60fps；中端设备连续低于 50fps 自动退化为离散颜色切换；无 WebGL 上下文时无报错自动降级至二维国标图 C.0.13 展布图。
- 服务端启动自动预置 2 条真实跑通的 81 环 SQLite 归档（含正常全通与 `E-401` 纠偏自愈），保障现场断网 10 秒内切入离线回放模式。

## 发布、迁移、回滚与恢复

- 本项目为本地单机工程化应用，通过 `.venv/bin/uvicorn backend.app:app --host 127.0.0.1 --port 8000` 启动并托管 `web/dist/`。
- 数据库采用启动自动幂等建表，无破坏性在线迁移；服务异常重启时自动将未收敛的运行中记录标记为 `FAILED（服务中断）` 并释放单任务互斥锁。
- 依托仓库内独立 Git 历史进行版本回滚，每次重要里程碑按原子 Commit 提交。

## 未决事项

- 无阻塞性设计未决事项；用户在实际联调阶段只需在工作台「模型配置」弹窗填入自选供应商密钥（如 DeepSeek / 阿里云百炼 / 智谱 / Ollama）即可进行外部大模型实测，未填密钥时可直接通过预置归档完整体验离线回放与视觉 OpenCV 降级链路。
