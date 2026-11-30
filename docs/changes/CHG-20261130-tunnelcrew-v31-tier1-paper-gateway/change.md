---
id: "CHG-20261130-tunnelcrew-v31-tier1-paper-gateway"
title: "TunnelCrew v3.1 档位 1：论文硬货可视化（PLS 重拟合与云-Copula 五维融合）、3 轮稳定性压测、高可用模型网关与取消瞬断"
status: "completed"
risk_level: "L2"
owner: "TunnelCrew Engineering"
created: "2026-11-30"
approved_by: "user"
approved_at: "2026-11-30"
---

# Change：TunnelCrew v3.1 档位 1（论文成果可视化 + 高可用模型网关 + 取消瞬断）

## 背景与目标

基于用户明确拍板的「档位 1」升级方案，将后端已计算但未充分呈现的论文级科研成果全面点亮至前端，并补齐模型网关高可用与取消信号全链路穿透：

1. **模型网关高可用与安全护栏（[backend/providers.py](file:///Users/qingchen/Downloads/隧检/tunnelcrew/backend/providers.py)）**：
   - 主备供应商自动故障转移链（`fallback_order`）：主力遇到 429/5xx/超时/断网或熔断时自动切至已配置备用供应商并全程写入 `llm_calls` 审计；
   - 熔断器（Circuit Breaker）：连续 3 次可恢复故障自动冷却 60 秒并跳过，探活或调用成功复位；
   - 单次运行令牌预算护栏（`token_budget_per_run`，默认 60000，超限拒绝继续烧费）；
   - 按 `run_id` 复用 `httpx.Client` 长连接池 + 取消信号 `cancel_event` 穿透中断活跃请求（`< 300ms` 瞬断）；
   - 修复前端多供应商弹窗状态徽章映射（`VERIFIED → 已连通`、`DEGRADED → 异常/降级`、熔断倒计时显示）。
2. **论文硬货接口与前端双可视化面板**：
   - 启动幂等补齐 **上海地铁 582 环预置归档**（`case2_shanghai582`，带 `TSI=3.97`、`PLS R²=0.841`、云-Copula `Ⅰ 级 [0.9333, 0.0667]`），答辩第 3 幕一键点亮全场；
   - 新增 `POST /api/methods/tsi-pls-refit`：支持用户输入当前区间实测 TSR 作为第 41 组，实时执行 NIPALS PLS1 回归重拟合，对比 40 组 vs 41 组系数变化量与 `3.97 vs 2.43` 量纲勘误警示；
   - 新增前端 [PaperMetricsPanel.tsx](file:///Users/qingchen/Downloads/隧检/tunnelcrew/web/src/components/PaperMetricsPanel.tsx)：可视化 **云-Copula 五维二级维度融合分布 + 不确定度 Θ + 证据冲突度 K** 与 **TSI 动态 PLS 40/41 组交互重拟合卡**；
   - 新增 `POST /api/runs/stability-benchmark` 与前端「一键 3 轮确定性稳定性压测」弹窗，对标 *Nature Communications* 2026（DisasTeller）温度悖论实测数据。

## 验收标准

- 后端 `pytest -v tests/` 全绿（新增高可用故障转移、熔断器、Token 预算拦截、取消瞬断、582 环预置、PLS 41 组重拟合与 3 轮稳定性压测回归测试）；
- 前端 `npx tsc --noEmit && npm run build` 0 错，产出新哈希产物；
- `ego lite` 在 `1440×900` 与 `1280×800` 双视口实测新面板、PLS 41 组交互重拟合、3 轮稳定性压测、高可用网关弹窗及 582 环预置一键切换，控制台 0 报错、0 溢出、0 黑名单词。

## 验收与实测证据（2026-11-30）

1. **后端自动化测试**：`.venv/bin/pytest -q tests/` 全部 **16/16 通过（7.49s）**，覆盖主备自动故障转移（fallback_order）、3 次失败 60s 熔断跳过与恢复、单次运行 Token 预算拦截（`budget_exceeded`）、`<300ms` 取消穿透、3 套预置归档（含上海地铁 582 环）幂等补齐、`POST /api/methods/tsi-pls-refit` 40→41 组重拟合及 `POST /api/runs/stability-benchmark` 3 轮比特级一致验证。
2. **前端构建与文案净洁度**：`npx tsc --noEmit && npm run build` 0 错，产出新哈希资产 `dist/assets/index-B93KZqWO.js`（354.42 kB）与 `dist/assets/index-CXZ3hPPn.css`（41.23 kB）；静态扫描与新生成报告实机 DOM 检索均为 0 黑名单词。
3. **`ego lite` 双视口真机验收（`1440×900` & `1280×800`）**：
   - 修复了答辩引导第 3 幕数据集 ID（`case2_sh582 → case2_shanghai582`）并实测一键点亮上海地铁 582 环预置归档；
   - 云-Copula 五维面板精确渲染 `Ⅰ 级 93.3% / Ⅱ 级 6.7%`、`K = 0.0680` 与 `X1~X5` 含 `Θ` 不确定度；
   - TSI 动态 PLS 面板精确渲染 `20.31 mm → 3.2758 ‰D`（`3.97 vs 2.43`）量纲勘误对照，并实测输入 `4.15` 在线重拟合 `40→41 组 · R² 0.8410→0.8420`；
   - 一键 3 轮确定性稳定性压测弹窗 `0.35s` 完成并展示 `100% 比特级一致 / 逐环最大偏差 0 项` 与 *Nature Communications (2026) · DisasTeller* 对照；
   - 多供应商弹窗 DeepSeek 正确显示绿色 `已连通` 徽章，勾选 `1. 本地 Ollama` 备选切换与 `60000` 令牌预算保存即生效；
   - `1440×900` 与 `1280×800` 全程控制台 0 报错、0 横向溢出、0 区域重叠。
