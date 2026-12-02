const ENGINEERING_REWRITES: Array<[RegExp, string]> = [
  [/\btunnel_sdk\s*接口契约/gi, '国标计算库规范'],
  [/\btunnel_sdk\b/gi, '国标计算库'],
  [/\bOracle\b/gi, '独立基准程序'],
  [/\bLLM\b/gi, '智能体'],
  [/\bHITL\b/gi, '人工确认'],
  [/\bMock\b/gi, '模拟'],
  [/\[E-\d+\]/gi, ''],
  [/\[E-MAX-ROUNDS\]/gi, ''],
  [/E-MAX-ROUNDS/gi, '连续 3 轮复核仍未通过'],
  [/自愈/g, '自动查错重算'],
  [/沙箱/g, '隔离环境'],
  [/对拍/g, '核对'],
  [/硬停/g, '自动终止'],
  [/令牌/g, '字符单元'],
  [/熔断冷却/g, '暂缓保护'],
  [/(?<![A-Za-z0-9_/.-])API(?![A-Za-z0-9_])/g, '服务'],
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
