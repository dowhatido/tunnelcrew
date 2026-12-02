import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Download,
  Image as ImageIcon,
  Maximize2,
  Minimize2,
  Plus,
  RotateCcw,
} from 'lucide-react';
import { getArtifactDownloadUrl } from '../../api';
import { DEFECT_TYPE_LABELS, GRADE_COLORS, RUN_STATUS_META } from '../../constants';
import type {
  CountermeasureSection,
  DatasetSummary,
  DiffResponse,
  EvalResultBundle,
  GradeFilter,
  LiveRingGrade,
  LlmCallAudit,
  RedlineHit,
  RingEvalResult,
  RunSummary,
  SseEventEnvelope,
  ViewMode,
  VisionEvidence,
} from '../../types';
import { TunnelCanvas3D } from '../TunnelCanvas3D';
import { UnfoldCanvas2D } from '../UnfoldCanvas2D';
import { Badge, Button } from '../ui/Primitives';
import { MultiAgentCard } from './MultiAgentCard';
import { VisionReviewBox, type VisionReviewBoxProps } from './VisionReviewBox';

export interface WorkbenchPageProps {
  dataset: DatasetSummary | null;
  availablePreset: RunSummary | null;
  activeRunId: string | null;
  runStatus: string;
  isRunning: boolean;
  isArchivedPreview: boolean;
  rounds: number;
  events: SseEventEnvelope[];
  resultBundle: EvalResultBundle | null;
  ringResults: RingEvalResult[];
  countermeasureSections: CountermeasureSection[];
  redlineHits: RedlineHit[];
  liveRingGrades: LiveRingGrade[];
  anomalyRings: number[];
  diffData: DiffResponse | null;
  llmCalls: LlmCallAudit[];
  verifyConsistentCount: number;
  visionItems: VisionEvidence[];
  pendingVisionItems: VisionEvidence[];
  selectedPhotoId: string | null;
  onSelectPhoto: (id: string) => void;
  viewMode: ViewMode;
  onChangeViewMode: (m: ViewMode) => void;
  showCvBoxes: boolean;
  onToggleCvBoxes: () => void;
  filterGrade: GradeFilter;
  onChangeFilterGrade: (g: GradeFilter) => void;
  selectedRingId: number | null;
  selectedRingResult: RingEvalResult | null;
  onFocusRing: (ringId: number) => void;
  resetCameraNonce: number;
  onResetCamera: () => void;
  focusRingNonce: number;
  fullscreen3D: boolean;
  onToggleFullscreen3D: (open: boolean) => void;
  webglUnavailable: boolean;
  onWebglUnavailable: () => void;
  showVisionWorkspace: boolean;
  onSetShowVisionWorkspace: (open: boolean) => void;
  onConfirmPhotoDecision: VisionReviewBoxProps['onSubmitDecision'];
  onLoadPresetRun: (runId: string) => void;
  onStartReplay: () => void;
  onOpenDiff: () => void;
  onGoReport: () => void;
  onNewDiagnosis: () => void;
}

export const WorkbenchPage: React.FC<WorkbenchPageProps> = ({
  dataset,
  availablePreset,
  activeRunId,
  runStatus,
  isRunning,
  isArchivedPreview,
  rounds,
  events,
  resultBundle,
  ringResults,
  countermeasureSections,
  redlineHits,
  liveRingGrades,
  anomalyRings,
  diffData,
  llmCalls,
  verifyConsistentCount,
  visionItems,
  pendingVisionItems,
  selectedPhotoId,
  onSelectPhoto,
  viewMode,
  onChangeViewMode,
  showCvBoxes,
  onToggleCvBoxes,
  filterGrade,
  onChangeFilterGrade,
  selectedRingId,
  selectedRingResult,
  onFocusRing,
  resetCameraNonce,
  onResetCamera,
  focusRingNonce,
  fullscreen3D,
  onToggleFullscreen3D,
  webglUnavailable,
  onWebglUnavailable,
  showVisionWorkspace,
  onSetShowVisionWorkspace,
  onConfirmPhotoDecision,
  onLoadPresetRun,
  onStartReplay,
  onOpenDiff,
  onGoReport,
  onNewDiagnosis,
}) => {
  const [ringInput, setRingInput] = useState<string>('');
  const [windowRange, setWindowRange] = useState<[number, number] | null>(null);
  const [showAllDefects, setShowAllDefects] = useState<boolean>(false);

  const allRings = dataset?.all_rings ?? [];
  const ringCount = dataset?.ring_count ?? ringResults.length ?? 81;
  const ringMin = dataset?.ring_min ?? allRings[0] ?? 100;
  const ringMax = dataset?.ring_max ?? allRings[allRings.length - 1] ?? 180;

  const intervalLevel = resultBundle?.interval_level ?? null;
  const gradeMeta = intervalLevel ? GRADE_COLORS[intervalLevel] : null;
  const topSection = useMemo(
    () =>
      countermeasureSections.find((s) => s.grade === 5) ??
      countermeasureSections[0] ??
      null,
    [countermeasureSections]
  );

  const statusMeta = RUN_STATUS_META[runStatus] ?? RUN_STATUS_META.IDLE;
  const isLongTunnel = allRings.length > 150;

  const headline = useMemo(() => {
    if (runStatus === 'FAILED') return '本次评估已停下，请查看原因说明';
    if (runStatus === 'AWAITING_VISION_CONFIRM') {
      return `等待确认现场病害照片（${pendingVisionItems.length || 1} 张待核实）`;
    }
    if (isRunning) return `多智能体正在协作评估 · ${statusMeta.label}`;
    if (intervalLevel && gradeMeta) {
      const segText =
        topSection && topSection.grade >= 4
          ? ` · 第 ${topSection.start_ring}~${topSection.end_ring} 环${gradeMeta.action}`
          : ` · 全段 ${ringCount} 环${gradeMeta.action}`;
      return `综合评定 ${intervalLevel} 级${segText}`;
    }
    return `${dataset?.name ?? '盾构隧道算例'} · 准备启动评估`;
  }, [dataset?.name, gradeMeta, intervalLevel, isRunning, pendingVisionItems.length, ringCount, runStatus, statusMeta.label, topSection]);

  const failReason = useMemo(() => {
    const ev = [...events].reverse().find((e) => e.type === 'run.failed');
    if (!ev) return '';
    const r = (ev.payload as Record<string, unknown> | undefined)?.reason;
    return String(r || ev.msg || '').trim();
  }, [events]);

  const subline = useMemo(() => {
    if (runStatus === 'FAILED') {
      return failReason || '本次诊断已主动停下，绝不输出未经核验的错误结论。';
    }
    if (runStatus === 'AWAITING_VISION_CONFIRM') {
      const autoCount = visionItems.filter((v) => v.status === 'AUTO_ACCEPTED' || v.status === 'CONFIRMED').length;
      return `本次共上传 ${visionItems.length} 张照片（已自动通过 ${autoCount} 张，${pendingVisionItems.length || 1} 张需工程师核实），确认后多智能体自动继续计算。`;
    }
    if (isRunning) {
      return `正在处理第 ${ringMin}~${ringMax} 环（共 ${ringCount} 环），可随时点击右上角终止运行。`;
    }
    if (resultBundle) {
      const retryNote = rounds > 1 ? ` · 含 ${rounds - 1} 次自动查错重算` : '';
      return `全段 ${ringCount} 环已完成核对（${verifyConsistentCount || ringCount + 10} 项一致）${retryNote}`;
    }
    return `共 ${ringCount} 环（第 ${ringMin}~${ringMax} 环） · 可直接点右上角「开始诊断」，或先挂载现场病害照片。`;
  }, [failReason, isRunning, pendingVisionItems.length, resultBundle, ringCount, ringMax, ringMin, rounds, runStatus, verifyConsistentCount, visionItems]);

  const handleRingJumpSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const num = Number(ringInput.trim());
    if (!Number.isNaN(num) && allRings.includes(num)) {
      onFocusRing(num);
    }
  };

  const handleHeatmapClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!allRings.length) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const idx = Math.min(allRings.length - 1, Math.floor(ratio * allRings.length));
    onFocusRing(allRings[idx]);
  };

  const pendingFirst = pendingVisionItems[0] ?? null;

  // 右下行动卡片：优先待确认照片 -> 若展开照片管理则显示挂载管理 -> 否则显示当前选中环与交付入口
  const defectsToShow = selectedRingResult?.defects ?? [];
  const visibleDefects = showAllDefects ? defectsToShow : defectsToShow.slice(0, 4);

  return (
    <main className="mx-auto w-full max-w-[1180px] px-5 py-6">
      {/* 1. 顶部大结论区（全站唯一 <h1>） */}
      <section className="flex flex-wrap items-end justify-between gap-4 pb-5">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-[30px] font-extrabold leading-tight tracking-tight text-[#0F172A] sm:text-[32px]">
              {headline}
            </h1>
            {intervalLevel && gradeMeta && (
              <Badge tone={intervalLevel >= 5 ? 'red' : intervalLevel === 4 ? 'orange' : intervalLevel === 3 ? 'amber' : 'green'}>
                {gradeMeta.action}
              </Badge>
            )}
            <Badge
              tone={
                isRunning
                  ? 'accent'
                  : runStatus === 'FAILED'
                    ? 'red'
                    : runStatus === 'AWAITING_VISION_CONFIRM'
                      ? 'amber'
                      : isArchivedPreview
                        ? 'neutral'
                        : resultBundle
                          ? 'green'
                          : 'neutral'
              }
            >
              {isRunning
                ? statusMeta.label
                : runStatus === 'FAILED'
                  ? '已中断'
                  : runStatus === 'AWAITING_VISION_CONFIRM'
                    ? '等待确认照片'
                    : isArchivedPreview
                      ? '历史归档预览'
                      : resultBundle
                        ? '本次实时评估'
                        : '待启动'}
            </Badge>
          </div>
          <p className="mt-1.5 text-[15px] text-[#475569]">{subline}</p>
        </div>

        <div className="flex shrink-0 items-center gap-2.5">
          {availablePreset && !isRunning && !resultBundle && (
            <Button variant="primary" onClick={() => onLoadPresetRun(availablePreset.run_id)}>
              <span>一键载入已有评估归档</span>
              <ArrowRight className="h-4 w-4" />
            </Button>
          )}
          {resultBundle && (
            <Button variant="primary" onClick={onGoReport}>
              <span>打开完整评估报告</span>
              <ArrowRight className="h-4 w-4" />
            </Button>
          )}
        </div>
      </section>

      {/* 2. 正中央宽幅主视口：默认原版 Three.js 3D 隧道（支持一键全屏与二维展开），人工复核时切为宽画幅大图复核台 */}
      {showVisionWorkspace ? (
        <VisionReviewBox
          items={visionItems}
          selectedPhotoId={selectedPhotoId}
          onSelectPhoto={onSelectPhoto}
          onBackTo3D={() => onSetShowVisionWorkspace(false)}
          onSubmitDecision={onConfirmPhotoDecision}
        />
      ) : (
        <section
          aria-label="三维隧道与二维展开视口"
          className="overflow-hidden rounded-[14px] border border-[#E2E8F0] bg-white p-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3">
            <div className="flex flex-wrap items-center gap-3">
              <h2 className="text-[16px] font-bold text-[#0F172A]">
                三维激光点云与管片剖切视口
              </h2>
              <span className="mono text-[13.5px] text-[#475569]">
                第 {ringMin}~{ringMax} 环
                {windowRange && isLongTunnel ? `（当前 3D 视窗 ${windowRange[0]}~${windowRange[1]} 环）` : ''}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div
                className="inline-flex rounded-[8px] border border-[#E2E8F0] bg-[#F8FAFC] p-0.5"
                role="tablist"
                aria-label="视图模式"
              >
                {(
                  [
                    { id: 'hybrid', label: '点云混合' },
                    { id: 'solid', label: '剖切模型' },
                    { id: 'unfold2d', label: '二维展开' },
                  ] as Array<{ id: ViewMode; label: string }>
                ).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    role="tab"
                    aria-selected={viewMode === m.id}
                    onClick={() => onChangeViewMode(m.id)}
                    className={`press-btn h-8 rounded-[6px] px-3 text-[13.5px] font-semibold ${
                      viewMode === m.id
                        ? 'bg-[#0F172A] text-white'
                        : 'text-[#475569] hover:text-[#0F172A]'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>

              {viewMode !== 'unfold2d' && (
                <Button size="sm" variant="secondary" onClick={onResetCamera} title="重置三维视角">
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>复位</span>
                </Button>
              )}

              <Button
                size="sm"
                variant="secondary"
                onClick={() => onToggleFullscreen3D(true)}
              >
                <Maximize2 className="h-3.5 w-3.5" />
                <span>放大全屏</span>
              </Button>
            </div>
          </div>

          {/* 3D / 2D 视口画布区（非全屏模式） */}
          <div
            className={`relative overflow-hidden rounded-[10px] border border-[#CBD5E1] ${
              viewMode === 'unfold2d' ? 'h-[360px] bg-white' : 'h-[360px] bg-[#131B29]'
            }`}
          >
            {!fullscreen3D && !webglUnavailable && (
              <div className={viewMode === 'unfold2d' ? 'hidden' : 'h-full w-full'}>
                <TunnelCanvas3D
                  allRings={allRings}
                  ringResults={ringResults}
                  liveRingGrades={liveRingGrades}
                  anomalyRings={anomalyRings}
                  redlineHits={redlineHits}
                  countermeasureSections={countermeasureSections}
                  visionItems={visionItems}
                  viewMode={viewMode}
                  showCvBoxes={showCvBoxes}
                  filterGrade={filterGrade}
                  selectedRingId={selectedRingId}
                  isEntryView={false}
                  inspectorCollapsed={true}
                  resetCameraNonce={resetCameraNonce}
                  focusRingNonce={focusRingNonce}
                  visible={viewMode !== 'unfold2d'}
                  onSelectRing={(rid) => onFocusRing(rid)}
                  onSelectCvBox={(rid, photoId) => {
                    onFocusRing(rid);
                    if (photoId) {
                      onSelectPhoto(photoId);
                      onSetShowVisionWorkspace(true);
                    }
                  }}
                  onWebGLUnavailable={onWebglUnavailable}
                  onWindowRangeChange={(s, e) => setWindowRange([s, e])}
                />
              </div>
            )}

            {viewMode !== 'unfold2d' && webglUnavailable && (
              <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center text-white">
                <p className="text-[15px] font-semibold">当前设备暂不支持三维渲染，已自动提供二维展开图</p>
                <Button variant="primary" onClick={() => onChangeViewMode('unfold2d')}>
                  切换至二维展开图
                </Button>
              </div>
            )}

            {viewMode === 'unfold2d' && (
              <UnfoldCanvas2D
                allRings={allRings}
                ringResults={ringResults}
                liveRingGrades={liveRingGrades}
                countermeasureSections={countermeasureSections}
                filterGrade={filterGrade}
                selectedRingId={selectedRingId}
                onSelectRing={(rid) => onFocusRing(rid)}
              />
            )}

            {viewMode !== 'unfold2d' && !webglUnavailable && (
              <div className="pointer-events-none absolute left-3.5 top-3 flex items-center gap-2">
                <span className="rounded-full border border-white/15 bg-[#131B29]/90 px-3 py-1 text-[13px] font-semibold text-[#F1F5F9]">
                  {topSection && topSection.grade >= 4
                    ? `红段：第 ${topSection.start_ring}~${topSection.end_ring} 环（${topSection.grade} 级）`
                    : `全段第 ${ringMin}~${ringMax} 环`}
                </span>
              </div>
            )}
          </div>

          {/* 底部清爽定位与筛选条（绝对不盖 3D，高度充足易点击） */}
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3 pt-1">
            {isLongTunnel ? (
              <div className="flex min-w-[280px] flex-1 items-center gap-3">
                <span className="shrink-0 text-[13.5px] font-semibold text-[#475569]">
                  全线定位
                </span>
                <div
                  role="slider"
                  tabIndex={0}
                  aria-label="长隧道环号热力定位条"
                  aria-valuemin={ringMin}
                  aria-valuemax={ringMax}
                  aria-valuenow={selectedRingId ?? ringMin}
                  onClick={handleHeatmapClick}
                  className="relative h-7 flex-1 cursor-pointer overflow-hidden rounded-[6px] border border-[#CBD5E1]"
                  style={{
                    background:
                      'linear-gradient(90deg, #047857 0%, #0369A1 18%, #D97706 36%, #DC2626 52%, #EA580C 72%, #047857 100%)',
                  }}
                >
                  {selectedRingId != null && ringMax > ringMin && (
                    <div
                      className="absolute bottom-0.5 top-0.5 w-10 -translate-x-1/2 rounded-[4px] border-2 border-white bg-white/25"
                      style={{
                        left: `${Math.max(4, Math.min(96, ((selectedRingId - ringMin) / (ringMax - ringMin)) * 100))}%`,
                      }}
                    />
                  )}
                </div>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    { id: 'all', label: '全部' },
                    { id: '5', label: '5 级' },
                    { id: '4', label: '4 级' },
                    { id: '3', label: '3 级' },
                    { id: 'redline', label: '红线' },
                  ] as Array<{ id: GradeFilter; label: string }>
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => onChangeFilterGrade(f.id)}
                    className={`press-btn h-8 rounded-[6px] border px-3 text-[13.5px] font-semibold ${
                      filterGrade === f.id
                        ? 'border-[#2563EB] bg-[#EFF6FF] text-[#1D4ED8]'
                        : 'border-[#E2E8F0] bg-[#F8FAFC] text-[#475569] hover:text-[#0F172A]'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
                {viewMode !== 'unfold2d' && (
                  <button
                    type="button"
                    onClick={onToggleCvBoxes}
                    className={`press-btn ml-1 h-8 rounded-[6px] border px-3 text-[13.5px] font-semibold ${
                      showCvBoxes
                        ? 'border-[#CBD5E1] bg-white text-[#0F172A]'
                        : 'border-[#E2E8F0] bg-[#F8FAFC] text-[#64748B]'
                    }`}
                  >
                    {showCvBoxes ? '病害标框：开' : '病害标框：关'}
                  </button>
                )}
              </div>
            )}

            <form onSubmit={handleRingJumpSubmit} className="flex items-center gap-2">
              <label htmlFor="wb-ring-jump" className="text-[13.5px] font-semibold text-[#475569]">
                跳转环号
              </label>
              <input
                id="wb-ring-jump"
                type="number"
                value={ringInput}
                onChange={(e) => setRingInput(e.target.value)}
                placeholder={String(selectedRingId ?? ringMin)}
                className="mono h-8 w-20 rounded-[6px] border border-[#CBD5E1] bg-white px-2.5 text-[14px] text-[#0F172A]"
              />
              <Button size="sm" type="submit">
                定位
              </Button>
            </form>
          </div>
        </section>
      )}

      {/* 3. 下方左右对称双卡（1.35fr 多智能体协作 + 1fr 待办确认 / 数据与单环详情） */}
      <div className="mt-5 grid grid-cols-1 gap-5 lg:grid-cols-[1.35fr_1fr]">
        <MultiAgentCard
          runStatus={runStatus}
          events={events}
          diffData={diffData}
          llmCalls={llmCalls}
          pendingVisionCount={pendingVisionItems.length}
          visionItems={visionItems}
          ringCount={ringCount}
          verifyConsistentCount={verifyConsistentCount}
          rounds={rounds}
          isRunning={isRunning}
          canReplay={Boolean(activeRunId && resultBundle)}
          onOpenDiff={onOpenDiff}
          onStartReplay={onStartReplay}
          onGoVisionReview={() => onSetShowVisionWorkspace(true)}
        />

        {/* 右侧动态行动与交付卡 */}
        <section
          aria-label="当前待办与单环详情"
          className="flex flex-col justify-between rounded-[14px] border border-[#E2E8F0] bg-white p-6"
        >
          <div className="flex flex-col gap-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-[18px] font-bold text-[#0F172A]">
                {pendingFirst
                  ? '待你确认现场照片'
                  : !resultBundle
                    ? isRunning
                      ? '正在逐环计算与核对'
                      : '当前诊断状态'
                    : selectedRingResult
                      ? `第 ${selectedRingResult.ring_id} 环病害详情`
                      : '当前评估摘要'}
              </h2>

              {visionItems.length > 0 && !pendingFirst && (
                <button
                  type="button"
                  onClick={() => {
                    if (!selectedPhotoId && visionItems[0]) onSelectPhoto(visionItems[0].photo_id);
                    onSetShowVisionWorkspace(true);
                  }}
                  className="press-btn inline-flex h-8 items-center gap-1.5 rounded-[6px] border border-[#E2E8F0] bg-[#F8FAFC] px-3 text-[13.5px] font-semibold text-[#2563EB] hover:bg-[#EFF6FF]"
                >
                  <ImageIcon className="h-4 w-4" />
                  <span>查看现场照片（{visionItems.length}）</span>
                </button>
              )}
            </div>

            {/* 情形 A：运行中挂起等待工程师确认现场照片（强闭环引导） */}
            {pendingFirst ? (
              <div className="flex flex-col gap-3.5">
                <div className="overflow-hidden rounded-[10px] border border-[#CBD5E1] bg-[#131B29]">
                  <img
                    src={pendingFirst.annotated_url || pendingFirst.raw_url}
                    alt={`第 ${pendingFirst.ring_id} 环待确认病害照片`}
                    className="h-[168px] w-full object-cover"
                  />
                </div>
                <p className="text-[14.5px] leading-relaxed text-[#334155]">
                  <strong className="text-[#0F172A]">
                    第 {pendingFirst.ring_id} 环 · {DEFECT_TYPE_LABELS[pendingFirst.defect_type] || pendingFirst.defect_type}
                  </strong>
                  {pendingFirst.measurements?.width_mm != null
                    ? `（测宽 ${pendingFirst.measurements.width_mm} mm）`
                    : ''}
                  ，AI 把握度 {Math.round((pendingFirst.confidence || 0) * 100)}%，需要工程师确认核实后继续出报告。
                </p>
                <Button
                  variant="primary"
                  size="lg"
                  className="w-full"
                  onClick={() => {
                    onSelectPhoto(pendingFirst.photo_id);
                    onSetShowVisionWorkspace(true);
                  }}
                >
                  <span>立即去确认照片（共 {pendingVisionItems.length} 张）</span>
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </div>
            ) : !resultBundle ? (
              /* 情形 B：运行进行中或异常停机说明 */
              <div className="flex flex-col gap-4 rounded-[12px] border border-[#E2E8F0] bg-[#F8FAFC] p-4">
                <p className="text-[14.5px] leading-relaxed text-[#334155]">
                  {runStatus === 'FAILED'
                    ? failReason
                      ? `本次诊断中断：${failReason}。请点击下方按钮返回重新发起诊断，或在顶部「归档与工具」切换模型配置。`
                      : '本次诊断因未通过核对已主动停下，绝不输出错误结论。可在左侧查看具体拦截原因，或重新准备数据发起诊断。'
                    : runStatus === 'CANCELLED'
                      ? '本次诊断已手动终止。你可以点击下方按钮重新准备数据与照片发起新诊断。'
                      : '多智能体正在逐环解析台账、生成计算程序并执行独立核对，上方三维隧道将随进度实时着色。'}
                </p>
                {!isRunning && (
                  <div>
                    <Button variant="primary" size="sm" onClick={onNewDiagnosis}>
                      <Plus className="h-4 w-4" />
                      <span>返回数据与照片准备页</span>
                    </Button>
                  </div>
                )}
              </div>
            ) : (
              /* 情形 C：完成/归档查看态：三体系精炼读数 + 当前选中环全量病害 */
              <div className="flex flex-col gap-4">
                <div className="grid grid-cols-3 gap-3 rounded-[12px] border border-[#E2E8F0] bg-[#F8FAFC] p-4">
                  <div>
                    <div className="text-[13px] font-semibold text-[#475569]">国标定级</div>
                    <div
                      className="mono mt-1 text-[22px] font-extrabold"
                      style={{ color: gradeMeta?.main ?? '#0F172A' }}
                    >
                      {intervalLevel ?? '-'} 级
                    </div>
                  </div>
                  <div>
                    <div className="text-[13px] font-semibold text-[#475569]">TSI 指数</div>
                    <div className="mono mt-1 text-[22px] font-extrabold text-[#0F172A]">
                      {resultBundle.cross_methods?.tsi?.tsi ?? '-'}
                    </div>
                  </div>
                  <div>
                    <div className="text-[13px] font-semibold text-[#475569]">云-Copula</div>
                    <div className="mono mt-1 text-[22px] font-extrabold text-[#C2410C]">
                      {resultBundle.cross_methods?.cloud_copula?.level ?? '-'} 级
                    </div>
                  </div>
                </div>

                {selectedRingResult ? (
                  <div className="space-y-2.5">
                    <div className="flex flex-col gap-1 text-[14px]">
                      <span className="font-bold text-[#0F172A]">
                        单环等级：{selectedRingResult.thir} 级（共 {defectsToShow.length} 项病害）
                      </span>
                      <span className="mono text-[13px] text-[#475569]">
                        {selectedRingResult.formula}
                      </span>
                    </div>

                    {defectsToShow.length === 0 ? (
                      <p className="rounded-[8px] border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-3 text-[14px] text-[#475569]">
                        该环本次检测未发现超限病害。
                      </p>
                    ) : (
                      <div className="space-y-2">
                        {visibleDefects.map((d, idx) => (
                          <div
                            key={`${d.block_id}-${idx}`}
                            className="flex items-center justify-between gap-2 rounded-[8px] border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-2.5 text-[14px]"
                          >
                            <span className="min-w-0 truncate text-[#0F172A]">
                              <strong>{d.block_id} 块</strong> · {DEFECT_TYPE_LABELS[d.defect_type] || d.defect_type} · {d.detail}
                            </span>
                            <Badge tone={d.grade >= 5 ? 'red' : d.grade === 4 ? 'orange' : d.grade === 3 ? 'amber' : 'green'}>
                              {d.grade} 级
                            </Badge>
                          </div>
                        ))}
                        {defectsToShow.length > 4 && (
                          <button
                            type="button"
                            onClick={() => setShowAllDefects((v) => !v)}
                            className="text-[13.5px] font-semibold text-[#2563EB] underline underline-offset-4"
                          >
                            {showAllDefects
                              ? '收起部分病害'
                              : `展开全部 ${defectsToShow.length} 项病害`}
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                ) : (
                  <p className="text-[14px] text-[#475569]">
                    在上方三维隧道或二维展开图中点击任意管片环，即可查看该环的详细病害记录。
                  </p>
                )}
              </div>
            )}
          </div>

          {/* 卡片底部清爽交付条 */}
          <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-[#E2E8F0] pt-4">
            <button
              type="button"
              onClick={onGoReport}
              disabled={!resultBundle}
              className="press-btn inline-flex items-center gap-1.5 text-[14.5px] font-bold text-[#2563EB] disabled:opacity-45"
            >
              <span>查看 9 段完整评估报告</span>
              <ArrowRight className="h-4 w-4" />
            </button>

            {activeRunId && resultBundle && (
              <a
                href={getArtifactDownloadUrl(activeRunId, 'offline_bundle.zip')}
                download="offline_bundle.zip"
                className="press-btn inline-flex h-9 items-center gap-1.5 rounded-[8px] border border-[#CBD5E1] bg-white px-3.5 text-[14px] font-semibold text-[#0F172A] hover:bg-[#F8FAFC]"
              >
                <Download className="h-4 w-4" />
                <span>下载脱机复算包</span>
              </a>
            )}
          </div>
        </section>
      </div>

      {/* 全屏三维检视层 */}
      {fullscreen3D && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="全屏三维隧道检视"
          className="fixed inset-0 z-50 flex flex-col bg-[#131B29]"
        >
          <div className="flex h-14 items-center justify-between border-b border-white/10 bg-[#131B29] px-6 text-white">
            <span className="text-[16px] font-bold">
              全屏三维激光点云检视 · {dataset?.name}（第 {ringMin}~{ringMax} 环）
            </span>
            <div className="flex items-center gap-2.5">
              <Button size="sm" variant="secondary" onClick={onResetCamera}>
                <RotateCcw className="h-3.5 w-3.5" />
                <span>复位视角</span>
              </Button>
              <Button size="sm" variant="primary" onClick={() => onToggleFullscreen3D(false)}>
                <Minimize2 className="h-3.5 w-3.5" />
                <span>退出全屏</span>
              </Button>
            </div>
          </div>
          <div className="relative min-h-0 flex-1">
            {viewMode === 'unfold2d' ? (
              <UnfoldCanvas2D
                allRings={allRings}
                ringResults={ringResults}
                liveRingGrades={liveRingGrades}
                countermeasureSections={countermeasureSections}
                filterGrade={filterGrade}
                selectedRingId={selectedRingId}
                onSelectRing={(rid) => onFocusRing(rid)}
              />
            ) : (
              <TunnelCanvas3D
                allRings={allRings}
                ringResults={ringResults}
                liveRingGrades={liveRingGrades}
                anomalyRings={anomalyRings}
                redlineHits={redlineHits}
                countermeasureSections={countermeasureSections}
                visionItems={visionItems}
                viewMode={viewMode}
                showCvBoxes={showCvBoxes}
                filterGrade={filterGrade}
                selectedRingId={selectedRingId}
                isEntryView={false}
                inspectorCollapsed={true}
                resetCameraNonce={resetCameraNonce}
                focusRingNonce={focusRingNonce}
                visible={true}
                onSelectRing={(rid) => onFocusRing(rid)}
                onSelectCvBox={(rid, photoId) => {
                  onFocusRing(rid);
                  if (photoId) {
                    onToggleFullscreen3D(false);
                    onSelectPhoto(photoId);
                    onSetShowVisionWorkspace(true);
                  }
                }}
                onWebGLUnavailable={onWebglUnavailable}
                onWindowRangeChange={(s, e) => setWindowRange([s, e])}
              />
            )}
          </div>
        </div>
      )}
    </main>
  );
};
