import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Crosshair,
  Maximize2,
  Search,
  X,
} from 'lucide-react';
import { DEFECT_TYPE_LABELS, GRADE_COLORS } from '../../constants';
import type { RingEvalResult, VisionEvidence } from '../../types';
import { sanitizeEngineeringText } from '../../utils/sanitizeText';
import { Badge, Button } from '../ui/Primitives';

const GRADE_BAR_COLOR: Record<number, string> = {
  5: '#DC2626',
  4: '#EA580C',
  3: '#D97706',
  2: '#0284C7',
  1: '#059669',
};

const GRADE_PLAIN_ACTION: Record<number, string> = {
  5: '立即大修',
  4: '重点整治',
  3: '保养跟踪',
  2: '常规巡检',
  1: '正常保养',
};

function normalizeDefectLabel(rawType: string): string {
  const key = rawType.trim().toLowerCase();
  if (DEFECT_TYPE_LABELS[key]) return DEFECT_TYPE_LABELS[key];
  if (key.includes('crack') || rawType.includes('裂')) return '管片裂缝';
  if (key.includes('leak') || rawType.includes('渗') || rawType.includes('漏')) return '渗漏水';
  if (key.includes('conv') || rawType.includes('收敛') || rawType.includes('变形')) return '横向收敛变形';
  if (key.includes('spall') || rawType.includes('剥落') || rawType.includes('露筋')) return '剥落与露筋';
  if (key.includes('open') || rawType.includes('张开')) return '接缝张开';
  if (key.includes('disloc') || rawType.includes('错台')) return '接缝错台';
  if (key.includes('leach') || rawType.includes('泛碱') || rawType.includes('析钙')) return '泛碱析钙';
  return sanitizeEngineeringText(rawType) || '结构病害';
}

export function formatPhotoMeasurements(item: VisionEvidence): string[] {
  const chips: string[] = [];
  const m = item.measurements;
  if (m?.width_mm != null && Number.isFinite(m.width_mm) && m.width_mm > 0) {
    chips.push(`最大缝宽 ${m.width_mm.toFixed(2)} mm`);
  }
  if (m?.length_m != null && Number.isFinite(m.length_m) && m.length_m > 0) {
    chips.push(`病害长度 ${m.length_m.toFixed(2)} m`);
  }
  if (m?.area_m2 != null && Number.isFinite(m.area_m2) && m.area_m2 > 0) {
    chips.push(`湿渍/影响面积 ${m.area_m2.toFixed(2)} m²`);
  }
  if (m?.diameter_mm != null && Number.isFinite(m.diameter_mm) && m.diameter_mm > 0) {
    chips.push(`等效直径 ${m.diameter_mm.toFixed(1)} mm`);
  }
  if (m?.depth_mm != null && Number.isFinite(m.depth_mm) && m.depth_mm > 0) {
    chips.push(`剥落深度 ${m.depth_mm.toFixed(1)} mm`);
  }
  if (item.mm_per_pixel != null && Number.isFinite(item.mm_per_pixel) && item.mm_per_pixel > 0) {
    chips.push(`标定比例尺 ${item.mm_per_pixel.toFixed(3)} mm/px`);
  }
  return chips;
}

/* ============================================================================
 * 图 A · 全线逐环健康热力色带（SVG，兼容 24 / 81 / 582 环）
 * ============================================================================ */
export interface RingHealthHeatmapChartProps {
  ringResults: RingEvalResult[];
  visionItems: VisionEvidence[];
  onJumpToRing: (ringId: number) => void;
  onSelectRingTrace?: (ringId: number) => void;
}

export const RingHealthHeatmapChart: React.FC<RingHealthHeatmapChartProps> = ({
  ringResults,
  visionItems,
  onJumpToRing,
  onSelectRingTrace,
}) => {
  const [hoveredRing, setHoveredRing] = useState<RingEvalResult | null>(null);

  const ordered = useMemo(
    () => [...ringResults].sort((a, b) => a.ring_id - b.ring_id),
    [ringResults]
  );

  const photoRingSet = useMemo(() => {
    const s = new Set<number>();
    for (const v of visionItems) {
      if (v.status !== 'REJECTED') s.add(v.ring_id);
    }
    return s;
  }, [visionItems]);

  if (ordered.length === 0) return null;

  const svgW = 880;
  const svgH = 128;
  const padX = 20;
  const trackW = svgW - padX * 2;
  const barY = 34;
  const barH = 44;
  const count = ordered.length;
  const rawStep = trackW / count;
  const gap = count <= 40 ? 2 : count <= 120 ? 0.9 : 0;
  const rectW = Math.max(1.2, rawStep - gap);

  // 生成 5~6 个均匀标尺刻度
  const tickCount = Math.min(6, count);
  const ticks: Array<{ idx: number; ringId: number; x: number }> = [];
  for (let i = 0; i < tickCount; i += 1) {
    const idx =
      tickCount === 1 ? 0 : Math.round((i / (tickCount - 1)) * (count - 1));
    const ring = ordered[idx];
    const x = padX + idx * rawStep + rectW / 2;
    ticks.push({ idx, ringId: ring.ring_id, x });
  }

  const redlineRings = ordered.filter((r) => r.redline_triggered);
  const photoRings = ordered.filter((r) => photoRingSet.has(r.ring_id));

  return (
    <div className="rounded-[12px] border border-[#E2E8F0] bg-[#F8FAFC] p-4">
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-[15px] font-bold text-[#0F172A]">
            全线逐环健康热力色带（第 {ordered[0].ring_id} ~ 第 {ordered[count - 1].ring_id} 环，共{' '}
            {count} 环）
          </h3>
          <p className="text-[12.5px] text-[#526075]">
            点击色带中任意管片环或红线标记，可直接跳回三维模型精准聚焦该环
          </p>
        </div>

        {/* 悬停实时读数胶囊 */}
        <div className="min-h-[30px] flex items-center">
          {hoveredRing ? (
            <div className="inline-flex items-center gap-2 rounded-[8px] border border-[#BFDBFE] bg-white px-2.5 py-1 text-[12.5px] font-semibold text-[#0F172A] tabular-nums shadow-xs">
              <span>第 {hoveredRing.ring_id} 环</span>
              <span
                className="inline-block h-2.5 w-2.5 rounded-full"
                style={{ backgroundColor: GRADE_BAR_COLOR[hoveredRing.thir] ?? '#64748B' }}
              />
              <span>
                {hoveredRing.thir} 级（{GRADE_PLAIN_ACTION[hoveredRing.thir] ?? '常规监测'}）
              </span>
              <span className="text-[#64748B]">· {hoveredRing.defect_count} 项病害</span>
              {hoveredRing.redline_triggered && (
                <span className="rounded bg-[#FEF2F2] px-1.5 py-0.5 text-[11.5px] font-bold text-[#DC2626]">
                  5.0.12 红线
                </span>
              )}
              {photoRingSet.has(hoveredRing.ring_id) && (
                <span className="rounded bg-[#EFF6FF] px-1.5 py-0.5 text-[11.5px] font-bold text-[#2563EB]">
                  含实拍图
                </span>
              )}
            </div>
          ) : (
            <span className="text-[12.5px] text-[#64748B]">
              悬停色带查看单环状态，点击定位三维
            </span>
          )}
        </div>
      </div>

      <svg
        viewBox={`0 0 ${svgW} ${svgH}`}
        className="w-full overflow-visible select-none"
        role="img"
        aria-label={`全线 ${count} 环健康等级热力分布色带`}
      >
        {/* 轨道底衬 */}
        <rect
          x={padX - 2}
          y={barY - 2}
          width={trackW + 4}
          height={barH + 4}
          rx={6}
          fill="#FFFFFF"
          stroke="#CBD5E1"
          strokeWidth={1}
        />

        {/* 逐环健康色块 */}
        {ordered.map((ring, idx) => {
          const x = padX + idx * rawStep;
          const color = GRADE_BAR_COLOR[ring.thir] ?? '#94A3B8';
          const isHover = hoveredRing?.ring_id === ring.ring_id;
          return (
            <rect
              key={ring.ring_id}
              x={x}
              y={isHover ? barY - 3 : barY}
              width={rectW}
              height={isHover ? barH + 6 : barH}
              rx={count <= 60 ? 2 : 0.5}
              fill={color}
              opacity={hoveredRing && !isHover ? 0.78 : 0.96}
              className="cursor-pointer transition-opacity duration-150 motion-reduce:transition-none"
              onMouseEnter={() => setHoveredRing(ring)}
              onMouseLeave={() => setHoveredRing(null)}
              onClick={() => onJumpToRing(ring.ring_id)}
            >
              <title>{`第 ${ring.ring_id} 环：${ring.thir} 级（${ring.defect_count} 项病害）`}</title>
            </rect>
          );
        })}

        {/* 5.0.12 安全红线菱形标记（色带上方） */}
        {redlineRings.map((ring) => {
          const idx = ordered.findIndex((r) => r.ring_id === ring.ring_id);
          const cx = padX + idx * rawStep + rectW / 2;
          const cy = 16;
          return (
            <g
              key={`rl-${ring.ring_id}`}
              className="cursor-pointer"
              onMouseEnter={() => setHoveredRing(ring)}
              onMouseLeave={() => setHoveredRing(null)}
              onClick={() =>
                onSelectRingTrace ? onSelectRingTrace(ring.ring_id) : onJumpToRing(ring.ring_id)
              }
            >
              <line x1={cx} y1={22} x2={cx} y2={barY} stroke="#DC2626" strokeWidth={1.2} />
              <polygon
                points={`${cx},${cy - 6} ${cx + 6},${cy} ${cx},${cy + 6} ${cx - 6},${cy}`}
                fill="#DC2626"
                stroke="#FFFFFF"
                strokeWidth={1.5}
              />
              <title>{`第 ${ring.ring_id} 环触发 5.0.12 安全红线（点击查看溯源）`}</title>
            </g>
          );
        })}

        {/* 实拍照片蓝点标记（色带下方） */}
        {photoRings.map((ring) => {
          const idx = ordered.findIndex((r) => r.ring_id === ring.ring_id);
          const cx = padX + idx * rawStep + rectW / 2;
          const cy = barY + barH + 11;
          return (
            <circle
              key={`ph-${ring.ring_id}`}
              cx={cx}
              cy={cy}
              r={4}
              fill="#2563EB"
              stroke="#FFFFFF"
              strokeWidth={1.3}
              className="cursor-pointer"
              onMouseEnter={() => setHoveredRing(ring)}
              onMouseLeave={() => setHoveredRing(null)}
              onClick={() => onJumpToRing(ring.ring_id)}
            >
              <title>{`第 ${ring.ring_id} 环含现场实拍病害照片（点击定位三维）`}</title>
            </circle>
          );
        })}

        {/* 底部环号标尺 */}
        <line
          x1={padX}
          y1={barY + barH + 22}
          x2={padX + trackW}
          y2={barY + barH + 22}
          stroke="#CBD5E1"
          strokeWidth={1}
        />
        {ticks.map((t, i) => (
          <g key={t.ringId}>
            <line
              x1={t.x}
              y1={barY + barH + 19}
              x2={t.x}
              y2={barY + barH + 25}
              stroke="#94A3B8"
              strokeWidth={1}
            />
            <text
              x={t.x}
              y={barY + barH + 39}
              textAnchor={i === 0 ? 'start' : i === ticks.length - 1 ? 'end' : 'middle'}
              fontSize={11.5}
              fill="#475569"
              fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
            >
              第 {t.ringId} 环
            </text>
          </g>
        ))}
      </svg>

      {/* 图例 */}
      <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-[#E2E8F0] pt-2.5 text-[12.5px] text-[#475569]">
        {[5, 4, 3, 2, 1].map((g) => (
          <span key={g} className="inline-flex items-center gap-1.5">
            <span
              className="inline-block h-2.5 w-2.5 rounded-[3px]"
              style={{ backgroundColor: GRADE_BAR_COLOR[g] }}
            />
            <span>
              {g} 级（{GRADE_PLAIN_ACTION[g]}）
            </span>
          </span>
        ))}
        <span className="inline-flex items-center gap-1.5 font-semibold text-[#B91C1C]">
          <span className="inline-block h-2.5 w-2.5 rotate-45 bg-[#DC2626]" />
          <span>5.0.12 安全红线（{redlineRings.length} 处）</span>
        </span>
        <span className="inline-flex items-center gap-1.5 font-semibold text-[#1D4ED8]">
          <span className="inline-block h-2.5 w-2.5 rounded-full bg-[#2563EB]" />
          <span>现场实拍图（{photoRings.length} 环）</span>
        </span>
      </div>
    </div>
  );
};

/* ============================================================================
 * 图 B · 各健康等级环数分布（SVG 水平柱状图）
 * ============================================================================ */
export const GradeDistributionChart: React.FC<{ ringResults: RingEvalResult[] }> = ({
  ringResults,
}) => {
  const total = ringResults.length || 1;
  const rows = useMemo(() => {
    const counts: Record<number, number> = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };
    for (const r of ringResults) {
      const g = Math.min(5, Math.max(1, Math.round(r.thir)));
      counts[g] = (counts[g] ?? 0) + 1;
    }
    return [5, 4, 3, 2, 1].map((g) => ({
      grade: g,
      label: `${g} 级 · ${GRADE_PLAIN_ACTION[g]}`,
      count: counts[g],
      pct: (counts[g] / total) * 100,
      color: GRADE_BAR_COLOR[g],
    }));
  }, [ringResults, total]);

  const svgW = 430;
  const rowH = 34;
  const svgH = rows.length * rowH + 8;
  const labelW = 114;
  const barX = labelW + 8;
  const barMaxW = 198;
  const valueX = svgW - 4;

  return (
    <div className="rounded-[12px] border border-[#E2E8F0] bg-[#F8FAFC] p-4">
      <div className="mb-2 flex items-center justify-between gap-2">
        <h3 className="text-[15px] font-bold text-[#0F172A]">各健康等级环数分布</h3>
        <span className="mono text-[12.5px] font-semibold text-[#64748B] tabular-nums">
          合计 {ringResults.length} 环
        </span>
      </div>
      <svg
        viewBox={`0 0 ${svgW} ${svgH}`}
        className="w-full"
        role="img"
        aria-label="各健康等级环数分布柱状图"
      >
        {rows.map((row, idx) => {
          const y = idx * rowH + 6;
          const fillW =
            row.count === 0 ? 0 : Math.max(6, (row.count / total) * barMaxW);
          return (
            <g key={row.grade}>
              <text
                x={0}
                y={y + 16}
                fontSize={12.5}
                fontWeight={row.count > 0 ? 600 : 400}
                fill={row.count > 0 ? '#0F172A' : '#94A3B8'}
              >
                {row.label}
              </text>
              <rect
                x={barX}
                y={y + 6}
                width={barMaxW}
                height={12}
                rx={6}
                fill="#E2E8F0"
              />
              {fillW > 0 && (
                <rect
                  x={barX}
                  y={y + 6}
                  width={fillW}
                  height={12}
                  rx={6}
                  fill={row.color}
                />
              )}
              <text
                x={valueX}
                y={y + 16}
                textAnchor="end"
                fontSize={12.5}
                fontWeight={700}
                fill={row.count > 0 ? '#0F172A' : '#94A3B8'}
                fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
              >
                {row.count} 环（{row.pct.toFixed(1)}%）
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
};

/* ============================================================================
 * 图 C · 主要病害类型构成（SVG 水平柱状图）
 * ============================================================================ */
export const DefectTypeCompositionChart: React.FC<{ ringResults: RingEvalResult[] }> = ({
  ringResults,
}) => {
  const items = useMemo(() => {
    const map = new Map<
      string,
      { label: string; rings: Set<number>; instances: number; maxGrade: number }
    >();
    for (const r of ringResults) {
      for (const d of r.defects ?? []) {
        const label = normalizeDefectLabel(d.defect_type || '');
        if (label === '正常无病害') continue;
        const cur = map.get(label) ?? {
          label,
          rings: new Set<number>(),
          instances: 0,
          maxGrade: 1,
        };
        cur.rings.add(r.ring_id);
        cur.instances += 1;
        cur.maxGrade = Math.max(cur.maxGrade, Number(d.grade) || 1);
        map.set(label, cur);
      }
    }
    return Array.from(map.values())
      .map((x) => ({
        label: x.label,
        ringCount: x.rings.size,
        instances: x.instances,
        maxGrade: x.maxGrade,
      }))
      .sort((a, b) => b.ringCount - a.ringCount || b.maxGrade - a.maxGrade)
      .slice(0, 5);
  }, [ringResults]);

  const maxRings = Math.max(1, ...items.map((x) => x.ringCount));
  const svgW = 430;
  const rowH = 34;
  const svgH = Math.max(1, items.length) * rowH + 8;
  const labelW = 104;
  const barX = labelW + 8;
  const barMaxW = 186;
  const valueX = svgW - 4;

  return (
    <div className="rounded-[12px] border border-[#E2E8F0] bg-[#F8FAFC] p-4">
      <div className="mb-2 flex items-center justify-between gap-2">
        <h3 className="text-[15px] font-bold text-[#0F172A]">主要病害类型构成</h3>
        <span className="text-[12.5px] font-medium text-[#64748B]">按涉及环数排序</span>
      </div>

      {items.length === 0 ? (
        <div className="flex min-h-[156px] flex-col items-center justify-center gap-1.5 rounded-[10px] border border-[#A7F3D0] bg-[#ECFDF5] p-4 text-center">
          <CheckCircle2 className="h-5 w-5 text-[#047857]" />
          <div className="text-[14px] font-bold text-[#047857]">全线未检出显著结构病害</div>
          <p className="text-[12.5px] text-[#065F46]">维持常规巡检与周期监测即可</p>
        </div>
      ) : (
        <svg
          viewBox={`0 0 ${svgW} ${svgH}`}
          className="w-full"
          role="img"
          aria-label="主要病害类型构成柱状图"
        >
          {items.map((item, idx) => {
            const y = idx * rowH + 6;
            const fillW = Math.max(8, (item.ringCount / maxRings) * barMaxW);
            const barColor = GRADE_BAR_COLOR[item.maxGrade] ?? '#2563EB';
            return (
              <g key={item.label}>
                <text x={0} y={y + 16} fontSize={12.5} fontWeight={600} fill="#0F172A">
                  {item.label}
                </text>
                <rect
                  x={barX}
                  y={y + 6}
                  width={barMaxW}
                  height={12}
                  rx={6}
                  fill="#E2E8F0"
                />
                <rect
                  x={barX}
                  y={y + 6}
                  width={fillW}
                  height={12}
                  rx={6}
                  fill={barColor}
                />
                <text
                  x={valueX}
                  y={y + 16}
                  textAnchor="end"
                  fontSize={12.5}
                  fontWeight={700}
                  fill="#0F172A"
                  fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                >
                  {item.ringCount} 环 · 最高 {item.maxGrade} 级
                </text>
              </g>
            );
          })}
        </svg>
      )}
    </div>
  );
};

/* ============================================================================
 * 板块 4 · 现场实拍病害图证画廊 + 高清大图 Lightbox
 * ============================================================================ */
export interface VisionEvidenceGalleryProps {
  visionItems: VisionEvidence[];
  onJumpToRing: (ringId: number) => void;
  onSelectRingTrace: (ringId: number) => void;
}

export const VisionEvidenceGallery: React.FC<VisionEvidenceGalleryProps> = ({
  visionItems,
  onJumpToRing,
  onSelectRingTrace,
}) => {
  const [showAll, setShowAll] = useState<boolean>(false);
  const [lightboxItem, setLightboxItem] = useState<VisionEvidence | null>(null);

  const validItems = useMemo(() => {
    return visionItems
      .filter((v) => v.status !== 'REJECTED' && Boolean(v.annotated_url || v.raw_url))
      .sort((a, b) => {
        const aRl = (a.redline_flags?.length ?? 0) > 0 ? 0 : 1;
        const bRl = (b.redline_flags?.length ?? 0) > 0 ? 0 : 1;
        if (aRl !== bRl) return aRl - bRl;
        const aNorm = a.defect_type === 'normal' ? 1 : 0;
        const bNorm = b.defect_type === 'normal' ? 1 : 0;
        if (aNorm !== bNorm) return aNorm - bNorm;
        return a.ring_id - b.ring_id;
      });
  }, [visionItems]);

  useEffect(() => {
    if (!lightboxItem) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightboxItem(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [lightboxItem]);

  if (validItems.length === 0) {
    return (
      <div className="flex items-center gap-3 rounded-[12px] border border-[#E2E8F0] bg-[#F8FAFC] px-4 py-4 text-[14px] text-[#475569]">
        <Camera className="h-5 w-5 shrink-0 text-[#64748B]" />
        <span>本次诊断未挂载现场实拍图像，当前评定结论依据结构检测台账逐环计算生成。</span>
      </div>
    );
  }

  const displayed = showAll ? validItems : validItems.slice(0, 6);

  return (
    <>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {displayed.map((item) => {
          const imgSrc = item.annotated_url || item.raw_url;
          const hasRedline = (item.redline_flags?.length ?? 0) > 0;
          const defectLabel =
            sanitizeEngineeringText(
              item.defect_type_zh || DEFECT_TYPE_LABELS[item.defect_type] || item.defect_type
            ) || '病害复核';
          const measChips = formatPhotoMeasurements(item);
          const cleanSummary = item.visual_summary
            ? sanitizeEngineeringText(item.visual_summary)
            : hasRedline
              ? '检测到触及行车安全红线的严重结构异常，已自动纳入综合定级。'
              : `已完成${defectLabel}识别与物理几何测算，并写入对应管片环台账。`;

          return (
            <article
              key={item.photo_id}
              className="flex flex-col overflow-hidden rounded-[12px] border border-[#E2E8F0] bg-white transition-colors hover:border-[#94A3B8]"
            >
              <button
                type="button"
                onClick={() => setLightboxItem(item)}
                className="group relative aspect-[16/10] w-full overflow-hidden bg-[#0F172A] text-left focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#2563EB]"
                aria-label={`放大查看第 ${item.ring_id} 环 ${item.block_id} 块实拍病害标注图`}
              >
                <img
                  src={imgSrc}
                  alt={`第 ${item.ring_id} 环 ${item.block_id} 块 ${defectLabel}实拍标注图`}
                  loading="lazy"
                  className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03] motion-reduce:transition-none"
                />
                {/* 左上角环号与管片块 */}
                <span className="mono absolute left-2.5 top-2.5 rounded-[6px] bg-[#0F172A]/85 px-2 py-0.5 text-[12px] font-bold text-white backdrop-blur-xs">
                  第 {item.ring_id} 环 · {item.block_id} 块
                </span>
                {/* 右上角病害或安全红线徽章 */}
                <span
                  className={`absolute right-2.5 top-2.5 rounded-[6px] px-2 py-0.5 text-[12px] font-bold shadow-xs ${
                    hasRedline
                      ? 'bg-[#DC2626] text-white'
                      : item.defect_type === 'normal'
                        ? 'bg-[#047857]/90 text-white'
                        : 'bg-white/95 text-[#0F172A]'
                  }`}
                >
                  {hasRedline ? '5.0.12 安全红线' : defectLabel}
                </span>
                {/* 右下角放大提示 */}
                <span className="absolute bottom-2 right-2 inline-flex items-center gap-1 rounded-[6px] bg-[#0F172A]/75 px-2 py-0.5 text-[11.5px] font-medium text-white opacity-90 group-hover:bg-[#2563EB]">
                  <Maximize2 className="h-3 w-3" />
                  <span>查看大图</span>
                </span>
              </button>

              <div className="flex flex-1 flex-col justify-between gap-2.5 p-3.5">
                <div className="space-y-2">
                  {measChips.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {measChips.slice(0, 3).map((chip) => (
                        <span
                          key={chip}
                          className="mono rounded-[6px] border border-[#E2E8F0] bg-[#F8FAFC] px-2 py-0.5 text-[12px] font-semibold text-[#0F172A] tabular-nums"
                        >
                          {chip}
                        </span>
                      ))}
                    </div>
                  )}
                  <p className="line-clamp-2 text-[13px] leading-relaxed text-[#475569]">
                    {cleanSummary}
                  </p>
                </div>

                <div className="flex items-center justify-between gap-2 border-t border-[#F1F5F9] pt-2.5">
                  <button
                    type="button"
                    onClick={() => onJumpToRing(item.ring_id)}
                    className="press-btn inline-flex items-center gap-1 text-[13px] font-semibold text-[#2563EB] hover:underline"
                  >
                    <Crosshair className="h-3.5 w-3.5" />
                    <span>在三维中定位此环</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onSelectRingTrace(item.ring_id)}
                    className="press-btn inline-flex items-center gap-1 text-[12.5px] font-semibold text-[#475569] hover:text-[#0F172A]"
                  >
                    <Search className="h-3.5 w-3.5" />
                    <span>溯源</span>
                  </button>
                </div>
              </div>
            </article>
          );
        })}
      </div>

      {validItems.length > 6 && (
        <div className="mt-4 flex justify-center">
          <Button variant="secondary" size="sm" onClick={() => setShowAll((v) => !v)}>
            {showAll ? (
              <>
                <ChevronUp className="h-4 w-4" />
                <span>收起至前 6 张重点实拍图</span>
              </>
            ) : (
              <>
                <ChevronDown className="h-4 w-4" />
                <span>展开全部 {validItems.length} 张现场实拍图</span>
              </>
            )}
          </Button>
        </div>
      )}

      {/* 高清大图 Lightbox 预览弹窗 */}
      {lightboxItem &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`第 ${lightboxItem.ring_id} 环实拍病害大图预览`}
            className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/75 p-4 backdrop-blur-xs"
            onClick={(e) => {
              if (e.target === e.currentTarget) setLightboxItem(null);
            }}
          >
            <div className="flex max-h-[90dvh] w-full max-w-[920px] flex-col overflow-hidden rounded-[16px] border border-[#334155] bg-white shadow-2xl">
              <div className="flex items-center justify-between gap-3 border-b border-[#E2E8F0] px-5 py-3.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="mono text-[15px] font-bold text-[#0F172A]">
                    第 {lightboxItem.ring_id} 环 · {lightboxItem.block_id} 块
                  </span>
                  <Badge
                    tone={
                      (lightboxItem.redline_flags?.length ?? 0) > 0
                        ? 'red'
                        : lightboxItem.defect_type === 'normal'
                          ? 'green'
                          : 'accent'
                    }
                  >
                    {(lightboxItem.redline_flags?.length ?? 0) > 0
                      ? '命中 5.0.12 安全红线'
                      : sanitizeEngineeringText(
                          lightboxItem.defect_type_zh ||
                            DEFECT_TYPE_LABELS[lightboxItem.defect_type] ||
                            lightboxItem.defect_type
                        )}
                  </Badge>
                </div>
                <button
                  type="button"
                  aria-label="关闭大图预览"
                  onClick={() => setLightboxItem(null)}
                  className="press-btn inline-flex h-9 w-9 items-center justify-center rounded-[8px] border border-[#E2E8F0] text-[#475569] hover:bg-[#F8FAFC] hover:text-[#0F172A]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="flex flex-1 items-center justify-center overflow-hidden bg-[#0F172A] p-3">
                <img
                  src={lightboxItem.annotated_url || lightboxItem.raw_url}
                  alt={`第 ${lightboxItem.ring_id} 环实拍高清标注图`}
                  className="max-h-[60dvh] max-w-full rounded-[8px] object-contain"
                />
              </div>

              <div className="space-y-3 border-t border-[#E2E8F0] bg-[#F8FAFC] px-5 py-4">
                {(lightboxItem.redline_flags?.length ?? 0) > 0 && (
                  <div className="flex items-center gap-2 rounded-[8px] border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-[13px] font-semibold text-[#B91C1C]">
                    <AlertTriangle className="h-4 w-4 shrink-0" />
                    <span>
                      触及国标 5.0.12 行车安全红线（{lightboxItem.redline_flags.join('、')}
                      ），必须立即核查并采取安全防护措施。
                    </span>
                  </div>
                )}

                <div className="flex flex-wrap gap-2">
                  {formatPhotoMeasurements(lightboxItem).map((chip) => (
                    <span
                      key={chip}
                      className="mono rounded-[6px] border border-[#CBD5E1] bg-white px-2.5 py-1 text-[12.5px] font-semibold text-[#0F172A] tabular-nums"
                    >
                      {chip}
                    </span>
                  ))}
                </div>

                {lightboxItem.visual_summary && (
                  <p className="text-[13.5px] leading-relaxed text-[#334155]">
                    {sanitizeEngineeringText(lightboxItem.visual_summary)}
                  </p>
                )}

                <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                      const rid = lightboxItem.ring_id;
                      setLightboxItem(null);
                      onSelectRingTrace(rid);
                    }}
                  >
                    <Search className="h-3.5 w-3.5" />
                    <span>查看第 {lightboxItem.ring_id} 环四级溯源</span>
                  </Button>
                  <Button
                    size="sm"
                    variant="primary"
                    onClick={() => {
                      const rid = lightboxItem.ring_id;
                      setLightboxItem(null);
                      onJumpToRing(rid);
                    }}
                  >
                    <Crosshair className="h-3.5 w-3.5" />
                    <span>在三维中定位第 {lightboxItem.ring_id} 环</span>
                  </Button>
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
};

/* ============================================================================
 * 辅助：获取等级色彩（供主报告复用）
 * ============================================================================ */
export function getGradeVisualMeta(grade: number) {
  return GRADE_COLORS[grade] ?? GRADE_COLORS[5];
}
