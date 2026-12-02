import React, { useEffect, useState } from 'react';
import { ArrowLeft, CheckCircle2, RotateCcw, XCircle } from 'lucide-react';
import { DEFECT_TYPE_LABELS, REDLINE_OPTIONS } from '../../constants';
import type { VisionEvidence } from '../../types';
import { Badge, Button } from '../ui/Primitives';

export interface VisionReviewBoxProps {
  items: VisionEvidence[];
  selectedPhotoId: string | null;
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

export const VisionReviewBox: React.FC<VisionReviewBoxProps> = ({
  items,
  selectedPhotoId,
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
  const [submitting, setSubmitting] = useState<boolean>(false);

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
  }, [active]);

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

  const pendingList = items.filter((v) => v.needs_confirm && v.status === 'PENDING_CONFIRM');
  const autoPassedCount = items.filter((v) => v.status === 'AUTO_ACCEPTED' || v.status === 'CONFIRMED').length;
  const pendingIdx = pendingList.findIndex((v) => v.photo_id === active.photo_id);
  const canConfirm = active.status === 'PENDING_CONFIRM' || active.status === 'UPLOADED';

  const handleAction = async (action: 'confirm' | 'reject' | 'reopen') => {
    setSubmitting(true);
    try {
      await onSubmitDecision(active.photo_id, action, {
        defect_type: defectType,
        mm_per_pixel: mmPerPixel.trim() ? Number(mmPerPixel) : null,
        width_mm: widthMm.trim() ? Number(widthMm) : null,
        area_m2: areaM2.trim() ? Number(areaM2) : null,
        redline_code: redlineCode || null,
        note: note.trim() || undefined,
      });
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
          <h2 className="text-[17px] font-bold text-[#0F172A]">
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
            {items.map((it) => (
              <button
                key={it.photo_id}
                type="button"
                onClick={() => onSelectPhoto(it.photo_id)}
                className={`press-btn h-8 rounded-[6px] border px-3 text-[13.5px] font-semibold ${
                  it.photo_id === active.photo_id
                    ? 'border-[#2563EB] bg-[#EFF6FF] text-[#1D4ED8]'
                    : 'border-[#E2E8F0] bg-[#F8FAFC] text-[#475569]'
                }`}
              >
                第 {it.ring_id} 环 · {it.title_zh || DEFECT_TYPE_LABELS[it.defect_type] || it.defect_type}
              </button>
            ))}
          </div>
        )}
      </div>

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
            <span>
              位置：<strong className="text-[#0F172A]">第 {active.ring_id} 环 · {active.block_id} 块</strong>
            </span>
            <span className="mono">
              视觉把握度：<strong className="text-[#0F172A]">{Math.round((active.confidence || 0) * 100)}%</strong>
            </span>
          </div>
          {active.confirm_reasons?.length > 0 && (
            <div className="rounded-[10px] border border-[#FCD34D] bg-[#FFFBEB] px-4 py-3 text-[14px] text-[#92400E]">
              <strong>需要人工确认的原因：</strong>
              {active.confirm_reasons.join('；')}
            </div>
          )}
        </div>

        {/* 右侧清爽核对表单 */}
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
                  ? '已驳回'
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
                value={defectType}
                onChange={(e) => setDefectType(e.target.value)}
                className="h-10 w-full rounded-[8px] border border-[#CBD5E1] bg-white px-3 text-[14px] text-[#0F172A]"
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
                实测宽度（毫米）
              </label>
              <input
                id="vr-width-mm"
                type="number"
                step="0.01"
                value={widthMm}
                onChange={(e) => setWidthMm(e.target.value)}
                placeholder="例如 0.42"
                className="mono h-10 w-full rounded-[8px] border border-[#CBD5E1] bg-white px-3 text-[14px] text-[#0F172A]"
              />
            </div>

            <div>
              <label htmlFor="vr-scale" className="mb-1 block text-[13.5px] font-semibold text-[#334155]">
                比例尺（毫米/像素）
              </label>
              <input
                id="vr-scale"
                type="number"
                step="0.01"
                value={mmPerPixel}
                onChange={(e) => setMmPerPixel(e.target.value)}
                placeholder="例如 0.25"
                className="mono h-10 w-full rounded-[8px] border border-[#CBD5E1] bg-white px-3 text-[14px] text-[#0F172A]"
              />
            </div>

            <div>
              <label htmlFor="vr-area" className="mb-1 block text-[13.5px] font-semibold text-[#334155]">
                病害面积（平方米）
              </label>
              <input
                id="vr-area"
                type="number"
                step="0.01"
                value={areaM2}
                onChange={(e) => setAreaM2(e.target.value)}
                placeholder="选填"
                className="mono h-10 w-full rounded-[8px] border border-[#CBD5E1] bg-white px-3 text-[14px] text-[#0F172A]"
              />
            </div>
          </div>

          <div>
            <label htmlFor="vr-redline" className="mb-1 block text-[13.5px] font-semibold text-[#334155]">
              安全红线核查（国标第 5.0.12 条）
            </label>
            <select
              id="vr-redline"
              value={redlineCode}
              onChange={(e) => setRedlineCode(e.target.value)}
              className="h-10 w-full rounded-[8px] border border-[#CBD5E1] bg-white px-3 text-[14px] text-[#0F172A]"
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
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="可填写现场核实情况"
              className="h-10 w-full rounded-[8px] border border-[#CBD5E1] bg-white px-3 text-[14px] text-[#0F172A]"
            />
          </div>

          <div className="mt-auto flex flex-wrap items-center gap-2.5 pt-2">
            {canConfirm ? (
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
                  <span>驳回此图</span>
                </Button>
              </>
            ) : (
              <Button
                variant="secondary"
                disabled={submitting}
                onClick={() => void handleAction('reopen')}
              >
                <RotateCcw className="h-4 w-4" />
                <span>撤回重审</span>
              </Button>
            )}
          </div>
        </div>
      </div>
    </section>
  );
};
