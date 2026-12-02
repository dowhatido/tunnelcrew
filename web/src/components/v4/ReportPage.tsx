import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Download,
  ExternalLink,
  GitCompare,
  Search,
  X,
} from 'lucide-react';
import { getArtifactDownloadUrl } from '../../api';
import { GRADE_COLORS, ROLE_NAME_ZH } from '../../constants';
import type {
  EvalResultBundle,
  LlmCallAudit,
  ReportAnchor,
  TraceEntry,
  TraceResponse,
} from '../../types';
import { Badge, Button, EmptyState, type BadgeProps } from '../ui/Primitives';

export interface ReportPageProps {
  activeRunId: string | null;
  datasetName: string;
  resultBundle: EvalResultBundle | null;
  reportMd: string;
  reportAnchors: ReportAnchor[];
  traceData: TraceResponse | null;
  activeTraceEntry: TraceEntry | null;
  llmCalls: LlmCallAudit[];
  onSelectTrace: (traceId: string) => void;
  onJumpToRing: (ringId: number) => void;
  onOpenDiff: () => void;
  onBackWorkbench: () => void;
}

type SectionBlock =
  | { kind: 'heading'; text: string }
  | { kind: 'table'; headers: string[]; alignments: Array<'left' | 'right' | 'center'>; rows: string[][] }
  | { kind: 'paragraph'; text: string };

interface ParsedSection {
  id: string;
  title: string;
  blocks: SectionBlock[];
}

function splitMarkdownRow(line: string): string[] {
  const trimmed = line.trim().replace(/^\|/, '').replace(/\|$/, '');
  return trimmed.split('|').map((cell) => cell.trim().replace(/\*\*/g, ''));
}

function isSeparatorRow(line: string): boolean {
  const cells = splitMarkdownRow(line);
  return cells.length > 0 && cells.every((c) => /^:?-{2,}:?$/.test(c));
}

function parseAlignments(line: string): Array<'left' | 'right' | 'center'> {
  return splitMarkdownRow(line).map((c) => {
    if (c.startsWith(':') && c.endsWith(':')) return 'center';
    if (c.endsWith(':')) return 'right';
    return 'left';
  });
}

function parseReportSections(md: string): ParsedSection[] {
  const rawLines = md.split('\n').map((l) => l.trim());
  const rawSections: Array<{ id: string; title: string; lines: string[] }> = [];
  let current: { id: string; title: string; lines: string[] } | null = null;

  for (const line of rawLines) {
    if (!line) continue;
    if (line.startsWith('## ')) {
      const title = line.replace(/^##\s+/, '');
      current = { id: `sec-${rawSections.length + 1}`, title, lines: [] };
      rawSections.push(current);
    } else if (line.startsWith('# ')) {
      continue;
    } else if (current) {
      current.lines.push(line);
    }
  }

  return rawSections.map((sec) => {
    const blocks: SectionBlock[] = [];
    let i = 0;
    while (i < sec.lines.length) {
      const line = sec.lines[i];
      if (line.startsWith('### ')) {
        blocks.push({ kind: 'heading', text: line.replace(/^###\s+/, '') });
        i += 1;
        continue;
      }
      if (line.startsWith('|')) {
        const tableLines: string[] = [];
        while (i < sec.lines.length && sec.lines[i].startsWith('|')) {
          tableLines.push(sec.lines[i]);
          i += 1;
        }
        if (tableLines.length >= 2 && isSeparatorRow(tableLines[1])) {
          const headers = splitMarkdownRow(tableLines[0]);
          const alignments = parseAlignments(tableLines[1]);
          const rows = tableLines.slice(2).map(splitMarkdownRow);
          blocks.push({ kind: 'table', headers, alignments, rows });
        } else {
          // 容错：无分隔行的单条管道行也转为表
          const headers = splitMarkdownRow(tableLines[0]);
          const rows = tableLines.slice(1).map(splitMarkdownRow);
          blocks.push({
            kind: 'table',
            headers,
            alignments: headers.map(() => 'left'),
            rows,
          });
        }
        continue;
      }
      const cleanText = line
        .replace(/^[-*]\s+/, '')
        .replace(/\*\*/g, '')
        .replace(/tunnel_sdk\s*接口契约/g, '国标计算库规范')
        .replace(/自愈/g, '自动查错重算')
        .replace(/沙箱/g, '隔离环境')
        .replace(/对拍/g, '核对');
      blocks.push({ kind: 'paragraph', text: cleanText });
      i += 1;
    }
    return { id: sec.id, title: sec.title, blocks };
  });
}

function gradeToBadgeTone(raw: string | number | null | undefined): BadgeProps['tone'] {
  const s = String(raw ?? '');
  if (s.includes('5') || s.includes('Ⅴ')) return 'red';
  if (s.includes('4') || s.includes('Ⅳ')) return 'orange';
  if (s.includes('3') || s.includes('Ⅲ')) return 'amber';
  if (s.includes('2') || s.includes('Ⅱ')) return 'accent';
  if (s.includes('1') || s.includes('Ⅰ')) return 'green';
  return 'neutral';
}

export const ReportPage: React.FC<ReportPageProps> = ({
  activeRunId,
  datasetName,
  resultBundle,
  reportMd,
  reportAnchors,
  traceData,
  activeTraceEntry,
  llmCalls,
  onSelectTrace,
  onJumpToRing,
  onOpenDiff,
  onBackWorkbench,
}) => {
  const [anchorQuery, setAnchorQuery] = useState<string>('');
  const [traceOpen, setTraceOpen] = useState<boolean>(false);
  const [activeNavId, setActiveNavId] = useState<string>('sec-methods');

  const sections = useMemo(() => parseReportSections(reportMd), [reportMd]);

  // 左侧目录随滚动动态高亮当前章节
  useEffect(() => {
    if (!resultBundle || typeof IntersectionObserver === 'undefined') return;
    const targetIds = ['sec-methods', 'sec-anchors', ...sections.map((s) => s.id)];
    const elements = targetIds
      .map((id) => document.getElementById(id))
      .filter((el): el is HTMLElement => Boolean(el));
    if (elements.length === 0) return;

    const io = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible[0]?.target.id) {
          setActiveNavId(visible[0].target.id);
        }
      },
      { rootMargin: '-84px 0px -60% 0px', threshold: 0.05 }
    );
    elements.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [resultBundle, sections]);

  // 窄屏溯源浮层支持 Esc 关闭
  useEffect(() => {
    if (!traceOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && window.innerWidth < 1024) {
        setTraceOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [traceOpen]);

  const filteredAnchors = useMemo(() => {
    const q = anchorQuery.trim().toLowerCase();
    if (!q) return reportAnchors;
    return reportAnchors.filter(
      (a) =>
        a.label.toLowerCase().includes(q) ||
        String(a.value).toLowerCase().includes(q) ||
        (a.rule_id || '').toLowerCase().includes(q)
    );
  }, [anchorQuery, reportAnchors]);

  const handlePickAnchor = (anchor: ReportAnchor) => {
    onSelectTrace(anchor.trace_id);
    setTraceOpen(true);
  };

  if (!resultBundle) {
    return (
      <main className="mx-auto w-full max-w-[1180px] px-4 py-10 sm:px-5">
        <h1 className="mb-5 text-[28px] font-extrabold leading-tight text-[#0F172A]">
          盾构隧道结构健康评估报告
        </h1>
        <EmptyState
          title="尚未生成本次评估报告"
          description="请先在工作台上传数据启动诊断，或在「归档与工具」中打开任意历史评估记录。"
          action={
            <Button variant="primary" onClick={onBackWorkbench}>
              <ArrowLeft className="h-4 w-4" />
              <span>返回工作台</span>
            </Button>
          }
        />
      </main>
    );
  }

  const cecs = resultBundle.cross_methods?.cecs788;
  const tsi = resultBundle.cross_methods?.tsi;
  const copula = resultBundle.cross_methods?.cloud_copula;
  const gradeColors = GRADE_COLORS[resultBundle.interval_level] ?? GRADE_COLORS[5];
  const copulaFused = copula?.fused ?? [0, 0, 0, 0, 0];
  const copulaLabels = ['Ⅰ 级（优）', 'Ⅱ 级（良）', 'Ⅲ 级（中）', 'Ⅳ 级（差）', 'Ⅴ 级（危）'];

  const renderTracePanelBody = () => (
    <div className="flex h-full flex-col">
      <div className="sticky top-0 z-10 flex items-center justify-between gap-2 border-b border-[#E2E8F0] bg-white px-5 py-3.5">
        <h2 className="text-[16px] font-bold text-[#0F172A]">四级证据溯源</h2>
        <div className="flex items-center gap-1.5">
          <Button size="sm" variant="ghost" onClick={onOpenDiff}>
            <GitCompare className="h-4 w-4" />
            <span>源码对比</span>
          </Button>
          <button
            type="button"
            aria-label="关闭证据溯源栏"
            onClick={() => setTraceOpen(false)}
            className="press-btn inline-flex h-9 w-9 items-center justify-center rounded-[8px] border border-[#E2E8F0] bg-white text-[#475569] hover:bg-[#F8FAFC] hover:text-[#0F172A]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div className="scroller flex-1 space-y-4 overflow-y-auto p-5">
        {activeTraceEntry ? (
          <>
            <div className="rounded-[12px] border border-[#BFDBFE] bg-[#EFF6FF] p-3.5">
              <div className="text-[13px] font-semibold text-[#1D4ED8]">第一级 · 算式与结果</div>
              <div className="mt-1 text-[16px] font-bold text-[#0F172A] tabular-nums">
                {activeTraceEntry.label || activeTraceEntry.trace_id}：{String(activeTraceEntry.value)}
              </div>
              {activeTraceEntry.formula && (
                <p className="mono mt-1.5 text-[13.5px] text-[#334155]">
                  {activeTraceEntry.formula}
                </p>
              )}
              {activeTraceEntry.ring_id != null && (
                <button
                  type="button"
                  onClick={() => {
                    setTraceOpen(false);
                    onJumpToRing(activeTraceEntry.ring_id!);
                  }}
                  className="press-btn mt-2 inline-flex min-h-[34px] items-center gap-1 text-[13.5px] font-bold text-[#2563EB] hover:underline"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  <span>跳回工作台聚焦第 {activeTraceEntry.ring_id} 环</span>
                </button>
              )}
            </div>

            <div className="rounded-[12px] border border-[#E2E8F0] bg-[#F8FAFC] p-3.5">
              <div className="text-[13px] font-semibold text-[#475569]">第二级 · 国标原条文</div>
              <div className="mt-1 text-[14.5px] font-bold text-[#0F172A]">
                {activeTraceEntry.rule_title || activeTraceEntry.rule_id || 'T/CECS 788-2020'}
              </div>
              <p className="mt-1 text-[13.5px] leading-relaxed text-[#475569]">
                {activeTraceEntry.rule_excerpt || '依据规程对应条款执行逐项定级与区段合并。'}
              </p>
            </div>

            <div className="rounded-[12px] border border-[#E2E8F0] bg-[#131B29] p-3.5 text-[#E2E8F0]">
              <div className="flex items-center justify-between text-[13px] text-[#93C5FD]">
                <span>第三级 · 计算程序源码行</span>
                {activeTraceEntry.code_start_line != null && (
                  <span className="mono">第 {activeTraceEntry.code_start_line} 行</span>
                )}
              </div>
              <pre className="mono scroller mt-2 overflow-x-auto whitespace-pre pb-1 text-[13px] leading-relaxed">
                {activeTraceEntry.code_snippet ||
                  (traceData?.code_lines?.slice(0, 14).join('\n') ?? '暂无源码片段')}
              </pre>
            </div>

            <div className="rounded-[12px] border border-[#E2E8F0] bg-[#F8FAFC] p-3.5">
              <div className="text-[13px] font-semibold text-[#475569]">第四级 · 模型调用审计</div>
              {llmCalls.length === 0 ? (
                <p className="mt-1.5 text-[13.5px] text-[#475569]">
                  本次为预置归档或本地确定性执行，共 0 次在线模型调用，全部结果可脱机复算验证。
                </p>
              ) : (
                <div className="mt-2 space-y-1.5 text-[13px]">
                  {llmCalls.slice(0, 6).map((c) => (
                    <div
                      key={c.call_id}
                      className="flex items-center justify-between gap-2 border-b border-[#E2E8F0] pb-1.5 last:border-b-0 last:pb-0"
                    >
                      <span className="font-semibold text-[#0F172A]">
                        {c.round > 0 ? `第 ${c.round} 轮` : '核对归因'} ·{' '}
                        {ROLE_NAME_ZH[c.agent_role] || c.agent_role}
                      </span>
                      <span className="mono text-[#475569]">
                        {c.prompt_tokens + c.completion_tokens} 单元 · {(c.latency_ms / 1000).toFixed(1)} 秒
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </>
        ) : (
          <p className="text-[14px] text-[#475569]">
            点击左侧任意报告数字锚点，这里将展示完整的四级核验依据。
          </p>
        )}
      </div>
    </div>
  );

  return (
    <main className="mx-auto w-full max-w-[1240px] px-4 py-6 sm:px-5">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[28px] font-extrabold leading-tight text-[#0F172A] sm:text-[30px]">
            盾构隧道结构健康评估报告
          </h1>
          <p className="mt-1 text-[15px] text-[#475569]">
            {datasetName} · 依据 T/CECS 788-2020 · 点击任意锚点即可核查算式、国标原条文与计算代码
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Button variant="secondary" onClick={() => setTraceOpen((v) => !v)}>
            <span>{traceOpen ? '收起证据溯源栏' : '展开四级证据溯源'}</span>
          </Button>
          {activeRunId && (
            <>
              <a
                href={getArtifactDownloadUrl(activeRunId, 'report.md')}
                download="tunnelcrew-report.md"
                className="press-btn inline-flex min-h-[44px] items-center gap-2 rounded-[8px] border border-[#CBD5E1] bg-white px-4 text-[14.5px] font-semibold text-[#0F172A] hover:bg-[#F8FAFC] sm:min-h-[40px]"
              >
                <Download className="h-4 w-4" />
                <span>导出报告</span>
              </a>
              <a
                href={getArtifactDownloadUrl(activeRunId, 'offline_bundle.zip')}
                download="offline_bundle.zip"
                className="press-btn inline-flex min-h-[44px] items-center gap-2 rounded-[8px] bg-[#2563EB] px-4 text-[14.5px] font-semibold text-white hover:bg-[#1D4ED8] sm:min-h-[40px]"
              >
                <Download className="h-4 w-4" />
                <span>下载脱机复算包</span>
              </a>
            </>
          )}
        </div>
      </div>

      <div
        className={`grid grid-cols-1 gap-6 ${
          traceOpen ? 'lg:grid-cols-[220px_1fr_360px]' : 'lg:grid-cols-[240px_1fr]'
        }`}
      >
        {/* 左侧固定目录（随滚动动态高亮当前章节） */}
        <aside className="flex flex-col gap-4">
          <div className="sticky top-[78px] rounded-[14px] border border-[#E2E8F0] bg-white p-4">
            <h2 className="mb-3 text-[15px] font-bold text-[#0F172A]">报告目录</h2>
            <nav className="flex flex-col gap-1" aria-label="报告章节导航">
              <a
                href="#sec-methods"
                onClick={() => setActiveNavId('sec-methods')}
                className={`rounded-[8px] px-2.5 py-2 text-[14px] font-semibold transition-colors ${
                  activeNavId === 'sec-methods'
                    ? 'bg-[#EFF6FF] text-[#1D4ED8]'
                    : 'text-[#475569] hover:bg-[#F8FAFC] hover:text-[#0F172A]'
                }`}
              >
                三体系结论与交叉模型
              </a>
              <a
                href="#sec-anchors"
                onClick={() => setActiveNavId('sec-anchors')}
                className={`rounded-[8px] px-2.5 py-2 text-[14px] font-semibold tabular-nums transition-colors ${
                  activeNavId === 'sec-anchors'
                    ? 'bg-[#EFF6FF] text-[#1D4ED8]'
                    : 'text-[#475569] hover:bg-[#F8FAFC] hover:text-[#0F172A]'
                }`}
              >
                可点击溯源锚点（{reportAnchors.length}）
              </a>
              <div className="my-1.5 h-px bg-[#E2E8F0]" />
              {sections.map((sec) => {
                const isCur = activeNavId === sec.id;
                return (
                  <a
                    key={sec.id}
                    href={`#${sec.id}`}
                    onClick={() => setActiveNavId(sec.id)}
                    className={`truncate rounded-[8px] px-2.5 py-1.5 text-[13.5px] transition-colors ${
                      isCur
                        ? 'bg-[#EFF6FF] font-semibold text-[#1D4ED8]'
                        : 'font-medium text-[#475569] hover:bg-[#F8FAFC] hover:text-[#0F172A]'
                    }`}
                  >
                    {sec.title}
                  </a>
                );
              })}
            </nav>
          </div>
        </aside>

        {/* 中央宽幅阅读主区 */}
        <div className="flex min-w-0 flex-col gap-6">
          {/* 三大体系交叉对比矩阵 */}
          <section
            id="sec-methods"
            className="scroll-mt-[78px] rounded-[14px] border border-[#E2E8F0] bg-white p-6"
          >
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-[18px] font-bold text-[#0F172A]">三大评价体系交叉对比</h2>
              <Badge tone={gradeToBadgeTone(resultBundle.interval_level)}>
                综合评定 {resultBundle.interval_level} 级（{gradeColors.action}）
              </Badge>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-[14.5px]">
                <thead>
                  <tr className="border-y border-[#E2E8F0] bg-[#F8FAFC] text-[#475569]">
                    <th className="whitespace-nowrap px-3.5 py-2.5 text-left font-semibold">评价体系</th>
                    <th className="whitespace-nowrap px-3.5 py-2.5 text-left font-semibold">定级结论</th>
                    <th className="whitespace-nowrap px-3.5 py-2.5 text-right font-semibold">核心数值</th>
                    <th className="px-3.5 py-2.5 text-left font-semibold">工程角色说明</th>
                  </tr>
                </thead>
                <tbody>
                  <tr className="border-b border-[#E2E8F0]">
                    <td className="whitespace-nowrap px-3.5 py-3 font-bold text-[#0F172A]">
                      T/CECS 788-2020 国标法
                    </td>
                    <td className="whitespace-nowrap px-3.5 py-3">
                      <Badge tone={gradeToBadgeTone(resultBundle.interval_level)}>
                        综合 {resultBundle.interval_level} 级
                      </Badge>
                    </td>
                    <td className="mono whitespace-nowrap px-3.5 py-3 text-right font-bold text-[#0F172A]">
                      5 级环 {cecs?.grade_5_rings ?? 0} 个
                    </td>
                    <td className="px-3.5 py-3 text-[#475569]">单环极值守住行车安全底线</td>
                  </tr>
                  <tr className="border-b border-[#E2E8F0]">
                    <td className="whitespace-nowrap px-3.5 py-3 font-bold text-[#0F172A]">
                      TSI 隧道服役性能指标
                    </td>
                    <td className="whitespace-nowrap px-3.5 py-3">
                      <Badge tone={gradeToBadgeTone(tsi?.grade_label)}>
                        {tsi?.grade_label ?? '已计算'}
                      </Badge>
                    </td>
                    <td className="mono whitespace-nowrap px-3.5 py-3 text-right font-bold text-[#0F172A]">
                      {tsi?.tsi ?? '-'}
                    </td>
                    <td className="px-3.5 py-3 text-[#475569]">
                      区间宏观均值筛查。数值越高服役性能越好（1.0-5.0）；等级映射为论文参考，非国标结论。
                      {tsi?.unconverted_warning_tsi != null
                        ? `（已修正单位换算：真值 ${tsi.tsi} 对比误算 ${tsi.unconverted_warning_tsi}）`
                        : ''}
                    </td>
                  </tr>
                  <tr>
                    <td className="whitespace-nowrap px-3.5 py-3 font-bold text-[#0F172A]">
                      云-Copula-证据理论
                    </td>
                    <td className="whitespace-nowrap px-3.5 py-3">
                      <Badge tone={gradeToBadgeTone(copula?.level)}>
                        {copula?.level ?? '-'} 级
                      </Badge>
                    </td>
                    <td className="mono whitespace-nowrap px-3.5 py-3 text-right font-bold text-[#0F172A]">
                      {Math.max(...copulaFused).toFixed(4)}
                    </td>
                    <td className="px-3.5 py-3 text-[#475569]">
                      含剥落指标（X5）的五维耦合融合评估。与国标同级序 Ⅰ-Ⅴ；融合置信评估，仅作参考。
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            {/* 交叉模型可视化 */}
            <div className="mt-6">
              <div className="rounded-[12px] bg-[#F8FAFC] p-4">
                <div className="mb-3 flex items-center justify-between">
                  <h3 className="text-[15px] font-bold text-[#0F172A]">云-Copula Ⅰ~Ⅴ 级隶属度分布</h3>
                  <span className="mono text-[13px] font-semibold text-[#475569]">
                    指标分歧度 K = {(copula?.conflicts?.[0] ?? 0).toFixed(4)}
                  </span>
                </div>
                <div className="space-y-2.5">
                  {copulaLabels.map((lbl, idx) => {
                    const val = copulaFused[idx] ?? 0;
                    const pct = Math.max(0, Math.min(1, val));
                    const color = GRADE_COLORS[idx + 1]?.main ?? '#2563EB';
                    return (
                      <div key={lbl} className="grid grid-cols-[96px_1fr_64px] items-center gap-3 text-[13.5px]">
                        <span className="font-medium text-[#334155]">{lbl}</span>
                        <div className="h-2.5 overflow-hidden rounded-full bg-[#E2E8F0]">
                          <div
                            className="h-full origin-left rounded-full transition-transform duration-300"
                            style={{
                              backgroundColor: color,
                              transform: `scaleX(${pct})`,
                            }}
                          />
                        </div>
                        <span className="mono text-right font-bold text-[#0F172A]">
                          {(val * 100).toFixed(1)}%
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </section>

          {/* 全部可点击溯源锚点 */}
          <section
            id="sec-anchors"
            className="scroll-mt-[78px] rounded-[14px] border border-[#E2E8F0] bg-white p-6"
          >
            <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-[17px] font-bold text-[#0F172A] tabular-nums">
                  报告关键数字溯源入口（共 {reportAnchors.length} 处）
                </h2>
                <p className="text-[13.5px] text-[#475569]">
                  点击任意标签即可展开该数字的计算公式、国标原条文与程序代码行
                </p>
              </div>
              <div className="relative w-full sm:w-64">
                <label htmlFor="anchor-search-input" className="sr-only">
                  检索报告锚点
                </label>
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#526075]" />
                <input
                  id="anchor-search-input"
                  type="text"
                  value={anchorQuery}
                  onChange={(e) => setAnchorQuery(e.target.value)}
                  placeholder="搜索环号或指标..."
                  className="min-h-[38px] w-full rounded-[8px] border border-[#CBD5E1] bg-[#F8FAFC] pl-9 pr-3 text-[14px] text-[#0F172A]"
                />
              </div>
            </div>

            {filteredAnchors.length === 0 ? (
              <EmptyState
                title="未找到匹配的溯源锚点"
                description="请尝试换一个环号或指标关键词，或清空搜索框查看全部锚点。"
                action={
                  anchorQuery ? (
                    <Button size="sm" variant="secondary" onClick={() => setAnchorQuery('')}>
                      清空搜索关键词
                    </Button>
                  ) : undefined
                }
              />
            ) : (
              <div className="flex flex-wrap gap-2">
                {filteredAnchors.map((a) => (
                  <button
                    key={`${a.trace_id}-${a.label}`}
                    type="button"
                    onClick={() => handlePickAnchor(a)}
                    className={`press-btn inline-flex min-h-[38px] items-center gap-2 rounded-[8px] border px-3 text-[13.5px] font-semibold ${
                      activeTraceEntry?.trace_id === a.trace_id && traceOpen
                        ? 'border-[#2563EB] bg-[#EFF6FF] text-[#1D4ED8]'
                        : 'border-[#E2E8F0] bg-[#F8FAFC] text-[#0F172A] hover:border-[#94A3B8]'
                    }`}
                  >
                    <span>{a.label}</span>
                    <span className="mono text-[#2563EB]">{String(a.value)}</span>
                  </button>
                ))}
              </div>
            )}
          </section>

          {/* 完整国标评估报告正文（原生解析语义表格 + 精准环定位） */}
          <article className="space-y-5">
            {sections.map((sec) => (
              <section
                key={sec.id}
                id={sec.id}
                className="scroll-mt-[78px] rounded-[14px] border border-[#E2E8F0] bg-white p-6"
              >
                <h2 className="mb-3 border-b border-[#E2E8F0] pb-2.5 text-[18px] font-bold text-[#0F172A]">
                  {sec.title}
                </h2>
                <div className="space-y-3 text-[15px] leading-relaxed text-[#334155]">
                  {sec.blocks.map((block, i) => {
                    if (block.kind === 'heading') {
                      return (
                        <h3 key={i} className="pt-2 text-[16px] font-bold text-[#0F172A]">
                          {block.text}
                        </h3>
                      );
                    }
                    if (block.kind === 'table') {
                      return (
                        <div key={i} className="overflow-x-auto rounded-[8px] border border-[#E2E8F0]">
                          <table className="w-full border-collapse text-[14px]">
                            <thead>
                              <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[#475569]">
                                {block.headers.map((h, hIdx) => (
                                  <th
                                    key={hIdx}
                                    className={`whitespace-nowrap px-3.5 py-2.5 font-semibold ${
                                      block.alignments[hIdx] === 'right'
                                        ? 'text-right'
                                        : block.alignments[hIdx] === 'center'
                                          ? 'text-center'
                                          : 'text-left'
                                    }`}
                                  >
                                    {h}
                                  </th>
                                ))}
                              </tr>
                            </thead>
                            <tbody>
                              {block.rows.map((row, rIdx) => (
                                <tr
                                  key={rIdx}
                                  className="border-b border-[#E2E8F0] last:border-b-0 odd:bg-white even:bg-[#F8FAFC]/60"
                                >
                                  {row.map((cell, cIdx) => {
                                    const align = block.alignments[cIdx];
                                    const looksNumeric = /^[\d.,~%\-+级环\s]+$/.test(cell);
                                    return (
                                      <td
                                        key={cIdx}
                                        className={`px-3.5 py-2.5 text-[#0F172A] ${
                                          align === 'right'
                                            ? 'mono text-right'
                                            : align === 'center'
                                              ? 'text-center'
                                              : looksNumeric
                                                ? 'mono text-left'
                                                : 'text-left'
                                        }`}
                                      >
                                        {cell}
                                      </td>
                                    );
                                  })}
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      );
                    }
                    // 仅对具体单环记录行挂定位按钮，排除“第 1 环至第 20 环”概况范围描述
                    const isRangeLine = /第\s*\d+\s*环\s*[至~到-]\s*第?\s*\d+\s*环/.test(block.text);
                    const ringMatch = !isRangeLine ? block.text.match(/第\s*(\d+)\s*环/) : null;
                    return (
                      <div key={i} className="flex flex-wrap items-baseline justify-between gap-2">
                        <p className="min-w-0 flex-1">{block.text}</p>
                        {ringMatch && (
                          <button
                            type="button"
                            onClick={() => onJumpToRing(Number(ringMatch[1]))}
                            className="press-btn inline-flex min-h-[34px] shrink-0 items-center gap-1 text-[13.5px] font-semibold text-[#2563EB] hover:underline"
                          >
                            <span>在三维中定位第 {ringMatch[1]} 环</span>
                            <ArrowRight className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>
            ))}
          </article>
        </div>

        {/* 桌面端右侧粘性四级溯源栏 */}
        {traceOpen && (
          <aside aria-label="四级证据溯源" className="hidden flex-col gap-4 lg:flex">
            <div className="sticky top-[78px] flex max-h-[calc(100dvh-100px)] flex-col overflow-hidden rounded-[14px] border border-[#E2E8F0] bg-white">
              {renderTracePanelBody()}
            </div>
          </aside>
        )}
      </div>

      {/* 窄屏（<1024px）右侧滑出模态抽屉，点击锚点立即可见 */}
      {traceOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="四级证据溯源抽屉"
          className="fixed inset-0 z-50 flex justify-end bg-[#0F172A]/45 lg:hidden"
          onClick={(e) => {
            if (e.target === e.currentTarget) setTraceOpen(false);
          }}
        >
          <div className="h-full w-full max-w-[420px] bg-white shadow-2xl">
            {renderTracePanelBody()}
          </div>
        </div>
      )}
    </main>
  );
};
