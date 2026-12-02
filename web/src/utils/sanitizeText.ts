const ENGINEERING_REWRITES: Array<[RegExp, string]> = [
  [/\btunnel_sdk\s*接口契约/gi, '国标计算库规范'],
  [/\btunnel_sdk\b/gi, '国标计算库'],
  [/\bOracle\b/gi, '独立基准程序'],
  [/\bLLM\b/gi, '智能体'],
  [/\bHITL\b/gi, '人工确认'],
  [/\bMock\b/gi, '模拟'],
  [/纯几何分割降级模式/g, '基础几何识别模式'],
  [/降级模式/g, '基础识别模式'],
  [/门禁阈值/g, '复核触发条件'],
  [/视觉门禁/g, '视觉复核机制'],
  [/人工确认门禁/g, '人工确认机制'],
  [/门禁/g, '复核规则'],
  [/\bTHIR\b/gi, '单环综合健康等级'],
  [/\btmax\b/gi, '最严重单项等级'],
  [/\[E-\d+\]/gi, ''],
  [/\[E-MAX-ROUNDS\]/gi, ''],
  [/\bE-(?:401|201|301|104|001)\b/gi, ''],
  [/E-MAX-ROUNDS/gi, '连续 3 轮复核仍未通过'],
  [/自愈/g, '自动查错重算'],
  [/沙箱/g, '隔离环境'],
  [/对拍/g, '核对'],
  [/硬停/g, '自动终止'],
  [/令牌/g, '字符单元'],
  [/熔断冷却/g, '暂缓保护'],
  [/占位符|占位/g, '待填项'],
  [/原型/g, '示例'],
  [/待核验/g, '待核实'],
  [/开发中/g, '暂未开放'],
  [/字段/g, '条目'],
  [/\u9884\u7f6e\u5f52\u6863/g, '历史归档'],
  [/\u9884\u7f6e\u7b97\u4f8b/g, '测试集'],
  [/\u5185\u7f6e\u57fa\u51c6/g, '标准规范'],
  [/(?<![A-Za-z0-9_/.-])API(?![A-Za-z0-9_])/gi, '服务'],
  [/接口/g, '服务'],
  [/->/g, '→'],
];

/**
 * 将后端日志、失败原因、报告正文/表头/单元格、历史任务名称中的工程内部术语与缩写
 * 统一转换为用户可理解的规范中文表达。
 */
export function sanitizeEngineeringText(raw: string): string {
  if (!raw) return '';
  let text = String(raw);
  for (const [pattern, replacement] of ENGINEERING_REWRITES) {
    text = text.replace(pattern, replacement);
  }
  return text
    .replace(/\s{2,}/g, ' ')
    .replace(/^[，。；：、\s]+/, '')
    .replace(/[，、；]+$/, '')
    .trim();
}
