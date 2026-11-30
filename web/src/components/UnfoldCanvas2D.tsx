import React, { useMemo } from 'react';
import { GRADE_COLORS, SEGMENT_BLOCKS } from '../constants';
import type { CountermeasureSection, GradeFilter, LiveRingGrade, RingEvalResult } from '../types';

export interface UnfoldCanvas2DProps {
  allRings: number[];
  ringResults: RingEvalResult[];
  liveRingGrades: LiveRingGrade[];
  countermeasureSections: CountermeasureSection[];
  filterGrade: GradeFilter;
  selectedRingId: number | null;
  inspectorCollapsed: boolean;
  onSelectRing: (ringId: number, blockId?: string) => void;
}

export const UnfoldCanvas2D: React.FC<UnfoldCanvas2DProps> = ({
  allRings,
  ringResults,
  liveRingGrades,
  countermeasureSections,
  filterGrade,
  selectedRingId,
  inspectorCollapsed,
  onSelectRing,
}) => {
  const resultByRing = useMemo(() => new Map(ringResults.map((r) => [r.ring_id, r])), [ringResults]);
  const liveByRing = useMemo(() => new Map(liveRingGrades.map((g) => [g.ring_id, g])), [liveRingGrades]);

  const baseRings = useMemo(() => {
    if (allRings.length > 0) return allRings;
    if (ringResults.length > 0) return ringResults.map((r) => r.ring_id);
    return Array.from({ length: 81 }, (_, i) => 100 + i);
  }, [allRings, ringResults]);

  const filteredRings = useMemo(() => {
    return baseRings.filter((rid) => {
      if (filterGrade === 'all') return true;
      const rr = resultByRing.get(rid);
      const lg = liveByRing.get(rid);
      const grade = rr?.thir ?? lg?.thir ?? 0;
      const isRl = Boolean(rr?.redline_triggered || lg?.redline_triggered);
      if (filterGrade === '5') return grade === 5;
      if (filterGrade === '4') return grade === 4;
      if (filterGrade === '3') return grade === 3;
      if (filterGrade === '1-2') return grade === 1 || grade === 2;
      if (filterGrade === 'redline') return isRl;
      return true;
    });
  }, [baseRings, resultByRing, liveByRing, filterGrade]);

  const cellW = filteredRings.length > 180 ? 6 : 11;
  const cellH = 26;
  const gapX = filteredRings.length > 180 ? 1 : 1.5;
  const gapY = 4;
  const padL = 44;
  const padT = 26;
  const svgW = Math.max(680, padL + filteredRings.length * (cellW + gapX) + 28);
  const svgH = padT + SEGMENT_BLOCKS.length * (cellH + gapY) + 34;

  const sectionSummary = useMemo(() => {
    if (countermeasureSections.length === 0) {
      return '5.0.9 对策区段：等待诊断或回放生成';
    }
    return (
      '5.0.9 对策区段：' +
      countermeasureSections
        .map((s) => `${s.start_ring}~${s.end_ring} 环（${s.grade} 级）`)
        .join(' · ')
    );
  }, [countermeasureSections]);

  return (
    <section
      id="unfold-2d-layer"
      data-testid="unfold-2d-view"
      aria-label="二维国标盾构管片展布图"
      className={`fixed inset-0 z-[6] flex items-center justify-center bg-[#090B0F]/92 pb-[92px] pl-[74px] pt-[76px] backdrop-blur-[18px] transition-[padding] duration-200 ${
        inspectorCollapsed ? 'pr-[74px]' : 'pr-[390px]'
      }`}
    >
      <div className="glass-surface flex max-h-full w-full max-w-[1060px] flex-col rounded-[12px] px-[22px] pb-[18px] pt-5">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/[0.085] pb-3.5">
          <div className="min-w-0">
            <h2 className="m-0 text-[15px] font-semibold text-[#F1F4F8]">
              盾构管片环向展布图（T/CECS 788-2020 附录 C 图 C.0.13）
            </h2>
            <p className="mt-1 text-[12px] text-[#98A4B5]">
              第 {baseRings[0]}~{baseRings[baseRings.length - 1]} 环 · 6 块错缝管片（F / L1 / L2 / B1 / B2 / B3）· 点击任意管片联动单环四级溯源
            </p>
          </div>

          <div className="flex shrink-0 items-center gap-3 text-[11.5px] text-[#98A4B5]">
            <span
              id="unfold-ring-counter"
              className="mono rounded-[4px] bg-white/[0.07] px-2 py-0.5 text-[11px] text-[#F1F4F8]"
            >
              显示 {filteredRings.length} / {baseRings.length} 环
            </span>
            {[1, 2, 3, 4, 5].map((g) => (
              <span key={g} className="inline-flex items-center gap-1 whitespace-nowrap">
                <span
                  className="inline-block h-2 w-2 rounded-[2px]"
                  style={{ backgroundColor: GRADE_COLORS[g].main }}
                />
                <span>{g} 级</span>
              </span>
            ))}
          </div>
        </div>

        <div className="scroller mt-3.5 min-h-0 flex-1 overflow-auto">
          {filteredRings.length === 0 ? (
            <div className="flex h-[220px] items-center justify-center text-[13px] text-[#98A4B5]">
              当前筛选条件下无匹配管片环，点击底部「全部」恢复完整展布图。
            </div>
          ) : (
            <svg
              id="unfold-svg"
              viewBox={`0 0 ${svgW} ${svgH}`}
              style={{ width: `${svgW}px`, height: `${svgH}px` }}
              role="img"
              aria-label="盾构管片展布矩阵"
            >
              {SEGMENT_BLOCKS.map((seg, sIdx) => (
                <text
                  key={seg}
                  x={10}
                  y={padT + sIdx * (cellH + gapY) + 17}
                  fill="#98A4B5"
                  fontSize="11"
                  fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                  fontWeight={600}
                >
                  {seg}
                </text>
              ))}

              {filteredRings.map((rid, idx) => {
                const x = padL + idx * (cellW + gapX);
                const isSel = rid === selectedRingId;
                const rr = resultByRing.get(rid);
                const lg = liveByRing.get(rid);
                const ringGrade = rr?.thir ?? lg?.thir ?? 0;

                const blockGrade = new Map<string, number>();
                if (rr) {
                  for (const d of rr.defects) {
                    const prev = blockGrade.get(d.block_id) ?? 0;
                    if (d.grade > prev) blockGrade.set(d.block_id, d.grade);
                  }
                }

                const showTick =
                  filteredRings.length <= 25 ||
                  isSel ||
                  idx % (filteredRings.length > 180 ? 25 : 5) === 0;

                return (
                  <g key={rid}>
                    {showTick && (
                      <text
                        x={x + cellW / 2}
                        y={15}
                        textAnchor="middle"
                        fill={isSel ? '#60A5FA' : '#627084'}
                        fontSize="9.5"
                        fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                      >
                        {rid}
                      </text>
                    )}

                    {SEGMENT_BLOCKS.map((seg, sIdx) => {
                      const y = padT + sIdx * (cellH + gapY);
                      const bg = blockGrade.get(seg);
                      const fill = bg
                        ? GRADE_COLORS[bg]?.main ?? '#3E9B76'
                        : ringGrade === 5
                        ? 'rgba(229, 72, 77, 0.22)'
                        : ringGrade === 4
                        ? 'rgba(223, 107, 59, 0.20)'
                        : ringGrade === 3
                        ? 'rgba(212, 150, 58, 0.16)'
                        : 'rgba(148, 163, 184, 0.12)';
                      return (
                        <rect
                          key={`${rid}-${seg}`}
                          className="unfold-cell cursor-pointer transition-opacity hover:brightness-125"
                          data-ring={rid}
                          x={x}
                          y={y}
                          width={cellW}
                          height={cellH}
                          rx={2}
                          fill={fill}
                          stroke={isSel ? '#60A5FA' : 'rgba(255,255,255,0.06)'}
                          strokeWidth={isSel ? 1.4 : 0.6}
                          onClick={() => onSelectRing(rid, seg)}
                        >
                          <title>
                            第 {rid} 环 {seg} 块 · THIR {ringGrade > 0 ? `${ringGrade} 级` : '未评定'}
                          </title>
                        </rect>
                      );
                    })}
                  </g>
                );
              })}

              <text
                x={padL}
                y={svgH - 10}
                fill="#627084"
                fontSize="10.5"
                fontFamily="system-ui, sans-serif"
              >
                {sectionSummary}
              </text>
            </svg>
          )}
        </div>
      </div>
    </section>
  );
};
