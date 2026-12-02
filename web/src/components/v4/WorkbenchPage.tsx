import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Download,
  Image as ImageIcon,
  Maximize2,
  Minimize2,
  Plus,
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
  RingEvalResult,
  RunSummary,
  SseEventEnvelope,
  ViewMode,
  VisionEvidence,
} from '../../types';
import { TunnelCanvas3D } from '../TunnelCanvas3D';
import { UnfoldCanvas2D } from '../UnfoldCanvas2D';
import { Badge, Button } from '../ui/Primitives';
import { sanitizeEngineeringText } from '../../utils/sanitizeText';
import { MultiAgentCard } from './MultiAgentCard';
import { VisionReviewBox, type VisionReviewBoxProps } from './VisionReviewBox';

export interface WorkbenchPageProps {
  dataset: DatasetSummary | null;
  availablePreset: RunSummary | null;
  activeRunId: string | null;
  runStatus: string;
  isRunning: boolean;
  isArchivedPreview: boolean;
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
  onLoadPresetRun: (runId: string) => void;
  onStartReplay: () => void;
  onOpenDiff: () => void;
  onGoReport: () => void;
  onNewDiagnosis: () => void;
}

const VIEW_MODE_TABS: Array<{ id: ViewMode; label: string }> = [
  { id: 'hybrid', label: '点云混合' },
  { id: 'solid', label: '剖切模型' },
  { id: 'unfold2d', label: '二维展开' },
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
  return formula
    .replace(/短路强制\s*THIR\s*=\s*(\d)/g, '按国标直接评定为 $1 级')
    .replace(/THIR\s*=/g, '单环综合分 =')
    .replace(/tmax\s*=\s*(\d)/g, '最高单病害 $1 级')
    .replace(/->/g, '→');
}

export const WorkbenchPage: React.FC<WorkbenchPageProps> = ({
  dataset,
  availablePreset,
  activeRunId,
  runStatus,
  isRunning,
  isArchivedPreview,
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
  onLoadPresetRun,
  onStartReplay,
  onOpenDiff,
  onGoReport,
  onNewDiagnosis,
}) => {
  const [ringInput, setRingInput] = useState<string>('');
  const [ringJumpError, setRingJumpError] = useState<string | null>(null);
  const [windowRange, setWindowRange] = useState<[number, number] | null>(null);
  const [showAllDefects, setShowAllDefects] = useState<boolean>(false);
  const heatmapDraggingRef = useRef<boolean>(false);
  const fullscreenDialogRef = useRef<HTMLDivElement | null>(null);
  const viewTabRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  // 切换选中环时重置展开态、清掉旧跳转错误，并让环号输入框跟随当前环
  useEffect(() => {
    setShowAllDefects(false);
    setRingJumpError(null);
    setRingInput(selectedRingId != null ? String(selectedRingId) : '');
  }, [selectedRingId]);

  // 切换算例时重置长隧道三维滑动视窗
  useEffect(() => {
    setWindowRange(null);
  }, [dataset?.dataset_id]);

  // 全屏检视：Esc 退出、锁定背景滚动、打开时焦点移入容器、关闭后焦点回到触发按钮
  useEffect(() => {
    if (!fullscreen3D) return;
    const prevOverflow = document.body.style.overflow;
    const triggerEl = document.activeElement as HTMLElement | null;
    document.body.style.overflow = 'hidden';
    fullscreenDialogRef.current?.focus();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onToggleFullscreen3D(false);
        return;
      }
      if (e.key === 'Tab') {
        const container = fullscreenDialogRef.current;
        if (!container) return;
        const focusables = Array.from(
          container.querySelectorAll<HTMLElement>(
            'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
          )
        );
        if (focusables.length === 0) {
          e.preventDefault();
          container.focus();
          return;
        }
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        const active = document.activeElement;
        if (e.shiftKey && (active === first || !container.contains(active))) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && (active === last || !container.contains(active))) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
      if (triggerEl && document.contains(triggerEl)) triggerEl.focus();
    };
  }, [fullscreen3D, onToggleFullscreen3D]);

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

  // 基于真实各环等级构建长隧道热力分段（彻底消除静态假红段）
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
      return `本次共上传 ${visionItems.length} 张照片（已自动通过 ${autoCount} 张，${pendingVisionItems.length || 1} 张需工程师核实），确认后多智能体自动继续计算。`;
    }
    if (isRunning) {
      return `正在处理第 ${ringMin}~${ringMax} 环（共 ${ringCount} 环），可随时点击右上角终止运行。`;
    }
    if (resultBundle) {
      const retryNote = rounds > 1 ? ` · 含 ${rounds - 1} 次自动查错重算` : '';
      const verifyNote =
        verifyConsistentCount > 0 ? `（${verifyConsistentCount} 项指标一致）` : '（全部指标核对一致）';
      return `全段 ${ringCount} 环已完成独立核对${verifyNote}${retryNote}`;
    }
    return `共 ${ringCount} 环（第 ${ringMin}~${ringMax} 环） · 可直接发起评估，或先挂载现场病害照片。`;
  }, [
    failReason,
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
      setRingJumpError(`请输入 ${ringMin} 至 ${ringMax} 之间的环号`);
      return;
    }
    const num = Number(raw);
    if (Number.isNaN(num) || num < ringMin || num > ringMax) {
      setRingJumpError(`环号需在 ${ringMin} 至 ${ringMax} 之间`);
      return;
    }
    if (!allRings.includes(num)) {
      setRingJumpError(`未找到第 ${raw} 环，环号需在 ${ringMin} 至 ${ringMax} 之间`);
      return;
    }
    setRingJumpError(null);
    onFocusRing(num);
  };

  const handleRingInputChange = (value: string) => {
    setRingInput(value);
    const raw = value.trim();
    if (!raw) {
      setRingJumpError(null);
      return;
    }
    const num = Number(raw);
    if (Number.isNaN(num) || num < ringMin || num > ringMax) {
      setRingJumpError(`环号需在 ${ringMin} 至 ${ringMax} 之间`);
    } else {
      setRingJumpError(null);
    }
  };

  const focusRingFromClientX = (el: HTMLDivElement, clientX: number) => {
    if (!allRings.length) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return;
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    const idx = Math.min(allRings.length - 1, Math.floor(ratio * allRings.length));
    onFocusRing(allRings[idx]);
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
    } else if (e.key === 'PageUp') {
      e.preventDefault();
      nextIdx = Math.min(allRings.length - 1, curIdx + 10);
    } else if (e.key === 'PageDown') {
      e.preventDefault();
      nextIdx = Math.max(0, curIdx - 10);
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

  const handleViewTablistKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const ids = VIEW_MODE_TABS.map((t) => t.id);
    const curIdx = Math.max(0, ids.indexOf(viewMode));
    let nextIdx = curIdx;
    if (e.key === 'ArrowRight') {
      nextIdx = (curIdx + 1) % ids.length;
    } else if (e.key === 'ArrowLeft') {
      nextIdx = (curIdx - 1 + ids.length) % ids.length;
    } else if (e.key === 'Home') {
      nextIdx = 0;
    } else if (e.key === 'End') {
      nextIdx = ids.length - 1;
    } else {
      return;
    }
    e.preventDefault();
    onChangeViewMode(ids[nextIdx]);
    viewTabRefs.current[ids[nextIdx]]?.focus();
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
  const visibleDefects = showAllDefects ? defectsToShow : defectsToShow.slice(0, 4);

  const copulaLevelNum = parseRomanOrNumGrade(resultBundle?.cross_methods?.cloud_copula?.level);
  const copulaColor = copulaLevelNum > 0 ? GRADE_COLORS[copulaLevelNum]?.main ?? '#64748B' : '#64748B';

  const bundleRedlineHits = resultBundle?.redline_hits ?? redlineHits;
  const redlineTriggered =
    (resultBundle?.redline_triggered ?? false) || bundleRedlineHits.length > 0;
  const redlineLabelByCode = new Map<string, string>(
    REDLINE_OPTIONS.map((o) => [o.code, o.label] as [string, string])
  );
  const maintenance510 = resultBundle?.measures?.maintenance_510;
  const maintenance510Text =
    maintenance510 && (maintenance510.action || maintenance510.timing)
      ? [maintenance510.action, maintenance510.timing].filter(Boolean).join('，')
      : '';

  return (
    <main className="mx-auto w-full max-w-[1180px] px-4 py-6 sm:px-5">
      {/* 1. 顶部大结论区（全站唯一 <h1>） */}
      <section className="flex flex-wrap items-end justify-between gap-4 pb-5">
        <div className="min-w-0">
          <h1 className="text-[28px] font-extrabold leading-tight tracking-tight text-[#0F172A] sm:text-[32px]">
            盾构隧道健康诊断工作台
          </h1>
          <div className="mt-1.5 flex flex-wrap items-center gap-2.5">
            <span className="text-[17px] font-bold leading-snug text-[#0F172A] tabular-nums sm:text-[19px]">
              {headline}
            </span>
            {intervalLevel && gradeMeta && (
              <Badge
                tone={
                  intervalLevel >= 5
                    ? 'red'
                    : intervalLevel === 4
                      ? 'orange'
                      : intervalLevel === 3
                        ? 'amber'
                        : 'green'
                }
              >
                {gradeMeta.action}
              </Badge>
            )}
            <Badge
              tone={
                isRunning
                  ? 'accent'
                  : runStatus === 'FAILED'
                    ? 'red'
                    : runStatus === 'AWAITING_VISION_CONFIRM'
                      ? 'amber'
                      : isArchivedPreview
                        ? 'neutral'
                        : resultBundle
                          ? 'green'
                          : 'neutral'
              }
            >
              {isRunning
                ? statusMeta.label
                : runStatus === 'FAILED'
                  ? '已中断'
                  : runStatus === 'AWAITING_VISION_CONFIRM'
                    ? '等待确认照片'
                    : isArchivedPreview
                      ? '历史归档预览'
                      : resultBundle
                        ? '本次实时评估'
                        : '待启动'}
            </Badge>
          </div>
          <p className="mt-1.5 text-[15px] text-[#475569] tabular-nums">{subline}</p>
        </div>

        <div className="flex shrink-0 items-center gap-2.5">
          {availablePreset && !isRunning && !resultBundle && (
            <Button variant="primary" onClick={() => onLoadPresetRun(availablePreset.run_id)}>
              <span>一键载入已有评估归档</span>
              <ArrowRight className="h-4 w-4" />
            </Button>
          )}
          {resultBundle && !pendingFirst && (
            <Button variant="primary" onClick={onGoReport}>
              <span>打开完整评估报告</span>
              <ArrowRight className="h-4 w-4" />
            </Button>
          )}
        </div>
      </section>

      {/* 2. 正中央宽幅主视口 */}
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
        <section
          aria-label="三维隧道与二维展开视口"
          className="overflow-hidden rounded-[14px] border border-[#E2E8F0] bg-white p-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3">
            <div className="flex flex-wrap items-center gap-3">
              <h2 className="text-[16px] font-bold text-[#0F172A]">
                {viewMode === 'unfold2d' ? '管片环向二维展开图' : '三维激光点云与管片剖切视口'}
              </h2>
              <span className="mono text-[13.5px] text-[#475569]">
                第 {ringMin}~{ringMax} 环
                {viewMode !== 'unfold2d' && windowRange && isLongTunnel
                  ? `（当前三维视窗 ${windowRange[0]}~${windowRange[1]} 环）`
                  : ''}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div
                className="inline-flex rounded-[8px] border border-[#E2E8F0] bg-[#F8FAFC] p-0.5"
                role="tablist"
                aria-label="视图模式"
                onKeyDown={handleViewTablistKeyDown}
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
                    className={`press-btn min-h-[38px] rounded-[8px] px-3 text-[13.5px] font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB] sm:min-h-[32px] ${
                      viewMode === m.id
                        ? 'bg-[#0F172A] text-white'
                        : 'text-[#475569] hover:text-[#0F172A]'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>

              {viewMode !== 'unfold2d' && (
                <Button size="sm" variant="secondary" onClick={onResetCamera} title="重置三维视角">
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>复位</span>
                </Button>
              )}

              <Button
                size="sm"
                variant="secondary"
                onClick={() => onToggleFullscreen3D(true)}
              >
                <Maximize2 className="h-3.5 w-3.5" />
                <span>放大全屏</span>
              </Button>
            </div>
          </div>

          {/* 3D / 2D 视口画布区（全屏打开时不重复挂载 2D，杜绝重复 id） */}
          {viewMode !== 'unfold2d' && !webglUnavailable && (
            <p className="pb-2 text-[13.5px] font-semibold text-[#334155] tabular-nums">
              {topSection && topSection.grade >= 4
                ? `重点区段：第 ${topSection.start_ring}~${topSection.end_ring} 环（${topSection.grade} 级）`
                : `全段第 ${ringMin}~${ringMax} 环`}
            </p>
          )}
          <div
            id="wb-view-panel"
            role="tabpanel"
            aria-labelledby={`wb-view-tab-${viewMode}`}
            tabIndex={-1}
            className={`relative overflow-hidden rounded-[12px] border border-[#CBD5E1] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB] ${
              viewMode === 'unfold2d'
                ? 'h-[360px] bg-white lg:h-[480px]'
                : 'h-[360px] bg-[#131B29] lg:h-[480px]'
            }`}
          >
            {!fullscreen3D && !webglUnavailable && (
              <div className={viewMode === 'unfold2d' ? 'hidden' : 'h-full w-full'}>
                <TunnelCanvas3D
                  allRings={allRings}
                  ringResults={ringResults}
                  liveRingGrades={liveRingGrades}
                  anomalyRings={anomalyRings}
                  redlineHits={redlineHits}
                  countermeasureSections={countermeasureSections}
                  visionItems={visionItems}
                  viewMode={viewMode}
                  showCvBoxes={showCvBoxes}
                  filterGrade={filterGrade}
                  selectedRingId={selectedRingId}
                  isEntryView={false}
                  inspectorCollapsed={true}
                  resetCameraNonce={resetCameraNonce}
                  focusRingNonce={focusRingNonce}
                  visible={viewMode !== 'unfold2d' && !fullscreen3D}
                  onSelectRing={(rid) => onFocusRing(rid)}
                  onSelectCvBox={(rid, photoId) => {
                    onFocusRing(rid);
                    if (photoId) {
                      onSelectPhoto(photoId);
                      onSetShowVisionWorkspace(true);
                    }
                  }}
                  onWebGLUnavailable={onWebglUnavailable}
                  onWindowRangeChange={(s, e) => setWindowRange([s, e])}
                />
              </div>
            )}

            {viewMode !== 'unfold2d' && webglUnavailable && (
              <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center text-white">
                <p className="text-[15px] font-semibold">当前设备暂不支持三维渲染，已自动提供二维展开图</p>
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

            {viewMode !== 'unfold2d' && !webglUnavailable && (
              <div className="pointer-events-none absolute left-3.5 right-3.5 top-3 flex justify-end">
                <span className="hidden rounded-full border border-white/15 bg-[#131B29]/85 px-3 py-1 text-[13px] text-[#CBD5E1] sm:inline-block">
                  点击画面后可拖拽旋转、捏合缩放
                </span>
              </div>
            )}
          </div>

          {/* 等级图例：1 至 5 级色块与安全红线标记 */}
          <div className="mt-2.5 flex flex-wrap items-center gap-x-3.5 gap-y-1.5">
            {[1, 2, 3, 4, 5].map((g) => (
              <span key={g} className="inline-flex items-center gap-1.5 text-[13px] text-[#475569] tabular-nums">
                <span
                  aria-hidden="true"
                  className="h-3 w-3 rounded-[3px] border"
                  style={{ backgroundColor: GRADE_COLORS[g].main, borderColor: GRADE_COLORS[g].border }}
                />
                {g} 级
              </span>
            ))}
            <span className="inline-flex items-center gap-1.5 text-[13px] text-[#475569]">
              <span
                aria-hidden="true"
                className="relative h-3 w-3 rounded-[3px] border border-[#FECACA] bg-[#FEF2F2]"
              >
                <span className="absolute inset-x-0.5 top-1/2 h-[2px] -translate-y-1/2 rounded-full bg-[#DC2626]" />
              </span>
              红线标记
            </span>
          </div>

          {/* 底部控制条：长隧道同时保留真实热力定位条与等级筛选/标框开关 */}
          <div className="mt-3 flex flex-col gap-3 pt-1">
            {isLongTunnel && (
              <div className="flex flex-wrap items-center gap-3">
                <span className="shrink-0 text-[13.5px] font-semibold text-[#475569]">
                  全线真实等级分布
                </span>
                <div
                  role="slider"
                  tabIndex={0}
                  aria-label="长隧道环号真实等级定位条（支持点击、拖拽、方向键逐环移动，Shift 加方向键十环步进）"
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
                  className="relative flex h-8 min-w-[240px] flex-1 cursor-pointer overflow-hidden rounded-[8px] border border-[#CBD5E1] bg-[#E2E8F0] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB]"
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
                      className="pointer-events-none absolute bottom-0.5 top-0.5 w-8 -translate-x-1/2 rounded-[6px] border-2 border-white bg-[#0F172A]/25 shadow-sm"
                      style={{
                        left: `${Math.max(3, Math.min(97, ((selectedRingId - ringMin) / (ringMax - ringMin)) * 100))}%`,
                      }}
                    />
                  )}
                </div>
                <span className="mono shrink-0 text-[13px] font-semibold text-[#475569]">
                  当前第 {selectedRingId ?? ringMin} 环
                </span>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    { id: 'all', label: '全部' },
                    { id: '5', label: '5 级' },
                    { id: '4', label: '4 级' },
                    { id: '3', label: '3 级' },
                    { id: 'redline', label: '红线' },
                  ] as Array<{ id: GradeFilter; label: string }>
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => onChangeFilterGrade(f.id)}
                    className={`press-btn min-h-[38px] rounded-[8px] border px-3 text-[13.5px] font-semibold sm:min-h-[34px] ${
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
                    onClick={onToggleCvBoxes}
                    className={`press-btn ml-1 min-h-[38px] rounded-[8px] border px-3 text-[13.5px] font-semibold sm:min-h-[34px] ${
                      showCvBoxes
                        ? 'border-[#CBD5E1] bg-white text-[#0F172A]'
                        : 'border-[#E2E8F0] bg-[#F8FAFC] text-[#526075]'
                    }`}
                  >
                    {showCvBoxes ? '病害标框：开' : '病害标框：关'}
                  </button>
                )}
              </div>

              <form
                onSubmit={handleRingJumpSubmit}
                noValidate
                className="flex flex-wrap items-start gap-2"
              >
                <label
                  htmlFor="wb-ring-jump"
                  className="pt-2 text-[13.5px] font-semibold text-[#475569]"
                >
                  跳转环号
                </label>
                <div className="flex flex-col gap-1">
                  <input
                    id="wb-ring-jump"
                    type="number"
                    min={ringMin}
                    max={ringMax}
                    value={ringInput}
                    onChange={(e) => handleRingInputChange(e.target.value)}
                    placeholder={`${ringMin}-${ringMax}`}
                    aria-invalid={ringJumpError ? true : undefined}
                    aria-describedby={ringJumpError ? 'wb-ring-jump-error' : undefined}
                    className="mono min-h-[38px] w-24 rounded-[8px] border border-[#CBD5E1] bg-white px-2.5 text-[14px] text-[#0F172A] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#2563EB] sm:min-h-[34px]"
                  />
                  {ringJumpError && (
                    <span
                      id="wb-ring-jump-error"
                      role="alert"
                      className="text-[13px] font-semibold text-[#B91C1C] tabular-nums"
                    >
                      {ringJumpError}
                    </span>
                  )}
                </div>
                <Button size="sm" type="submit" className="mt-0.5">
                  定位
                </Button>
              </form>
            </div>
          </div>
        </section>
      )}

      {/* 3. 下方左右双卡 */}
      <div className="mt-5 grid grid-cols-1 gap-5 lg:grid-cols-[1.35fr_1fr]">
        <MultiAgentCard
          runStatus={runStatus}
          events={events}
          diffData={diffData}
          llmCalls={llmCalls}
          pendingVisionCount={pendingVisionItems.length}
          visionItems={visionItems}
          ringCount={ringCount}
          verifyConsistentCount={verifyConsistentCount}
          rounds={rounds}
          isRunning={isRunning}
          canReplay={Boolean(activeRunId && resultBundle)}
          onOpenDiff={onOpenDiff}
          onStartReplay={onStartReplay}
          onGoVisionReview={() => onSetShowVisionWorkspace(true)}
        />

        {/* 右侧动态行动与交付卡 */}
        <section
          aria-label="当前待办与单环详情"
          className="flex flex-col rounded-[14px] border border-[#E2E8F0] bg-white p-6"
        >
          <div className="flex flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-[18px] font-bold text-[#0F172A] tabular-nums">
                {pendingFirst
                  ? '待你确认现场照片'
                  : !resultBundle
                    ? isRunning
                      ? '正在逐环计算与核对'
                      : '当前诊断状态'
                    : selectedRingResult
                      ? `第 ${selectedRingResult.ring_id} 环病害详情`
                      : '当前评估摘要'}
              </h2>

              {visionItems.length > 0 && !pendingFirst && (
                <button
                  type="button"
                  onClick={() => {
                    if (!selectedPhotoId && visionItems[0]) onSelectPhoto(visionItems[0].photo_id);
                    onSetShowVisionWorkspace(true);
                  }}
                  className="press-btn inline-flex min-h-[34px] items-center gap-1.5 rounded-[8px] border border-[#E2E8F0] bg-[#F8FAFC] px-3 text-[13.5px] font-semibold text-[#2563EB] hover:bg-[#EFF6FF]"
                >
                  <ImageIcon className="h-4 w-4" />
                  <span className="tabular-nums">查看现场照片（{visionItems.length}）</span>
                </button>
              )}
            </div>

            {pendingFirst ? (
              <div className="flex flex-col gap-3.5">
                <div className="overflow-hidden rounded-[12px] border border-[#CBD5E1] bg-[#131B29]">
                  <img
                    src={pendingFirst.annotated_url || pendingFirst.raw_url}
                    alt={`第 ${pendingFirst.ring_id} 环待确认病害照片`}
                    className="h-[168px] w-full bg-[#131B29] object-contain"
                  />
                </div>
                <p className="text-[14.5px] leading-relaxed text-[#334155] tabular-nums">
                  <strong className="text-[#0F172A]">
                    第 {pendingFirst.ring_id} 环 ·{' '}
                    {DEFECT_TYPE_LABELS[pendingFirst.defect_type] || pendingFirst.defect_type}
                  </strong>
                  {pendingFirst.measurements?.width_mm != null
                    ? `（测宽 ${pendingFirst.measurements.width_mm} mm）`
                    : ''}
                  ，视觉把握度 {Math.round((pendingFirst.confidence || 0) * 100)}%，需要工程师确认核实后继续出报告。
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
                  <span className="tabular-nums">立即去确认照片（共 {pendingVisionItems.length} 张）</span>
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </div>
            ) : !resultBundle ? (
              <div className="flex flex-col gap-4 rounded-[12px] bg-[#F8FAFC] p-4">
                <p className="text-[14.5px] leading-relaxed text-[#334155]">
                  {runStatus === 'FAILED'
                    ? failReason
                      ? `本次诊断中断：${failReason}。请点击下方按钮返回重新发起诊断，或在顶部「归档与工具」切换模型配置。`
                      : '本次诊断因未通过核对已主动停下，绝不输出错误结论。可在左侧查看具体拦截原因，或重新准备数据发起诊断。'
                    : runStatus === 'CANCELLED'
                      ? '本次诊断已手动终止。你可以点击下方按钮重新准备数据与照片发起新诊断。'
                      : '多智能体正在逐环解析台账、生成计算程序并执行独立核对，上方三维隧道将随进度实时着色。'}
                </p>
                {!isRunning && (
                  <div>
                    <Button
                      variant={availablePreset ? 'secondary' : 'primary'}
                      size="sm"
                      onClick={onNewDiagnosis}
                    >
                      <Plus className="h-4 w-4" />
                      <span>返回数据与照片准备页</span>
                    </Button>
                  </div>
                )}
              </div>
            ) : (
              <div className="flex flex-col gap-4">
                <div className="rounded-[12px] bg-[#F8FAFC] p-4">
                  <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                    <span className="text-[13px] font-semibold text-[#475569]">
                      国标定级（主结论）
                    </span>
                    <span
                      className="mono text-[26px] font-extrabold leading-none tabular-nums"
                      style={{ color: gradeMeta?.main ?? '#0F172A' }}
                    >
                      {intervalLevel ?? '-'} 级
                    </span>
                    {gradeMeta && (
                      <span className="text-[13.5px] text-[#475569]">{gradeMeta.action}</span>
                    )}
                  </div>
                  <div className="mt-3 border-t border-[#E2E8F0] pt-2.5">
                    <div className="text-[13px] font-bold text-[#475569]">交叉对照（参考）</div>
                    <div className="mt-1.5 flex flex-col gap-1.5">
                      <p className="text-[13.5px] leading-relaxed text-[#334155] tabular-nums">
                        <span className="font-semibold text-[#0F172A]">TSI 指数</span>{' '}
                        <span className="mono font-bold">
                          {resultBundle.cross_methods?.tsi?.tsi ?? '-'}
                        </span>
                        <span className="text-[#526075]">
                          （1.0-5.0，数值越高服役性能越好；等级映射为论文参考，非国标结论）
                        </span>
                      </p>
                      <p className="text-[13.5px] leading-relaxed text-[#334155] tabular-nums">
                        <span className="font-semibold text-[#0F172A]">云-Copula</span>{' '}
                        <span className="mono font-bold" style={{ color: copulaColor }}>
                          {resultBundle.cross_methods?.cloud_copula?.level ?? '-'}
                        </span>
                        <span className="text-[#526075]">
                          （与国标同级序 Ⅰ-Ⅴ；融合置信评估，仅作参考）
                        </span>
                      </p>
                    </div>
                  </div>
                </div>

                {selectedRingResult ? (
                  <div className="space-y-2.5">
                    <div className="flex flex-col gap-1 text-[14px]">
                      <span className="font-bold text-[#0F172A] tabular-nums">
                        单环等级：{selectedRingResult.thir} 级（共 {defectsToShow.length} 项病害）
                      </span>
                      <span className="mono text-[13px] text-[#475569]">
                        {formatFormulaPlain(selectedRingResult.formula)}
                      </span>
                    </div>

                    {defectsToShow.length === 0 ? (
                      <p className="rounded-[8px] bg-[#F8FAFC] px-3.5 py-3 text-[14px] text-[#475569]">
                        该环本次检测未发现超限病害。
                      </p>
                    ) : (
                      <div className="space-y-2">
                        {visibleDefects.map((d, idx) => (
                          <div
                            key={`${d.block_id}-${idx}`}
                            className="flex items-center justify-between gap-2 rounded-[8px] bg-[#F8FAFC] px-3.5 py-2.5 text-[14px]"
                          >
                            <span className="min-w-0 truncate text-[#0F172A] tabular-nums">
                              <strong>{d.block_id} 块</strong> ·{' '}
                              {DEFECT_TYPE_LABELS[d.defect_type] || d.defect_type} · {d.detail}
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
                        {defectsToShow.length > 4 && (
                          <button
                            type="button"
                            onClick={() => setShowAllDefects((v) => !v)}
                            className="press-btn min-h-[34px] text-[13.5px] font-semibold text-[#2563EB] underline underline-offset-4"
                          >
                            {showAllDefects
                              ? '收起部分病害'
                              : `展开全部 ${defectsToShow.length} 项病害`}
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                ) : (
                  <p className="text-[14px] text-[#475569]">
                    在上方三维隧道或二维展开图中点击任意管片环，即可查看该环的详细病害记录。
                  </p>
                )}
              </div>
            )}
          </div>

          {resultBundle && (
            <div
              className={`mt-4 rounded-[12px] border px-4 py-3.5 ${
                redlineTriggered ? 'border-[#FECACA] bg-[#FEF2F2]' : 'border-[#A7F3D0] bg-[#ECFDF5]'
              }`}
            >
              <div
                className={`text-[13px] font-bold ${
                  redlineTriggered ? 'text-[#B91C1C]' : 'text-[#047857]'
                }`}
              >
                安全红线核查（国标 5.0.12）
              </div>
              {redlineTriggered ? (
                bundleRedlineHits.length > 0 ? (
                  <ul className="mt-1.5 flex flex-col gap-1">
                    {bundleRedlineHits.map((hit, idx) => (
                      <li
                        key={`${hit.ring_id}-${hit.block_id}-${hit.code}-${idx}`}
                        className="text-[13.5px] leading-relaxed text-[#991B1B] tabular-nums"
                      >
                        <span className="font-bold">{hit.code}</span>{' '}
                        {redlineLabelByCode.get(hit.code) ?? hit.desc}（第 {hit.ring_id} 环{' '}
                        {hit.block_id} 块）
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-1.5 text-[13.5px] font-semibold text-[#991B1B]">
                    已触发结构安全红线强制升级规则（国标 5.0.12）
                  </p>
                )
              ) : (
                <p className="mt-1 text-[13.5px] font-semibold text-[#047857]">
                  未触发六类安全红线
                </p>
              )}
              {maintenance510Text && (
                <p className="mt-2 border-t border-black/5 pt-2 text-[13px] leading-relaxed text-[#334155]">
                  区间养护策略（表 5.0.10）：{maintenance510Text}
                </p>
              )}
            </div>
          )}

          {activeRunId && resultBundle && (
            <div className="mt-5 flex flex-wrap items-center gap-3 border-t border-[#E2E8F0] pt-4">
              <a
                href={getArtifactDownloadUrl(activeRunId, 'offline_bundle.zip')}
                download="offline_bundle.zip"
                className="press-btn inline-flex min-h-[40px] items-center gap-1.5 rounded-[8px] border border-[#CBD5E1] bg-white px-3.5 text-[14px] font-semibold text-[#0F172A] hover:bg-[#F8FAFC]"
              >
                <Download className="h-4 w-4" />
                <span>下载脱机复算包</span>
              </a>
            </div>
          )}
        </section>
      </div>

      {/* 全屏三维/二维检视层（支持 Esc 退出、锁定滚动、完整模式切换与 WebGL 降级判断） */}
      {fullscreen3D && (
        <div
          ref={fullscreenDialogRef}
          tabIndex={-1}
          role="dialog"
          aria-modal="true"
          aria-label="全屏三维隧道检视"
          className="fixed inset-0 z-50 flex flex-col bg-[#131B29] outline-none"
        >
          <div className="flex min-h-[58px] flex-wrap items-center justify-between gap-3 border-b border-white/10 bg-[#131B29] px-4 py-2 text-white sm:px-6">
            <span className="min-w-0 truncate text-[15px] font-bold sm:text-[16px]">
              全屏检视 · {dataset?.name}（第 {ringMin}~{ringMax} 环）
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <div
                role="tablist"
                aria-label="全屏视图模式"
                className="inline-flex rounded-[8px] border border-white/15 bg-white/5 p-0.5"
              >
                {VIEW_MODE_TABS.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    role="tab"
                    aria-selected={viewMode === m.id}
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
              <Button size="sm" variant="primary" onClick={() => onToggleFullscreen3D(false)}>
                <Minimize2 className="h-3.5 w-3.5" />
                <span>退出全屏（Esc）</span>
              </Button>
            </div>
          </div>
          <div className="relative min-h-0 flex-1">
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
                    onToggleFullscreen3D(false);
                    onSelectPhoto(photoId);
                    onSetShowVisionWorkspace(true);
                  }
                }}
                onWebGLUnavailable={onWebglUnavailable}
                onWindowRangeChange={(s, e) => setWindowRange([s, e])}
              />
            )}
          </div>
        </div>
      )}
    </main>
  );
};
