import React, { useMemo, useState } from 'react';
import { ArrowLeft, Download, ExternalLink, GitCompare, Search, SlidersHorizontal } from 'lucide-react';
import { getArtifactDownloadUrl, refitTsiPls } from '../../api';
import { GRADE_COLORS, ROLE_NAME_ZH } from '../../constants';
import type {
  EvalResultBundle,
  LlmCallAudit,
  PlsRefitResponse,
  ReportAnchor,
  TraceEntry,
  TraceResponse,
} from '../../types';
import { Badge, Button, EmptyState } from '../ui/Primitives';

export interface ReportPageProps {
  activeRunId: string | null;
  datasetId: string;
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

interface ParsedSection {
  id: string;
  title: string;
  lines: string[];
}

function parseReportSections(md: string): ParsedSection[] {
  const cleaned = md
    .split('\n')
    .map((l) => l.trim())
    .join('\n');
  const sections: ParsedSection[] = [];
  let current: ParsedSection | null = null;
  for (const rawLine of cleaned.split('\n')) {
    const line = rawLine.trim();
    if (!line) continue;
    if (line.startsWith('## ')) {
      const title = line.replace(/^##\s+/, '');
      current = { id: `sec-${sections.length + 1}`, title, lines: [] };
      sections.push(current);
    } else if (line.startsWith('# ')) {
      continue;
    } else if (current) {
      current.lines.push(line);
    }
  }
  return sections;
}

export const ReportPage: React.FC<ReportPageProps> = ({
  activeRunId,
  datasetId,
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
  const [extraTsr, setExtraTsr] = useState<string>('3.5');
  const [plsResult, setPlsResult] = useState<PlsRefitResponse | null>(null);
  const [plsLoading, setPlsLoading] = useState<boolean>(false);
  const [plsError, setPlsError] = useState<string | null>(null);
  const [traceOpen, setTraceOpen] = useState<boolean>(false);

  const sections = useMemo(() => parseReportSections(reportMd), [reportMd]);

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

  const handleRunPlsRefit = async () => {
    setPlsLoading(true);
    setPlsError(null);
    try {
      const val = Number(extraTsr);
      const res = await refitTsiPls({
        run_id: activeRunId ?? undefined,
        dataset_id: datasetId,
        extra_tsr: Number.isFinite(val) ? val : 3.5,
      });
      setPlsResult(res);
    } catch (err) {
      setPlsError(err instanceof Error ? err.message : '在线重拟合计算失败');
    } finally {
      setPlsLoading(false);
    }
  };

  const handlePickAnchor = (anchor: ReportAnchor) => {
    onSelectTrace(anchor.trace_id);
    setTraceOpen(true);
  };

  if (!resultBundle) {
    return (
      <main className="mx-auto w-full max-w-[1180px] px-5 py-10">
        <EmptyState
          title="尚未生成本次评估报告"
          description="请先在工作台点击「开始诊断」，或在「归档与工具」中打开任意历史评估记录。"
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

  return (
    <main className="mx-auto w-full max-w-[1240px] px-5 py-6">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[30px] font-extrabold leading-tight text-[#0F172A]">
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
                className="press-btn inline-flex h-10 items-center gap-2 rounded-[8px] border border-[#CBD5E1] bg-white px-4 text-[14.5px] font-semibold text-[#0F172A] hover:bg-[#F8FAFC]"
              >
                <Download className="h-4 w-4" />
                <span>导出报告</span>
              </a>
              <a
                href={getArtifactDownloadUrl(activeRunId, 'offline_bundle.zip')}
                download="offline_bundle.zip"
                className="press-btn inline-flex h-10 items-center gap-2 rounded-[8px] bg-[#2563EB] px-4 text-[14.5px] font-semibold text-white hover:bg-[#1D4ED8]"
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
        {/* 左侧固定目录 */}
        <aside className="flex flex-col gap-4">
          <div className="sticky top-[78px] rounded-[14px] border border-[#E2E8F0] bg-white p-4">
            <h2 className="mb-3 text-[15px] font-bold text-[#0F172A]">报告目录</h2>
            <nav className="flex flex-col gap-1" aria-label="报告章节导航">
              <a
                href="#sec-methods"
                className="rounded-[6px] px-2.5 py-2 text-[14px] font-semibold text-[#2563EB] hover:bg-[#EFF6FF]"
              >
                三体系结论与论文模型
              </a>
              <a
                href="#sec-anchors"
                className="rounded-[6px] px-2.5 py-2 text-[14px] font-semibold text-[#475569] hover:bg-[#F8FAFC] hover:text-[#0F172A]"
              >
                可点击溯源锚点（{reportAnchors.length}）
              </a>
              <div className="my-1.5 h-px bg-[#E2E8F0]" />
              {sections.map((sec) => (
                <a
                  key={sec.id}
                  href={`#${sec.id}`}
                  className="truncate rounded-[6px] px-2.5 py-1.5 text-[13.5px] font-medium text-[#475569] hover:bg-[#F8FAFC] hover:text-[#0F172A]"
                >
                  {sec.title}
                </a>
              ))}
            </nav>
          </div>
        </aside>

        {/* 中央宽幅无套娃阅读主区 */}
        <div className="flex min-w-0 flex-col gap-6">
          {/* 三大体系交叉对比矩阵 */}
          <section
            id="sec-methods"
            className="rounded-[14px] border border-[#E2E8F0] bg-white p-6"
          >
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-[18px] font-bold text-[#0F172A]">三大评价体系交叉对比</h2>
              <Badge tone={resultBundle.interval_level >= 5 ? 'red' : 'accent'}>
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
                    <td className="whitespace-nowrap px-3.5 py-3 font-bold text-[#0F172A]">T/CECS 788-2020 国标法</td>
                    <td className="whitespace-nowrap px-3.5 py-3">
                      <Badge tone={resultBundle.interval_level >= 5 ? 'red' : 'amber'}>
                        综合 {resultBundle.interval_level} 级
                      </Badge>
                    </td>
                    <td className="mono whitespace-nowrap px-3.5 py-3 text-right font-bold text-[#0F172A]">
                      5 级环 {cecs?.grade_5_rings ?? 0} 个
                    </td>
                    <td className="px-3.5 py-3 text-[#475569]">单环极值守住行车安全底线</td>
                  </tr>
                  <tr className="border-b border-[#E2E8F0]">
                    <td className="whitespace-nowrap px-3.5 py-3 font-bold text-[#0F172A]">TSI 隧道服役性能指标</td>
                    <td className="whitespace-nowrap px-3.5 py-3">
                      <Badge tone="amber">{tsi?.grade_label ?? '已计算'}</Badge>
                    </td>
                    <td className="mono whitespace-nowrap px-3.5 py-3 text-right font-bold text-[#0F172A]">
                      {tsi?.tsi ?? '-'}
                    </td>
                    <td className="px-3.5 py-3 text-[#475569]">
                      区间宏观均值筛查
                      {tsi?.unconverted_warning_tsi != null
                        ? `（已修正单位换算：真值 ${tsi.tsi} 对比误算 ${tsi.unconverted_warning_tsi}）`
                        : ''}
                    </td>
                  </tr>
                  <tr>
                    <td className="whitespace-nowrap px-3.5 py-3 font-bold text-[#0F172A]">云-Copula-证据理论</td>
                    <td className="whitespace-nowrap px-3.5 py-3">
                      <Badge tone="orange">{copula?.level ?? '-'} 级</Badge>
                    </td>
                    <td className="mono whitespace-nowrap px-3.5 py-3 text-right font-bold text-[#0F172A]">
                      {Math.max(...copulaFused).toFixed(4)}
                    </td>
                    <td className="px-3.5 py-3 text-[#475569]">含 X5 剥落指标的五维耦合融合评估</td>
                  </tr>
                </tbody>
              </table>
            </div>

            {/* 论文科研可视化：云-Copula 五维分布 + TSI 40→41 组 PLS 动态重拟合 */}
            <div className={`mt-6 grid grid-cols-1 gap-5 ${traceOpen ? '' : 'lg:grid-cols-2'}`}>
              <div className="rounded-[12px] border border-[#E2E8F0] bg-[#F8FAFC] p-4">
                <div className="mb-3 flex items-center justify-between">
                  <h3 className="text-[15px] font-bold text-[#0F172A]">云-Copula Ⅰ~Ⅴ 级隶属度分布</h3>
                  <span className="mono text-[13px] font-semibold text-[#475569]">
                    冲突度 K = {(copula?.conflicts?.[0] ?? 0).toFixed(4)}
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

              <div className="flex flex-col justify-between rounded-[12px] border border-[#E2E8F0] bg-[#F8FAFC] p-4">
                <div>
                  <div className="mb-2 flex items-center justify-between">
                    <h3 className="text-[15px] font-bold text-[#0F172A]">TSI 动态 40→41 组在线重拟合</h3>
                    <SlidersHorizontal className="h-4 w-4 text-[#2563EB]" />
                  </div>
                  <p className="text-[13.5px] text-[#475569]">
                    输入新增实测目标值（TSR），实时验证追加第 41 组样本后 PLS 回归权重与预测 TSI 的变化。
                  </p>

                  <div className="mt-3 flex items-end gap-2.5">
                    <div className="flex-1">
                      <label htmlFor="pls-extra-tsr" className="mb-1 block text-[13px] font-semibold text-[#334155]">
                        追加第 41 组实测 TSR（1.0 ~ 5.0）
                      </label>
                      <input
                        id="pls-extra-tsr"
                        type="number"
                        step="0.1"
                        min="1"
                        max="5"
                        value={extraTsr}
                        onChange={(e) => setExtraTsr(e.target.value)}
                        className="mono h-9 w-full rounded-[8px] border border-[#CBD5E1] bg-white px-3 text-[14px]"
                      />
                    </div>
                    <Button variant="primary" size="sm" disabled={plsLoading} onClick={() => void handleRunPlsRefit()}>
                      {plsLoading ? '重拟合中...' : '运行 41 组重拟合'}
                    </Button>
                  </div>

                  {plsError && <p className="mt-2 text-[13.5px] text-[#DC2626]">{plsError}</p>}

                  {plsResult && (
                    <div className="mt-3 grid grid-cols-2 gap-2.5 rounded-[8px] border border-[#BFDBFE] bg-[#EFF6FF] p-3 text-[13.5px]">
                      <div>
                        <span className="text-[#475569]">40 组基准预测</span>
                        <div className="mono font-bold text-[#0F172A]">
                          TSI = {plsResult.predicted_tsi_40?.toFixed(3) ?? '-'}（R² {plsResult.baseline_40.r2.toFixed(3)}）
                        </div>
                      </div>
                      <div>
                        <span className="text-[#475569]">41 组重拟合预测</span>
                        <div className="mono font-bold text-[#1D4ED8]">
                          TSI = {plsResult.predicted_tsi_41?.toFixed(3) ?? '-'}（R² {plsResult.refit_41?.r2.toFixed(3) ?? '-'}）
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </section>

          {/* 全部可点击溯源锚点（支持搜索，绝不截断 582 环 53 个锚点） */}
          <section
            id="sec-anchors"
            className="rounded-[14px] border border-[#E2E8F0] bg-white p-6"
          >
            <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-[17px] font-bold text-[#0F172A]">
                  报告关键数字溯源入口（共 {reportAnchors.length} 处）
                </h2>
                <p className="text-[13.5px] text-[#475569]">
                  点击任意标签即可在右侧展开该数字的计算公式、国标原条文与程序代码行
                </p>
              </div>
              <div className="relative w-64">
                <label htmlFor="anchor-search-input" className="sr-only">
                  检索报告锚点
                </label>
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748B]" />
                <input
                  id="anchor-search-input"
                  type="text"
                  value={anchorQuery}
                  onChange={(e) => setAnchorQuery(e.target.value)}
                  placeholder="搜索环号或指标..."
                  className="h-9 w-full rounded-[8px] border border-[#CBD5E1] bg-[#F8FAFC] pl-9 pr-3 text-[14px] text-[#0F172A]"
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              {filteredAnchors.map((a) => (
                <button
                  key={`${a.trace_id}-${a.label}`}
                  type="button"
                  onClick={() => handlePickAnchor(a)}
                  className={`press-btn inline-flex h-9 items-center gap-2 rounded-[8px] border px-3 text-[13.5px] font-semibold ${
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
          </section>

          {/* 9 段完整国标评估报告正文 */}
          <article className="space-y-5">
            {sections.map((sec) => (
              <section
                key={sec.id}
                id={sec.id}
                className="rounded-[14px] border border-[#E2E8F0] bg-white p-6"
              >
                <h2 className="mb-3 border-b border-[#E2E8F0] pb-2.5 text-[18px] font-bold text-[#0F172A]">
                  {sec.title}
                </h2>
                <div className="space-y-2.5 text-[15px] leading-relaxed text-[#334155]">
                  {sec.lines.map((line, i) => {
                    if (line.startsWith('### ')) {
                      return (
                        <h3 key={i} className="pt-2 text-[16px] font-bold text-[#0F172A]">
                          {line.replace(/^###\s+/, '')}
                        </h3>
                      );
                    }
                    if (line.startsWith('|')) {
                      return (
                        <div key={i} className="mono overflow-x-auto rounded-[6px] bg-[#F8FAFC] px-3 py-1.5 text-[13.5px] text-[#0F172A]">
                          {line}
                        </div>
                      );
                    }
                    // 清理历史归档可能残留的术语，并为环号提供直达三维按钮
                    const cleanText = line
                      .replace(/^[-*]\s+/, '')
                      .replace(/\*\*/g, '')
                      .replace(/tunnel_sdk\s*接口契约/g, '国标计算库规范');
                    const ringMatch = cleanText.match(/第\s*(\d+)\s*环/);
                    return (
                      <div key={i} className="flex flex-wrap items-baseline justify-between gap-2">
                        <p className="min-w-0 flex-1">{cleanText}</p>
                        {ringMatch && (
                          <button
                            type="button"
                            onClick={() => onJumpToRing(Number(ringMatch[1]))}
                            className="press-btn shrink-0 text-[13.5px] font-semibold text-[#2563EB] hover:underline"
                          >
                            在三维中定位第 {ringMatch[1]} 环 →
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

        {/* 右侧按需展开的四级证据溯源栏 */}
        {traceOpen && (
          <aside
            aria-label="四级证据溯源"
            className="flex flex-col gap-4"
          >
            <div className="sticky top-[78px] flex max-h-[calc(100dvh-100px)] flex-col gap-4 overflow-y-auto rounded-[14px] border border-[#E2E8F0] bg-white p-5 scroller">
              <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-3">
                <h2 className="text-[16px] font-bold text-[#0F172A]">四级证据溯源</h2>
                <Button size="sm" variant="ghost" onClick={onOpenDiff}>
                  <GitCompare className="h-4 w-4" />
                  <span>源码对比</span>
                </Button>
              </div>

              {activeTraceEntry ? (
                <>
                  <div className="rounded-[10px] border border-[#BFDBFE] bg-[#EFF6FF] p-3.5">
                    <div className="text-[13px] font-semibold text-[#1D4ED8]">第一级 · 算式与结果</div>
                    <div className="mt-1 text-[16px] font-bold text-[#0F172A]">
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
                        onClick={() => onJumpToRing(activeTraceEntry.ring_id!)}
                        className="mt-2 inline-flex items-center gap-1 text-[13.5px] font-bold text-[#2563EB] hover:underline"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                        <span>跳回工作台聚焦第 {activeTraceEntry.ring_id} 环</span>
                      </button>
                    )}
                  </div>

                  <div className="rounded-[10px] border border-[#E2E8F0] bg-[#F8FAFC] p-3.5">
                    <div className="text-[13px] font-semibold text-[#475569]">第二级 · 国标原条文</div>
                    <div className="mt-1 text-[14.5px] font-bold text-[#0F172A]">
                      {activeTraceEntry.rule_title || activeTraceEntry.rule_id || 'T/CECS 788-2020'}
                    </div>
                    <p className="mt-1 text-[13.5px] leading-relaxed text-[#475569]">
                      {activeTraceEntry.rule_excerpt || '依据规程对应条款执行逐项定级与区段合并。'}
                    </p>
                  </div>

                  <div className="rounded-[10px] border border-[#E2E8F0] bg-[#131B29] p-3.5 text-[#E2E8F0]">
                    <div className="flex items-center justify-between text-[13px] text-[#93C5FD]">
                      <span>第三级 · 计算程序源码行</span>
                      {activeTraceEntry.code_start_line != null && (
                        <span className="mono">第 {activeTraceEntry.code_start_line} 行</span>
                      )}
                    </div>
                    <pre className="mono mt-2 overflow-x-auto whitespace-pre text-[12.5px] leading-relaxed">
                      {activeTraceEntry.code_snippet ||
                        (traceData?.code_lines?.slice(0, 14).join('\n') ?? '暂无源码片段')}
                    </pre>
                  </div>

                  <div className="rounded-[10px] border border-[#E2E8F0] bg-[#F8FAFC] p-3.5">
                    <div className="text-[13px] font-semibold text-[#475569]">第四级 · 模型调用审计</div>
                    {llmCalls.length === 0 ? (
                      <p className="mt-1.5 text-[13.5px] text-[#475569]">
                        本次为离线预置归档或确定性基准运行，共 0 次在线模型调用，全部结果可脱机复算验证。
                      </p>
                    ) : (
                      <div className="mt-2 space-y-1.5 text-[13px]">
                        {llmCalls.slice(0, 6).map((c) => (
                          <div key={c.call_id} className="flex items-center justify-between gap-2 border-b border-[#E2E8F0] pb-1.5">
                            <span className="font-semibold text-[#0F172A]">
                              第 {c.round} 轮 · {ROLE_NAME_ZH[c.agent_role] || c.agent_role}
                            </span>
                            <span className="mono text-[#475569]">
                              {c.prompt_tokens + c.completion_tokens} 令牌 · {(c.latency_ms / 1000).toFixed(1)}s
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
          </aside>
        )}
      </div>
    </main>
  );
};
