import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Box,
  ChevronLeft,
  Crosshair,
  Grid2x2,
  Layers,
  Scan,
  Sparkles,
  Square,
} from 'lucide-react';
import { GRADE_COLORS } from '../constants';
import { AgentPipelineStrip } from './AgentPipelineStrip';
import { DemoGuideOverlay } from './DemoGuideOverlay';
import { MineralNoiseOverlay } from './MineralNoiseOverlay';
import { TunnelCanvas3D } from './TunnelCanvas3D';
import { UnfoldCanvas2D } from './UnfoldCanvas2D';
import type {
  CountermeasureSection,
  EvalResultBundle,
  GradeFilter,
  LiveRingGrade,
  RedlineHit,
  RunSummary,
  SseEventEnvelope,
  ViewMode,
  VisionEvidence,
} from '../types';

export interface CenterCanvasAreaProps {
  allRings: number[];
  result: EvalResultBundle | null;
  liveRingGrades: LiveRingGrade[];
  anomalyRings: number[];
  redlineHits: RedlineHit[];
  countermeasureSections: CountermeasureSection[];
  visionItems: VisionEvidence[];
  currentRun: RunSummary | null;
  events: SseEventEnvelope[];
  runStatus: string;
  isRunning: boolean;
  isReplaying: boolean;
  hasDiff: boolean;
  viewMode: ViewMode;
  showCvBoxes: boolean;
  webglFailed: boolean;
  filterGrade: GradeFilter;
  selectedRingId: number | null;
  isEntryView: boolean;
  inspectorCollapsed: boolean;
  demoGuideOpen: boolean;
  demoActIndex: number;
  demoCompletedIds: string[];
  resetCameraNonce: number;
  focusRingNonce: number;
  onSelectRing: (ringId: number, blockId?: string) => void;
  onSelectCvBox: (ringId: number, photoId?: string, severity?: string) => void;
  onChangeViewMode: (mode: ViewMode) => void;
  onToggleCvBoxes: () => void;
  onResetCamera: () => void;
  onChangeFilter: (grade: GradeFilter) => void;
  onJumpRing: (ringId: number) => void;
  onInvalidRingJump: (message: string) => void;
  onClickKpiTrace: (traceKey: string, focusRingId?: number) => void;
  onOpenDiffModal: () => void;
  onFocusVisionTab: () => void;
  onCancelRun: () => void;
  onExpandInspector: () => void;
  onRunDemoAct: (index: number) => void;
  onSelectDemoAct: (index: number) => void;
  onCloseDemoGuide: () => void;
  onWebGLUnavailable: () => void;
}

const VIEW_MODES: Array<{ id: ViewMode; label: string; icon: React.ReactNode; needs3d?: boolean }> = [
  { id: 'hybrid', label: '点云混合', icon: <Layers className="h-3.5 w-3.5" />, needs3d: true },
  { id: 'particle', label: '纯点云', icon: <Sparkles className="h-3.5 w-3.5" />, needs3d: true },
  { id: 'solid', label: '实模剖切', icon: <Box className="h-3.5 w-3.5" />, needs3d: true },
  { id: 'unfold2d', label: '二维展布', icon: <Grid2x2 className="h-3.5 w-3.5" /> },
];

export const CenterCanvasArea: React.FC<CenterCanvasAreaProps> = ({
  allRings,
  result,
  liveRingGrades,
  anomalyRings,
  redlineHits,
  countermeasureSections,
  visionItems,
  currentRun,
  events,
  runStatus,
  isRunning,
  isReplaying,
  hasDiff,
  viewMode,
  showCvBoxes,
  webglFailed,
  filterGrade,
  selectedRingId,
  isEntryView,
  inspectorCollapsed,
  demoGuideOpen,
  demoActIndex,
  demoCompletedIds,
  resetCameraNonce,
  focusRingNonce,
  onSelectRing,
  onSelectCvBox,
  onChangeViewMode,
  onToggleCvBoxes,
  onResetCamera,
  onChangeFilter,
  onJumpRing,
  onInvalidRingJump,
  onClickKpiTrace,
  onOpenDiffModal,
  onFocusVisionTab,
  onCancelRun,
  onExpandInspector,
  onRunDemoAct,
  onSelectDemoAct,
  onCloseDemoGuide,
  onWebGLUnavailable,
}) => {
  const [jumpInput, setJumpInput] = useState<string>(String(selectedRingId ?? 112));
  const [elapsedSec, setElapsedSec] = useState<number>(0);
  const [windowRange, setWindowRange] = useState<{ start: number; end: number }>({
    start: allRings[0] ?? 100,
    end: allRings[Math.min(allRings.length - 1, 119)] ?? 180,
  });

  // Sync ring jump input whenever selectedRingId updates from 3D/2D/trace clicks
  useEffect(() => {
    if (selectedRingId !== null) {
      setJumpInput(String(selectedRingId));
    }
  }, [selectedRingId]);

  // Live elapsed timer during active run
  useEffect(() => {
    if (!isRunning) {
      setElapsedSec(0);
      return;
    }
    const t0 = Date.now();
    const timer = window.setInterval(() => {
      setElapsedSec((Date.now() - t0) / 1000);
    }, 200);
    return () => window.clearInterval(timer);
  }, [isRunning]);

  const ringResults = result?.ring_results ?? [];
  const grade5Rings = ringResults.filter((r) => r.thir === 5).length;
  const grade4Rings = ringResults.filter((r) => r.thir === 4).length;
  const grade3Rings = ringResults.filter((r) => r.thir === 3).length;
  const intervalLevel = result?.interval_level ?? currentRun?.summary?.interval_level ?? null;

  // Strictly only show grade-5 section in the "5 级大修环段" KPI
  const grade5Section = countermeasureSections.find((s) => s.grade === 5) ?? null;
  const hasEvaluated = Boolean(result || currentRun?.status === 'DELIVERED');
  const grade5SectionText = grade5Section
    ? `${grade5Section.start_ring}~${grade5Section.end_ring} 环`
    : currentRun?.summary?.grade_5_section &&
      currentRun.summary.grade_5_section !== '无' &&
      currentRun.summary.grade_5_section !== '无 5 级大修段'
    ? currentRun.summary.grade_5_section
    : hasEvaluated
    ? '无 5 级大修段'
    : '待诊断';

  const tsiVal = result?.cross_methods?.tsi?.tsi ?? currentRun?.summary?.tsi ?? null;
  const rawCloud =
    result?.cross_methods?.cloud_copula?.level ?? currentRun?.summary?.cloud_copula_level ?? null;
  const cleanCloud = rawCloud ? String(rawCloud).replace(/级$/g, '').trim() : null;

  const verifyPassed =
    !isRunning &&
    !isReplaying &&
    (currentRun?.status === 'DELIVERED' || currentRun?.summary?.verify_passed === true);

  const roundsText = isRunning
    ? `推演计时 · ${elapsedSec.toFixed(1)}s`
    : isReplaying
    ? '离线自愈回放推演'
    : currentRun
    ? `独立验算 · ${currentRun.rounds} 轮${
        typeof currentRun.duration_s === 'number' ? ` ${currentRun.duration_s.toFixed(1)}s` : ''
      }`
    : '独立确定性验算';

  const verifyLabel = isRunning
    ? '正在推演验算'
    : isReplaying
    ? '回放推演中'
    : runStatus === 'AWAITING_VISION_CONFIRM'
    ? '待人工复核'
    : verifyPassed
    ? '零偏差通过'
    : runStatus === 'FAILED' || currentRun?.status === 'FAILED'
    ? '已安全拦截'
    : runStatus === 'CANCELLED'
    ? '已人工终止'
    : '等待启动';

  const pendingVisionCount = visionItems.filter(
    (v) => v.status === 'PENDING_CONFIRM' || v.needs_confirm
  ).length;

  const minRing = allRings[0] ?? 100;
  const maxRing = allRings[allRings.length - 1] ?? 180;

  const handleJumpSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const num = Number(jumpInput.trim());
    if (Number.isNaN(num) || !Number.isInteger(num)) {
      onInvalidRingJump('请输入有效的整数环号。');
      return;
    }
    if (!allRings.includes(num)) {
      onInvalidRingJump(`当前算例环号范围为第 ${minRing}~${maxRing} 环，未找到第 ${num} 环。`);
      return;
    }
    onJumpRing(num);
  };

  // Downsample long-tunnel heatmap bars for the 582-ring minimap scrubber
  const minimapBins = useMemo(() => {
    if (allRings.length <= 140) return [];
    const gradeByRing = new Map<number, number>();
    const rlSet = new Set<number>(redlineHits.map((h) => h.ring_id));
    for (const r of ringResults) {
      gradeByRing.set(r.ring_id, r.thir);
      if (r.redline_triggered) rlSet.add(r.ring_id);
    }
    for (const lg of liveRingGrades) {
      gradeByRing.set(lg.ring_id, lg.thir);
      if (lg.redline_triggered) rlSet.add(lg.ring_id);
    }
    const binCount = 116;
    const bins: Array<{ ringId: number; grade: number; redline: boolean }> = [];
    for (let i = 0; i < binCount; i++) {
      const start = Math.floor((i * allRings.length) / binCount);
      const end = Math.max(start + 1, Math.floor(((i + 1) * allRings.length) / binCount));
      let worst = 0;
      let rl = false;
      for (let j = start; j < end && j < allRings.length; j++) {
        const rid = allRings[j];
        const g = gradeByRing.get(rid) ?? 0;
        if (g > worst) worst = g;
        if (rlSet.has(rid)) rl = true;
      }
      bins.push({
        ringId: allRings[Math.min(allRings.length - 1, Math.floor((start + end) / 2))],
        grade: worst,
        redline: rl,
      });
    }
    return bins;
  }, [allRings, ringResults, liveRingGrades, redlineHits]);

  const handleMinimapClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / Math.max(1, rect.width)));
    const idx = Math.min(allRings.length - 1, Math.round(ratio * (allRings.length - 1)));
    const rid = allRings[idx];
    if (rid !== undefined) onJumpRing(rid);
  };

  const windowLeftPct = useMemo(() => {
    if (allRings.length <= 1) return 0;
    const idx = Math.max(0, allRings.indexOf(windowRange.start));
    return (idx / (allRings.length - 1)) * 100;
  }, [allRings, windowRange.start]);

  const windowWidthPct = useMemo(() => {
    if (allRings.length <= 1) return 100;
    const sIdx = Math.max(0, allRings.indexOf(windowRange.start));
    const eIdx = Math.max(sIdx, allRings.indexOf(windowRange.end));
    return Math.max(6, ((eIdx - sIdx + 1) / allRings.length) * 100);
  }, [allRings, windowRange]);

  const selectedPct = useMemo(() => {
    if (selectedRingId === null || allRings.length <= 1) return null;
    const idx = allRings.indexOf(selectedRingId);
    if (idx === -1) return null;
    return (idx / (allRings.length - 1)) * 100;
  }, [allRings, selectedRingId]);

  const effectiveRounds = currentRun?.rounds ?? 0;

  return (
    <main
      id="workbench-stage-column"
      className={
        isEntryView
          ? 'fixed inset-0 z-0 flex h-dvh w-screen flex-col overflow-hidden bg-[#090B0F]'
          : 'relative flex min-w-0 flex-1 flex-col overflow-hidden bg-[#090B0F]'
      }
    >
      {/* 3D / 2D Stage Viewport */}
      <div className="relative min-h-0 flex-1 overflow-hidden">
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
          isEntryView={isEntryView}
          inspectorCollapsed={inspectorCollapsed}
          resetCameraNonce={resetCameraNonce}
          focusRingNonce={focusRingNonce}
          visible={viewMode !== 'unfold2d'}
          onSelectRing={onSelectRing}
          onSelectCvBox={onSelectCvBox}
          onWebGLUnavailable={onWebGLUnavailable}
          onWindowRangeChange={(start, end) => setWindowRange({ start, end })}
        />

        <MineralNoiseOverlay />

        {!isEntryView && viewMode === 'unfold2d' && (
          <UnfoldCanvas2D
            allRings={allRings}
            ringResults={ringResults}
            liveRingGrades={liveRingGrades}
            countermeasureSections={countermeasureSections}
            filterGrade={filterGrade}
            selectedRingId={selectedRingId}
            onSelectRing={onSelectRing}
          />
        )}

        {/* Top Stage HUD: Global HITL Pause Banner + 6-Node Multi-Agent DAG Strip */}
        {!isEntryView && (
          <div className="pointer-events-none absolute inset-x-3 top-3 z-[15] flex flex-col gap-2">
            {runStatus === 'AWAITING_VISION_CONFIRM' && (
              <div
                id="hitl-pause-banner"
                role="status"
                className="glass-surface pointer-events-auto mx-auto flex w-full max-w-[820px] flex-wrap items-center justify-between gap-2 rounded-[10px] border-[#D4963A]/60 bg-[#231A0B]/92 px-3.5 py-2 text-[12px] text-[#FEF3C7]"
              >
                <div className="inline-flex items-center gap-2">
                  <AlertTriangle className="h-4 w-4 shrink-0 text-[#F59E0B]" />
                  <span>
                    流程已安全暂停：存在 <strong className="mono">{Math.max(1, pendingVisionCount)}</strong>{' '}
                    张低置信或无标尺病害影像待工程师复核，超时计时已暂停
                  </span>
                </div>
                <div className="inline-flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={onFocusVisionTab}
                    className="press-btn inline-flex h-7 items-center rounded-[6px] bg-[#D4963A] px-2.5 text-[11.5px] font-medium text-[#0B0F17] hover:bg-[#E0A74C]"
                  >
                    立即处理复核
                  </button>
                  <button
                    type="button"
                    onClick={onCancelRun}
                    className="press-btn inline-flex h-7 items-center gap-1 rounded-[6px] border border-[#E5484D]/50 bg-[#E5484D]/15 px-2 text-[11.5px] text-[#FECACA] hover:bg-[#E5484D]/25"
                  >
                    <Square className="h-3 w-3" />
                    <span>终止</span>
                  </button>
                </div>
              </div>
            )}

            <AgentPipelineStrip
              runStatus={runStatus}
              isReplaying={isReplaying}
              events={events}
              rounds={effectiveRounds}
              hasDiff={hasDiff}
              onOpenDiff={onOpenDiffModal}
              onFocusAnomaly={(rid) => onJumpRing(rid)}
            />
          </div>
        )}

        {/* Floating Expand Inspector Pill when Column 2 is collapsed */}
        {!isEntryView && inspectorCollapsed && (
          <button
            id="btn-expand-inspector"
            type="button"
            onClick={onExpandInspector}
            className="glass-surface press-btn pointer-events-auto absolute right-3 top-3 z-[16] inline-flex h-8 items-center gap-1 rounded-[8px] px-2.5 text-[12px] font-medium text-[#F1F4F8] hover:bg-white/[0.08]"
          >
            <ChevronLeft className="h-3.5 w-3.5" strokeWidth={2} />
            <span>展开检查器</span>
          </button>
        )}

        {/* Bottom Floating Stage Overlay: Guided Demo Card + Canvas Toolbar + 582-Ring Minimap Scrubber */}
        {!isEntryView && (
          <div className="pointer-events-none absolute bottom-3 left-3 right-3 z-[15] flex flex-wrap items-end justify-between gap-2.5">
            <div className="flex flex-col items-start gap-2">
              <DemoGuideOverlay
                open={demoGuideOpen}
                activeIndex={demoActIndex}
                completedIds={demoCompletedIds}
                onRunAct={onRunDemoAct}
                onSelectIndex={onSelectDemoAct}
                onClose={onCloseDemoGuide}
              />

              {/* Canvas View & Overlay Toolbar (modern-web-guidance: toolbar) */}
              <div
                role="toolbar"
                aria-label="画布视角与图元控制"
                className="glass-surface pointer-events-auto inline-flex items-center gap-1 rounded-[9px] p-1"
              >
                <div role="group" aria-label="视图模式切换" className="inline-flex items-center gap-0.5">
                  {VIEW_MODES.map((m) => {
                    const active = viewMode === m.id;
                    const disabled = Boolean(m.needs3d && webglFailed);
                    return (
                      <button
                        key={m.id}
                        type="button"
                        disabled={disabled}
                        aria-pressed={active}
                        onClick={() => onChangeViewMode(m.id)}
                        className={`press-btn inline-flex h-7 items-center gap-1 whitespace-nowrap rounded-[6px] px-2 text-[11.5px] font-medium ${
                          active
                            ? 'bg-[#3B82F6]/22 text-[#DBEAFE] ring-1 ring-inset ring-[#3B82F6]/45'
                            : 'text-[#98A4B5] hover:bg-white/[0.06] hover:text-[#F1F4F8]'
                        } disabled:opacity-35`}
                      >
                        {m.icon}
                        <span>{m.label}</span>
                      </button>
                    );
                  })}
                </div>

                <span className="mx-0.5 h-4 w-px bg-white/10" aria-hidden="true" />

                <button
                  type="button"
                  aria-pressed={showCvBoxes}
                  disabled={viewMode === 'unfold2d'}
                  onClick={onToggleCvBoxes}
                  className={`press-btn inline-flex h-7 items-center gap-1 whitespace-nowrap rounded-[6px] px-2 text-[11.5px] font-medium ${
                    showCvBoxes && viewMode !== 'unfold2d'
                      ? 'bg-[#E5484D]/18 text-[#FECACA] ring-1 ring-inset ring-[#E5484D]/45'
                      : 'text-[#98A4B5] hover:bg-white/[0.06] hover:text-[#F1F4F8]'
                  } disabled:opacity-35`}
                >
                  <Scan className="h-3.5 w-3.5" />
                  <span>病害标框</span>
                </button>

                <button
                  type="button"
                  disabled={viewMode === 'unfold2d'}
                  onClick={onResetCamera}
                  title="复位三维相机视角"
                  className="press-btn inline-flex h-7 items-center gap-1 whitespace-nowrap rounded-[6px] px-2 text-[11.5px] text-[#98A4B5] hover:bg-white/[0.06] hover:text-[#F1F4F8] disabled:opacity-35"
                >
                  <Crosshair className="h-3.5 w-3.5" />
                  <span>复位</span>
                </button>
              </div>
            </div>

            {/* Long-Tunnel Minimap Scrubber (active when dataset > 140 rings, e.g. 582-ring Shanghai Metro) */}
            {allRings.length > 140 && viewMode !== 'unfold2d' && (
              <div
                id="long-tunnel-minimap"
                className="glass-surface pointer-events-auto flex w-[min(360px,42vw)] flex-col gap-1.5 rounded-[9px] px-2.5 py-2"
              >
                <div className="flex items-center justify-between text-[10.5px] text-[#98A4B5]">
                  <span>长隧道热力滑窗定位（全线 {allRings.length} 环）</span>
                  <span className="mono text-[#CBD5E1]">
                    当前视窗：第 {windowRange.start}~{windowRange.end} 环
                  </span>
                </div>
                <div
                  role="slider"
                  tabIndex={0}
                  aria-label="长隧道环号滑窗定位"
                  aria-valuemin={minRing}
                  aria-valuemax={maxRing}
                  aria-valuenow={selectedRingId ?? minRing}
                  onClick={handleMinimapClick}
                  onKeyDown={(e) => {
                    const cur = selectedRingId ?? minRing;
                    if (e.key === 'ArrowRight') {
                      const next = Math.min(maxRing, cur + 10);
                      if (allRings.includes(next)) onJumpRing(next);
                    } else if (e.key === 'ArrowLeft') {
                      const prev = Math.max(minRing, cur - 10);
                      if (allRings.includes(prev)) onJumpRing(prev);
                    }
                  }}
                  className="relative flex h-4 w-full cursor-pointer items-stretch gap-px overflow-hidden rounded-[4px] bg-[#06080C] p-0.5"
                >
                  {minimapBins.map((bin, i) => {
                    const bg = bin.redline
                      ? '#E5484D'
                      : bin.grade >= 1
                      ? GRADE_COLORS[bin.grade]?.main ?? '#3E9B76'
                      : '#263345';
                    return (
                      <span
                        key={i}
                        className="flex-1 rounded-[1px]"
                        style={{ backgroundColor: bg, opacity: bin.grade >= 4 || bin.redline ? 0.95 : 0.6 }}
                      />
                    );
                  })}
                  {/* Visible 3D Window Bracket */}
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-y-0 rounded-[3px] border border-[#60A5FA] bg-[#3B82F6]/18"
                    style={{ left: `${windowLeftPct}%`, width: `${windowWidthPct}%` }}
                  />
                  {/* Selected Ring Needle */}
                  {selectedPct !== null && (
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-y-0 w-[2px] bg-white shadow-[0_0_6px_#fff]"
                      style={{ left: `${selectedPct}%` }}
                    />
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Flush Docked Bottom Telemetry & Filter Bar — strictly inside Column 1 (zero overlap at any viewport!) */}
      {!isEntryView && (
        <section
          id="bottom-telemetry-dock"
          aria-label="核心诊断读数与环号筛选"
          className="z-20 flex shrink-0 flex-wrap items-center justify-between gap-x-2 gap-y-1.5 border-t border-white/[0.08] bg-[#0C1017]/96 px-3 py-1.5"
        >
          {/* 5 Clickable KPI Metrics */}
          <div className="flex flex-wrap items-center gap-0.5">
            <button
              type="button"
              onClick={() => onClickKpiTrace('metric:interval_level', grade5Section?.start_ring ?? selectedRingId ?? minRing)}
              className="press-btn flex flex-col justify-center whitespace-nowrap rounded-[6px] px-2 py-1 text-left hover:bg-white/[0.05]"
            >
              <span className="text-[10px] leading-tight text-[#627084]">区间综合等级</span>
              <span
                className={`tabular-nums mt-0.5 text-[13px] font-semibold leading-tight ${
                  intervalLevel === 5
                    ? 'text-[#FF6B72]'
                    : intervalLevel === 4
                    ? 'text-[#F08A58]'
                    : 'text-[#F1F4F8]'
                }`}
              >
                {intervalLevel ? `${intervalLevel} 级` : '待评定'}
              </span>
            </button>

            <span className="h-6 w-px bg-white/[0.08]" aria-hidden="true" />

            <button
              type="button"
              onClick={() =>
                onClickKpiTrace(
                  grade5Section
                    ? `section:${grade5Section.start_ring}-${grade5Section.end_ring}`
                    : 'metric:grade_5_section',
                  grade5Section?.start_ring
                )
              }
              className="press-btn flex flex-col justify-center whitespace-nowrap rounded-[6px] px-2 py-1 text-left hover:bg-white/[0.05]"
            >
              <span className="text-[10px] leading-tight text-[#627084]">5 级大修环段</span>
              <span
                className={`mono mt-0.5 text-[13px] font-semibold leading-tight ${
                  grade5Section ? 'text-[#FF6B72]' : 'text-[#98A4B5]'
                }`}
              >
                {grade5SectionText}
              </span>
            </button>

            <span className="h-6 w-px bg-white/[0.08]" aria-hidden="true" />

            <button
              type="button"
              onClick={() => onClickKpiTrace('metric:tsi')}
              className="press-btn flex flex-col justify-center whitespace-nowrap rounded-[6px] px-2 py-1 text-left hover:bg-white/[0.05]"
            >
              <span className="text-[10px] leading-tight text-[#627084]">TSI 服役指数</span>
              <span className="mono mt-0.5 text-[13px] font-semibold leading-tight text-[#F1F4F8]">
                {tsiVal !== null ? tsiVal.toFixed(2) : '待计算'}
              </span>
            </button>

            <span className="h-6 w-px bg-white/[0.08]" aria-hidden="true" />

            <button
              type="button"
              onClick={() => onClickKpiTrace('metric:cloud_copula')}
              className="press-btn flex flex-col justify-center whitespace-nowrap rounded-[6px] px-2 py-1 text-left hover:bg-white/[0.05]"
            >
              <span className="text-[10px] leading-tight text-[#627084]">云-Copula 等级</span>
              <span className="mt-0.5 text-[13px] font-semibold leading-tight text-[#F08A58]">
                {cleanCloud ? `${cleanCloud} 级` : '待计算'}
              </span>
            </button>

            <span className="h-6 w-px bg-white/[0.08]" aria-hidden="true" />

            <button
              type="button"
              onClick={() => onClickKpiTrace('metric:interval_level')}
              className="press-btn flex flex-col justify-center whitespace-nowrap rounded-[6px] px-2 py-1 text-left hover:bg-white/[0.05]"
            >
              <span className="text-[10px] leading-tight text-[#627084]">{roundsText}</span>
              <span
                className={`mt-0.5 text-[13px] font-semibold leading-tight ${
                  verifyPassed
                    ? 'text-[#6EE7B7]'
                    : runStatus === 'FAILED'
                    ? 'text-[#FCA5A5]'
                    : 'text-[#FCD34D]'
                }`}
              >
                {verifyLabel}
              </span>
            </button>
          </div>

          {/* Right: Grade Filter Group + Synced Ring Jump */}
          <div className="flex flex-wrap items-center gap-1.5">
            <div role="group" aria-label="病害等级过滤" className="inline-flex items-center gap-0.5">
              {(
                [
                  { id: 'all', label: '全部', activeCls: 'border-[#3B82F6]/45 bg-[#3B82F6]/16 text-[#BFDBFE]' },
                  {
                    id: '5',
                    label: grade5Rings > 0 ? `5 级 (${grade5Rings})` : '5 级',
                    activeCls: 'border-[#E5484D]/45 bg-[#E5484D]/16 text-[#FECACA]',
                  },
                  {
                    id: '4',
                    label: grade4Rings > 0 ? `4 级 (${grade4Rings})` : '4 级',
                    activeCls: 'border-[#DF6B3B]/45 bg-[#DF6B3B]/16 text-[#FED7AA]',
                  },
                  {
                    id: '3',
                    label: grade3Rings > 0 ? `3 级 (${grade3Rings})` : '3 级',
                    activeCls: 'border-[#D4963A]/45 bg-[#D4963A]/16 text-[#FDE68A]',
                  },
                  {
                    id: 'redline',
                    label: redlineHits.length > 0 ? `红线 (${redlineHits.length})` : '红线',
                    activeCls: 'border-[#E5484D]/55 bg-[#E5484D]/18 text-[#FECACA]',
                  },
                ] as Array<{ id: GradeFilter; label: string; activeCls: string }>
              ).map((btn) => (
                <button
                  key={btn.id}
                  type="button"
                  aria-pressed={filterGrade === btn.id}
                  onClick={() => onChangeFilter(btn.id)}
                  className={`press-btn h-[26px] whitespace-nowrap rounded-[6px] border px-2 text-[11px] font-medium ${
                    filterGrade === btn.id
                      ? btn.activeCls
                      : 'border-transparent text-[#98A4B5] hover:bg-white/[0.05] hover:text-[#F1F4F8]'
                  }`}
                >
                  {btn.label}
                </button>
              ))}

              {filterGrade !== 'all' && (
                <button
                  id="btn-reset-filter"
                  type="button"
                  onClick={() => onChangeFilter('all')}
                  className="press-btn h-[26px] whitespace-nowrap rounded-[6px] border border-white/[0.1] px-2 text-[11px] text-[#CBD5E1] hover:bg-white/[0.07]"
                >
                  重置
                </button>
              )}
            </div>

            <form onSubmit={handleJumpSubmit} className="inline-flex items-center gap-1">
              <input
                id="ring-jump-input"
                type="number"
                value={jumpInput}
                onChange={(e) => setJumpInput(e.target.value)}
                aria-label="输入环号快速定位"
                title={`输入环号（范围 ${minRing}~${maxRing}）`}
                className="mono h-[26px] w-[58px] rounded-[6px] border border-white/[0.1] bg-[#06080C]/80 px-1.5 text-[11.5px] text-[#F1F4F8] outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6]"
              />
              <button
                type="submit"
                className="press-btn h-[26px] whitespace-nowrap rounded-[5px] border border-white/[0.1] bg-white/[0.05] px-2 text-[11px] font-medium text-[#F1F4F8] hover:bg-white/[0.1]"
              >
                定位
              </button>
            </form>
          </div>
        </section>
      )}
    </main>
  );
};
