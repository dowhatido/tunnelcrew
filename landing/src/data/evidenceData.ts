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

export interface ContrastRow {
  dimension: string;
  freeAgentIssue: string;
  freeAgentEvidence: string;
  tunnelCrewSolution: string;
  tunnelCrewEvidence: string;
}

export interface AgentStepItem {
  stepNumber: string;
  roleTitle: string;
  plainTitle: string;
  responsibility: string;
  boundary: string;
}

export interface RewriteRoundItem {
  id: 'round1' | 'round2' | 'round3';
  tabLabel: string;
  statusLabel: string;
  statusTone: 'red' | 'amber' | 'green';
  headline: string;
  explanation: string;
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

export interface BenchmarkCase {
  id: 'case81' | 'case582';
  tabLabel: string;
  title: string;
  subtitle: string;
  sourceNote: string;
  headlineStats: Array<{
    label: string;
    value: string;
    detail: string;
  }>;
  sections: Array<{
    range: string;
    grade: string;
    gradeLevel: 1 | 2 | 3 | 4 | 5;
    measure: string;
    basis: string;
  }>;
  corrections: Array<{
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
    ringTitle: '国标官方 81 环黄金基准 (第 100 至 180 环)',
    gradeLabel: '第 110 至 160 环为 5 级大修段',
    gradeTone: 'red',
    summary: '两侧第 100 至 109 环与第 161 至 180 环为 3 级加强养护区段，中部 51 环连续触发 5 级整修对策。',
    metricLabel: '对拍校验一致率',
    metricValue: '81 / 81 环 (100%)',
    cameraPos: [14.2, 4.1, 29.5],
    cameraTarget: [-1.2, -0.35, 3.5],
    highlightRing: null,
  },
  {
    id: 'ring112',
    label: '第 112 环纠偏',
    ringTitle: '第 112 环 · 数学四舍五入边界核验',
    gradeLabel: '修正后判定 5 级',
    gradeTone: 'amber',
    summary: '综合分 4.5 按国标数学四舍五入应升为 5 级；系统自动拦截默认银行家舍入导致的 4 级漏判并打回重写。',
    metricLabel: '单环计算分值',
    metricValue: '4.5 -> 5 级',
    cameraPos: [10.4, 2.8, 17.8],
    cameraTarget: [-0.8, 0.0, 29.3],
    highlightRing: 112,
  },
  {
    id: 'ring152',
    label: '第 152 环红线',
    ringTitle: '第 152 环 · 5.0.12 结构安全红线',
    gradeLabel: '强制锁定 4 级以上',
    gradeTone: 'red',
    summary: '重度混凝土剥落伴钢筋外露锈蚀命中第 5.0.12 条强制红线，独立验算底座禁止通过综合加权降级。',
    metricLabel: '红线拦截规则',
    metricValue: 'T/CECS 788-5.0.12',
    cameraPos: [10.8, 2.9, -31.0],
    cameraTarget: [-0.8, 0.0, -19.5],
    highlightRing: 152,
  },
];

export const CONTRAST_ROWS: ContrastRow[] = [
  {
    dimension: '多轮误差扩散',
    freeAgentIssue: '自由对话串联 4 个大模型，上游漏判直接污染下游处置建议',
    freeAgentEvidence: '顶刊实测 GPT-4o 均分 7.3/10 (偏差 +G3.6)，Gemma3-27B 跌至 4.6/10',
    tunnelCrewSolution: '独立确定性程序对每一环结果逐项对拍，发现偏差直接打回重写',
    tunnelCrewEvidence: '国标官方 81 环与 3 个对策区段 100% 逐项一致',
  },
  {
    dimension: '重复运行一致性',
    freeAgentIssue: '同输入连跑结果大幅漂移，调低温度削弱推理、调高无法复现',
    freeAgentEvidence: '同场景连跑 5 轮得分在 5.0 至 8.3 之间波动',
    tunnelCrewSolution: '算法执行与规则判定交由确定性运行底座，模型只生成受检计算代码',
    tunnelCrewEvidence: '相同输入连续 3 轮运行结果哈希 100% 比特级一致',
  },
  {
    dimension: '空间定位与测量',
    freeAgentIssue: '视觉模型直接盲猜病害坐标与尺寸，缺少物理标尺仍编造数值',
    freeAgentEvidence: '像素定位平均偏移 243 至 360px，甚至在危房旁建议搭避难所',
    tunnelCrewSolution: '经典 OpenCV 零训练分割测宽 + 无标尺或低把握强制暂停人工确认',
    tunnelCrewEvidence: '60 张真值离线评测裂缝平均交并比提升至 41.80% (提升 5.75 倍)',
  },
  {
    dimension: '知识来源与规范',
    freeAgentIssue: '依赖开放网页检索，用大模型互相打分，混入过时或错误口径',
    freeAgentEvidence: '抓取前 2 条网页作依据，缺乏国标真值基准核验',
    tunnelCrewSolution: '内置全 78 页人工核验版本化国标与论文规则库，显式修正印刷与量纲勘误',
    tunnelCrewEvidence: '内置 T/CECS 788、TSI、云-Copula 三套 5 级体系与 4 项关键勘误',
  },
  {
    dimension: '安全追责与复算',
    freeAgentIssue: '对话黑盒不可复算，难以满足地铁工程签发与终身质量负责制',
    freeAgentEvidence: '无法定位某一个定级结论出自哪条条款或哪段算式',
    tunnelCrewSolution: '每项结论四级穿透溯源，支持下载零依赖脱机复算包离线复核',
    tunnelCrewEvidence: '单次运行全程写入本地审计库，四级溯源覆盖率 100%',
  },
];

export const AGENT_STEPS: AgentStepItem[] = [
  {
    stepNumber: '01',
    roleTitle: '规划智能体',
    plainTitle: '制定评估方案',
    responsibility: '读取逐环实测数据与现场影像清单，识别适用评价体系，拆解清晰计算步骤与检查项。',
    boundary: '只负责出方案，不能跳过检查直接改写最终结论。',
  },
  {
    stepNumber: '02',
    roleTitle: '编程智能体',
    plainTitle: '编写并执行计算',
    responsibility: '依据国标规则独立编写带条文锚点的计算脚本，在独立隔离受限环境中完成全部环段验算。',
    boundary: '禁止读写系统外目录或联网，超时与内存超限自动熔断。',
  },
  {
    stepNumber: '03',
    roleTitle: '核查与独立验算',
    plainTitle: '核对计算结果，算错打回重写',
    responsibility: '独立基准程序逐环比对计算结果；一旦查出偏差，核查智能体定位根因并打回定向重写。',
    boundary: '最多 3 轮硬停；未通过绝不放行，也不捏造通过结论。',
  },
  {
    stepNumber: '04',
    roleTitle: '视觉复核与报告',
    plainTitle: '确认现场照片并生成报告',
    responsibility: '低把握、无标尺或触红线照片必须由工程师人工确认；全部锁数后输出 9 段国标中文报告。',
    boundary: '报告智能体只解释三体系分歧与建议，严禁改动任何已验算数字。',
  },
];

export const REWRITE_ROUNDS: RewriteRoundItem[] = [
  {
    id: 'round1',
    tabLabel: '第 1 轮 · 拦截偏差',
    statusLabel: '验算拦截 2 处环级错判',
    statusTone: 'red',
    headline: '初版代码误用内置银行家舍入，导致第 112 环与第 116 环被压低为 4 级',
    explanation:
      '系统在独立对拍阶段立刻捕获第 112 环与第 116 环实得 4.5 分却输出 4 级的偏差，流程原地暂停并拒绝生成报告。',
    consistency: '79 / 81 环一致 (拦截)',
    diffLines: [
      { type: 'context', lineNo: '42', code: '# @rule[T/CECS788-5.0.4] 单环综合健康度取整' },
      { type: 'remove', lineNo: '43', code: 'def calc_ring_grade(raw_score: float) -> int:' },
      { type: 'remove', lineNo: '44', code: '    # 误用内置 round(): round(4.5) == 4 导致 112/116 环错判' },
      { type: 'remove', lineNo: '45', code: '    return int(round(raw_score))' },
      { type: 'context', lineNo: '46', code: '# 独立验算回执: ring 112 期望 5 实得 4; ring 116 期望 5 实得 4' },
    ],
  },
  {
    id: 'round2',
    tabLabel: '第 2 轮 · 定向打回',
    statusLabel: '核查员定位根因并限幅复审',
    statusTone: 'amber',
    headline: '核查智能体指出取整规则与边界上限缺口，要求改用数学四舍五入并补齐极值处理',
    explanation:
      '核查智能体只看到结构化偏差明细与条款原文，不接触内部轮次计数；它明确给出修订清单并定向退回编程智能体修改。',
    consistency: '复审发现极值上限缺口',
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
    tabLabel: '第 3 轮 · 全部一致',
    statusLabel: '81 环与 3 个对策区段 100% 锁定',
    statusTone: 'green',
    headline: '补齐表 B.0.9 极值勘误与第 5.0.12 条强制红线，全部 91 项校验零偏差通过',
    explanation:
      '代码通过静态安全检查与独立隔离复算，81 个单环等级、3 个对策区段与全部红线规则 100% 一致，自动打包脱机复算文件并进入报告撰写。',
    consistency: '81 / 81 环 + 3 区段全过',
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
    title: '管片横向贯穿裂缝 (红外巡检扫描)',
    category: '结构裂缝',
    ringText: '第 112 环 · L1 块',
    rawSrc: './evidence/P01_raw.png',
    annotatedSrc: './evidence/P01_annotated.png',
    requiresHumanConfirm: false,
    gateLabel: '标尺齐全 · 自动测宽入账',
    gateTone: 'green',
    scaleText: '标定比例尺 0.20 mm/px',
    findingText: '采用多尺度黑帽与二维管状滤波提取真实裂缝骨骼，结合已知标尺换算最大缝宽，直接锚定第 112 环台账。',
    citationText: '影像来源: TACK Tunnel Data (Sjölander et al., 2025, arXiv:2512.14477)',
  },
  {
    id: 'P06',
    code: 'P06',
    title: '低照度螺栓角部疑似渗漏 (无标尺)',
    category: '渗漏水 · 人工复核门禁',
    ringText: '第 144 环 · F 块',
    rawSrc: './evidence/P06_raw.png',
    annotatedSrc: './evidence/P06_annotated.png',
    requiresHumanConfirm: true,
    gateLabel: '无标定比例尺 · 强制挂起待确认',
    gateTone: 'amber',
    scaleText: '缺少物理标定比例尺',
    findingText: '由于现场照片未附带物理标尺且暗影区把握度偏低，系统自动暂停流转并交由工程师复核，绝不编造毫米数值。',
    citationText: '影像来源: TACK Tunnel Data (Sjölander et al., 2025, arXiv:2512.14477)',
  },
  {
    id: 'P07',
    code: 'P07',
    title: '混凝土结构重度剥落与钢筋外露锈蚀',
    category: '剥落露筋 · 5.0.12 红线',
    ringText: '第 152 环 · F 块',
    rawSrc: './evidence/P07_raw.jpg',
    annotatedSrc: './evidence/P07_annotated.png',
    requiresHumanConfirm: true,
    gateLabel: '命中第 5.0.12 条安全红线',
    gateTone: 'red',
    scaleText: '标定比例尺 0.35 mm/px',
    findingText: '局部粗糙度与面积检测识别重度剥落与露筋特征，触发第 5.0.12 条强制 4 级以上安全红线并要求工程师人工签核。',
    citationText: '影像来源: Wikimedia Commons Public Domain (Spalling Concrete)',
  },
  {
    id: 'P04',
    code: 'P04',
    title: '上海地铁盾构管片螺栓槽上方裂缝 (彩色实拍)',
    category: '复杂背景裂缝',
    ringText: '第 135 环 · L2 块',
    rawSrc: './evidence/P04_raw.jpg',
    annotatedSrc: null,
    requiresHumanConfirm: false,
    gateLabel: '复杂管线背景 · 稳定检出',
    gateTone: 'green',
    scaleText: '标定比例尺 0.25 mm/px',
    findingText: '在真实地铁隧道电缆管线、螺栓盒与接缝共存的彩色实拍画面中，能够区分笔直管片拼缝与曲折结构裂缝。',
    citationText: '影像来源: 同济大学公开学术样例 (Feng et al., 2024, Structural Health Monitoring)',
  },
  {
    id: 'P09',
    code: 'P09',
    title: '上海地铁正常无病害盾构管片对照图',
    category: '阴性对照样本',
    ringText: '第 165 环 · B2 块',
    rawSrc: './evidence/P09_raw.jpg',
    annotatedSrc: null,
    requiresHumanConfirm: false,
    gateLabel: '正常无病害 · 零误报通过',
    gateTone: 'green',
    scaleText: '标定比例尺 0.25 mm/px',
    findingText: '包含红色消防管道、黑色线缆与管片正常接缝，用于检验系统在复杂工况下不把正常设施误判为病害。',
    citationText: '影像来源: 同济大学公开学术样例 (Feng et al., 2024, Structural Health Monitoring)',
  },
];

export const BENCHMARK_CASES: BenchmarkCase[] = [
  {
    id: 'case81',
    tabLabel: '国标官方 81 环黄金基准',
    title: 'T/CECS 788-2020 条文说明表 2 (第 100 至 180 环)',
    subtitle: '按单条病害实例逐项扣分，使用数学四舍五入精确复现规范官方 3 个对策区段。',
    sourceNote: '基准来源: T/CECS 788-2020 全 78 页扫描件逐页核验台账',
    headlineStats: [
      { label: '单环逐项一致率', value: '81 / 81 环', detail: '全部单环综合等级与官方表 2 零偏差' },
      { label: '5 级大修区段', value: '110 至 160 环', detail: '连续 51 环精确合并，起止环号一致' },
      { label: 'TSI 区间综合值', value: '3.01', detail: '高分代表更健康 (5 最好至 1 最差)' },
    ],
    sections: [
      {
        range: '第 100 至 109 环 (10 环)',
        grade: '3 级区段',
        gradeLevel: 3,
        measure: '加强监测与局部修补',
        basis: 'T/CECS 788 表 5.0.8 / 5.0.9',
      },
      {
        range: '第 110 至 160 环 (51 环)',
        grade: '5 级大修区段',
        gradeLevel: 5,
        measure: '立即制定专项大修与加固方案',
        basis: '含第 112、116 环 4.5 分数学进位',
      },
      {
        range: '第 161 至 180 环 (20 环)',
        grade: '3 级区段',
        gradeLevel: 3,
        measure: '常规加密巡检与接缝防渗治理',
        basis: 'T/CECS 788 表 5.0.9 对策合并',
      },
    ],
    corrections: [
      {
        title: '单环取整规则 (式 5.0.4)',
        wrongValue: '银行家舍入 4.5 -> 4',
        rightValue: '数学四舍五入 4.5 -> 5',
        reason: '修复第 112 环与第 116 环被低估一级的风险，确保 5 级大修区段完整覆盖。',
      },
      {
        title: '表 B.0.9 极值印刷勘误',
        wrongValue: '原表误印上限 < 8',
        rightValue: '修正为 ec >= 7, ep >= 6',
        reason: '避免超限极值数据因区间上限缺口而意外落空或归零。',
      },
      {
        title: '表 4.3.1 渗漏水线漏阈值',
        wrongValue: '常见识别误读 > 30 滴/min',
        rightValue: '规范原值 > 300 滴/min',
        reason: '依据全 78 页扫描件人工逐页核验，杜绝量级差 10 倍的误判。',
      },
    ],
  },
  {
    id: 'case582',
    tabLabel: '上海地铁 582 环真实区间',
    title: '三套 5 级兼容评价体系并行诊断与量纲勘误',
    subtitle: '在同一份 582 环实测数据上并行输出国标、TSI 与云-Copula 结论，并对论文原始量纲与参数笔误给出可复算修正。',
    sourceNote: '基准来源: 赵帅博士论文第 4 章与 Li et al. (TUST 2017) 实测算例',
    headlineStats: [
      { label: 'TSI 真实区间值', value: '3.97', detail: '修正收敛单位为千分比外径后真实值 (纠偏前 2.43)' },
      { label: '云-Copula 综合定级', value: 'IV 级', detail: '完整纳入 X5 剥落面积并修正正态云熵值 En' },
      { label: '三体系并行核验', value: '3 / 3 套', detail: 'T/CECS 788 + TSI + 云-Copula 同步仲裁' },
    ],
    sections: [
      {
        range: '国标 T/CECS 788-2020',
        grade: '局部高危锁定',
        gradeLevel: 4,
        measure: '守住行车安全底线，精准点名局部超限环',
        basis: '单环极值法 + 第 5.0.12 条强制红线',
      },
      {
        range: 'TSI (Li et al., 2017)',
        grade: '3.97 分 (良好偏中)',
        gradeLevel: 2,
        measure: '200 环级宏观健康筛查与在线第 41 组重拟合',
        basis: '收敛 20.31 mm / 6200 mm = 3.276‰D',
      },
      {
        range: '云-Copula-证据理论',
        grade: 'IV 级预警',
        gradeLevel: 4,
        measure: '五维不确定性融合与冲突度量化仲裁',
        basis: '保留 X5 剥落极值 + 修正 En = 0.0333',
      },
    ],
    corrections: [
      {
        title: 'TSI 收敛变形量纲纠偏',
        wrongValue: '直接代入 20.31 mm -> TSI 2.43',
        rightValue: '换算 3.276 ‰D -> TSI 3.97',
        reason: '按上海地铁 6200 mm 标准外径换算为千分比，避免跨 1.5 个等级的严重失真。',
      },
      {
        title: '正态云模型熵值 En 笔误修正',
        wrongValue: '原文表 4.8/4.10 误写 0.333',
        rightValue: '数学推导真值 En = 0.0333',
        reason: '修正 10 倍量级笔误，同时在报告中保留原始对照供专家复核。',
      },
      {
        title: 'X5 剥落面积与极值保护',
        wrongValue: '遗漏 X5 或丢弃超限值',
        rightValue: '全量纳入 X1 至 X5 并保留极值',
        reason: '杜绝极端危险管片因超出常规区间而被静默丢弃。',
      },
    ],
  },
];

export const TRACE_LEVELS: TraceLevelItem[] = [
  {
    id: 'formula',
    tabLabel: '1. 算式口径',
    title: '逐条病害扣分与数学四舍五入明细',
    badge: '可人工心算复核',
    summary: '每一环的综合得分由全部单条病害实例权重逐条累加，绝不先合并同类病害。',
    contentLines: [
      '示例对象: 第 112 环 (国标 81 环黄金基准)',
      '计算算式: 基准分 4.0 + 病害实例累计增量 0.5 = 4.50',
      '取整口径: ROUND_HALF_UP(4.50) -> 5 级 (大修对策区段 110 至 160 环)',
      '红线复核: 未命中 5.0.12 强制红线，按计算终值锁定 5 级',
    ],
  },
  {
    id: 'clause',
    tabLabel: '2. 国标原条文',
    title: '版本化受审规则库条款锚点',
    badge: '全 78 页人工核验',
    summary: '结论直接挂载本地受审国标条款原文与修订说明，不从开放网页临时抓取。',
    contentLines: [
      '条款编号: T/CECS 788-2020 第 5.0.4 条 / 第 5.0.9 条 / 第 5.0.12 条',
      '条文要求: 环健康度按病害实例累加并四舍五入取整；命中六类结构安全红线强制判定不低于 4 级',
      '规则版本: cecs788_v1.json (含表 B.0.9 与表 4.3.1 勘误记录)',
    ],
  },
  {
    id: 'code',
    tabLabel: '3. 计算源码行',
    title: '带条款锚点的独立计算脚本行号定位',
    badge: '隔离环境受限运行',
    summary: '每条计算逻辑都带有 # @rule[条款ID] 锚点，审查时直接跳至对应源码行与修改对比。',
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
    title: '零外部依赖的独立校验档案',
    badge: '支持断网独立重跑',
    summary: '每次通过验算的运行都会自动打包脚本、输入数据、规则文件与 SHA-256 摘要，脱离平台也能独立复算。',
    contentLines: [
      '压缩包内含: calc_agent.py + tunnel_sdk.py + input.json + rules.json + manifest.sha256',
      '脱机运行: 解压后执行 python3 calc_agent.py 即可在任意无网机器复现 100% 相同结果',
      '审计追踪: 同步记录每次模型调用耗时、令牌消耗与轮次改码对比',
    ],
  },
];
