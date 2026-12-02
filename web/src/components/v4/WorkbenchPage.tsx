import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Download,
  FileSearch,
  Image as ImageIcon,
  LogOut,
  Maximize2,
  Minimize2,
  Plus,
  RefreshCw,
  RotateCcw,
} from 'lucide-react';
import { getArtifactDownloadUrl } from '../../api';
import {
  DEFECT_TYPE_LABELS,
  GRADE_COLORS,
  REDLINE_OPTIONS,
  RUN_STATUS_META,
} from '../../constants';
import type {
  CountermeasureSection,
  DatasetSummary,
  DiffResponse,
  EvalResultBundle,
  GradeFilter,
  LiveRingGrade,
  LlmCallAudit,
  RedlineHit,
  ReplaySpeed,
  RingEvalResult,
  SseEventEnvelope,
  ViewMode,
  VisionEvidence,
} from '../../types';
import { TunnelCanvas3D, type TunnelSurfaceTheme } from '../TunnelCanvas3D';
import { UnfoldCanvas2D } from '../UnfoldCanvas2D';
import { Badge, Button } from '../ui/Primitives';
import { sanitizeEngineeringText } from '../../utils/sanitizeText';
import { AgentCollabTheater } from './AgentCollabTheater';
import { VisionReviewBox, type VisionReviewBoxProps } from './VisionReviewBox';

export interface WorkbenchPageProps {
  workbenchViewportSlotRef: React.RefObject<HTMLDivElement>;
  surfaceTheme: TunnelSurfaceTheme;
  onChangeSurfaceTheme: (theme: TunnelSurfaceTheme) => void;
  dataset: DatasetSummary | null;
  activeRunId: string | null;
  runStatus: string;
  isRunning: boolean;
  isReplaying: boolean;
  replaySpeed: ReplaySpeed;
  onChangeReplaySpeed: (speed: ReplaySpeed) => void;
  rounds: number;
  events: SseEventEnvelope[];
  resultBundle: EvalResultBundle | null;
  ringResults: RingEvalResult[];
  countermeasureSections: CountermeasureSection[];
  redlineHits: RedlineHit[];
  liveRingGrades: LiveRingGrade[];
  anomalyRings: number[];
  diffData: DiffResponse | null;
  llmCalls: LlmCallAudit[];
  verifyConsistentCount: number;
  visionItems: VisionEvidence[];
  pendingVisionItems: VisionEvidence[];
  selectedPhotoId: string | null;
  onSelectPhoto: (id: string) => void;
  viewMode: ViewMode;
  onChangeViewMode: (m: ViewMode) => void;
  showCvBoxes: boolean;
  onToggleCvBoxes: () => void;
  filterGrade: GradeFilter;
  onChangeFilterGrade: (g: GradeFilter) => void;
  selectedRingId: number | null;
  selectedRingResult: RingEvalResult | null;
  onFocusRing: (ringId: number) => void;
  onOpenRingTrace: (ringId: number) => void;
  resetCameraNonce: number;
  onResetCamera: () => void;
  focusRingNonce: number;
  fullscreen3D: boolean;
  onToggleFullscreen3D: (open: boolean) => void;
  webglUnavailable: boolean;
  onWebglUnavailable: () => void;
  showVisionWorkspace: boolean;
  onSetShowVisionWorkspace: (open: boolean) => void;
  onConfirmPhotoDecision: VisionReviewBoxProps['onSubmitDecision'];
  onStartReplay: (speed?: ReplaySpeed) => void;
  onOpenDiff: () => void;
  onNewDiagnosis: () => void;
  onRetryRun: () => void;
}

const VIEW_MODE_TABS: Array<{ id: ViewMode; label: string }> = [
  { id: 'hybrid', label: '点云混合' },
  { id: 'solid', label: '剖切模型' },
  { id: 'unfold2d', label: '二维展开' },
];

const REPLAY_SPEED_OPTIONS: Array<{ id: ReplaySpeed; label: string }> = [
  { id: '1', label: '1x' },
  { id: '2', label: '2x' },
  { id: 'instant', label: '立即完成' },
];

const GRADE_FILTERS: Array<{ id: GradeFilter; label: string }> = [
  { id: 'all', label: '全部' },
  { id: '5', label: '5 级' },
  { id: '4', label: '4 级' },
  { id: '3', label: '3 级' },
  { id: '1-2', label: '1-2 级' },
  { id: 'redline', label: '红线' },
];

function parseRomanOrNumGrade(raw: string | number | null | undefined): number {
  if (typeof raw === 'number') return raw;
  const s = String(raw || '').trim();
  if (s.includes('Ⅴ') || s.includes('5')) return 5;
  if (s.includes('Ⅳ') || s.includes('4')) return 4;
  if (s.includes('Ⅲ') || s.includes('3')) return 3;
  if (s.includes('Ⅱ') || s.includes('2')) return 2;
  if (s.includes('Ⅰ') || s.includes('1')) return 1;
  return 0;
}

function formatFormulaPlain(formula: string | undefined): string {
  if (!formula) return '';
  const plain = formula
    .replace(/短路强制\s*THIR\s*=\s*(\d)/gi, '按国标直接评定为 $1 级')
    .replace(/THIR\s*=/gi, '单环综合健康等级 =')
    .replace(/tmax\s*=\s*(\d)/gi, '最严重单项等级 $1 级')
    .replace(/->/g, '→');
  return sanitizeEngineeringText(plain);
}

export const WorkbenchPage: React.FC<WorkbenchPageProps> = ({
  workbenchViewportSlotRef,
  surfaceTheme: _surfaceTheme,
  onChangeSurfaceTheme: _onChangeSurfaceTheme,
  dataset,
  activeRunId,
  runStatus,
  isRunning,
  isReplaying,
  replaySpeed,
  onChangeReplaySpeed,
  rounds,
  events,
  resultBundle,
  ringResults,
  countermeasureSections,
  redlineHits,
  liveRingGrades,
  anomalyRings,
  diffData,
  llmCalls,
  verifyConsistentCount,
  visionItems,
  pendingVisionItems,
  selectedPhotoId,
  onSelectPhoto,
  viewMode,
  onChangeViewMode,
  showCvBoxes,
  onToggleCvBoxes,
  filterGrade,
  onChangeFilterGrade,
  selectedRingId,
  selectedRingResult,
  onFocusRing,
  onOpenRingTrace,
  resetCameraNonce,
  onResetCamera,
  focusRingNonce,
  fullscreen3D,
  onToggleFullscreen3D,
  webglUnavailable,
  onWebglUnavailable,
  showVisionWorkspace,
  onSetShowVisionWorkspace,
  onConfirmPhotoDecision,
  onStartReplay,
  onOpenDiff,
  onNewDiagnosis,
  onRetryRun,
}) => {
  const [ringInput, setRingInput] = useState<string>('');
  const [ringJumpError, setRingJumpError] = useState<string | null>(null);
  const heatmapDraggingRef = useRef<boolean>(false);
  const fullscreenDialogRef = useRef<HTMLDialogElement | null>(null);
  const fsClosingRef = useRef<boolean>(false);
  const fsCloseTimerRef = useRef<number | null>(null);
  const viewTabRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const fsViewTabRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const ringJumpInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setRingJumpError(null);
    setRingInput(selectedRingId != null ? String(selectedRingId) : '');
  }, [selectedRingId]);

  // 全屏检视原生 <dialog>：220ms 入场 / 160ms 退场 + Esc 退出 + 焦点管理
  const requestCloseFullscreen = useCallback(() => {
    const el = fullscreenDialogRef.current;
    if (!el || !el.open || fsClosingRef.current) {
      onToggleFullscreen3D(false);
      return;
    }
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced) {
      el.close();
      onToggleFullscreen3D(false);
      return;
    }
    fsClosingRef.current = true;
    el.classList.add('closing');
    if (fsCloseTimerRef.current !== null) {
      window.clearTimeout(fsCloseTimerRef.current);
    }
    fsCloseTimerRef.current = window.setTimeout(() => {
      fsCloseTimerRef.current = null;
      el.classList.remove('closing');
      if (el.open) el.close();
      fsClosingRef.current = false;
      onToggleFullscreen3D(false);
    }, 160);
  }, [onToggleFullscreen3D]);

  useEffect(() => {
    return () => {
      if (fsCloseTimerRef.current !== null) {
        window.clearTimeout(fsCloseTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    const el = fullscreenDialogRef.current;
    if (!el) return;
    if (fullscreen3D && !el.open) {
      fsClosingRef.current = false;
      el.classList.remove('closing');
      el.showModal();
    } else if (!fullscreen3D && el.open) {
      fsClosingRef.current = false;
      el.classList.remove('closing');
      el.close();
    }
  }, [fullscreen3D]);

  useEffect(() => {
    const el = fullscreenDialogRef.current;
    if (!el) return;
    const onCancel = (e: Event) => {
      e.preventDefault();
      requestCloseFullscreen();
    };
    el.addEventListener('cancel', onCancel);
    return () => el.removeEventListener('cancel', onCancel);
  }, [requestCloseFullscreen]);

  const allRings = dataset?.all_rings ?? [];
  const ringCount = dataset?.ring_count ?? ringResults.length ?? 81;
  const ringMin = dataset?.ring_min ?? allRings[0] ?? 100;
  const ringMax = dataset?.ring_max ?? allRings[allRings.length - 1] ?? 180;

  const intervalLevel = resultBundle?.interval_level ?? null;
  const gradeMeta = intervalLevel ? GRADE_COLORS[intervalLevel] : null;
  const topSection = useMemo(
    () =>
      countermeasureSections.find((s) => s.grade === 5) ??
      countermeasureSections[0] ??
      null,
    [countermeasureSections]
  );

  const statusMeta = RUN_STATUS_META[runStatus] ?? RUN_STATUS_META.IDLE;
  const isLongTunnel = allRings.length > 150;

  const heatmapSegments = useMemo(() => {
    if (!isLongTunnel || allRings.length === 0) return [];
    const gradeByRing = new Map<number, number>();
    for (const lg of liveRingGrades) gradeByRing.set(lg.ring_id, lg.thir);
    for (const rr of ringResults) gradeByRing.set(rr.ring_id, rr.thir);

    const bucketCount = Math.min(120, allRings.length);
    const segs: Array<{ color: string; grade: number; startRing: number; endRing: number }> = [];
    for (let b = 0; b < bucketCount; b++) {
      const sIdx = Math.floor((b * allRings.length) / bucketCount);
      const eIdx = Math.max(sIdx + 1, Math.floor(((b + 1) * allRings.length) / bucketCount));
      let worst = 0;
      for (let i = sIdx; i < eIdx && i < allRings.length; i++) {
        const g = gradeByRing.get(allRings[i]) ?? 0;
        if (g > worst) worst = g;
      }
      const color = worst > 0 ? GRADE_COLORS[worst]?.main ?? '#94A3B8' : '#CBD5E1';
      segs.push({
        color,
        grade: worst,
        startRing: allRings[sIdx],
        endRing: allRings[Math.min(allRings.length - 1, eIdx - 1)],
      });
    }
    return segs;
  }, [allRings, isLongTunnel, liveRingGrades, ringResults]);

  const headline = useMemo(() => {
    if (runStatus === 'FAILED') return '本次评估已停下，请查看原因说明';
    if (runStatus === 'AWAITING_VISION_CONFIRM') {
      return `等待确认现场病害照片（${pendingVisionItems.length || 1} 张待核实）`;
    }
    if (isReplaying) return `正在回放多智能体协作 · ${statusMeta.label}`;
    if (isRunning) return `多智能体正在协作评估 · ${statusMeta.label}`;
    if (intervalLevel && gradeMeta) {
      const segText =
        topSection && topSection.grade >= 4
          ? ` · 第 ${topSection.start_ring}~${topSection.end_ring} 环${gradeMeta.action}`
          : ` · 全段 ${ringCount} 环${gradeMeta.action}`;
      return `综合评定 ${intervalLevel} 级${segText}`;
    }
    return `${dataset?.name ?? '盾构隧道算例'} · 准备启动评估`;
  }, [
    dataset?.name,
    gradeMeta,
    intervalLevel,
    isReplaying,
    isRunning,
    pendingVisionItems.length,
    ringCount,
    runStatus,
    statusMeta.label,
    topSection,
  ]);

  const failReason = useMemo(() => {
    const ev = [...events].reverse().find((e) => e.type === 'run.failed');
    if (!ev) return '';
    const r = (ev.payload as Record<string, unknown> | undefined)?.reason;
    return sanitizeEngineeringText(String(r || ev.msg || ''));
  }, [events]);

  const subline = useMemo(() => {
    if (runStatus === 'FAILED') {
      return failReason || '本次诊断已主动停下，绝不输出未经核验的错误结论。';
    }
    if (runStatus === 'AWAITING_VISION_CONFIRM') {
      const autoCount = visionItems.filter(
        (v) => v.status === 'AUTO_ACCEPTED' || v.status === 'CONFIRMED'
      ).length;
      return `共上传 ${visionItems.length} 张照片（自动通过 ${autoCount} 张，${pendingVisionItems.length || 1} 张待人工确认），确认后自动续算。`;
    }
    if (isReplaying) {
      return `历史协作回放中（第 ${ringMin}~${ringMax} 环 · 共 ${ringCount} 环），可随时切换倍速或一键跳至完成。`;
    }
    if (isRunning) {
      return `正在处理第 ${ringMin}~${ringMax} 环（共 ${ringCount} 环），上方三维隧道随计算实时着色。`;
    }
    if (resultBundle) {
      const retryNote = rounds > 1 ? ` · 含 ${rounds - 1} 次自动查错重算` : '';
      const verifyNote =
        verifyConsistentCount > 0 ? `（${verifyConsistentCount} 项指标核对一致）` : '（逐项核对一致）';
      return `全段 ${ringCount} 环已完成独立基准复核${verifyNote}${retryNote}`;
    }
    return `共 ${ringCount} 环（第 ${ringMin}~${ringMax} 环）`;
  }, [
    failReason,
    isReplaying,
    isRunning,
    pendingVisionItems.length,
    resultBundle,
    ringCount,
    ringMax,
    ringMin,
    rounds,
    runStatus,
    verifyConsistentCount,
    visionItems,
  ]);

  const handleRingJumpSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const raw = ringInput.trim();
    if (!raw) {
      setRingJumpError(`请输入 ${ringMin}~${ringMax}`);
      ringJumpInputRef.current?.focus();
      return;
    }
    const num = Number(raw);
    if (Number.isNaN(num) || num < ringMin || num > ringMax || !allRings.includes(num)) {
      setRingJumpError(`需在 ${ringMin}~${ringMax} 内`);
      ringJumpInputRef.current?.focus();
      return;
    }
    setRingJumpError(null);
    onFocusRing(num);
  };

  const handleHeatmapKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (!allRings.length) return;
    const curIdx = selectedRingId != null ? Math.max(0, allRings.indexOf(selectedRingId)) : 0;
    const step = e.shiftKey ? 10 : 1;
    let nextIdx = curIdx;
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
      e.preventDefault();
      nextIdx = Math.min(allRings.length - 1, curIdx + step);
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
      e.preventDefault();
      nextIdx = Math.max(0, curIdx - step);
    } else if (e.key === 'Home') {
      e.preventDefault();
      nextIdx = 0;
    } else if (e.key === 'End') {
      e.preventDefault();
      nextIdx = allRings.length - 1;
    } else {
      return;
    }
    onFocusRing(allRings[nextIdx]);
  };

  const focusRingFromClientX = (el: HTMLDivElement, clientX: number) => {
    if (!allRings.length) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return;
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    const idx = Math.min(allRings.length - 1, Math.floor(ratio * allRings.length));
    onFocusRing(allRings[idx]);
  };

  const handleViewTablistKeyDown = (
    e: React.KeyboardEvent<HTMLDivElement>,
    tabRefMap: React.MutableRefObject<Record<string, HTMLButtonElement | null>>
  ) => {
    const ids = VIEW_MODE_TABS.map((t) => t.id);
    const curIdx = Math.max(0, ids.indexOf(viewMode));
    let nextIdx = curIdx;
    if (e.key === 'ArrowRight') nextIdx = (curIdx + 1) % ids.length;
    else if (e.key === 'ArrowLeft') nextIdx = (curIdx - 1 + ids.length) % ids.length;
    else if (e.key === 'Home') nextIdx = 0;
    else if (e.key === 'End') nextIdx = ids.length - 1;
    else return;
    e.preventDefault();
    onChangeViewMode(ids[nextIdx]);
    tabRefMap.current[ids[nextIdx]]?.focus();
  };

  const selectedRingGrade = useMemo(() => {
    if (selectedRingId == null) return 0;
    const rr = ringResults.find((r) => r.ring_id === selectedRingId);
    if (rr) return rr.thir;
    const lg = liveRingGrades.find((l) => l.ring_id === selectedRingId);
    return lg?.thir ?? 0;
  }, [liveRingGrades, ringResults, selectedRingId]);

  const pendingFirst = pendingVisionItems[0] ?? null;
  const defectsToShow = selectedRingResult?.defects ?? [];

  const copulaLevelNum = parseRomanOrNumGrade(resultBundle?.cross_methods?.cloud_copula?.level);
  const copulaColor = copulaLevelNum > 0 ? GRADE_COLORS[copulaLevelNum]?.main ?? '#64748B' : '#64748B';

  const bundleRedlineHits = resultBundle?.redline_hits ?? redlineHits;
  const selectedRingRedlines = selectedRingResult?.redlines ?? [];
  const activeRedlines = selectedRingRedlines.length > 0 ? selectedRingRedlines : bundleRedlineHits;
  const redlineTriggered =
    (resultBundle?.redline_triggered ?? false) || activeRedlines.length > 0;
  const redlineLabelByCode = new Map<string, string>(
    REDLINE_OPTIONS.map((o) => [o.code, o.label] as [string, string])
  );
  const maintenance510 = resultBundle?.measures?.maintenance_510;
  const maintenance510Text =
    maintenance510 && (maintenance510.action || maintenance510.timing)
      ? [maintenance510.action, maintenance510.timing].filter(Boolean).join('，')
      : '';

  return (
    <main className="mx-auto w-full max-w-[1360px] px-4 py-4 sm:px-6">
      {/* 1. 顶部紧凑结论条（唯一 <h1> + 内联三体系读数胶囊 + 回放倍速） */}
      <section className="tc-enter-frame flex flex-wrap items-end justify-between gap-3 pb-3.5">
        <div className="min-w-0">
          <h1 className="text-[24px] font-extrabold leading-tight tracking-tight text-[#0F172A] tabular-nums sm:text-[32px]">
            {headline}
          </h1>
          <p className="mt-1 text-[14px] text-[#475569] tabular-nums">{subline}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {resultBundle && (
            <div
              aria-label="全段三体系总评"
              className="inline-flex flex-wrap items-center gap-2.5 rounded-[10px] border border-[#E2E8F0] bg-white px-3 py-1.5 text-[13px] tabular-nums"
            >
              <span className="inline-flex items-center gap-1">
                <span className="font-semibold text-[#526075]">国标</span>
                <strong className="mono text-[14px]" style={{ color: gradeMeta?.main ?? '#0F172A' }}>
                  {intervalLevel ?? '-'} 级
                </strong>
              </span>
              <span className="h-3.5 w-px bg-[#E2E8F0]" aria-hidden="true" />
              <span className="inline-flex items-center gap-1">
                <span className="font-semibold text-[#526075]">TSI</span>
                <strong className="mono text-[14px] text-[#0F172A]">
                  {resultBundle.cross_methods?.tsi?.tsi ?? '-'}
                </strong>
              </span>
              <span className="h-3.5 w-px bg-[#E2E8F0]" aria-hidden="true" />
              <span className="inline-flex items-center gap-1">
                <span className="font-semibold text-[#526075]">云-Copula</span>
                <strong className="mono text-[14px]" style={{ color: copulaColor }}>
                  {resultBundle.cross_methods?.cloud_copula?.level ?? '-'}
                </strong>
              </span>
            </div>
          )}

          {activeRunId && (resultBundle || isReplaying) && (
            <div
              className="inline-flex items-center gap-1 rounded-[10px] border border-[#E2E8F0] bg-white px-2 py-1"
              role="group"
              aria-label="回放倍速控制"
            >
              <span className="px-1 text-[13px] font-semibold text-[#526075]">倍速</span>
              {REPLAY_SPEED_OPTIONS.map((sp) => (
                <button
                  key={sp.id}
                  type="button"
                  aria-pressed={replaySpeed === sp.id}
                  onClick={() => {
                    onChangeReplaySpeed(sp.id);
                    if (isReplaying || sp.id === 'instant') {
                      onStartReplay(sp.id);
                    }
                  }}
                  className={`press-btn min-h-[28px] rounded-[6px] px-2 text-[13px] font-semibold ${
                    replaySpeed === sp.id
                      ? 'bg-[#0F172A] text-white'
                      : 'text-[#475569] hover:bg-[#F1F5F9] hover:text-[#0F172A]'
                  }`}
                >
                  {sp.label}
                </button>
              ))}
            </div>
          )}

          {/* 明确快捷出口：重新诊断 / 退出返回上传 / 运行中终止并退出 */}
          {isRunning ? (
            <Button size="sm" variant="secondary" onClick={onNewDiagnosis}>
              <LogOut className="h-3.5 w-3.5" />
              <span>终止并退出</span>
            </Button>
          ) : runStatus === 'FAILED' || runStatus === 'CANCELLED' ? (
            <>
              <Button size="sm" variant="primary" onClick={onRetryRun}>
                <RefreshCw className="h-3.5 w-3.5" />
                <span>重新诊断</span>
              </Button>
              <Button size="sm" variant="secondary" onClick={onNewDiagnosis}>
                <LogOut className="h-3.5 w-3.5" />
                <span>退出返回上传</span>
              </Button>
            </>
          ) : (
            <>
              <Button size="sm" variant="secondary" onClick={onRetryRun}>
                <RefreshCw className="h-3.5 w-3.5" />
                <span>重新诊断</span>
              </Button>
              <Button size="sm" variant="secondary" onClick={onNewDiagnosis}>
                <LogOut className="h-3.5 w-3.5" />
                <span>退出返回上传</span>
              </Button>
            </>
          )}
        </div>
      </section>

      {/* 2. 主工作区：视觉复核展开态 OR 非对称 12 列专业驾驶舱（左 8 列顶左 3D + 4 步多智能体协作条；右 4 列吸顶单环详查） */}
      {showVisionWorkspace ? (
        <VisionReviewBox
          items={visionItems}
          selectedPhotoId={selectedPhotoId}
          runStatus={runStatus}
          onSelectPhoto={onSelectPhoto}
          onBackTo3D={() => onSetShowVisionWorkspace(false)}
          onSubmitDecision={onConfirmPhotoDecision}
        />
      ) : (
        <div className="space-y-5">
          <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
            {/* 左主栏（8 列）：左上角 3D 停泊主视口 */}
            <div className="flex min-w-0 flex-col gap-4 lg:col-span-8">
            {/* 2A. 左上角 3D / 2D 主视口卡 */}
            <section
              aria-label="三维隧道与二维展开视口"
              className="tc-enter-frame overflow-hidden rounded-[14px] border border-[#E2E8F0] bg-white p-3.5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]"
            >
              {/* 顶部极简控制条：视图切换 + 复位/全屏（统一冷白工程测绘风格） */}
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <div
                    className="inline-flex rounded-[8px] border border-[#E2E8F0] bg-[#F8FAFC] p-0.5"
                    role="tablist"
                    aria-label="视图模式"
                    onKeyDown={(e) => handleViewTablistKeyDown(e, viewTabRefs)}
                  >
                    {VIEW_MODE_TABS.map((m) => (
                      <button
                        key={m.id}
                        ref={(el) => {
                          viewTabRefs.current[m.id] = el;
                        }}
                        type="button"
                        role="tab"
                        id={`wb-view-tab-${m.id}`}
                        aria-selected={viewMode === m.id}
                        aria-controls="wb-view-panel"
                        tabIndex={viewMode === m.id ? 0 : -1}
                        onClick={() => onChangeViewMode(m.id)}
                        className={`press-btn min-h-[34px] rounded-[7px] px-2.5 text-[13px] font-semibold sm:min-h-[30px] ${
                          viewMode === m.id
                            ? 'bg-[#0F172A] text-white'
                            : 'text-[#475569] hover:text-[#0F172A]'
                        }`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                  <span className="mono hidden text-[13px] text-[#526075] sm:inline">
                    第 {ringMin}~{ringMax} 环
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {viewMode !== 'unfold2d' && (
                    <Button size="sm" variant="secondary" onClick={onResetCamera} title="重置三维视角">
                      <RotateCcw className="h-3.5 w-3.5" />
                      <span>复位</span>
                    </Button>
                  )}

                  <Button size="sm" variant="secondary" onClick={() => onToggleFullscreen3D(true)}>
                    <Maximize2 className="h-3.5 w-3.5" />
                    <span>全屏</span>
                  </Button>
                </div>
              </div>

              {/* 3D 共享实例停泊槽位 OR 二维展开画布 */}
              <div
                id="wb-view-panel"
                role="tabpanel"
                aria-labelledby={`wb-view-tab-${viewMode}`}
                tabIndex={-1}
                className={`relative h-[360px] overflow-hidden rounded-[12px] border border-[#CBD5E1] lg:h-[404px] ${
                  viewMode === 'unfold2d' ? 'bg-white' : 'tc-drafting-bg'
                }`}
              >
                {viewMode !== 'unfold2d' && !webglUnavailable && (
                  <div
                    ref={workbenchViewportSlotRef}
                    data-testid="workbench-3d-slot"
                    className="h-full w-full"
                    aria-label="三维盾构隧道停泊视口"
                  />
                )}

                {viewMode !== 'unfold2d' && webglUnavailable && (
                  <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center">
                    <p className="text-[15px] font-semibold text-[#0F172A]">
                      当前设备暂不支持三维渲染，已自动提供二维展开图
                    </p>
                    <Button variant="primary" onClick={() => onChangeViewMode('unfold2d')}>
                      切换至二维展开图
                    </Button>
                  </div>
                )}

                {!fullscreen3D && viewMode === 'unfold2d' && (
                  <UnfoldCanvas2D
                    allRings={allRings}
                    ringResults={ringResults}
                    liveRingGrades={liveRingGrades}
                    countermeasureSections={countermeasureSections}
                    filterGrade={filterGrade}
                    selectedRingId={selectedRingId}
                    onSelectRing={(rid) => onFocusRing(rid)}
                    idPrefix="unfold"
                  />
                )}
              </div>

              {/* 底部紧凑筛选条：长隧道热力滑块 + 等级筛选（含 1-2 级）+ 环号跳转 */}
              <div className="mt-2.5 flex flex-col gap-2">
                {isLongTunnel && (
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="shrink-0 text-[13px] font-semibold text-[#475569]">全线定位</span>
                    <div
                      role="slider"
                      tabIndex={0}
                      aria-label="长隧道环号真实等级定位条"
                      aria-valuemin={ringMin}
                      aria-valuemax={ringMax}
                      aria-valuenow={selectedRingId ?? ringMin}
                      aria-valuetext={`第 ${selectedRingId ?? ringMin} 环，${
                        selectedRingGrade > 0 ? `${selectedRingGrade} 级` : '未评定'
                      }`}
                      onKeyDown={handleHeatmapKeyDown}
                      onPointerDown={(e) => {
                        heatmapDraggingRef.current = true;
                        e.currentTarget.setPointerCapture(e.pointerId);
                        focusRingFromClientX(e.currentTarget, e.clientX);
                      }}
                      onPointerMove={(e) => {
                        if (!heatmapDraggingRef.current) return;
                        focusRingFromClientX(e.currentTarget, e.clientX);
                      }}
                      onPointerUp={(e) => {
                        heatmapDraggingRef.current = false;
                        try {
                          e.currentTarget.releasePointerCapture(e.pointerId);
                        } catch {
                          // ignore
                        }
                      }}
                      className="relative flex h-6 min-w-[200px] flex-1 cursor-pointer overflow-hidden rounded-[6px] border border-[#CBD5E1] bg-[#E2E8F0]"
                    >
                      {heatmapSegments.map((seg, idx) => (
                        <span
                          key={idx}
                          className="h-full flex-1"
                          style={{ backgroundColor: seg.color }}
                          title={`第 ${seg.startRing}~${seg.endRing} 环 · ${seg.grade > 0 ? `最高 ${seg.grade} 级` : '未评定'}`}
                        />
                      ))}
                      {selectedRingId != null && ringMax > ringMin && (
                        <div
                          className="pointer-events-none absolute bottom-0.5 top-0.5 w-6 -translate-x-1/2 rounded-[4px] border-2 border-white bg-[#0F172A]/25"
                          style={{
                            left: `${Math.max(3, Math.min(97, ((selectedRingId - ringMin) / (ringMax - ringMin)) * 100))}%`,
                          }}
                        />
                      )}
                    </div>
                    <span className="mono shrink-0 text-[13px] font-semibold text-[#475569]">
                      第 {selectedRingId ?? ringMin} 环
                    </span>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1" role="group" aria-label="按病害等级筛选">
                    {GRADE_FILTERS.map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        aria-pressed={filterGrade === f.id}
                        onClick={() => onChangeFilterGrade(f.id)}
                        className={`press-btn min-h-[32px] rounded-[7px] border px-2.5 text-[13px] font-semibold ${
                          filterGrade === f.id
                            ? 'border-[#2563EB] bg-[#EFF6FF] text-[#1D4ED8]'
                            : 'border-[#E2E8F0] bg-[#F8FAFC] text-[#475569] hover:text-[#0F172A]'
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                    {viewMode !== 'unfold2d' && (
                      <button
                        type="button"
                        aria-pressed={showCvBoxes}
                        onClick={onToggleCvBoxes}
                        className={`press-btn ml-1 min-h-[32px] rounded-[7px] border px-2.5 text-[13px] font-semibold ${
                          showCvBoxes
                            ? 'border-[#CBD5E1] bg-white text-[#0F172A]'
                            : 'border-[#E2E8F0] bg-[#F8FAFC] text-[#526075]'
                        }`}
                      >
                        {showCvBoxes ? '标框：开' : '标框：关'}
                      </button>
                    )}
                  </div>

                  <form
                    onSubmit={handleRingJumpSubmit}
                    noValidate
                    className="flex items-center gap-1.5"
                  >
                    <label htmlFor="wb-ring-jump" className="text-[13px] font-semibold text-[#475569]">
                      环号
                    </label>
                    <input
                      ref={ringJumpInputRef}
                      id="wb-ring-jump"
                      type="number"
                      min={ringMin}
                      max={ringMax}
                      value={ringInput}
                      onChange={(e) => {
                        setRingInput(e.target.value);
                        setRingJumpError(null);
                      }}
                      placeholder={`${ringMin}-${ringMax}`}
                      aria-invalid={ringJumpError ? true : undefined}
                      aria-describedby={ringJumpError ? 'wb-ring-jump-error' : undefined}
                      className="mono h-8 w-20 rounded-[7px] border border-[#CBD5E1] bg-white px-2 text-[13.5px] text-[#0F172A]"
                    />
                    <Button size="sm" type="submit">
                      定位
                    </Button>
                    {ringJumpError && (
                      <span
                        id="wb-ring-jump-error"
                        role="alert"
                        className="text-[13px] font-semibold text-[#B91C1C]"
                      >
                        {ringJumpError}
                      </span>
                    )}
                  </form>
                </div>
              </div>
            </section>
          </div>

          {/* 右侧吸顶单环详查栏（4 列，100% 专注当前选中环） */}
          <aside
            aria-label="当前选中环病害详情"
            className="tc-enter-right flex min-w-0 flex-col rounded-[14px] border border-[#E2E8F0] bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)] lg:sticky lg:top-[72px] lg:col-span-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3.5 border-b border-[#E2E8F0]">
              <h2 className="text-[17px] font-bold text-[#0F172A] tabular-nums">
                {pendingFirst
                  ? '待你确认现场照片'
                  : !resultBundle
                    ? isRunning
                      ? '正在逐环计算与核对'
                      : '当前诊断状态'
                    : selectedRingResult
                      ? `第 ${selectedRingResult.ring_id} 环病害详情`
                      : '单环病害详情'}
              </h2>

              {selectedRingResult && !pendingFirst && (
                <Badge
                  tone={
                    selectedRingResult.thir >= 5
                      ? 'red'
                      : selectedRingResult.thir === 4
                        ? 'orange'
                        : selectedRingResult.thir === 3
                          ? 'amber'
                          : 'green'
                  }
                >
                  {selectedRingResult.thir} 级
                </Badge>
              )}
            </div>

            <div className="mt-4 flex flex-col gap-3.5">
              {visionItems.length > 0 && !pendingFirst && (
                <button
                  type="button"
                  onClick={() => {
                    if (!selectedPhotoId && visionItems[0]) onSelectPhoto(visionItems[0].photo_id);
                    onSetShowVisionWorkspace(true);
                  }}
                  className="press-btn inline-flex min-h-[36px] items-center justify-center gap-1.5 rounded-[8px] border border-[#BFDBFE] bg-[#EFF6FF] px-3 text-[13.5px] font-semibold text-[#1D4ED8] hover:bg-[#DBEAFE]"
                >
                  <ImageIcon className="h-4 w-4" />
                  <span className="tabular-nums">查看现场照片记录（{visionItems.length} 张）</span>
                </button>
              )}

              {pendingFirst ? (
                <div className="flex flex-col gap-3">
                  <div className="overflow-hidden rounded-[10px] border border-[#CBD5E1] bg-[#131B29]">
                    <img
                      src={pendingFirst.annotated_url || pendingFirst.raw_url}
                      alt={`第 ${pendingFirst.ring_id} 环待确认病害照片`}
                      className="h-[168px] w-full bg-[#131B29] object-contain"
                    />
                  </div>
                  <p className="text-[14px] leading-relaxed text-[#334155] tabular-nums">
                    <strong className="text-[#0F172A]">
                      第 {pendingFirst.ring_id} 环 ·{' '}
                      {DEFECT_TYPE_LABELS[pendingFirst.defect_type] || pendingFirst.defect_type}
                    </strong>
                    ，视觉把握度 {Math.round((pendingFirst.confidence || 0) * 100)}%，需工程师核实后继续出报告。
                  </p>
                  <Button
                    variant="primary"
                    size="lg"
                    className="w-full"
                    onClick={() => {
                      onSelectPhoto(pendingFirst.photo_id);
                      onSetShowVisionWorkspace(true);
                    }}
                  >
                    <span>立即去确认照片（{pendingVisionItems.length} 张）</span>
                    <ArrowRight className="h-4 w-4" />
                  </Button>
                </div>
              ) : !resultBundle ? (
                <div className="flex flex-col gap-3">
                  <div
                    className={`rounded-[10px] p-4 text-[14px] leading-relaxed ${
                      runStatus === 'FAILED'
                        ? 'border border-[#FECACA] bg-[#FEF2F2] text-[#991B1B]'
                        : 'bg-[#F8FAFC] text-[#334155]'
                    }`}
                  >
                    {runStatus === 'FAILED'
                      ? failReason || '本次诊断未通过独立核对已主动停下，绝不输出错误结论。'
                      : runStatus === 'CANCELLED'
                        ? '本次诊断已手动终止，可随时重新发起。'
                        : '多智能体正在逐环解析台账、生成计算程序并执行独立核对。'}
                  </div>

                  {(runStatus === 'FAILED' || runStatus === 'CANCELLED') && (
                    <div className="flex flex-col gap-2">
                      <Button variant="primary" size="md" className="w-full" onClick={onRetryRun}>
                        <RefreshCw className="h-4 w-4" />
                        <span>重新诊断（当前测试集）</span>
                      </Button>
                      <Button variant="secondary" size="md" className="w-full" onClick={onNewDiagnosis}>
                        <LogOut className="h-4 w-4" />
                        <span>退出并返回上传页</span>
                      </Button>
                    </div>
                  )}
                </div>
              ) : selectedRingResult ? (
                <>
                  {/* 本环公式拆解 */}
                  <div className="rounded-[10px] bg-[#F8FAFC] p-3.5">
                    <div className="flex items-center justify-between text-[13px] font-semibold text-[#475569]">
                      <span>国标定级公式拆解</span>
                      <span className="tabular-nums">共 {defectsToShow.length} 项病害</span>
                    </div>
                    <p className="mono mt-1.5 text-[13px] leading-relaxed text-[#0F172A]">
                      {formatFormulaPlain(selectedRingResult.formula)}
                    </p>
                  </div>

                  {/* 安全红线与养护策略 */}
                  <div
                    className={`rounded-[10px] border px-3.5 py-2.5 ${
                      redlineTriggered
                        ? 'border-[#FECACA] bg-[#FEF2F2]'
                        : 'border-[#A7F3D0] bg-[#ECFDF5]'
                    }`}
                  >
                    <div
                      className={`text-[13px] font-bold ${
                        redlineTriggered ? 'text-[#B91C1C]' : 'text-[#047857]'
                      }`}
                    >
                      安全红线核查（国标 5.0.12）
                    </div>
                    {redlineTriggered && activeRedlines.length > 0 ? (
                      <ul className="mt-1 space-y-1">
                        {activeRedlines.slice(0, 3).map((hit, idx) => (
                          <li
                            key={`${hit.ring_id}-${hit.block_id}-${hit.code}-${idx}`}
                            className="text-[13px] leading-snug text-[#991B1B] tabular-nums"
                          >
                            <strong>{hit.code}</strong>{' '}
                            {redlineLabelByCode.get(hit.code) ?? sanitizeEngineeringText(hit.desc)}（第 {hit.ring_id} 环 {hit.block_id} 块）
                          </li>
                        ))}
                      </ul>
                    ) : redlineTriggered ? (
                      <p className="mt-1 text-[13px] font-semibold text-[#991B1B]">
                        已触发结构安全红线强制升级规则
                      </p>
                    ) : (
                      <p className="mt-1 text-[13px] font-semibold text-[#047857]">
                        未触发六类结构安全红线
                      </p>
                    )}
                    {maintenance510Text && (
                      <p className="mt-1.5 border-t border-black/5 pt-1.5 text-[13px] leading-snug text-[#334155]">
                        养护对策：{sanitizeEngineeringText(maintenance510Text)}
                      </p>
                    )}
                  </div>

                  {/* 本环病害明细滚动列表 */}
                  <div>
                    <div className="mb-1.5 text-[13px] font-bold text-[#475569]">本环病害明细</div>
                    {defectsToShow.length === 0 ? (
                      <p className="rounded-[8px] bg-[#F8FAFC] px-3 py-2.5 text-[13.5px] text-[#475569]">
                        第 {selectedRingResult.ring_id} 环未发现超限病害。
                      </p>
                    ) : (
                      <div className="scroller max-h-[240px] space-y-1.5 overflow-y-auto pr-0.5">
                        {defectsToShow.map((d, idx) => (
                          <div
                            key={`${d.block_id}-${idx}`}
                            className="flex items-center justify-between gap-2 rounded-[8px] bg-[#F8FAFC] px-3 py-2 text-[13.5px]"
                          >
                            <span className="min-w-0 truncate text-[#0F172A] tabular-nums">
                              <strong>{d.block_id} 块</strong> ·{' '}
                              {DEFECT_TYPE_LABELS[d.defect_type] || d.defect_type} ·{' '}
                              {sanitizeEngineeringText(d.detail)}
                            </span>
                            <Badge
                              tone={
                                d.grade >= 5
                                  ? 'red'
                                  : d.grade === 4
                                    ? 'orange'
                                    : d.grade === 3
                                      ? 'amber'
                                      : 'green'
                              }
                            >
                              {d.grade} 级
                            </Badge>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* 核心直达 CTA：单环条文与源码四级溯源 */}
                  <Button
                    variant="primary"
                    className="w-full justify-between"
                    onClick={() => onOpenRingTrace(selectedRingResult.ring_id)}
                  >
                    <span className="inline-flex items-center gap-2">
                      <FileSearch className="h-4 w-4" />
                      <span>查看本环条文与源码溯源</span>
                    </span>
                    <ArrowRight className="h-4 w-4" />
                  </Button>
                </>
              ) : (
                <p className="text-[14px] text-[#475569]">
                  点击左侧三维隧道或二维展开图中的任意管片环，即可查看该环的详细病害与条文溯源。
                </p>
              )}

              {/* 底部快捷动作区：返回上传新测试集 + 脱机复算包 */}
              {!(runStatus === 'FAILED' || runStatus === 'CANCELLED') && (
                <div className="mt-1 flex flex-wrap items-center gap-2 border-t border-[#E2E8F0] pt-3.5">
                  <Button size="sm" variant="secondary" onClick={onNewDiagnosis} className="flex-1">
                    <Plus className="h-3.5 w-3.5" />
                    <span>返回上传新测试集</span>
                  </Button>
                  {activeRunId && resultBundle && (
                    <a
                      href={getArtifactDownloadUrl(activeRunId, 'offline_bundle.zip')}
                      download="offline_bundle.zip"
                      className="press-btn inline-flex min-h-[34px] items-center justify-center gap-1.5 rounded-[8px] border border-[#CBD5E1] bg-white px-3 text-[13px] font-semibold text-[#0F172A] hover:bg-[#F8FAFC]"
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>脱机包</span>
                    </a>
                  )}
                </div>
              )}
            </div>
          </aside>
          </div>

          {/* 方案 A · 12 列通栏多智能体实时协作剧场 */}
          <AgentCollabTheater
            activeRunId={activeRunId}
            runStatus={runStatus}
            isRunning={isRunning}
            isReplaying={isReplaying}
            replaySpeed={replaySpeed}
            rounds={rounds}
            ringCount={ringCount}
            events={events}
            resultBundle={resultBundle}
            diffData={diffData}
            llmCalls={llmCalls}
            verifyConsistentCount={verifyConsistentCount}
            pendingVisionItems={pendingVisionItems}
            onStartReplay={onStartReplay}
            onOpenDiff={onOpenDiff}
          />
        </div>
      )}

      {/* 全屏三维/二维原生 <dialog> 检视层 */}
      <dialog
        ref={fullscreenDialogRef}
        aria-label="全屏三维隧道检视"
        className="tc-fullscreen-dialog"
      >
        {fullscreen3D && (
          <>
            <div className="flex min-h-[56px] flex-wrap items-center justify-between gap-3 border-b border-white/10 bg-[#131B29] px-4 py-2 text-white sm:px-6">
              <span className="min-w-0 truncate text-[15px] font-bold sm:text-[16px]">
                全屏检视 · {dataset?.name}（第 {ringMin}~{ringMax} 环）
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <div
                  role="tablist"
                  aria-label="全屏视图模式"
                  onKeyDown={(e) => handleViewTablistKeyDown(e, fsViewTabRefs)}
                  className="inline-flex rounded-[8px] border border-white/15 bg-white/5 p-0.5"
                >
                  {VIEW_MODE_TABS.map((m) => (
                    <button
                      key={m.id}
                      ref={(el) => {
                        fsViewTabRefs.current[m.id] = el;
                      }}
                      type="button"
                      role="tab"
                      aria-selected={viewMode === m.id}
                      tabIndex={viewMode === m.id ? 0 : -1}
                      onClick={() => onChangeViewMode(m.id)}
                      className={`press-btn min-h-[34px] rounded-[6px] border px-2.5 text-[13px] font-semibold ${
                        viewMode === m.id
                          ? 'border-white/30 bg-white/20 text-white'
                          : 'border-transparent text-[#CBD5E1] hover:text-white'
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
                {viewMode !== 'unfold2d' && (
                  <Button size="sm" variant="secondary" onClick={onResetCamera}>
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>复位视角</span>
                  </Button>
                )}
                <Button size="sm" variant="primary" onClick={requestCloseFullscreen}>
                  <Minimize2 className="h-3.5 w-3.5" />
                  <span>退出全屏（Esc）</span>
                </Button>
              </div>
            </div>
            <div
              className={`relative min-h-0 flex-1 ${
                viewMode === 'unfold2d' ? 'bg-white' : 'tc-drafting-bg'
              }`}
            >
              {viewMode === 'unfold2d' ? (
                <UnfoldCanvas2D
                  allRings={allRings}
                  ringResults={ringResults}
                  liveRingGrades={liveRingGrades}
                  countermeasureSections={countermeasureSections}
                  filterGrade={filterGrade}
                  selectedRingId={selectedRingId}
                  onSelectRing={(rid) => onFocusRing(rid)}
                  idPrefix="unfold-fs"
                />
              ) : webglUnavailable ? (
                <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center text-white">
                  <p className="text-[15px] font-semibold">当前设备暂不支持三维渲染，请切换为二维展开图</p>
                  <Button variant="primary" onClick={() => onChangeViewMode('unfold2d')}>
                    切换至二维展开图
                  </Button>
                </div>
              ) : (
                <TunnelCanvas3D
                  allRings={allRings}
                  ringResults={ringResults}
                  liveRingGrades={liveRingGrades}
                  anomalyRings={anomalyRings}
                  redlineHits={redlineHits}
                  countermeasureSections={countermeasureSections}
                  visionItems={visionItems}
                  viewMode={viewMode}
                  surfaceTheme="light"
                  landingMode={false}
                  showCvBoxes={showCvBoxes}
                  filterGrade={filterGrade}
                  selectedRingId={selectedRingId}
                  isEntryView={false}
                  inspectorCollapsed={true}
                  resetCameraNonce={resetCameraNonce}
                  focusRingNonce={focusRingNonce}
                  visible={true}
                  onSelectRing={(rid) => onFocusRing(rid)}
                  onSelectCvBox={(rid, photoId) => {
                    onFocusRing(rid);
                    if (photoId) {
                      requestCloseFullscreen();
                      onSelectPhoto(photoId);
                      onSetShowVisionWorkspace(true);
                    }
                  }}
                  onWebGLUnavailable={onWebglUnavailable}
                />
              )}
            </div>
          </>
        )}
      </dialog>
    </main>
  );
};
