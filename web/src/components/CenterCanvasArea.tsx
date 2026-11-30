import React, { useState } from 'react';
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
  viewMode: ViewMode;
  showCvBoxes: boolean;
  filterGrade: GradeFilter;
  selectedRingId: number | null;
  isEntryView: boolean;
  inspectorCollapsed: boolean;
  resetCameraNonce: number;
  focusRingNonce: number;
  onSelectRing: (ringId: number, blockId?: string) => void;
  onSelectCvBox: (ringId: number, photoId?: string, severity?: string) => void;
  onChangeFilter: (grade: GradeFilter) => void;
  onJumpRing: (ringId: number) => void;
  onClickKpiTrace: (traceKey: string, focusRingId?: number) => void;
  onWebGLUnavailable: () => void;
}

export const CenterCanvasArea: React.FC<CenterCanvasAreaProps> = ({
  allRings,
  result,
  liveRingGrades,
  anomalyRings,
  redlineHits,
  countermeasureSections,
  visionItems,
  currentRun,
  viewMode,
  showCvBoxes,
  filterGrade,
  selectedRingId,
  isEntryView,
  inspectorCollapsed,
  resetCameraNonce,
  focusRingNonce,
  onSelectRing,
  onSelectCvBox,
  onChangeFilter,
  onJumpRing,
  onClickKpiTrace,
  onWebGLUnavailable,
}) => {
  const [jumpInput, setJumpInput] = useState<string>(String(selectedRingId ?? 112));

  const ringResults = result?.ring_results ?? [];
  const grade5Rings = ringResults.filter((r) => r.thir === 5).length;
  const intervalLevel = result?.interval_level ?? currentRun?.summary?.interval_level ?? null;

  const grade5Section =
    countermeasureSections.find((s) => s.grade === 5) ??
    countermeasureSections[0] ??
    null;
  const grade5SectionText = grade5Section
    ? `${grade5Section.start_ring}~${grade5Section.end_ring} 环`
    : currentRun?.summary?.grade_5_section || '待诊断';

  const tsiVal = result?.cross_methods?.tsi?.tsi ?? currentRun?.summary?.tsi ?? null;
  const cloudLevel =
    result?.cross_methods?.cloud_copula?.level ?? currentRun?.summary?.cloud_copula_level ?? null;

  const verifyPassed =
    currentRun?.status === 'DELIVERED' || currentRun?.summary?.verify_passed === true;
  const roundsText = currentRun
    ? `独立验算 · ${currentRun.rounds} 轮${currentRun.duration_s ? ` ${currentRun.duration_s.toFixed(1)}s` : ''}`
    : '独立确定性验算';
  const verifyLabel = verifyPassed
    ? '零偏差通过'
    : currentRun?.status === 'FAILED'
    ? '未收敛拦截'
    : currentRun?.status === 'AWAITING_VISION_CONFIRM'
    ? '待人工复核'
    : '等待启动';

  const handleJumpSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const num = Number(jumpInput);
    if (!Number.isNaN(num)) {
      onJumpRing(num);
    }
  };

  return (
    <>
      {/* Layer 0: Single Persistent 100vw x 100dvh 3D LiDAR Stage */}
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
      />

      {/* Layer 1: Subtle Grain + Studio Vignette */}
      <MineralNoiseOverlay />

      {/* Layer 3: 2D Unfolded CAD Matrix (when viewMode === 'unfold2d') */}
      {!isEntryView && viewMode === 'unfold2d' && (
        <UnfoldCanvas2D
          allRings={allRings}
          ringResults={ringResults}
          liveRingGrades={liveRingGrades}
          countermeasureSections={countermeasureSections}
          filterGrade={filterGrade}
          selectedRingId={selectedRingId}
          inspectorCollapsed={inspectorCollapsed}
          onSelectRing={onSelectRing}
        />
      )}

      {/* Layer 5C: Bottom-Center Floating Telemetry & Filter Capsule */}
      {!isEntryView && (
        <section
          id="bottom-telemetry-dock"
          aria-label="核心诊断读数与环号筛选"
          className="glass-surface pointer-events-auto fixed bottom-4 left-1/2 z-[16] inline-flex h-[54px] items-center gap-0.5 rounded-[12px] px-2 transition-transform duration-200"
          style={{
            transform: inspectorCollapsed
              ? 'translateX(-50%)'
              : 'translateX(calc(-50% - 154px))',
            maxWidth: inspectorCollapsed ? 'calc(100vw - 140px)' : 'calc(100vw - 418px)',
          }}
        >
          <button
            type="button"
            onClick={() => onClickKpiTrace('metric:interval_level', grade5Section?.start_ring ?? 112)}
            className="press-btn flex flex-col justify-center whitespace-nowrap rounded-[7px] px-2.5 py-1 text-left hover:bg-white/[0.05] min-[1400px]:px-3"
          >
            <span className="text-[10.5px] leading-tight text-[#627084]">区间综合等级</span>
            <span
              className={`tabular-nums mt-0.5 text-[13.5px] font-semibold leading-snug ${
                intervalLevel === 5 ? 'text-[#FF6B72]' : 'text-[#F1F4F8]'
              }`}
            >
              {intervalLevel ? `${intervalLevel} 级` : '待评定'}
            </span>
          </button>

          <span className="mx-0.5 h-[26px] w-px shrink-0 bg-white/[0.085]" aria-hidden="true" />

          <button
            type="button"
            onClick={() => onClickKpiTrace('metric:grade_5_section', grade5Section?.start_ring ?? 112)}
            className="press-btn flex flex-col justify-center whitespace-nowrap rounded-[7px] px-2.5 py-1 text-left hover:bg-white/[0.05] min-[1400px]:px-3"
          >
            <span className="text-[10.5px] leading-tight text-[#627084]">5 级大修环段</span>
            <span className="mono mt-0.5 text-[13.5px] font-semibold leading-snug text-[#FF6B72]">
              {grade5SectionText}
            </span>
          </button>

          <span className="mx-0.5 h-[26px] w-px shrink-0 bg-white/[0.085]" aria-hidden="true" />

          <button
            type="button"
            onClick={() => onClickKpiTrace('metric:tsi')}
            className="press-btn flex flex-col justify-center whitespace-nowrap rounded-[7px] px-2.5 py-1 text-left hover:bg-white/[0.05] min-[1400px]:px-3"
          >
            <span className="text-[10.5px] leading-tight text-[#627084]">TSI 服役指数</span>
            <span className="mono mt-0.5 text-[13.5px] font-semibold leading-snug text-[#F1F4F8]">
              {tsiVal !== null ? tsiVal.toFixed(2) : '待计算'}
            </span>
          </button>

          <span className="mx-0.5 h-[26px] w-px shrink-0 bg-white/[0.085]" aria-hidden="true" />

          <button
            type="button"
            onClick={() => onClickKpiTrace('metric:cloud_copula')}
            className="press-btn flex flex-col justify-center whitespace-nowrap rounded-[7px] px-2.5 py-1 text-left hover:bg-white/[0.05] min-[1400px]:px-3"
          >
            <span className="text-[10.5px] leading-tight text-[#627084]">云-Copula 等级</span>
            <span className="mt-0.5 text-[13.5px] font-semibold leading-snug text-[#F08A58]">
              {cloudLevel ? `${cloudLevel} 级` : '待计算'}
            </span>
          </button>

          <span className="mx-0.5 h-[26px] w-px shrink-0 bg-white/[0.085]" aria-hidden="true" />

          <button
            type="button"
            onClick={() => onClickKpiTrace('metric:interval_level')}
            className="press-btn flex flex-col justify-center whitespace-nowrap rounded-[7px] px-2.5 py-1 text-left hover:bg-white/[0.05] min-[1400px]:px-3"
          >
            <span className="text-[10.5px] leading-tight text-[#627084]">{roundsText}</span>
            <span
              className={`mt-0.5 text-[13.5px] font-semibold leading-snug ${
                verifyPassed ? 'text-[#6EE7B7]' : 'text-[#D4963A]'
              }`}
            >
              {verifyLabel}
            </span>
          </button>

          <span className="mx-0.5 h-[26px] w-px shrink-0 bg-white/[0.085]" aria-hidden="true" />

          {/* Grade Filter Pills */}
          <div role="group" aria-label="病害等级过滤" className="inline-flex items-center gap-1 px-1">
            <button
              type="button"
              aria-pressed={filterGrade === 'all'}
              onClick={() => onChangeFilter('all')}
              className={`press-btn h-[26px] whitespace-nowrap rounded-[6px] border px-2 text-[11.5px] font-medium ${
                filterGrade === 'all'
                  ? 'border-[#3B82F6]/45 bg-[#3B82F6]/15 text-[#BFDBFE]'
                  : 'border-transparent text-[#98A4B5] hover:bg-white/[0.05] hover:text-[#F1F4F8]'
              }`}
            >
              全部
            </button>

            <button
              type="button"
              aria-pressed={filterGrade === '5'}
              onClick={() => onChangeFilter('5')}
              className={`press-btn h-[26px] whitespace-nowrap rounded-[6px] border px-2 text-[11.5px] font-medium ${
                filterGrade === '5'
                  ? 'border-[#E5484D]/45 bg-[#E5484D]/15 text-[#FECACA]'
                  : 'border-transparent text-[#98A4B5] hover:bg-white/[0.05] hover:text-[#F1F4F8]'
              }`}
            >
              5 级{grade5Rings > 0 ? ` (${grade5Rings})` : ''}
            </button>

            <button
              type="button"
              aria-pressed={filterGrade === 'redline'}
              onClick={() => onChangeFilter('redline')}
              className={`press-btn h-[26px] whitespace-nowrap rounded-[6px] border px-2 text-[11.5px] font-medium ${
                filterGrade === 'redline'
                  ? 'border-[#DF6B3B]/45 bg-[#DF6B3B]/15 text-[#FED7AA]'
                  : 'border-transparent text-[#98A4B5] hover:bg-white/[0.05] hover:text-[#F1F4F8]'
              }`}
            >
              红线
            </button>

            <button
              id="btn-reset-filter"
              type="button"
              disabled={filterGrade === 'all'}
              onClick={() => onChangeFilter('all')}
              className="press-btn h-[26px] whitespace-nowrap rounded-[6px] border border-white/[0.08] px-2 text-[11px] text-[#98A4B5] hover:bg-white/[0.06] hover:text-[#F1F4F8] disabled:cursor-default disabled:opacity-30"
            >
              重置筛选
            </button>
          </div>

          <form onSubmit={handleJumpSubmit} className="ml-1 inline-flex items-center gap-1">
            <input
              id="ring-jump-input"
              type="number"
              value={jumpInput}
              onChange={(e) => setJumpInput(e.target.value)}
              aria-label="输入环号快速定位"
              className="mono h-[26px] w-[54px] rounded-[6px] border border-white/[0.085] bg-[#06080C]/65 px-1.5 text-[11.5px] text-[#F1F4F8] outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6]"
            />
            <button
              type="submit"
              className="press-btn h-[26px] whitespace-nowrap rounded-[5px] border border-white/[0.085] bg-white/[0.045] px-2 text-[11px] font-medium text-[#F1F4F8] hover:bg-white/[0.09]"
            >
              定位
            </button>
          </form>
        </section>
      )}
    </>
  );
};
