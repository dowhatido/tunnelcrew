import React, { useRef, useState } from 'react';
import {
  Camera,
  CheckSquare,
  Database,
  GitCompare,
  History,
  PanelLeftClose,
  PanelLeftOpen,
  Play,
  Square,
  Upload,
} from 'lucide-react';
import { GRADE_COLORS, SEGMENT_BLOCKS } from '../constants';
import type { DatasetSummary, DemoPhotoItem, RunSummary, VisionEvidence } from '../types';

interface LeftSidebarProps {
  collapsed: boolean;
  datasets: DatasetSummary[];
  selectedDatasetId: string;
  demoPhotos: DemoPhotoItem[];
  analyzedPhotos: VisionEvidence[];
  runs: RunSummary[];
  activeRunId: string | null;
  compareIds: string[];
  isRunning: boolean;
  uploadingDataset: boolean;
  analyzingPhotoId: string | null;
  onToggleCollapse: () => void;
  onSelectDataset: (datasetId: string) => void;
  onUploadDataset: (file: File) => void;
  onAnalyzeDemoPhoto: (photo: DemoPhotoItem) => void;
  onUploadVisionPhoto: (params: {
    file: File;
    ring_id: number;
    block_id: string;
    mm_per_pixel: number | null;
  }) => void;
  onSelectPhoto: (photo: VisionEvidence) => void;
  onToggleCompareRun: (runId: string) => void;
  onOpenCompareModal: () => void;
  onReplayRun: (runId: string) => void;
  onOpenRunDetail: (runId: string) => void;
}

export const LeftSidebar: React.FC<LeftSidebarProps> = ({
  collapsed,
  datasets,
  selectedDatasetId,
  demoPhotos,
  analyzedPhotos,
  runs,
  activeRunId,
  compareIds,
  isRunning,
  uploadingDataset,
  analyzingPhotoId,
  onToggleCollapse,
  onSelectDataset,
  onUploadDataset,
  onAnalyzeDemoPhoto,
  onUploadVisionPhoto,
  onSelectPhoto,
  onToggleCompareRun,
  onOpenCompareModal,
  onReplayRun,
  onOpenRunDetail,
}) => {
  const datasetFileRef = useRef<HTMLInputElement | null>(null);
  const photoFileRef = useRef<HTMLInputElement | null>(null);
  const [showPhotoUpload, setShowPhotoUpload] = useState(false);
  const [uploadRingId, setUploadRingId] = useState('144');
  const [uploadBlockId, setUploadBlockId] = useState('F');
  const [uploadScale, setUploadScale] = useState('0.2');
  const [showDemoPicker, setShowDemoPicker] = useState(false);

  if (collapsed) {
    return (
      <aside
        id="left-sidebar-collapsed"
        className="w-[48px] shrink-0 bg-[#FAFBFD] border-r border-[rgba(20,27,36,0.09)] flex flex-col items-center py-3 gap-3 z-10"
      >
        <button
          id="btn-expand-left"
          type="button"
          onClick={onToggleCollapse}
          title="展开左侧数据轨"
          className="btn-ghost w-8 h-8 rounded-[6px] inline-flex items-center justify-center text-[#465260]"
        >
          <PanelLeftOpen className="w-[18px] h-[18px]" strokeWidth={2} />
        </button>
        <button
          type="button"
          onClick={onToggleCollapse}
          title="算例与台账"
          className="btn-ghost w-8 h-8 rounded-[6px] inline-flex items-center justify-center text-[#1D5A96]"
        >
          <Database className="w-[18px] h-[18px]" strokeWidth={2} />
        </button>
        <button
          type="button"
          onClick={onToggleCollapse}
          title="病害影像台账"
          className="btn-ghost w-8 h-8 rounded-[6px] inline-flex items-center justify-center text-[#465260]"
        >
          <Camera className="w-[18px] h-[18px]" strokeWidth={2} />
        </button>
        <button
          type="button"
          onClick={onToggleCollapse}
          title="历史运行记录"
          className="btn-ghost w-8 h-8 rounded-[6px] inline-flex items-center justify-center text-[#465260]"
        >
          <History className="w-[18px] h-[18px]" strokeWidth={2} />
        </button>
      </aside>
    );
  }

  return (
    <aside
      id="left-sidebar"
      className="w-[252px] min-[1400px]:w-[276px] shrink-0 bg-[#FAFBFD] border-r border-[rgba(20,27,36,0.09)] flex flex-col h-full overflow-hidden z-10"
    >
      {/* Header */}
      <div className="h-10 px-3.5 border-b border-[rgba(20,27,36,0.09)] flex items-center justify-between shrink-0">
        <span className="text-[13px] font-semibold text-[#141B24]">数据、影像与历史</span>
        <button
          id="btn-collapse-left"
          type="button"
          onClick={onToggleCollapse}
          title="折叠左侧数据轨"
          className="btn-ghost w-7 h-7 rounded-[6px] inline-flex items-center justify-center text-[#6D7A89]"
        >
          <PanelLeftClose className="w-[16px] h-[16px]" strokeWidth={2} />
        </button>
      </div>

      {/* Scrollable Sections */}
      <div className="flex-1 overflow-y-auto px-3 py-3 space-y-4">
        {/* Section 1: Datasets */}
        <section>
          <div className="flex items-center justify-between mb-2">
            <h2 className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[#141B24]">
              <Database className="w-[15px] h-[15px] text-[#1D5A96]" strokeWidth={2} />
              <span>检测算例与台账</span>
            </h2>
            <button
              id="btn-upload-dataset"
              type="button"
              disabled={isRunning || uploadingDataset}
              onClick={() => datasetFileRef.current?.click()}
              className={`inline-flex items-center gap-1 text-[12px] font-medium text-[#1D5A96] px-1.5 py-0.5 rounded-[4px] btn-ghost ${
                isRunning || uploadingDataset ? 'opacity-45 cursor-default' : ''
              }`}
            >
              <Upload className="w-[13px] h-[13px]" strokeWidth={2} />
              <span>{uploadingDataset ? '导入中' : '导入表格'}</span>
            </button>
            <input
              ref={datasetFileRef}
              type="file"
              accept=".csv,.xlsx"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) {
                  onUploadDataset(f);
                  e.target.value = '';
                }
              }}
            />
          </div>

          <div className="space-y-1.5">
            {datasets.map((ds) => {
              const active = ds.dataset_id === selectedDatasetId;
              return (
                <button
                  key={ds.dataset_id}
                  type="button"
                  data-dataset-id={ds.dataset_id}
                  disabled={isRunning}
                  onClick={() => onSelectDataset(ds.dataset_id)}
                  className={`w-full text-left p-2.5 rounded-[8px] border transition-colors ${
                    active
                      ? 'bg-[#E8F0F8] border-[#1D5A96]'
                      : 'bg-[#FAFBFD] border-[rgba(20,27,36,0.09)]'
                  } ${isRunning ? 'opacity-60 cursor-default' : 'cursor-pointer'}`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[13px] font-semibold text-[#141B24] truncate">
                      {ds.name}
                    </span>
                    <span className="text-[11px] font-mono-num px-1.5 py-0.5 rounded-[4px] bg-[#EAEFF3] text-[#465260] shrink-0">
                      {ds.ring_count} 环
                    </span>
                  </div>
                  <div className="text-[11px] text-[#465260] mt-1 font-mono-num flex items-center justify-between">
                    <span>
                      第 {ds.ring_min}~{ds.ring_max} 环
                    </span>
                    <span>{ds.record_count} 条记录</span>
                  </div>
                  {(ds.unknown_defect_count ?? 0) > 0 && (
                    <div className="text-[11px] text-[#C75126] mt-1">
                      含 {ds.unknown_defect_count} 条未知病害类型告警
                    </div>
                  )}
                </button>
              );
            })}
          </div>
        </section>

        {/* Section 2: Vision Photos */}
        <section className="pt-3 border-t border-[rgba(20,27,36,0.09)]">
          <div className="flex items-center justify-between mb-2">
            <h2 className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[#141B24]">
              <Camera className="w-[15px] h-[15px] text-[#1D5A96]" strokeWidth={2} />
              <span>病害影像台账</span>
            </h2>
            <div className="flex items-center gap-1">
              <button
                id="btn-toggle-demo-photos"
                type="button"
                onClick={() => {
                  setShowDemoPicker((v) => !v);
                  setShowPhotoUpload(false);
                }}
                className="text-[12px] font-medium text-[#1D5A96] px-1.5 py-0.5 rounded-[4px] btn-ghost"
              >
                内置样例
              </button>
              <button
                id="btn-toggle-photo-upload"
                type="button"
                onClick={() => {
                  setShowPhotoUpload((v) => !v);
                  setShowDemoPicker(false);
                }}
                className="text-[12px] font-medium text-[#465260] px-1.5 py-0.5 rounded-[4px] btn-ghost"
              >
                上传
              </button>
            </div>
          </div>

          {/* Builtin 9 Demo Photos Picker */}
          <div hidden={!showDemoPicker} className="mb-2.5 p-2 rounded-[8px] bg-[#EAEFF3] space-y-1.5">
            <div className="text-[11px] font-medium text-[#465260] px-0.5">
              点击加载内置隧道病害实拍图（共 {demoPhotos.length} 张）
            </div>
            <div className="max-h-[196px] overflow-y-auto space-y-1 pr-0.5">
              {demoPhotos.map((dp) => {
                const isBusy = analyzingPhotoId === dp.photo_id;
                const alreadyLoaded = analyzedPhotos.some((p) => p.photo_id === dp.photo_id);
                return (
                  <button
                    key={dp.photo_id}
                    type="button"
                    data-demo-photo-id={dp.photo_id}
                    disabled={Boolean(analyzingPhotoId) || isRunning}
                    onClick={() => onAnalyzeDemoPhoto(dp)}
                    className="w-full text-left p-1.5 rounded-[6px] bg-[#FAFBFD] border border-[rgba(20,27,36,0.09)] flex items-center gap-2 disabled:opacity-55"
                  >
                    <img
                      src={dp.raw_url}
                      alt={dp.title_zh}
                      className="w-9 h-9 rounded-[4px] object-cover shrink-0 bg-[#EAEFF3]"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-[12px] font-semibold text-[#141B24] font-mono-num">
                          {dp.photo_id} · 第 {dp.demo_ring_id} 环 {dp.segment_code}
                        </span>
                        {dp.hitl_expected && (
                          <span className="text-[10px] px-1 py-0.5 rounded-[4px] bg-[#FBF3E2] text-[#B57614] shrink-0">
                            需复核
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-[#465260] truncate">
                        {isBusy ? '识别分析中...' : alreadyLoaded ? '已加入台账（可重新分析）' : dp.title_zh}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Local Photo Upload Mini Form */}
          <div hidden={!showPhotoUpload} className="mb-2.5 p-2.5 rounded-[8px] bg-[#EAEFF3] space-y-2">
            <div className="grid grid-cols-3 gap-1.5">
              <div>
                <label className="block text-[11px] text-[#465260] mb-0.5">环号</label>
                <input
                  type="number"
                  value={uploadRingId}
                  onChange={(e) => setUploadRingId(e.target.value)}
                  className="w-full h-7 px-2 rounded-[4px] bg-[#FAFBFD] border border-[rgba(20,27,36,0.16)] text-[12px] font-mono-num"
                />
              </div>
              <div>
                <label className="block text-[11px] text-[#465260] mb-0.5">管片块</label>
                <select
                  value={uploadBlockId}
                  onChange={(e) => setUploadBlockId(e.target.value)}
                  className="w-full h-7 px-1 rounded-[4px] bg-[#FAFBFD] border border-[rgba(20,27,36,0.16)] text-[12px]"
                >
                  {SEGMENT_BLOCKS.map((b) => (
                    <option key={b} value={b}>
                      {b}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] text-[#465260] mb-0.5">比例尺</label>
                <input
                  type="text"
                  value={uploadScale}
                  placeholder="留空待定"
                  onChange={(e) => setUploadScale(e.target.value)}
                  className="w-full h-7 px-1.5 rounded-[4px] bg-[#FAFBFD] border border-[rgba(20,27,36,0.16)] text-[12px] font-mono-num"
                />
              </div>
            </div>
            <button
              type="button"
              onClick={() => photoFileRef.current?.click()}
              className="btn-accent w-full h-7 rounded-[6px] text-[12px] font-medium inline-flex items-center justify-center gap-1.5"
            >
              <Upload className="w-[13px] h-[13px]" strokeWidth={2} />
              <span>选择照片并执行视觉分析</span>
            </button>
            <input
              ref={photoFileRef}
              type="file"
              accept="image/png,image/jpeg,image/jpg"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) {
                  const parsedScale = uploadScale.trim() === '' ? null : Number(uploadScale);
                  onUploadVisionPhoto({
                    file: f,
                    ring_id: Number(uploadRingId) || 112,
                    block_id: uploadBlockId,
                    mm_per_pixel:
                      parsedScale !== null && !Number.isNaN(parsedScale) ? parsedScale : null,
                  });
                  e.target.value = '';
                  setShowPhotoUpload(false);
                }
              }}
            />
          </div>

          {/* Loaded Photos List */}
          {analyzedPhotos.length === 0 ? (
            <div className="p-2.5 rounded-[8px] border border-dashed border-[rgba(20,27,36,0.16)] text-[12px] text-[#6D7A89]">
              暂未加载照片。可点击「内置样例」快速导入 P01 至 P09 实拍图，或上传本地病害影像。
            </div>
          ) : (
            <div className="space-y-1.5">
              {analyzedPhotos.map((ph) => {
                const isPending = ph.status === 'PENDING_CONFIRM' || ph.needs_confirm;
                const isRejected = ph.status === 'REJECTED';
                return (
                  <button
                    key={ph.photo_id}
                    type="button"
                    onClick={() => onSelectPhoto(ph)}
                    className={`w-full text-left p-2 rounded-[8px] border flex items-center gap-2 ${
                      isPending
                        ? 'bg-[#FBF3E2] border-[#B57614]'
                        : isRejected
                          ? 'bg-[#EAEFF3] border-[rgba(20,27,36,0.09)] opacity-60'
                          : 'bg-[#FAFBFD] border-[rgba(20,27,36,0.09)]'
                    }`}
                  >
                    <img
                      src={ph.annotated_url || ph.raw_url}
                      alt={ph.defect_type_zh || ph.defect_type}
                      className="w-10 h-10 rounded-[4px] object-cover shrink-0 bg-[#EAEFF3]"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-[12px] font-semibold text-[#141B24] font-mono-num truncate">
                          {ph.photo_id} · 第 {ph.ring_id} 环 {ph.block_id}
                        </span>
                        <span
                          className="text-[10px] font-medium px-1.5 py-0.5 rounded-full shrink-0"
                          style={
                            isPending
                              ? { backgroundColor: '#FAFBFD', color: '#B57614' }
                              : isRejected
                                ? { backgroundColor: '#FAFBFD', color: '#6D7A89' }
                                : { backgroundColor: '#E8F4EE', color: '#2A7B5B' }
                          }
                        >
                          {isPending ? '待复核' : isRejected ? '已驳回' : '已入账'}
                        </span>
                      </div>
                      <div className="text-[11px] text-[#465260] truncate mt-0.5 font-mono-num">
                        {ph.defect_type_zh || ph.defect_type} · 置信度{' '}
                        {Math.round(ph.confidence * 100)}%
                        {ph.mm_per_pixel === null ? ' · 无标尺' : ''}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {/* Section 3: Historical Runs & Dual Comparison */}
        <section className="pt-3 border-t border-[rgba(20,27,36,0.09)]">
          <div className="flex items-center justify-between mb-2">
            <h2 className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[#141B24]">
              <History className="w-[15px] h-[15px] text-[#1D5A96]" strokeWidth={2} />
              <span>历史运行与比对</span>
            </h2>
            <button
              id="btn-compare-runs"
              type="button"
              disabled={compareIds.length !== 2}
              aria-disabled={compareIds.length !== 2}
              onClick={onOpenCompareModal}
              className={`inline-flex items-center gap-1 text-[12px] font-medium px-2 py-0.5 rounded-[4px] ${
                compareIds.length === 2
                  ? 'bg-[#1D5A96] text-[#FAFBFD]'
                  : 'bg-[#EAEFF3] text-[#6D7A89] opacity-45 cursor-default'
              }`}
            >
              <GitCompare className="w-[13px] h-[13px]" strokeWidth={2} />
              <span>对比 ({compareIds.length}/2)</span>
            </button>
          </div>

          {runs.length === 0 ? (
            <div className="text-[12px] text-[#6D7A89] p-2">暂无已归档历史运行记录</div>
          ) : (
            <div className="space-y-1.5">
              {runs.slice(0, 12).map((run) => {
                const checked = compareIds.includes(run.run_id);
                const isActive = activeRunId === run.run_id;
                const level = run.summary?.interval_level;
                const gradeStyle = level ? GRADE_COLORS[level] : null;
                return (
                  <div
                    key={run.run_id}
                    className={`p-2 rounded-[8px] border ${
                      isActive
                        ? 'bg-[#E8F0F8] border-[#1D5A96]'
                        : 'bg-[#FAFBFD] border-[rgba(20,27,36,0.09)]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <button
                        type="button"
                        onClick={() => onToggleCompareRun(run.run_id)}
                        title="勾选用于双运行一致性对比"
                        className="inline-flex items-center gap-1.5 text-left min-w-0 flex-1"
                      >
                        {checked ? (
                          <CheckSquare className="w-[14px] h-[14px] text-[#1D5A96] shrink-0" strokeWidth={2} />
                        ) : (
                          <Square className="w-[14px] h-[14px] text-[#6D7A89] shrink-0" strokeWidth={2} />
                        )}
                        <span className="text-[12px] font-semibold text-[#141B24] truncate">
                          {run.preset_label || run.dataset_name || run.dataset_id}
                        </span>
                      </button>

                      {gradeStyle && (
                        <span
                          className="text-[11px] font-semibold px-1.5 py-0.5 rounded-full font-mono-num shrink-0"
                          style={{ backgroundColor: gradeStyle.soft, color: gradeStyle.main }}
                        >
                          {level} 级
                        </span>
                      )}
                    </div>

                    <div className="flex items-center justify-between mt-1.5 text-[11px] text-[#6D7A89] font-mono-num">
                      <span>
                        {run.rounds} 轮 · {run.input_sha256?.slice(0, 8)}
                      </span>
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onOpenRunDetail(run.run_id)}
                          className="px-1.5 py-0.5 rounded-[4px] text-[#465260] btn-ghost"
                        >
                          查看
                        </button>
                        <button
                          type="button"
                          disabled={isRunning}
                          onClick={() => onReplayRun(run.run_id)}
                          className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-[4px] text-[#1D5A96] font-medium btn-ghost disabled:opacity-45"
                        >
                          <Play className="w-[11px] h-[11px]" strokeWidth={2} />
                          <span>回放</span>
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </aside>
  );
};
