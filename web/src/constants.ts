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
  { id: 'none', label: '无故障（正常诊断）', desc: '按当前算例与配置执行标准诊断流程' },
  { id: 'E-104', label: 'E-104 缺关键监测列', desc: '模拟缺少核心监测列，验证入检前阻断' },
  { id: 'E-201', label: 'E-201 物理量纲错位', desc: '模拟收敛毫米错标千分比，验证自愈换算' },
  { id: 'E-301', label: 'E-301 脚本语法/运行崩溃', desc: '模拟计算脚本异常，验证门禁捕获与重写' },
  { id: 'E-401', label: 'E-401 边界舍入偏差', desc: '模拟第 112/116 环错判为 4 级，验证对拍纠偏' },
  { id: 'E-001', label: 'E-001 规则表篡改拦截', desc: '模拟阈值倒序或缺失出处，验证启动拒放行' },
] as const;

export const RUN_STATUS_META: Record<
  string,
  { label: string; tone: 'neutral' | 'accent' | 'grade1' | 'grade2' | 'grade3' | 'grade4' | 'grade5' }
> = {
  IDLE: { label: '就绪待命', tone: 'neutral' },
  QUEUED: { label: '已入队等待', tone: 'grade2' },
  VALIDATING_INPUT: { label: '规则与数据入检', tone: 'grade2' },
  AWAITING_VISION_CONFIRM: { label: '待人工复核', tone: 'grade3' },
  PLANNING: { label: '任务规划中', tone: 'accent' },
  GENERATING: { label: '编写计算脚本', tone: 'accent' },
  STATIC_CHECKING: { label: '安全门禁审查', tone: 'grade2' },
  EXECUTING: { label: '沙箱隔离执行', tone: 'grade2' },
  VERIFYING: { label: '独立确定性验算', tone: 'accent' },
  ROUTING: { label: '归因打回重写', tone: 'grade4' },
  SYNTHESIZING: { label: '生成评估报告', tone: 'accent' },
  DELIVERED: { label: '已验算交付', tone: 'grade1' },
  FAILED: { label: '任务执行失败', tone: 'grade5' },
  CANCELLED: { label: '已人工终止', tone: 'neutral' },
  REPLAYING: { label: '离线回放模式', tone: 'accent' },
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

export const REDLINE_OPTIONS = [
  { code: 'RL-1', label: 'RL-1 顶部混凝土大块剥离掉块或露筋' },
  { code: 'RL-2', label: 'RL-2 拱部线漏（大于 300 滴/分）或传至接触网' },
  { code: 'RL-3', label: 'RL-3 纵环缝嵌缝料悬垂超过 20 厘米' },
  { code: 'RL-4', label: 'RL-4 疏散平台或联络通道严重失稳' },
  { code: 'RL-5', label: 'RL-5 管片连接螺栓断裂脱落危及行车' },
  { code: 'RL-6', label: 'RL-6 衬砌大面积压溃或涌水涌砂淹轨' },
] as const;

export const ARTIFACT_ITEMS = [
  { name: 'report.md', label: '评估报告', ext: 'Markdown' },
  { name: 'calc_agent.py', label: '计算脚本', ext: 'Python' },
  { name: 'run.jsonl', label: '运行日志', ext: '事件流' },
  { name: 'verify_result.json', label: '验算清单', ext: '核验包' },
] as const;
