---
id: "CHG-20261130-tunnelcrew-v3-audit-redesign"
title: "TunnelCrew v3.0 对抗性审查修复、真多智能体与视觉精度升级及竞赛级工作台重构"
status: "completed"
risk_level: "L2"
owner: "TunnelCrew Engineering"
created: "2026-11-30"
approved_by: "user"
approved_at: "2026-11-30"
completed_at: "2026-11-30"
---

# Change：TunnelCrew v3.0 对抗性审查修复、真多智能体与视觉精度升级及竞赛级工作台重构

## 背景与证据

- 经第一性原理与红队对抗审查（见本会话归档 `audit_and_redesign_report.md`），v2.0 存在四类核心短板：
  1. **安全与闭环 P0 漏洞**：AST 沙箱放行 `pathlib` 导致 `pathlib.os.system` 逃逸与 `.env` 文件越界读取；macOS `RLIMIT_DATA` 不限制 `mmap`；分角色路由保存必报 `500`；6 处接口缺入参校验报 `500`；视觉确认未清除 `needs_confirm` 且运行前假确认导致运行时死锁；`AWAITING_VISION_CONFIRM` 缺少停止入口；回放态被 `ev.state` 覆写；`E-201` 跨数据集污染 81 环结果；3D 画布硬编码假病害框与伪造着色。
  2. **多 Agent 真实性短板**：`LLMAgentDriver` 直接将 174 行 `ref_code` 塞入 prompt 导致真实运行产出与模板 diff=0，且单次耗时 ~35s。
  3. **OpenCV 视觉分割精度短板**：60 张 TACK TTD 真值评测显示裂缝均值 IoU 7.27%、渗水 5.49%、泛碱 18.16%，且存在演示图读取 `hint_meta` 后门。
  4. **竞赛级视觉重心与引导不足**：顶栏 11 控件拥挤、左侧无字图标轨、底栏被右侧检查器截断、3D 全管红点无病灶层次、缺少步骤引导与多 Agent 协作 DAG 视觉高潮。

## 目标与验收标准

- [x] **P0 安全、闭环与零造假修复**：
  - 沙箱移除 `pathlib`，增加 `sys.addaudithook` 运行时钩子 + `psutil` 512MB RSS 监控，15 类逃逸/OOM 载荷 100% 拦截（`TOTAL ESCAPED: 0`）；
  - 修复分角色路由 `500`、6 处入参 `500`、`needs_confirm` 清零、视觉复核死锁、`AWAITING` 停止按钮、回放状态污染、`E-201` 本数据集原生量纲注入、`Ⅳ级 级` 重复字样、5 级区段误兜底、5.0.12 红线三端统一、脱机复算验证包（`offline_bundle.zip`）生成与按需打包下载、连续 3 轮无法修复演练入口（`E-MAX-ROUNDS`）；
  - 彻底删除 3D 硬编码假病害框与未诊断伪造着色，切算例立即重置旧态，主界面零内部技术字段/路径暴露（折叠至「审计详情」）。
- [x] **P2 真多智能体与视觉算法升级**：
  - 显式声明缺省估算透明化字段（`summary_estimated` / `summary_estimation_note`）至 `tunnel_sdk.py`、`calc_oracle.py` 与前端报告卡；
  - 彻底移除 `LLMAgentDriver.generate_code` 的 `ref_code` 抄答案模式：Coder 仅凭 `tunnel_sdk` 接口契约独立编写脚本，返工轮次基于 `prev_code + diffs + fix_instructions` 自主修复；Reporter 聚焦三方法分歧仲裁与养护排序并通过后置锁数校验；
  - 升级经典 OpenCV 分割管线（裂缝多尺度黑帽+2D Frangi Hessian 管状滤波+迟滞阈值、渗水大核背景光场校正+区域分割、泛碱中位数/MAD 亮区分割、剥落局部粗糙度与暗腔检测），规范化 LVLM `[0..1000]` 坐标映射，彻底移除 `hint_meta` 后门，60 张 TACK TTD 真值评测裂缝 IoU `7.27% → 41.80%`（5.75×）、渗水 `5.49% → 30.92%`（5.6×）、泛碱 `18.16% → 22.43%`。
- [x] **P1 竞赛级前端视觉重心与操作流程重构**：
  - 严格两列 Flex/Grid 分区彻底消灭底栏截断与 3D 标框腰斩（`1440×900` 与 `1280×800` 均 0 溢出 0 重叠 0 裁剪）；
  - 顶栏精简至 52px 4 组 + 4 步引导条 + 原生 `popover="auto"` + 动态主 CTA，取消左侧无字图标轨，升级为三标签工作区侧滑抽屉；
  - 上线 6 节点「多 Agent 实时协作 DAG 管线带」（含自愈闭环反馈横幅与异常环跳转）；
  - 升级 3D 医疗 CT 病灶反差色系、动态 120 环滑动视窗与 582 环底部缩略热力滑窗定位带；
  - 9 段报告渲染为纯 React 可点击 Markdown 排版视图（支持 `section:SR-ER` 与 `ring:N` 3D 聚焦）、第四级 `llm_calls` 审计账单与 5 类产物 `SHA-256`、`Px` 台账编号、历史软归档/筛选与「3 分钟答辩引导演示」4 幕剧本浮窗。

## 实际验证证据

- **后端全量自动化测试**：`.venv/bin/pytest -v tests/` → **15 passed, 0 failed（5.98s）**，涵盖 15 类沙箱逃逸与 700MB OOM 看门狗、0 个 HTTP 500 畸形入参、分角色路由字符串/对象双兼容、`E-201` 81 环量纲纠偏不串台（`TSI=3.01`）、`E-MAX-ROUNDS` 3 轮硬停、`HITL` `confirm/reject/reopen` 状态清零与 `offline_bundle.zip` 零 `PYTHONPATH` 解压独立执行零偏差通过。
- **真实大模型端到端实测（`deepseek-flash`）**：`case1_cecs81` `E-401` 真实运行 37.41s 完成 DELIVERED——第 1 轮注入银行家舍入错误→Reviewer LLM 归因→第 2 轮 Coder LLM 独立重写 181 行并暴露自身未限幅 1~5 的真实 Bug→Reviewer LLM 再次精准抓出→第 3 轮 Coder LLM 自主重写 194 行实现 91/91 零偏差通过→Reporter LLM 输出三体系仲裁→打包 `offline_bundle.zip`。
- **前端构建与真机验证**：`npx tsc --noEmit && npm run build` 0 错，产出新哈希资源 `dist/assets/index-KArpcU_y.js`（335.90 kB）与 `dist/assets/index-BeHCuexA.css`（40.47 kB）；在 `ego lite` 完成 `1440×900` 与 `1280×800` 双视口全态真机渲染验收与逐张截图人工复核，控制台 0 报错、0 横向溢出、0 底栏重叠、0 标框裁剪、0 可见黑名单词，`offline_bundle.zip` 下载 HTTP 200（23,634 bytes）。

## 范围外

- 严禁修改 `../tunnel_agent/`、`../需要实现的目标/`、`../隧道病害素材/`；
- 不新增外部重型权重下载（保持 `BaseDefectDetector` 插件接口可扩展）；
- 严禁批量/递归删除文件；真机验收仅使用 `ego lite`。

## 验证计划

- 后端全量测试：`.venv/bin/pytest -v tests/`（新增沙箱 17 项逃逸测试、接口畸形入参 0 个 500 测试、脱机复算包真执行测试、视觉 60 张 TACK TTD IoU 对比脚本、真实 LLM 独立编程与自愈端到端实测）。
- 前端与真机验收：`npx tsc --noEmit && npm run build` 0 错；重启 8000 服务后在 `ego lite` 下于 `1440×900` 与 `1280×800` 双视口实测封面页、默认态、81 环回放 DAG 动效、582 环切换与热力带、P06 视觉复核全链路、四级溯源可点击报告、弹窗、历史筛选与错误降级态，程序化验证控制台 0 报错、0 截断重叠、0 内部黑名单词。
