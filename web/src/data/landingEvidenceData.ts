export interface HeroPreset {
  id: 'overview' | 'ring112' | 'ring152';
  label: string;
  ringTitle: string;
  gradeLabel: string;
  gradeTone: 'cobalt' | 'amber' | 'red';
  summary: string;
  metricLabel: string;
  metricValue: string;
  cameraPos: [number, number, number];
  cameraTarget: [number, number, number];
  highlightRing: number | null;
}

export interface ValuePillarItem {
  tag: string;
  title: string;
  summary: string;
}

export interface ContrastRow {
  dimension: string;
  freeAgentIssue: string;
  freeAgentMetric: string;
  tunnelCrewSolution: string;
  tunnelCrewMetric: string;
}

export interface AgentStepItem {
  stepNumber: string;
  roleTitle: string;
  tagline: string;
  efficiencyBadge: string;
}

export interface RewriteRoundItem {
  id: 'round1' | 'round2' | 'round3';
  tabLabel: string;
  statusLabel: string;
  statusTone: 'red' | 'amber' | 'green';
  pipelineRibbon: string;
  pipelineRibbonBadge: string;
  headline: string;
  consistency: string;
  diffLines: Array<{
    type: 'context' | 'remove' | 'add';
    lineNo: string;
    code: string;
  }>;
}

export interface VisionCaseItem {
  id: string;
  code: string;
  title: string;
  category: string;
  ringText: string;
  rawSrc: string;
  annotatedSrc: string | null;
  requiresHumanConfirm: boolean;
  gateLabel: string;
  gateTone: 'green' | 'amber' | 'red';
  scaleText: string;
  findingText: string;
  citationText: string;
}

export interface EvaluationSystemItem {
  id: 'cecs788' | 'tsi' | 'cloud_copula';
  tabLabel: string;
  title: string;
  subtitle: string;
  mechanisms: Array<{
    name: string;
    clause: string;
  }>;
  guardrails: Array<{
    title: string;
    wrongValue: string;
    rightValue: string;
    reason: string;
  }>;
}

export interface TraceLevelItem {
  id: 'formula' | 'clause' | 'code' | 'bundle';
  tabLabel: string;
  title: string;
  summary: string;
  contentLines: string[];
  badge: string;
}

export const HERO_PRESETS: HeroPreset[] = [
  {
    id: 'overview',
    label: '全景巡检',
    ringTitle: '三维点云交互巡检原理示例',
    gradeLabel: '多等级区段映射',
    gradeTone: 'cobalt',
    summary: '激光波前扫过三维管片并逐环映射健康等级，进入工作台上传文件夹即加载实测数据。',
    metricLabel: '逐环独立核对',
    metricValue: '100% 一致锁定',
    cameraPos: [14.2, 4.1, 29.5],
    cameraTarget: [-1.2, -0.35, 3.5],
    highlightRing: null,
  },
  {
    id: 'ring112',
    label: '临界进位示意',
    ringTitle: '临界进位边界 · 式 5.0.4 数学四舍五入',
    gradeLabel: '4.5 分进位 5 级',
    gradeTone: 'amber',
    summary: '4.5 临界边界强制执行数学四舍五入，自动拦截默认银行家舍入漏判并打回重写。',
    metricLabel: '边界取整规则',
    metricValue: '4.5 → 5 级',
    cameraPos: [10.4, 2.8, 17.8],
    cameraTarget: [-0.8, 0.0, 29.3],
    highlightRing: 112,
  },
  {
    id: 'ring152',
    label: '红线锁定位',
    ringTitle: '安全红线锁定 · 第 5.0.12 条强制护栏',
    gradeLabel: '锁定 4 级以上',
    gradeTone: 'red',
    summary: '命中重度剥落露筋等六类高危病害立即锁死 4 级以上，严禁综合加权降级。',
    metricLabel: '红线拦截规则',
    metricValue: 'T/CECS 788-5.0.12',
    cameraPos: [10.8, 2.9, -24.5],
    cameraTarget: [-0.8, 0.0, -13.44],
    highlightRing: 152,
  },
];

export const VALUE_PILLARS: ValuePillarItem[] = [
  {
    tag: '秒级闭环',
    title: '导入文件夹即出报告',
    summary: '自动读台账、识病害，同步生成国标九段报告。',
  },
  {
    tag: '零漂移',
    title: '算错当场拦下重写',
    summary: '确定性底座逐环验算，多轮复算比特级一致。',
  },
  {
    tag: '4 级穿透',
    title: '每个数字都敢签字',
    summary: '点击任意指标，直达国标原条文与计算源码行。',
  },
];

export const AGENT_STEPS: AgentStepItem[] = [
  {
    stepNumber: '01',
    roleTitle: '规划智能体',
    tagline: '读台账 · 拆方案',
    efficiencyBadge: '毫秒入检',
  },
  {
    stepNumber: '02',
    roleTitle: '编程智能体',
    tagline: '写锚点代码 · 隔离秒算',
    efficiencyBadge: '独立执行',
  },
  {
    stepNumber: '03',
    roleTitle: '审查与验算',
    tagline: '逐环核对 · 错即打回 ↺',
    efficiencyBadge: '零放行护栏',
  },
  {
    stepNumber: '04',
    roleTitle: '报告智能体',
    tagline: '三体系汇总 · 脱机复算包',
    efficiencyBadge: '严禁改数',
  },
];

export const REWRITE_ROUNDS: RewriteRoundItem[] = [
  {
    id: 'round1',
    tabLabel: '第 1 轮 · 拦截偏差',
    statusLabel: '验算拦截 2 处临界错判',
    statusTone: 'red',
    pipelineRibbon: '03 核对瞬间拦截 2 处偏差',
    pipelineRibbonBadge: '已阻断放行',
    headline: '捕获默认银行家舍入导致的 4.5 临界环降级错判，原地阻断报告生成',
    consistency: '拦截偏差',
    diffLines: [
      { type: 'context', lineNo: '42', code: '# @rule[T/CECS788-5.0.4] 单环综合健康度取整' },
      { type: 'remove', lineNo: '43', code: 'def calc_ring_grade(raw_score: float) -> int:' },
      { type: 'remove', lineNo: '44', code: '    # 误用默认 round(): round(4.5) == 4 导致临界环错判' },
      { type: 'remove', lineNo: '45', code: '    return int(round(raw_score))' },
      { type: 'context', lineNo: '46', code: '# 独立验算回执: 临界环期望 5 级，实得 4 级 -> 触发打回' },
    ],
  },
  {
    id: 'round2',
    tabLabel: '第 2 轮 · 定向打回',
    statusLabel: '核查员定向退回改码',
    statusTone: 'amber',
    pipelineRibbon: '03 ↺ 02 秒级定向回环改码',
    pipelineRibbonBadge: '定向重写中',
    headline: '切回数学四舍五入并捕获表 B.0.9 极值上限缺口，秒级定向退回补齐',
    consistency: '回环纠偏',
    diffLines: [
      { type: 'context', lineNo: '42', code: 'from decimal import Decimal, ROUND_HALF_UP' },
      { type: 'add', lineNo: '43', code: '# @rule[T/CECS788-5.0.4] 改用数学四舍五入 (4.5 -> 5)' },
      { type: 'add', lineNo: '44', code: 'def round_half_up(val: float) -> int:' },
      { type: 'add', lineNo: '45', code: '    return int(Decimal(str(val)).quantize(Decimal("1"), rounding=ROUND_HALF_UP))' },
      { type: 'remove', lineNo: '68', code: 'if 7 <= ec < 8: return 5  # 原表 B.0.9 印刷上限导致 ec>=8 漏判' },
    ],
  },
  {
    id: 'round3',
    tabLabel: '第 3 轮 · 全段锁定',
    statusLabel: '全段单环与区段 100% 锁定',
    statusTone: 'green',
    pipelineRibbon: '01 → 02 → 03 → 04 全链绿灯贯通',
    pipelineRibbonBadge: '零偏差锁定',
    headline: '补齐极值勘误与第 5.0.12 条强制红线，全段零偏差通过并移交签发',
    consistency: '100% 零偏差',
    diffLines: [
      { type: 'context', lineNo: '66', code: '# @rule[T/CECS788-B.0.9] 修正印刷勘误: 覆盖全部超限极值' },
      { type: 'add', lineNo: '67', code: 'if ec >= 7 or ep >= 6:' },
      { type: 'add', lineNo: '68', code: '    defect_grade = 5' },
      { type: 'add', lineNo: '74', code: '# @rule[T/CECS788-5.0.12] 命中六类红线强制不低于 4 级' },
      { type: 'add', lineNo: '75', code: 'final_grade = max(4, round_half_up(raw_score)) if hit_redline else round_half_up(raw_score)' },
    ],
  },
];

export const VISION_CASES: VisionCaseItem[] = [
  {
    id: 'P01',
    code: 'P01',
    title: '管片横向贯穿裂缝（红外扫描）',
    category: '结构裂缝',
    ringText: 'L1 块',
    rawSrc: '/evidence/P01_raw.png',
    annotatedSrc: '/evidence/P01_annotated.png',
    requiresHumanConfirm: false,
    gateLabel: '标尺齐全 · 自动测宽',
    gateTone: 'green',
    scaleText: '0.20 mm/px',
    findingText: '多尺度几何滤波提取裂缝骨骼并按标定比例尺换算最大缝宽，直接入账。',
    citationText: 'TACK Tunnel Data (Sjölander et al., 2025, arXiv:2512.14477)',
  },
  {
    id: 'P06',
    code: 'P06',
    title: '低照度螺栓角部疑似渗漏',
    category: '渗漏门禁',
    ringText: 'F 块',
    rawSrc: '/evidence/P06_raw.png',
    annotatedSrc: '/evidence/P06_annotated.png',
    requiresHumanConfirm: true,
    gateLabel: '缺标尺 · 挂起人工确认',
    gateTone: 'amber',
    scaleText: '缺少物理标尺',
    findingText: '照片未附物理标尺且暗影区把握偏低，系统强制挂起交工程师确认，绝不编造毫米值。',
    citationText: 'TACK Tunnel Data (Sjölander et al., 2025, arXiv:2512.14477)',
  },
  {
    id: 'P07',
    code: 'P07',
    title: '混凝土重度剥落伴钢筋外露',
    category: '5.0.12 红线',
    ringText: 'F 块',
    rawSrc: '/evidence/P07_raw.jpg',
    annotatedSrc: '/evidence/P07_annotated.webp',
    requiresHumanConfirm: true,
    gateLabel: '命中 5.0.12 安全红线',
    gateTone: 'red',
    scaleText: '0.35 mm/px',
    findingText: '检出重度剥落与露筋特征，立即触发第 5.0.12 条强制 4 级以上红线并请工程师签核。',
    citationText: 'Wikimedia Commons Public Domain (Spalling Concrete)',
  },
  {
    id: 'P04',
    code: 'P04',
    title: '螺栓槽上方裂缝（彩色实拍）',
    category: '复杂背景裂缝',
    ringText: 'L2 块',
    rawSrc: '/evidence/P04_raw.jpg',
    annotatedSrc: null,
    requiresHumanConfirm: false,
    gateLabel: '复杂管线 · 稳定检出',
    gateTone: 'green',
    scaleText: '0.25 mm/px',
    findingText: '在电缆管线与螺栓盒共存的真实彩色画面中，准确区分笔直拼缝与曲折结构裂缝。',
    citationText: '同济大学公开样例 (Feng et al., 2024, Structural Health Monitoring)',
  },
  {
    id: 'P09',
    code: 'P09',
    title: '正常无病害盾构管片对照',
    category: '阴性对照',
    ringText: 'B2 块',
    rawSrc: '/evidence/P09_raw.jpg',
    annotatedSrc: null,
    requiresHumanConfirm: false,
    gateLabel: '正常管片 · 零误报',
    gateTone: 'green',
    scaleText: '0.25 mm/px',
    findingText: '复杂消防管道与管片正常接缝零误报通过，验证复杂工况下的高抗干扰能力。',
    citationText: '同济大学公开样例 (Feng et al., 2024, Structural Health Monitoring)',
  },
];

export const EVALUATION_SYSTEMS: EvaluationSystemItem[] = [
  {
    id: 'cecs788',
    tabLabel: 'T/CECS 788 国标',
    title: 'T/CECS 788-2020 国标主体系',
    subtitle: '守住单环安全底线，逐条病害扣分并由六类结构红线刚性锁定。',
    mechanisms: [
      { name: '单条病害逐项累加扣分，不稀释密集破损', clause: '式 5.0.4' },
      { name: '相邻同级管片自动归并，输出区段整修对策', clause: '表 5.0.9' },
      { name: '六类高危病害强制锁定 4 级以上，禁止降级', clause: '第 5.0.12 条' },
    ],
    guardrails: [
      {
        title: '临界进位防漏判',
        wrongValue: '银行家舍入 4.5 → 4',
        rightValue: '数学四舍五入 4.5 → 5',
        reason: '杜绝临界管片被压低一级而漏出大修区段。',
      },
      {
        title: '规范表印刷极值勘误',
        wrongValue: '表 B.0.9 上限 < 8',
        rightValue: '修正 ec ≥ 7, ep ≥ 6',
        reason: '防止超限实测极值因区间缺口落空归零。',
      },
    ],
  },
  {
    id: 'tsi',
    tabLabel: 'TSI 指数',
    title: 'TSI 隧道服役性能指数（Li et al., 2017）',
    subtitle: '5.0 至 1.0 连续指数衡量宏观退化趋势，支持在线权重重拟合。',
    mechanisms: [
      { name: '五维宏观服役指标加权评分，高分代表更健康', clause: 'TUST 2017' },
      { name: '横向收敛毫米值自动按管片外径换算千分比', clause: '‰D 归一化' },
      { name: '新导入测试集可在线执行 40→41 组权重重拟合', clause: 'PLS 重拟合' },
    ],
    guardrails: [
      {
        title: '收敛量纲自动防错',
        wrongValue: '直接代入毫米致跨级失真',
        rightValue: '自动换算 ‰D 外径千分比',
        reason: '算子入口强制校验单位，避免跨 1.5 级偏差。',
      },
      {
        title: '双轨分值方向显式对照',
        wrongValue: '混淆高分健康与高分危重',
        rightValue: '报告同步标注分值方向',
        reason: '与国标 1–5 级同表互证，消除工程误读。',
      },
    ],
  },
  {
    id: 'cloud_copula',
    tabLabel: '云-Copula',
    title: '云-Copula-证据理论融合评价',
    subtitle: '量化指标离散波动与多病害并发风险，精准仲裁三体系分歧。',
    mechanisms: [
      { name: '正态云隶属函数刻画监测波动，消除硬阈值跳变', clause: '正态云模型' },
      { name: 'Copula 捕捉收敛、渗漏与开裂并发的联合风险', clause: 'Copula 耦合' },
      { name: '证据理论量化宏观均值与局部红线之间的分歧', clause: 'D-S 证据融合' },
    ],
    guardrails: [
      {
        title: '云模型熵值 En 笔误修正',
        wrongValue: '文献误写 En = 0.333',
        rightValue: '数学真值 En = 0.0333',
        reason: '修正 10 倍量级笔误并保留对照供专家复核。',
      },
      {
        title: 'X5 剥落面积与极值保护',
        wrongValue: '遗漏 X5 或丢弃超限值',
        rightValue: '全量纳入 X1–X5 极值',
        reason: '确保极端危险管片不被均值模型静默过滤。',
      },
    ],
  },
];

export const TRACE_LEVELS: TraceLevelItem[] = [
  {
    id: 'formula',
    tabLabel: '1. 算式',
    title: '逐条病害扣分明细',
    badge: '可人工心算复核',
    summary: '每一环分值由全部病害实例逐条累加，支持按公式一步心算核对。',
    contentLines: [
      '基准分 4.0 + 病害实例累计增量 0.5 = 4.50',
      'ROUND_HALF_UP(4.50) → 5 级（自动归入连续大修区段）',
      '红线复核: 未命中 5.0.12，按计算终值锁定 5 级',
    ],
  },
  {
    id: 'clause',
    tabLabel: '2. 国标条文',
    title: '版本化国标条款锚点',
    badge: '全 78 页核验',
    summary: '直接挂载本地受审国标条款原文与勘误说明，不临时抓取开放网页。',
    contentLines: [
      '条款编号: T/CECS 788-2020 第 5.0.4 / 5.0.9 / 5.0.12 条',
      '核心要求: 实例累加四舍五入；命中六类安全红线强制锁定 ≥ 4 级',
      '规则版本: cecs788_v1.json（含表 B.0.9 与表 4.3.1 勘误）',
    ],
  },
  {
    id: 'code',
    tabLabel: '3. 源码行',
    title: '条款锚点源码行定位',
    badge: '隔离受限执行',
    summary: '每段计算逻辑均带 # @rule 锚点，审查时一键直达对应源码行。',
    contentLines: [
      'L43  # @rule[T/CECS788-5.0.4]',
      'L44  def round_half_up(val: float) -> int:',
      'L45      return int(Decimal(str(val)).quantize(Decimal("1"), rounding=ROUND_HALF_UP))',
      'L74  # @rule[T/CECS788-5.0.12] 强制 4 级安全红线锁定',
    ],
  },
  {
    id: 'bundle',
    tabLabel: '4. 脱机复算包',
    title: '零依赖断网校验档案',
    badge: '断网独立重跑',
    summary: '自动打包脚本、输入数据、规则库与 SHA-256 摘要，脱离平台也可独立复算。',
    contentLines: [
      '归档清单: calc_agent.py + tunnel_sdk.py + input.json + rules.json + manifest.sha256',
      '脱机命令: python3 calc_agent.py（无网机器 100% 比特级复现）',
    ],
  },
];

export const CONTRAST_ROWS: ContrastRow[] = [
  {
    dimension: '多轮误差扩散',
    freeAgentIssue: '4 个大模型自由串聊，上游漏判层层放大',
    freeAgentMetric: 'GPT-4o 均分 7.3/10（+3.6 级偏差）',
    tunnelCrewSolution: '独立确定性程序逐环验算，查出偏差立刻打回重写',
    tunnelCrewMetric: '100% 逐环锁定',
  },
  {
    dimension: '复算一致性',
    freeAgentIssue: '同输入连跑多次结果漂移，无法稳定复现',
    freeAgentMetric: '5 轮波动 5.0 → 8.3',
    tunnelCrewSolution: '模型仅生成受检代码，执行与判定交由确定性底座',
    tunnelCrewMetric: '3 轮 0 漂移',
  },
  {
    dimension: '空间测量精度',
    freeAgentIssue: '视觉模型盲猜坐标与尺寸，缺标尺仍编造数值',
    freeAgentMetric: '定位偏移 243–360px',
    tunnelCrewSolution: '视觉理解 + 几何测宽双引擎，缺标尺强制人工确认',
    tunnelCrewMetric: '裂缝交并比 41.8%',
  },
  {
    dimension: '规范知识源',
    freeAgentIssue: '开放网页临时检索，混入过时或错误口径',
    freeAgentMetric: '仅抓取前 2 条网页',
    tunnelCrewSolution: '本地 78 页核验版本化规则库，显式修正印刷与量纲勘误',
    tunnelCrewMetric: '3 体系 + 4 项勘误',
  },
  {
    dimension: '追责与复算',
    freeAgentIssue: '对话黑盒无法定位依据，难以满足工程签发要求',
    freeAgentMetric: '无法回溯条文与算式',
    tunnelCrewSolution: '结论四级穿透溯源，随报告导出零依赖脱机复算包',
    tunnelCrewMetric: '100% 四级可溯',
  },
];
