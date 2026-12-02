export const GRADE_COLORS: Record<
  number,
  { main: string; soft: string; border: string; label: string; short: string; action: string }
> = {
  1: { main: '#047857', soft: '#ECFDF5', border: '#A7F3D0', label: '1 级（优）', short: '1 级', action: '正常监测' },
  2: { main: '#0369A1', soft: '#F0F9FF', border: '#BAE6FD', label: '2 级（良）', short: '2 级', action: '常规巡检' },
  3: { main: '#92400E', soft: '#FFFBEB', border: '#FCD34D', label: '3 级（中）', short: '3 级', action: '保养跟踪' },
  4: { main: '#C2410C', soft: '#FFF7ED', border: '#FDBA74', label: '4 级（差）', short: '4 级', action: '重点整治' },
  5: { main: '#DC2626', soft: '#FEF2F2', border: '#FECACA', label: '5 级（危）', short: '5 级', action: '需大修' },
};

export const UNEVALUATED_COLOR = '#64748B';
export const ACCENT_COLOR = '#2563EB';
export const ACCENT_SOFT = '#EFF6FF';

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
  {
    id: 'none',
    label: '标准评估（正常流程）',
    desc: '按当前算例与国标规则执行完整的多智能体协作评估',
  },
  {
    id: 'E-401',
    label: '取整算错自动打回演练',
    desc: '模拟第 1 轮出现四舍五入偏差，观察审查智能体查出错误并打回编程智能体重写，第 2 轮核对通过',
  },
  {
    id: 'E-201',
    label: '单位换算错误纠偏演练',
    desc: '模拟毫米与千分比单位混淆，观察系统查出偏差并自动修正换算公式',
  },
  {
    id: 'E-301',
    label: '程序运行异常拦截演练',
    desc: '模拟计算脚本执行出错，观察隔离环境捕获错误并交回重写',
  },
  {
    id: 'E-104',
    label: '缺少必检监测列拦阻演练',
    desc: '模拟上传表格缺少必填物理监测列，在开始计算前给出明确提示并拦阻',
  },
  {
    id: 'E-001',
    label: '国标规则异常拦阻演练',
    desc: '模拟规则表阈值异常，系统在启动检查阶段直接拦截放行',
  },
  {
    id: 'E-MAX-ROUNDS',
    label: '连续 3 轮仍未通过自动停机演练',
    desc: '验证连续 3 轮修改仍无法核对一致时，系统诚实停下并给出原因报告，绝不强行通过',
  },
] as const;

export const RUN_STATUS_META: Record<
  string,
  { label: string; tone: 'neutral' | 'accent' | 'grade1' | 'grade2' | 'grade3' | 'grade4' | 'grade5' }
> = {
  IDLE: { label: '准备就绪', tone: 'neutral' },
  QUEUED: { label: '排队启动中', tone: 'grade2' },
  VALIDATING_INPUT: { label: '检查数据与规则', tone: 'grade2' },
  AWAITING_VISION_CONFIRM: { label: '待你确认照片', tone: 'grade3' },
  PLANNING: { label: '规划智能体制定方案', tone: 'accent' },
  GENERATING: { label: '编程智能体编写计算', tone: 'accent' },
  STATIC_CHECKING: { label: '检查计算程序安全性', tone: 'grade2' },
  EXECUTING: { label: '运行计算程序', tone: 'grade2' },
  VERIFYING: { label: '审查智能体核对结果', tone: 'accent' },
  ROUTING: { label: '查出偏差，打回重写中', tone: 'grade4' },
  SYNTHESIZING: { label: '报告智能体汇总成稿', tone: 'accent' },
  DELIVERED: { label: '已核对一致', tone: 'grade1' },
  FAILED: { label: '已停下并报错', tone: 'grade5' },
  CANCELLED: { label: '已手动终止', tone: 'neutral' },
  REPLAYING: { label: '正在回放协作过程', tone: 'accent' },
};

export const EVENT_ROLE_META: Record<
  string,
  { role: string; tone: 'neutral' | 'accent' | 'grade1' | 'grade3' | 'grade4' | 'grade5' }
> = {
  'run.started': { role: '任务调度', tone: 'neutral' },
  'vision.pending': { role: '现场照片识别', tone: 'grade3' },
  'vision.confirmed': { role: '人工照片确认', tone: 'grade1' },
  'vision.rejected': { role: '人工驳回照片', tone: 'grade4' },
  'plan.created': { role: '规划智能体', tone: 'accent' },
  'code.generated': { role: '编程智能体', tone: 'accent' },
  'static.checked': { role: '程序安全检查', tone: 'grade1' },
  'exec.done': { role: '计算程序执行', tone: 'neutral' },
  'verify.result': { role: '审查与验算智能体', tone: 'grade1' },
  'route.rejected': { role: '查错打回重写', tone: 'grade5' },
  'report.ready': { role: '报告智能体', tone: 'grade1' },
  'deliver.done': { role: '评估交付完成', tone: 'grade1' },
  'run.failed': { role: '任务异常停止', tone: 'grade5' },
  'run.cancelled': { role: '手动终止', tone: 'neutral' },
  'replay.done': { role: '回放完成', tone: 'accent' },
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
  { code: 'RL-1', label: '拱部管片混凝土大块剥离、掉块或严重露筋危及行车限界' },
  { code: 'RL-2', label: '拱部出现连续线漏（>300 滴/分）或渗漏传至接触网危及供电安全' },
  { code: 'RL-3', label: '纵环缝嵌缝止水材料脱出悬垂长度超过 20 厘米侵入限界' },
  { code: 'RL-4', label: '隧底道床涌水涌砂或隆起导致轨道几何形位突变' },
  { code: 'RL-5', label: '连接螺栓大面积断裂脱落或手孔压溃导致结构传力失效' },
  { code: 'RL-6', label: '联络通道、疏散平台或旁通道衔接处出现明显失稳开裂' },
] as const;

export const ARTIFACT_ITEMS = [
  { name: 'report.md', label: '国标评估报告', ext: 'Markdown' },
  { name: 'calc_agent.py', label: '本次计算程序', ext: 'Python 源码' },
  { name: 'verify_result.json', label: '结果核对清单', ext: '核验记录' },
  { name: 'run.jsonl', label: '完整过程记录', ext: '审计记录' },
  { name: 'offline_bundle.zip', label: '脱机复算验证包', ext: '一键复现 ZIP' },
] as const;

export const ROLE_NAME_ZH: Record<string, string> = {
  vision: '现场照片识别',
  planner: '规划智能体',
  coder: '编程智能体',
  reviewer: '审查与验算智能体',
  reporter: '报告智能体',
  config_audit: '系统配置',
};
