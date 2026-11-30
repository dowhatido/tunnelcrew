# TunnelCrew 项目当前状态（Project Status）

- **最后更新**：2026-11-30
- **当前阶段**：`completed`（TunnelCrew v3.1 档位 1：论文级算法成果可视化、3 轮确定性稳定性压测、高可用模型网关容灾与取消瞬断全栈交付并通过 `ego lite` 双视口验收）
- **最近 Change**：`CHG-20261130-tunnelcrew-v31-tier1-paper-gateway`（风险等级 `L2`，状态 `completed`）
- **唯一工作目录**：`/Users/qingchen/Downloads/隧检/tunnelcrew/`
- **本地服务地址**：`http://127.0.0.1:8000/`（8000 端口 `uvicorn backend.app:app` 驻留运行中，托管最新 `web/dist/` 构建产物 `index-B93KZqWO.js` / `index-CXZ3hPPn.css`）

## 已交付里程碑

1. **阶段 1 · 真相底座与黄金算例（全绿）**：
   - `backend/rules/cecs788_v1.json`、`backend/rules_loader.py`、`backend/tunnel_sdk.py`、`backend/calc_oracle.py` 完整落地并严格复现 81 环（`110~160 环` 5 级大修、`TSI = 3.01`）与上海地铁 582 环（`TSI = 3.97`、云-Copula `Ⅳ 级`）。
2. **阶段 2 & v3.0 安全/闭环/真多智能体/视觉精度全面升级（全绿）**：
   - **多层防逃逸沙箱**：AST 移除 `pathlib` 放行并封锁模块逃逸属性与动态 `open`，运行时注入 `sys.addaudithook` 钩子 + 父进程 `psutil` 512MB RSS 看门狗 + `stderr` 路径脱敏，15 类逃逸/OOM 载荷 100% 拦截。
   - **零 500 闭环修复**：修复分角色路由保存 `500`、6 处接口畸形入参 `500`、`needs_confirm` 清零与 `reopen` 闭环、`E-201` 本数据集原生量纲纠偏不串台、`E-MAX-ROUNDS` 3 轮硬停演练，并上线零 `PYTHONPATH` 独立脱机复算验证包 `offline_bundle.zip`（含历史归档按需打包）。
   - **真多智能体自主编程与仲裁**：彻底移除 `Coder` 抄 `ref_code` 模式；实网 `deepseek-flash` 端到端实测 `E-401`（37.41s）完整经历第 1 轮注入→Reviewer LLM 归因→第 2 轮 Coder LLM 独立重写暴露真实未限幅 Bug→Reviewer LLM 再次抓出→第 3 轮 Coder LLM 自主重写 194 行实现 91/91 零偏差交付 + Reporter LLM 三体系仲裁。
   - **OpenCV 视觉分割精度跃升**：移除全部 `hint_meta` 后门，升级多尺度黑帽+2D Frangi Hessian 裂缝管状滤波、大核光场校正渗水分割与 MAD 泛碱分割；60 张 TACK TTD 真值离线评测裂缝 Mean IoU 从 `7.27%` 提升至 `41.80%`（5.75×），渗水从 `5.49%` 提升至 `30.92%`（5.6×），泛碱从 `18.16%` 提升至 `22.43%`。
   - **后端全量测试**：`.venv/bin/pytest -v tests/` 全部 **15/15 通过（5.98s）**。
3. **v3.0 竞赛级视觉重心与引导式工作台重构（全绿）**：
   - 严格两列 Flex/Grid 布局彻底消除底栏重叠与 3D 标框截断；顶栏精简为 52px 4 组 + 4 步引导条 + 原生 `popover="auto"` + 动态主 CTA；取消左侧无字图标轨改为三标签侧滑工作区抽屉；上线 6 节点多智能体实时协作 DAG 管线带、医疗 CT 反差 3D 点云、582 环动态 120 环滑动视窗与热力定位带、可点击 Markdown 9 段报告、第四级 `llm_calls` 账单与 `SHA-256`、`offline_bundle.zip` 下载及「3 分钟答辩引导演示」4 幕浮窗。
   - 前端构建产出新哈希资产 `dist/assets/index-KArpcU_y.js`（335.90 kB）与 `dist/assets/index-BeHCuexA.css`（40.47 kB）。
4. **`ego lite` 双视口（`1440×900` 与 `1280×800`）全态真机验收（100% PASS）**：
   - 逐张截图复核封面页（1440×900 激光隧道清晰无假框）、81 环交付态与 E-401 回放 DAG、源码红绿差异弹窗、三体系对比与 Markdown 9 段可点击报告（`offline_bundle.zip` HTTP 200 / 23,634 bytes）、582 环切算例清旧态 + 热力滑窗跳转第 480 环 + 二维展布图、P06 视觉测量与诚实预挂载态、多供应商分角色路由保存提示、3 分钟答辩引导卡及 `1280×800` 紧凑视口；全程控制台 0 报错、0 横向溢出、0 底栏重叠、0 标框裁剪、0 可见黑名单词。
5. **v3.1 档位 1 · 论文硬货可视化、3 轮稳定性压测与高可用模型网关（全绿）**：
   - **高可用模型网关（`backend/providers.py` + `agents.py` + `orchestrator.py`）**：主备自动故障转移链（`fallback_order`）、连续 3 次可恢复故障触发 60 秒熔断冷却（Circuit Breaker）、单次运行令牌预算护栏（`token_budget_per_run`，默认 60000）、按 `run_id` 复用的 `httpx.Client` 连接池与 `<300ms` 取消穿透，并修复多供应商弹窗状态徽章映射（`VERIFIED → 已连通`、`DEGRADED → 异常降级`、熔断倒计时与手动解除）。
   - **论文深度可视化与压测闭环**：启动幂等补齐 **上海地铁 582 环预置归档**（修复答辩第 3 幕 ID 为 `case2_shanghai582`）；新增 `POST /api/methods/tsi-pls-refit` 与 `POST /api/runs/stability-benchmark`；前端落地 `PaperMetricsPanel`（**云-Copula 五维分布 + `X1~X5` + `Θ` + 冲突度 `K`** 与 **TSI `3.97 vs 2.43` 量纲勘误 + 第 41 组在线 PLS 动态重拟合**）及 `StabilityBenchmarkModal`（3 轮 100% 比特级一致对比 *Nature Communications* 2026 DisasTeller）。
   - **验证结果**：`.venv/bin/pytest -q tests/` **16/16 通过（7.49s）**；前端新产物 `index-B93KZqWO.js`（354.42 kB）与 `index-CXZ3hPPn.css`（41.23 kB）；`ego lite` `1440×900` 与 `1280×800` 双视口实测 0 报错、0 溢出、0 黑名单词。

## 持续遵守的工程红线

1. **凭据与安全隔离**：根目录 `.env`（权限 `0600`）已被 `.gitignore` 严格忽略，严禁读取打印或提交明文；子进程沙箱彻底剥离全部宿主机环境变量密钥并叠加 `sys.addaudithook` 限制。
2. **外部浏览器红线**：后续真实页面验证仅使用 `/Applications/ego lite.app`（`ego-browser` CLI），严禁唤起其他外部浏览器。
3. **文件与只读保护红线**：严禁修改 `../tunnel_agent/`、`../需要实现的目标/`、`../隧道病害素材/`；严禁执行 `rm -rf` / `rm -r` / 通配符删除。
