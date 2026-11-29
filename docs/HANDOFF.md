# TunnelCrew 跨对话开发交接文档（Handoff）

- **交接日期**：2026-11-30
- **下一次会话核心目标**：承接活跃 L2 变更 `CHG-20261130-tunnelcrew-v1-build`，按已批准的 PRD、设计宪法与治理规范，从**阶段 1 收尾**一路完成 **阶段 2（Harness/视觉/FastAPI）→ 阶段 3（全中文 3D 工作台 + 1 屏封面落地页）→ 阶段 4（全栈联调与 `ego lite` 真机五态验收）**。
- **项目根目录**：`/Users/qingchen/Downloads/隧检/tunnelcrew/`
- **Git 状态**：分支 `main`，基线 Commit `6f3b39c2707aaae9e587c431202db22f8b29c7f6`（36 个文件已提交，`.venv/` 与敏感运行数据已通过 `.gitignore` 隔离）

---

## 1. 权威事实源索引（请直接读取，勿重复猜测）

- **工程治理宪法与红线**：`AGENTS.md`
- **当前协作状态**：`docs/project-status.md`
- **活跃 L2 变更合同与技术方案**：
  - `docs/changes/CHG-20261130-tunnelcrew-v1-build/change.md`（状态 `in_progress`，批准人 `user`，批准日期 `2026-11-30`）
  - `docs/changes/CHG-20261130-tunnelcrew-v1-build/design.md`
- **工程级 PRD 全文（v2.1 已批准）**：`docs/PRD.md`（索引 `docs/prd/product-prd.md`、`docs/specs/index.md`）
- **视觉与动效设计宪法（双门禁均 `ready`）**：`DESIGN.md`（方向 A 浅色精密工程仪器台 + 1 屏极简封面落地页）、`MOTION.md`（`posture: minimal`）
- **首轮对话核验知识与 81 环表 2 原始台账存档**：`docs/context-archive-20261130.md`（已逐页核验并完整录入 `T/CECS 788-2020` 表 2 全部 `100~180` 环数据、所有规范勘误与旧版避坑清单）
- **演示素材清单**：`data/demo_photos/manifest.json`（`data/demo_photos/raw/` 9 张干净原图；`tests/eval_gt_masks/` 6 张离线评测真值 mask，推理期严禁读取）

---

## 2. 已完成与已验证基线（零返工直接续接）

1. **文档与治理门禁全绿**：
   - `check_compliance.py`（L2 / draft / `--require-core-docs`）：`PASS`（0 error / 0 warning）
   - `check_prd.py`：`review-ready`（0 error / 0 warning）
   - `check-design-foundation.cjs`：`status: "ready"`
   - `check-motion-foundation.cjs`：`status: "ready"`
2. **Python 环境与阶段 1 核心模块已落盘并冒烟通过**：
   - 虚拟环境 `.venv/` 已建立（`--system-site-packages` 继承系统 `cv2/PIL/numpy/openpyxl`，已安装 `fastapi uvicorn pydantic httpx python-multipart pytest`）。
   - 已实现 `backend/rules/cecs788_v1.json`、`backend/rules_loader.py`、`backend/tunnel_sdk.py`、`backend/calc_oracle.py`。
   - 冒烟实测通过：`SMOKE_OK: rules= cecs788_v1.0 r112= 5 tsi_582= 3.97 cc_582= Ⅰ [0.9333, 0.0667, 0.0, 0.0, 0.0] cc_extreme= Ⅴ`。

---

## 3. 新对话精确开工顺序（从这里直接接着做）

1. **阶段 1 收尾**：
   - 按 `docs/context-archive-20261130.md` 第三节的 81 环逐环表生成 `data/datasets/case1_cecs81.csv`，并生成 `case2_shanghai582.csv`（含 582 环汇总元数据）与 `case3_boundary_redline.csv`；
   - 编写并运行 `tests/test_stage1_truth.py`（断言 `E-001` 规则篡改拦截、81/81 环与 `100~109(3级) / 110~160(5级) / 161~180(3级)` 精确复现、582 环 `TSI=3.97` 与云-Copula 复现、极危 `X5` 剥落判高危）。
2. **阶段 2（Harness 内核、视觉与 FastAPI）**：
   - 依次实现 `backend/{storage,providers,dataset_loader,vision,ast_sandbox,verifier,trace,agents,orchestrator,app}.py`（严格对照 `docs/PRD.md` 13 个 REST/SSE 端点与 5 类故障注入演练包）；
   - **重要凭据位置**：用户已在项目根目录 `/Users/qingchen/Downloads/隧检/tunnelcrew/.env`（权限 `0600`，已 gitignore）配置了 `DEEPSEEK_API_KEY`、`DEEPSEEK_BASE_URL`、`DEEPSEEK_MODEL`；`backend/providers.py` 启动时必须自动读取项目根目录 `.env`（优先级：`系统环境变量 > 项目根目录 .env > data/.provider_secrets.json`），对外一律脱敏且沙箱子进程彻底剥离这些变量；
   - 首次启动空库自动预置 2 条真实跑通的 81 环归档（1 条正常全通 + 1 条 `E-401` 第 1 轮拦截 112/116 环 → 第 2 轮代码 Diff 修复）；
   - 编写并跑绿 `tests/test_stage2_harness.py`。
3. **阶段 3（全中文前端工作台 + 1 屏封面页）**：
   - 在 `web/` 搭建 React 18 + TypeScript + Vite + Tailwind CSS + Lucide + Three.js，严格遵循 `DESIGN.md`（方向 A）与 `MOTION.md`；
   - 确保 1 屏封面页与工作台共用同一个 Three.js 3D 隧道组件，全部按钮 100% 闭环后端接口与 PRD 逻辑，通过 `npx tsc --noEmit && npm run build`。
4. **阶段 4（联调与真机五态验收）**：
   - **先检查并释放本机 8000 端口**（上一会话中旧版 `../tunnel_agent/web.py` 曾监听 `127.0.0.1:8000`）；
   - 启动 `.venv/bin/uvicorn backend.app:app --host 127.0.0.1 --port 8000`；
   - 使用 **`ego lite`（`ego-browser`）** 于 `1440×900` 与 `1280×800` 视口完成五态验收、可见文案净洁审查、控制台 0 报错、1px 对齐与渲染级交互断言，完成后更新 `change.md`、`docs/project-status.md` 并通过 `governance.py change check` 最终门禁。

---

## 4. 新对话不可违反的硬红线

- 绝不修改父目录下的 `../tunnel_agent/`、`../需要实现的目标/`、`../隧道病害素材/`。
- 严禁使用 `rm -rf` / `rm -r` / 通配符批量删除文件。
- 外部浏览器验收**仅允许使用 `ego lite`（`ego-browser`）**，严禁调用 Chrome / Safari / Playwright / Puppeteer。
- 推理期严禁读取 `tests/eval_gt_masks/`；响应/日志/脚本严禁出现明文 API Key；前端严禁出现 Mock/原型/API/接口/字段/待核验/开发中/emoji/em-dash。

---

## 5. 推荐新对话按需加载的 Skills

- `vibe-coding-governance`：承接活跃 L2 Change `CHG-20261130-tunnelcrew-v1-build` 并在完工后执行 completion / final 门禁；
- `tdd`：用于阶段 1、阶段 2 后端算法与 Harness 故障注入包的测试驱动实现；
- `design-forge` 与 `design-pipeline`：用于阶段 3 前端界面工艺与交付前 `LAW.md` 门禁自检；
- `ego-browser`：用于阶段 4 在 `ego lite` 中完成真实浏览器交互验证与截图审查。

---

## 6. v1.0 全栈交付收口记录（2026-11-30 已完成）

- **交付状态**：`CHG-20261130-tunnelcrew-v1-build` 已全部完成并通过治理 `completion` 与 `final` 门禁（`status: completed`）。
- **已验证基线**：
  - 后端与黄金真值全量测试：`.venv/bin/pytest -q tests/` → `12 passed`（约 3.5 秒，覆盖 81 环/582 环/边界红线、5 类故障包、3 轮上限、CSRF/脱敏、AST/沙箱隔离、视觉 HITL、四产物与回放）。
  - `.env` DeepSeek 实网探活：`provider_id=deepseek`, `model=deepseek-flash`, `key_masked=sk-...5110`, `status=VERIFIED`, `latency_ms=903`。
  - 前端构建与门禁：`cd web && npx tsc --noEmit && npm run build` 0 错误，产物 `web/dist/assets/index-2wN3-ZJ0.js` / `index-BVzGUmBn.css`。
  - `ego lite` 双视口（`1440×900` / `1280×800`）五态实测全绿，控制台 0 报错，0 横向溢出，0 黑名单词。
- **日常启停与复测命令**：
  - 启动服务：`cd "/Users/qingchen/Downloads/隧检/tunnelcrew" && .venv/bin/uvicorn backend.app:app --host 127.0.0.1 --port 8000`
  - 健康检查：`curl -sS http://127.0.0.1:8000/api/health`
  - 后端全量复测：`cd "/Users/qingchen/Downloads/隧检/tunnelcrew" && .venv/bin/pytest -q tests/`
  - 前端重建：`cd "/Users/qingchen/Downloads/隧检/tunnelcrew/web" && npx tsc --noEmit && npm run build`
  - 桌面查看页面：`open -a "/Applications/ego lite.app" "http://127.0.0.1:8000/"`
