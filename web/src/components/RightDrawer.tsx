import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ChevronRight,
  Download,
  FileCode2,
  FileText,
  GitCompare,
  Play,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  X,
} from 'lucide-react';
import { motion } from 'motion/react';
import {
  ARTIFACT_ITEMS,
  DEFECT_TYPE_LABELS,
  EVENT_ROLE_META,
  GRADE_COLORS,
  REDLINE_OPTIONS,
  ROLE_NAME_ZH,
} from '../constants';
import { getArtifactDownloadUrl } from '../api';
import { PaperMetricsPanel } from './PaperMetricsPanel';
import type {
  ArtifactMeta,
  DemoPhotoItem,
  DiffResponse,
  EvalResultBundle,
  LlmCallAudit,
  ReportAnchor,
  RightTab,
  RulesResponse,
  RunSummary,
  SseEventEnvelope,
  TraceResponse,
  VisionEvidence,
} from '../types';

export interface RightDrawerProps {
  activeTab: RightTab;
  collapsed: boolean;
  runStatus: string;
  events: SseEventEnvelope[];
  visionItems: VisionEvidence[];
  demoPhotos: DemoPhotoItem[];
  rules: RulesResponse | null;
  selectedPhotoId: string | null;
  selectedRingId: number | null;
  activeTraceKey: string | null;
  currentRun: RunSummary | null;
  result: EvalResultBundle | null;
  reportMd: string | null;
  reportAnchors: ReportAnchor[];
  artifacts: ArtifactMeta[];
  traceData: TraceResponse | null;
  diffData: DiffResponse | null;
  llmCalls: LlmCallAudit[];
  submittingVision: boolean;
  analyzingPhoto: boolean;
  onChangeTab: (tab: RightTab) => void;
  onToggleCollapse: () => void;
  onSelectPhoto: (photoId: string, ringId: number) => void;
  onAnalyzeDemoPhoto: (photo: DemoPhotoItem) => void;
  onConfirmVision: (decision: {
    photo_id: string;
    action: 'confirm' | 'reject' | 'reopen';
    defect_type?: string;
    leakage_state?: number | null;
    mm_per_pixel?: number | null;
    width_mm?: number | null;
    area_m2?: number | null;
    diameter_mm?: number | null;
    depth_mm?: number | null;
    redline_code?: string | null;
    note?: string;
  }) => void;
  onStartRunWithPhotos: () => void;
  onTriggerReplay: () => void;
  onFocusRing: (ringId: number) => void;
  onSelectTraceKey: (traceKey: string) => void;
  onOpenDiffModal: () => void;
}

const INSPECTOR_TABS: Array<{ id: RightTab; label: string }> = [
  { id: 'timeline', label: '诊断流' },
  { id: 'vision', label: '视觉复核' },
  { id: 'report', label: '报告溯源' },
];

const LEAKAGE_STATES = [
  { value: 1, label: '1 级 · 干燥无渗漏' },
  { value: 2, label: '2 级 · 局部湿渍' },
  { value: 3, label: '3 级 · 渗水滴水' },
  { value: 4, label: '4 级 · 局部线漏/冒水' },
  { value: 5, label: '5 级 · 大面积涌水喷水' },
];

function formatBytes(bytes?: number): string {
  if (!bytes || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

/**
 * Pure React Markdown renderer for 9-section engineering & failure reports (zero dangerouslySetInnerHTML).
 * Turns inline `第 N 环` and `A~B 环` mentions into interactive traceability links.
 */
const ReportMarkdownView: React.FC<{
  markdown: string;
  onSelectTraceKey: (key: string) => void;
}> = ({ markdown, onSelectTraceKey }) => {
  const renderInline = (text: string, keyPrefix: string) => {
    const tokenRe = /(\*\*[^*]+\*\*|`[^`]+`|第\s*\d+\s*环|\d+\s*[~～-]\s*\d+\s*环)/g;
    const parts = text.split(tokenRe);
    return parts.map((part, i) => {
      if (!part) return null;
      if (part.startsWith('**') && part.endsWith('**')) {
        return (
          <strong key={`${keyPrefix}-${i}`} className="font-semibold text-[#F1F4F8]">
            {part.slice(2, -2)}
          </strong>
        );
      }
      if (part.startsWith('`') && part.endsWith('`')) {
        return (
          <code
            key={`${keyPrefix}-${i}`}
            className="mono mx-0.5 rounded bg-white/[0.07] px-1 py-0.5 text-[10.5px] text-[#CBD5E1]"
          >
            {part.slice(1, -1)}
          </code>
        );
      }
      const secMatch = part.match(/^(\d+)\s*[~～-]\s*(\d+)\s*环$/);
      if (secMatch) {
        const key = `section:${secMatch[1]}-${secMatch[2]}`;
        return (
          <button
            key={`${keyPrefix}-${i}`}
            type="button"
            onClick={() => onSelectTraceKey(key)}
            className="mono mx-0.5 inline rounded bg-[#3B82F6]/16 px-1 text-[11px] text-[#93C5FD] underline decoration-[#3B82F6]/50 underline-offset-2 hover:bg-[#3B82F6]/28"
          >
            {part}
          </button>
        );
      }
      const ringMatch = part.match(/^第\s*(\d+)\s*环$/);
      if (ringMatch) {
        const key = `ring:${ringMatch[1]}`;
        return (
          <button
            key={`${keyPrefix}-${i}`}
            type="button"
            onClick={() => onSelectTraceKey(key)}
            className="mono mx-0.5 inline rounded bg-[#3B82F6]/16 px-1 text-[11px] text-[#93C5FD] underline decoration-[#3B82F6]/50 underline-offset-2 hover:bg-[#3B82F6]/28"
          >
            {part}
          </button>
        );
      }
      return <React.Fragment key={`${keyPrefix}-${i}`}>{part}</React.Fragment>;
    });
  };

  const blocks = useMemo(() => {
    const lines = markdown.replace(/\r\n/g, '\n').split('\n');
    const out: React.ReactNode[] = [];
    let i = 0;

    while (i < lines.length) {
      const line = lines[i].trim();
      if (!line) {
        i++;
        continue;
      }

      // Markdown table
      if (line.startsWith('|') && i + 1 < lines.length && lines[i + 1].trim().startsWith('|')) {
        const tableLines: string[] = [];
        while (i < lines.length && lines[i].trim().startsWith('|')) {
          tableLines.push(lines[i].trim());
          i++;
        }
        const parseRow = (r: string) =>
          r
            .replace(/^\|/, '')
            .replace(/\|$/, '')
            .split('|')
            .map((c) => c.trim());
        const headers = parseRow(tableLines[0]);
        const bodyRows = tableLines
          .slice(1)
          .filter((r) => !/^\|[\s:-]+\|$/.test(r.replace(/\|/g, '|')))
          .filter((r) => !r.replace(/[|\s:-]/g, '') ? false : true)
          .map(parseRow);

        out.push(
          <div key={`tbl-${i}`} className="my-2 overflow-x-auto rounded-[6px] border border-white/[0.08]">
            <table className="w-full border-collapse text-left text-[11px]">
              <thead>
                <tr className="border-b border-white/[0.08] bg-white/[0.04] text-[#CBD5E1]">
                  {headers.map((h, hi) => (
                    <th key={hi} className="whitespace-nowrap px-2 py-1.5 font-semibold">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {bodyRows.map((row, ri) => (
                  <tr key={ri} className="border-b border-white/[0.05] last:border-b-0">
                    {row.map((cell, ci) => (
                      <td key={ci} className="px-2 py-1 text-[#98A4B5]">
                        {renderInline(cell, `tc-${i}-${ri}-${ci}`)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
        continue;
      }

      if (line.startsWith('### ')) {
        out.push(
          <h4 key={`h3-${i}`} className="mt-2.5 text-[12px] font-semibold text-[#DBEAFE]">
            {line.slice(4)}
          </h4>
        );
        i++;
        continue;
      }
      if (line.startsWith('## ')) {
        out.push(
          <h3
            key={`h2-${i}`}
            className="mt-3 border-b border-white/[0.07] pb-1 text-[12.5px] font-semibold text-[#F1F4F8]"
          >
            {line.slice(3)}
          </h3>
        );
        i++;
        continue;
      }
      if (line.startsWith('# ')) {
        out.push(
          <h2 key={`h1-${i}`} className="text-[13.5px] font-semibold text-[#F1F4F8]">
            {line.slice(2)}
          </h2>
        );
        i++;
        continue;
      }
      if (line.startsWith('- ') || line.startsWith('* ')) {
        const items: string[] = [];
        while (i < lines.length && (lines[i].trim().startsWith('- ') || lines[i].trim().startsWith('* '))) {
          items.push(lines[i].trim().slice(2));
          i++;
        }
        out.push(
          <ul key={`ul-${i}`} className="my-1.5 list-disc space-y-1 pl-4 text-[11.5px] text-[#CBD5E1]">
            {items.map((it, idx) => (
              <li key={idx}>{renderInline(it, `li-${i}-${idx}`)}</li>
            ))}
          </ul>
        );
        continue;
      }
      if (line.startsWith('> ')) {
        out.push(
          <blockquote
            key={`bq-${i}`}
            className="my-1.5 border-l-2 border-[#3B82F6]/60 bg-[#3B82F6]/8 px-2.5 py-1 text-[11.5px] text-[#CBD5E1]"
          >
            {renderInline(line.slice(2), `bq-${i}`)}
          </blockquote>
        );
        i++;
        continue;
      }

      out.push(
        <p key={`p-${i}`} className="my-1 text-[11.5px] leading-[1.6] text-[#CBD5E1]">
          {renderInline(line, `p-${i}`)}
        </p>
      );
      i++;
    }
    return out;
  }, [markdown, onSelectTraceKey]);

  return <div className="space-y-0.5">{blocks}</div>;
};

export const RightDrawer: React.FC<RightDrawerProps> = ({
  activeTab,
  collapsed,
  runStatus,
  events,
  visionItems,
  demoPhotos,
  rules,
  selectedPhotoId,
  selectedRingId,
  activeTraceKey,
  currentRun,
  result,
  reportMd,
  reportAnchors,
  artifacts,
  traceData,
  diffData,
  llmCalls,
  submittingVision,
  analyzingPhoto,
  onChangeTab,
  onToggleCollapse,
  onSelectPhoto,
  onAnalyzeDemoPhoto,
  onConfirmVision,
  onStartRunWithPhotos,
  onTriggerReplay,
  onFocusRing,
  onSelectTraceKey,
  onOpenDiffModal,
}) => {
  const timelineEndRef = useRef<HTMLDivElement | null>(null);
  const [imageMode, setImageMode] = useState<'annotated' | 'raw'>('annotated');
  const [defectTypeInput, setDefectTypeInput] = useState<string>('crack');
  const [leakageStateInput, setLeakageStateInput] = useState<string>('3');
  const [scaleInput, setScaleInput] = useState<string>('');
  const [widthInput, setWidthInput] = useState<string>('');
  const [areaInput, setAreaInput] = useState<string>('');
  const [diameterInput, setDiameterInput] = useState<string>('');
  const [depthInput, setDepthInput] = useState<string>('');
  const [redlineCode, setRedlineCode] = useState<string>('');
  const [noteInput, setNoteInput] = useState<string>('');
  const [showFullReport, setShowFullReport] = useState<boolean>(true);

  const pendingVisionCount = visionItems.filter(
    (v) => v.status === 'PENDING_CONFIRM' || v.needs_confirm
  ).length;

  const isAwaitingVision = runStatus === 'AWAITING_VISION_CONFIRM';

  // Auto-scroll timeline to newest event
  useEffect(() => {
    if (activeTab === 'timeline' && events.length > 0) {
      timelineEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [events.length, activeTab]);

  // Build 5.0.12 redlines dynamically from /api/rules (fallback to constants)
  const redlineOptions = useMemo(() => {
    const items = rules?.redlines_5012?.items;
    if (items && typeof items === 'object' && Object.keys(items).length > 0) {
      return Object.entries(items).map(([code, label]) => ({
        code,
        label: String(label),
      }));
    }
    return [...REDLINE_OPTIONS];
  }, [rules]);

  const activePhoto = useMemo(() => {
    if (visionItems.length === 0) return null;
    return (
      visionItems.find((v) => v.photo_id === selectedPhotoId) ??
      visionItems.find((v) => v.status === 'PENDING_CONFIRM' || v.needs_confirm) ??
      visionItems[0]
    );
  }, [visionItems, selectedPhotoId]);

  useEffect(() => {
    if (!activePhoto) return;
    setDefectTypeInput(activePhoto.defect_type || 'crack');
    setLeakageStateInput(
      activePhoto.leakage_state != null ? String(activePhoto.leakage_state) : '3'
    );
    setScaleInput(activePhoto.mm_per_pixel != null ? String(activePhoto.mm_per_pixel) : '');
    setWidthInput(
      activePhoto.measurements?.width_mm != null ? String(activePhoto.measurements.width_mm) : ''
    );
    setAreaInput(
      activePhoto.measurements?.area_m2 != null ? String(activePhoto.measurements.area_m2) : ''
    );
    setDiameterInput(
      activePhoto.measurements?.diameter_mm != null
        ? String(activePhoto.measurements.diameter_mm)
        : ''
    );
    setDepthInput(
      activePhoto.measurements?.depth_mm != null ? String(activePhoto.measurements.depth_mm) : ''
    );
    setRedlineCode(activePhoto.redline_flags?.[0] ?? '');
    setNoteInput(activePhoto.confirm_note ?? '');
  }, [activePhoto?.photo_id, activePhoto?.status]);

  const selectedRing = useMemo(() => {
    if (!result?.ring_results?.length) return null;
    if (selectedRingId !== null) {
      const found = result.ring_results.find((r) => r.ring_id === selectedRingId);
      if (found) return found;
    }
    return result.ring_results.find((r) => r.ring_id === 112) ?? result.ring_results[0];
  }, [result, selectedRingId]);

  const activeTrace = useMemo(() => {
    if (!traceData?.traces) return null;
    if (activeTraceKey && traceData.traces[activeTraceKey]) {
      return traceData.traces[activeTraceKey];
    }
    if (selectedRing && traceData.traces[`ring:${selectedRing.ring_id}`]) {
      return traceData.traces[`ring:${selectedRing.ring_id}`];
    }
    return (
      traceData.traces['ring:112'] ??
      traceData.traces['metric:interval_level'] ??
      Object.values(traceData.traces)[0] ??
      null
    );
  }, [traceData, activeTraceKey, selectedRing]);

  const codeSnippetLines = useMemo(() => {
    if (!activeTrace?.code_snippet) return [];
    const start = activeTrace.code_start_line ?? 1;
    return activeTrace.code_snippet.split('\n').map((line, i) => ({
      ln: start + i,
      text: line,
    }));
  }, [activeTrace]);

  const featuredDemoPhotos = useMemo(() => {
    const ids = ['P06', 'P01', 'P07', 'P08'];
    const picked = ids
      .map((id) => demoPhotos.find((p) => p.photo_id === id))
      .filter((x): x is DemoPhotoItem => Boolean(x));
    return picked.length > 0 ? picked : demoPhotos.slice(0, 4);
  }, [demoPhotos]);

  const artifactMetaByName = useMemo(() => {
    const map = new Map<string, ArtifactMeta>();
    for (const a of artifacts) map.set(a.name, a);
    return map;
  }, [artifacts]);

  const isFailedRun = runStatus === 'FAILED' || currentRun?.status === 'FAILED';
  const lastFailEvent = [...events].reverse().find((e) => e.type === 'run.failed');
  const rawCloud =
    result?.cross_methods?.cloud_copula?.level ?? currentRun?.summary?.cloud_copula_level ?? null;
  const cleanCloud = rawCloud ? String(rawCloud).replace(/级$/g, '').trim() : null;

  const traceDefects = activeTrace?.defects ?? selectedRing?.defects ?? [];
  const traceRedlines = activeTrace?.redlines ?? selectedRing?.redlines ?? [];
  const tracePhotos = activeTrace?.photos ?? [];

  if (collapsed) {
    return null;
  }

  return (
    <aside
      id="right-inspector-drawer"
      aria-label="多智能体协作与四级溯源检查器"
      className="z-20 flex h-full w-[364px] shrink-0 flex-col overflow-hidden border-l border-white/[0.08] bg-[#0D1118]/96 xl:w-[392px]"
    >
      {/* Sliding-Pill Tab Header */}
      <div className="flex items-center justify-between gap-2 border-b border-white/[0.08] px-3 py-2">
        <div
          id="inspector-tab-group"
          role="tablist"
          aria-label="检查器分页"
          className="relative inline-flex items-center rounded-[8px] border border-white/[0.085] bg-[#06080C]/70 p-[3px]"
        >
          {INSPECTOR_TABS.map((t) => {
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => onChangeTab(t.id)}
                className={`relative z-10 inline-flex h-[26px] items-center gap-1 whitespace-nowrap rounded-[6px] px-2.5 text-[12px] font-medium transition-colors ${
                  active ? 'text-[#F1F4F8]' : 'text-[#98A4B5] hover:text-[#F1F4F8]'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="inspector-tab-pill"
                    transition={{ duration: 0.2, ease: [0.23, 1, 0.32, 1] }}
                    className="absolute inset-0 -z-10 rounded-[6px] border border-white/10 bg-white/[0.12]"
                  />
                )}
                <span>{t.label}</span>
                {t.id === 'vision' && pendingVisionCount > 0 && (
                  <span className="mono rounded-full bg-[#D4963A]/30 px-1.5 text-[10px] text-[#FEF3C7]">
                    {pendingVisionCount}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <button
          id="btn-collapse-inspector"
          type="button"
          onClick={onToggleCollapse}
          title="收起右侧检查器，全宽浏览三维隧道"
          aria-label="收起检查器"
          className="press-btn inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-[6px] text-[#98A4B5] hover:bg-white/[0.08] hover:text-[#F1F4F8]"
        >
          <ChevronRight className="h-4 w-4" strokeWidth={2} />
        </button>
      </div>

      {/* Scrollable Content */}
      <div className="scroller min-h-0 flex-1 overflow-y-auto pb-5 pt-1">
        {/* TAB 1: Multi-Agent Hairline Timeline */}
        {activeTab === 'timeline' && (
          <div id="panel-timeline">
            {/* Failure Diagnosis Card */}
            {isFailedRun && (
              <div className="mx-3 my-2.5 rounded-[9px] border border-[#E5484D]/45 bg-[#231014]/90 p-3">
                <div className="flex items-center gap-1.5 text-[12.5px] font-semibold text-[#FECACA]">
                  <ShieldAlert className="h-4 w-4 shrink-0 text-[#F87171]" />
                  <span>本次诊断已安全拦截，未放行不可信结论</span>
                </div>
                <p className="mt-1 text-[11.5px] leading-relaxed text-[#FCA5A5]/90">
                  {currentRun?.error_message ||
                    lastFailEvent?.msg ||
                    '检测到前置入检异常或验算未收敛，系统已中止出报告并生成失败审计记录。'}
                </p>

                <details className="mt-2 rounded-[6px] border border-white/[0.08] bg-black/30 px-2.5 py-1.5 text-[11px] text-[#CBD5E1]">
                  <summary className="cursor-pointer select-none font-medium text-[#98A4B5]">
                    查看审计详情
                  </summary>
                  <div className="mono mt-1.5 space-y-1 text-[10.5px] text-[#98A4B5]">
                    <div>拦截类型：{currentRun?.error_code || String(lastFailEvent?.payload?.error_code || '未收敛拦截')}</div>
                    <div>执行轮次：{currentRun?.rounds ?? 0} 轮</div>
                    {currentRun?.reviews && currentRun.reviews.length > 0 && (
                      <div>
                        最近归因：{currentRun.reviews[currentRun.reviews.length - 1].root_cause}
                      </div>
                    )}
                  </div>
                </details>

                <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                  {reportMd && (
                    <button
                      type="button"
                      onClick={() => onChangeTab('report')}
                      className="press-btn inline-flex h-7 items-center gap-1 rounded-[6px] border border-white/15 bg-white/[0.06] px-2.5 text-[11px] font-medium text-[#F1F4F8] hover:bg-white/[0.12]"
                    >
                      <FileText className="h-3 w-3" />
                      <span>查看失败诊断报告</span>
                    </button>
                  )}
                  {(diffData?.revisions?.length ?? 0) > 0 && (
                    <button
                      type="button"
                      onClick={onOpenDiffModal}
                      className="press-btn inline-flex h-7 items-center gap-1 rounded-[6px] border border-[#3B82F6]/45 bg-[#3B82F6]/16 px-2.5 text-[11px] font-medium text-[#BFDBFE] hover:bg-[#3B82F6]/25"
                    >
                      <GitCompare className="h-3 w-3" />
                      <span>查看源码差异</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={onTriggerReplay}
                    className="press-btn inline-flex h-7 items-center gap-1 rounded-[6px] border border-[#3E9B76]/45 bg-[#3E9B76]/16 px-2.5 text-[11px] font-medium text-[#A7F3D0] hover:bg-[#3E9B76]/25"
                  >
                    <RotateCcw className="h-3 w-3" />
                    <span>一键离线自愈回放</span>
                  </button>
                </div>
              </div>
            )}

            {events.length === 0 ? (
              <div className="px-5 py-10 text-center">
                <Sparkles className="mx-auto mb-2.5 h-5 w-5 text-[#627084]" strokeWidth={2} />
                <p className="text-[12.5px] text-[#98A4B5]">
                  点击顶栏「开始诊断」或从「演练与设置」启动离线自愈回放，实时观察多智能体协作、沙箱执行与独立基准对拍纠偏。
                </p>
              </div>
            ) : (
              events.map((ev) => {
                const meta = EVENT_ROLE_META[ev.type] ?? { role: '总控底座', tone: 'neutral' };
                const isReject = ev.type === 'route.rejected' || ev.type === 'run.failed';
                const isHitl = ev.type === 'vision.pending';
                const isDelivered = ev.type === 'deliver.done';
                const anomalyList = Array.isArray(ev.payload?.anomaly_rings)
                  ? (ev.payload.anomaly_rings as number[])
                  : [];
                const showDiff =
                  (ev.type === 'route.rejected' ||
                    ev.type === 'verify.result' ||
                    ev.type === 'deliver.done') &&
                  Boolean(currentRun);
                const roundTag =
                  ev.round && ev.round > 0
                    ? `第 ${ev.round} 轮 · +${ev.t.toFixed(2)}s`
                    : `前置入检 · +${ev.t.toFixed(2)}s`;

                return (
                  <div
                    key={`${ev.seq}-${ev.type}`}
                    className={`hl-row ${
                      isReject
                        ? 'border-l-2 border-l-[#E5484D] bg-[#E5484D]/[0.06] pl-3.5'
                        : isHitl
                        ? 'border-l-2 border-l-[#D4963A] bg-[#D4963A]/[0.07] pl-3.5'
                        : ''
                    }`}
                  >
                    <div className="mb-1 flex items-center justify-between gap-2">
                      <span
                        className={`text-[11.5px] font-semibold ${
                          isReject
                            ? 'text-[#FCA5A5]'
                            : isDelivered
                            ? 'text-[#86EFAC]'
                            : isHitl
                            ? 'text-[#FCD34D]'
                            : 'text-[#F1F4F8]'
                        }`}
                      >
                        {meta.role}
                      </span>
                      <span
                        className={`mono rounded-[4px] px-1.5 py-0.5 text-[10.5px] ${
                          isReject
                            ? 'bg-[#E5484D]/15 text-[#FCA5A5]'
                            : isDelivered
                            ? 'bg-[#3E9B76]/15 text-[#86EFAC]'
                            : 'bg-white/[0.06] text-[#98A4B5]'
                        }`}
                      >
                        {roundTag}
                      </span>
                    </div>
                    <p className="m-0 text-[12px] leading-[1.55] text-[#CBD5E1]">{ev.msg}</p>

                    {(anomalyList.length > 0 || showDiff) && (
                      <div className="mt-2 flex flex-wrap items-center gap-1.5">
                        {anomalyList.slice(0, 3).map((rid) => (
                          <button
                            key={rid}
                            type="button"
                            onClick={() => onFocusRing(rid)}
                            className="press-btn inline-flex h-6 items-center whitespace-nowrap rounded-[5px] border border-[#E5484D]/40 bg-[#E5484D]/15 px-2 text-[11px] font-medium text-[#FECACA] hover:bg-[#E5484D]/25"
                          >
                            聚焦第 {rid} 环
                          </button>
                        ))}
                        {showDiff && (
                          <button
                            type="button"
                            onClick={onOpenDiffModal}
                            className="press-btn inline-flex h-6 items-center gap-1 whitespace-nowrap rounded-[5px] border border-[#3B82F6]/40 bg-[#3B82F6]/15 px-2 text-[11px] font-medium text-[#BFDBFE] hover:bg-[#3B82F6]/25"
                          >
                            <GitCompare className="h-3 w-3" strokeWidth={2} />
                            <span>查看红绿差异</span>
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })
            )}
            <div ref={timelineEndRef} />
          </div>
        )}

        {/* TAB 2: Vision OpenCV & HITL Confirm */}
        {activeTab === 'vision' && (
          <div id="panel-vision">
            {activePhoto ? (
              <div
                className={`hl-row ${
                  activePhoto.status === 'PENDING_CONFIRM' || activePhoto.needs_confirm
                    ? 'border-l-2 border-l-[#D4963A] bg-[#D4963A]/[0.07] pl-3.5'
                    : ''
                }`}
              >
                <div className="mb-1 flex items-center justify-between gap-2">
                  <span className="truncate text-[12px] font-semibold text-[#F1F4F8]">
                    {activePhoto.ledger_code ? `${activePhoto.ledger_code} · ` : ''}
                    {activePhoto.photo_id} · 第 {activePhoto.ring_id} 环 {activePhoto.block_id} 块
                  </span>
                  <span
                    className={`shrink-0 rounded-[4px] px-1.5 py-0.5 text-[10.5px] font-medium ${
                      activePhoto.status === 'PENDING_CONFIRM' || activePhoto.needs_confirm
                        ? 'bg-[#D4963A]/20 text-[#FCD34D]'
                        : activePhoto.status === 'REJECTED'
                        ? 'bg-white/10 text-[#98A4B5]'
                        : 'bg-[#3E9B76]/20 text-[#86EFAC]'
                    }`}
                  >
                    {activePhoto.status === 'PENDING_CONFIRM' || activePhoto.needs_confirm
                      ? '需人工复核'
                      : activePhoto.status === 'REJECTED'
                      ? '已驳回排除'
                      : '已确认写入'}
                  </span>
                </div>

                <p className="m-0 text-[12px] text-[#98A4B5]">
                  {activePhoto.title_zh || activePhoto.visual_summary || activePhoto.defect_type_zh}
                </p>

                {/* Image Viewport with Raw vs OpenCV Annotated Toggle */}
                <div className="relative my-2.5 aspect-[16/10] w-full overflow-hidden rounded-[8px] border border-white/[0.085] bg-[#07090D]">
                  <img
                    src={
                      imageMode === 'annotated' && activePhoto.annotated_url
                        ? activePhoto.annotated_url
                        : activePhoto.raw_url
                    }
                    alt={`${activePhoto.photo_id} 病害影像`}
                    className="block h-full w-full object-cover"
                  />
                  <span className="mono absolute left-2 top-2 rounded bg-[#090B0F]/85 px-1.5 py-0.5 text-[10px] text-[#F1F4F8]">
                    {activePhoto.detector_mode_zh || '视觉几何测量'} · 置信{' '}
                    {Math.round(activePhoto.confidence * 100)}%
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <span className="mono truncate text-[11px] text-[#98A4B5]">
                    {activePhoto.mm_per_pixel != null
                      ? `比例尺 ${activePhoto.mm_per_pixel} mm/px`
                      : '缺少物理标定比例尺'}
                    {activePhoto.measurements?.width_mm != null
                      ? ` · 缝宽 ${activePhoto.measurements.width_mm} mm`
                      : ''}
                    {activePhoto.measurements?.area_m2 != null
                      ? ` · 面积 ${activePhoto.measurements.area_m2} ㎡`
                      : ''}
                  </span>
                  <div className="inline-flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      aria-pressed={imageMode === 'raw'}
                      onClick={() => setImageMode('raw')}
                      className={`press-btn h-6 whitespace-nowrap rounded-[5px] border px-2 text-[11px] ${
                        imageMode === 'raw'
                          ? 'border-[#3B82F6]/45 bg-[#3B82F6]/15 text-[#BFDBFE]'
                          : 'border-white/[0.085] bg-white/[0.04] text-[#98A4B5]'
                      }`}
                    >
                      原始实拍
                    </button>
                    <button
                      type="button"
                      aria-pressed={imageMode === 'annotated'}
                      onClick={() => setImageMode('annotated')}
                      className={`press-btn h-6 whitespace-nowrap rounded-[5px] border px-2 text-[11px] ${
                        imageMode === 'annotated'
                          ? 'border-[#3B82F6]/45 bg-[#3B82F6]/15 text-[#BFDBFE]'
                          : 'border-white/[0.085] bg-white/[0.04] text-[#98A4B5]'
                      }`}
                    >
                      分割标注
                    </button>
                  </div>
                </div>

                {activePhoto.confirm_reasons?.length > 0 && (
                  <div className="mt-2 rounded-[6px] border border-[#D4963A]/30 bg-[#D4963A]/10 px-2.5 py-1.5 text-[11.5px] text-[#FDE68A]">
                    <div className="flex items-center gap-1 font-medium">
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0" strokeWidth={2} />
                      <span>触发工程师人工复核门禁</span>
                    </div>
                    <div className="mt-0.5 text-[11px] text-[#FCD34D]/90">
                      {activePhoto.confirm_reasons.join('；')}
                    </div>
                  </div>
                )}

                {/* Active HITL Confirmation Form ONLY when run is paused awaiting vision confirm */}
                {isAwaitingVision &&
                (activePhoto.status === 'PENDING_CONFIRM' || activePhoto.needs_confirm) ? (
                  <div className="mt-2.5 space-y-2 border-t border-white/[0.08] pt-2.5">
                    <div className="grid grid-cols-2 gap-2">
                      <label className="flex flex-col gap-1 text-[11px] text-[#98A4B5]">
                        <span>确认病害类别</span>
                        <select
                          value={defectTypeInput}
                          onChange={(e) => setDefectTypeInput(e.target.value)}
                          className="h-7 rounded-[6px] border border-white/[0.09] bg-[#06080C]/80 px-1.5 text-[11.5px] text-[#F1F4F8]"
                        >
                          {(['crack', 'leakage', 'spalling', 'leaching', 'normal'] as const).map(
                            (k) => (
                              <option key={k} value={k} className="bg-[#10151E]">
                                {DEFECT_TYPE_LABELS[k] || k}
                              </option>
                            )
                          )}
                        </select>
                      </label>

                      <label className="flex flex-col gap-1 text-[11px] text-[#98A4B5]">
                        <span>标定比例尺 (mm/px)</span>
                        <input
                          type="number"
                          step="0.01"
                          min="0.001"
                          value={scaleInput}
                          onChange={(e) => setScaleInput(e.target.value)}
                          placeholder="如 0.22"
                          className="mono h-7 rounded-[6px] border border-white/[0.09] bg-[#06080C]/80 px-2 text-[11.5px] text-[#F1F4F8]"
                        />
                      </label>
                    </div>

                    {defectTypeInput === 'leakage' && (
                      <label className="flex flex-col gap-1 text-[11px] text-[#98A4B5]">
                        <span>渗漏水实测状态（表 4.0.2）</span>
                        <select
                          value={leakageStateInput}
                          onChange={(e) => setLeakageStateInput(e.target.value)}
                          className="h-7 rounded-[6px] border border-white/[0.09] bg-[#06080C]/80 px-2 text-[11.5px] text-[#F1F4F8]"
                        >
                          {LEAKAGE_STATES.map((st) => (
                            <option key={st.value} value={st.value} className="bg-[#10151E]">
                              {st.label}
                            </option>
                          ))}
                        </select>
                      </label>
                    )}

                    <div className="grid grid-cols-2 gap-2">
                      <label className="flex flex-col gap-1 text-[11px] text-[#98A4B5]">
                        <span>裂缝宽度 (mm)</span>
                        <input
                          type="number"
                          step="0.1"
                          min="0"
                          value={widthInput}
                          onChange={(e) => setWidthInput(e.target.value)}
                          placeholder="可选"
                          className="mono h-7 rounded-[6px] border border-white/[0.09] bg-[#06080C]/80 px-2 text-[11.5px] text-[#F1F4F8]"
                        />
                      </label>
                      <label className="flex flex-col gap-1 text-[11px] text-[#98A4B5]">
                        <span>渗漏/剥落面积 (㎡)</span>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          value={areaInput}
                          onChange={(e) => setAreaInput(e.target.value)}
                          placeholder="可选"
                          className="mono h-7 rounded-[6px] border border-white/[0.09] bg-[#06080C]/80 px-2 text-[11.5px] text-[#F1F4F8]"
                        />
                      </label>
                    </div>

                    {defectTypeInput === 'spalling' && (
                      <div className="grid grid-cols-2 gap-2">
                        <label className="flex flex-col gap-1 text-[11px] text-[#98A4B5]">
                          <span>剥落直径 (mm)</span>
                          <input
                            type="number"
                            step="1"
                            min="0"
                            value={diameterInput}
                            onChange={(e) => setDiameterInput(e.target.value)}
                            placeholder="可选"
                            className="mono h-7 rounded-[6px] border border-white/[0.09] bg-[#06080C]/80 px-2 text-[11.5px] text-[#F1F4F8]"
                          />
                        </label>
                        <label className="flex flex-col gap-1 text-[11px] text-[#98A4B5]">
                          <span>剥落深度 (mm)</span>
                          <input
                            type="number"
                            step="1"
                            min="0"
                            value={depthInput}
                            onChange={(e) => setDepthInput(e.target.value)}
                            placeholder="可选"
                            className="mono h-7 rounded-[6px] border border-white/[0.09] bg-[#06080C]/80 px-2 text-[11.5px] text-[#F1F4F8]"
                          />
                        </label>
                      </div>
                    )}

                    <label className="flex flex-col gap-1 text-[11px] text-[#98A4B5]">
                      <span>5.0.12 安全红线核验</span>
                      <select
                        value={redlineCode}
                        onChange={(e) => setRedlineCode(e.target.value)}
                        className="h-7 rounded-[6px] border border-white/[0.09] bg-[#06080C]/80 px-2 text-[11px] text-[#F1F4F8]"
                      >
                        <option value="" className="bg-[#10151E]">
                          未触发 5.0.12 安全红线
                        </option>
                        {redlineOptions.map((opt) => (
                          <option key={opt.code} value={opt.code} className="bg-[#10151E]">
                            {opt.code} · {opt.label.slice(0, 26)}
                          </option>
                        ))}
                      </select>
                    </label>

                    <input
                      type="text"
                      value={noteInput}
                      onChange={(e) => setNoteInput(e.target.value)}
                      placeholder="工程师复核备注（可选）"
                      className="h-7 w-full rounded-[6px] border border-white/[0.09] bg-[#06080C]/80 px-2 text-[11.5px] text-[#F1F4F8]"
                    />

                    <div className="grid grid-cols-2 gap-2 pt-0.5">
                      <button
                        id="btn-hitl-confirm"
                        type="button"
                        disabled={submittingVision}
                        onClick={() =>
                          onConfirmVision({
                            photo_id: activePhoto.photo_id,
                            action: 'confirm',
                            defect_type: defectTypeInput,
                            leakage_state:
                              defectTypeInput === 'leakage' ? Number(leakageStateInput) : null,
                            mm_per_pixel: scaleInput ? Number(scaleInput) : null,
                            width_mm: widthInput ? Number(widthInput) : null,
                            area_m2: areaInput ? Number(areaInput) : null,
                            diameter_mm: diameterInput ? Number(diameterInput) : null,
                            depth_mm: depthInput ? Number(depthInput) : null,
                            redline_code: redlineCode || null,
                            note: noteInput || undefined,
                          })
                        }
                        className="press-btn inline-flex h-8 items-center justify-center gap-1 rounded-[7px] border border-[#3E9B76]/50 bg-[#3E9B76]/18 text-[12px] font-medium text-[#A7F3D0] hover:bg-[#3E9B76]/28 disabled:opacity-45"
                      >
                        <Check className="h-3.5 w-3.5" strokeWidth={2} />
                        <span>确认并写入台账</span>
                      </button>
                      <button
                        id="btn-hitl-reject"
                        type="button"
                        disabled={submittingVision}
                        onClick={() =>
                          onConfirmVision({
                            photo_id: activePhoto.photo_id,
                            action: 'reject',
                            note: noteInput || undefined,
                          })
                        }
                        className="press-btn inline-flex h-8 items-center justify-center gap-1 rounded-[7px] border border-[#E5484D]/50 bg-[#E5484D]/16 text-[12px] font-medium text-[#FECACA] hover:bg-[#E5484D]/26 disabled:opacity-45"
                      >
                        <X className="h-3.5 w-3.5" strokeWidth={2} />
                        <span>驳回排除误报</span>
                      </button>
                    </div>
                  </div>
                ) : isAwaitingVision ? (
                  <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-white/[0.08] pt-2.5">
                    <span className="text-[11.5px] text-[#98A4B5]">
                      已完成本张复核，仍有其余影像待确认
                    </span>
                    <button
                      type="button"
                      disabled={submittingVision}
                      onClick={() =>
                        onConfirmVision({
                          photo_id: activePhoto.photo_id,
                          action: 'reopen',
                        })
                      }
                      className="press-btn inline-flex h-7 items-center gap-1 rounded-[6px] border border-white/15 bg-white/[0.05] px-2.5 text-[11px] text-[#F1F4F8] hover:bg-white/[0.1]"
                    >
                      <RotateCcw className="h-3 w-3" />
                      <span>重新打开复核</span>
                    </button>
                  </div>
                ) : (
                  <div className="mt-2.5 rounded-[7px] border border-[#3B82F6]/30 bg-[#3B82F6]/10 p-2.5">
                    <div className="text-[11.5px] text-[#DBEAFE]">
                      已挂载至下次诊断任务：启动诊断后将在前置入检阶段自动暂停并弹出工程师复核签字门禁。
                    </div>
                    <button
                      id="btn-start-with-vision"
                      type="button"
                      onClick={onStartRunWithPhotos}
                      className="press-btn mt-2 inline-flex h-7 items-center gap-1.5 rounded-[6px] bg-[#3B82F6] px-2.5 text-[11.5px] font-medium text-white hover:bg-[#2563EB]"
                    >
                      <Play className="h-3 w-3" />
                      <span>立即启动诊断并进入复核</span>
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <div className="hl-row">
                <div className="text-[12.5px] font-semibold text-[#F1F4F8]">尚未载入病害实拍</div>
                <p className="mt-1 text-[12px] text-[#98A4B5]">
                  点击下方精选隧道实拍（推荐 P06 低照度无标尺渗漏水），立即执行自适应轮廓分割与人工复核门禁。
                </p>
              </div>
            )}

            {/* Quick Photo Strip */}
            <div className="hl-row">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-[11.5px] font-semibold text-[#F1F4F8]">
                  实拍影像快速测量与切换
                </span>
                <span className="mono text-[11px] text-[#627084]">
                  {analyzingPhoto ? '测量分析中...' : `${featuredDemoPhotos.length} 张精选`}
                </span>
              </div>
              <div className="grid grid-cols-4 gap-1.5">
                {featuredDemoPhotos.map((p) => {
                  const loaded = visionItems.find((v) => v.photo_id === p.photo_id);
                  const isSel = activePhoto?.photo_id === p.photo_id;
                  return (
                    <button
                      key={p.photo_id}
                      type="button"
                      disabled={analyzingPhoto}
                      aria-pressed={isSel}
                      onClick={() => {
                        if (loaded) onSelectPhoto(loaded.photo_id, loaded.ring_id);
                        else onAnalyzeDemoPhoto(p);
                      }}
                      className={`relative aspect-[4/3] overflow-hidden rounded-[6px] border p-0 ${
                        isSel
                          ? 'border-[#3B82F6] ring-1 ring-[#3B82F6]'
                          : 'border-white/[0.085] hover:border-white/25'
                      }`}
                    >
                      <img
                        src={p.raw_url}
                        alt={p.title_zh}
                        className="block h-full w-full object-cover"
                      />
                      <span className="mono absolute bottom-0.5 left-0.5 rounded bg-[#090B0F]/85 px-1 text-[9.5px] text-[#F1F4F8]">
                        {p.photo_id}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Current Ring Defect Ledger */}
            {selectedRing && (
              <div className="hl-row border-b-0">
                <div className="mb-1.5 flex items-center justify-between">
                  <span className="text-[11.5px] font-semibold text-[#F1F4F8]">
                    当前选中环病害台账
                  </span>
                  <span
                    className="mono text-[12px] font-semibold"
                    style={{ color: GRADE_COLORS[selectedRing.thir]?.main ?? '#F1F4F8' }}
                  >
                    第 {selectedRing.ring_id} 环 · {selectedRing.thir} 级
                  </span>
                </div>
                <div className="mono mb-2 text-[11px] text-[#98A4B5]">{selectedRing.formula}</div>
                {selectedRing.defects.length === 0 ? (
                  <div className="text-[12px] text-[#627084]">该环未检出显著结构病害。</div>
                ) : (
                  <div className="space-y-1">
                    {selectedRing.defects.slice(0, 6).map((d, i) => (
                      <div
                        key={`${d.block_id}-${d.defect_type}-${i}`}
                        className="flex items-center justify-between gap-2 border-b border-white/[0.05] py-1 text-[11.5px]"
                      >
                        <span className="truncate text-[#F1F4F8]">
                          <span className="mono text-[#93C5FD]">{d.block_id}</span> ·{' '}
                          {d.detail || DEFECT_TYPE_LABELS[d.defect_type] || d.defect_type}
                        </span>
                        <span
                          className="mono shrink-0 font-semibold"
                          style={{ color: GRADE_COLORS[d.grade]?.main ?? '#98A4B5' }}
                        >
                          {d.grade} 级
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* TAB 3: 3-Method Cross Comparison + Rendered Report + 4-Level Traceability */}
        {activeTab === 'report' && (
          <div id="panel-report">
            {/* Three-Method Cross-Comparison Summary Card */}
            {result && (
              <div className="hl-row">
                <div className="mb-2 text-[11.5px] font-semibold text-[#F1F4F8]">
                  三体系跨尺度交叉仲裁结论
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  <button
                    type="button"
                    onClick={() => onSelectTraceKey('metric:interval_level')}
                    className="press-btn rounded-[7px] border border-white/[0.08] bg-white/[0.03] px-2 py-1.5 text-left hover:bg-white/[0.07]"
                  >
                    <div className="text-[10px] text-[#627084]">国标 T/CECS 788</div>
                    <div className="mono mt-0.5 text-[13px] font-semibold text-[#FF6B72]">
                      {result.interval_level} 级
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => onSelectTraceKey('metric:tsi')}
                    className="press-btn rounded-[7px] border border-white/[0.08] bg-white/[0.03] px-2 py-1.5 text-left hover:bg-white/[0.07]"
                  >
                    <div className="text-[10px] text-[#627084]">TSI 服役指数</div>
                    <div className="mono mt-0.5 text-[13px] font-semibold text-[#F1F4F8]">
                      {result.cross_methods?.tsi?.tsi != null
                        ? result.cross_methods.tsi.tsi.toFixed(2)
                        : '—'}
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => onSelectTraceKey('metric:cloud_copula')}
                    className="press-btn rounded-[7px] border border-white/[0.08] bg-white/[0.03] px-2 py-1.5 text-left hover:bg-white/[0.07]"
                  >
                    <div className="text-[10px] text-[#627084]">云-Copula 融合</div>
                    <div className="mt-0.5 text-[13px] font-semibold text-[#F08A58]">
                      {cleanCloud ? `${cleanCloud} 级` : '—'}
                    </div>
                  </button>
                </div>

                {result.summary_estimated && (
                  <div className="mt-2 rounded-[6px] border border-[#D4963A]/30 bg-[#D4963A]/10 px-2.5 py-1.5 text-[11px] leading-snug text-[#FDE68A]">
                    {result.summary_estimation_note ||
                      '当前算例未提供全断面收敛与沉降宏观汇总，TSI 与云-Copula 指标系根据环级台账近似推算。'}
                  </div>
                )}
              </div>
            )}

            {/* Paper Research Deep-Dive: Cloud-Copula 5D Distribution + TSI 40/41 Dynamic PLS Refit */}
            {result && (
              <PaperMetricsPanel
                result={result}
                runId={currentRun?.run_id}
                datasetId={currentRun?.dataset_id}
                rulesVersion={rules?.version}
              />
            )}

            {/* Clickable Report Anchors & Rendered 9-Section / Failure Report */}
            {(reportAnchors.length > 0 || reportMd) && (
              <div className="hl-row">
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-[11.5px] font-semibold text-[#F1F4F8]">
                    {isFailedRun ? '失败拦截诊断报告' : '国标评估报告与锚点穿透'}
                  </span>
                  {reportMd && (
                    <button
                      type="button"
                      onClick={() => setShowFullReport((v) => !v)}
                      className="text-[11px] text-[#93C5FD] hover:underline"
                    >
                      {showFullReport ? '收起正文' : '展开正文'}
                    </button>
                  )}
                </div>

                {reportAnchors.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {reportAnchors.slice(0, 8).map((a) => (
                      <button
                        key={a.trace_id}
                        type="button"
                        onClick={() => onSelectTraceKey(a.trace_id)}
                        className={`press-btn mono rounded-[5px] border px-2 py-0.5 text-[11px] ${
                          activeTrace?.trace_id === a.trace_id
                            ? 'border-[#3B82F6]/55 bg-[#3B82F6]/20 text-[#DBEAFE]'
                            : 'border-white/[0.085] bg-white/[0.035] text-[#98A4B5] hover:text-[#F1F4F8]'
                        }`}
                      >
                        {a.label}: {a.value}
                      </button>
                    ))}
                  </div>
                )}

                {showFullReport && reportMd && (
                  <div className="scroller mt-2.5 max-h-[260px] overflow-auto rounded-[8px] border border-white/[0.08] bg-[#06080C]/88 p-3">
                    <ReportMarkdownView markdown={reportMd} onSelectTraceKey={onSelectTraceKey} />
                  </div>
                )}
              </div>
            )}

            {/* Level 1: Formula & Ring Breakdown */}
            <div className="hl-row">
              <div className="mb-1 flex items-center justify-between gap-2">
                <span className="text-[11.5px] font-semibold text-[#F1F4F8]">
                  第一级 · 算式与定级拆解
                </span>
                <span
                  className="mono text-[11.5px] font-semibold"
                  style={{
                    color: selectedRing
                      ? GRADE_COLORS[selectedRing.thir]?.main ?? '#F1F4F8'
                      : '#93C5FD',
                  }}
                >
                  {activeTrace?.label || (selectedRing ? `第 ${selectedRing.ring_id} 环` : '待选择')}
                </span>
              </div>
              <p className="mono my-1 text-[11.5px] text-[#F1F4F8]">
                {activeTrace?.formula || selectedRing?.formula || '完成诊断或回放后自动载入逐环算式'}
              </p>

              {traceRedlines.length > 0 && (
                <div className="mt-1.5 space-y-1">
                  {traceRedlines.map((rl, idx) => (
                    <div
                      key={`${rl.ring_id}-${rl.code}-${idx}`}
                      className="rounded-[5px] border border-[#E5484D]/40 bg-[#E5484D]/12 px-2 py-1 text-[11px] text-[#FECACA]"
                    >
                      5.0.12 安全红线 {rl.code}（{rl.block_id} 块）：{rl.desc}
                    </div>
                  ))}
                </div>
              )}

              {traceDefects.length > 0 && (
                <div className="mt-1.5 space-y-1">
                  {traceDefects.slice(0, 5).map((d, i) => (
                    <div
                      key={`${d.block_id}-${i}`}
                      className="flex items-center justify-between gap-2 border-b border-white/[0.05] py-1 text-[11.5px]"
                    >
                      <span className="truncate text-[#98A4B5]">
                        <span className="mono text-[#93C5FD]">{d.block_id}</span> ·{' '}
                        {d.detail || DEFECT_TYPE_LABELS[d.defect_type] || d.defect_type}
                      </span>
                      <span
                        className="mono shrink-0 font-semibold"
                        style={{ color: GRADE_COLORS[d.grade]?.main ?? '#98A4B5' }}
                      >
                        {d.grade} 级
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Level 2: National Standard Clause & Page (ZERO hardcoded fallback!) */}
            <div className="hl-row">
              <div className="mb-1 flex items-center justify-between gap-2">
                <span className="text-[11.5px] font-semibold text-[#F1F4F8]">
                  第二级 · 国家标准依据
                </span>
                {activeTrace?.rule_id && (
                  <span className="mono rounded-[4px] bg-white/[0.07] px-1.5 py-0.5 text-[10.5px] text-[#93C5FD]">
                    {activeTrace.rule_id}
                    {activeTrace.rule_page ? ` · ${activeTrace.rule_page}` : ''}
                  </span>
                )}
              </div>
              {activeTrace?.rule_excerpt ? (
                <p className="m-0 text-[12px] leading-[1.55] text-[#CBD5E1]">
                  {activeTrace.rule_excerpt}
                </p>
              ) : (
                <p className="m-0 text-[12px] text-[#627084]">
                  点击上方报告锚点、底部读数或三维管片环，即可精确穿透对应国家标准条文与页码出处。
                </p>
              )}
            </div>

            {/* Level 3: Exact Script Lines & Code Diff */}
            <div className="hl-row">
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-[11.5px] font-semibold text-[#F1F4F8]">
                  <FileCode2 className="h-3.5 w-3.5 text-[#93C5FD]" strokeWidth={2} />
                  <span>
                    第三级 · 验算脚本
                    {activeTrace?.code_start_line
                      ? `（第 ${activeTrace.code_start_line}~${activeTrace.code_end_line} 行）`
                      : ''}
                  </span>
                </span>
                {currentRun && (
                  <button
                    type="button"
                    onClick={onOpenDiffModal}
                    className="press-btn inline-flex h-6 shrink-0 items-center whitespace-nowrap rounded-[5px] border border-[#3B82F6]/45 bg-[#3B82F6]/15 px-2 text-[11px] font-medium text-[#BFDBFE] hover:bg-[#3B82F6]/25"
                  >
                    展开红绿差异
                  </button>
                )}
              </div>

              {codeSnippetLines.length > 0 ? (
                <div className="scroller max-h-[168px] overflow-auto rounded-[8px] border border-white/[0.08] bg-[#05070B]/90 px-3 py-2 font-mono text-[11px] leading-[1.6] text-[#CBD5E1]">
                  {codeSnippetLines.map((row) => (
                    <div
                      key={row.ln}
                      className={`flex gap-2.5 whitespace-pre ${
                        row.text.includes('@rule[') ? 'bg-[#3B82F6]/15 text-[#93C5FD]' : ''
                      }`}
                    >
                      <span className="min-w-[24px] select-none text-right text-[#627084]">
                        {row.ln}
                      </span>
                      <span>{row.text}</span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="m-0 text-[12px] text-[#627084]">
                  运行或回放完成后可穿透查看精确到行的计算脚本源码片段。
                </p>
              )}
            </div>

            {/* Level 4: Model Audit Log + Photos + 5 Artifact Downloads with SHA-256 */}
            <div className="hl-row border-b-0">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-[11.5px] font-semibold text-[#F1F4F8]">
                  第四级 · 审计账单与产物归档
                </span>
                <span className="mono text-[10.5px] text-[#627084]">
                  {llmCalls.length > 0 ? `${llmCalls.length} 次推理记录` : 'SHA-256 防篡改'}
                </span>
              </div>

              {/* Associated Vision Photos in Trace */}
              {tracePhotos.length > 0 && (
                <div className="mb-2.5 flex flex-wrap gap-1.5">
                  {tracePhotos.map((p) => (
                    <button
                      key={p.photo_id}
                      type="button"
                      onClick={() => {
                        onSelectPhoto(p.photo_id, p.ring_id);
                        onChangeTab('vision');
                      }}
                      className="press-btn inline-flex items-center gap-1.5 rounded-[6px] border border-white/10 bg-white/[0.03] p-1 pr-2 text-[11px] text-[#CBD5E1] hover:bg-white/[0.08]"
                    >
                      <img
                        src={p.annotated_url || p.raw_url}
                        alt={p.photo_id}
                        className="h-6 w-8 rounded object-cover"
                      />
                      <span>
                        {p.ledger_code || p.photo_id} · 第 {p.ring_id} 环
                      </span>
                    </button>
                  ))}
                </div>
              )}

              {/* Collapsible LLM Calls Audit Table */}
              {llmCalls.length > 0 && (
                <details className="mb-2.5 rounded-[7px] border border-white/[0.08] bg-white/[0.02] px-2.5 py-2">
                  <summary className="cursor-pointer select-none text-[11.5px] font-medium text-[#CBD5E1]">
                    模型调用审计账单（共 {llmCalls.length} 次）
                  </summary>
                  <div className="scroller mt-2 max-h-[150px] overflow-auto">
                    <table className="w-full border-collapse text-left text-[10.5px]">
                      <thead>
                        <tr className="border-b border-white/[0.08] text-[#627084]">
                          <th className="py-1 pr-2">轮次</th>
                          <th className="py-1 pr-2">智能体</th>
                          <th className="py-1 pr-2">模型</th>
                          <th className="py-1 text-right">耗时/令牌</th>
                        </tr>
                      </thead>
                      <tbody>
                        {llmCalls.map((c) => (
                          <tr key={c.call_id} className="border-b border-white/[0.04] text-[#CBD5E1]">
                            <td className="mono py-1 pr-2">R{c.round}</td>
                            <td className="py-1 pr-2">{ROLE_NAME_ZH[c.agent_role] || c.agent_role}</td>
                            <td className="mono max-w-[100px] truncate py-1 pr-2 text-[#98A4B5]">
                              {c.model}
                            </td>
                            <td className="mono py-1 text-right text-[#98A4B5]">
                              {c.latency_ms}ms / {c.prompt_tokens + c.completion_tokens}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </details>
              )}

              {currentRun ? (
                <div className="space-y-1.5">
                  {ARTIFACT_ITEMS.map((art) => {
                    const meta = artifactMetaByName.get(art.name);
                    const isBundle = art.name === 'offline_bundle.zip';
                    return (
                      <a
                        key={art.name}
                        href={getArtifactDownloadUrl(currentRun.run_id, art.name)}
                        download={art.name}
                        className={`press-btn flex items-center justify-between gap-2 rounded-[7px] border px-2.5 py-1.5 text-[11.5px] ${
                          isBundle
                            ? 'border-[#3B82F6]/45 bg-[#3B82F6]/12 text-[#DBEAFE] hover:bg-[#3B82F6]/22'
                            : 'border-white/[0.08] bg-white/[0.03] text-[#F1F4F8] hover:border-white/20 hover:bg-white/[0.07]'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 font-medium">
                            <span className="truncate">{art.label}</span>
                            <span className="rounded bg-white/[0.07] px-1 text-[9.5px] text-[#98A4B5]">
                              {art.ext}
                            </span>
                          </div>
                          {meta ? (
                            <div className="mono truncate text-[10px] text-[#627084]">
                              指纹 {meta.sha256.slice(0, 12)} · {formatBytes(meta.bytes)}
                            </div>
                          ) : isBundle ? (
                            <div className="text-[10px] text-[#93C5FD]/80">
                              含独立脚本、输入台账与规则，离线一键复算校验
                            </div>
                          ) : null}
                        </div>
                        <Download className="h-3.5 w-3.5 shrink-0 text-[#98A4B5]" strokeWidth={2} />
                      </a>
                    );
                  })}
                </div>
              ) : (
                <p className="m-0 text-[12px] text-[#627084]">
                  交付后提供评估报告、独立计算脚本、运行日志、验算清单与脱机复算验证包下载。
                </p>
              )}
            </div>
          </div>
        )}
      </div>
    </aside>
  );
};
