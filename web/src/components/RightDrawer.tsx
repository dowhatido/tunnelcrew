import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  FileCode2,
  GitCompare,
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
} from '../constants';
import { getArtifactDownloadUrl } from '../api';
import type {
  DemoPhotoItem,
  DiffResponse,
  EvalResultBundle,
  LlmCallAudit,
  ReportAnchor,
  RightTab,
  RunSummary,
  SseEventEnvelope,
  TraceResponse,
  VisionEvidence,
} from '../types';

export interface RightDrawerProps {
  activeTab: RightTab;
  collapsed: boolean;
  events: SseEventEnvelope[];
  visionItems: VisionEvidence[];
  demoPhotos: DemoPhotoItem[];
  selectedPhotoId: string | null;
  selectedRingId: number | null;
  activeTraceKey: string | null;
  currentRun: RunSummary | null;
  result: EvalResultBundle | null;
  reportMd: string | null;
  reportAnchors: ReportAnchor[];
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
    action: 'confirm' | 'reject';
    defect_type?: string;
    mm_per_pixel?: number | null;
    width_mm?: number | null;
    area_m2?: number | null;
    diameter_mm?: number | null;
    depth_mm?: number | null;
    redline_code?: string | null;
    note?: string;
  }) => void;
  onFocusRing: (ringId: number) => void;
  onSelectTraceKey: (traceKey: string) => void;
  onOpenDiffModal: () => void;
}

const INSPECTOR_TABS: Array<{ id: RightTab; label: string }> = [
  { id: 'timeline', label: '诊断流' },
  { id: 'vision', label: '视觉复核' },
  { id: 'report', label: '报告溯源' },
];

function handleSpotlightMove(e: React.PointerEvent<HTMLDivElement>) {
  const rect = e.currentTarget.getBoundingClientRect();
  e.currentTarget.style.setProperty('--mx', `${e.clientX - rect.left}px`);
  e.currentTarget.style.setProperty('--my', `${e.clientY - rect.top}px`);
}

export const RightDrawer: React.FC<RightDrawerProps> = ({
  activeTab,
  collapsed,
  events,
  visionItems,
  demoPhotos,
  selectedPhotoId,
  selectedRingId,
  activeTraceKey,
  currentRun,
  result,
  reportMd,
  reportAnchors,
  traceData,
  llmCalls,
  submittingVision,
  analyzingPhoto,
  onChangeTab,
  onToggleCollapse,
  onSelectPhoto,
  onAnalyzeDemoPhoto,
  onConfirmVision,
  onFocusRing,
  onSelectTraceKey,
  onOpenDiffModal,
}) => {
  const [imageMode, setImageMode] = useState<'annotated' | 'raw'>('annotated');
  const [scaleInput, setScaleInput] = useState<string>('');
  const [widthInput, setWidthInput] = useState<string>('');
  const [areaInput, setAreaInput] = useState<string>('');
  const [redlineCode, setRedlineCode] = useState<string>('');
  const [noteInput, setNoteInput] = useState<string>('');
  const [showFullReport, setShowFullReport] = useState<boolean>(false);

  const pendingVisionCount = visionItems.filter(
    (v) => v.status === 'PENDING_CONFIRM' || v.needs_confirm
  ).length;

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
    setScaleInput(activePhoto.mm_per_pixel !== null ? String(activePhoto.mm_per_pixel) : '');
    setWidthInput(
      activePhoto.measurements?.width_mm !== undefined && activePhoto.measurements?.width_mm !== null
        ? String(activePhoto.measurements.width_mm)
        : ''
    );
    setAreaInput(
      activePhoto.measurements?.area_m2 !== undefined && activePhoto.measurements?.area_m2 !== null
        ? String(activePhoto.measurements.area_m2)
        : ''
    );
    setRedlineCode(activePhoto.redline_flags?.[0] ?? '');
    setNoteInput('');
  }, [activePhoto?.photo_id]);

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

  return (
    <>
      {/* Edge Expand Button (shown when inspector is collapsed) */}
      <button
        id="btn-expand-inspector"
        type="button"
        onClick={onToggleCollapse}
        className={`glass-surface press-btn fixed right-[14px] top-[72px] z-[15] inline-flex h-9 items-center gap-1.5 rounded-[8px] px-2.5 text-[12px] font-medium text-[#F1F4F8] transition-all duration-200 ${
          collapsed
            ? 'pointer-events-auto translate-x-0 opacity-100'
            : 'pointer-events-none translate-x-3 opacity-0'
        }`}
      >
        <ChevronLeft className="h-3.5 w-3.5" strokeWidth={2} />
        <span>展开检查器</span>
      </button>

      {/* Right Floating Collapsible Precision Inspector (356px) */}
      <aside
        id="right-inspector-drawer"
        aria-label="多智能体协作与四级溯源检查器"
        className="glass-surface pointer-events-auto fixed bottom-4 right-[14px] top-[72px] z-[16] flex w-[340px] flex-col overflow-hidden rounded-[12px] transition-transform duration-[240ms] min-[1400px]:w-[356px]"
        style={{
          transitionTimingFunction: 'cubic-bezier(0.32, 0.72, 0, 1)',
          transform: collapsed ? 'translateX(calc(100% + 22px))' : 'translateX(0)',
        }}
      >
        {/* Sliding-Pill Tab Header */}
        <div className="flex items-center justify-between gap-2 border-b border-white/[0.085] px-2.5 py-2.5 pl-3">
          <div
            id="inspector-tab-group"
            role="group"
            aria-label="检查器分页"
            className="relative inline-flex items-center rounded-[8px] border border-white/[0.085] bg-[#06080C]/65 p-[3px]"
          >
            {INSPECTOR_TABS.map((t) => {
              const active = activeTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onChangeTab(t.id)}
                  className={`relative z-10 inline-flex h-[26px] items-center gap-1 whitespace-nowrap rounded-[6px] px-2.5 text-[12px] font-medium transition-colors ${
                    active ? 'text-[#F1F4F8]' : 'text-[#98A4B5] hover:text-[#F1F4F8]'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="inspector-tab-pill"
                      transition={{ duration: 0.2, ease: [0.23, 1, 0.32, 1] }}
                      className="absolute inset-0 -z-10 rounded-[6px] border border-white/10 bg-white/[0.11]"
                    />
                  )}
                  <span>{t.label}</span>
                  {t.id === 'vision' && pendingVisionCount > 0 && (
                    <span className="mono rounded-full bg-[#D4963A]/25 px-1.5 text-[10px] text-[#FCD34D]">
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
            title="收起右侧检查器，全屏浏览三维隧道"
            aria-label="收起检查器"
            className="press-btn inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-[6px] text-[#98A4B5] hover:bg-white/[0.07] hover:text-[#F1F4F8]"
          >
            <ChevronRight className="h-4 w-4" strokeWidth={2} />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="scroller min-h-0 flex-1 overflow-y-auto pb-4 pt-1">
          {/* TAB 1: Multi-Agent Hairline Timeline */}
          {activeTab === 'timeline' && (
            <div id="panel-timeline">
              {events.length === 0 ? (
                <div className="px-5 py-10 text-center">
                  <Sparkles className="mx-auto mb-2.5 h-5 w-5 text-[#627084]" strokeWidth={2} />
                  <p className="text-[12.5px] text-[#98A4B5]">
                    点击顶栏「开始诊断」或「自愈回放」，实时观察多智能体协作、沙箱执行与独立基准对拍纠偏。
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
                    ev.type === 'route.rejected' ||
                    ev.type === 'verify.result' ||
                    ev.type === 'deliver.done';

                  return (
                    <div
                      key={`${ev.seq}-${ev.type}`}
                      onPointerMove={handleSpotlightMove}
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
                          第 {ev.round || 1} 轮 · +{ev.t.toFixed(2)}s
                        </span>
                      </div>
                      <p className="m-0 text-[12.5px] leading-[1.55] text-[#98A4B5]">{ev.msg}</p>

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
                          {showDiff && currentRun && (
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
            </div>
          )}

          {/* TAB 2: Vision OpenCV & HITL Confirm */}
          {activeTab === 'vision' && (
            <div id="panel-vision">
              {activePhoto ? (
                <div
                  onPointerMove={handleSpotlightMove}
                  className={`hl-row ${
                    activePhoto.status === 'PENDING_CONFIRM' || activePhoto.needs_confirm
                      ? 'border-l-2 border-l-[#D4963A] bg-[#D4963A]/[0.07] pl-3.5'
                      : ''
                  }`}
                >
                  <div className="mb-1 flex items-center justify-between gap-2">
                    <span className="truncate text-[12px] font-semibold text-[#F1F4F8]">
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
                        : '已确认入库'}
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
                      {activePhoto.detector_mode_zh || 'OpenCV 视觉测量'} · 置信{' '}
                      {Math.round(activePhoto.confidence * 100)}%
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <span className="mono truncate text-[11px] text-[#98A4B5]">
                      {activePhoto.mm_per_pixel !== null
                        ? `比例尺 ${activePhoto.mm_per_pixel} mm/px`
                        : '缺少物理标定比例尺'}
                      {activePhoto.measurements?.width_mm
                        ? ` · 缝宽 ${activePhoto.measurements.width_mm} mm`
                        : ''}
                    </span>
                    <div className="inline-flex shrink-0 items-center gap-1">
                      <button
                        type="button"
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
                        onClick={() => setImageMode('annotated')}
                        className={`press-btn h-6 whitespace-nowrap rounded-[5px] border px-2 text-[11px] ${
                          imageMode === 'annotated'
                            ? 'border-[#3B82F6]/45 bg-[#3B82F6]/15 text-[#BFDBFE]'
                            : 'border-white/[0.085] bg-white/[0.04] text-[#98A4B5]'
                        }`}
                      >
                        OpenCV 标注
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

                  {/* Interactive HITL Confirmation Controls */}
                  {(activePhoto.status === 'PENDING_CONFIRM' || activePhoto.needs_confirm) && (
                    <div className="mt-2.5 space-y-2 border-t border-white/[0.08] pt-2.5">
                      <div className="grid grid-cols-2 gap-2">
                        <label className="flex flex-col gap-1 text-[11px] text-[#98A4B5]">
                          <span>标定比例尺 (mm/px)</span>
                          <input
                            type="number"
                            step="0.01"
                            value={scaleInput}
                            onChange={(e) => setScaleInput(e.target.value)}
                            placeholder="如 0.22"
                            className="mono h-7 rounded-[6px] border border-white/[0.085] bg-[#06080C]/70 px-2 text-[11.5px] text-[#F1F4F8]"
                          />
                        </label>
                        <label className="flex flex-col gap-1 text-[11px] text-[#98A4B5]">
                          <span>修正缝宽 (mm)</span>
                          <input
                            type="number"
                            step="0.1"
                            value={widthInput}
                            onChange={(e) => setWidthInput(e.target.value)}
                            placeholder="可选"
                            className="mono h-7 rounded-[6px] border border-white/[0.085] bg-[#06080C]/70 px-2 text-[11.5px] text-[#F1F4F8]"
                          />
                        </label>
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <label className="flex flex-col gap-1 text-[11px] text-[#98A4B5]">
                          <span>渗漏/剥落面积 (m²)</span>
                          <input
                            type="number"
                            step="0.01"
                            value={areaInput}
                            onChange={(e) => setAreaInput(e.target.value)}
                            placeholder="可选"
                            className="mono h-7 rounded-[6px] border border-white/[0.085] bg-[#06080C]/70 px-2 text-[11.5px] text-[#F1F4F8]"
                          />
                        </label>
                        <label className="flex flex-col gap-1 text-[11px] text-[#98A4B5]">
                          <span>5.0.12 安全红线</span>
                          <select
                            value={redlineCode}
                            onChange={(e) => setRedlineCode(e.target.value)}
                            className="h-7 rounded-[6px] border border-white/[0.085] bg-[#06080C]/70 px-1.5 text-[11px] text-[#F1F4F8]"
                          >
                            <option value="" className="bg-[#10151E]">
                              未触发红线
                            </option>
                            {REDLINE_OPTIONS.map((opt) => (
                              <option key={opt.code} value={opt.code} className="bg-[#10151E]">
                                {opt.code}
                              </option>
                            ))}
                          </select>
                        </label>
                      </div>

                      <input
                        type="text"
                        value={noteInput}
                        onChange={(e) => setNoteInput(e.target.value)}
                        placeholder="复核备注（可选）"
                        className="h-7 w-full rounded-[6px] border border-white/[0.085] bg-[#06080C]/70 px-2 text-[11.5px] text-[#F1F4F8]"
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
                              defect_type: activePhoto.defect_type,
                              mm_per_pixel: scaleInput ? Number(scaleInput) : null,
                              width_mm: widthInput ? Number(widthInput) : null,
                              area_m2: areaInput ? Number(areaInput) : null,
                              redline_code: redlineCode || null,
                              note: noteInput || undefined,
                            })
                          }
                          className="press-btn inline-flex h-[30px] items-center justify-center gap-1 rounded-[7px] border border-[#3E9B76]/45 bg-[#3E9B76]/15 text-[12px] font-medium text-[#86EFAC] hover:bg-[#3E9B76]/25 disabled:opacity-45"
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
                          className="press-btn inline-flex h-[30px] items-center justify-center gap-1 rounded-[7px] border border-[#E5484D]/45 bg-[#E5484D]/15 text-[12px] font-medium text-[#FCA5A5] hover:bg-[#E5484D]/25 disabled:opacity-45"
                        >
                          <X className="h-3.5 w-3.5" strokeWidth={2} />
                          <span>驳回排除误报</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="hl-row">
                  <div className="text-[12.5px] font-semibold text-[#F1F4F8]">尚未载入视觉实拍</div>
                  <p className="mt-1 text-[12px] text-[#98A4B5]">
                    点击下方任意精选隧道实拍（推荐 P06 低照度渗漏水），立即执行 OpenCV 区域分割与人工复核门禁。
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
                    {analyzingPhoto ? '分析中...' : `${featuredDemoPhotos.length} 张精选`}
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
                  <div className="mono mb-2 text-[11.5px] text-[#98A4B5]">{selectedRing.formula}</div>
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

          {/* TAB 3: 4-Level Traceability & Report + 4 Artifacts */}
          {activeTab === 'report' && (
            <div id="panel-report">
              {/* Clickable Report Anchors */}
              {reportAnchors.length > 0 && (
                <div className="hl-row">
                  <div className="mb-2 flex items-center justify-between">
                    <span className="text-[11.5px] font-semibold text-[#F1F4F8]">
                      评估报告关键锚点穿透
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowFullReport((v) => !v)}
                      className="text-[11px] text-[#93C5FD] hover:underline"
                    >
                      {showFullReport ? '收起正文' : '展开完整报告'}
                    </button>
                  </div>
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

                  {showFullReport && reportMd && (
                    <pre className="scroller mt-2.5 max-h-[200px] overflow-auto whitespace-pre-wrap rounded-[8px] border border-white/[0.08] bg-[#05070B]/85 p-2.5 font-sans text-[11.5px] leading-relaxed text-[#CBD5E1]">
                      {reportMd}
                    </pre>
                  )}
                </div>
              )}

              {/* Level 1: Formula & Ring Breakdown */}
              <div onPointerMove={handleSpotlightMove} className="hl-row">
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
                <p className="mono my-1 text-[12px] text-[#F1F4F8]">
                  {activeTrace?.formula || selectedRing?.formula || '完成诊断或回放后自动载入逐环算式'}
                </p>
                {selectedRing && selectedRing.defects.length > 0 && (
                  <div className="mt-1.5 space-y-1">
                    {selectedRing.defects.slice(0, 4).map((d, i) => (
                      <div
                        key={`${d.block_id}-${i}`}
                        className="flex items-center justify-between gap-2 border-b border-white/[0.05] py-1 text-[11.5px]"
                      >
                        <span className="truncate text-[#98A4B5]">
                          <span className="mono text-[#93C5FD]">{d.block_id}</span> · {d.detail}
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

              {/* Level 2: National Standard Clause & Page */}
              <div onPointerMove={handleSpotlightMove} className="hl-row">
                <div className="mb-1 flex items-center justify-between gap-2">
                  <span className="text-[11.5px] font-semibold text-[#F1F4F8]">
                    第二级 · 国家标准依据
                  </span>
                  <span className="mono rounded-[4px] bg-white/[0.06] px-1.5 py-0.5 text-[10.5px] text-[#98A4B5]">
                    {activeTrace?.rule_id || 'T/CECS788-5.0.4'}
                    {activeTrace?.rule_page ? ` · ${activeTrace.rule_page}` : ''}
                  </span>
                </div>
                <p className="m-0 text-[12px] leading-[1.55] text-[#98A4B5]">
                  {activeTrace?.rule_excerpt ||
                    '单环结构健康度按病害实例最不利等级叠加其余同环病害权重后四舍五入取整；存在 5 级病害或计算值超 5 时直接判 5 级。'}
                </p>
              </div>

              {/* Level 3: Exact Script Lines & Code Diff */}
              <div onPointerMove={handleSpotlightMove} className="hl-row">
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
                      className="press-btn inline-flex h-6 shrink-0 items-center whitespace-nowrap rounded-[5px] border border-[#3B82F6]/40 bg-[#3B82F6]/15 px-2 text-[11px] font-medium text-[#BFDBFE] hover:bg-[#3B82F6]/25"
                    >
                      展开红绿差异
                    </button>
                  )}
                </div>

                {codeSnippetLines.length > 0 ? (
                  <div className="scroller max-h-[168px] overflow-auto rounded-[8px] border border-white/[0.08] bg-[#05070B]/88 px-3 py-2 font-mono text-[11px] leading-[1.6] text-[#CBD5E1]">
                    {codeSnippetLines.map((row) => (
                      <div key={row.ln} className="flex gap-2.5 whitespace-pre">
                        <span className="min-w-[24px] select-none text-right text-[#627084]">
                          {row.ln}
                        </span>
                        <span>{row.text}</span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="m-0 text-[12px] text-[#627084]">
                    运行或回放完成后可穿透查看精确到行的脚本片段。
                  </p>
                )}
              </div>

              {/* Level 4: Model Audit & 4-Artifact Downloads */}
              <div className="hl-row border-b-0">
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-[11.5px] font-semibold text-[#F1F4F8]">
                    第四级 · 审计与产物归档
                  </span>
                  <span className="mono text-[10.5px] text-[#627084]">
                    {llmCalls.length > 0 ? `${llmCalls.length} 次推理记录` : 'SHA-256 校验'}
                  </span>
                </div>

                {currentRun ? (
                  <div className="grid grid-cols-2 gap-1.5">
                    {ARTIFACT_ITEMS.map((art) => (
                      <a
                        key={art.name}
                        href={getArtifactDownloadUrl(currentRun.run_id, art.name)}
                        download={art.name}
                        className="press-btn inline-flex h-7 items-center justify-between gap-1.5 rounded-[6px] border border-white/[0.085] bg-white/[0.035] px-2.5 text-[11.5px] text-[#F1F4F8] hover:border-white/20 hover:bg-white/[0.08]"
                      >
                        <span className="truncate">{art.label}</span>
                        <Download className="h-3 w-3 shrink-0 text-[#98A4B5]" strokeWidth={2} />
                      </a>
                    ))}
                  </div>
                ) : (
                  <p className="m-0 text-[12px] text-[#627084]">
                    交付后提供评估报告、计算脚本、运行日志与验算清单打包下载。
                  </p>
                )}
              </div>
            </div>
          )}
        </div>
      </aside>
    </>
  );
};
