import React, { useMemo } from 'react';
import { GRADE_COLORS, SEGMENT_BLOCKS, SEGMENT_BLOCK_NAMES, UNEVALUATED_COLOR } from '../constants';
import type {
  CountermeasureSection,
  GradeFilter,
  RingEvalResult,
  VisionEvidence,
} from '../types';

interface UnfoldCanvas2DProps {
  rings: number[];
  ringResultMap: Map<number, RingEvalResult>;
  liveGrades: Map<number, number>;
  liveRedlineRings: Set<number>;
  anomalyRings: Set<number>;
  sections: CountermeasureSection[];
  photos: VisionEvidence[];
  gradeFilter: GradeFilter;
  selectedRingId: number | null;
  onSelectRing: (ringId: number) => void;
}

function matchesFilter(grade: number | null, filter: GradeFilter): boolean {
  if (filter === 'all') return true;
  if (grade === null) return false;
  if (filter === '1-2') return grade === 1 || grade === 2;
  return String(grade) === filter;
}

export const UnfoldCanvas2D: React.FC<UnfoldCanvas2DProps> = ({
  rings,
  ringResultMap,
  liveGrades,
  liveRedlineRings,
  anomalyRings,
  sections,
  photos,
  gradeFilter,
  selectedRingId,
  onSelectRing,
}) => {
  const ringList = useMemo(
    () => (rings.length > 0 ? rings : Array.from({ length: 81 }, (_, i) => 100 + i)),
    [rings]
  );

  const visibleRings = useMemo(() => {
    if (gradeFilter === 'all') return ringList;
    return ringList.filter((rid) => {
      const g = ringResultMap.get(rid)?.thir ?? liveGrades.get(rid) ?? null;
      return matchesFilter(g, gradeFilter);
    });
  }, [ringList, ringResultMap, liveGrades, gradeFilter]);

  const photoByRingBlock = useMemo(() => {
    const map = new Map<string, VisionEvidence>();
    photos.forEach((p) => {
      if (p.status !== 'REJECTED') {
        map.set(`${p.ring_id}:${p.block_id}`, p);
      }
    });
    return map;
  }, [photos]);

  const cellW = visibleRings.length > 160 ? 12 : visibleRings.length > 90 ? 18 : 22;
  const cellH = 44;
  const leftLabelW = 92;
  const topHeaderH = 48;
  const bottomFooterH = 34;
  const svgW = Math.max(760, leftLabelW + visibleRings.length * cellW + 24);
  const svgH = topHeaderH + SEGMENT_BLOCKS.length * cellH + bottomFooterH;

  return (
    <div
      data-testid="unfold-canvas-2d"
      className="w-full h-full overflow-auto px-4 pt-[132px] min-[1400px]:pt-[112px] pb-20"
      style={{
        background: 'radial-gradient(ellipse at 50% 45%, #EDF1F5 0%, #E4E9EF 100%)',
      }}
    >
      <div className="bg-[#FAFBFD] border border-[rgba(20,27,36,0.09)] rounded-[8px] p-4 shadow-toolbar inline-block min-w-full">
        <div className="flex items-center justify-between gap-4 mb-3">
          <div>
            <h3 className="text-[14px] font-semibold text-[#141B24]">
              盾构管片环向展布图（T/CECS 788-2020 附录 C 图 C.0.13）
            </h3>
            <p className="text-[12px] text-[#6D7A89] tabular-nums">
              展示 {visibleRings.length} / {ringList.length} 环 · 纵轴为 F / L1 / L2 / B1 / B2 / B3 六块管片，点击任意单元格同步定位右侧单环病历与溯源
            </p>
          </div>
          {sections.length > 0 && (
            <div className="flex items-center gap-2 flex-wrap">
              {sections.map((sec) => {
                const gc = GRADE_COLORS[sec.grade];
                return (
                  <button
                    key={`${sec.start_ring}-${sec.end_ring}`}
                    type="button"
                    onClick={() => onSelectRing(sec.start_ring)}
                    className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-[4px] text-[12px] font-medium tabular-nums border"
                    style={{
                      backgroundColor: gc?.soft ?? '#EAEFF3',
                      color: gc?.main ?? '#141B24',
                      borderColor: 'rgba(20,27,36,0.1)',
                    }}
                  >
                    <span>
                      {sec.start_ring}~{sec.end_ring} 环 · {sec.grade} 级
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {visibleRings.length === 0 ? (
          <div className="py-16 text-center text-[13px] text-[#6D7A89]">
            当前筛选条件下无匹配管片环，请切换等级筛选或点击「重置筛选」恢复全部环段。
          </div>
        ) : (
          <div className="overflow-x-auto">
            <svg width={svgW} height={svgH} className="block select-none">
              {/* Countermeasure section header bars */}
              {sections.map((sec) => {
                const startIdx = visibleRings.findIndex((r) => r >= sec.start_ring);
                let endIdx = -1;
                for (let i = visibleRings.length - 1; i >= 0; i--) {
                  if (visibleRings[i] <= sec.end_ring) {
                    endIdx = i;
                    break;
                  }
                }
                if (startIdx < 0 || endIdx < startIdx) return null;
                const x = leftLabelW + startIdx * cellW;
                const w = (endIdx - startIdx + 1) * cellW;
                const gc = GRADE_COLORS[sec.grade]?.main ?? '#1D5A96';
                return (
                  <g key={`sec-${sec.start_ring}-${sec.end_ring}`}>
                    <rect x={x} y={6} width={w} height={18} rx={3} fill={gc} opacity={0.9} />
                    {w >= 72 && (
                      <text
                        x={x + w * 0.5}
                        y={18.5}
                        textAnchor="middle"
                        fill="#FAFBFD"
                        fontSize={11}
                        fontWeight={600}
                        className="font-mono-num"
                      >
                        {sec.start_ring}~{sec.end_ring} ({sec.grade}级)
                      </text>
                    )}
                  </g>
                );
              })}

              {/* Left segment block axis labels */}
              {SEGMENT_BLOCKS.map((blk, rowIdx) => {
                const y = topHeaderH + rowIdx * cellH;
                return (
                  <g key={blk}>
                    <rect
                      x={0}
                      y={y}
                      width={leftLabelW - 8}
                      height={cellH - 2}
                      rx={4}
                      fill="#EAEFF3"
                    />
                    <text
                      x={(leftLabelW - 8) * 0.5}
                      y={y + cellH * 0.5 + 3}
                      textAnchor="middle"
                      fill="#141B24"
                      fontSize={12}
                      fontWeight={600}
                    >
                      {SEGMENT_BLOCK_NAMES[blk]}
                    </text>
                  </g>
                );
              })}

              {/* Grid cells per ring x block */}
              {visibleRings.map((rid, colIdx) => {
                const x = leftLabelW + colIdx * cellW;
                const ringRes = ringResultMap.get(rid);
                const grade = ringRes?.thir ?? liveGrades.get(rid) ?? null;
                const isSelected = selectedRingId === rid;
                const isAnomaly = anomalyRings.has(rid);
                const hasRedline = Boolean(ringRes?.redline_triggered || liveRedlineRings.has(rid));
                const showTick =
                  colIdx === 0 ||
                  colIdx === visibleRings.length - 1 ||
                  rid % (visibleRings.length > 150 ? 25 : 5) === 0;

                return (
                  <g
                    key={rid}
                    data-ring-id={rid}
                    className="cursor-pointer"
                    onClick={() => onSelectRing(rid)}
                  >
                    {/* Ring number tick */}
                    {showTick && (
                      <text
                        x={x + cellW * 0.5}
                        y={topHeaderH - 8}
                        textAnchor="middle"
                        fill={isSelected ? '#1D5A96' : '#6D7A89'}
                        fontSize={10}
                        fontWeight={isSelected ? 700 : 500}
                        className="font-mono-num"
                      >
                        {rid}
                      </text>
                    )}

                    {SEGMENT_BLOCKS.map((blk, rowIdx) => {
                      const y = topHeaderH + rowIdx * cellH;
                      const blockDefects = ringRes?.defects.filter((d) => d.block_id === blk) ?? [];
                      const maxBlockGrade =
                        blockDefects.length > 0
                          ? Math.max(...blockDefects.map((d) => d.grade))
                          : grade;
                      const fillColor =
                        isAnomaly
                          ? GRADE_COLORS[5].main
                          : blockDefects.length > 0 && maxBlockGrade
                            ? GRADE_COLORS[maxBlockGrade]?.main ?? UNEVALUATED_COLOR
                            : grade
                              ? GRADE_COLORS[grade]?.soft ?? UNEVALUATED_COLOR
                              : '#EAEFF3';
                      const photo = photoByRingBlock.get(`${rid}:${blk}`);

                      return (
                        <g key={`${rid}-${blk}`}>
                          <rect
                            x={x + 1}
                            y={y + 1}
                            width={cellW - 2}
                            height={cellH - 4}
                            rx={2}
                            fill={fillColor}
                            stroke={isSelected ? '#1D5A96' : 'rgba(20,27,36,0.09)'}
                            strokeWidth={isSelected ? 1.5 : 0.75}
                          />
                          {blockDefects.length > 0 && cellW >= 16 && (
                            <circle
                              cx={x + cellW * 0.5}
                              cy={y + cellH * 0.5 - 1}
                              r={3}
                              fill="#FAFBFD"
                              opacity={0.92}
                            />
                          )}
                          {photo && (
                            <rect
                              x={x + cellW - 7}
                              y={y + 3}
                              width={5}
                              height={5}
                              rx={1}
                              fill={photo.needs_confirm ? '#B57614' : '#1D5A96'}
                            />
                          )}
                        </g>
                      );
                    })}

                    {/* Selected ring trim-line outline */}
                    {isSelected && (
                      <rect
                        x={x}
                        y={topHeaderH}
                        width={cellW}
                        height={SEGMENT_BLOCKS.length * cellH - 2}
                        rx={3}
                        fill="none"
                        stroke="#1D5A96"
                        strokeWidth={2}
                        className="animate-trim-line"
                      />
                    )}

                    {/* Anomaly dashed outline */}
                    {isAnomaly && (
                      <rect
                        x={x - 1}
                        y={topHeaderH - 1}
                        width={cellW + 2}
                        height={SEGMENT_BLOCKS.length * cellH}
                        rx={3}
                        fill="none"
                        stroke="#B42C32"
                        strokeWidth={2}
                        strokeDasharray="4 3"
                      />
                    )}

                    {/* 5.0.12 redline triangle bottom badge */}
                    {hasRedline && (
                      <polygon
                        points={`${x + cellW * 0.5},${svgH - 22} ${x + cellW * 0.5 - 5},${svgH - 10} ${x + cellW * 0.5 + 5},${svgH - 10}`}
                        fill="#C75126"
                      />
                    )}
                  </g>
                );
              })}
            </svg>
          </div>
        )}
      </div>
    </div>
  );
};
