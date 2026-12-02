import React, { useEffect, useMemo, useRef } from 'react';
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
  const scrollWrapRef = useRef<HTMLDivElement | null>(null);
  const ringGroupRefs = useRef<Map<number, SVGGElement>>(new Map());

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

  // 严格保证每环交互列宽 ≥24px（WCAG 2.5.8 目标热区标准），超宽时横向平滑滚动并自动居中选中环
  const count = filteredRings.length;
  const cellW = count <= 24 ? 36 : 24;
  const gapX = count <= 24 ? 6 : 4;
  const cellH = 28;
  const gapY = 5;
  const padL = 48;
  const padT = 32;
  const stepPitch = cellW + gapX;
  const contentW = padL + count * stepPitch + 32;
  const svgW = Math.max(760, contentW);
  const svgH = padT + SEGMENT_BLOCKS.length * (cellH + gapY) + 38;
  const tickStep = count <= 24 ? 1 : count <= 120 ? 2 : 5;

  const selectedIndex = useMemo(() => {
    if (selectedRingId == null) return -1;
    return filteredRings.indexOf(selectedRingId);
  }, [filteredRings, selectedRingId]);

  // 选中环变化时自动平滑滚动到视口中央
  useEffect(() => {
    if (selectedRingId == null) return;
    const node = ringGroupRefs.current.get(selectedRingId);
    if (!node) return;
    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    node.scrollIntoView({
      behavior: reduced ? 'auto' : 'smooth',
      inline: 'center',
      block: 'nearest',
    });
  }, [selectedRingId, filteredRings]);

  const handleRingKeyDown = (e: React.KeyboardEvent<SVGGElement>, idx: number, rid: number) => {
    if (filteredRings.length === 0) return;
    const step = e.shiftKey ? 10 : 1;
    let nextIdx: number | null = null;

    if (e.key === 'ArrowRight') {
      e.preventDefault();
      nextIdx = Math.min(filteredRings.length - 1, idx + step);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      nextIdx = Math.max(0, idx - step);
    } else if (e.key === 'Home') {
      e.preventDefault();
      nextIdx = 0;
    } else if (e.key === 'End') {
      e.preventDefault();
      nextIdx = filteredRings.length - 1;
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onSelectRing(rid);
      return;
    }

    if (nextIdx !== null && nextIdx !== idx) {
      const nextRid = filteredRings[nextIdx];
      onSelectRing(nextRid);
      requestAnimationFrame(() => {
        ringGroupRefs.current.get(nextRid)?.focus();
      });
    }
  };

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
          管片环向展开图（第 {baseRings[0]}~{baseRings[baseRings.length - 1]} 环 · 点击或按左右方向键切换管片环）
        </p>
        <div className="flex flex-wrap items-center gap-2.5 text-[13px] text-[#475569]">
          <span
            id={`${idPrefix}-ring-counter`}
            className="mono rounded-[8px] bg-[#F1F5F9] px-2.5 py-0.5 font-semibold text-[#0F172A]"
          >
            显示 {filteredRings.length} / {baseRings.length} 环
          </span>
          {selectedRingId != null && (
            <span className="mono rounded-[8px] border border-[#BFDBFE] bg-[#EFF6FF] px-2.5 py-0.5 font-semibold text-[#1D4ED8]">
              已选第 {selectedRingId} 环
            </span>
          )}
        </div>
      </div>

      <div ref={scrollWrapRef} className="scroller mt-3 min-h-0 flex-1 overflow-auto">
        {filteredRings.length === 0 ? (
          <div className="flex h-[200px] items-center justify-center text-[14px] text-[#475569]">
            当前筛选条件下无匹配管片环，请切回「全部」查看完整展布图。
          </div>
        ) : (
          <div className="inline-flex min-w-full justify-start">
            <svg
              id={`${idPrefix}-svg`}
              viewBox={`0 0 ${svgW} ${svgH}`}
              style={{ width: `${svgW}px`, minWidth: `${svgW}px`, height: `${svgH}px` }}
              className="shrink-0"
              role="group"
              aria-label="盾构管片展布矩阵，支持左右方向键与回车选环"
            >
              {SEGMENT_BLOCKS.map((seg, sIdx) => (
                <text
                  key={seg}
                  x={10}
                  y={padT + sIdx * (cellH + gapY) + 19}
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
                const isFocusable = isSel || (selectedIndex === -1 && idx === 0);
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
                  selectedIndex >= 0 &&
                  !isSel &&
                  Math.abs(selectedIndex - idx) * stepPitch < 34;
                const showTick = isSel || (isRegularTick && !nearSelected);
                const colHeight = SEGMENT_BLOCKS.length * (cellH + gapY) - gapY;

                return (
                  <g
                    key={rid}
                    ref={(el) => {
                      if (el) ringGroupRefs.current.set(rid, el);
                      else ringGroupRefs.current.delete(rid);
                    }}
                    role="button"
                    tabIndex={isFocusable ? 0 : -1}
                    aria-pressed={isSel}
                    aria-label={`第 ${rid} 环，单环综合健康等级 ${ringGrade > 0 ? `${ringGrade} 级` : '未评定'}`}
                    data-ring-col={rid}
                    onKeyDown={(e) => handleRingKeyDown(e, idx, rid)}
                    onClick={() => onSelectRing(rid)}
                    className="cursor-pointer outline-none focus-visible:outline-2 focus-visible:outline-[#2563EB]"
                  >
                    {showTick && (
                      <text
                        x={x + cellW / 2}
                        y={20}
                        textAnchor="middle"
                        fill={isSel ? '#2563EB' : '#475569'}
                        fontSize="13"
                        fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                        fontWeight={isSel ? 700 : 500}
                      >
                        {rid}
                      </text>
                    )}

                    {/* 选中环高亮外框，兼作键盘聚焦清晰视觉反馈 */}
                    {isSel && (
                      <rect
                        x={x - 2}
                        y={padT - 2}
                        width={cellW + 4}
                        height={colHeight + 4}
                        rx={5}
                        fill="none"
                        stroke="#2563EB"
                        strokeWidth={2}
                      />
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
                          strokeWidth={isSel ? 1.5 : 0.8}
                          onClick={(e) => {
                            e.stopPropagation();
                            onSelectRing(rid, seg);
                          }}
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
