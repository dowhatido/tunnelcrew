import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, Eye, MoveHorizontal } from 'lucide-react';

export interface BeforeAfterSliderProps {
  caseId: string;
  title: string;
  rawSrc: string;
  annotatedSrc: string | null;
  aspectRatio: '1/1' | '4/3' | '16/9';
  rawLabel?: string;
  annotatedLabel?: string;
}

const ASPECT_BOX_CLASS: Record<BeforeAfterSliderProps['aspectRatio'], string> = {
  '1/1': 'aspect-square max-w-[400px]',
  '4/3': 'aspect-[4/3] max-w-[540px]',
  '16/9': 'aspect-video max-w-[660px]',
};

export const BeforeAfterSlider: React.FC<BeforeAfterSliderProps> = ({
  caseId,
  title,
  rawSrc,
  annotatedSrc,
  aspectRatio,
  rawLabel = '原始实拍',
  annotatedLabel = '测量标注',
}) => {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [position, setPosition] = useState<number>(52);
  const [dragging, setDragging] = useState<boolean>(false);
  const [errorMap, setErrorMap] = useState<Record<string, boolean>>({});

  // Reset comparison split to centered reveal whenever the selected sample changes
  useEffect(() => {
    setPosition(52);
    setDragging(false);
  }, [caseId]);

  const updateFromClientX = useCallback((clientX: number) => {
    const stage = stageRef.current;
    if (!stage) return;
    const rect = stage.getBoundingClientRect();
    if (rect.width <= 0) return;
    const pct = ((clientX - rect.left) / rect.width) * 100;
    setPosition(Math.min(100, Math.max(0, pct)));
  }, []);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!annotatedSrc) return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragging(true);
    updateFromClientX(e.clientX);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragging) return;
    updateFromClientX(e.clientX);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragging) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    setDragging(false);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    const step = e.shiftKey ? 1 : 5;
    let next: number | null = null;
    switch (e.key) {
      case 'ArrowLeft':
      case 'ArrowDown':
        next = Math.max(0, position - step);
        break;
      case 'ArrowRight':
      case 'ArrowUp':
        next = Math.min(100, position + step);
        break;
      case 'PageDown':
        next = Math.max(0, position - 15);
        break;
      case 'PageUp':
        next = Math.min(100, position + 15);
        break;
      case 'Home':
        next = 0;
        break;
      case 'End':
        next = 100;
        break;
      default:
        return;
    }
    e.preventDefault();
    setPosition(next);
  };

  const boxClass = ASPECT_BOX_CLASS[aspectRatio];
  const rawFailed = Boolean(errorMap[rawSrc]);
  const annotatedFailed = Boolean(annotatedSrc && errorMap[annotatedSrc]);

  // Single-image mode for P04 / P09 (no comparison slider)
  if (!annotatedSrc) {
    return (
      <div className="flex flex-col">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E8F0] bg-[#F8FAFC] px-4 py-2.5 text-[13px] text-[#475569]">
          <span className="inline-flex items-center gap-1.5 font-semibold text-[#0F172A]">
            <Eye className="h-4 w-4 shrink-0 text-[#2563EB]" aria-hidden="true" />
            <span>单图原始实拍检视</span>
          </span>
          <span className="font-mono text-[13px] text-[#526075] tabular-nums">
            原始比例 {aspectRatio}
          </span>
        </div>

        <div className="flex w-full items-center justify-center bg-[#EEF2F7] px-4 py-5 sm:px-6">
          <div
            className={`relative w-full overflow-hidden rounded-[10px] border border-[#CBD5E1] bg-[#0F172A] shadow-sm ${boxClass}`}
          >
            {!rawFailed ? (
              <img
                src={rawSrc}
                alt={`${title} 原始实拍图`}
                loading="lazy"
                decoding="async"
                draggable={false}
                onError={() => setErrorMap((prev) => ({ ...prev, [rawSrc]: true }))}
                className="h-full w-full object-contain"
              />
            ) : (
              <div className="flex h-full min-h-[240px] flex-col items-center justify-center gap-2 px-6 text-center text-[#E2E8F0]">
                <AlertTriangle className="h-6 w-6 text-[#F59E0B]" aria-hidden="true" />
                <p className="text-[14px] font-semibold">实拍影像未能加载</p>
                <p className="text-[13px] text-[#CBD5E1]">请确认本地静态影像目录完整。</p>
              </div>
            )}

            <span className="pointer-events-none absolute left-3 top-3 rounded-full border border-white/20 bg-[#0F172A]/85 px-2.5 py-0.5 text-[13px] font-semibold text-white">
              {rawLabel}
            </span>
          </div>
        </div>
      </div>
    );
  }

  const roundedPct = Math.round(position);

  return (
    <div className="flex flex-col">
      {/* Quick split presets & drag hint */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E8F0] bg-[#F8FAFC] px-4 py-2.5">
        <span className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[#0F172A]">
          <MoveHorizontal className="h-4 w-4 shrink-0 text-[#2563EB]" aria-hidden="true" />
          <span>左右拖动滑块对比实拍与测宽标注</span>
        </span>

        <div
          className="inline-flex items-center rounded-[8px] border border-[#CBD5E1] bg-white p-0.5"
          role="group"
          aria-label="快速切换对比视口比例"
        >
          {(
            [
              { label: rawLabel, value: 100 },
              { label: '对半对比', value: 50 },
              { label: annotatedLabel, value: 0 },
            ] as const
          ).map((preset) => {
            const active = Math.abs(roundedPct - preset.value) <= 4;
            return (
              <button
                key={preset.label}
                type="button"
                aria-pressed={active}
                onClick={() => setPosition(preset.value)}
                className={`landing-btn min-h-[34px] rounded-[6px] px-2.5 text-[13px] font-semibold ${
                  active
                    ? 'bg-[#0F172A] text-white'
                    : 'text-[#475569] hover:bg-[#F1F5F9] hover:text-[#0F172A]'
                }`}
              >
                {preset.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Exact natural-aspect-ratio comparison stage */}
      <div className="flex w-full items-center justify-center bg-[#EEF2F7] px-4 py-5 sm:px-6">
        <div
          ref={stageRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          style={{ touchAction: 'none' }}
          className={`relative w-full select-none overflow-hidden rounded-[10px] border border-[#CBD5E1] bg-[#0F172A] shadow-sm ${boxClass} ${
            dragging ? 'cursor-grabbing' : 'cursor-ew-resize'
          }`}
        >
          {rawFailed || annotatedFailed ? (
            <div className="flex h-full min-h-[260px] flex-col items-center justify-center gap-2 px-6 text-center text-[#E2E8F0]">
              <AlertTriangle className="h-6 w-6 text-[#F59E0B]" aria-hidden="true" />
              <p className="text-[14px] font-semibold">对比影像未能加载</p>
              <p className="text-[13px] text-[#CBD5E1]">请确认 /evidence 静态目录已就绪。</p>
            </div>
          ) : (
            <>
              {/* Base layer: Annotated measurement image (right side) */}
              <img
                src={annotatedSrc}
                alt={`${title} 测量标注图`}
                loading="lazy"
                decoding="async"
                draggable={false}
                onError={() => setErrorMap((prev) => ({ ...prev, [annotatedSrc]: true }))}
                className="pointer-events-none block h-full w-full object-cover"
              />

              {/* Clipped overlay: Original raw photo (left side) */}
              <div
                className="pointer-events-none absolute inset-0"
                style={{ clipPath: `inset(0 ${100 - position}% 0 0)` }}
              >
                <img
                  src={rawSrc}
                  alt={`${title} 原始实拍图`}
                  loading="lazy"
                  decoding="async"
                  draggable={false}
                  onError={() => setErrorMap((prev) => ({ ...prev, [rawSrc]: true }))}
                  className="block h-full w-full object-cover"
                />
              </div>

              {/* Corner badges */}
              <span
                className="pointer-events-none absolute left-3 top-3 rounded-full border border-white/20 bg-[#0F172A]/85 px-2.5 py-0.5 text-[13px] font-semibold text-white transition-opacity"
                style={{ opacity: position > 12 ? 1 : 0 }}
              >
                {rawLabel}
              </span>
              <span
                className="pointer-events-none absolute right-3 top-3 rounded-full border border-[#93C5FD]/40 bg-[#0F172A]/85 px-2.5 py-0.5 text-[13px] font-semibold text-[#E0F2FE] transition-opacity"
                style={{ opacity: position < 88 ? 1 : 0 }}
              >
                {annotatedLabel}
              </span>

              {/* Vertical hairline divider */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute bottom-0 top-0 w-[2px] -translate-x-1/2 bg-white shadow-[0_0_12px_rgba(15,23,42,0.75)]"
                style={{ left: `${position}%` }}
              />

              {/* Keyboard-focusable slider handle */}
              <button
                type="button"
                role="slider"
                aria-label={`${title}，左右拖动或按方向键对比${rawLabel}与${annotatedLabel}`}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={roundedPct}
                aria-valuetext={`${rawLabel}显示 ${roundedPct}%，${annotatedLabel}显示 ${100 - roundedPct}%`}
                onKeyDown={handleKeyDown}
                onClick={(e) => e.stopPropagation()}
                style={{ left: `${position}%` }}
                className="ba-slider-handle absolute top-1/2 flex h-10 w-10 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 border-[#0F172A] bg-white text-[#0F172A] shadow-[0_6px_18px_rgba(15,23,42,0.35)] hover:bg-[#F8FAFC]"
              >
                <MoveHorizontal className="h-4 w-4 shrink-0" aria-hidden="true" />
              </button>

              {/* Bottom live ratio readout */}
              <span className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full border border-white/15 bg-[#0F172A]/82 px-3 py-0.5 font-mono text-[13px] font-semibold text-white tabular-nums">
                {rawLabel} {roundedPct}% / {annotatedLabel} {100 - roundedPct}%
              </span>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
