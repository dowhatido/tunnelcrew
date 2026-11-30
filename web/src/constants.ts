export const GRADE_COLORS: Record<number, { main: string; soft: string; border: string; label: string; short: string }> = {
  1: { main: '#3E9B76', soft: 'rgba(62, 155, 118, 0.14)', border: 'rgba(62, 155, 118, 0.42)', label: '1 级（优）', short: '1 级' },
  2: { main: '#3D8FA6', soft: 'rgba(61, 143, 166, 0.14)', border: 'rgba(61, 143, 166, 0.42)', label: '2 级（良）', short: '2 级' },
  3: { main: '#D4963A', soft: 'rgba(212, 150, 58, 0.14)', border: 'rgba(212, 150, 58, 0.44)', label: '3 级（中）', short: '3 级' },
  4: { main: '#DF6B3B', soft: 'rgba(223, 107, 59, 0.14)', border: 'rgba(223, 107, 59, 0.44)', label: '4 级（差）', short: '4 级' },
  5: { main: '#E5484D', soft: 'rgba(229, 72, 77, 0.15)', border: 'rgba(229, 72, 77, 0.46)', label: '5 级（危）', short: '5 级' },
};

export const UNEVALUATED_COLOR = '#4E5D70';
export const ACCENT_COLOR = '#3B82F6';
export const ACCENT_SOFT = 'rgba(59, 130, 246, 0.14)';

export const SEGMENT_BLOCKS = ['F', 'L1', 'L2', 'B1', 'B2', 'B3'] as const;
export type SegmentBlock = (typeof SEGMENT_BLOCKS)[number];

export const SEGMENT_BLOCK_NAMES: Record<SegmentBlock, string> = {
  F: '封顶块 F',
  L1: '左邻接块 L1',
  L2: '右邻接块 L2',
  B1: '左标准块 B1',
  B2: '右标准块 B2',
  B3: '底标准块 B3',
};

export const FAULT_MODES = [
  { id: 'none', label: '标准诊断（无故障注入）', desc: '按当前算例与配置执行标准多智能体诊断' },
  { id: 'E-401', label: '边界舍入偏差自愈演练', desc: '注入银行家舍入误差，验证独立对拍检出并第 2 轮自主修复' },
  { id: 'E-201', label: '收敛量纲错位自愈演练', desc: '注入毫米与千分比量纲错位，验证物理换算纠偏' },
  { id: 'E-301', label: '脚本安全/崩溃拦截演练', desc: '注入计算脚本运行异常，验证沙箱门禁捕获与重写' },
  { id: 'E-104', label: '缺失必检监测列拦截演练', desc: '模拟台账缺少必检物理列，验证入检前阻断带病计算' },
  { id: 'E-001', label: '国标规则篡改拒放行演练', desc: '模拟规则表阈值倒序或缺失出处，验证启动强校验拦截' },
  { id: 'E-MAX-ROUNDS', label: '连续 3 轮无法修复停机演练', desc: '验证达到 3 轮自愈硬上限后诚实停机并生成失败诊断报告' },
] as const;

export const RUN_STATUS_META: Record<
  string,
  { label: string; tone: 'neutral' | 'accent' | 'grade1' | 'grade2' | 'grade3' | 'grade4' | 'grade5' }
> = {
  IDLE: { label: '就绪待命', tone: 'neutral' },
  QUEUED: { label: '已入队等待', tone: 'grade2' },
  VALIDATING_INPUT: { label: '规则与数据入检', tone: 'grade2' },
  AWAITING_VISION_CONFIRM: { label: '暂停 · 待人工复核', tone: 'grade3' },
  PLANNING: { label: '规划智能体拆解', tone: 'accent' },
  GENERATING: { label: '编程智能体编码', tone: 'accent' },
  STATIC_CHECKING: { label: '安全门禁审查', tone: 'grade2' },
  EXECUTING: { label: '隔离沙箱执行', tone: 'grade2' },
  VERIFYING: { label: '独立确定性验算', tone: 'accent' },
  ROUTING: { label: '归因打回重写', tone: 'grade4' },
  SYNTHESIZING: { label: '报告仲裁锁数', tone: 'accent' },
  DELIVERED: { label: '已验算交付', tone: 'grade1' },
  FAILED: { label: '已拦截终止', tone: 'grade5' },
  CANCELLED: { label: '已人工终止', tone: 'neutral' },
  REPLAYING: { label: '离线自愈回放', tone: 'accent' },
};

export const EVENT_ROLE_META: Record<string, { role: string; tone: 'neutral' | 'accent' | 'grade1' | 'grade3' | 'grade4' | 'grade5' }> = {
  'run.started': { role: '总控底座', tone: 'neutral' },
  'vision.pending': { role: '视觉巡检', tone: 'grade3' },
  'vision.confirmed': { role: '人工复核', tone: 'grade1' },
  'vision.rejected': { role: '人工复核', tone: 'grade4' },
  'plan.created': { role: '规划智能体', tone: 'accent' },
  'code.generated': { role: '编程智能体', tone: 'accent' },
  'static.checked': { role: '安全门禁', tone: 'grade1' },
  'exec.done': { role: '隔离沙箱', tone: 'neutral' },
  'verify.result': { role: '独立验算', tone: 'grade1' },
  'route.rejected': { role: '归因路由', tone: 'grade5' },
  'report.ready': { role: '报告仲裁', tone: 'grade1' },
  'deliver.done': { role: '总控底座', tone: 'grade1' },
  'run.failed': { role: '总控底座', tone: 'grade5' },
  'run.cancelled': { role: '总控底座', tone: 'neutral' },
  'replay.done': { role: '离线回放', tone: 'accent' },
};

export const DEFECT_TYPE_LABELS: Record<string, string> = {
  crack: '管片裂缝',
  leakage: '渗漏水',
  spalling: '剥落与露筋',
  convergence: '横向收敛',
  ring_opening: '环缝张开',
  longitudinal_opening: '纵缝张开',
  dislocation: '接缝错台',
  leaching: '泛碱析钙',
  normal: '正常无病害',
};

// 与 backend/rules/cecs788_v1.json 严格一致的兜底词典（运行时优先读取 /api/rules 下发值）
export const REDLINE_OPTIONS = [
  { code: 'RL-1', label: '拱部管片混凝土大块剥离、掉块或严重露筋危及行车限界' },
  { code: 'RL-2', label: '拱部出现连续线漏（>300 滴/分）或渗漏传至接触网危及供电安全' },
  { code: 'RL-3', label: '纵环缝嵌缝止水材料脱出悬垂长度超过 20 厘米侵入限界' },
  { code: 'RL-4', label: '隧底道床涌水涌砂或隆起导致轨道几何形位突变' },
  { code: 'RL-5', label: '连接螺栓大面积断裂脱落或手孔压溃导致结构传力失效' },
  { code: 'RL-6', label: '联络通道、疏散平台或旁通道接口出现明显失稳开裂' },
] as const;

export const ARTIFACT_ITEMS = [
  { name: 'report.md', label: '国标评估报告', ext: '文稿' },
  { name: 'calc_agent.py', label: '独立计算脚本', ext: '源码' },
  { name: 'run.jsonl', label: '全链路日志', ext: '审计' },
  { name: 'verify_result.json', label: '对拍验算清单', ext: '核验' },
  { name: 'offline_bundle.zip', label: '脱机复算验证包', ext: '一键复现' },
] as const;

export const ROLE_NAME_ZH: Record<string, string> = {
  vision: '视觉巡检',
  planner: '规划智能体',
  coder: '编程智能体',
  reviewer: '归因路由',
  reporter: '报告仲裁',
  config_audit: '配置审计',
};
