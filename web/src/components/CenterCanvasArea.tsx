import React, { useMemo, useState } from 'react';
import {
  Box,
  Compass,
  Grid,
  Layers,
  RotateCcw,
  Search,
  ShieldAlert,
  X,
} from 'lucide-react';
import { GRADE_COLORS } from '../constants';
import type {
  CountermeasureSection,
  EvalResultBundle,
  GradeFilter,
  RingEvalResult,
  ViewMode,
  VisionEvidence,
} from '../types';
import { TunnelCanvas3D, type CameraFocusCommand } from './TunnelCanvas3D';
import { UnfoldCanvas2D } from './UnfoldCanvas2D';

interface CenterCanvasAreaProps {
  isEntryView: boolean;
  rings: number[];
  ringResultMap: Map<number, RingEvalResult>;
  liveGrades: Map<number, number>;
  liveRedlineRings: Set<number>;
  anomalyRings: Set<number>;
  scanningRingIndex: number | null;
  sections: CountermeasureSection[];
  photos: VisionEvidence[];
  result: EvalResultBundle | null;
  verifyPassed: boolean | null;
  rounds: number;
  elapsedS: number | null;
  viewMode: ViewMode;
  webglFailed: boolean;
  gradeFilter: GradeFilter;
  selectedRingId: number | null;
  focusCommand: CameraFocusCommand | null;
  resetCameraNonce: number;
  jointType?: string;
  onViewModeChange: (mode: ViewMode) => void;
  onGradeFilterChange: (filter: GradeFilter) => void;
  onJumpToRing: (ringId: number) => void;
  onSelectRing: (ringId: number) => void;
  onResetCamera: () => void;
  onWebGLUnavailable: () => void;
  onTraceMetric: (traceId: string) => void;
}

const FILTER_CHIPS: Array<{ id: GradeFilter; label: string }> = [
  { id: 'all', label: '全部' },
  { id: '5', label: '5 级' },
  { id: '4', label: '4 级' },
  { id: '3', label: '3 级' },
  { id: '1-2', label: '1-2 级' },
];

export const CenterCanvasArea: React.FC<CenterCanvasAreaProps> = ({
  isEntryView,
  rings,
  ringResultMap,
  liveGrades,
  liveRedlineRings,
  anomalyRings,
  scanningRingIndex,
  sections,
  photos,
  result,
  verifyPassed,
  rounds,
  elapsedS,
  viewMode,
  webglFailed,
  gradeFilter,
  selectedRingId,
  focusCommand,
  resetCameraNonce,
  jointType,
  onViewModeChange,
  onGradeFilterChange,
  onJumpToRing,
  onSelectRing,
  onResetCamera,
  onWebGLUnavailable,
  onTraceMetric,
}) => {
  const [jumpInput, setJumpInput] = useState('');

  const effectiveRingList = useMemo(
    () => (rings.length > 0 ? rings : Array.from({ length: 81 }, (_, i) => 100 + i)),
    [rings]
  );

  const matchedRingCount = useMemo(() => {
    if (gradeFilter === 'all') return effectiveRingList.length;
    let count = 0;
    for (const rid of effectiveRingList) {
      const g = ringResultMap.get(rid)?.thir ?? liveGrades.get(rid) ?? null;
      if (g === null) continue;
      if (gradeFilter === '1-2') {
        if (g === 1 || g === 2) count += 1;
      } else if (String(g) === gradeFilter) {
        count += 1;
      }
    }
    return count;
  }, [effectiveRingList, ringResultMap, liveGrades, gradeFilter]);

  const grade5SectionText = useMemo(() => {
    const secs = result?.countermeasure_sections ?? sections;
    const g5 = secs.filter((s) => s.grade === 5);
    if (g5.length === 0) return '-';
    return g5.map((s) => `${s.start_ring}~${s.end_ring} 环`).join('、');
  }, [result, sections]);

  const firstGrade5TraceId = useMemo(() => {
    const secs = result?.countermeasure_sections ?? sections;
    const g5 = secs.find((s) => s.grade === 5);
    return g5 ? `section:${g5.start_ring}-${g5.end_ring}` : 'metric:grade_5_section';
  }, [result, sections]);

  const handleJumpSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const num = Number(jumpInput.trim());
    if (!Number.isNaN(num) && effectiveRingList.includes(num)) {
      onJumpToRing(num);
    }
  };

  const show2D = !isEntryView && (viewMode === 'unfold2d' || webglFailed);
  const canResetFilter = gradeFilter !== 'all';

  return (
    <main
      id="center-canvas-area"
      className="flex-1 min-w-0 h-full relative flex flex-col overflow-hidden bg-[#F4F6F8]"
    >
      {/* Floating Canvas Toolbar (only visible in workbench mode) */}
      {!isEntryView && (
        <div
          id="canvas-floating-toolbar"
          className="absolute top-3 left-3 right-3 z-10 flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-[8px] floating-toolbar flex-wrap"
        >
          {/* Left: View mode switcher */}
          <div className="inline-flex items-center bg-[#EAEFF3] p-0.5 rounded-[6px] shrink-0">
            <button
              id="btn-view-cutaway3d"
              type="button"
              disabled={webglFailed}
              onClick={() => onViewModeChange('cutaway3d')}
              className={`inline-flex items-center gap-1.5 h-7 px-2.5 rounded-[5px] text-[12px] font-medium ${
                viewMode === 'cutaway3d' && !webglFailed
                  ? 'bg-[#FAFBFD] text-[#1D5A96] shadow-sm'
                  : 'text-[#465260]'
              } ${webglFailed ? 'opacity-45 cursor-default' : ''}`}
            >
              <Layers className="w-[14px] h-[14px]" strokeWidth={2} />
              <span>三维半剖</span>
            </button>
            <button
              id="btn-view-full3d"
              type="button"
              disabled={webglFailed}
              onClick={() => onViewModeChange('full3d')}
              className={`inline-flex items-center gap-1.5 h-7 px-2.5 rounded-[5px] text-[12px] font-medium ${
                viewMode === 'full3d' && !webglFailed
                  ? 'bg-[#FAFBFD] text-[#1D5A96] shadow-sm'
                  : 'text-[#465260]'
              } ${webglFailed ? 'opacity-45 cursor-default' : ''}`}
            >
              <Box className="w-[14px] h-[14px]" strokeWidth={2} />
              <span>三维整环</span>
            </button>
            <button
              id="btn-view-unfold2d"
              type="button"
              onClick={() => onViewModeChange('unfold2d')}
              className={`inline-flex items-center gap-1.5 h-7 px-2.5 rounded-[5px] text-[12px] font-medium ${
                viewMode === 'unfold2d' || webglFailed
                  ? 'bg-[#FAFBFD] text-[#1D5A96] shadow-sm'
                  : 'text-[#465260]'
              }`}
            >
              <Grid className="w-[14px] h-[14px]" strokeWidth={2} />
              <span>二维展布图</span>
            </button>
          </div>

          {/* Center-Left: Ring Jump Input */}
          <form onSubmit={handleJumpSubmit} className="inline-flex items-center gap-1 shrink-0">
            <div className="inline-flex items-center h-7 px-2 rounded-[6px] bg-[#FAFBFD] border border-[rgba(20,27,36,0.16)]">
              <Search className="w-[13px] h-[13px] text-[#6D7A89] mr-1 shrink-0" strokeWidth={2} />
              <input
                id="input-jump-ring"
                type="text"
                inputMode="numeric"
                value={jumpInput}
                onChange={(e) => setJumpInput(e.target.value)}
                placeholder="环号如 112"
                aria-label="输入环号定位"
                className="w-[74px] bg-transparent text-[12px] text-[#141B24] placeholder:text-[#6D7A89] font-mono-num focus:outline-none"
              />
            </div>
            <button
              id="btn-jump-ring"
              type="submit"
              className="btn-surface h-7 px-2 rounded-[6px] text-[12px] font-medium text-[#141B24]"
            >
              定位
            </button>
          </form>

          {/* Center-Right: Grade Filter Chips + Fixed-width Count + Honest Reset */}
          <div className="inline-flex items-center gap-1 shrink-0">
            {FILTER_CHIPS.map((chip) => {
              const active = gradeFilter === chip.id;
              return (
                <button
                  key={chip.id}
                  id={`btn-filter-${chip.id}`}
                  type="button"
                  onClick={() => onGradeFilterChange(chip.id)}
                  className={`h-7 px-2 rounded-[6px] text-[12px] font-medium font-mono-num border ${
                    active
                      ? 'bg-[#1D5A96] text-[#FAFBFD] border-[#1D5A96]'
                      : 'bg-[#FAFBFD] text-[#465260] border-[rgba(20,27,36,0.12)]'
                  }`}
                >
                  {chip.label}
                </button>
              );
            })}

            <span
              id="filter-count-readout"
              className="inline-flex items-center justify-center min-w-[72px] h-7 px-2 rounded-[6px] bg-[#EAEFF3] text-[12px] font-medium text-[#465260] font-mono-num"
            >
              {matchedRingCount}/{effectiveRingList.length} 环
            </span>

            <button
              id="btn-reset-filter"
              type="button"
              disabled={!canResetFilter}
              aria-disabled={!canResetFilter}
              onClick={() => onGradeFilterChange('all')}
              className={`btn-surface inline-flex items-center gap-1 h-7 px-2 rounded-[6px] text-[12px] font-medium ${
                canResetFilter ? 'text-[#141B24]' : 'opacity-45 cursor-default text-[#6D7A89]'
              }`}
            >
              <X className="w-[13px] h-[13px]" strokeWidth={2} />
              <span>重置筛选</span>
            </button>
          </div>

          {/* Right: Camera Reset + 5-Grade Compact Legend */}
          <div className="inline-flex items-center gap-2 shrink-0">
            <div className="hidden xl:inline-flex items-center gap-1.5 pr-1">
              {[1, 2, 3, 4, 5].map((g) => (
                <span
                  key={g}
                  className="inline-flex items-center gap-1 text-[11px] text-[#465260] font-mono-num"
                >
                  <span
                    className="w-2.5 h-2.5 rounded-[2px] inline-block"
                    style={{ backgroundColor: GRADE_COLORS[g].main }}
                  />
                  <span>{g}级</span>
                </span>
              ))}
            </div>

            {!show2D && (
              <button
                id="btn-reset-camera"
                type="button"
                onClick={onResetCamera}
                title="复位三维视角"
                className="btn-surface inline-flex items-center gap-1 h-7 px-2 rounded-[6px] text-[12px] font-medium text-[#465260]"
              >
                <RotateCcw className="w-[13px] h-[13px]" strokeWidth={2} />
                <span>复位</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* WebGL Fallback Banner */}
      {!isEntryView && webglFailed && (
        <div
          id="webgl-fallback-banner"
          className="absolute top-[60px] left-3 right-3 z-10 px-3 py-1.5 rounded-[6px] bg-[#FBF3E2] border border-[#B57614] text-[#141B24] text-[12px] inline-flex items-center gap-2"
        >
          <Compass className="w-[15px] h-[15px] text-[#B57614] shrink-0" strokeWidth={2} />
          <span>当前图形上下文不可用，已自动切换为二维管片展布视图，全部筛选与溯源功能保持同步。</span>
        </div>
      )}

      {/* Main Spatial Viewport: Shared Persistent 3D Engine + 2D Unfold Switch */}
      <div className="flex-1 min-h-0 relative w-full h-full">
        {/* NEVER UNMOUNT TunnelCanvas3D between Entry View and Workbench! */}
        <div
          className="absolute inset-0 w-full h-full"
          hidden={show2D}
        >
          <TunnelCanvas3D
            rings={effectiveRingList}
            ringResultMap={ringResultMap}
            liveGrades={liveGrades}
            liveRedlineRings={liveRedlineRings}
            anomalyRings={anomalyRings}
            scanningRingIndex={scanningRingIndex}
            sections={sections}
            photos={photos}
            viewMode={viewMode}
            gradeFilter={gradeFilter}
            selectedRingId={selectedRingId}
            isEntryView={isEntryView}
            focusCommand={focusCommand}
            resetCameraNonce={resetCameraNonce}
            jointType={jointType}
            onSelectRing={onSelectRing}
            onWebGLUnavailable={onWebGLUnavailable}
          />
        </div>

        <div className="absolute inset-0 w-full h-full" hidden={!show2D}>
          <UnfoldCanvas2D
            rings={effectiveRingList}
            ringResultMap={ringResultMap}
            liveGrades={liveGrades}
            liveRedlineRings={liveRedlineRings}
            anomalyRings={anomalyRings}
            sections={sections}
            photos={photos}
            gradeFilter={gradeFilter}
            selectedRingId={selectedRingId}
            onSelectRing={onSelectRing}
          />
        </div>
      </div>

      {/* Bottom 64px 5-KPI Equal-Width Readout Strip (workbench only) */}
      {!isEntryView && (
        <div
          id="kpi-readout-bar"
          className="h-[64px] shrink-0 bg-[#FAFBFD] border-t border-[rgba(20,27,36,0.09)] grid grid-cols-5 divide-x divide-[rgba(20,27,36,0.09)] z-10"
        >
          {/* KPI 1: Interval Level */}
          <button
            id="kpi-interval-level"
            type="button"
            onClick={() => onTraceMetric('metric:interval_level')}
            className="btn-ghost px-2.5 min-[1400px]:px-3.5 py-2 text-left flex flex-col justify-center min-w-0"
          >
            <div className="text-[11px] text-[#6D7A89] inline-flex items-center gap-1 whitespace-nowrap">
              <span>区间综合等级</span>
              {result?.redline_triggered && (
                <ShieldAlert className="w-[12px] h-[12px] text-[#C75126] shrink-0" strokeWidth={2} />
              )}
            </div>
            <div
              className="text-[18px] min-[1400px]:text-[20px] leading-[1.2] font-bold font-mono-num whitespace-nowrap mt-0.5"
              style={{
                color: result?.interval_level
                  ? GRADE_COLORS[result.interval_level]?.main ?? '#141B24'
                  : '#6D7A89',
              }}
            >
              {result?.interval_level ? `${result.interval_level} 级` : '-'}
            </div>
          </button>

          {/* KPI 2: Grade 5 Countermeasure Section */}
          <button
            id="kpi-grade5-section"
            type="button"
            onClick={() => onTraceMetric(firstGrade5TraceId)}
            className="btn-ghost px-2.5 min-[1400px]:px-3.5 py-2 text-left flex flex-col justify-center min-w-0"
          >
            <div className="text-[11px] text-[#6D7A89] whitespace-nowrap">5 级对策环段</div>
            <div
              className="text-[14px] min-[1400px]:text-[17px] leading-[1.25] font-bold font-mono-num whitespace-nowrap mt-0.5"
              style={{
                color: grade5SectionText !== '-' ? GRADE_COLORS[5].main : '#6D7A89',
              }}
            >
              {grade5SectionText}
            </div>
          </button>

          {/* KPI 3: TSI Index */}
          <button
            id="kpi-tsi-index"
            type="button"
            onClick={() => onTraceMetric('metric:tsi')}
            className="btn-ghost px-2.5 min-[1400px]:px-3.5 py-2 text-left flex flex-col justify-center min-w-0"
          >
            <div className="text-[11px] text-[#6D7A89] whitespace-nowrap">TSI 服役指数</div>
            <div className="text-[18px] min-[1400px]:text-[20px] leading-[1.2] font-bold font-mono-num text-[#141B24] whitespace-nowrap mt-0.5">
              {result?.cross_methods?.tsi?.tsi !== undefined
                ? result.cross_methods.tsi.tsi.toFixed(2)
                : '-'}
            </div>
          </button>

          {/* KPI 4: Cloud-Copula Level */}
          <button
            id="kpi-cloud-copula"
            type="button"
            onClick={() => onTraceMetric('metric:cloud_copula')}
            className="btn-ghost px-2.5 min-[1400px]:px-3.5 py-2 text-left flex flex-col justify-center min-w-0"
          >
            <div className="text-[11px] text-[#6D7A89] whitespace-nowrap">云-Copula 等级</div>
            <div className="text-[18px] min-[1400px]:text-[20px] leading-[1.2] font-bold font-mono-num text-[#1D5A96] whitespace-nowrap mt-0.5">
              {result?.cross_methods?.cloud_copula?.level
                ? `${result.cross_methods.cloud_copula.level} 级`
                : '-'}
            </div>
          </button>

          {/* KPI 5: Independent Verifier Status */}
          <button
            id="kpi-verifier-status"
            type="button"
            onClick={() => onTraceMetric('metric:interval_level')}
            className="btn-ghost px-2.5 min-[1400px]:px-3.5 py-2 text-left flex flex-col justify-center min-w-0"
          >
            <div className="text-[11px] text-[#6D7A89] font-mono-num whitespace-nowrap">
              {verifyPassed !== null
                ? `独立验算 · ${rounds}轮${elapsedS !== null ? ` ${elapsedS.toFixed(1)}s` : ''}`
                : '独立验算状态'}
            </div>
            <div
              className="text-[14px] min-[1400px]:text-[16px] leading-[1.3] font-bold whitespace-nowrap mt-0.5"
              style={{
                color:
                  verifyPassed === true
                    ? GRADE_COLORS[1].main
                    : verifyPassed === false
                      ? GRADE_COLORS[5].main
                      : '#6D7A89',
              }}
            >
              {verifyPassed === true
                ? '零偏差通过'
                : verifyPassed === false
                  ? '存在偏差'
                  : '-'}
            </div>
          </button>
        </div>
      )}
    </main>
  );
};
