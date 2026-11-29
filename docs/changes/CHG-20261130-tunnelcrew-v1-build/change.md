---
id: "CHG-20261130-tunnelcrew-v1-build"
title: "TunnelCrew v1.0 全栈确定性多智能体工作台实现"
status: "completed"
risk_level: "L2"
owner: "TunnelCrew Engineering"
created: "2026-11-30"
approved_by: "user"
approved_at: "2026-11-30"
---

# Change：TunnelCrew v1.0 全栈确定性多智能体工作台实现

## 背景与证据

- 既有参照项目 `../tunnel_agent/` 经只读审计存在多项高危问题：明文密钥文件泄露、本地 Web 缺乏回环来源校验存在 CSRF 窃密风险、聊天上传触发运行期异常、云-Copula 漏算 `X5` 剥落且将超限极危值清零误判为健康、前端为割裂英文聊天套壳。
- 2026 年 *Nature Communications* 土木多智能体论文 DisasTeller 实证暴露了自由协作多 Agent 的误差级联、5 轮复现漂移、空间坐标盲猜偏差与黑盒不可追责痛点。
- 产品负责人已正式评审批准 `docs/PRD.md`（v2.1）、`DESIGN.md`（方向 A 浅色精密工程仪器台 + 1 屏极简工程封面入口）与 `MOTION.md`，授权在独立新建目录 `/Users/qingchen/Downloads/隧检/tunnelcrew/` 中完成全栈工程化实现。

## 目标与验收标准

- [x] **阶段 1（真相底座）**：完成 `T/CECS 788-2020` 版本化规则库校验（`E-001` 篡改拦截）、`tunnel_sdk.py`、`calc_oracle.py`、3 套黄金数据集（81 环官方表 2、582 环上海实测、红线边界集）及 `tests/test_stage1_truth.py` 全绿（对应 `验收-005` 至 `验收-008`、`验收-022`、`验收-023`）。
- [x] **阶段 2（Harness 内核与接口）**：完成多供应商分角色路由（含回环 CSRF 防护、换址清旧 Key、零明文泄露）、视觉双引擎（LVLM + OpenCV + 人工复核门禁 `AWAITING_VISION_CONFIRM`）、纯 Python 13 状态机、AST 安全门禁与 20 秒 / 512MB 隔离沙箱、3 层确定性 Verifier、5 类故障注入演练（`E-104/E-201/E-301/E-401/E-001`）、SQLite WAL 五表审计、四产物打包及 13 个 FastAPI REST/SSE 端点（对应 `验收-001` 至 `验收-004`、`验收-009` 至 `验收-021`、`验收-024`、`验收-025`、`验收-030` 至 `验收-032`）。
- [x] **阶段 3（全中文三维工作台与 1 屏封面页）**：按 `DESIGN.md` 与 `MOTION.md` 完成 React 18 + TypeScript + Tailwind + Lucide + Three.js 工作台与共用 3D 画布的 1 屏极简封面页，实现三维半剖/三维整环/二维国标图 C.0.13 展布图、SSE 四幕着色纠偏、视觉人工复核与四级溯源穿透（对应 `验收-026` 至 `验收-029`）。
- [x] **阶段 4（联调与真机五态验收）**：释放旧 8000 端口服务，启动新后端，在 `ego lite` 真实浏览器下于 1440x900 与 1280x800 视口完成五态验证、可见文案零黑名单词审查、控制台零报错、同排 1px 对齐与渲染级交互断言。

## 范围外

- 不修改或删除 `../tunnel_agent/`、`../需要实现的目标/`、`../隧道病害素材/` 等原始参考文件。
- 不实现林楠 4 级模糊综合评价（与 5 级国标体系不兼容，已由 `docs/PRD.md` 明确排除）。
- 不从零训练深度学习视觉分割权重，不接入开放互联网爬取式 RAG。
- 不做账号登录、多租户权限、移动端窄屏布局、多屏商业营销官网或重型外部 3D 模型下载。

## 不可破坏行为

- 数学舍入必须严格使用 `round_half_up`（4.5 进位至 5），严禁使用 Python 默认银行家舍入，确保官方 81 环第 112/116 环为 5 级且 5 级对策区段精确等于 110 至 160 环。
- 5.0.12 六类安全红线命中任意一条强制判定不低于 4 级，严禁降级；云-Copula 必须保留 `X5` 剥落与最差级尾端截断，严禁极危超限归零误判。
- 推理期严禁读取 `tests/eval_gt_masks/` 中任何真值标注文件；全链路响应、日志、数据库与脚本严禁出现明文 API Key。
- 仅使用 `ego lite` 执行真实浏览器验证；严禁批量/递归删除文件。

## 实施任务

- [x] 阶段 0：同步 `AGENTS.md`、`DESIGN.md`、`MOTION.md`、`docs/PRD.md`（v2.1）并通过全部文档门禁。
- [x] 素材整理：准备 `data/demo_photos/raw/` 9 张精选原图与 `manifest.json`，6 张真值 mask 隔离至 `tests/eval_gt_masks/`。
- [x] 环境与阶段 1 核心模块：建立 `.venv` 并实现 `backend/rules/cecs788_v1.json`、`backend/rules_loader.py`、`backend/tunnel_sdk.py`、`backend/calc_oracle.py`。
- [x] 阶段 1 收尾：按 `docs/context-archive-20261130.md` 生成 3 套黄金数据集 CSV 与 `tests/test_stage1_truth.py` 并运行全绿。
- [x] 阶段 2：实现 `backend/{storage,providers,dataset_loader,vision,ast_sandbox,verifier,trace,agents,orchestrator,app}.py` 与 `tests/test_stage2_harness.py`，预置 2 条真实 81 环回放归档。
- [x] 阶段 3：初始化并构建 `web/`（1 屏封面页 + 三栏工作台 + Three.js 3D / 2D 图 C.0.13 + 四级溯源 + 4 类按需弹窗），通过 `tsc --noEmit` 与 `npm run build`。
- [x] 阶段 4：释放旧 8000 端口服务，启动新 FastAPI 服务，使用 `ego lite`（`ego-browser`）完成五态截图复核、可见文案审查与全量门禁检验。

## 验证计划

- 静态与文档门禁：`check_prd.py`、`check-design-foundation.cjs`、`check-motion-foundation.cjs`、`check_compliance.py`、`npx tsc --noEmit`、`npm run build`。
- 后端单元测试与集成测试：`.venv/bin/pytest -q tests/` 覆盖规则篡改 `E-001`、81 环与 582 环黄金基准、极危 `X5` 剥落、CSRF 403、密钥掩码与换址清 Key、AST 门禁 `E-301`、20 秒沙箱超时与环境变量剥离、并发 409 锁、5 类故障包、3 轮超限 `FAILED`、3 次连跑零差异、视觉 HITL 暂停确认与 OpenCV 降级、四产物白名单下载与离线回放。
- 真实浏览器验收：在 `ego lite` 下于 1440x900 与 1280x800 视口实测封面页进入、81 环回放、3D/2D 切换、等级筛选渲染变化、四级溯源穿透、视觉复核、弹窗与下载，执行控制台零报错、零重复 id、零黑名单词与 1px 对齐程序化断言。

## 验证证据

- 已完成文档门禁（2026-11-30 实测）：
  - `check_prd.py docs/PRD.md --format json`：返回 `status: "review-ready"`, `error: 0`, `warning: 0`。
  - `check-design-foundation.cjs --project-root . --json`：返回 `status: "ready"`。
  - `check-motion-foundation.cjs --project-root . --json`：返回 `status: "ready"`（`posture: "minimal"`）。
- 已完成演示素材完整性与防作弊校验（2026-11-30 实测）：
  - Python 校验脚本输出：`ALL_VALID: 9 raw photos verified, 0 mask leaks, 6 segregated GT masks verified.`
  - `backend/vision.py` 静态审计确认对离线真值目录与真值文件名均 0 引用。
- 已完成后端与黄金真值全量测试（2026-11-30 实测）：
  - `.venv/bin/pytest -q tests/`：`12 passed, 1 warning`（含 `test_stage1_truth.py` 5 项黄金真值与规则校验 + `test_stage2_harness.py` 7 大套件，覆盖 81 环表 2 精确复现、582 环 TSI=3.97/云-Copula、边界与 5.0.12 红线、E-001 规则篡改、CSRF 403 与换址清 Key、AST 与沙箱隔离、5 类故障演练、3 轮硬截断与连跑 3 次一致性）；测试上传目录已隔离至临时路径，跑完后 `data/uploads/` 保持 0 残留文件。
  - `.env` DeepSeek 实网连通探活（脱敏输出）：`provider_id=deepseek`、`model=deepseek-flash`、`key_source=dotenv`、`key_masked=sk-...5110`、`ok=true`、`status=VERIFIED`、`latency_ms=903`。
- 已完成前端静态门禁与生产构建（2026-11-30 实测）：
  - `npx tsc --noEmit` 与 `npm run build` 均 0 错误通过，构建产物为 `web/dist/assets/index-2wN3-ZJ0.js` 与 `web/dist/assets/index-BVzGUmBn.css`。
  - 静态扫描确认可见正文黑名单词、emoji、em-dash 与重复 DOM `id` 均 0 命中，全站图标唯一来源 `lucide-react`，CSS 含 `[hidden]{display:none !important}` 与 `tabular-nums`。
- 已完成 `ego lite` 双视口（1440x900 与 1280x800）五态真机验收（2026-11-30 实测）：
  - 1 屏工程封面页 3D 半剖错缝盾构管片真实渲染，点击进入与 81 环官方基准回放均复用同一 3D 实例且无重建消失。
  - 三维半剖、三维整环、二维图 C.0.13 展布图切换顺畅无遮挡；5 级芯片筛选实测 SVG 渲染单元格由 503 降至 273（计数 43/81 环），重置筛选后恢复 503（81/81 环）。
  - 第 112 环四级溯源穿透准确展示算式、国标条款页码、`calc_agent.py` 行号与红绿代码差异；四类产物（`report.md`、`calc_agent.py`、`run.jsonl`、`verify_result.json`）均返回 HTTP 200。
  - `P06` 低照度无比例尺照片正确弹出视觉标注图与工程师人工复核卡（HITL）；代码红绿 Diff、双运行确定性对比、多供应商脱敏配置与国标规则条款 4 类按需弹窗全部验证通过；控制台 0 报错、0 横向溢出、首轮检出的 7 项缺陷已全部复验归零。
- 驻留服务健康确认（2026-11-30 实测）：
  - `http://127.0.0.1:8000/api/health` 返回 `ok: true, rules_version: "cecs788_v1.0", active_run_id: null, run_count: 2`（含 2 条预置 81 环真实归档）。

## 文档同步

- [x] Feature Spec：已更新 `docs/specs/index.md`、`DESIGN.md`、`MOTION.md`。
- [x] PRD：已更新 `docs/PRD.md` 至 v2.1 并同步 `docs/prd/product-prd.md`。
- [x] ADR/契约：已写入 `docs/changes/CHG-20261130-tunnelcrew-v1-build/design.md` 与 `docs/context-archive-20261130.md`。
- [x] project-status：已更新 `docs/project-status.md`、`docs/HANDOFF.md`、`AGENTS.md` 与 `docs/changes/index.md`。
- [x] 完成阶段 4 后同步最终测试证据、版本号与 Change 状态至 `completed`。

## 剩余风险

- 现场答辩如遇断网或外部多模态模型不可用，系统已预置 2 条真实 81 环 SQLite 归档（正常全通与 `E-401` 纠偏自愈）支持 10 秒内切换离线回放，且视觉引擎自动降级为 OpenCV 几何分割与人工复核门禁。
- 后续若接入新版本国标或专用视觉分割模型权重，需严格遵循 `BaseDefectDetector` 插件接口与 `rules_loader.py` 强校验门禁，并新开对应 Change 合同登记测试证据。
