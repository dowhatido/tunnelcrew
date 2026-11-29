---
id: "CHG-20261130-tunnelcrew-v1-build"
title: "TunnelCrew v1.0 全栈确定性多智能体工作台实现"
status: "in_progress"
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

- [ ] **阶段 1（真相底座）**：完成 `T/CECS 788-2020` 版本化规则库校验（`E-001` 篡改拦截）、`tunnel_sdk.py`、`calc_oracle.py`、3 套黄金数据集（81 环官方表 2、582 环上海实测、红线边界集）及 `tests/test_stage1_truth.py` 全绿（对应 `验收-005` 至 `验收-008`、`验收-022`、`验收-023`）。
- [ ] **阶段 2（Harness 内核与接口）**：完成多供应商分角色路由（含回环 CSRF 防护、换址清旧 Key、零明文泄露）、视觉双引擎（LVLM + OpenCV + 人工复核门禁 `AWAITING_VISION_CONFIRM`）、纯 Python 13 状态机、AST 安全门禁与 20 秒 / 512MB 隔离沙箱、3 层确定性 Verifier、5 类故障注入演练（`E-104/E-201/E-301/E-401/E-001`）、SQLite WAL 五表审计、四产物打包及 13 个 FastAPI REST/SSE 端点（对应 `验收-001` 至 `验收-004`、`验收-009` 至 `验收-021`、`验收-024`、`验收-025`、`验收-030` 至 `验收-032`）。
- [ ] **阶段 3（全中文三维工作台与 1 屏封面页）**：按 `DESIGN.md` 与 `MOTION.md` 完成 React 18 + TypeScript + Tailwind + Lucide + Three.js 工作台与共用 3D 画布的 1 屏极简封面页，实现三维半剖/三维整环/二维国标图 C.0.13 展布图、SSE 四幕着色纠偏、视觉人工复核与四级溯源穿透（对应 `验收-026` 至 `验收-029`）。
- [ ] **阶段 4（联调与真机五态验收）**：释放旧 8000 端口服务，启动新后端，在 `ego lite` 真实浏览器下于 1440x900 与 1280x800 视口完成五态验证、可见文案零黑名单词审查、控制台零报错、同排 1px 对齐与渲染级交互断言。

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
- [ ] 阶段 1 收尾：按 `docs/context-archive-20261130.md` 生成 3 套黄金数据集 CSV 与 `tests/test_stage1_truth.py` 并运行全绿。
- [ ] 阶段 2：实现 `backend/{storage,providers,dataset_loader,vision,ast_sandbox,verifier,trace,agents,orchestrator,app}.py` 与 `tests/test_stage2_harness.py`，预置 2 条真实 81 环回放归档。
- [ ] 阶段 3：初始化并构建 `web/`（1 屏封面页 + 三栏工作台 + Three.js 3D / 2D 图 C.0.13 + 四级溯源 + 3 类按需弹窗），通过 `tsc --noEmit` 与 `npm run build`。
- [ ] 阶段 4：释放旧 8000 端口服务，启动新 FastAPI 服务，使用 `ego lite`（`ego-browser`）完成五态截图复核、可见文案审查与全量门禁检验。

## 验证计划

- 静态与文档门禁：`check_prd.py`、`check-design-foundation.cjs`、`check-motion-foundation.cjs`、`check_compliance.py`、`npx tsc --noEmit`、`npm run build`。
- 后端单元测试与集成测试：`.venv/bin/pytest -q tests/` 覆盖规则篡改 `E-001`、81 环与 582 环黄金基准、极危 `X5` 剥落、CSRF 403、密钥掩码与换址清 Key、AST 门禁 `E-301`、20 秒沙箱超时与环境变量剥离、并发 409 锁、5 类故障包、3 轮超限 `FAILED`、3 次连跑零差异、视觉 HITL 暂停确认与 OpenCV 降级、四产物白名单下载与离线回放。
- 真实浏览器验收：在 `ego lite` 下于 1440x900 与 1280x800 视口实测封面页进入、81 环回放、3D/2D 切换、等级筛选渲染变化、四级溯源穿透、视觉复核、弹窗与下载，执行控制台零报错、零重复 id、零黑名单词与 1px 对齐程序化断言。

## 验证证据

- 已完成文档门禁（2026-11-30 实测）：
  - `check_prd.py docs/PRD.md --format json`：返回 `status: "review-ready"`, `error: 0`, `warning: 0`。
  - `check-design-foundation.cjs --project-root . --json`：返回 `status: "ready"`。
  - `check-motion-foundation.cjs --project-root . --json`：返回 `status: "ready"`（`posture: "minimal"`）。
- 已完成演示素材完整性验证（2026-11-30 实测）：
  - Python 校验脚本输出：`ALL_VALID: 9 raw photos verified, 0 mask leaks, 6 segregated GT masks verified.`
- 已完成阶段 1 核心数学模块冒烟验证（2026-11-30 实测）：
  - `.venv/bin/python` 导入 `rules_loader / tunnel_sdk / calc_oracle` 实测输出：`SMOKE_OK: rules= cecs788_v1.0 r112= 5 tsi_582= 3.97 cc_582= Ⅰ [0.9333, 0.0667, 0.0, 0.0, 0.0] cc_extreme= Ⅴ`。
- 尚未验证（待新对话完成实现后补全回执）：阶段 1 完整单元测试、阶段 2 全套 Harness 与故障注入测试、阶段 3 前端构建、阶段 4 `ego lite` 真机五态验证与可见文案审查。

## 文档同步

- [x] Feature Spec：已更新 `docs/specs/index.md`、`DESIGN.md`、`MOTION.md`。
- [x] PRD：已更新 `docs/PRD.md` 至 v2.1 并同步 `docs/prd/product-prd.md`。
- [x] ADR/契约：已写入 `docs/changes/CHG-20261130-tunnelcrew-v1-build/design.md` 与 `docs/context-archive-20261130.md`。
- [x] project-status：已更新 `docs/project-status.md`。
- [ ] 完成阶段 4 后同步最终测试证据、版本号与 Change 状态至 `completed`。

## 剩余风险

- 阶段 1 黄金数据集、阶段 2 后端服务、阶段 3 前端与阶段 4 浏览器验收尚未在本次对话中完成，已由本 Change 合同与 `docs/HANDOFF.md` 移交新对话承接。
- 现场答辩可能缺乏实时多模态视觉 Key 或遭遇断网：架构上已设计 OpenCV 自动降级 + HITL 人工复核门禁以及预置真实 81 环 SQLite 离线回放兜底，需在阶段 2 与阶段 4 重点实测。
- 本机 8000 端口当前仍由旧版参照服务占用，新对话启动后端前需先释放。
