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
  onSelectRing: (ringId: number, blockId?: string) => void;
  idPrefix?: string;
}

export const UnfoldCanvas2D: React.FC<UnfoldCanvas2DProps> = ({
  allRings,
  ringResults,
  liveRingGrades,
  countermeasureSections,
  filterGrade,
  selectedRingId,
  onSelectRing,
  idPrefix = 'unfold',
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

  // 按环数自适应格宽与间距，消除 20 环数字粘连与大面积留白
  const count = filteredRings.length;
  const cellW = count <= 24 ? 36 : count <= 50 ? 20 : count <= 120 ? 12 : 7;
  const gapX = count <= 24 ? 6 : count <= 50 ? 4 : count <= 120 ? 2 : 1.5;
  const cellH = 28;
  const gapY = 5;
  const padL = 48;
  const padT = 30;
  const contentW = padL + count * (cellW + gapX) + 32;
  const svgW = Math.max(760, contentW);
  const svgH = padT + SEGMENT_BLOCKS.length * (cellH + gapY) + 38;
  const stepPitch = cellW + gapX;
  const tickStep =
    count <= 24 ? 1 : count <= 50 ? 2 : count <= 120 ? 5 : 25;

  const sectionSummary = useMemo(() => {
    if (countermeasureSections.length === 0) {
      return '对策区段：启动评估或载入归档后自动展示';
    }
    return (
      '对策区段：' +
      countermeasureSections
        .slice(0, 6)
        .map((s) => `${s.start_ring}~${s.end_ring} 环（${s.grade} 级）`)
        .join(' · ')
    );
  }, [countermeasureSections]);

  return (
    <section
      id={`${idPrefix}-2d-layer`}
      data-testid="unfold-2d-view"
      aria-label="二维盾构管片展布图"
      className="flex h-full w-full flex-col bg-white p-4 text-[#0F172A]"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2E8F0] pb-2.5">
        <p className="text-[14px] font-semibold text-[#0F172A]">
          管片环向展开图（第 {baseRings[0]}~{baseRings[baseRings.length - 1]} 环 · 点击任意管片块查看单环详情）
        </p>
        <div className="flex flex-wrap items-center gap-3 text-[13px] text-[#475569]">
          <span
            id={`${idPrefix}-ring-counter`}
            className="mono rounded-[8px] bg-[#F1F5F9] px-2.5 py-0.5 font-semibold text-[#0F172A]"
          >
            显示 {filteredRings.length} / {baseRings.length} 环
          </span>
          {[1, 2, 3, 4, 5].map((g) => (
            <span key={g} className="inline-flex items-center gap-1.5 whitespace-nowrap">
              <span
                className="inline-block h-2.5 w-2.5 rounded-[2px]"
                style={{ backgroundColor: GRADE_COLORS[g].main }}
              />
              <span>{g} 级</span>
            </span>
          ))}
        </div>
      </div>

      <div className="scroller mt-3 min-h-0 flex-1 overflow-auto">
        {filteredRings.length === 0 ? (
          <div className="flex h-[200px] items-center justify-center text-[14px] text-[#475569]">
            当前筛选条件下无匹配管片环，请切回「全部」查看完整展布图。
          </div>
        ) : (
          <div className="flex min-w-full justify-start lg:justify-center">
            <svg
              id={`${idPrefix}-svg`}
              viewBox={`0 0 ${svgW} ${svgH}`}
              style={{ width: `${svgW}px`, height: `${svgH}px` }}
              role="img"
              aria-label="盾构管片展布矩阵"
            >
              {SEGMENT_BLOCKS.map((seg, sIdx) => (
                <text
                  key={seg}
                  x={10}
                  y={padT + sIdx * (cellH + gapY) + 18}
                  fill="#475569"
                  fontSize="13"
                  fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                  fontWeight={600}
                >
                  {seg}
                </text>
              ))}

              {filteredRings.map((rid, idx) => {
                const x = padL + idx * stepPitch;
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

                // 避免选中环标签与相邻刻度文字重叠
                const isRegularTick = idx % tickStep === 0 || idx === count - 1;
                const nearSelected =
                  selectedRingId != null &&
                  !isSel &&
                  Math.abs(filteredRings.indexOf(selectedRingId) - idx) * stepPitch < 28;
                const showTick = isSel || (isRegularTick && !nearSelected);

                return (
                  <g key={rid}>
                    {showTick && (
                      <text
                        x={x + cellW / 2}
                        y={18}
                        textAnchor="middle"
                        fill={isSel ? '#2563EB' : '#526075'}
                        fontSize="12"
                        fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                        fontWeight={isSel ? 700 : 500}
                      >
                        {rid}
                      </text>
                    )}

                    {SEGMENT_BLOCKS.map((seg, sIdx) => {
                      const y = padT + sIdx * (cellH + gapY);
                      const bg = blockGrade.get(seg);
                      const fill = bg
                        ? GRADE_COLORS[bg]?.main ?? '#047857'
                        : ringGrade === 5
                          ? 'rgba(220, 38, 38, 0.24)'
                          : ringGrade === 4
                            ? 'rgba(194, 65, 12, 0.20)'
                            : ringGrade === 3
                              ? 'rgba(146, 64, 14, 0.16)'
                              : '#E2E8F0';
                      return (
                        <rect
                          key={`${rid}-${seg}`}
                          className="unfold-cell cursor-pointer transition-opacity hover:opacity-80"
                          data-ring={rid}
                          x={x}
                          y={y}
                          width={cellW}
                          height={cellH}
                          rx={3}
                          fill={fill}
                          stroke={isSel ? '#2563EB' : '#FFFFFF'}
                          strokeWidth={isSel ? 2 : 0.8}
                          onClick={() => onSelectRing(rid, seg)}
                        >
                          <title>
                            第 {rid} 环 {seg} 块 · 单环等级 {ringGrade > 0 ? `${ringGrade} 级` : '未评定'}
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
                fill="#475569"
                fontSize="13"
                fontFamily="system-ui, sans-serif"
              >
                {sectionSummary}
              </text>
            </svg>
          </div>
        )}
      </div>
    </section>
  );
};
