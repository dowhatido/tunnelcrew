# TunnelCrew 项目工程治理与 Agent 协作约束（AGENTS.md）

> 本文档为 `/Users/qingchen/Downloads/隧检/tunnelcrew/` 唯一工程治理宪法，适用于所有参与本项目的 Coding Agent 与人类协作者。任何架构、接口、规则或验收口径变动后，必须同步更新本文档与 `docs/PRD.md`，并主动提醒项目负责人。

---

## 1. 项目定位与目录边界红线

- **项目目标**：构建工程级、全中文、多智能体盾构隧道健康诊断与三维数字孪生工作台 **TunnelCrew**，交付可复现、可验算、可溯源的工程健康评估体系。
- **唯一工作目录**：`/Users/qingchen/Downloads/隧检/tunnelcrew/`。
- **只读保护红线（严禁修改、移动或删除）**：
  - `/Users/qingchen/Downloads/隧检/tunnel_agent/`（队友旧版代码，仅作只读参考）
  - `/Users/qingchen/Downloads/隧检/需要实现的目标20261024.rar` 与 `/Users/qingchen/Downloads/隧检/需要实现的目标/`（原始规范与论文）
  - `/Users/qingchen/Downloads/隧检/隧道病害素材/`（原始 100 张 TACK TTD 素材与 mask）
  - `/Users/qingchen/Downloads/隧检/03-PRD-TunnelCrew(1).docx` 与 `/Users/qingchen/Downloads/隧检/NC-Civil-marked by Zhao.pdf`
- **约定工程目录结构**：
  - `docs/PRD.md`：工程级产品需求说明书（唯一需求事实源）
  - `DESIGN.md`：视觉与交互设计宪法（`design-forge` + `design-pipeline` 双校验通过）
  - `MOTION.md`：动效契约与降级规范（`design-pipeline` 校验通过）
  - `AGENTS.md`：本工程治理规范
  - `backend/`：纯 Python 确定性状态机 Harness、FastAPI 服务、SSE 事件流、多供应商路由、`tunnel_sdk`、`calc_oracle.py`、AST/沙箱执行器、OpenCV 视觉测量模块、版本化规范库 `rules/`
  - `web/`：React 18 + TypeScript + Vite + Tailwind CSS + Lucide + Three.js 单页工作台，构建产物由 FastAPI 静态托管
  - `data/`：`demo_photos/`（精选干净演示照片与元数据）、`datasets/`（内置黄金算例）、`runs.db`（单文件 SQLite WAL 审计与回放库）
  - `tests/`：单元、集成、5 类故障注入、3 次连跑一致性与离线视觉真值评测（`tests/eval_gt_masks/`）

---

## 2. 领域数学与国标规范红线（零容忍）

任何算法实现（包括 `tunnel_sdk`、`calc_oracle.py` 与动态生成的 `calc_agent.py`）必须严格遵守以下经过逐页核验的工程公式与勘误：

1. **`T/CECS 788-2020` 官方 81 环黄金基准（条文说明表 2，第 `100~180` 环）**：
   - 必须按单病害实例逐条累加 `wi`，绝不得按同类病害先合并再扣分。
   - 环健康度分级与综合分取整**必须使用数学四舍五入（Round Half Up，如 `Decimal.quantize(..., ROUND_HALF_UP)`）**，**严禁使用 Python 内置银行家舍入 `round()`**（Python `round(4.5) == 4` 会直接导致第 `112`、`116` 环错判；正确结果必须为 `4 + 0.5 = 4.5 -> 5`）。
   - 官方 81 环对策区段合并结果必须精确复现：**5 级对策区段 `110~160 环`**、**3 级区段 `100~109 环` 与 `161~180 环`**。
2. **规范与论文勘误强制内置**：
   - `T/CECS 788-2020` 表 B.0.9 印刷勘误：5 级条件修正为 `ec >= 7`、`ep >= 6`（不得沿用原文误印上限 `<8` 导致极值落空）。
   - 渗漏水滴速分级（表 4.3.1）：线漏阈值为 **`> 300 滴/min`**（非 OCR 误读的 `30`）。
   - `TSI`（Li et al., *TUST* 2017）收敛输入单位统一换算为 **`‰D`**（上海地铁标准内径 `D = 6200 mm`，20.31 mm 对应 `3.276 ‰D`，582 环案例真实 `TSI = 3.97`，不得直接带入 `mm` 得错误值 `2.43`）。
   - 云-Copula（赵帅博士论文第 4 章）：必须完整纳入 `X5`（剥落面积）且保留超限极值不得丢弃；正态云熵值 `En = 0.0333`（修正论文表 4.8/4.10 的 10 倍笔误 `0.333`）。
   - `T/CECS 788-2020` 第 `5.0.12` 条六类结构安全红线命中任意一条时，**强制判定为 4 级（不可通过综合加权降级）**。
   - **评价体系范围锁定**：严格采用上述三大 5 级兼容评价体系（`T/CECS 788-2020`、`TSI`、`云-Copula-证据理论`），按 `docs/PRD.md` 明确不做 4 级模糊综合评价。

---

## 3. 多智能体 Harness、安全与防作弊铁律

1. **凭据与接口安全**：
   - 严禁在代码、配置文件、测试文件、日志、SQLite 或前端响应中硬编码、打印或明文回传任何 API Key。
   - **本地 `.env` 自动加载约定**：项目根目录 `/Users/qingchen/Downloads/隧检/tunnelcrew/.env`（权限 `0600`，已被 `.gitignore` 严格忽略）已由用户存放 `DEEPSEEK_API_KEY`、`DEEPSEEK_BASE_URL`、`DEEPSEEK_MODEL`；`backend/providers.py` 启动时必须自动读取该 `.env` 文件（优先级：`系统环境变量 > 项目根目录 .env > data/.provider_secrets.json`），且子进程沙箱仍必须彻底剥离这些环境变量，禁止向沙箱透传。
   - `/api/providers` 等配置与探活接口必须强校验本机回环 `Host` 与 `Origin`（防 CSRF 窃取 Key）；当用户修改某供应商的 `base_url` 时，强制清空旧 Key 并要求重新输入，禁止将旧 Key 发往新地址。
   - **模型网关高可用与成本护栏（v3.1）**：`backend/providers.py` 统一管理主备故障转移链（`fallback_order`）、连续 3 次可恢复故障触发 60 秒熔断冷却（Circuit Breaker）、单次运行令牌预算护栏（`token_budget_per_run`，默认 60000）、按 `run_id` 复用的 `httpx.Client` 长连接池以及 `cancel_event` `<300ms` 取消穿透，所有故障切换、熔断与预算拦截均完整写入 `llm_calls` 审计表。
2. **确定性状态机与独立验算**：
   - 编排层采用纯 Python 确定性状态机，所有状态跃迁单点收口并持久化至 SQLite WAL（`runs / events / llm_calls / code_revisions / artifacts` 五表），禁止覆盖历史 `run_id`。
   - Coder 仅基于 `tunnel_sdk` 接口契约与 `input.json`/`rules.json` 模式独立编写包含 `# @rule[条款ID]` 锚点的 `calc_agent.py`（严禁将参考脚本塞入 Prompt 抄写）；执行前必过 AST 静态安全门禁（已移除 `pathlib` 放行并封锁 `collections._sys`/`re.sys` 等模块逃逸属性与动态 `open`），在叠加 `sys.addaudithook` 运行时审计钩子、`20s` 超时、`psutil` 512MB RSS 内存看门狗与净化环境变量的独立子进程沙箱中运行，随后经独立确定性 `calc_oracle.py` 执行 3 层对拍校验，并打包含 `tunnel_sdk.py` 的零依赖 `offline_bundle.zip` 脱机复算验证包。
   - 超过 3 轮仍未收敛必须显式进入 `FAILED` 终态并生成失败诊断报告，严禁静默降级或捏造通过结论；支持 `E-MAX-ROUNDS` 公开演练模式验证 3 轮硬停机制。
3. **视觉识别防作弊与人机协同（HITL）**：
   - **严禁作弊**：推理管道（Vision Agent + OpenCV）**绝对禁止**读取、探测或索引 `*_mask.png`、`tests/eval_gt_masks/` 或演示照片元数据 `hint_meta`（`defect_category`/`hitl_expected`）；`eval_gt_masks/` 仅限离线准确度评测脚本只读使用。
   - 经典 OpenCV 零训练分割管线采用裂缝多尺度黑帽+2D Frangi Hessian 管状滤波、渗水背景光场校正+区域分割、泛碱中位数/MAD 亮区分割与剥落局部粗糙度检测，并规范化 LVLM `[0..1000]` 归一化坐标。
   - 只要视觉结果满足以下任一条件：`confidence < 0.75`、缺少物理标定比例尺 `mm_per_pixel`、或命中 `T/CECS 788` 第 `5.0.12` 条红线，系统必须挂起进入 `AWAITING_VISION_CONFIRM`，等待人工确认/修正/驳回（确认/驳回后必同步清零 `needs_confirm`，并支持 `reopen` 撤销），严禁伪造毫米数值。

---

## 4. 前端视觉、可见文案与交付门禁

1. **严格遵循设计宪法**：前端实现必须 100% 对齐 `DESIGN.md`、`MOTION.md` 与 `docs/PRD.md`。
2. **可见文案净洁度（零容忍黑名单）**：
   - 页面仅展示用户操作与工程理解所需信息，全程使用规范简体中文与全角中文标点。
   - **严禁**在可见界面出现：`Mock`、`原型`、`占位`、`API`、`接口`、`字段`、`待核验`、`开发中`、`TODO`、`output/`、`generated_code/`、Python 异常类名、英文混杂提示、emoji 表情符号以及 em-dash（`—`）。
3. **视觉与交互硬规范**：
   - 图标全站锁定唯一来源：**Lucide**（24 网格、`stroke-width: 2`、圆头），零手绘杂源图标、零 emoji。
   - 全站遵循 `DESIGN.md` v4.2/v4.3「统一冷白精密测绘单页应用」（`#F5F7FA` 画布、`#FFFFFF` 实色卡片、`1px solid #E2E8F0` 细边框、`#0F172A` / `#475569` 墨色、单强调色精密钴蓝 `#2563EB`）：
     - 根路径 `/` 为 **冷白测绘 Concept A 产品首页**（左侧大字标题 + 单一主 CTA，右侧透明舞台直接渲染常驻实时 Three.js 激光波前扫描隧道，底部冷白预设坞，下方含顶刊对照、多智能体 3 轮改码 Diff、实拍影像左右拖拽对比与脱机验证收口）；旧路径 `/landing` 与 `/landing/*` 自动 307 重定向至 `/`。
     - 点击进入工作台时，不刷新页面，常驻 3D 隧道在 `680ms` 内从首屏右侧平滑空间停靠至 `/app/` **8:4 工程驾驶舱左上视口槽位**（点击顶栏 `TunnelCrew` 品牌平滑反向返回 `/`）；顶栏采用 `56px` 冷白轻磨砂状态栏（严格 ≤5 组控件 + 实时语义状态胶囊）。
     - **纯文件夹上传工作流（前端彻底移除内置考卷/预置算例入口）**：工作台统一通过「选择测试集文件夹」或拖拽文件夹/文件同时导入现场实拍照片与 CSV/Excel 测点数据表（桌面测试集导出位于 `/Users/qingchen/Desktop/TunnelCrew测试集/`，含 3 个独立测试文件夹），后端保留内置数据集供 `pytest` 自动化回归测试；Step 2（三体系对比、9 段国标报告、单环四级穿透溯源）与 Step 3（3 轮一致性稳定性压测 + DisasTeller 顶刊对照、TSI 40→41 组 PLS 六系数在线重拟合、分角色模型路由与主备故障转移）全面面向用户已上传测试集完整可用。
     - 3D 视口支持「亮白测绘 / 暗场光学」实时双主题切换与「二维展开」键盘可达视图，下方紧凑呈现大白话 4 步协作与查错重算过程，右侧粘性检视列 100% 聚焦选中单环病害详情与直达四级溯源，并永久移除「3 分钟答辩引导模式」。全站正文 `14px–15px`、辅助说明 `13px`（严禁 `<12px` 小字），按钮与文案密度克制，所有输入显式绑定 `<label>`。
   - 所有数值与表格列强制 `font-variant-numeric: tabular-nums`；CSS 全局必须包含 `[hidden] { display: none !important; }`。
   - 每次交付前必须实测**五态**（默认空态 / 运行展开态 / 视觉确认态 / 交付溯源态 / 错误与离线回放态），修改静态资源后必须更新构建版本号，并按“实际渲染像素与计算样式”验证每个可点击控件确有真实响应。

---

## 5. 浏览器验证与文件操作安全规则

- **外部浏览器唯一指定**：所有前端真实页面打开、交互验证与截图复核统一使用本机 **`ego lite`**（`/Applications/ego lite.app` 或 `ego-browser` CLI），**严禁**启动、连接或操控 Chrome、Safari、Firefox、Edge、Playwright、Puppeteer、Selenium 或裸 `open <url>`。
- **文件删除安全红线**：**严禁**执行 `rm -rf`、`rm -r`、`rm -R`、`rm *` 或任何通配符/批量/递归删除命令；确需删除时，每次仅允许按完整绝对路径删除单个文件（`rm "/abs/path/file"`）或单个空目录（`rmdir "/abs/path/empty_dir"`）；若需批量清理，立即停止并请用户手动处理。

---

## 6. Vibe Coding Governance 治理入口与文档同步清单

本项目所有开发、修复、需求变更与验收任务必须遵循 `$vibe-coding-governance` 阶段与风险分级（L0-L3）工作流，先读取项目现场事实源再动手：

- **当前协作状态**：`docs/project-status.md`
- **产品与规格事实源**：`docs/PRD.md`（入口索引 `docs/prd/product-prd.md`）、`docs/specs/index.md`、`DESIGN.md`、`MOTION.md`
- **变更合同索引**：`docs/changes/index.md`（最近已完成 L2 Change：`docs/changes/CHG-20261130-tunnelcrew-v4-frontend-overhaul/`）
- **本对话核验知识与 81 环台账存档**：`docs/context-archive-20261130.md`
- **跨对话交接入口**：`docs/HANDOFF.md`

每次完成阶段性开发或重要变更时，必须核对并向用户报告：
1. 是否已同步更新 `AGENTS.md`、`docs/project-status.md`、`docs/PRD.md` 与活跃 Change 合同；
2. 后端自动化测试结果（规则校验、81 环/582 环黄金基准、5 类故障注入、3 次连跑一致性）；
3. 前端是否完成**可见文案逐项审查**与 **`ego lite` 真实页面五态验证**（附控制台 0 报错与版本号确认）；
4. `$vibe-coding-governance` 合规门禁检查结果（`check_compliance.py` / `governance.py change check`）。

### 常用开发、启动与验证命令

- **启动本地桌面服务（仅回环 127.0.0.1）**：`cd "/Users/qingchen/Downloads/隧检/tunnelcrew" && .venv/bin/uvicorn backend.app:app --host 127.0.0.1 --port 8000`
- **服务健康检查**：`curl -sS http://127.0.0.1:8000/api/health`
- **后端全量测试**：`cd "/Users/qingchen/Downloads/隧检/tunnelcrew" && .venv/bin/pytest -q tests/`
- **前端类型检查与构建**：`cd "/Users/qingchen/Downloads/隧检/tunnelcrew/web" && npx tsc --noEmit && npm run build`
- **使用唯一指定浏览器打开**：`open -a "/Applications/ego lite.app" "http://127.0.0.1:8000/"`
