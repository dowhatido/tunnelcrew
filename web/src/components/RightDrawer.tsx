import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  BookOpen,
  Check,
  CheckCircle2,
  Code2,
  Cpu,
  Download,
  Eye,
  FileText,
  GitCompare,
  Maximize2,
  Minimize2,
  RotateCcw,
  ShieldAlert,
  XCircle,
} from 'lucide-react';
import {
  ARTIFACT_ITEMS,
  DEFECT_TYPE_LABELS,
  EVENT_ROLE_META,
  GRADE_COLORS,
  REDLINE_OPTIONS,
} from '../constants';
import { getArtifactDownloadUrl } from '../api';
import type {
  ArtifactMeta,
  DiffResponse,
  EvalResultBundle,
  LlmCallAudit,
  ReportAnchor,
  RightTab,
  RingEvalResult,
  SseEventEnvelope,
  TraceEntry,
  TraceResponse,
  VisionEvidence,
} from '../types';

interface RightDrawerProps {
  expanded: boolean;
  activeTab: RightTab;
  runId: string | null;
  runStatus: string;
  events: SseEventEnvelope[];
  selectedRingId: number | null;
  ringResultMap: Map<number, RingEvalResult>;
  photos: VisionEvidence[];
  result: EvalResultBundle | null;
  reportMd: string;
  reportAnchors: ReportAnchor[];
  traceData: TraceResponse | null;
  selectedTraceId: string | null;
  diffData: DiffResponse | null;
  artifacts: ArtifactMeta[];
  llmCalls: LlmCallAudit[];
  submittingVision: boolean;
  onToggleExpand: () => void;
  onTabChange: (tab: RightTab) => void;
  onOpenDiffModal: () => void;
  onSelectTrace: (traceId: string) => void;
  onFocusRing: (ringId: number, endRingId?: number) => void;
  onConfirmVisionItem: (decision: {
    photo_id: string;
    action: 'confirm' | 'reject';
    defect_type: string;
    mm_per_pixel: number | null;
    width_mm: number | null;
    length_m: number | null;
    area_m2: number | null;
    leakage_state: number | null;
    redline_code: string | null;
    note: string;
  }) => void;
  onRetryDiagnosis: () => void;
  onEnterReplay: () => void;
}

const EVENT_TONE: Record<string, { bg: string; fg: string }> = {
  neutral: { bg: '#EAEFF3', fg: '#465260' },
  accent: { bg: '#E8F0F8', fg: '#1D5A96' },
  grade1: { bg: '#E8F4EE', fg: '#2A7B5B' },
  grade3: { bg: '#FBF3E2', fg: '#B57614' },
  grade4: { bg: '#FCECE5', fg: '#C75126' },
  grade5: { bg: '#FBE9EA', fg: '#B42C32' },
};

function formatBytes(bytes?: number): string {
  if (!bytes || bytes <= 0) return '-';
  if (bytes < 1024) return `${bytes} B`;
  return `${(bytes / 1024).toFixed(1)} KB`;
}

export const RightDrawer: React.FC<RightDrawerProps> = ({
  expanded,
  activeTab,
  runId,
  runStatus,
  events,
  selectedRingId,
  ringResultMap,
  photos,
  result,
  reportMd,
  reportAnchors,
  traceData,
  selectedTraceId,
  diffData,
  artifacts,
  llmCalls,
  submittingVision,
  onToggleExpand,
  onTabChange,
  onOpenDiffModal,
  onSelectTrace,
  onFocusRing,
  onConfirmVisionItem,
  onRetryDiagnosis,
  onEnterReplay,
}) => {
  const pendingPhotos = useMemo(
    () => photos.filter((p) => p.status === 'PENDING_CONFIRM' || (p.needs_confirm && p.status !== 'CONFIRMED' && p.status !== 'REJECTED')),
    [photos]
  );

  // Vision HITL form state bound to the first pending photo
  const activePendingPhoto = pendingPhotos[0] ?? null;
  const [showAnnotatedImg, setShowAnnotatedImg] = useState(true);
  const [vDefectType, setVDefectType] = useState('leakage');
  const [vScale, setVScale] = useState('');
  const [vWidthMm, setVWidthMm] = useState('');
  const [vLengthM, setVLengthM] = useState('');
  const [vAreaM2, setVAreaM2] = useState('');
  const [vLeakState, setVLeakState] = useState('3');
  const [vRedline, setVRedline] = useState('');
  const [vNote, setVNote] = useState('');
  const [traceCodeTab, setTraceCodeTab] = useState<'code' | 'diff'>('code');

  useEffect(() => {
    if (!activePendingPhoto) return;
    setShowAnnotatedImg(Boolean(activePendingPhoto.annotated_url));
    setVDefectType(activePendingPhoto.defect_type || 'leakage');
    setVScale(
      activePendingPhoto.mm_per_pixel !== null && activePendingPhoto.mm_per_pixel !== undefined
        ? String(activePendingPhoto.mm_per_pixel)
        : ''
    );
    setVWidthMm(
      activePendingPhoto.measurements?.width_mm != null
        ? String(activePendingPhoto.measurements.width_mm)
        : ''
    );
    setVLengthM(
      activePendingPhoto.measurements?.length_m != null
        ? String(activePendingPhoto.measurements.length_m)
        : ''
    );
    setVAreaM2(
      activePendingPhoto.measurements?.area_m2 != null
        ? String(activePendingPhoto.measurements.area_m2)
        : ''
    );
    setVLeakState(
      activePendingPhoto.leakage_state != null ? String(activePendingPhoto.leakage_state) : '3'
    );
    setVRedline(activePendingPhoto.redline_flags?.[0] || '');
    setVNote('');
  }, [activePendingPhoto?.photo_id]);

  const selectedRing = selectedRingId !== null ? ringResultMap.get(selectedRingId) ?? null : null;
  const selectedRingPhotos = useMemo(
    () => (selectedRingId !== null ? photos.filter((p) => p.ring_id === selectedRingId) : []),
    [photos, selectedRingId]
  );

  // Active traceability entry
  const activeTrace: TraceEntry | null = useMemo(() => {
    if (!traceData?.traces) return null;
    if (selectedTraceId && traceData.traces[selectedTraceId]) {
      return traceData.traces[selectedTraceId];
    }
    const keys = Object.keys(traceData.traces);
    if (keys.length === 0) return null;
    return traceData.traces['metric:interval_level'] ?? traceData.traces[keys[0]];
  }, [traceData, selectedTraceId]);

  const traceLlmCalls: LlmCallAudit[] = useMemo(() => {
    if (activeTrace?.llm_calls && activeTrace.llm_calls.length > 0) {
      return activeTrace.llm_calls;
    }
    return llmCalls;
  }, [activeTrace, llmCalls]);

  const artifactMap = useMemo(() => {
    const map = new Map<string, ArtifactMeta>();
    artifacts.forEach((a) => map.set(a.name, a));
    return map;
  }, [artifacts]);

  const parsedReportLines = useMemo(() => {
    if (!reportMd) return [];
    return reportMd.split('\n');
  }, [reportMd]);

  const submitDecision = (action: 'confirm' | 'reject') => {
    if (!activePendingPhoto) return;
    const toNum = (s: string) => {
      const t = s.trim();
      if (!t) return null;
      const n = Number(t);
      return Number.isNaN(n) ? null : n;
    };
    onConfirmVisionItem({
      photo_id: activePendingPhoto.photo_id,
      action,
      defect_type: vDefectType,
      mm_per_pixel: toNum(vScale),
      width_mm: toNum(vWidthMm),
      length_m: toNum(vLengthM),
      area_m2: toNum(vAreaM2),
      leakage_state: vDefectType === 'leakage' ? toNum(vLeakState) : null,
      redline_code: vRedline || null,
      note: vNote.trim(),
    });
  };

  return (
    <aside
      id="right-inspector-drawer"
      className={`${
        expanded ? 'w-[520px] min-[1400px]:w-[560px]' : 'w-[388px] min-[1400px]:w-[416px]'
      } shrink-0 bg-[#FAFBFD] border-l border-[rgba(20,27,36,0.09)] flex flex-col h-full overflow-hidden z-10`}
    >
      {/* Top 3-Segment Navigation Header */}
      <div className="h-11 px-3 border-b border-[rgba(20,27,36,0.09)] flex items-center justify-between gap-2 shrink-0">
        <div className="inline-flex items-center bg-[#EAEFF3] p-0.5 rounded-[6px] flex-1">
          {(
            [
              { id: 'timeline', label: '协作时间轴', icon: Activity },
              {
                id: 'vision',
                label: pendingPhotos.length > 0 ? `视觉与单环 (${pendingPhotos.length})` : '视觉与单环',
                icon: Eye,
              },
              { id: 'report', label: '报告与溯源', icon: FileText },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            const active = activeTab === t.id;
            const highlightAmber = t.id === 'vision' && pendingPhotos.length > 0 && !active;
            return (
              <button
                key={t.id}
                id={`tab-right-${t.id}`}
                type="button"
                onClick={() => onTabChange(t.id)}
                className={`flex-1 inline-flex items-center justify-center gap-1.5 h-7 px-2 rounded-[5px] text-[12px] font-medium whitespace-nowrap ${
                  active
                    ? 'bg-[#FAFBFD] text-[#1D5A96] shadow-sm'
                    : highlightAmber
                      ? 'bg-[#FBF3E2] text-[#B57614]'
                      : 'text-[#465260]'
                }`}
              >
                <Icon className="w-[14px] h-[14px] shrink-0" strokeWidth={2} />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>

        <button
          id="btn-toggle-drawer-width"
          type="button"
          onClick={onToggleExpand}
          title={expanded ? '收窄检查抽屉' : '展宽检查抽屉'}
          className="btn-ghost w-7 h-7 rounded-[6px] inline-flex items-center justify-center text-[#6D7A89] shrink-0"
        >
          {expanded ? (
            <Minimize2 className="w-[15px] h-[15px]" strokeWidth={2} />
          ) : (
            <Maximize2 className="w-[15px] h-[15px]" strokeWidth={2} />
          )}
        </button>
      </div>

      {/* TAB 1: Multi-Agent Timeline */}
      <div
        id="panel-right-timeline"
        hidden={activeTab !== 'timeline'}
        className="flex-1 overflow-y-auto p-3.5 space-y-2.5"
      >
        {runStatus === 'FAILED' && (
          <div className="p-3 rounded-[8px] bg-[#FBE9EA] border border-[#B42C32] space-y-2">
            <div className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[#B42C32]">
              <XCircle className="w-[16px] h-[16px]" strokeWidth={2} />
              <span>本次诊断未通过验算或已中断</span>
            </div>
            <p className="text-[12px] text-[#465260]">
              系统已保留全部轮次审计记录与失败诊断报告，您可以修正配置后重试，或切换至本地归档执行离线回放。
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onRetryDiagnosis}
                className="btn-accent h-7 px-3 rounded-[6px] text-[12px] font-medium inline-flex items-center gap-1"
              >
                <RotateCcw className="w-[13px] h-[13px]" strokeWidth={2} />
                <span>重试诊断</span>
              </button>
              <button
                type="button"
                onClick={onEnterReplay}
                className="btn-surface h-7 px-3 rounded-[6px] text-[12px] font-medium"
              >
                进入离线回放
              </button>
            </div>
          </div>
        )}

        {events.length === 0 ? (
          <div className="space-y-3 pt-2">
            <div className="p-3.5 rounded-[8px] bg-[#EAEFF3] border border-[rgba(20,27,36,0.09)]">
              <div className="text-[13px] font-semibold text-[#141B24] mb-1">
                三步发起盾构隧道健康诊断
              </div>
              <p className="text-[12px] text-[#465260]">
                当前已预加载三维素模管片与国标规则库，您可以按以下顺序运行完整多智能体诊断闭环：
              </p>
            </div>
            <ol className="space-y-2 text-[12px] text-[#465260]">
              <li className="p-2.5 rounded-[8px] bg-[#FAFBFD] border border-[rgba(20,27,36,0.09)] flex gap-2.5">
                <span className="w-5 h-5 rounded-full bg-[#E8F0F8] text-[#1D5A96] font-mono-num font-bold inline-flex items-center justify-center shrink-0">
                  1
                </span>
                <span>在左侧选择内置黄金算例（如 81 环官方基准或上海 582 环），或导入巡检数据表。</span>
              </li>
              <li className="p-2.5 rounded-[8px] bg-[#FAFBFD] border border-[rgba(20,27,36,0.09)] flex gap-2.5">
                <span className="w-5 h-5 rounded-full bg-[#E8F0F8] text-[#1D5A96] font-mono-num font-bold inline-flex items-center justify-center shrink-0">
                  2
                </span>
                <span>按需加载内置病害照片或上传现场实拍图，验证视觉测量与人工复核门禁。</span>
              </li>
              <li className="p-2.5 rounded-[8px] bg-[#FAFBFD] border border-[rgba(20,27,36,0.09)] flex gap-2.5">
                <span className="w-5 h-5 rounded-full bg-[#E8F0F8] text-[#1D5A96] font-mono-num font-bold inline-flex items-center justify-center shrink-0">
                  3
                </span>
                <span>点击顶部「开始健康诊断」或「离线回放」，实时观察多智能体协作、三维纠偏与四级溯源。</span>
              </li>
            </ol>
          </div>
        ) : (
          <div className="space-y-2">
            {events.map((ev) => {
              const meta = EVENT_ROLE_META[ev.type] ?? { role: '总控底座', tone: 'neutral' };
              let toneKey = meta.tone;
              const isReject =
                ev.type === 'route.rejected' ||
                ev.type === 'run.failed' ||
                (ev.type === 'static.checked' && ev.payload?.passed === false) ||
                (ev.type === 'verify.result' && Number(ev.payload?.mismatch_count ?? 0) > 0);
              if (isReject && ev.type === 'verify.result') toneKey = 'grade4';
              else if (isReject) toneKey = 'grade5';
              const toneStyle = EVENT_TONE[toneKey] ?? EVENT_TONE.neutral;
              const anomalyList = Array.isArray(ev.payload?.anomaly_rings)
                ? (ev.payload.anomaly_rings as number[])
                : [];

              return (
                <div
                  key={`${ev.seq}-${ev.type}`}
                  className="p-2.5 rounded-[8px] bg-[#FAFBFD] border border-[rgba(20,27,36,0.09)] space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="inline-flex items-center gap-1.5">
                      <span
                        className="px-2 py-0.5 rounded-full text-[11px] font-semibold"
                        style={{ backgroundColor: toneStyle.bg, color: toneStyle.fg }}
                      >
                        {meta.role}
                      </span>
                      <span className="text-[11px] font-mono-num text-[#6D7A89]">
                        第 {ev.round || 1} 轮
                      </span>
                    </div>
                    <span className="text-[11px] font-mono-num text-[#6D7A89]">
                      +{typeof ev.t === 'number' ? ev.t.toFixed(2) : '0.00'}s
                    </span>
                  </div>

                  <div className="text-[13px] text-[#141B24] leading-[1.5]">{ev.msg}</div>

                  {(isReject || anomalyList.length > 0) && (
                    <div className="flex items-center justify-between gap-2 pt-1">
                      {anomalyList.length > 0 ? (
                        <div className="flex items-center gap-1 flex-wrap">
                          {anomalyList.slice(0, 6).map((rid) => (
                            <button
                              key={rid}
                              type="button"
                              onClick={() => onFocusRing(rid)}
                              className="px-1.5 py-0.5 rounded-[4px] bg-[#FBE9EA] text-[#B42C32] text-[11px] font-mono-num font-semibold"
                            >
                              聚焦第 {rid} 环
                            </button>
                          ))}
                        </div>
                      ) : (
                        <span />
                      )}

                      {isReject && (
                        <button
                          type="button"
                          onClick={onOpenDiffModal}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[4px] bg-[#E8F0F8] text-[#1D5A96] text-[11px] font-semibold shrink-0"
                        >
                          <GitCompare className="w-[12px] h-[12px]" strokeWidth={2} />
                          <span>查看代码差异</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* TAB 2: Vision HITL Confirm Card + Selected Ring Ledger */}
      <div
        id="panel-right-vision"
        hidden={activeTab !== 'vision'}
        className="flex-1 overflow-y-auto p-3.5 space-y-4"
      >
        {/* Sticky Amber HITL Confirmation Card */}
        {activePendingPhoto && (
          <div
            id="vision-hitl-confirm-card"
            className="p-3 rounded-[8px] bg-[#FBF3E2] border border-[#B57614] space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[#B57614]">
                <AlertTriangle className="w-[16px] h-[16px]" strokeWidth={2} />
                <span>工程师人工复核卡（待确认 {pendingPhotos.length} 张）</span>
              </div>
              <span className="text-[11px] font-mono-num px-1.5 py-0.5 rounded-[4px] bg-[#FAFBFD] text-[#141B24]">
                {activePendingPhoto.photo_id} · 第 {activePendingPhoto.ring_id} 环 {activePendingPhoto.block_id}
              </span>
            </div>

            {/* HITL Trigger Reasons */}
            <div className="p-2 rounded-[6px] bg-[#FAFBFD] border border-[rgba(181,118,20,0.28)] text-[12px] text-[#465260] space-y-0.5">
              {(activePendingPhoto.confirm_reasons && activePendingPhoto.confirm_reasons.length > 0
                ? activePendingPhoto.confirm_reasons
                : ['未标定物理比例尺或置信度不足，需人工复核确认']
              ).map((reason, idx) => (
                <div key={idx} className="inline-flex items-start gap-1.5">
                  <AlertCircle className="w-[13px] h-[13px] text-[#B57614] mt-0.5 shrink-0" strokeWidth={2} />
                  <span>{reason}</span>
                </div>
              ))}
            </div>

            {/* Image Toggle: Raw vs OpenCV Annotated */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-[#465260] min-w-0 truncate">
                  影像比对（{activePendingPhoto.detector_mode_zh || '视觉双引擎分析'}）
                </span>
                <div className="inline-flex items-center bg-[#FAFBFD] p-0.5 rounded-[5px] border border-[rgba(20,27,36,0.12)] shrink-0">
                  <button
                    type="button"
                    onClick={() => setShowAnnotatedImg(false)}
                    className={`px-2 py-0.5 rounded-[4px] text-[11px] font-medium whitespace-nowrap shrink-0 ${
                      !showAnnotatedImg ? 'bg-[#1D5A96] text-[#FAFBFD]' : 'text-[#465260]'
                    }`}
                  >
                    原始实拍
                  </button>
                  <button
                    type="button"
                    disabled={!activePendingPhoto.annotated_url}
                    onClick={() => setShowAnnotatedImg(true)}
                    className={`px-2 py-0.5 rounded-[4px] text-[11px] font-medium whitespace-nowrap shrink-0 ${
                      showAnnotatedImg ? 'bg-[#1D5A96] text-[#FAFBFD]' : 'text-[#465260]'
                    } disabled:opacity-45`}
                  >
                    测量标注图
                  </button>
                </div>
              </div>
              <div className="rounded-[6px] overflow-hidden border border-[rgba(20,27,36,0.12)] bg-[#141B24]/5">
                <img
                  src={
                    showAnnotatedImg && activePendingPhoto.annotated_url
                      ? activePendingPhoto.annotated_url
                      : activePendingPhoto.raw_url
                  }
                  alt={activePendingPhoto.title_zh || activePendingPhoto.photo_id}
                  className="w-full max-h-[190px] object-contain bg-[#EAEFF3]"
                />
              </div>
            </div>

            {/* Calibration & Defect Correction Form */}
            <div className="grid grid-cols-2 gap-2 text-[12px]">
              <div>
                <label className="block text-[11px] text-[#465260] mb-0.5">病害类别</label>
                <select
                  value={vDefectType}
                  onChange={(e) => setVDefectType(e.target.value)}
                  className="w-full h-7 px-2 rounded-[4px] bg-[#FAFBFD] border border-[rgba(20,27,36,0.16)]"
                >
                  {Object.entries(DEFECT_TYPE_LABELS).map(([k, lbl]) => (
                    <option key={k} value={k}>
                      {lbl}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] text-[#465260] mb-0.5">标定比例尺（mm/像素）</label>
                <input
                  type="text"
                  value={vScale}
                  placeholder="例如 0.2"
                  onChange={(e) => setVScale(e.target.value)}
                  className="w-full h-7 px-2 rounded-[4px] bg-[#FAFBFD] border border-[rgba(20,27,36,0.16)] font-mono-num"
                />
              </div>
              <div>
                <label className="block text-[11px] text-[#465260] mb-0.5">实测宽度（mm）</label>
                <input
                  type="text"
                  value={vWidthMm}
                  placeholder="无标尺可留空"
                  onChange={(e) => setVWidthMm(e.target.value)}
                  className="w-full h-7 px-2 rounded-[4px] bg-[#FAFBFD] border border-[rgba(20,27,36,0.16)] font-mono-num"
                />
              </div>
              <div>
                <label className="block text-[11px] text-[#465260] mb-0.5">
                  {vDefectType === 'leakage' ? '渗漏状态（1-5 级）' : '实测长度（m）'}
                </label>
                {vDefectType === 'leakage' ? (
                  <select
                    value={vLeakState}
                    onChange={(e) => setVLeakState(e.target.value)}
                    className="w-full h-7 px-2 rounded-[4px] bg-[#FAFBFD] border border-[rgba(20,27,36,0.16)] font-mono-num"
                  >
                    {[1, 2, 3, 4, 5].map((lv) => (
                      <option key={lv} value={lv}>
                        {lv} 级
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    type="text"
                    value={vLengthM}
                    placeholder="例如 1.2"
                    onChange={(e) => setVLengthM(e.target.value)}
                    className="w-full h-7 px-2 rounded-[4px] bg-[#FAFBFD] border border-[rgba(20,27,36,0.16)] font-mono-num"
                  />
                )}
              </div>
            </div>

            <div className="text-[12px]">
              <label className="block text-[11px] text-[#465260] mb-0.5">第 5.0.12 条安全红线复核</label>
              <select
                value={vRedline}
                onChange={(e) => setVRedline(e.target.value)}
                className="w-full h-7 px-2 rounded-[4px] bg-[#FAFBFD] border border-[rgba(20,27,36,0.16)]"
              >
                <option value="">未命中强制安全红线</option>
                {REDLINE_OPTIONS.map((opt) => (
                  <option key={opt.code} value={opt.code}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="text-[12px]">
              <label className="block text-[11px] text-[#465260] mb-0.5">复核意见（可选）</label>
              <input
                type="text"
                value={vNote}
                placeholder="填写现场标定或人工确认说明"
                onChange={(e) => setVNote(e.target.value)}
                className="w-full h-7 px-2 rounded-[4px] bg-[#FAFBFD] border border-[rgba(20,27,36,0.16)]"
              />
            </div>

            <div className="flex items-center gap-2 pt-1">
              <button
                id="btn-vision-confirm"
                type="button"
                disabled={submittingVision}
                onClick={() => submitDecision('confirm')}
                className="btn-accent flex-1 h-8 rounded-[6px] text-[12px] font-semibold inline-flex items-center justify-center gap-1.5"
              >
                <Check className="w-[15px] h-[15px]" strokeWidth={2} />
                <span>{submittingVision ? '提交中...' : '确认并入库'}</span>
              </button>
              <button
                id="btn-vision-reject"
                type="button"
                disabled={submittingVision}
                onClick={() => submitDecision('reject')}
                className="btn-surface h-8 px-3 rounded-[6px] text-[12px] font-medium text-[#B42C32] inline-flex items-center justify-center gap-1"
              >
                <XCircle className="w-[15px] h-[15px]" strokeWidth={2} />
                <span>驳回排除</span>
              </button>
            </div>
          </div>
        )}

        {/* Selected Ring Detailed Ledger */}
        <section className="space-y-2.5">
          <div className="flex items-center justify-between">
            <h3 className="text-[13px] font-semibold text-[#141B24]">
              {selectedRingId !== null ? `第 ${selectedRingId} 环单环病历` : '单环病历与病害明细'}
            </h3>
            {selectedRingId !== null && traceData && (
              <button
                type="button"
                onClick={() => onSelectTrace(`ring:${selectedRingId}`)}
                className="text-[12px] font-medium text-[#1D5A96] inline-flex items-center gap-1 btn-ghost px-2 py-0.5 rounded-[4px]"
              >
                <BookOpen className="w-[13px] h-[13px]" strokeWidth={2} />
                <span>四级溯源</span>
              </button>
            )}
          </div>

          {selectedRing ? (
            <div className="p-3 rounded-[8px] bg-[#FAFBFD] border border-[rgba(20,27,36,0.09)] space-y-2.5">
              <div className="flex items-center justify-between">
                <div className="inline-flex items-center gap-2">
                  <span
                    className="px-2.5 py-0.5 rounded-full text-[12px] font-semibold font-mono-num"
                    style={{
                      backgroundColor: GRADE_COLORS[selectedRing.thir]?.soft ?? '#EAEFF3',
                      color: GRADE_COLORS[selectedRing.thir]?.main ?? '#141B24',
                    }}
                  >
                    THIR {selectedRing.thir} 级
                  </span>
                  <span className="text-[12px] text-[#465260] font-mono-num">
                    病害 {selectedRing.defect_count} 项
                  </span>
                </div>
                {selectedRing.redline_triggered && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#FCECE5] text-[#C75126] text-[11px] font-semibold">
                    <ShieldAlert className="w-[12px] h-[12px]" strokeWidth={2} />
                    <span>命中 5.0.12 红线</span>
                  </span>
                )}
              </div>

              <div className="p-2 rounded-[6px] bg-[#EAEFF3] text-[12px] font-mono-num text-[#141B24]">
                {selectedRing.formula}
              </div>

              {selectedRing.defects.length === 0 ? (
                <div className="text-[12px] text-[#6D7A89]">该环未检出结构病害记录。</div>
              ) : (
                <div className="space-y-1.5">
                  {selectedRing.defects.map((d, idx) => {
                    const gc = GRADE_COLORS[d.grade];
                    return (
                      <div
                        key={idx}
                        className="p-2 rounded-[6px] border border-[rgba(20,27,36,0.09)] flex items-center justify-between gap-2 text-[12px]"
                      >
                        <div className="min-w-0">
                          <div className="font-medium text-[#141B24] truncate">
                            {d.block_id} 块 · {d.detail}
                          </div>
                          <div className="text-[11px] text-[#6D7A89] font-mono-num">
                            依据 {d.rule_id}
                            {d.photo_id ? ` · 挂载影像 ${d.photo_id}` : ''}
                          </div>
                        </div>
                        <span
                          className="px-2 py-0.5 rounded-full text-[11px] font-semibold font-mono-num shrink-0"
                          style={{ backgroundColor: gc?.soft ?? '#EAEFF3', color: gc?.main ?? '#141B24' }}
                        >
                          {d.grade} 级
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          ) : (
            <div className="p-3 rounded-[8px] border border-dashed border-[rgba(20,27,36,0.16)] text-[12px] text-[#6D7A89]">
              在中央三维隧道或二维展布图中点击任意管片环，即可查看该环全部病害记录与 THIR 算式分解。
            </div>
          )}

          {/* Attached Photos for Selected Ring */}
          {selectedRingPhotos.length > 0 && (
            <div className="space-y-2 pt-1">
              <div className="text-[12px] font-semibold text-[#465260]">
                第 {selectedRingId} 环挂载病害影像（{selectedRingPhotos.length} 张）
              </div>
              {selectedRingPhotos.map((ph) => (
                <div
                  key={ph.photo_id}
                  className="p-2.5 rounded-[8px] bg-[#FAFBFD] border border-[rgba(20,27,36,0.09)] space-y-2"
                >
                  <div className="flex items-center justify-between text-[12px]">
                    <span className="font-semibold font-mono-num text-[#141B24]">
                      {ph.photo_id} · {ph.block_id} 块 · {ph.defect_type_zh || ph.defect_type}
                    </span>
                    <span className="text-[11px] font-mono-num text-[#6D7A89]">
                      置信度 {Math.round(ph.confidence * 100)}%
                    </span>
                  </div>
                  <img
                    src={ph.annotated_url || ph.raw_url}
                    alt={ph.photo_id}
                    className="w-full max-h-[150px] object-contain rounded-[4px] bg-[#EAEFF3]"
                  />
                  {ph.visual_summary && (
                    <div className="text-[12px] text-[#465260]">{ph.visual_summary}</div>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* TAB 3: 9-Section Report + 4-Level Traceability Drill-Down + 4-Artifact Download Bar */}
      <div
        id="panel-right-report"
        hidden={activeTab !== 'report'}
        className="flex-1 flex flex-col min-h-0 overflow-hidden"
      >
        <div className="flex-1 overflow-y-auto p-3.5 space-y-4">
          {/* Quick Clickable Numeric Anchors */}
          {reportAnchors.length > 0 && (
            <div className="space-y-1.5">
              <div className="text-[12px] font-semibold text-[#465260]">
                关键数字溯源锚点（点击穿透算式、国标页码与代码行）
              </div>
              <div className="flex flex-wrap gap-1.5">
                {reportAnchors.map((anc) => {
                  const active = activeTrace?.trace_id === anc.trace_id;
                  return (
                    <button
                      key={anc.trace_id}
                      type="button"
                      data-trace-id={anc.trace_id}
                      onClick={() => onSelectTrace(anc.trace_id)}
                      className={`inline-flex items-center gap-1 px-2 py-1 rounded-[4px] text-[12px] font-mono-num border ${
                        active
                          ? 'bg-[#1D5A96] text-[#FAFBFD] border-[#1D5A96]'
                          : 'bg-[#E8F0F8] text-[#1D5A96] border-[rgba(29,90,150,0.22)]'
                      }`}
                    >
                      <span>{anc.label}：</span>
                      <span className="font-semibold underline decoration-dotted underline-offset-2">
                        {anc.value}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* 4-Level Traceability Panel */}
          {activeTrace && (
            <section
              id="four-level-trace-panel"
              className="p-3 rounded-[8px] bg-[#FAFBFD] border border-[#1D5A96] space-y-3"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[#1D5A96]">
                  <CheckCircle2 className="w-[15px] h-[15px]" strokeWidth={2} />
                  <span>四级溯源穿透 · {activeTrace.label || activeTrace.trace_id}</span>
                </div>
                {activeTrace.ring_id !== undefined && (
                  <button
                    type="button"
                    onClick={() => onFocusRing(activeTrace.ring_id!)}
                    className="text-[11px] font-medium px-2 py-0.5 rounded-[4px] bg-[#E8F0F8] text-[#1D5A96]"
                  >
                    聚焦第 {activeTrace.ring_id} 环
                  </button>
                )}
              </div>

              {/* Level 1: Formula Decomposition */}
              <div className="p-2 rounded-[6px] bg-[#EAEFF3] space-y-1">
                <div className="text-[11px] font-semibold text-[#465260]">
                  第一级 · 数值与算式分解
                </div>
                <div className="text-[13px] font-bold font-mono-num text-[#141B24]">
                  {activeTrace.value}
                </div>
                {activeTrace.formula && (
                  <div className="text-[12px] font-mono-num text-[#465260]">
                    {activeTrace.formula}
                  </div>
                )}
              </div>

              {/* Level 2: Standard Clause & Print Page */}
              <div className="p-2 rounded-[6px] bg-[#FAFBFD] border border-[rgba(20,27,36,0.09)] space-y-1">
                <div className="flex items-center justify-between text-[11px] font-semibold text-[#465260]">
                  <span className="inline-flex items-center gap-1">
                    <BookOpen className="w-[13px] h-[13px] text-[#1D5A96]" strokeWidth={2} />
                    <span>第二级 · 规范与学术条文依据</span>
                  </span>
                  {activeTrace.rule_page && (
                    <span className="font-mono-num text-[#1D5A96]">{activeTrace.rule_page}</span>
                  )}
                </div>
                <div className="text-[12px] font-semibold text-[#141B24]">
                  {activeTrace.rule_id} · {activeTrace.rule_title || '国家规程与基准条文'}
                </div>
                {activeTrace.rule_excerpt && (
                  <div className="text-[12px] text-[#465260] leading-[1.55]">
                    {activeTrace.rule_excerpt}
                  </div>
                )}
              </div>

              {/* Level 3: calc_agent.py Highlighted Lines & Diff Switch */}
              <div className="rounded-[6px] border border-[rgba(20,27,36,0.12)] overflow-hidden">
                <div className="px-2.5 py-1.5 bg-[#EAEFF3] flex items-center justify-between gap-2 flex-wrap">
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#141B24] font-mono-num min-w-0">
                    <Code2 className="w-[13px] h-[13px] text-[#1D5A96] shrink-0" strokeWidth={2} />
                    <span className="truncate">
                      第三级 · calc_agent.py
                      {activeTrace.code_start_line
                        ? `（第 ${activeTrace.code_start_line}~${activeTrace.code_end_line ?? activeTrace.code_start_line} 行）`
                        : ''}
                    </span>
                  </span>
                  <div className="inline-flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => setTraceCodeTab('code')}
                      className={`px-2 py-0.5 rounded-[4px] text-[11px] font-medium whitespace-nowrap shrink-0 ${
                        traceCodeTab === 'code' ? 'bg-[#FAFBFD] text-[#1D5A96]' : 'text-[#465260]'
                      }`}
                    >
                      源码段
                    </button>
                    <button
                      type="button"
                      onClick={() => setTraceCodeTab('diff')}
                      className={`px-2 py-0.5 rounded-[4px] text-[11px] font-medium whitespace-nowrap shrink-0 ${
                        traceCodeTab === 'diff' ? 'bg-[#FAFBFD] text-[#1D5A96]' : 'text-[#465260]'
                      }`}
                    >
                      轮次差异
                    </button>
                    <button
                      type="button"
                      onClick={onOpenDiffModal}
                      className="px-2 py-0.5 rounded-[4px] text-[11px] font-medium text-[#1D5A96] whitespace-nowrap shrink-0"
                    >
                      全屏
                    </button>
                  </div>
                </div>

                {traceCodeTab === 'code' ? (
                  <pre className="p-2.5 bg-[#FAFBFD] text-[11px] leading-[1.55] font-mono-num overflow-x-auto max-h-[168px]">
                    {(activeTrace.code_snippet || '# 该条目对应的计算逻辑已通过独立基准核验')
                      .split('\n')
                      .map((line, i) => {
                        const lineNo = (activeTrace.code_start_line || 1) + i;
                        return (
                          <div
                            key={i}
                            className={`px-1 rounded-[2px] ${
                              line.includes('@rule[') ? 'bg-[#E8F0F8] text-[#1D5A96] font-semibold' : 'text-[#141B24]'
                            }`}
                          >
                            <span className="inline-block w-8 text-[#6D7A89] select-none">{lineNo}</span>
                            <span>{line}</span>
                          </div>
                        );
                      })}
                  </pre>
                ) : (
                  <pre className="p-2.5 bg-[#FAFBFD] text-[11px] leading-[1.55] font-mono-num overflow-x-auto max-h-[168px]">
                    {(
                      activeTrace.round_diff ||
                      diffData?.revisions.find((r) => r.diff_from_prev)?.diff_from_prev ||
                      '本次运行首轮即零偏差通过，无多轮代码改写差异。'
                    )
                      .split('\n')
                      .map((line, i) => {
                        const cls = line.startsWith('+') && !line.startsWith('+++')
                          ? 'bg-[#E8F4EE] text-[#2A7B5B]'
                          : line.startsWith('-') && !line.startsWith('---')
                            ? 'bg-[#FBE9EA] text-[#B42C32]'
                            : 'text-[#465260]';
                        return (
                          <div key={i} className={`px-1 ${cls}`}>
                            {line || ' '}
                          </div>
                        );
                      })}
                  </pre>
                )}
              </div>

              {/* Level 4: Model Invocation Audit Table */}
              <div className="space-y-1.5">
                <div className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#465260]">
                  <Cpu className="w-[13px] h-[13px] text-[#1D5A96]" strokeWidth={2} />
                  <span>第四级 · 模型调用审计记录（{traceLlmCalls.length} 次）</span>
                </div>
                {traceLlmCalls.length === 0 ? (
                  <div className="text-[11px] text-[#6D7A89]">
                    本次记录由确定性基准生成或离线回放载入，未触发外部模型调用。
                  </div>
                ) : (
                  <div className="border border-[rgba(20,27,36,0.09)] rounded-[6px] overflow-hidden">
                    <table className="w-full text-[11px] font-mono-num">
                      <thead className="bg-[#EAEFF3] text-[#465260]">
                        <tr>
                          <th className="py-1 px-2 text-left font-medium">角色</th>
                          <th className="py-1 px-2 text-left font-medium">模型</th>
                          <th className="py-1 px-2 text-right font-medium">词元</th>
                          <th className="py-1 px-2 text-right font-medium">耗时</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[rgba(20,27,36,0.08)] bg-[#FAFBFD]">
                        {traceLlmCalls.slice(0, 6).map((c) => (
                          <tr key={c.call_id}>
                            <td className="py-1 px-2 text-[#141B24]">{c.agent_role}</td>
                            <td className="py-1 px-2 text-[#465260] truncate max-w-[110px]">
                              {c.model}
                            </td>
                            <td className="py-1 px-2 text-right text-[#465260]">
                              {(c.prompt_tokens || 0) + (c.completion_tokens || 0)}
                            </td>
                            <td className="py-1 px-2 text-right text-[#141B24]">
                              {c.latency_ms} ms
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </section>
          )}

          {/* Countermeasure Sections Interactive List */}
          {result && result.countermeasure_sections.length > 0 && (
            <section className="space-y-1.5">
              <div className="text-[12px] font-semibold text-[#465260]">
                第 5.0.9 条对策区段划分（点击聚焦三维区段）
              </div>
              <div className="space-y-1.5">
                {result.countermeasure_sections.map((sec) => {
                  const gc = GRADE_COLORS[sec.grade];
                  const tId = `section:${sec.start_ring}-${sec.end_ring}`;
                  return (
                    <button
                      key={tId}
                      type="button"
                      onClick={() => {
                        onFocusRing(sec.start_ring, sec.end_ring);
                        onSelectTrace(tId);
                      }}
                      className="w-full text-left p-2.5 rounded-[8px] bg-[#FAFBFD] border border-[rgba(20,27,36,0.09)] flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="text-[12px] font-semibold text-[#141B24] font-mono-num">
                          第 {sec.start_ring}~{sec.end_ring} 环（共 {sec.ring_count} 环）
                        </div>
                        <div className="text-[11px] text-[#465260] truncate mt-0.5">
                          {sec.maintenance_action || '按国标表 5.0.10 执行养护措施'}
                        </div>
                      </div>
                      <span
                        className="px-2 py-0.5 rounded-full text-[11px] font-semibold font-mono-num shrink-0"
                        style={{ backgroundColor: gc?.soft ?? '#EAEFF3', color: gc?.main ?? '#141B24' }}
                      >
                        {sec.grade} 级
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          {/* 9-Section Chinese Engineering Report */}
          <section className="space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="text-[13px] font-semibold text-[#141B24]">
                国标 6.4.3 九段式评估报告
              </h3>
              {result && (
                <span className="text-[11px] font-mono-num text-[#2A7B5B]">
                  数值锁死核验通过
                </span>
              )}
            </div>

            {parsedReportLines.length === 0 ? (
              <div className="p-3.5 rounded-[8px] border border-dashed border-[rgba(20,27,36,0.16)] text-[12px] text-[#6D7A89]">
                完成一次健康诊断或启动历史离线回放后，将在此呈现完整九段式中文工程评估报告，并支持点击任意关键指标穿透四级溯源。
              </div>
            ) : (
              <div
                id="report-reader-body"
                className="p-3.5 rounded-[8px] bg-[#FAFBFD] border border-[rgba(20,27,36,0.09)] report-prose space-y-2 text-[#141B24]"
              >
                {parsedReportLines.map((line, idx) => {
                  const trimmed = line.trim();
                  if (!trimmed) return null;
                  if (trimmed.startsWith('# ')) {
                    return (
                      <h4 key={idx} className="text-[15px] font-bold text-[#141B24] pt-1">
                        {trimmed.slice(2)}
                      </h4>
                    );
                  }
                  if (trimmed.startsWith('## ')) {
                    return (
                      <h5
                        key={idx}
                        className="text-[13px] font-bold text-[#1D5A96] pt-2 border-t border-[rgba(20,27,36,0.08)]"
                      >
                        {trimmed.slice(3)}
                      </h5>
                    );
                  }
                  if (trimmed.startsWith('### ')) {
                    return (
                      <h6 key={idx} className="text-[13px] font-semibold text-[#141B24] pt-1">
                        {trimmed.slice(4)}
                      </h6>
                    );
                  }
                  if (trimmed.startsWith('- ') || trimmed.startsWith('* ')) {
                    return (
                      <div key={idx} className="pl-3 relative text-[13px] text-[#465260]">
                        <span className="absolute left-0 text-[#1D5A96]">·</span>
                        <span>{trimmed.slice(2)}</span>
                      </div>
                    );
                  }
                  return (
                    <p key={idx} className="text-[13px] text-[#465260] tabular-nums">
                      {trimmed}
                    </p>
                  );
                })}
              </div>
            )}
          </section>
        </div>

        {/* Fixed Bottom 4-Artifact Real Download Strip */}
        <div
          id="artifact-download-bar"
          className="p-3 border-t border-[rgba(20,27,36,0.09)] bg-[#EAEFF3]/70 shrink-0"
        >
          <div className="text-[11px] font-semibold text-[#465260] mb-1.5">
            四类审计产物下载（带完整性校验指纹）
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            {ARTIFACT_ITEMS.map((item) => {
              const meta = artifactMap.get(item.name);
              const enabled = Boolean(runId && (meta || runStatus === 'DELIVERED' || runStatus === 'FAILED'));
              const href = runId ? getArtifactDownloadUrl(runId, item.name) : '#';
              return (
                <a
                  key={item.name}
                  href={enabled ? href : undefined}
                  download={enabled ? item.name : undefined}
                  aria-disabled={!enabled}
                  onClick={(e) => {
                    if (!enabled) e.preventDefault();
                  }}
                  className={`inline-flex items-center justify-between gap-1.5 px-2.5 py-1.5 rounded-[6px] border text-[12px] ${
                    enabled
                      ? 'bg-[#FAFBFD] border-[rgba(20,27,36,0.14)] text-[#141B24] btn-surface'
                      : 'bg-[#FAFBFD]/60 border-[rgba(20,27,36,0.08)] text-[#6D7A89] opacity-45 cursor-default pointer-events-none'
                  }`}
                >
                  <span className="inline-flex items-center gap-1.5 min-w-0">
                    <Download className="w-[13px] h-[13px] text-[#1D5A96] shrink-0" strokeWidth={2} />
                    <span className="font-medium truncate">{item.label}</span>
                  </span>
                  <span className="text-[10px] font-mono-num text-[#6D7A89] shrink-0">
                    {meta ? formatBytes(meta.bytes) : item.ext}
                  </span>
                </a>
              );
            })}
          </div>
        </div>
      </div>
    </aside>
  );
};
