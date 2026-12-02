import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  RotateCcw,
  XCircle,
} from 'lucide-react';
import { DEFECT_TYPE_LABELS, REDLINE_OPTIONS } from '../../constants';
import type { VisionEvidence } from '../../types';
import { sanitizeEngineeringText } from '../../utils/sanitizeText';
import { Badge, Button } from '../ui/Primitives';

export interface VisionReviewBoxProps {
  items: VisionEvidence[];
  selectedPhotoId: string | null;
  runStatus: string;
  onSelectPhoto: (photoId: string) => void;
  onBackTo3D: () => void;
  onSubmitDecision: (
    photoId: string,
    action: 'confirm' | 'reject' | 'reopen',
    fields: {
      defect_type?: string;
      mm_per_pixel?: number | null;
      width_mm?: number | null;
      area_m2?: number | null;
      redline_code?: string | null;
      note?: string;
    }
  ) => Promise<void>;
}

type InvalidField = 'scale' | 'width' | 'area' | null;

export const VisionReviewBox: React.FC<VisionReviewBoxProps> = ({
  items,
  selectedPhotoId,
  runStatus,
  onSelectPhoto,
  onBackTo3D,
  onSubmitDecision,
}) => {
  const active =
    items.find((x) => x.photo_id === selectedPhotoId) ??
    items.find((x) => x.needs_confirm && x.status === 'PENDING_CONFIRM') ??
    items[0] ??
    null;

  const [defectType, setDefectType] = useState<string>('crack');
  const [widthMm, setWidthMm] = useState<string>('');
  const [areaM2, setAreaM2] = useState<string>('');
  const [mmPerPixel, setMmPerPixel] = useState<string>('');
  const [redlineCode, setRedlineCode] = useState<string>('');
  const [note, setNote] = useState<string>('');
  const [formError, setFormError] = useState<string | null>(null);
  const [invalidField, setInvalidField] = useState<InvalidField>(null);
  const [submitting, setSubmitting] = useState<boolean>(false);

  const scaleInputRef = useRef<HTMLInputElement | null>(null);
  const widthInputRef = useRef<HTMLInputElement | null>(null);
  const areaInputRef = useRef<HTMLInputElement | null>(null);

  const activePhotoId = active?.photo_id ?? null;
  const activeStatus = active?.status ?? null;

  useEffect(() => {
    if (!active) return;
    setDefectType(active.defect_type || 'crack');
    setWidthMm(
      active.measurements?.width_mm != null ? String(active.measurements.width_mm) : ''
    );
    setAreaM2(active.measurements?.area_m2 != null ? String(active.measurements.area_m2) : '');
    setMmPerPixel(active.mm_per_pixel != null ? String(active.mm_per_pixel) : '');
    setRedlineCode(active.redline_flags?.[0] ?? '');
    setNote(active.confirm_note ?? '');
    setFormError(null);
    setInvalidField(null);
    // 仅在切换照片或状态变更时重置表单，避免后台 SSE 推送冲掉工程师正在输入的草稿
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activePhotoId, activeStatus]);

  if (!active) {
    return (
      <div className="rounded-[14px] border border-[#E2E8F0] bg-white p-6 text-center">
        <p className="text-[15px] text-[#475569]">当前暂无已挂载的现场病害照片。</p>
        <div className="mt-4">
          <Button onClick={onBackTo3D}>返回三维视图</Button>
        </div>
      </div>
    );
  }

  const activeIdx = items.findIndex((v) => v.photo_id === active.photo_id);
  const prevItem = activeIdx > 0 ? items[activeIdx - 1] : null;
  const nextItem = activeIdx >= 0 && activeIdx < items.length - 1 ? items[activeIdx + 1] : null;

  const pendingList = items.filter((v) => v.needs_confirm && v.status === 'PENDING_CONFIRM');
  const autoPassedCount = items.filter(
    (v) => v.status === 'AUTO_ACCEPTED' || v.status === 'CONFIRMED'
  ).length;
  const pendingIdx = pendingList.findIndex((v) => v.photo_id === active.photo_id);
  const canMutateRun = runStatus === 'AWAITING_VISION_CONFIRM';
  const canConfirm = active.status === 'PENDING_CONFIRM' || active.status === 'UPLOADED';
  const inputsDisabled = !canConfirm || !canMutateRun || submitting;

  const sanitizedReasons = (active.confirm_reasons ?? [])
    .map((r) => sanitizeEngineeringText(r))
    .filter(Boolean);

  const failField = (field: InvalidField, msg: string) => {
    setFormError(msg);
    setInvalidField(field);
    requestAnimationFrame(() => {
      if (field === 'scale') scaleInputRef.current?.focus();
      else if (field === 'width') widthInputRef.current?.focus();
      else if (field === 'area') areaInputRef.current?.focus();
    });
  };

  const parseNonNegative = (
    raw: string,
    label: string,
    field: InvalidField
  ): number | null | 'invalid' => {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    const val = Number(trimmed);
    if (!Number.isFinite(val) || val < 0) {
      failField(field, `「${label}」必须为非负有效数字`);
      return 'invalid';
    }
    return val;
  };

  const handleAction = async (action: 'confirm' | 'reject' | 'reopen') => {
    setFormError(null);
    setInvalidField(null);
    let parsedScale: number | null = null;
    let parsedWidth: number | null = null;
    let parsedArea: number | null = null;

    if (action === 'confirm') {
      const s = parseNonNegative(mmPerPixel, '比例尺', 'scale');
      if (s === 'invalid') return;
      if (s === null) {
        failField('scale', '确认前请填写比例尺（mm/像素）');
        return;
      }
      if (s <= 0) {
        failField('scale', '比例尺（mm/像素）必须为大于 0 的数字');
        return;
      }
      const w = parseNonNegative(widthMm, '实测宽度', 'width');
      if (w === 'invalid') return;
      const a = parseNonNegative(areaM2, '病害面积', 'area');
      if (a === 'invalid') return;
      parsedScale = s;
      parsedWidth = w;
      parsedArea = a;
    }

    setSubmitting(true);
    try {
      if (action === 'confirm') {
        await onSubmitDecision(active.photo_id, action, {
          defect_type: defectType,
          mm_per_pixel: parsedScale,
          width_mm: parsedWidth,
          area_m2: parsedArea,
          redline_code: redlineCode || null,
          note: note.trim() || undefined,
        });
      } else {
        await onSubmitDecision(active.photo_id, action, {
          note: note.trim() || undefined,
        });
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section
      aria-label="现场病害照片人工复核"
      className="rounded-[14px] border border-[#E2E8F0] bg-white p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2E8F0] pb-4">
        <div className="flex flex-wrap items-center gap-3">
          <Button size="sm" variant="secondary" onClick={onBackTo3D}>
            <ArrowLeft className="h-4 w-4" />
            <span>返回三维视图</span>
          </Button>
          <h2 className="text-[17px] font-bold text-[#0F172A] tabular-nums">
            现场病害照片人工确认
            <span className="ml-2 text-[14px] font-semibold text-[#2563EB]">
              {pendingList.length > 0 && pendingIdx >= 0
                ? `（共 ${items.length} 张 · 已自动通过 ${autoPassedCount} 张，待确认第 ${pendingIdx + 1}/${pendingList.length} 张）`
                : `（共 ${items.length} 张 · 全部已核实）`}
            </span>
          </h2>
        </div>

        {items.length > 1 && (
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant="secondary"
              disabled={!prevItem}
              onClick={() => prevItem && onSelectPhoto(prevItem.photo_id)}
            >
              <ChevronLeft className="h-4 w-4" />
              <span>上一张</span>
            </Button>
            <span className="mono px-1 text-[13px] font-semibold text-[#475569]">
              第 {Math.max(1, activeIdx + 1)} / {items.length} 张
            </span>
            <Button
              size="sm"
              variant="secondary"
              disabled={!nextItem}
              onClick={() => nextItem && onSelectPhoto(nextItem.photo_id)}
            >
              <span>下一张</span>
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        )}
      </div>

      {items.length > 1 && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {items.map((it) => {
            const isPending = it.needs_confirm && it.status === 'PENDING_CONFIRM';
            const statusText =
              it.status === 'CONFIRMED' || it.status === 'AUTO_ACCEPTED'
                ? '已通过'
                : it.status === 'REJECTED'
                  ? '已排除'
                  : isPending
                    ? '待核实'
                    : '待确认';
            return (
              <button
                key={it.photo_id}
                type="button"
                aria-pressed={it.photo_id === active.photo_id}
                onClick={() => onSelectPhoto(it.photo_id)}
                className={`press-btn inline-flex min-h-[44px] items-center gap-1.5 rounded-[8px] border px-3 text-[13.5px] font-semibold tabular-nums sm:min-h-[36px] ${
                  it.photo_id === active.photo_id
                    ? 'border-[#2563EB] bg-[#EFF6FF] text-[#1D4ED8]'
                    : 'border-[#E2E8F0] bg-[#F8FAFC] text-[#475569] hover:text-[#0F172A]'
                }`}
              >
                <span>
                  第 {it.ring_id} 环 · {it.title_zh || DEFECT_TYPE_LABELS[it.defect_type] || it.defect_type}
                </span>
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[13px] ${
                    statusText === '已通过'
                      ? 'bg-[#ECFDF5] text-[#047857]'
                      : statusText === '已排除'
                        ? 'bg-[#FEF2F2] text-[#B91C1C]'
                        : 'bg-[#FFFBEB] text-[#92400E]'
                  }`}
                >
                  {statusText}
                </span>
              </button>
            );
          })}
        </div>
      )}

      <div className="mt-5 grid grid-cols-1 gap-6 lg:grid-cols-[1.25fr_1fr]">
        {/* 左侧宽画幅实拍与测宽图 */}
        <div className="flex flex-col gap-3">
          <div className="relative overflow-hidden rounded-[12px] border border-[#CBD5E1] bg-[#131B29]">
            <img
              src={active.annotated_url || active.raw_url}
              alt={`第 ${active.ring_id} 环病害实拍与测量框`}
              className="h-[360px] w-full object-contain"
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 text-[14px] text-[#475569]">
            <span className="tabular-nums">
              位置：<strong className="text-[#0F172A]">第 {active.ring_id} 环 · {active.block_id} 块</strong>
            </span>
            <span className="mono">
              视觉把握度：<strong className="text-[#0F172A]">{Math.round((active.confidence || 0) * 100)}%</strong>
            </span>
          </div>
          {sanitizedReasons.length > 0 && (
            <div className="rounded-[12px] border border-[#FCD34D] bg-[#FFFBEB] px-4 py-3 text-[14px] text-[#92400E]">
              <strong>需要人工确认的原因：</strong>
              {sanitizedReasons.join('；')}
            </div>
          )}
        </div>

        {/* 右侧核对表单 */}
        <div className="flex flex-col gap-4 rounded-[12px] border border-[#E2E8F0] bg-[#F8FAFC] p-5">
          <div className="flex items-center justify-between">
            <span className="text-[15px] font-bold text-[#0F172A]">核对测量数值</span>
            <Badge
              tone={
                active.status === 'CONFIRMED' || active.status === 'AUTO_ACCEPTED'
                  ? 'green'
                  : active.status === 'REJECTED'
                    ? 'red'
                    : 'amber'
              }
            >
              {active.status === 'CONFIRMED'
                ? '已人工确认'
                : active.status === 'REJECTED'
                  ? '已排除出定级'
                  : active.status === 'AUTO_ACCEPTED'
                    ? '自动通过'
                    : '等待确认'}
            </Badge>
          </div>

          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            <div>
              <label htmlFor="vr-defect-type" className="mb-1 block text-[13.5px] font-semibold text-[#334155]">
                病害类别
              </label>
              <select
                id="vr-defect-type"
                disabled={inputsDisabled}
                value={defectType}
                onChange={(e) => setDefectType(e.target.value)}
                className="min-h-[40px] w-full rounded-[8px] border border-[#CBD5E1] bg-white px-3 text-[14px] text-[#0F172A] disabled:cursor-not-allowed disabled:bg-[#F1F5F9] disabled:text-[#526075]"
              >
                {Object.entries(DEFECT_TYPE_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="vr-width-mm" className="mb-1 block text-[13.5px] font-semibold text-[#334155]">
                实测宽度（mm）
              </label>
              <input
                ref={widthInputRef}
                id="vr-width-mm"
                type="number"
                min="0"
                step="0.01"
                disabled={inputsDisabled}
                value={widthMm}
                onChange={(e) => {
                  setWidthMm(e.target.value);
                  if (invalidField === 'width') {
                    setInvalidField(null);
                    setFormError(null);
                  }
                }}
                aria-invalid={invalidField === 'width' ? true : undefined}
                aria-describedby={invalidField === 'width' && formError ? 'vr-form-error' : undefined}
                placeholder="例如 0.42"
                className={`mono min-h-[40px] w-full rounded-[8px] border bg-white px-3 text-[14px] text-[#0F172A] disabled:cursor-not-allowed disabled:bg-[#F1F5F9] disabled:text-[#526075] ${
                  invalidField === 'width' ? 'border-[#DC2626]' : 'border-[#CBD5E1]'
                }`}
              />
            </div>

            <div>
              <label htmlFor="vr-scale" className="mb-1 block text-[13.5px] font-semibold text-[#334155]">
                比例尺（mm/像素）
              </label>
              <input
                ref={scaleInputRef}
                id="vr-scale"
                type="number"
                min="0"
                step="0.01"
                disabled={inputsDisabled}
                value={mmPerPixel}
                onChange={(e) => {
                  setMmPerPixel(e.target.value);
                  if (invalidField === 'scale') {
                    setInvalidField(null);
                    setFormError(null);
                  }
                }}
                aria-invalid={invalidField === 'scale' ? true : undefined}
                aria-describedby={invalidField === 'scale' && formError ? 'vr-form-error' : undefined}
                placeholder="例如 0.25"
                className={`mono min-h-[40px] w-full rounded-[8px] border bg-white px-3 text-[14px] text-[#0F172A] disabled:cursor-not-allowed disabled:bg-[#F1F5F9] disabled:text-[#526075] ${
                  invalidField === 'scale' ? 'border-[#DC2626]' : 'border-[#CBD5E1]'
                }`}
              />
            </div>

            <div>
              <label htmlFor="vr-area" className="mb-1 block text-[13.5px] font-semibold text-[#334155]">
                病害面积（㎡）
              </label>
              <input
                ref={areaInputRef}
                id="vr-area"
                type="number"
                min="0"
                step="0.01"
                disabled={inputsDisabled}
                value={areaM2}
                onChange={(e) => {
                  setAreaM2(e.target.value);
                  if (invalidField === 'area') {
                    setInvalidField(null);
                    setFormError(null);
                  }
                }}
                aria-invalid={invalidField === 'area' ? true : undefined}
                aria-describedby={invalidField === 'area' && formError ? 'vr-form-error' : undefined}
                placeholder="选填"
                className={`mono min-h-[40px] w-full rounded-[8px] border bg-white px-3 text-[14px] text-[#0F172A] disabled:cursor-not-allowed disabled:bg-[#F1F5F9] disabled:text-[#526075] ${
                  invalidField === 'area' ? 'border-[#DC2626]' : 'border-[#CBD5E1]'
                }`}
              />
            </div>
          </div>

          <div>
            <label htmlFor="vr-redline" className="mb-1 block text-[13.5px] font-semibold text-[#334155]">
              安全红线核查（国标第 5.0.12 条）
            </label>
            <select
              id="vr-redline"
              disabled={inputsDisabled}
              value={redlineCode}
              onChange={(e) => setRedlineCode(e.target.value)}
              className="min-h-[40px] w-full rounded-[8px] border border-[#CBD5E1] bg-white px-3 text-[14px] text-[#0F172A] disabled:cursor-not-allowed disabled:bg-[#F1F5F9] disabled:text-[#526075]"
            >
              <option value="">未触及结构安全红线</option>
              {REDLINE_OPTIONS.map((opt) => (
                <option key={opt.code} value={opt.code}>
                  {opt.code} · {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="vr-note" className="mb-1 block text-[13.5px] font-semibold text-[#334155]">
              工程师复核备注（选填）
            </label>
            <input
              id="vr-note"
              type="text"
              disabled={inputsDisabled}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="可填写现场核实情况"
              className="min-h-[40px] w-full rounded-[8px] border border-[#CBD5E1] bg-white px-3 text-[14px] text-[#0F172A] disabled:cursor-not-allowed disabled:bg-[#F1F5F9] disabled:text-[#526075]"
            />
          </div>

          {formError && (
            <p id="vr-form-error" role="alert" className="text-[13.5px] font-semibold text-[#B91C1C]">
              {formError}
            </p>
          )}

          <div className="mt-auto flex flex-wrap items-center gap-2.5 pt-2">
            {canConfirm && canMutateRun ? (
              <>
                <Button
                  variant="primary"
                  size="lg"
                  disabled={submitting}
                  onClick={() => void handleAction('confirm')}
                  className="flex-1"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  <span>确认实测并继续</span>
                </Button>
                <Button
                  variant="secondary"
                  size="lg"
                  disabled={submitting}
                  onClick={() => void handleAction('reject')}
                >
                  <XCircle className="h-4 w-4" />
                  <span>排除此图（不计入定级）</span>
                </Button>
              </>
            ) : !canConfirm && canMutateRun ? (
              <Button
                variant="secondary"
                disabled={submitting}
                onClick={() => void handleAction('reopen')}
              >
                <RotateCcw className="h-4 w-4" />
                <span>撤回重审</span>
              </Button>
            ) : (
              <p className="w-full rounded-[8px] border border-[#E2E8F0] bg-white px-3.5 py-2.5 text-[13.5px] font-medium text-[#475569]">
                本次评估已结束，当前现场照片记录仅供只读核查。
              </p>
            )}
          </div>
        </div>
      </div>
    </section>
  );
};
