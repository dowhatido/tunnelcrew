# TunnelCrew 盾构隧道确定性多 Agent 健康诊断系统 PRD

## 文档元信息

| 项目 | 内容 |
|---|---|
| 产品名称 | TunnelCrew · 盾构隧道确定性多 Agent 健康诊断与数字孪生工作台 |
| 文档版本 | v4.3（2026-12-02 · 统一冷白测绘 Concept A 首页 `/` 与 `/app/` 680ms 共享 3D 无刷新过渡、56px 状态顶栏 + 8:4 驾驶舱、前端全面升级为纯文件夹上传工作流并完整保留 Step 2/Step 3 工程核验能力） |
| 工程路径 | `/Users/qingchen/Downloads/隧检/tunnelcrew/`（独立新建，不修改既有 `tunnel_agent/`） |
| 交付形态 | 本地桌面端全中文 Web 应用（≥1280px，单轴三页式工程工作台：`工作台 / 评估报告 / 归档与工具`）+ 本地 Python 确定性服务 + SQLite 审计库 |
| 目标工期 | 1 天（分 4 阶段完成 100% 工程化交付） |
| 文档状态 | 已评审确认（进入全栈工程实现） |

### 事实源优先级与冲突裁决

| 优先级 | 事实源 | 覆盖范围 | 已核验的关键事实与冲突裁决 |
|---|---|---|---|
| 1（最高） | `T/CECS 788-2020`（全 78 页扫描页人工核验） | 病害分类、附录 B 十张分级表、式 5.0.4、表 5.0.4/5.0.8/5.0.10/5.0.11、5.0.9 对策区段、5.0.12 红线、条文说明表 2、6.4.3 报告结构、图 C.0.13 展布图 | 排除 OCR 错识（表 4.3.1 线漏实为 `>300 滴/min`）；按 `决策-02` 修正表 B.0.9 5 级印刷上限缺口为 `ec≥7, ep≥6`；确认式 5.0.4 按病害实例累加并执行数学四舍五入（`4.5→5`） |
| 2 | 赵帅博士论文第 4 章；Li et al. (*TUST* 2017)；翟利华 (2019) | 云-Copula-证据理论、上海地铁 582 环实测数据、TSI 40 组 PLS 回归与广州地铁对照 | 修正赵帅 4.6.1 节将 `20.31 mm` 误代入 `‰D` 导致 TSI 错算为 `2.43` 的量纲错误（按外径 `6200 mm` 换算 `3.276 ‰D` 后真实 TSI 为 `3.97`）；统一 TSI 评分方向为高分更健康（5 最好~1 最差）；修正云模型 3 处 `En` 差 10 倍口径并保留论文复现对照 |
| 3 | *Nature Communications* 2026（DisasTeller 论文） | 顶刊土木多 Agent 参照系与差异化立意 | 实证暴露自由协作多 Agent（CrewAI）的 5 大工程短板，作为本系统确定性 Harness 架构的直接改进靶点 |
| 4 | `03-PRD-TunnelCrew(1).docx` 与 `tunnel_agent/` 教训 | 编排器/生成层/判定层三权分立思想与旧版 P0 隐患避坑清单 | 摒弃旧版静态模板填空、无沙箱裸跑、CSRF 密钥泄露、`X5` 剥落遗漏与极危超限归零误判，全面重构为工程级 Harness |

### 事实、假设与明确不做范围

- **已确认事实**：本项目面向多 Agent 协作竞赛冲奖，强调真实多 Agent 分工、确定性 Harness、真实土木行业意义与全中文高质感桌面前端（含 Three.js 3D 盾构数字孪生与 2D 国标展布图联动）；本机已具备 Python 3.14、OpenCV (`cv2`)、Pillow、NumPy、Node.js 与 npm。
- **本轮显式假设**：现场答辩以单机本地部署运行（`127.0.0.1`），演示电脑支持现代 Chromium 内核浏览器（同时提供 WebGL 异常时向 2D 国标展布图自动降级）；大模型 API 由参赛团队通过本地配置填入 DeepSeek、阿里云百炼或本地 Ollama 凭据，现场断网时使用预跑生成的真实 SQLite 历史记录执行离线回放。
- **明确不做（范围红线）**：
  1. 不实现林楠模糊综合评价（论文前文 6 项指标与权重缺失，且 4 级评价体系与国标 5 级体系不兼容）；
  2. 不从零训练深度学习 CV 模型（无标注训练数据集与预训练 `.pth` 权重，采用多模态视觉大模型 + 零训练 OpenCV 确定性几何测量，并保留插件化检测器替换接口）；
  3. 不接入开放互联网爬取式 RAG（杜绝外部网页噪声，全部基于版本化受审国标条款与规则库）；
  4. 不做账号登录、多租户权限、云端集群部署、移动端页面适配、重型外部 `.glb` 3D 模型下载及第一人称小车漫游动画。

---

## 项目背景、顶刊对照立意与目标指标

### 行业痛点与顶刊对照立意

地铁盾构隧道检测工程师在现场采集完管片病害与变形数据后，面临两大核心痛点：其一，手写脚本与人工查规范极易出错，且交接复核时说不清每个分级数字的依据与算式；其二，单一评价方法各有局限——国标《T/CECS 788-2020》单环极值法守住行车安全底线但易过度维修，云-Copula-证据理论精细刻画多源不确定性但对参数极其敏感，TSI 适合 200 环宏观筛查但无法定位局部高危环。

2026 年发表于 *Nature Communications* 的土木多 Agent 顶刊框架 DisasTeller（基于 CrewAI + LangChain 自由协作 4 个视觉大模型 Agent）证明了多 Agent 在基础设施评估中提速百倍的潜力，但也在正文第 2、10~15 页公开暴露了 5 大工程死穴：
1. **误差级联传播**：GPT-4o 5 轮定级均分仅 `7.3/10`（累积偏差 `+G3.6`），Gemma3-27B 跌至 `4.6/10`（`+G7.8`），上游误判直接污染下游处置方案；
2. **非确定性漂移与温度悖论**：同输入连跑 5 轮大幅波动（`5.0~8.3`），论文直言调低温度削弱推理、调高又不复现；
3. **空间推理失控与安全翻车**：像素盲猜坐标平均偏移 `243~360px`（`6.0/10`），甚至出现“在倒塌建筑旁建议搭避难所”的严重错误；
4. **开放网页检索失真与无真值基准**：抓取 DuckDuckGo 前 2 条网页，用 GPT-4o 评 GPT-4o；
5. **黑盒不可追责**：缺乏全链路审计与可复现证据，无法支撑工程签发与终身质量负责制。

**TunnelCrew 的核心解法**：将“概率性大模型（5 个专职 Agent）”与“确定性工程运行底座（Python Harness）”彻底分离——**模型只负责看图初判、任务规划、编写带溯源锚点的计算脚本、失败归因与报告撰写；流程控制、安全门禁、受限执行、对错裁定、安全红线强制升级与审计落库 100% 由确定性代码掌握**，并以 3D 盾构数字孪生 + 2D 国标展布图作为空间交互主画布，彻底攻克顶刊留下的工程落地难题。

### 成功指标与护栏指标

| 指标类别 | 指标名称 | 可复算公式与口径 | 统计时间窗与去重规则 | 数据源与目标值 |
|---|---|---|---|---|
| 准确性（核心） | 国标官方 81 环黄金算例逐项一致率 | 公式：`一致校验项数 / 总校验项数 × 100%`（覆盖 81 个单环 `THIR`、3 个对策区段起止环与等级、表 5.0.8/5.0.10/5.0.11 措施及 5.0.12 红线） | 时间窗：单次完整运行；去重：按 `ring_id` 与区段唯一键去重 | `case1_cecs81` 对拍 `calc_oracle.py`；目标 `100%` |
| 确定性（核心） | 同输入重复运行一致率 | 公式：`结果 JSON 哈希完全相同次数 / 3 × 100%`（同 `input_sha256`、同 `rules_version`） | 时间窗：连续 3 次实测窗口；去重：按 `run_id` 唯一计数 | `runs.db` 连续 3 次实测；目标 `100%` |
| 鲁棒性（核心） | 5 类标准故障包拦截与自修复通过率 | 公式：`按预期错误码拦截或≤3 轮修复通过的故障包数 / 5 × 100%` | 时间窗：单轮压测周期；去重：按故障错误码去重 | 故障演练集 `E-104/E-201/E-301/E-401/E-001`；目标 `100%` |
| 性能（核心） | 单次主链路端到端耗时 | 公式：`ended_at - started_at`（含 1 轮打回修复；扣除等待人工复核暂停时长） | 时间窗：单次完整运行；去重：按 `run_id` 去重 | `runs` 表时间差；目标 `< 90 秒`（沙箱 `< 20 秒`，单步模型 `< 25 秒`） |
| 韧性（核心） | 断网离线回放切换耗时 | 公式：`首条回放事件渲染时刻 - 点击回放时刻` | 时间窗：单次回放触发；去重：按回放会话去重 | 浏览器性能计时；目标 `< 10 秒` |
| 可审计（核心） | 四级溯源覆盖率 | 公式：`可点击穿透至[条款+代码行+Diff+日志]的关键指标与管片环数 / 总展示数 × 100%` | 时间窗：交付后即时核验；去重：按 `trace_id` 去重 | `report.md` 与 3D 视图实测；目标 `100%` |
| 安全护栏 | API Key 明文泄露次数 | 公式：命中完整 Key 原文的响应、日志与脚本条目总计数 | 时间窗：全生命周期持续统计；去重：按日志行号去重 | 全链路日志扫描；目标 `0` |
| 业务护栏 | 数值篡改与红线降级次数 | 公式：`报告数值偏离次数 + 红线降级次数 + 极危超限归零误判次数` | 时间窗：每次交付核验；去重：按 `run_id + rule_id` 去重 | Verifier 与报告后置校核；目标 `0` |

---

## 角色权限、全局架构与 Agent Harness 契约

### 角色与权限矩阵

| 角色 | 终端与触发场景 | 允许动作 | 禁止动作 | 状态写入权 |
|---|---|---|---|---|
| 检测/评估工程师 | 桌面端全中文 Web（≥1280px）；现场数据整理后发起评估与复核 | 导入 CSV/XLSX 与病害照片、配置多供应商模型、执行视觉人工复核确认/驳回、触发评估与故障演示、切换 3D/2D 视图、查看溯源、导出四产物、切换离线回放 | 直接篡改已归档运行记录、绕过 5.0.12 红线降级、通过前端绕过 AST/沙箱执行任意代码 | 仅通过受审接口提交视觉复核确认决策 |
| 竞赛评委/复核专家 | 桌面端 Web；答辩评审与脱机复核 | 一键运行黄金算例与 5 类故障包、点击 3D 管片与报告数字穿透核查条款/代码行/Diff/LLM 日志、下载 `calc_agent.py` 脱机复算 | 无后台修改权 | 无 |
| Harness 编排总控（纯 Python） | 服务端运行引擎 | 规则启动校验、唯一状态机迁移、单任务并发锁、AST 安全门禁、受限沙箱执行、Verifier 独立对拍、轮次硬截断（≤3）、代码 Diff 计算、5.0.12 红线强制升级、SQLite 审计落盘与 SSE 推送 | 不生成自然语言诊断与业务代码 | **唯一全局 `run.status` 写入者** |
| Vision 视觉巡检智能体 | 服务端受编排器调度 | 调用多模态视觉模型输出结构化病害初判，联动 OpenCV 引擎生成掩码与有标尺换算尺寸 | 禁止无标尺编造毫米数、禁止跳过低置信度人工确认直接入账 | 无 |
| Planner 规划智能体 | 服务端受编排器调度 | 输出 ≤4 子任务合法 JSON 执行计划、字段与适用域映射 | 禁止修改状态机流转、禁止自判通过 | 无 |
| Coder 编程智能体 | 服务端受编排器调度 | 编写 80~150 行含 `# @rule[条款ID]` 锚点的 `calc_agent.py`，按 Reviewer 意见定向改码 | 禁止导入黑名单危险模块、禁止访问外网/工作目录外文件、禁止直接写结果绕过沙箱 | 无 |
| Reviewer 归因路由智能体 | 仅失败时受编排器调度 | 基于结构化错误清单输出 `{verdict, error_code, root_cause, target_agent, fix_instructions}` | 禁止知晓当前轮次、禁止突破 3 轮上限、禁止直接改数值 | 无 |
| Reporter 报告仲裁智能体 | 仅 Verifier 100% 通过后调度 | 基于锁死 JSON 与国标条文撰写 9 段式中文报告及三方法分歧仲裁说明 | 禁止修改任何已验算数字与等级 | 无 |

### 系统业务用例图

```mermaid
flowchart LR
  ENG["检测 / 评估工程师"]
  JUDGE["竞赛评委 / 复核专家"]
  LLM_EXT["外部多供应商模型服务（DeepSeek / 百炼 / 智谱 / Ollama）"]

  subgraph SYS["TunnelCrew 盾构隧道确定性多 Agent 健康诊断系统"]
    UC1(["用例 1：多供应商与分角色路由配置（需求-001）"])
    UC2(["用例 2：导入逐环/汇总数据与加载黄金算例（需求-002）"])
    UC3(["用例 3：上传病害照片与双引擎视觉巡检（需求-003）"])
    UC4(["用例 4：人工复核确认低置信/无标尺/红线照片（需求-003）"])
    UC5(["用例 5：发起多 Agent 诊断与受控自修复（需求-004/005）"])
    UC6(["用例 6：触发 5 类标准故障注入演练（需求-005）"])
    UC7(["用例 7：操作 3D 盾构管片与 2D 国标展布图（需求-007）"])
    UC8(["用例 8：查看四级溯源与轮次代码 Diff（需求-008）"])
    UC9(["用例 9：阅读国标 9 段报告并导出四类产物（需求-006）"])
    UC10(["用例 10：历史运行比对与断网离线回放（需求-008）"])
  end

  ENG --> UC1
  ENG --> UC2
  ENG --> UC3
  ENG --> UC4
  ENG --> UC5
  ENG --> UC6
  ENG --> UC7
  ENG --> UC8
  ENG --> UC9
  ENG --> UC10

  JUDGE --> UC2
  JUDGE --> UC5
  JUDGE --> UC6
  JUDGE --> UC7
  JUDGE --> UC8
  JUDGE --> UC9
  JUDGE --> UC10

  UC3 -. "<<extend>> 低置信/无标尺/命中5.0.12红线" .-> UC4
  UC5 -. "<<include>> 数据与规则入检" .-> UC2
  UC5 -. "<<extend>> 启用故障演练包" .-> UC6
  UC5 -. "<<include>> 生成报告与四产物" .-> UC9
  UC7 -. "<<include>> 点击环号穿透溯源" .-> UC8
  UC10 -. "<<extend>> 断网或模型不可用时切换" .-> UC5

  UC1 --> LLM_EXT
  UC3 --> LLM_EXT
  UC5 --> LLM_EXT
```

> **图-001 系统业务用例图（UML Use Case）**（根据已确认需求生成的示意图）。关键标注：明确区分检测工程师（全流程操作与视觉人工复核唯一确认权）、竞赛评委（只读评审、故障演练与脱机复核）及外部多供应商模型服务的系统边界；通过 `<<include>>` 与 `<<extend>>` 厘清核心主流程与条件门禁/故障演练/离线回放的关系。关联规则：全局角色权限矩阵与 `需求-001`~`需求-008`；对应 `验收-001`、`验收-010`、`验收-017`、`验收-028`、`验收-032`。

### 端到端跨角色业务泳道图

```mermaid
flowchart TB
  subgraph L1["泳道 1：工程师 / 评委"]
    A1["1. 导入数据表或选 81 环黄金算例 + 上传病害照片"]
    A2["2. 点击开始诊断（可选故障包）"]
    A3["5. 审阅视觉复核卡：确认/修正尺寸或驳回"]
    A4["14. 浏览 3D/2D 视图、点击四级溯源、导出四产物或切回放"]
  end

  subgraph L2["泳道 2：Web 3D/2D 工作台（交互面）"]
    B1["渲染素模管片与环号标尺"]
    B2["弹出人工复核卡并在 3D 落位 Px 锚点"]
    B3["订阅 SSE 实时滚动时间轴并逐环着色"]
    B4["3D 异常环亮告警虚线框；第 2 轮修复后翻色归正 + 叠 5.0.9 区段标尺与 5.0.12 红线"]
    B5["展示 9 段报告、四产物下载与四向点击联动"]
  end

  subgraph L3["泳道 3：Harness 编排总控（唯一状态机）"]
    C1["3. 抢占单任务锁 + 规则/字段/量纲入检"]
    C2["4. 判视觉门禁：低置信/无标尺/红线则挂起 AWAITING_VISION_CONFIRM"]
    C3["6. 调度 Planner 与 Coder；记录轮次 round=1..3"]
    C4["9. 接收 AST/沙箱/Verifier 结论；失败则唤醒 Reviewer"]
    C5["11. 硬判 round < 3：退回重写并算红绿 Diff；达上限收敛 FAILED"]
    C6["13. 报告后置锁数核验 + 四产物打包 sha256 → DELIVERED"]
  end

  subgraph L4["泳道 4：5 专职多 Agent 推理层"]
    D1["Vision Agent：多模态判病害/bbox/置信度/红线"]
    D2["Planner Agent：输出 ≤4 步 JSON 执行计划"]
    D3["Coder Agent：动态写带 @rule 锚点的 calc_agent.py"]
    D4["Reviewer Agent：隐藏轮次输出错误码与修改指令"]
    D5["Reporter Agent：基于锁死 JSON 写国标 9 段报告与三方法仲裁"]
  end

  subgraph L5["泳道 5：隔离执行与确定性验算层（无 Key）"]
    E1["OpenCV 引擎：ROI 分割 + 掩码图 + 有标尺换算"]
    E2["7. AST 静态安全门禁（白名单导入校验）"]
    E3["8. 受限子进程沙箱（20s / 512MB / 清洗环境变量）"]
    E4["10. 独立 Verifier（Schema + 不变量 + calc_oracle 逐项对拍）"]
  end

  subgraph L6["泳道 6：SQLite 审计与证据层（只追加）"]
    F1["写 runs（input_sha256 / rules_version）与 events 流"]
    F2["写 llm_calls（供应商/模型/Token/耗时）与 code_revisions（源码/Diff）"]
    F3["写 artifacts（四产物 sha256）支撑四级溯源与断网回放"]
  end

  A1 --> B1
  A2 --> C1
  C1 -->|有照片| D1 --> E1 --> C2
  C2 -->|命中门禁| B2 --> A3 --> C3
  C1 -->|无待审照片| C3
  C3 --> D2 --> D3 --> E2 --> E3 --> E4 --> C4
  C3 -. SSE 推流 .-> B3
  C4 -->|失败| D4 --> C5
  C5 -->|round < 3 打回| D3
  C4 -. 异常环与修复事件 .-> B4
  C4 -->|100% 通过| D5 --> C6 --> B5 --> A4
  C1 -. 审计落盘 .-> F1
  D3 -. 代码与调用留痕 .-> F2
  C6 -. 产物与日志归档 .-> F3
```

> **图-002 端到端跨角色业务泳道图（Swimlane）**（根据已确认需求生成的示意图）。关键标注：六条泳道清晰划定人类确认、前端展示、编排总控、模型推理、隔离验算与只追加审计的职责边界；完整覆盖视觉人工挂起、第 1 轮失败打回→第 2 轮修复闭环及 3D 实时同步。关联规则：Harness 六大契约与全部 8 条需求；对应 `验收-009`、`验收-013`、`验收-019`、`验收-020`、`验收-027`、`验收-030`。

### 系统五平面信任边界

```mermaid
flowchart LR
  subgraph P1["Interaction 交互面（全中文 Web ≥1280px）"]
    UI["数据与照片导入 / 视觉复核卡 / 故障演练台"]
    T3D["3D 盾构管片数字孪生 & 2D 国标展布图"]
    AUD["SSE 实时时间轴 / 四级溯源抽屉 / 离线回放"]
  end

  subgraph P2["Control 控制面（FastAPI + Python Harness）"]
    API["回环受保护 API（强校验 Host/Origin）"]
    ORC["唯一状态机编排器 Orchestrator（≤3 轮硬控）"]
    MGR["多供应商路由层（按角色绑定模型）"]
    AGENTS["5 专职 Agent（Vision / Planner / Coder / Reviewer / Reporter）"]
  end

  subgraph P3["Execution 执行面（严格隔离，禁止持 Key）"]
    AST["AST 静态安全门禁（白名单导入校验）"]
    SBX["受限子进程沙箱（20s / 512MB / 清洗环境变量）"]
    CV["OpenCV 确定性图像分割与比例尺测量"]
    VER["独立确定性 Verifier（不变量 + calc_oracle 对拍）"]
  end

  subgraph P4["State 状态真相面"]
    RUL["版本化规则库 rules.json（启动强校验）"]
    SDK["检定数学原语库 tunnel_sdk"]
    DB["SQLite 审计库 data/runs.db（5 张表）"]
  end

  subgraph P5["Evidence 证据产物面（只追加落盘）"]
    EV["run.jsonl 全链路事件流"]
    REV["轮次脚本 calc_agent.py 与红绿 Diff"]
    ART["四类产物包（report / code / log / verify + sha256）"]
  end

  UI --> API
  API --> ORC
  ORC -->|SSE 只读推流| AUD
  ORC -->|SSE 实时驱动| T3D
  ORC --> MGR --> AGENTS
  ORC --> AST --> SBX --> VER
  ORC --> CV
  ORC --> RUL
  SBX -.只读导入.-> SDK
  ORC --> DB
  ORC --> EV
  ORC --> REV
  ORC --> ART
```

> **图-003 系统架构与五平面信任边界示意图**（根据已确认需求生成的示意图）。关键标注：Execution 执行面绝对禁止持有任何大模型 API Key、禁止外网出口与越界文件读写；Interaction 交互面只读展示 SSE 事件与溯源结果，禁止直接写 `run.status`。关联规则：全局五平面隔离与 `决策-01`、`决策-04`；对应 `验收-004`、`验收-014`、`验收-015`。

### 全局业务对象双层状态机

系统核心实体链固定为：`run（运行任务）→ round/step（轮次与步骤）→ invocation/attempt（模型与工具调用尝试）→ effect（人工确认与文件落盘）→ artifact（交付产物）`。全局业务对象 `run.status` 唯一写入者为 `Orchestrator`，共 13 个显式状态，全流程硬墙钟超时 `120s`（不含人工复核等待暂停期）自动收敛为 `FAILED`。

```mermaid
stateDiagram-v2
  [*] --> QUEUED: POST /api/runs（单任务锁校验通过）
  QUEUED --> VALIDATING_INPUT: 编排器领取任务
  VALIDATING_INPUT --> FAILED: 规则非法(E-001)/缺列(E-104)/量纲阻断
  VALIDATING_INPUT --> AWAITING_VISION_CONFIRM: 存在低置信度/无标尺/红线照片
  VALIDATING_INPUT --> PLANNING: 数据与照片全部就绪
  AWAITING_VISION_CONFIRM --> PLANNING: 工程师确认或驳回全部待审照片
  AWAITING_VISION_CONFIRM --> CANCELLED: 工程师主动取消任务
  PLANNING --> GENERATING: 合法 JSON 计划（子任务≤4）
  PLANNING --> FAILED: JSON 校验重试 1 次仍失败
  GENERATING --> STATIC_CHECKING: 产出 calc_agent.py
  STATIC_CHECKING --> EXECUTING: AST 语法与安全白名单通过
  STATIC_CHECKING --> ROUTING: AST 语法或安全违规(E-301)
  EXECUTING --> VERIFYING: 退出码 0 且耗时 < 20s
  EXECUTING --> ROUTING: 非 0 退出码/超时/内存超限(E-301)
  VERIFYING --> SYNTHESIZING: 结构+不变量+Oracle 对拍 100% 通过
  VERIFYING --> ROUTING: 不变量或对拍不一致(E-201/E-401)
  ROUTING --> GENERATING: target=coder 且 round < 3（round+1）
  ROUTING --> PLANNING: target=planner 且 round < 3（round+1）
  ROUTING --> FAILED: round >= 3 或墙钟超 120s
  SYNTHESIZING --> DELIVERED: 报告锁数核验通过且四产物落盘
  SYNTHESIZING --> FAILED: 报告生成异常或数字一致性校验失败
  DELIVERED --> [*]
  FAILED --> [*]
  CANCELLED --> [*]
```

> **图-004 全局运行任务状态机图**（根据已确认需求生成的示意图）。关键标注：`AWAITING_VISION_CONFIRM` 为显式人机协同挂起态，暂停墙钟计时；`ROUTING` 轮次由编排器硬控，达到 `round = 3` 强制收敛 `FAILED` 并输出失败诊断报告。关联规则：全局双层状态机、三条生命周期分离；对应 `验收-010`、`验收-013`、`验收-019`、`验收-021`。

#### 全局状态迁移明细表

| 状态标识 | 中文含义 | 进入触发事件 | 前置守卫（Guard） | 允许执行者 | 合法出口状态 | 超时与异常恢复 |
|---|---|---|---|---|---|---|
| `QUEUED` | 已入队 | 收到 `POST /api/runs` | 进程单任务锁空闲且回环 `Host/Origin` 合法 | `Orchestrator` | `VALIDATING_INPUT` / `CANCELLED` | 无耗时滞留，立即领取 |
| `VALIDATING_INPUT` | 规则与数据入检 | 编排器开始任务 | 规则表已加载、数据集存在 | `Orchestrator` | `AWAITING_VISION_CONFIRM` / `PLANNING` / `FAILED` | 规则错 `E-001` 或缺列 `E-104` 直接收敛 `FAILED` |
| `AWAITING_VISION_CONFIRM` | 待视觉人工复核 | 任一照片命中低置信 `<0.75`/无标尺/5.0.12 红线 | 存在未决 `PENDING_CONFIRM` 照片 | 工程师（经复核接口） | `PLANNING` / `CANCELLED` | 暂停 120s 墙钟计时，支持确认/修正/驳回或主动取消 |
| `PLANNING` | 任务规划中 | 数据与照片就绪或 Reviewer 退回 | `round ≤ 3` 且模型路由可用 | Planner Agent（经编排器） | `GENERATING` / `FAILED` | 单步 25s 超时；非法 JSON 自动重试 1 次，仍失败进 `FAILED` |
| `GENERATING` | 编写计算脚本 | 获得合法 JSON 计划或打回指令 | `round ≤ 3` | Coder Agent（经编排器） | `STATIC_CHECKING` / `FAILED` | 单步 25s 超时；失败按错误码记录后转 `ROUTING` 或 `FAILED` |
| `STATIC_CHECKING` | AST 安全门禁 | 产出 `calc_agent.py` | 源码非空 | `ASTGate`（确定性） | `EXECUTING` / `ROUTING` | 语法或危险导入违规立报 `E-301` 转 `ROUTING` |
| `EXECUTING` | 受限沙箱执行 | AST 门禁通过 | 独立临时目录与清洗环境就绪 | `Sandbox`（确定性） | `VERIFYING` / `ROUTING` | 硬超时 20s 强制终止子进程，限内存 512MB，失败转 `ROUTING` |
| `VERIFYING` | 独立确定性验算 | 沙箱退出码 0 | 生成 `result.json` | `Verifier`（确定性） | `SYNTHESIZING` / `ROUTING` | Schema/不变量/Oracle 任一偏差报 `E-201/E-401` 转 `ROUTING` |
| `ROUTING` | 归因与轮次决策 | 前置门禁/沙箱/验算失败 | 持有结构化差异清单与错误栈 | Reviewer + `Orchestrator` | `GENERATING` / `PLANNING` / `FAILED` | `round < 3` 且墙钟 `<120s` 则 `round+1` 重做，否则强制 `FAILED` |
| `SYNTHESIZING` | 报告成稿与打包 | Verifier 100% 通过 | 锁死结果 JSON 完整 | Reporter + 锁数校核器 | `DELIVERED` / `FAILED` | Reporter 连续失败降级为确定性模板成稿；数字偏离自动回填 |
| `DELIVERED` | 交付完成（终态） | 报告锁数通过且四产物写盘 | 四产物 `sha256` 均入库 | `Orchestrator` | 无（不可逆终态） | 释放单任务锁，支持无限次只读溯源与离线回放 |
| `FAILED` | 执行失败（终态） | 硬错拦截 / 超 3 轮 / 超 120s / 服务中断 | 已写出可读失败诊断报告 | `Orchestrator` | 无（不可逆终态） | 释放单任务锁与子进程；界面引导查看原因或切离线回放 |
| `CANCELLED` | 人工取消（终态） | 工程师调用 `POST /api/runs/{id}/cancel` | 当前任务未入终态 | 工程师（经编排器） | 无（不可逆终态） | 终止活跃子进程并释放单任务锁，历史已录事件保留审计 |

#### 核心局部业务子状态机

以下两套局部子状态机严格挂载于全局 `run.status` 之下，不覆写全局状态语义：

```mermaid
stateDiagram-v2
  state "视觉照片复核子状态机（挂载于 AWAITING_VISION_CONFIRM）" as VisionSub {
    [*] --> UPLOADED: 上传照片绑定环号/分块
    UPLOADED --> ANALYZING: 启动 Vision Agent + OpenCV
    ANALYZING --> AUTO_ACCEPTED: 置信度 >= 0.75 且有标尺且无 5.0.12 红线
    ANALYZING --> PENDING_CONFIRM: 低置信 / 无标尺 / 命中红线 / 纯文本降级
    PENDING_CONFIRM --> CONFIRMED: 工程师确认或修正尺寸（编 Px 号入账）
    PENDING_CONFIRM --> REJECTED: 工程师驳回（软删除留存）
    CONFIRMED --> PENDING_CONFIRM: 推进前撤销确认重新复核
    REJECTED --> PENDING_CONFIRM: 恢复重新审核
    AUTO_ACCEPTED --> [*]
    CONFIRMED --> [*]
    REJECTED --> [*]
  }

  state "多供应商配置子状态机（支撑模型调用前置可用性）" as ProviderSub {
    [*] --> UNCONFIGURED: 初始无有效 Key
    UNCONFIGURED --> CONFIGURED: 保存供应商与凭据（回环校验通过）
    CONFIGURED --> VERIFIED: 联通探活返回 200
    CONFIGURED --> DEGRADED: 探活失败（401 / 超时 / 断网）
    VERIFIED --> DEGRADED: 运行时遇 429 / 5xx / 断网（触发回放引导）
    VERIFIED --> REVOKED: 工程师一键清空撤销 Key
    DEGRADED --> CONFIGURED: 重新配置凭据恢复
    REVOKED --> CONFIGURED: 重新填入凭据恢复
  }
```

> **图-005 核心局部业务子状态机图**（根据已确认需求生成的示意图）。关键标注：视觉子状态机控制单张照片的识别、复核、软删除驳回与撤销恢复，全部照片收敛后方解除全局 `AWAITING_VISION_CONFIRM` 挂起；供应商子状态机独立管控凭据生命周期与断网降级。关联规则：`需求-001` 与 `需求-003`；对应 `验收-003`、`验收-010`、`验收-012`。

#### 三条独立生命周期登记

| 生命周期类型 | 覆盖对象 | 生效、过期与终止规则 |
|---|---|---|
| 状态生命周期 | `runs.db` 全部记录与 `artifacts` 文件 | 只追加写、永久留存于本地磁盘直至工程师显式归档清理；历史结果与 `rules_version` 快照绑定，不受后续规则升级改写 |
| 执行生命周期 | 单次 `run` 进程与子进程沙箱 | 全局单任务串行执行锁；进入 `DELIVERED`/`FAILED`/`CANCELLED` 后立即释放锁并确保杀掉所有残留子进程 |
| 授权生命周期 | 视觉人工复核确认与 API Key 凭据 | 视觉确认仅绑定当前 `run_id + image_sha256`，重新发起运行或离线回放绝不静默沿用旧确认；API Key 仅服务端运行时读取，严禁写入生成脚本或传给子进程 |

### Agent Harness 六大契约登记表

| 契约维度 | Owner（唯一责任体） | Trigger（触发条件） | Guard（前置守卫） | Action（确定性动作） | Outcome（合法结论集） | Evidence（不可篡改证据） |
|---|---|---|---|---|---|---|
| 真相契约 | `Orchestrator` + `runs.db` | 任一运行创建或推进 | 单任务互斥锁 + 版本号单调递增 | 仅由编排器事务写 `runs` 与 `events` 表 | `committed / rejected_busy` | `runs.id`、`input_sha256`、`rules_version`、`events.seq` |
| 转移契约 | `Orchestrator` 状态机 | 上一步骤产生明确结构化结果 | 校验合法状态迁移表 + `round < 3` + 墙钟 `< 120s` | 执行原子状态迁移并广播 SSE 事件 | 13 个显式状态之一 | `events` 表与 `run.jsonl` 逐条迁移记录 |
| 副作用契约 | `Sandbox` / `ArtifactStore` / `VisionGate` | 沙箱执行、报告落盘、人工确认 | 独立工作目录 + 白名单路径 + 幂等 `run_id` | 按 `intent → attempt → result → outcome` 登记每次外部读写 | `succeeded / failed / timeout / unknown`（超时未明示即为 `unknown`，不得伪装成功） | `artifacts.sha256`、`code_revisions`、确认时间戳 |
| 交互契约 | FastAPI API + SSE 通道 | 发起运行、暂停复核、主动取消、客户端断连 | 校验 `Host`/`Origin` 回环源 + 状态机锁 | 断连不中断后台收敛；取消发信号收敛 `CANCELLED`；挂起等待人工确认 | `active / suspended / cancelled / replaying` | SSE `seq` 续传游标与状态终态记录 |
| 权限契约 | 安全中间件 + AST 门禁 + 沙箱封装 | HTTP 写请求、脚本生成、沙箱运行、红线判定 | `Host/Origin` 白名单；AST 禁用危险模块；清洗环境变量；5.0.12 红线硬编码优先 | 拦截跨站请求、拦截危险代码、禁止 Reporter 改数、禁止降级红线 | `allowed / denied_security / forced_upgrade` | 安全拒绝日志、AST 告警明细、红线触发记录 |
| 证据契约 | `AuditLogger` + `TraceParser` | 每次 LLM 调用、代码生成、验算、交付 | 仅追加写入，禁止修改历史行；所有结论绑定 Verifier 独立输出 | 记录 `llm_calls`、解析 `@rule` 行号映射、计算轮次 Diff、计算四产物 `sha256` | `verified_complete / verified_failed` | `data/runs.db` 五张表 + `verify_result.json` |

### 高风险架构决策台账

- **决策-01（两层计算分离）**：将底层数学原语（标准正态反函数、二维 Gaussian Copula 数值积分、NIPALS 偏最小二乘、数学四舍五入 `round_half_up`）固化在经过单元测试检定的 `tunnel_sdk` 库中；业务级评定逻辑（字段映射、量纲转换、国标附录 B 分级、`THIR` 叠加、5.0.9 对策区段合并、5.0.12 红线判定、三方法汇总与 `@rule` 锚点标注）由 Coder Agent 动态编写 `calc_agent.py`（80~150 行）。兼顾真实自动编程闭环与 1 天内 100% 稳定交付。
- **决策-02（国标原文勘误固化）**：针对 `T/CECS 788-2020` 原书扫描页核验出的印刷瑕疵——表 B.0.9 5 级环缝/纵缝张开量原印 `7≤ec<8`、`6≤ep<8`（缺 `≥8` 区间），在 `rules.json` 中固化为 `ec≥7`、`ep≥6` 并在条款注释保留原书字面原文；表 B.0.1 裂缝深度在提供管片厚度时优先按厚度占比判级，未提供管片厚度时按绝对深度表判级并输出人工复核提示；式 5.0.4 明确按病害实例逐条累加 $\omega_i$ 且采用数学四舍五入 `floor(x+0.5)`。
- **决策-03（视觉双引擎与人工边界）**：Vision Agent 仅负责多模态语义判别与区域定位，精确物理尺寸仅在存在像元比例尺 `mm_per_pixel` 时由 OpenCV 确定性像素换算得出；无标尺、置信度 `< 0.75` 或命中 5.0.12 红线时必须经过工程师人工复核确认才准进入计算台账。检测器接口采用插件化抽象，支持未来热插拔替换论文训练的 Mask R-CNN / PANet-A* 权重。
- **决策-04（本地 Web 密钥与防 CSRF 红线）**：服务端仅监听 `127.0.0.1`，所有 `POST/PUT/DELETE` 接口强制校验 `Host` 与 `Origin` 属于本机回环地址，修改供应商端点地址时严禁复用既有 `api_key` 发探活请求；API Key 仅保存于服务端受保护配置文件或环境变量，所有接口响应、日志与前端界面一律只返回脱敏掩码（如 `sk-…5110`）。

---

## 需求索引矩阵

| 需求编号 | 需求名称 | 优先级 | 关联核心对象 | 专属验收编号 |
|---|---|---|---|---|
| 需求-001 | 多供应商模型路由与安全配置管理 | P0 | `ProviderConfig` / `llm_calls` | 验收-001 ~ 验收-004 |
| 需求-002 | 版本化国标规则引擎与多源数据接入校验 | P0 | `rules.json` / `Dataset` / `run` | 验收-005 ~ 验收-008 |
| 需求-003 | 多模态视觉巡检智能体与人工复核门禁 | P0 | `VisionEvidence` / `run` | 验收-009 ~ 验收-012 |
| 需求-004 | 确定性多 Agent 编排、动态编程与受限执行沙箱 | P0 | `run` / `round` / `code_revisions` | 验收-013 ~ 验收-016 |
| 需求-005 | 独立确定性验算、归因打回修复与 5 类故障演练台 | P0 | `VerifyReport` / `code_revisions` | 验收-017 ~ 验收-021 |
| 需求-006 | 区间多方法交叉诊断、国标 9 段报告与四类产物交付 | P0 | `CrossDiagnosis` / `artifacts` | 验收-022 ~ 验收-025 |
| 需求-007 | 3D 盾构隧道数字孪生与 2D 国标展布图双视图联动工作台 | P0 | `TunnelCanvas` / `SSE Stream` | 验收-026 ~ 验收-029 |
| 需求-008 | 全链路 SQLite 运行日志审计、四级溯源穿透与离线回放 | P0 | `runs.db` / `TraceDrawer` | 验收-030 ~ 验收-032 |

---

## 需求-001 多供应商模型路由与安全配置管理

### 需求说明
- **背景与价值**：竞赛环境与实际工程单位使用的大模型供应商各不相同（阿里云百炼、DeepSeek、智谱、OpenAI 兼容服务或本地 Ollama），且视觉巡检需要多模态模型而代码/推理适合强文本模型。需要统一的 OpenAI 兼容路由层，既保证一键切换与分角色路由，又杜绝旧版存在的明文密钥泄露与跨站窃密隐患。
- **优先级与目标结果**：P0；支持多供应商零改代码切换、分角色指定模型、全量调用写入审计日志且密钥零泄露。

### 用户与场景
- **角色与终端**：检测/评估工程师，在桌面端工作台顶部“模型配置”抽屉或服务端配置文件操作。
- **前置条件**：本地 FastAPI 服务已启动，仅限本机回环访问。
- **权限范围**：仅本机回环请求允许读写供应商配置与执行探活；前端永不读取明文 Key。

### 图文说明

```mermaid
flowchart LR
  CFG["供应商预设与角色路由配置"] --> GUARD["安全门禁（回环 Host/Origin + 换址不复用旧 Key）"]
  GUARD --> ROUTER["统一模型路由 ModelRouter"]
  ROUTER -->|文本角色: Planner/Coder/Reviewer/Reporter| P_TXT["文本端点（如 DeepSeek / 通义千问 / Ollama）"]
  ROUTER -->|视觉角色: Vision| P_VIS["多模态端点（如 qwen-vl-max / GPT-4o / qwen2.5vl）"]
  P_TXT --> ERR["错误分级（no_key / 401 / 429 / timeout / network / bad_json）"]
  P_VIS --> ERR
  ERR --> LOG["SQLite llm_calls 审计表（脱敏摘要+Token+耗时）"]
```

> **图-006 多供应商路由与调用审计流图**（根据已确认需求生成的示意图）。关键标注：支持文本与视觉角色独立绑定不同供应商；任何调用结果（含失败重试）强制落盘至 `llm_calls`。关联规则：`决策-04` 与错误分级规则；对应 `验收-001` ~ `验收-004`。

### 核心流程与规则
1. **内置 5 类 OpenAI 兼容预设**：DeepSeek（`https://api.deepseek.com/v1`）、阿里云百炼（`https://dashscope.aliyuncs.com/compatible-mode/v1`）、智谱 GLM（`https://open.bigmodel.cn/api/paas/v4`）、OpenAI 兼容自定义端点、本地 Ollama（`http://127.0.0.1:11434/v1`）。
2. **分角色路由与版本记录**：配置包含全局默认配置 `default` 与按角色覆盖表 `role_overrides`（`vision / planner / coder / reviewer / reporter`）；调用任意角色时优先取角色覆盖项，未覆盖则回退 `default`，每次调用均记录模型版本、Prompt 版本与输入输出证据摘要，且配置切换与探活须由工程师人工复核确认保存。
3. **凭据优先级、撤销与安全规则**：读取优先级为 `环境变量 > 本地受保护密钥文件（权限 0600，已加入 .gitignore）`；`GET /api/providers` 仅返回 `configured: bool`、`key_masked`（前 3 后 4 位掩码）与来源类型，严禁输出明文；支持一键清空/撤销本地密钥并立即失效，撤销与变更均写审计日志；`POST /api/providers` 校验 `Host` 与 `Origin` 为本机回环地址，修改 `base_url` 时强制清空旧 Key 要求重新提供新 Key（Ollama 本地除外），`base_url` 仅允许 `http://` 或 `https://`。
4. **超时、重试、降级与错误分级**：单次模型请求超时上限 `25s`；仅对瞬时 `429/5xx/timeout` 最多自动重试 `1` 次（总调用不超过 `2` 次），严禁静默无限重试；所有错误归类为 `no_key / auth_401 / rate_429 / timeout / network / server_5xx / bad_response` 并返回中文可读提示，模型不可用时支持降级至离线回放模式；探活与调用成功率公式为 `成功调用次数 / 总调用次数 × 100%`，按 `单次会话时间窗`、`数据源 = llm_calls`、`唯一键 = call_id` 实时刷新并纳入评测评估。

### 双层状态机与边界
- **全局状态依赖**：支撑全局 `AWAITING_VISION_CONFIRM` 之前的视觉识别及 `PLANNING`、`GENERATING`、`ROUTING`、`SYNTHESIZING` 四个模型调用状态。
- **局部配置状态**：`UNCONFIGURED（未配 Key）` → `CONFIGURED（已配未探活）` → `VERIFIED（探活通过）` / `REVOKED（已撤销清空）` / `DEGRADED（失效或断网，支持重配恢复或降级回放）`。
- **异常与恢复**：单步模型调用失败不致服务进程崩溃，明确向 SSE 推入中文错误事件并由编排器按状态机转入重试或 `FAILED` 终态，支持用户重新配置恢复或一键切入离线回放。

### 数据流转、数据契约与影响
- **输入与存储**：工程师提交 `{provider_id, base_url, model, api_key?, role_overrides}` → 校验协议与回环来源 → 非敏感配置写入 `data/providers.json`，密钥原子写入 0600 权限本地凭据文件（可随时撤销清空）。
- **审计表 `llm_calls` 核心字段**：`call_id, run_id, round, agent_role, provider, model, base_url, prompt_tokens, completion_tokens, latency_ms, status, error_code, input_digest, output_digest, created_at`。
- **下游影响**：被 `需求-003`、`需求-004`、`需求-005`、`需求-006` 调用，并作为 `需求-008` 四级溯源最底层审计数据。

### 验收标准
- **验收-001**：【正向·多供应商切换】在配置抽屉分别切换至 DeepSeek、阿里云百炼与本地 Ollama 预设并保存后，界面准确显示对应供应商与模型名，探活接口返回联通状态。
- **验收-002**：【正向·分角色路由与审计】为 Vision 绑定多模态模型、为其余角色绑定文本模型并完成一次含照片的运行后，`llm_calls` 表准确记录每个角色实际命中的 `provider`、`model`、`latency_ms`、Token 数与证据摘要。
- **验收-003**：【负向·鉴权失败、撤销与断网降级】填入错误 Key（返回 401）、点击撤销清空 Key 或断开网络后发起运行，系统在 25 秒内返回明确中文错误码并收敛至终态，页面保持可用且支持 10 秒内降级切入离线回放。
- **验收-004**：【安全·防 CSRF 与零明文泄露】携带外部 `Origin: https://evil.example` 调用 `POST /api/providers` 被直接拒绝（返回 HTTP 403）；修改 `base_url` 且不传新 Key 时拒绝复用旧 Key 发外网请求；全链路响应、`run.jsonl` 与 `runs.db` 不得出现任何完整 API Key 明文。

---

## 需求-002 版本化国标规则引擎与多源数据接入校验

### 需求说明
- **背景与价值**：杜绝“带病规则”与“脏数据/错单位”流入计算阶段。本需求建立以《T/CECS 788-2020》为真相源的版本化规则库，并在启动与数据导入双门禁处执行严格的结构与物理量纲校验。
- **优先级与目标结果**：P0；规则不合法直接拒绝启动并指明错误位置；多源数据（逐环明细表与区间汇总表）解析准确，自动拦截量纲错位与未知病害类型。

### 用户与场景
- **角色与终端**：检测/评估工程师与竞赛评委，在工作台数据导入区拖拽 CSV/XLSX 或一键加载内置权威算例。
- **前置条件**：`rules/cecs788_v1.json` 通过启动强校验。
- **权限范围**：前端允许切换已审核规则版本与查看规则条款详情，不允许在运行中途修改生效规则；所有规则加载、版本切换与数据入检结果均写入审计日志留痕。

### 图文说明

```mermaid
flowchart TD
  BOOT["服务启动"] --> RVAL["规则校验器 rules.py（单调性/无重叠/单位一致/条款齐全）"]
  RVAL -->|不合法 E-001| REJECT["拒绝启动并输出精确违规规则路径"]
  RVAL -->|合法| READY["加载版本化规则快照 rules_version"]
  IN["上传 CSV/XLSX 或选择内置 3 套黄金算例"] --> PARSE["多源解析（逐环明细表 / 区间三方法汇总表）"]
  PARSE --> CHECK["字段与物理量纲守卫（区分 0 与缺失 / mm↔‰D 换算 / 合理域校验）"]
  CHECK -->|缺必选列 E-104 或非法值| ERR_IN["阻断入检并高亮具体行号与列名"]
  CHECK -->|通过| SNAP["生成 input_sha256 快照与数据摘要进入编排"]
```

> **图-007 规则校验与数据入检流程图**（根据已确认需求生成的示意图）。关键标注：规则表校验先于一切计算；数据入检严格区分 `0`（已检无病害）与 `null`（未检测缺失），并核查 `mm` 与 `‰D` 物理量纲。关联规则：`决策-02`、附录 B 分级表；对应 `验收-005` ~ `验收-008`。

### 核心流程与规则
1. **国标规则表 `rules.json` 必须包含的权威条目与精确阈值**：
   - **隧道几何与分段默认参数**：`outer_diameter_mm = 6200`、`inner_diameter_mm = 5500`、`ring_width_mm = 1200`、`joint_type = "staggered" | "straight"`（错缝/通缝）、`merge_max_distance_diameters = 1.0`（即 1 倍洞径，按 `D/W` 换算环间距）、`extend_rings = 2`（5.0.9 两端延伸 1~2 环）。
   - **附录 B 五类高频定量/定性单一病害分级表（多参数按 5.0.3 就高原则）**：
     - 裂缝宽度 `b (mm)`（表 B.0.1，印 p.31）：1 级 `[0, 0.2)`、2 级 `[0.2, 0.5)`、3 级 `[0.5, 1.0)`、4 级 `[1.0, 2.0)`、5 级 `≥ 2.0`；
     - 渗漏水状态（表 B.0.2 & 表 4.3.1，印 p.7, 31）：1 级无、2 级轻微渗漏使道床恶化/钢轨腐蚀、3 级湿渍/渗水局部道床积水、4 级隧底涌流/拱部滴漏/渗泥砂影响几何尺寸、5 级水（砂）突涌淹轨/拱部线漏（`>300 滴/min`）或传至接触网；
     - 剥落剥离与压溃（表 B.0.3，印 p.32）：直径 `mm`（2 级 `<50`、3 级 `[50, 75)`、4 级 `[75, 150]`、5 级 `>150`）、深度 `mm`（3 级 `<30`、4 级 `[30, 50]`、5 级 `>50`）、压溃面积 `m²`（3 级 `<1`、4 级 `[1, 3]`、5 级 `>3`）；
     - 管片收敛直径变化量 `c (‰D)`（表 B.0.8 & 续表，印 p.34~35）：通缝 `0~5 / 5~8 / 8~12 / 12~16 / ≥16`；错缝 `0~4 / 4~6 / 6~9 / 9~12 / ≥12`；
     - 接缝张开与错台（表 B.0.9，印 p.35，按 `决策-02` 勘误放开 5 级上限）：环缝张开 `ec (mm)` `0~3 / 3~4 / 4~5 / 5~7 / ≥7`；纵缝张开 `ep (mm)` `0~2 / 2~3 / 3~4 / 4~6 / ≥6`；接缝错台 `f (mm)` `0~4 / 4~8 / 8~10 / 10~12 / ≥12`。
   - **单环 `THIR` 查表与 5 级强制规则**（表 5.0.4，印 p.21）：1~5 级 `tmax = 1, 2, 3, 4, 5`，`wi = 0, 0.1, 0.3, 0.5, null`；按病害实例逐条累加；数学四舍五入 `floor(x+0.5)`；任一 5 级病害或计算值 `>5` 强制判 `5`。
   - **三层处置措施表与 5.0.12 六条安全红线**（表 5.0.8/5.0.10/5.0.11 与 5.0.12，印 p.22~24）：逐字录入原文，每条携带 `source` 条款号与印刷页码。
2. **规则启动强校验器（`rules.py`）**：启动及切换规则版本时强制检查：① 全部数值区间严格单调递增且相邻端点无重叠/无断档；② 单位声明非空且与字段定义一致；③ 每条规则均具非空 `source` 条款出处；任一不通过抛 `E-001` 拒绝启动并输出违规字段路径。
3. **内置 3 套一键黄金算例**：
   - `case1_cecs81`：《T/CECS 788-2020》条文说明表 2 官方 81 环（`100~180 环`）完整逐环数据；
   - `case2_shanghai582`：赵帅论文第 4 章上海地铁 582 环实测与区间三方法汇总数据；
   - `case3_boundary_redline`：专为边界与红线验证构造的逐环数据集（含裂缝恰好 `0.2mm`、`4+0.5=4.5` 边界、1 条未知病害类型与 5.0.12 嵌缝悬垂 `>20cm` 红线）。
4. **物理量纲与语义守卫**：导入 CSV/XLSX（UTF-8/GBK 自动识别，单文件 ≤10MB，XLSX 解压后 ≤50MB 防压缩炸弹）时，严格校验必选列与数值有限性（拦截 `NaN/Inf`/负尺寸）；识别 `convergence_unit` 为 `mm` 时按配置外径换算为 `‰D`，若标为 `‰D` 但值 `>30` 触发 `E-201` 量纲越界告警；单元格为空记 `null`（统计缺失率并告警），明确填 `0` 记已检无病害；遇未知 `defect_type` 明确标为异常条目而不静默跳过。

### 双层状态机与边界
- **全局状态关联**：对应全局 `VALIDATING_INPUT` 状态；规则非法（`E-001`）或数据硬错（`E-104`）直接转 `FAILED` 并输出精确出错行号与字段名。
- **边界处理**：不支持老式 `.xls` 格式（明确提示转为 `.xlsx` 或 `.csv`）；空文件或无有效数据行直接拦截提示。

### 数据流转、数据契约与影响
- **逐环记录表 `records.csv` 标准列契约**：`ring_id (int), block_id (str: F/L1/L2/B1/B2/B3), defect_type (str), width_mm (float|null), depth_mm (float|null), length_m (float|null), area_m2 (float|null), diameter_mm (float|null), convergence_val (float|null), convergence_unit (str: permille_D|mm), opening_mm (float|null), dislocation_mm (float|null), leakage_state (int 1-5|null), redline_code (str|null), photo_id (str|null), note (str)`。
- **唯一事实源**：解析后的标准化输入对象计算 `input_sha256`，随当前 `rules_version` 一并写入 `runs` 表，供下游所有 Agent 与 Verifier 共享只读消费。

### 验收标准
- **验收-005**：【负向·规则篡改拒绝启动】故意将 `rules.json` 中裂缝 2 级与 3 级阈值写倒序，或删去某条规则的 `source` 字段后启动服务，系统立即拒绝启动并返回错误码 `E-001` 及精确违规路径。
- **验收-006**：【正向·官方 81 环与 582 环算例导入】一键加载 `case1_cecs81` 与 `case2_shanghai582`，界面在 1 秒内准确显示环数、病害实例条数、当前规则版本与字段完整性摘要。
- **验收-007**：【负向·物理量纲错位拦截】导入横向收敛标注单位为 `‰D` 但数值为 `20.31`（实际为 `mm`）或裂缝宽度差 1000 倍的测试表，量纲守卫阻止入检并提示越界明细与换算说明。
- **验收-008**：【边界·0/缺失与未知病害区分】导入含 1 条未知病害类型、1 个 `0` 值项和 1 个空单元格的测试表，系统明确提示未知病害异常且不得静默跳过，并分别显示 `已检无病害` 与 `缺失未检` 覆盖率。

---

## 需求-003 多模态视觉巡检智能体与人工复核门禁

### 需求说明
- **背景与价值**：承接 *Nature Communications* 2026 与赵帅论文的多模态视觉病害识别能力，同时解决纯视觉大模型“定级偏差 +G3.6、坐标偏 243px、无标尺瞎猜毫米数”的行业通病。通过“多模态视觉大模型语义识别 + OpenCV 确定性分割测量 + Harness 人工复核门禁”，实现可信、可审计的图文入台账闭环。
- **优先级与目标结果**：P0；支持隧道病害照片自动识别、掩码渲染、有标尺物理尺寸换算，并对低置信度/无标尺/安全红线强制拦截交工程师确认后入账。

### 用户与场景
- **角色与终端**：检测/评估工程师，在工作台数据准备阶段上传现场病害照片（或点击内置演示照片）并完成人工复核。
- **前置条件**：已选定或导入检测数据集（确定目标隧道环号范围）。
- **权限范围**：仅工程师拥有人工复核“确认入账 / 修正尺寸 / 驳回排除”的最终决定权；Vision Agent 禁止绕过门禁直接写入正式台账。

### 图文说明

```mermaid
flowchart LR
  IMG["上传隧道病害图（绑定 ring_id / block_id / 可选 mm_per_pixel）"] --> V_AGENT["Vision Agent（多模态 LVLM 语义识别 + bbox + 置信度 + 5.0.12 红线）"]
  V_AGENT --> CV["OpenCV 确定性引擎（ROI 自适应分割 / 骨架测宽 / 掩码叠加图）"]
  CV --> GATE{"Harness 复核门禁：confidence < 0.75 或无比例尺或命中 5.0.12 红线"}
  GATE -->|否（高置信+有标尺+无红线）| LEDGER["按 6.2.2 编 Px 号写入本次运行病害台账"]
  GATE -->|是| HITL["全局挂起 AWAITING_VISION_CONFIRM：弹出人工复核卡"]
  HITL -->|工程师确认/修正| LEDGER
  HITL -->|工程师驳回| DROP["标记 rejected 排除不入账并留痕"]
  LEDGER --> PIN["3D 隧道对应环/分块落位 Px 锚点"]
```

> **图-008 视觉双引擎与人工复核门禁状态流图**（根据已确认需求生成的示意图）。关键标注：无物理比例尺时仅输出像素占比与定性等级，绝不编造毫米数；纯文本模型或断网时自动降级为 OpenCV 区域提取 + 人工标定。关联规则：`决策-03`、国标 6.2.2 与 5.0.12；对应 `验收-009` ~ `验收-012`。

### 核心流程与规则
1. **图片接入与元数据绑定**：支持上传 JPG/PNG（单张 ≤10MB，单次最多 10 张），用户填写或选择 `ring_id`、`block_id`（`F/L1/L2/B1/B2/B3`）与可选像元比例尺 `mm_per_pixel`（默认提示国标 A.0.5 标准 `0.2 mm/pixel`，可留空）；内置 3 张真实隧道病害样例照片（渗漏水、裂缝、剥落）支持一键加载演示。
2. **双引擎识别规则**：
   - **引擎 A（Vision Agent 多模态模型）**：通过 `需求-001` 的多供应商视觉路由发送原图与国标分类提示词，强制校验返回 JSON Schema：`{defect_type, leakage_state, bbox: [x1,y1,x2,y2], redline_flags: [], confidence: 0..1, visual_summary}`；
   - **引擎 B（OpenCV 确定性图像分析）**：在 `bbox` 裁剪区域执行灰度增强、自适应阈值/形态学去噪、连通域面积提取与距离变换骨架宽度计算，输出带高清边界框与半透明像素掩码的叠加图 `Px_annotated.png`；存在 `mm_per_pixel` 时精确换算最大宽度（`mm`）、长度（`m`）或面积（`m²`）；`mm_per_pixel` 为空时输出像素面积占比与定性状态等级，尺寸字段显式记为 `null（无标尺）`。
3. **Harness 人工复核门禁（HITL）**：满足以下任一条件立即挂起进入 `AWAITING_VISION_CONFIRM`：① `confidence < 0.75`；② `mm_per_pixel` 为空；③ `redline_flags` 非空（命中 5.0.12 红线征兆）；④ 处于纯文本降级模式。复核卡左侧支持原图/掩码叠加切换，右侧允许工程师修正病害类型、渗漏状态、实测尺寸或红线勾选，点“确认入账”后生成带 `P1/P2...` 编号的正式记录并入本次运行数据。
4. **插件化检测器抽象与降级策略**：视觉检测器定义为统一接口 `BaseDefectDetector`，当前内置 `LVLMOpenCVDetector`；当无视觉模型或断网时自动切换为 `OpenCVOnlyDetector`（提取高亮异常区域 + 强制走人工标定确认）或内置图文样例回放，界面显式标明当前视觉模式。

### 双层状态机与边界
- **全局状态关联**：触发并驻留于全局 `AWAITING_VISION_CONFIRM` 状态（暂停 120s 墙钟计时）；全部待审照片完成确认或驳回后自动推进至 `PLANNING`，工程师主动点取消则进入 `CANCELLED`。
- **局部照片状态**：`UPLOADED` → `ANALYZING` → `PENDING_CONFIRM` / `AUTO_ACCEPTED` → `CONFIRMED` / `REJECTED`。
- **授权与留存边界**：单次人工确认授权仅绑定当前 `run_id + image_sha256`，发起新任务或会话失效后须重新复核恢复，支持工程师在推进前撤销误确认；被驳回照片采用软删除标记 `REJECTED` 并留存原图、模型版本、识别证据与审计日志，允许在确认阶段一键恢复重新审核；视觉识别通过内置 3 张真实病害评测样例核验通过阈值（类别命中率 100%）。

### 数据流转、数据契约与影响
- **数据流**：上传原图（计算 `image_sha256` 存至当前运行隔离目录）→ Vision Agent（记录模型版本与识别证据并写入 `llm_calls`）→ OpenCV 生成标注图与像素量测 → 人工复核写入确认事件（含原始初判与人工修正 Diff）→ 合并至标准化逐环病害表参与 `需求-004` 计算，并在 `需求-007` 3D 隧道对应管片渲染 `Px` 锚点。

### 验收标准
- **验收-009**：【正向·双引擎识别与掩码出图】配置多模态视觉模型并上传带 `0.2 mm/pixel` 比例尺的隧道裂缝或渗漏样例图，系统准确返回结构化病害类型、置信度、带高亮掩码的标注图及换算物理尺寸。
- **验收-010**：【强制门禁·低置信度与无标尺拦截】上传未填比例尺或置信度 `< 0.75` 的照片发起运行，系统状态保持 `AWAITING_VISION_CONFIRM` 并显示人工复核卡，未确认前阻止进入 `PLANNING`；确认后按 `P1` 编号写入台账并恢复推进。
- **验收-011**：【安全红线·5.0.12 视觉征兆标记】照片识别出顶部剥离掉块或拱部线漏等 5.0.12 红线征兆时，提示红线复核确认，确认后红线标记写入台账并将区间运营等级锁至 ≥4 级。
- **验收-012**：【降级·纯文本模型与断网容错】在仅配纯文本模型（如 `deepseek-chat`）或断网环境下上传照片，系统自动降级至 OpenCV 区域分割 + 人工确认模式并提示当前降级状态，不返回 500 报错。

---

## 需求-004 确定性多 Agent 编排、动态编程与受限执行沙箱

### 需求说明
- **背景与价值**：落实“编排器定流程、Coder 写可复核代码、沙箱受限执行”的核心 Harness 骨架，彻底消除大模型心算幻觉，同时让每条计算逻辑对应到白纸黑字的 Python 代码行与国标条款。
- **优先级与目标结果**：P0；单一状态机掌控全流程，Planner 输出合法 JSON 计划，Coder 实时编写带 `@rule` 锚点的 `calc_agent.py`，AST 静态门禁与受限子进程沙箱零逃逸执行。

### 用户与场景
- **角色与终端**：系统编排器自动执行；工程师与评委在工作台实时观看 SSE 时间轴推进。
- **前置条件**：输入数据与视觉照片均已通过入检与复核确认。
- **权限范围**：Coder 仅能调用白名单标准库与 `tunnel_sdk`，严禁执行网络、子进程、系统命令与工作目录外文件读写。

### 图文说明

```mermaid
sequenceDiagram
  participant O as Harness 编排总控
  participant P as Planner 智能体
  participant C as Coder 智能体
  participant A as AST 静态安全门禁
  participant S as 受限子进程沙箱
  participant V as 独立 Verifier

  O->>P: 传入数据摘要 + rules_version + 可选方法
  P-->>O: 返回 JSON 执行计划（子任务 ≤ 4）
  O->>C: 传入计划 + rules.json 摘要 + tunnel_sdk 清单 + 样例
  C-->>O: 生成 calc_agent.py（含 # @rule[条款ID] 锚点）
  O->>A: ast.parse 语法与危险调用白名单审查
  alt AST 门禁不通过
    A-->>O: 返回安全/语法违规清单（E-301）
  else AST 门禁通过
    O->>S: 隔离临时目录运行（20s / 512MB / 清洗环境变量）
    S-->>O: 返回 exit_code + stdout/stderr + result.json
    O->>V: 移交结果进入独立确定性验算
  end
```

> **图-009 多 Agent 编排与受限沙箱执行序列图**（根据已确认需求生成的示意图）。关键标注：Agent 之间零直接通信，全部经编排器校验与中转；沙箱严禁继承宿主机 API Key 等敏感环境变量。关联规则：`决策-01`、AST 安全白名单与沙箱限额；对应 `验收-013` ~ `验收-016`。

### 核心流程与规则
1. **单任务串行锁**：编排器持有进程级运行锁，当前存在非终态 `run` 时，新的 `POST /api/runs` 请求直接返回 HTTP 409 中文提示，前端按钮置灰防重复提交。
2. **PLANNING（Planner Agent）**：接收数据列统计、环号范围、接缝类型、规则版本号，输出严格 JSON `{tasks: [{id, title, method, rule_refs}], applicable_methods: [], warnings: []}`，硬约束 `1 ≤ len(tasks) ≤ 4`；Schema 校验失败时携带校验错误信息自动重试 `1` 次，仍失败直接转 `FAILED`。
3. **GENERATING（Coder Agent）**：根据计划、规则表与 `tunnel_sdk` 接口说明，动态生成 `80~150` 行独立可运行脚本 `calc_agent.py`。硬性约定：① 只能从沙箱目录读取 `input.json` 与 `rules.json`，将结果写入同目录 `result.json`；② 每个核心判定块上方必须写规范注释 `# @rule[T/CECS788-5.0.4]` 等条款锚点，供 `tools/trace.py` 提取精确行号；③ 返工轮次（`round = 2, 3`）接收上一轮脚本与 Reviewer 定向修复指令，针对性修改缺陷行。
4. **STATIC_CHECKING（AST 静态门禁 + 运行时审计钩子）**：用 Python `ast` 模块解析源码，执行强制白名单策略：① 仅允许导入 `json, math, statistics, collections, itertools, decimal, tunnel_sdk`（**v3.0 已移除 `pathlib` 放行，文件读写统一走 `tunnel_sdk.load_json_file`/`save_json_file` 白名单封装**）；② 禁止出现 `os, sys, subprocess, socket, urllib, http, requests, shutil, ctypes, importlib, pickle` 以及 `eval, exec, compile, __import__, getattr` 与模块逃逸属性（如 `collections._sys`、`re.sys`、任意 `__*__` 双下划线访问）；③ `open()` 仅允许读写字面量白名单文件名 `input.json`/`rules.json`/`result.json`。违规直接截断报 `E-301` 转 `ROUTING`。
5. **EXECUTING（受限子进程沙箱）**：
   - 每次轮次创建独立隔离目录 `data/runs/<run_id>/round_<r>/`，写入只读快照 `input.json` 与 `rules.json`；
   - 通过独立子进程执行 `python3 -I`，注入运行时 `sys.addaudithook` 钩子阻断任意进程派生/网络套接字/工作目录外文件读写，硬超时 `20s`，搭配父进程 `psutil` 512MB RSS 看门狗防止 macOS `mmap` 绕过 `RLIMIT_DATA`，环境变量仅保留白名单 `{PATH, PYTHONUTF8: "1", PYTHONIOENCODING: "utf-8", PYTHONPATH: <sdk_dir>}`，**彻底剥离一切 API Key 与宿主机凭据**，并对 `stderr` 执行宿主机路径脱敏；
   - 交付阶段额外生成独立零依赖 `offline_bundle.zip`（内含 `calc_agent.py`、`tunnel_sdk.py`、`input.json`、`rules.json`、`verify_result.json` 与 `README.txt`），支持任意机器解压直接 `python3 calc_agent.py` 100% 脱机复现。

### 双层状态机与边界
- **全局状态覆盖**：驱动 `PLANNING → GENERATING → STATIC_CHECKING → EXECUTING`。
- **异常、降级与人工边界**：超时（`>20s`）立刻 `kill` 子进程组，记录 `outcome = timeout` 并转 `ROUTING`；非 0 退出码采集完整 `stderr` traceback 截断至 `4KB` 转 `ROUTING`；每次生成的脚本、模型版本、Prompt 版本与沙箱输出均作为证据落盘，经 3 套内置黄金数据集评测通过阈值（一致率 100%）；当 3 轮内仍未通过或模型不可用时降级为失败报告并交工程师人工复核介入；进程异常重启时，启动钩子将所有残留运行中任务统一收敛为 `FAILED（服务中断）` 并释放锁。

### 数据流转、数据契约与影响
- **轮次代码表 `code_revisions` 字段**：`rev_id, run_id, round, code_text, line_count, rule_anchors_json, ast_passed, ast_errors_json, diff_from_prev, exit_code, exec_ms, created_at`。
- **下游消费者**：`EXECUTING` 产出的 `result.json` 与执行日志送入 `需求-005` 独立 Verifier；`@rule` 行号映射送入 `需求-008` 溯源抽屉。

### 验收标准
- **验收-013**：【正向·计划与带锚点脚本生成】运行 `case1_cecs81` 时，Planner 返回 ≤4 项合法 JSON 计划，Coder 生成通过 `ast.parse` 的 `calc_agent.py` 且包含至少 5 处有效 `# @rule[...]` 锚点，沙箱在 20 秒内以退出码 0 写入合法 `result.json`。
- **验收-014**：【安全·AST 静态门禁拦截危险代码】向门禁注入含 `import socket`、`subprocess.run` 或 `open('/etc/passwd')` 的测试脚本，AST 门禁 100% 拒绝并记录 `E-301`，不得启动任何子进程。
- **验收-015**：【安全·沙箱超时与环境变量清洗】运行死循环脚本在 20 秒内被强制终止并释放子进程；在沙箱内检测环境变量确认不含 `DEEPSEEK_API_KEY`、`DASHSCOPE_API_KEY` 等任何凭据。
- **验收-016**：【边界·并发互斥锁】在任务运行期间并发发起第二个 `POST /api/runs` 请求，后端返回 HTTP 409 繁忙提示且保持正在执行的任务状态与文件目录不受干扰。

---

## 需求-005 独立确定性验算、归因打回修复与 5 类故障演练台

### 需求说明
- **背景与价值**：践行“模型绝不当自己裁判”的 Harness 第一原则。通过纯代码独立 Verifier（不变量 + `calc_oracle.py` 逐项对拍）捕获所有数值、量纲、语法与逻辑偏差，交由 Reviewer 精准归因并驱动 Coder 在最多 3 轮内自动修复；同时内置 5 类比赛现场一键故障演练包，直观证明系统在扰动下的自愈力。
- **优先级与目标结果**：P0；对拍与不变量校验零漏放，5 类故障包 100% 按预期拦截或第 2 轮自动修复并输出红绿代码 Diff，超 3 轮强制收敛失败报告。

### 用户与场景
- **角色与终端**：竞赛评委与检测工程师，在工作台顶部“故障演练”控件选择正常模式或任一故障包触发演示。
- **前置条件**：已完成 `需求-002` 与 `需求-004`；人工编写并经单测锁死的 `calc_oracle.py` 已就绪。
- **权限范围**：对错判定权 100% 归属确定性 Verifier；轮次计数与终止权 100% 归属编排器；全部校验差异、错误路由决策与轮次 Diff 均写入审计日志留痕，超限失败自动交由人工复核处理。

### 图文说明

```mermaid
flowchart TD
  RES["沙箱输出 result.json + stderr"] --> V1["层 1：输出 Schema 完整性校验"]
  V1 --> V2["层 2：工程与数学不变量校验（5 级短路 / 5.0.12 红线 / 隶属度和=1 / 非 NaN / 量纲域）"]
  V2 --> V3["层 3：独立 calc_oracle.py 逐项对拍（81 环 THIR + 对策区段 + 三方法数值）"]
  V3 -->|0 差异全部通过| PASS["推进 SYNTHESIZING（验算锁死）"]
  V3 -->|存在差异或前层失败| REV["唤醒 Reviewer Agent（仅传差异清单，隐藏当前轮次）"]
  REV --> DEC{"编排器判轮次：round < 3"}
  DEC -->|是| REDO["round+1 退回 Coder/Planner 定向修复 → 计算两轮代码 Diff"]
  DEC -->|否（达到 3 轮上限）| FAIL["强制收敛 FAILED → 输出失败诊断报告"]
```

> **图-010 验算对拍与受控打回自修复循环图**（根据已确认需求生成的示意图）。关键标注：Reviewer 不知晓轮次，防止模型规避上限；每一轮代码改动自动生成 unified diff 落库并在前端红绿高亮。关联规则：三层 Verifier 与 5 类标准故障包；对应 `验收-017` ~ `验收-021`。

### 核心流程与规则
1. **三层独立确定性 Verifier（严禁调用 LLM）**：
   - **层 1（结构完整性）**：校验 `result.json` 存在、无非法 `NaN/Infinity`、必备键（`ring_results, countermeasure_sections, section_level, interval_level, redline_triggered, measures, cross_methods`）齐全。
   - **层 2（业务与数学不变量）**：
     - 单环 `THIR ∈ {1,2,3,4,5}`，若该环含任一 5 级单病害则 `THIR` 必为 `5`；
     - 区间健康度等于所有对策区段健康度最大值；若触发 5.0.12 任一红线则运营管理措施必 ≥4 级；
     - 云-Copula 综合隶属度 5 分量均 `≥0` 且总和在 `[0.9999, 1.0001]`，极危超限输入绝不允许全部归零误判为 1~2 级；
     - TSI 输入收敛必须已完成 `‰D` 换算（数值 `<30`）且输出为有限实数。
   - **层 3（人工参考实现 `calc_oracle.py` 逐项对拍）**：独立运行人工检定好的 `calc_oracle.py`，逐环对比单环 `THIR`、逐段对比 5.0.9 对策区段起止环与等级、逐项对比云-Copula 与 TSI 数值（浮点容差 `1e-4`），输出 `{consistent_count, mismatch_count, diffs: [{scope, ring_id, key, agent_val, oracle_val, rule_id}]}`。
2. **Reviewer 归因与轮次硬控**：
   - 仅当 AST 门禁、沙箱执行或 Verifier 失败时调用 Reviewer，入参仅含错误码、traceback 与 `diffs` 清单（**绝对不传 `round` 字段**）；
   - Reviewer 输出严格 JSON `{verdict: "reject", error_code, root_cause, target_agent: "coder"|"planner", fix_instructions}`；
   - 编排器检查 `round < 3` 时递增轮次并退回目标 Agent，新脚本生成后由 `difflib.unified_diff` 计算相邻轮次差异并存入 `code_revisions`；若 `round >= 3` 强制收敛 `FAILED` 并生成含全部历史轮次与差异清单的失败报告。
3. **5 类比赛现场标准故障注入演练包**：

| 故障包 | 错误码 | 注入机制（仅在明确选择演练时激活） | 预期拦截层 | 预期系统行为与恢复结果 |
|---|---|---|---|---|
| 故障一·缺关键监测列 | `E-104` | 从输入表剥离 `width_mm` 或收敛核心列 | 数据入检 / Planner | 立即拦截报 `E-104`，指出缺失列名并阻断带病计算或定向打回修正映射 |
| 故障二·物理量纲错位 | `E-201` | 注入横向收敛 `20.31 mm` 错标为 `‰D`（重现赵帅 4.6.1 错算 1.54 分坑）或裂缝宽差 1000 倍 | 量纲守卫 / Verifier | 命中 `E-201`，Reviewer 退回 Coder 补齐按外径 `6200mm` 换算，第 2 轮验算通过（TSI 回归 `3.97`） |
| 故障三·脚本语法/运行崩溃 | `E-301` | 第 1 轮在生成脚本注入语法错或除零异常 | AST 门禁 / 沙箱 | 捕获精准行号与 traceback，报 `E-301`，Reviewer 退回 Coder 第 2 轮自动修复并展示代码 Diff |
| 故障四·边界逻辑偏差 | `E-401` | 第 1 轮将 `round_half_up` 篡改为 Python 默认银行家舍入 `round(4.5)=4`（致 112/116 环错算为 4 级） | `calc_oracle` 逐项对拍 | 抓出 `ring 112/116: agent=4 vs oracle=5`，3D 视图高亮异常环，打回 Coder 第 2 轮修复并在 3D 变色归正 |
| 故障五·规则表篡改拦截 | `E-001` | 模拟加载阈值倒序或缺失 `source` 条款号的损坏规则表 | 规则校验器 `rules.py` | 启动/执行前立即拒绝并标出违规规则条目路径，绝不放行计算 |

### 双层状态机与边界
- **全局状态覆盖**：管理 `VERIFYING → SYNTHESIZING` 或 `VERIFYING → ROUTING → GENERATING/PLANNING/FAILED`。
- **防伪、对账与降级边界**：每轮校验记录绑定唯一键 `run_id + round`、模型版本与 `rules_version`（有效时间窗口为单次运行 120s 墙钟内，任务取消、撤销或失效后立即作废不复用，并守住安全隔离边界）；采用“确定性 Oracle 独立对账核对 + 隐藏轮次反作弊”机制杜绝大模型自判或伪造通过；以 5 类标准故障包作为固定评测通过阈值（拦截与自修复率 100%）；Reviewer 输出非法 JSON 时重试 1 次，仍失败则降级使用编排器确定性路由兜底（按错误码静态退回 `coder`），超 3 轮输出完整证据链供人工复核。

### 数据流转、数据契约与影响
- **校验报告 `verify_result.json`**：汇总三层校验明细、每轮 `diffs` 列表、最终一致项数与总轮次，作为核心证据写入 `artifacts` 表供下载，也通过 SSE 实时推送异常环列表驱动 `需求-007` 3D 视图异常高亮。

### 验收标准
- **验收-017**：【故障一与故障五拦截】触发 `E-104`（缺列）与 `E-001`（规则篡改）演练包，系统 100% 在计算前拒绝放行并显示对应错误码与精确字段/规则路径。
- **验收-018**：【故障二量纲纠偏】触发 `E-201`（`20.31 mm` 错作 `‰D`），系统记录量纲异常并打回重写，第 2 轮自动补齐外径换算并通过对拍，返回修正后 `TSI = 3.97`。
- **验收-019**：【故障三语法崩溃自修复】触发 `E-301`，AST/沙箱准确记录异常，Reviewer 退回 Coder 后第 2 轮自动修复通过，界面显示两轮红绿代码 Diff。
- **验收-020**：【故障四边界逻辑对拍纠偏】在官方 81 环算例触发 `E-401`（`round(4.5)=4`），Oracle 对拍精准记录 112 环与 116 环偏差并打回，第 2 轮修复后返回 81/81 环与 3 个对策区段 100% 一致状态。
- **验收-021**：【终态上限保护】强制模拟连续 3 轮均无法修复的故障，系统在第 3 轮结束后立即收敛至 `FAILED` 状态并生成失败诊断报告，不得进入第 4 轮。

---

## 需求-006 区间多方法交叉诊断、国标 9 段报告与四类产物交付

### 需求说明
- **背景与价值**：单靠国标极值法会过度维修，单靠学术融合模型又可能掩盖局部单环险情。本需求在锁死验算数值的基础上，提供“国标法 + 云-Copula-证据理论 + TSI”三方法交叉诊断仲裁，自动生成符合《T/CECS 788-2020》6.4.3 的 9 段式中文正式报告，并打包四类可脱机复核产物。
- **优先级与目标结果**：P0；三方法数值经 `tunnel_sdk` 与 Verifier 锁死且彻底修复旧版算法误判，Reporter 产出 9 段中文报告且零数字篡改，四产物带 `sha256` 可完整下载。

### 用户与场景
- **角色与终端**：检测/评估工程师与评委，在运行完成后于工作台阅读报告、查看三方法对比表并下载四类交付文件。
- **前置条件**：全局状态已通过 `VERIFYING` 进入 `SYNTHESIZING`。
- **权限范围**：Reporter 仅拥有文本撰写与分歧解释权，严禁改动锁死 JSON 中的任何数字与等级。

### 图文说明

```mermaid
flowchart LR
  LOCK["Verifier 锁死结果 JSON（国标 THIR + 对策区段 + 云-Copula + TSI）"] --> REP["Reporter 报告仲裁智能体"]
  RULES["国标 6.4.3 模板 + 表 5.0.8/5.0.10/5.0.11 原文"] --> REP
  REP --> NUM_GUARD["后置数字锁死核验（核对报告内关键数值与锁死 JSON 一致）"]
  NUM_GUARD -->|一致| PACK["四产物打包与 sha256 入库"]
  NUM_GUARD -->|检测到数字偏离| FIX["自动以确定性模板回填锁死数字并记录告警"]
  FIX --> PACK
  PACK --> A1["report.md（国标 9 段中文报告）"]
  PACK --> A2["calc_agent.py（可脱机复算脚本）"]
  PACK --> A3["run.jsonl（全链路审计日志）"]
  PACK --> A4["verify_result.json（对拍与 Diff 报告）"]
```

> **图-011 三方法交叉诊断与报告锁数生成数据流图**（根据已确认需求生成的示意图）。关键标注：报告生成后增加确定性数字核验门禁，确保大模型润色绝不改写任何验算数字。关联规则：三方法口径修正与国标 6.4.3 报告结构；对应 `验收-022` ~ `验收-025`。

### 核心流程与规则
1. **区间三方法交叉诊断与旧版缺陷彻底修复（固化于 `tunnel_sdk`）**：
   - **国标法 `T/CECS 788-2020`**：输出逐环 `THIR`、5.0.9 对策区段清单（起止环、环数、健康度、表 5.0.10 保养措施与实施时期）、区间健康度、5.0.12 红线命中明细及表 5.0.11 运营管理措施。
   - **云-Copula-证据理论**：① 完整接入全部 5 个二级指标（补齐旧版遗漏的 `X5` 剥落二级融合）；② 对全部 11 个三级指标按正确单调方向开启半正态云超上限截断（正向指标超 Ⅴ 级期望取 Ⅴ 级=1，逆向指标 `X33/X34` 低于 Ⅴ 级期望取 Ⅴ 级=1），杜绝极危超限被清零误判健康；③ 默认采用规范修正口径（`En=0.0333`）同时输出论文复现对照值与 D-S 冲突系数 $K$（$K > 0.5$ 时显式提示高冲突告警）。
   - **TSI 隧道服役性能指标**：① 强制按外径换算 `cave` 为 `‰D`（上海 582 环算得正确值 `3.97`，同步给出未换算对照警示 `2.43`）；② 内置 40 组上海地铁样本 NIPALS PLS 回归（支持输出 Q² 路径与成分数对照），若用户提供带专家评分 `TSR` 的第 41 组样本则真正纳入训练集重拟合系数，无 `TSR` 时仅预测不训练；③ 报告文案全部按实际输入动态生成，零硬编码假注释。
2. **国标 6.4.3 九段式中文报告结构（`report.md`）**：
   1. 工程概况；2. 检测目的与数据来源概述；3. 评定依据与规则版本（列出 `T/CECS 788-2020` 及论文出处）；4. 检测与评估方法（含多 Agent 与视觉双引擎说明）；5. 检测工作量与数据完整性统计；6. 逐环健康度评定、对策区段划分与三方法交叉对比分析（含空间粒度对齐仲裁说明）；7. 结论、养护维修建议（表 5.0.8/5.0.10）与运营管理措施（表 5.0.11 + 5.0.12 红线）；8. 审计元数据（运行 ID、输入哈希、耗时、核验状态与签发栏占位）；9. 附录（重点环号清单、病害实拍 `Px` 索引与独立脚本复核说明）。
3. **后置数字锁死护栏**：`report.md` 生成后，确定性脚本扫描报告中的核心数值（区间等级、对策区段起止环、5 级环数、云-Copula 等级与主隶属度、TSI 值），与锁死 JSON 存在任何偏差时自动回填确定性表格模板并记入审计日志。
4. **四类产物安全下载**：全部产物写入当前运行目录并计算 `sha256` 与字节数登记入 `artifacts` 表；下载接口仅允许按白名单文件名 `{report.md, calc_agent.py, run.jsonl, verify_result.json}` 读取，附加 `X-Content-Type-Options: nosniff` 防路径遍历。

### 双层状态机与边界
- **全局状态覆盖**：`SYNTHESIZING → DELIVERED`；若 Reporter 两次调用均超时或返回空内容，降级使用确定性报告模板填充锁死结果生成完整 `report.md`（标注“确定性模板成稿”）以确保交付闭环不中断；正式报告第 8 节固定留出工程师签发栏，最终法律签字权归属人工复核人员。

### 数据流转、数据契约与影响
- 消费 `VERIFYING` 锁死结果、视觉 `Px` 索引与 `rules.json` 条文（统计口径：数据源为本次 `run_id` 唯一事实源，统计时间窗为当次输入区间数据，按 `ring_id` 去重，计算公式分别遵循国标式 5.0.4、论文式 4.26/4.27 与 TSI 式 21，交付即固化刷新）；写入 `artifacts` 表与磁盘产物文件，经 3 套黄金用例评测核验；为 `需求-007` 报告阅读器及 `需求-008` 溯源抽屉提供结构化锚点（每个关键数字携带 `data-trace-id`）。

### 验收标准
- **验收-022**：【正向·三方法数值与量纲正确】运行 `case1_cecs81` 返回 5 级对策区段 `110~160 环` 及 3 级区段 `100~109 环`、`161~180 环`；运行 `case2_shanghai582` 显示修正后 `TSI = 3.97`（并提示未换算误算对照 `2.43`）与云-Copula 准确隶属度。
- **验收-023**：【安全·消除旧版反向误判】构造沉降 `200mm`、收敛 `150mm` 极危样本与严重剥落（直径 `160mm`、深度 `55mm`）样本，云-Copula 准确计入 `X5` 剥落并返回高危等级（Ⅳ/Ⅴ 级），不得因超限归零误判健康。
- **验收-024**：【正向·9 段报告与数字锁死】生成的 `report.md` 完整包含国标 6.4.3 规定的 9 个章节、人工复核签发栏与三方法分歧仲裁说明，报告内全部关键指标与 `verify_result.json` 锁死数字 100% 一致；若 Reporter 超时则自动降级为确定性模板成稿。
- **验收-025**：【正向·四产物完整下载与脱机复算】界面四个产物卡片均可点击下载且返回非空文件、`sha256` 与数据库记录一致；下载的 `calc_agent.py` 在脱离 Web 服务的终端中直接运行可复现相同结果，非法文件名请求返回 HTTP 404 拒绝。

---

## 需求-007 3D 盾构隧道数字孪生与 2D 国标展布图双视图联动工作台

### 需求说明
- **背景与价值**：取代旧版割裂的英文聊天框，构建一个安静、精密、一眼即专业且直击答辩评委的**全中文工程诊断工作台**。以 Three.js 程序化 3D 盾构管片模型和 2D 国标图 C.0.13 展开图作为空间主画布，将多 Agent 推演过程、验算打回纠偏、对策区段合并与四级溯源直观呈现在同一闭环界面。
- **优先级与目标结果**：P0；全中文零混排、零内部文案暴露、3D/2D 双向联动流畅 60fps、SSE 实时驱动 4 幕视觉反馈、五态齐全并通过真实浏览器验收。

### 用户与场景
- **角色与终端**：检测/评估工程师与竞赛评委，桌面端宽屏浏览器（≥1280px，推荐 1440px/1920px）。
- **前置条件**：FastAPI 托管前端编译后的静态包，访问 `http://127.0.0.1:8000/` 即可使用。
- **权限范围**：前端只负责呈现、筛选、视图切换与通过受审 API 发起动作，绝不在浏览器端做业务对错判断；所有触发运行的交互动作均由后端写入审计日志留痕，视图筛选与对策区段合并展示仅作用于只读渲染态、不修改或删除留存原始记录，清空筛选即可一键恢复全量视角。

### 图文说明

```mermaid
flowchart TB
  TOP["顶部工具栏：数据集选择/拖拽导入 · 病害照片上传 · 规则版本 · 故障演练开关 · 模型配置 · 回放模式徽标 · 开始诊断"]
  subgraph MAIN["主工作区（信息密度合理，一页一个视觉重心）"]
    LEFT["中央主画布：3D 盾构错缝管片（纵剖半壳/整环透视）↔ 2D 国标图 C.0.13 展布图 + 等级/病害筛选条 + 对策区段标尺"]
    RIGHT["右侧协同栏（Tab 切换）：① 实时多 Agent 推演时间轴（SSE） ② 视觉复核队列 ③ 选中环/数字四级溯源抽屉（条款+代码行+Diff+照片+日志）"]
  end
  BOT["底部成果区：三方法交叉诊断摘要卡 + 9 段中文报告阅读器（数字可点击溯源）+ 四类产物一键下载"]

  TOP --> MAIN
  LEFT <-->|点击环/区段/筛选 双向联动| RIGHT
  LEFT <-->|点击报告区段 3D 镜头飞移聚焦| BOT
  RIGHT <-->|点击数字 展开四级溯源| BOT
```

> **图-012 前端工作台信息架构与四向联动交互图**（根据已确认需求生成的示意图）。关键标注：全页唯一视觉重心为中央 3D/2D 盾构空间画布；所有图标统一使用 Lucide 图标库，全程零 emoji、零英文开发术语、零本地路径暴露。关联规则：四幕 SSE 联动、四向点击闭环与五态覆盖；对应 `验收-026` ~ `验收-029`。

### 核心流程与规则
1. **全中文可见文案与反杂乱硬规范**：
   - 全站严格全中文专业工程用语，禁止出现英文控件标题与中英混排；
   - 严禁在页面展示 `Mock`、`原型`、`占位`、`API`、`output/`、`generated_code/`、`API_KEY.txt`、`rules only`、Python 异常类名等内部实现信息；
   - 图标单一来源（Lucide），全程零 emoji；数值全部采用等宽数字（`tabular-nums`）；状态色严格收敛在 ≤5 种去饱和工程色（未算：混凝土灰；1 级：冷岩灰绿；2 级：低饱和钢蓝；3 级：克制琥珀黄；4 级：沉稳焦橙；5 级：工程警示红）。
2. **Three.js 3D 盾构数字孪生与 2D 展布图三视图**：
   - 程序化生成真实错缝 6 块管片（`F/L1/L2/B1/B2/B3`），采用 `InstancedMesh` 批处理渲染确保 1~200 环稳跑 60fps、零外部重资产；
   - 支持「纵剖半壳视图（默认）/ 整环透视视图 / 2D 国标图 C.0.13 管片展开图」一键切换，切换时保持当前选中环号与筛选条件同步；
   - 浏览器无 WebGL 上下文或发生渲染异常时自动无缝降级为 2D 国标展布图；系统开启“减弱动态效果”时关闭相机飞移过渡动画，直接精准定位。
3. **v4.0 准备先行单轴三页式工程布局与多智能体大白话协作闭环**：
   - 取消独立封面页与「3 分钟答辩引导模式」，顶部 62px 极简四组导航（品牌+算例切换 ｜ `工作台 / 评估报告 / 归档与工具` ｜ 单个动态主操作按钮：`开始诊断 / 终止运行 / 去确认照片 / 新建诊断`）；
   - 「工作台」严格区分**准备态**与**运行/结果态**：① **默认打开首页即为空白「新建盾构隧道健康诊断」准备态**（左卡直接拖拽上传 CSV/Excel 或切换内置算例；右卡直接拖拽上传本地病害照片并设置环号/管片块/比例尺、快捷体验示例照片与单张移除/清空；底部汇总本次清单与 4 智能体分工并一键「开始多智能体诊断」；右上角提供按需「查看当前算例已有归档」入口，绝不新旧串台）；② **启动诊断或查看归档后**进入全景 3D 视口（保留原版 Three.js 点云、剖切、铁轨与病害标框，底色 `#131B29`，采用零延迟 Mac 触控板方案 A 手势：双指平移、三指/按住拖动旋转并自动对齐前方隧道轴心、双指捏合指哪缩放；运行中触发人工复核时自动切为宽画幅照片复核台）+ 下方左右双卡（左卡 4 步大白话多智能体协作进度与红绿源码对比弹窗；右卡纯粹展示待确认照片或当前选中环病害详情，不再隐藏任何上传入口）；
   - 「评估报告」提供左目录 + 中宽幅三体系对比表（含云-Copula 五维分布与 TSI 40→41 组 PLS 重拟合）+ 全部可检索溯源锚点 + 9 段完整报告正文，点击任意锚点按需展开右侧四级证据溯源栏；
   - 「归档与工具」归拢历史归档与双运行对比、3 轮确定性压测与 6 类查错演练、国标条款检索与模型路由配置。
4. **SSE 驱动的四幕视觉联动**：
   - **第一幕（导入与视觉入账）**：数据载入即按实际环号生成素模管片与纵轴环号标尺；照片经复核确认后在对应环号与分块落下 `Px` 锚点；
   - **第二幕（验算与异常纠偏）**：执行完成逐环着色；若 Verifier/故障注入发现异常环（如 112/116 环），3D 隧道对应环立亮静态告警虚线框，第 2 轮修复通过后实时变色归正为 5 级警示红；
   - **第三幕（对策区段与红线）**：通过后在 3D 隧道外围渲染 5.0.9 对策区段工程标尺框（如 `110~160 环 · 5 级大修段`），触发 5.0.12 红线的环顶部显示醒目红线徽标；
   - **第四幕（四向联动交互）**：点击 3D 环 / 2D 分块 ↔ 报告对策区段与数字 ↔ 右侧四级溯源抽屉 ↔ 顶部健康度与病害类型筛选器（非目标环降低透明度退灰凸显高危聚集区）。
4. **完整五态覆盖**：① 默认空态（清晰引导一键加载官方 81 环算例或拖拽导入）；② 展开/运行态（时间轴逐条滚动、按钮防重入置灰、3D 实时推进）；③ 确认态（视觉人工复核模态/抽屉、故障演练确认提示）；④ 交付态（摘要卡、9 段报告、四产物可下载）；⑤ 错误/失败/断网态（明确中文原因、一键切换离线回放，绝不永久停在“执行中”）。

### 双层状态机与边界
- **全局状态映射**：前端只读订阅全局 `run.status` 与 SSE 事件，实时映射对应视觉状态，绝不本地伪造成功状态。
- **局部 UI 状态**：`viewMode (cutaway3d | full3d | unfold2d)`、`selectedRingId`、`selectedTraceId`、`filterGrades[]`、`filterDefectTypes[]`、`activeRightTab (timeline | vision | trace)`、`replayMode (bool)`。

### 数据流转、数据契约与影响
- 仅消费后端 REST 接口与 `/api/runs/{id}/events`（SSE）；通过 React 单向数据流维护状态真相，筛选与切换必须真实驱动 3D 材质透明度、2D SVG 节点与表格列表更新。

### 验收标准
- **验收-026**：【正向·三视图切换与 WebGL 降级】在真实浏览器打开工作台加载 81 环算例，3D 纵剖半壳、整环透视与 2D 国标展布图切换流畅且保持数据同步；模拟禁用 WebGL 时自动降级显示 2D 展布图且控制台 0 报错。
- **验收-027**：【正向·SSE 实时联动与纠偏变色】运行故障四（`E-401`），界面实时显示第 1 轮 112/116 环告警虚线框，第 2 轮修复后两环颜色由 4 级焦橙翻转为 5 级警示红并显示 `110~160 环` 对策区段标尺。
- **验收-028**：【正向·四向点击与筛选真实联动】点击 3D 中第 112 环右侧立即显示该环算式、国标条款与代码行；点击报告中 `161~180 环` 对策区段 3D 镜头聚焦该段；勾选“仅看 5 级环”后 3D 视图、2D 展布图与清单同步过滤，取消勾选即恢复全量视图。
- **验收-029**：【负向与质量门禁·五态与可见文案审查】在真实浏览器逐一检查默认、运行展开、视觉确认、空状态、错误/回放五态，验证控制台 0 报错、1280px/1440px 无横向溢出、零 emoji、零英文混杂、不得泄露任何内部路径或调试文案。

---

## 需求-008 全链路 SQLite 运行日志审计、四级溯源穿透与离线回放

### 需求说明
- **背景与价值**：把“可追溯、可复现、可审计、断网兜底”从口头承诺变成可随时点击核查的工程事实。单文件 SQLite 持久化记录每一次运行的全部输入、模型调用、轮次代码 Diff、验算结果与产物哈希，支撑报告数字与 3D 管片的一键四级穿透溯源，以及断网 10 秒内切入真实历史回放。
- **优先级与目标结果**：P0；5 张审计表只追加落盘、四级溯源精确命中代码行与 Diff、同输入连跑 3 次可双次比对、断网回放完整重演且显式标识“回放模式”。

### 用户与场景
- **角色与终端**：竞赛评委与复核工程师，在工作台点击任意报告数字/3D 环查看溯源，或打开“历史记录与回放”抽屉对比两次运行、启动断网回放。
- **前置条件**：本地 `data/runs.db` 已自动初始化（零外部数据库服务、零复杂 ORM）。
- **权限范围**：历史审计记录只读不可篡改。

### 图文说明

```mermaid
erDiagram
  runs ||--o{ events : "包含事件流"
  runs ||--o{ llm_calls : "包含模型调用"
  runs ||--o{ code_revisions : "包含各轮脚本与Diff"
  runs ||--o{ artifacts : "包含四类产物"

  runs {
    string id PK
    string input_sha256
    string rules_version
    string status
    int rounds
    string fault_mode
    string started_at
    string ended_at
  }
  events {
    int seq PK
    string run_id FK
    string type
    int round
    string state
    string payload_json
    string msg
    float elapsed_s
  }
  llm_calls {
    string call_id PK
    string run_id FK
    int round
    string agent_role
    string provider
    string model
    int prompt_tokens
    int completion_tokens
    int latency_ms
    string status
    string error_code
  }
  code_revisions {
    int rev_id PK
    string run_id FK
    int round
    int line_count
    string rule_anchors_json
    string diff_from_prev
    int exit_code
    int exec_ms
  }
  artifacts {
    string run_id FK
    string name
    string rel_path
    string sha256
    int bytes
  }
```

> **图-013 SQLite 审计数据模型与四级溯源实体关系图**（根据已确认需求生成的示意图）。关键标注：单文件 `data/runs.db` 仅做只追加审计与回放支撑，单次运行记录体积控制在 `< 500 KB`。关联规则：四级溯源穿透与离线回放；对应 `验收-030` ~ `验收-032`。

### 核心流程与规则
1. **单文件 SQLite 持久化**：服务启动自动校验并创建 `data/runs.db` 五张表（见 `图-013`），开启 WAL 模式保障读写稳定；所有写入采用事务，禁止覆盖历史 `run_id`。
2. **四级溯源穿透链路**：
   - 解析器 `tools/trace.py` 扫描最终通过的 `calc_agent.py` 中 `# @rule[条款ID]` 锚点，自动生成 `{trace_id → {value, formula, rule_id, rule_title, rule_page, rule_excerpt, code_start_line, code_end_line, code_snippet, round_diff, llm_call_ids, event_seqs}}` 映射表；
   - 点击报告中任意关键数字（区间等级、对策区段、TSI、云-Copula 分数）或 3D 隧道任意一环，右侧溯源抽屉四段式呈现：① 数值与算式分解；② 国标/论文条款原文与印刷页码；③ `calc_agent.py` 带行号高亮代码段及多轮红绿 Diff 切换；④ 关联的供应商/模型/耗时/Token 与运行事件日志（如有 `Px` 照片同步内嵌标注图）。
3. **历史运行管理与双运行对比**：列表展示历史运行（时间、数据集、`input_sha256` 前 8 位、规则版本、轮次、终态、耗时），支持勾选任意两条历史运行并排比对：输出哈希相同提示、各指标数值差（0 差标绿）、轮次与耗时对照。
4. **断网离线回放模式**：选择任意已归档的真实 `run_id` 点击“离线回放”（或在网络异常提示条一键进入），服务端按历史 `events` 表逐条以平滑倍速（支持 `1x / 2x / 立即完成`）推送 SSE 流，前端顶部显著展示“回放模式”状态徽标，时间轴、3D 隧道纠偏变色、报告与四级溯源 100% 真实重演（不发起任何外部 API 调用）。

### 双层状态机与边界
- **全局状态关联**：回放模式只读消费历史 `events`，绝不创建新 `run` 记录、绝不修改历史状态、绝不触发外部副作用。
- **安全、留存与降级边界**：历史审计采用只追加软删除留存策略（默认永久留存，如需归档隐藏仅打软删除标记并支持一键恢复，严禁物理误删审计证据）；所有模型调用记录脱敏安全存储且不暴露凭据（凭据撤销/失效不影响历史离线回放）；双运行对比按数据源 `runs.db`、唯一键 `run_id`、当前历史时间窗实时刷新，按绝对差值公式 `|v1 - v2|` 计算差异并用于 3 次连跑一致性评测；断网或模型不可用时降级至离线回放模式，回放结果仍供工程师人工复核查验；无任何历史记录时点击回放明确提示空态引导（出厂默认预置 1 条真实跑通的官方 81 环归档作为兜底回放源并标注生成时间）。

### 数据流转、数据契约与影响
- `Orchestrator`、`ModelRouter`、`TraceParser`、`ArtifactStore` 统一追加写入 `data/runs.db`；查询端通过 `/api/runs`、`/api/runs/{id}/trace`、`/api/runs/{id}/diff`、`/api/runs/{id}/replay` 向前端提供只读视图。

### 验收标准
- **验收-030**：【正向·四级溯源精确穿透】在 `case1_cecs81` 交付报告中点击“5 级对策区段 `110~160 环`”或在 3D 隧道点击第 112 环，溯源抽屉准确显示算式、对应 `T/CECS 788-2020` 条款与页码、`calc_agent.py` 精确高亮行号、轮次 Diff 及关联 `llm_calls` 证据记录。
- **验收-031**：【正向·连跑 3 次一致性对比】对同一份 81 环输入连续执行 3 次运行，历史列表显示 3 条 `input_sha256` 相同的记录，任意勾选两条比对均返回全部数值差异为 `0`。
- **验收-032**：【负向与韧性·断网 10 秒内切换离线回放与空库容错】彻底断开网络后点击离线回放，10 秒内顶部显示“回放模式”徽标，时间轴、3D 隧道着色与四级溯源完整重演且零报错；当指定不存在的 `run_id` 或空库触发回放时，返回 HTTP 404 明确中文错误提示且前端保持稳定恢复。

---

## 核心接口契约与事件流规范

### REST API 与 SSE 端点清单

| 端点 | 方法 | 用途与输入输出契约 |
|---|---|---|
| `/api/providers` | `GET / POST` | 读取脱敏供应商列表与角色路由 / 保存多供应商与分角色配置（强校验回环 `Host/Origin`） |
| `/api/providers/probe` | `POST` | 对指定供应商执行联通探活（换址不复用旧 Key） |
| `/api/rules` | `GET` | 读取已通过强校验的版本化规则库摘要与条款全文 |
| `/api/datasets` | `GET / POST` | 获取内置 3 套黄金算例 / 上传校验 CSV/XLSX 返回标准化摘要与 `dataset_id` |
| `/api/vision/analyze` | `POST` | 上传病害照片并执行 Vision Agent + OpenCV 双引擎识别，返回标注图 URL、初判结果与复核门禁标志 |
| `/api/runs` | `GET / POST` | 查询历史运行列表 / 发起单次运行 `{dataset_id, rules_version, photo_ids[], fault_mode?}` → `{run_id}` |
| `/api/runs/{id}/confirm-vision` | `POST` | 提交工程师对挂起照片的确认/修正/驳回决策，推动 `AWAITING_VISION_CONFIRM → PLANNING` |
| `/api/runs/{id}/cancel` | `POST` | 主动取消当前运行并收敛至 `CANCELLED` |
| `/api/runs/{id}/events` | `GET (SSE)` | 实时订阅统一事件信封流（支持 `Last-Event-ID` 断线续传） |
| `/api/runs/{id}/trace` | `GET` | 获取报告数字与管片环的四级溯源映射表 |
| `/api/runs/{id}/diff` | `GET` | 获取相邻轮次 `calc_agent.py` 的 unified diff 与审核归因记录 |
| `/api/runs/{id}/artifacts/{name}` | `GET` | 白名单安全下载五类产物（`report.md / calc_agent.py / run.jsonl / verify_result.json / offline_bundle.zip`） |
| `/api/runs/{id}/replay` | `GET (SSE)` | 按历史 `events` 表回放指定运行（不调用外部模型） |
| `/api/runs/stability-benchmark` | `POST` | v3.1 新增：对指定算例同输入连跑 3 轮确定性诊断，校对全环 SHA-256 比特级零漂移并输出与 *Nature Communications (2026) · DisasTeller* 的对照数据 |
| `/api/methods/tsi-pls-refit` | `POST` | v3.1 新增：接收当前区间实测 TSR（1.0~5.0）作为第 41 组样本，实时执行 NIPALS PLS1 回归重拟合，返回 40 组 vs 41 组系数变化量、`R²` 与 `3.97 vs 2.43` 量纲换算勘误对照 |

### 统一 SSE 事件信封与中文文案模板

所有事件固定为 8 字段 JSON：`{"seq": 1, "t": 0.42, "run_id": "...", "type": "...", "round": 1, "state": "...", "payload": {}, "msg": "..."}`，前端严格消费后端中文文案：

| 事件类型 | 角色标签 | 标准中文文案模板 | 状态色 |
|---|---|---|---|
| `run.started` | 总控底座 | 开始诊断 · {rings} 环 · {records} 条记录 · 规则 {rules_ver} | 灰 |
| `vision.pending` | 视觉巡检 | 第 {ring_id} 环照片需人工复核（{reason}），已暂停等待确认 | 琥珀 |
| `vision.confirmed` | 人工复核 | 已确认第 {ring_id} 环病害照片 {photo_id} 并写入台账 | 绿 |
| `plan.created` | 规划智能体 | 拆解为 {n} 个执行步骤：{summary} | 钢蓝 |
| `code.generated` | 编程智能体 | 生成计算脚本（第 {round} 轮 · {lines} 行 · {anchors} 处条款锚点） | 钢蓝 |
| `static.checked` | 安全门禁 | 静态语法与安全审查{result} | 绿 / 红 |
| `exec.done` | 隔离沙箱 | 沙箱执行完成 · 退出码 {code} · 耗时 {sec} 秒 | 灰 / 红 |
| `verify.result` | 独立验算 | 验算对拍：一致 {ok} 项 / 异常 {bad} 项 | 绿 / 焦橙 |
| `route.rejected` | 归因路由 | {error_code} {reason} → 退回{target_cn}重写（第 {round} 轮） | 红 |
| `report.ready` | 报告仲裁 | 评估报告成稿并通过数字锁死核验 | 绿 |
| `deliver.done` | 总控底座 | 诊断交付完成，四类审计产物已归档 | 绿 |
| `run.failed` | 总控底座 | 任务终止（{error_code}）：{reason}，已生成失败诊断报告 | 红 |

---

## 对接 design-forge 与 design-pipeline 的设计规格简报

本节直接作为下一阶段制定 `DESIGN.md` 的标准输入规格：

```text
【对象】/Users/qingchen/Downloads/隧检/tunnelcrew/web/（React 18 + TypeScript + Vite + Tailwind CSS + Lucide + Three.js 统一单页应用，由 FastAPI 托管在 `/` 与 `/app/`）
【定调】冷白精密测绘风（#F5F7FA / #FFFFFF 基底 + 1px #E2E8F0 细线 + #0F172A/#475569 墨色 + 单主强调色 #2563EB）：
       ① `/` 为 Concept A 冷白测绘首屏，右侧透明舞台直接渲染常驻 3D 激光波前扫描隧道，点击进入工作台以 680ms 空间过渡无刷新停靠至 `/app/` 左上 8:4 驾驶舱槽位；
       ② 工作台采用 56px 轻磨砂顶部状态栏（≤5 组控件）、8:4 非对称驾驶舱（左上支持亮白/暗场双主题 3D 视口 + 下方 4 步大白话多智能体协作条 + 右侧粘性单环详情检视列）与纯文件夹上传流；
       ③ 核心闭环：文件夹上传（同步解析测点 CSV/Excel 与现场实拍照片）→ 多智能体协作与打回重写 → 三体系报告与单环四级穿透溯源 → 3 轮一致性压测与 TSI 41 组 PLS 重拟合。
【场景】产品界面
【硬约束】全中文大白话专业文案；图标只用 Lucide；界面全程零 emoji；单主强调色 `#2563EB`；数字统一 tabular-nums 等宽右对齐；最小字号 ≥13px；绝不暴露 Mock/原型/API/接口/字段/THIR/tmax/目录路径/异常类名等内部信息；前端不出现「选考卷 / 预置算例」入口。
【边界】不改动 /Users/qingchen/Downloads/隧检/tunnel_agent/；后端所有接口契约严格遵循本 PRD「核心接口契约与事件流规范」；后端内置测试数据仅保留供自动化测试回归使用。
【验收｜缺一不算完成】
  □ 统一 SPA 路由：`/` 落地页、`/app/` 工作台、`/landing/` 307 重定向至 `/`、`/evidence/*` 实拍图 200 加载
  □ 零刷新 680ms 共享 3D 空间过渡（`/` ↔ `/app/` 保持同一 WebGL 画布实例）
  □ 纯文件夹上传流贯通：桌面测试集文件夹导入 → Step 2 三体系报告与单环 `ring:112` 溯源 → Step 3 3 轮一致性压测与 TSI 41 组重拟合
  □ 控制台 0 报错 · 1280px 与 1440px 无横向溢出 · 零 emoji · 零黑名单词 · Lucide 单一图标源
  □ 真实浏览器（ego lite）打开截图复核并实测关键交互与减弱动效回退
```

---

## 1 天工程化交付拆解与残余风险台账

### 4 阶段 1 天施工计划

| 阶段 | 时间配比 | 核心交付物 | 阶段退出门禁 |
|---|---|---|---|
| 阶段 1 · 真相底座 | 20% | `rules/cecs788_v1.json`、`rules.py` 校验器、`tunnel_sdk`、`calc_oracle.py`、3 套黄金数据集与样例照片 | 规则篡改拦截通过；`calc_oracle.py` 100% 复现 81 环官方表 2 与 582 环修正值 |
| 阶段 2 · Harness 内核 | 30% | 多供应商路由、OpenCV 视觉工具、5 Agent 提示词与 Schema、唯一状态机、AST/沙箱、Verifier、SQLite 5 表、FastAPI + SSE | 后端 5 类故障包自动化测试与连跑 3 次一致性测试全绿 |
| 阶段 3 · 设计与前端 | 35% | 经评审通过的 `DESIGN.md`、React/TS/Tailwind 工作台、Three.js 3D 管片 + 2D 国标展布图、SSE 四幕联动、四级溯源抽屉 | 前端构建 0 TypeScript 错误，真联调跑通全链路 |
| 阶段 4 · 压测与验收 | 15% | 5 类故障现场预演、五态与可见文案逐项审查、真实浏览器视觉截图核验、预置断网回放归档与 `AGENTS.md` 同步 | 全部 32 项验收标准逐条验证并记录证据 |

### 残余风险与治理台账

| 风险项 | 概率 | 影响 | 缓解与兜底机制 | 责任人 | 回审节点 |
|---|---|---|---|---|---|
| 现场大模型波动或生成脚本超 3 轮未收敛 | 中 | 演示中断 | `tunnel_sdk` 降低脚本复杂度（80~150 行）；Verifier 精确错误提示保证第 2 轮收敛；超 3 轮明确进 `FAILED` 并预置真实历史归档 10 秒切回放 | 后端架构 | 阶段 2 退出前 |
| 现场仅配纯文本 Key 无多模态视觉模型 | 中 | 无法演示 LVLM 看图 | `需求-003` 自动降级至 OpenCV 区域分割 + 人工确认门禁，同时支持预置图文真实回放 | 视觉与路由模块 | 阶段 2 退出前 |
| 答辩设备禁用 WebGL 或显卡性能偏弱 | 低 | 3D 画布黑屏 | `InstancedMesh` 轻量实例化渲染 + WebGL 异常自动无报错降级至 2D 国标图 C.0.13 展布图 | 前端 3D 模块 | 阶段 4 浏览器验收 |
| `T/CECS 788-2020` 表 B.0.1 裂缝深度双口径差异 | 低 | 专业评委追问 | 在规则详情与溯源抽屉透明标注“有管片厚度优先按占比、无厚度走绝对值并提示人工复核” | 产品与规则库 | PRD 评审确认时 |

---

## v4.1.2 增量修订记录（2026-12-02）

1. **纯实拍照片评估与国标基准彻底分离（`photo_only_clean`）**：
   - 后端 `backend/dataset_loader.py` 新增内置纯净算例 `photo_only_clean`（「现场实拍影像独立评估」，标准 20 环、0 条历史病害记录），作为工作台首页默认态。
   - 用户仅拖入/上传照片或照片文件夹时，系统只针对本次上传的实拍病害进行多模态视觉 + OpenCV 测宽与国标定级，彻底杜绝混入国标 81 环表 2 旧病害导致所有照片都输出「5 级大修」的问题。
   - 「国标 81 环官方表 2 验算」与「上海地铁 582 环实测验算」改为页面底部独立显式入口。
2. **整文件夹上传与 1 步直达零表单体验**：
   - 支持直接将本地文件夹拖入上传区（`webkitGetAsEntry` 递归筛选 JPG/PNG 图片与 CSV/Excel 表格）以及点击「选择文件夹」（`webkitdirectory`）批量导入；取消前置环号/管片块/比例尺手填表单。
3. **视觉人工复核态文案精确化**：
   - 挂起进入 `AWAITING_VISION_CONFIRM` 时，顶部标题与状态徽章同步更新为「等待确认现场病害照片（N 张待核实）」与琥珀色「等待确认照片」；多图场景复核卡顶部明确显示「共 X 张 · 已自动通过 Y 张，待确认第 1/Z 张」。

## v4.1.3 增量修订记录（2026-12-02）

1. **模型网关瞬断自愈与连接池防护**：
   - `backend/providers.py` 长连接池设置 `keepalive_expiry=15.0`，并在捕获瞬时 `network`/`timeout` 异常时自动销毁半断开的旧 `httpx.Client` 并重建全新 TLS 连接重试（默认最多 2 次）；`backend/vision.py` 视觉调用 `max_retries` 由 `0` 提升至 `1`，避免单次网络抖动导致多模态视觉误降级为纯几何分割。
2. **失败态真实归因展示**：
   - `MultiAgentCard.tsx` 与 `WorkbenchPage.tsx` 区分「前序模型网络中断」与「验算核对未通过」，展示真实中断原因，不再对未进入验算的中断任务误报「连续 1 轮核对仍存在偏差」。

## v4.3 增量修订记录（2026-12-02）

1. **统一单页应用与冷白测绘首屏（`/` ↔ `/app/` 零刷新 680ms 共享 3D 过渡）**：
   - 合并产品首页与诊断工作台至 `tunnelcrew/web/` 统一单页应用（`base: '/'`），FastAPI 同时在 `/` 与 `/app/` 托管 `web/dist`，在 `/evidence/*` 托管实拍证据图，并对旧路径 `/landing`、`/landing/*` 执行 307 兼容重定向至 `/`。
   - `/` 呈现冷白测绘 Concept A 首屏（`#F5F7FA → #FFFFFF` 极浅制图网格 + 右侧常驻实时 3D 激光波前扫描隧道 + 底部冷白预设坞 + 实拍影像左右拖拽对比与 3 轮改码 Diff），点击主 CTA 不刷新页面、将同一 WebGL 3D 隧道在 `680ms` 内平滑空间停靠至 `/app/` 8:4 工程驾驶舱左上视口槽位；点击顶栏 `TunnelCrew` 品牌标识平滑反向返回 `/`。
2. **纯文件夹上传工作流（前端彻底移除考卷/预置算例入口）**：
   - 前端全面去除「选考卷 / 内置基准 / 预置算例」入口与文案，工作台统一通过「选择测试集文件夹」或拖拽本地文件夹同步解析测点 CSV/Excel 与现场实拍照片并自动匹配环号与管片块。
   - 配套导出 3 套独立桌面测试集至 `/Users/qingchen/Desktop/TunnelCrew测试集/`（`01_81环检测测试集`、`02_582环实测测试集`、`03_24环边界红线测试集`），后端内置测试数据集仅保留供 `pytest` 自动化回归使用。
3. **完整保留 Step 2 与 Step 3 工程核验能力并面向用户上传测试集贯通**：
   - Step 2：三体系并行对比、9 段国标报告、单环点击直达 `ring:<id>` 四级穿透溯源与四类产物独立导出；
   - Step 3：`归档与工具` 页保留分页历史归档（`8 条/页`、输入哈希前 8 位与耗时）、面向已上传测试集的连续 3 轮一致性压测（含 *Nature Communications* 2026 DisasTeller 对照卡）、TSI 40→41 组 PLS 六系数在线重拟合（修复上传数据集缺省 `all_rings` 时的环数推导）以及分角色模型路由与主备故障转移配置。
