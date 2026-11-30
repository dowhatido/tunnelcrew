import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  ArchiveRestore,
  CheckSquare,
  Clock,
  Database,
  GitCompareArrows,
  Image as ImageIcon,
  Play,
  ShieldCheck,
  Square,
  Upload,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { GRADE_COLORS, RUN_STATUS_META, SEGMENT_BLOCKS } from '../constants';
import type {
  DatasetSummary,
  DemoPhotoItem,
  DrawerSection,
  RunSummary,
  VisionEvidence,
} from '../types';

export interface LeftSidebarProps {
  drawerOpen: boolean;
  drawerSection: DrawerSection;
  datasets: DatasetSummary[];
  selectedDatasetId: string;
  demoPhotos: DemoPhotoItem[];
  visionItems: VisionEvidence[];
  runs: RunSummary[];
  activeRunId: string | null;
  compareIds: string[];
  includeArchived: boolean;
  uploadingDataset: boolean;
  analyzingPhoto: boolean;
  runningStability?: boolean;
  onChangeSection: (section: DrawerSection) => void;
  onCloseDrawer: () => void;
  onSelectDataset: (datasetId: string) => void;
  onUploadDataset: (
    file: File,
    options?: { outer_diameter_mm?: number; joint_type?: 'staggered' | 'straight' }
  ) => void;
  onAnalyzeDemoPhoto: (photo: DemoPhotoItem) => void;
  onUploadPhoto: (params: { file: File; ringId: number; blockId: string; scale: number | null }) => void;
  onSelectVisionItem: (photoId: string, ringId: number) => void;
  onViewRun: (runId: string) => void;
  onReplayRun: (runId: string) => void;
  onArchiveRun: (runId: string, archived: boolean) => void;
  onToggleIncludeArchived: (next: boolean) => void;
  onToggleCompareId: (runId: string) => void;
  onOpenCompare: () => void;
  onRunStabilityBenchmark: () => void;
}

const SECTION_TABS: Array<{ id: DrawerSection; label: string; icon: React.ReactNode }> = [
  { id: 'datasets', label: '算例台账', icon: <Database className="h-3.5 w-3.5" /> },
  { id: 'photos', label: '病害影像', icon: <ImageIcon className="h-3.5 w-3.5" /> },
  { id: 'history', label: '历史归档', icon: <Clock className="h-3.5 w-3.5" /> },
];

export const LeftSidebar: React.FC<LeftSidebarProps> = ({
  drawerOpen,
  drawerSection,
  datasets,
  selectedDatasetId,
  demoPhotos,
  visionItems,
  runs,
  activeRunId,
  compareIds,
  includeArchived,
  uploadingDataset,
  analyzingPhoto,
  runningStability = false,
  onChangeSection,
  onCloseDrawer,
  onSelectDataset,
  onUploadDataset,
  onAnalyzeDemoPhoto,
  onUploadPhoto,
  onSelectVisionItem,
  onViewRun,
  onReplayRun,
  onArchiveRun,
  onToggleIncludeArchived,
  onToggleCompareId,
  onOpenCompare,
  onRunStabilityBenchmark,
}) => {
  const dsInputRef = useRef<HTMLInputElement | null>(null);
  const photoInputRef = useRef<HTMLInputElement | null>(null);

  const [uploadDiameter, setUploadDiameter] = useState<string>('6200');
  const [uploadJointType, setUploadJointType] = useState<'staggered' | 'straight'>('staggered');
  const [uploadRingId, setUploadRingId] = useState<string>('112');
  const [uploadBlockId, setUploadBlockId] = useState<string>('L1');
  const [uploadScale, setUploadScale] = useState<string>('');
  const [historyFilter, setHistoryFilter] = useState<'all' | 'delivered'>('all');

  const pendingVisionCount = visionItems.filter(
    (v) => v.status === 'PENDING_CONFIRM' || v.needs_confirm
  ).length;

  const filteredRuns = useMemo(() => {
    if (historyFilter === 'delivered') {
      return runs.filter((r) => r.status === 'DELIVERED');
    }
    return runs;
  }, [runs, historyFilter]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && drawerOpen) {
        onCloseDrawer();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [drawerOpen, onCloseDrawer]);

  return (
    <>
      <input
        ref={dsInputRef}
        type="file"
        accept=".csv,.xlsx"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) {
            const dNum = Number(uploadDiameter);
            onUploadDataset(file, {
              outer_diameter_mm: !Number.isNaN(dNum) && dNum > 0 ? dNum : 6200,
              joint_type: uploadJointType,
            });
          }
          e.target.value = '';
        }}
      />
      <input
        ref={photoInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) {
            const parsedScale = uploadScale.trim() ? Number(uploadScale) : null;
            onUploadPhoto({
              file,
              ringId: Number(uploadRingId) || 112,
              blockId: uploadBlockId || 'L1',
              scale:
                parsedScale !== null && !Number.isNaN(parsedScale) && parsedScale > 0
                  ? parsedScale
                  : null,
            });
          }
          e.target.value = '';
        }}
      />

      <AnimatePresence>
        {drawerOpen && (
          <>
            <motion.div
              key="drawer-backdrop"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18, ease: [0.23, 1, 0.32, 1] }}
              onClick={onCloseDrawer}
              className="fixed inset-0 z-[34] bg-[#04060A]/55"
            />
            <motion.aside
              key="drawer-panel"
              id="left-motion-drawer"
              aria-label="数据、影像与历史工作区"
              initial={{ x: -380 }}
              animate={{ x: 0 }}
              exit={{ x: -380 }}
              transition={{ duration: 0.24, ease: [0.32, 0.72, 0, 1] }}
              className="glass-surface pointer-events-auto fixed bottom-3 left-3 top-[62px] z-[36] flex w-[368px] max-w-[calc(100vw-24px)] flex-col overflow-hidden rounded-[12px]"
            >
              {/* 3-Tab Header Switcher */}
              <div className="flex items-center justify-between gap-2 border-b border-white/[0.085] px-3 py-2.5">
                <div role="tablist" aria-label="工作区模块切换" className="inline-flex items-center gap-1 rounded-[8px] border border-white/[0.08] bg-[#06080C]/70 p-0.5">
                  {SECTION_TABS.map((t) => {
                    const active = drawerSection === t.id;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => onChangeSection(t.id)}
                        className={`press-btn inline-flex h-7 items-center gap-1.5 rounded-[6px] px-2.5 text-[11.5px] font-medium ${
                          active
                            ? 'bg-white/[0.12] text-[#F1F4F8]'
                            : 'text-[#98A4B5] hover:text-[#F1F4F8]'
                        }`}
                      >
                        {t.icon}
                        <span>{t.label}</span>
                        {t.id === 'photos' && pendingVisionCount > 0 && (
                          <span className="mono rounded-full bg-[#D4963A]/30 px-1 text-[9.5px] text-[#FEF3C7]">
                            {pendingVisionCount}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>

                <button
                  id="btn-close-drawer"
                  type="button"
                  aria-label="关闭工作区抽屉"
                  onClick={onCloseDrawer}
                  className="press-btn inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-[6px] text-[#98A4B5] hover:bg-white/[0.08] hover:text-[#F1F4F8]"
                >
                  <X className="h-4 w-4" strokeWidth={2} />
                </button>
              </div>

              <div className="scroller min-h-0 flex-1 overflow-y-auto px-3 py-3">
                {/* PANE 1: Datasets */}
                {drawerSection === 'datasets' && (
                  <div className="space-y-3">
                    {/* Custom CSV/XLSX Upload Card with Diameter & Joint Type */}
                    <div className="rounded-[9px] border border-white/[0.08] bg-white/[0.025] p-2.5">
                      <div className="mb-2 text-[11px] font-semibold text-[#98A4B5]">
                        导入自测监测表格（支持 CSV / XLSX）
                      </div>
                      <div className="mb-2 grid grid-cols-2 gap-2">
                        <label className="flex flex-col gap-1 text-[10.5px] text-[#98A4B5]">
                          <span>隧道外径（毫米）</span>
                          <input
                            type="number"
                            value={uploadDiameter}
                            onChange={(e) => setUploadDiameter(e.target.value)}
                            className="mono h-7 rounded-[6px] border border-white/[0.09] bg-[#06080C]/80 px-2 text-[11.5px] text-[#F1F4F8]"
                          />
                        </label>
                        <label className="flex flex-col gap-1 text-[10.5px] text-[#98A4B5]">
                          <span>管片拼装方式</span>
                          <select
                            value={uploadJointType}
                            onChange={(e) =>
                              setUploadJointType(e.target.value as 'staggered' | 'straight')
                            }
                            className="h-7 rounded-[6px] border border-white/[0.09] bg-[#06080C]/80 px-2 text-[11.5px] text-[#F1F4F8]"
                          >
                            <option value="staggered" className="bg-[#10151E]">
                              错缝拼装
                            </option>
                            <option value="straight" className="bg-[#10151E]">
                              通缝拼装
                            </option>
                          </select>
                        </label>
                      </div>
                      <button
                        type="button"
                        disabled={uploadingDataset}
                        onClick={() => dsInputRef.current?.click()}
                        className="press-btn inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-[7px] border border-[#3B82F6]/45 bg-[#3B82F6]/16 text-[12px] font-medium text-[#BFDBFE] hover:bg-[#3B82F6]/25 disabled:opacity-45"
                      >
                        <Upload className="h-3.5 w-3.5" strokeWidth={2} />
                        <span>{uploadingDataset ? '正在解析并校验表格...' : '选择本地检测表格导入'}</span>
                      </button>
                    </div>

                    <div>
                      <div className="mb-1.5 px-0.5 text-[11px] font-semibold text-[#627084]">
                        内置基准与已导入算例（{datasets.length}）
                      </div>
                      <div className="space-y-1.5">
                        {datasets.map((ds) => {
                          const selected = ds.dataset_id === selectedDatasetId;
                          const zeroCnt = ds.zero_value_count ?? 0;
                          const nullCnt = ds.null_value_count ?? 0;
                          const unkCnt = ds.unknown_defect_count ?? 0;
                          return (
                            <button
                              key={ds.dataset_id}
                              type="button"
                              onClick={() => {
                                onSelectDataset(ds.dataset_id);
                                onCloseDrawer();
                              }}
                              className={`press-btn flex w-full flex-col gap-1 rounded-[8px] border px-3 py-2.5 text-left ${
                                selected
                                  ? 'border-[#3B82F6]/50 bg-[#3B82F6]/15'
                                  : 'border-white/[0.06] bg-white/[0.02] hover:bg-white/[0.05]'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="truncate text-[12.5px] font-semibold text-[#F1F4F8]">
                                  {ds.name}
                                </span>
                                <span className="mono shrink-0 rounded bg-white/[0.06] px-1.5 py-0.5 text-[10.5px] text-[#CBD5E1]">
                                  {ds.ring_count} 环
                                </span>
                              </div>
                              <div className="mono flex items-center justify-between text-[11px] text-[#98A4B5]">
                                <span>
                                  第 {ds.ring_min}~{ds.ring_max} 环 · 外径 {ds.outer_diameter_mm || 6200}mm
                                </span>
                                <span>{ds.record_count} 条</span>
                              </div>
                              {/* Data integrity badges (验收-008: distinguish 0 vs null vs unknown) */}
                              {(zeroCnt > 0 || nullCnt > 0 || unkCnt > 0) && (
                                <div className="mt-0.5 flex flex-wrap items-center gap-1 text-[10px]">
                                  {zeroCnt > 0 && (
                                    <span className="rounded bg-[#3E9B76]/15 px-1.5 py-0.5 text-[#86EFAC]">
                                      已检零值 {zeroCnt} 处
                                    </span>
                                  )}
                                  {nullCnt > 0 && (
                                    <span className="rounded bg-white/[0.07] px-1.5 py-0.5 text-[#98A4B5]">
                                      缺失未检 {nullCnt} 处
                                    </span>
                                  )}
                                  {unkCnt > 0 && (
                                    <span className="inline-flex items-center gap-0.5 rounded bg-[#D4963A]/18 px-1.5 py-0.5 text-[#FCD34D]">
                                      <AlertTriangle className="h-2.5 w-2.5" />
                                      <span>未知病害 {unkCnt} 条</span>
                                    </span>
                                  )}
                                </div>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                )}

                {/* PANE 2: Vision Photos */}
                {drawerSection === 'photos' && (
                  <div className="space-y-3">
                    <div className="rounded-[9px] border border-white/[0.08] bg-white/[0.025] p-2.5">
                      <div className="mb-2 text-[11px] font-semibold text-[#98A4B5]">
                        本地病害实拍上传与视觉测量
                      </div>
                      <div className="mb-2 grid grid-cols-3 gap-1.5">
                        <input
                          type="number"
                          value={uploadRingId}
                          onChange={(e) => setUploadRingId(e.target.value)}
                          placeholder="环号"
                          aria-label="上传照片环号"
                          className="mono h-7 rounded-[6px] border border-white/[0.085] bg-[#06080C]/80 px-2 text-[11.5px] text-[#F1F4F8]"
                        />
                        <select
                          value={uploadBlockId}
                          onChange={(e) => setUploadBlockId(e.target.value)}
                          aria-label="上传照片管片块"
                          className="mono h-7 rounded-[6px] border border-white/[0.085] bg-[#06080C]/80 px-1.5 text-[11.5px] text-[#F1F4F8]"
                        >
                          {SEGMENT_BLOCKS.map((b) => (
                            <option key={b} value={b} className="bg-[#10151E]">
                              {b} 块
                            </option>
                          ))}
                        </select>
                        <input
                          type="number"
                          step="0.01"
                          min="0.001"
                          value={uploadScale}
                          onChange={(e) => setUploadScale(e.target.value)}
                          placeholder="mm/px"
                          aria-label="标定比例尺"
                          className="mono h-7 rounded-[6px] border border-white/[0.085] bg-[#06080C]/80 px-2 text-[11.5px] text-[#F1F4F8]"
                        />
                      </div>
                      <button
                        type="button"
                        disabled={analyzingPhoto}
                        onClick={() => photoInputRef.current?.click()}
                        className="press-btn inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-[7px] border border-[#3B82F6]/45 bg-[#3B82F6]/16 text-[12px] font-medium text-[#BFDBFE] hover:bg-[#3B82F6]/25 disabled:opacity-45"
                      >
                        <Upload className="h-3.5 w-3.5" strokeWidth={2} />
                        <span>{analyzingPhoto ? '视觉测量分析中...' : '选择本地实拍照片分析'}</span>
                      </button>
                    </div>

                    {visionItems.length > 0 && (
                      <div>
                        <div className="mb-1.5 flex items-center justify-between px-0.5 text-[11px] font-semibold text-[#627084]">
                          <span>已挂载视觉影像（{visionItems.length}）</span>
                          <span className="font-normal text-[#98A4B5]">启动诊断时自动参与复核</span>
                        </div>
                        <div className="space-y-1.5">
                          {visionItems.map((v) => {
                            const isPending = v.status === 'PENDING_CONFIRM' || v.needs_confirm;
                            const isRejected = v.status === 'REJECTED';
                            return (
                              <button
                                key={v.photo_id}
                                type="button"
                                onClick={() => {
                                  onSelectVisionItem(v.photo_id, v.ring_id);
                                  onCloseDrawer();
                                }}
                                className="press-btn flex w-full items-center gap-2.5 rounded-[8px] border border-white/[0.07] bg-white/[0.025] p-2 text-left hover:bg-white/[0.06]"
                              >
                                <img
                                  src={v.annotated_url || v.raw_url}
                                  alt={v.photo_id}
                                  className="h-10 w-12 shrink-0 rounded-[5px] border border-white/10 object-cover"
                                />
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center justify-between gap-1">
                                    <span className="truncate text-[12px] font-semibold text-[#F1F4F8]">
                                      {v.ledger_code ? `${v.ledger_code} · ` : ''}
                                      {v.photo_id} · 第 {v.ring_id} 环 {v.block_id}
                                    </span>
                                    <span
                                      className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-medium ${
                                        isPending
                                          ? 'bg-[#D4963A]/20 text-[#FCD34D]'
                                          : isRejected
                                          ? 'bg-white/10 text-[#98A4B5]'
                                          : 'bg-[#3E9B76]/20 text-[#86EFAC]'
                                      }`}
                                    >
                                      {isPending ? '待复核' : isRejected ? '已驳回' : '已确认'}
                                    </span>
                                  </div>
                                  <div className="mono truncate text-[11px] text-[#98A4B5]">
                                    {v.defect_type_zh || v.defect_type} · 置信 {Math.round(v.confidence * 100)}%
                                  </div>
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    <div>
                      <div className="mb-1.5 px-0.5 text-[11px] font-semibold text-[#627084]">
                        精选盾构病害实拍库（点击即刻执行视觉几何测宽）
                      </div>
                      <div className="space-y-1.5">
                        {demoPhotos.map((p) => (
                          <button
                            key={p.photo_id}
                            type="button"
                            disabled={analyzingPhoto}
                            data-demo-photo-id={p.photo_id}
                            onClick={() => {
                              onAnalyzeDemoPhoto(p);
                              onCloseDrawer();
                            }}
                            className="press-btn flex w-full items-center gap-2.5 rounded-[8px] border border-white/[0.05] bg-white/[0.015] p-2 text-left hover:border-white/[0.12] hover:bg-white/[0.05] disabled:opacity-45"
                          >
                            <img
                              src={p.raw_url}
                              alt={p.title_zh}
                              className="h-10 w-12 shrink-0 rounded-[5px] border border-white/10 object-cover"
                            />
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center justify-between gap-1">
                                <span className="truncate text-[12px] font-semibold text-[#F1F4F8]">
                                  {p.photo_id} · 第 {p.demo_ring_id} 环 {p.segment_code}
                                </span>
                                {p.hitl_expected && (
                                  <span className="shrink-0 rounded bg-[#D4963A]/20 px-1.5 py-0.5 text-[10px] text-[#FCD34D]">
                                    触发复核
                                  </span>
                                )}
                              </div>
                              <div className="truncate text-[11px] text-[#98A4B5]">{p.title_zh}</div>
                            </div>
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                )}

                {/* PANE 3: History Archive & Deterministic Compare */}
                {drawerSection === 'history' && (
                  <div className="space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="inline-flex items-center gap-1 rounded-[7px] border border-white/[0.08] bg-[#06080C]/70 p-0.5 text-[11px]">
                        <button
                          type="button"
                          onClick={() => setHistoryFilter('all')}
                          className={`rounded-[5px] px-2 py-0.5 ${
                            historyFilter === 'all'
                              ? 'bg-white/[0.12] text-[#F1F4F8]'
                              : 'text-[#98A4B5] hover:text-[#F1F4F8]'
                          }`}
                        >
                          全部 ({runs.length})
                        </button>
                        <button
                          type="button"
                          onClick={() => setHistoryFilter('delivered')}
                          className={`rounded-[5px] px-2 py-0.5 ${
                            historyFilter === 'delivered'
                              ? 'bg-white/[0.12] text-[#F1F4F8]'
                              : 'text-[#98A4B5] hover:text-[#F1F4F8]'
                          }`}
                        >
                          仅已交付
                        </button>
                      </div>

                      <div className="inline-flex items-center gap-1.5">
                        <button
                          id="btn-stability-benchmark"
                          type="button"
                          disabled={runningStability}
                          onClick={() => {
                            onRunStabilityBenchmark();
                            onCloseDrawer();
                          }}
                          title="同输入连续执行 3 轮确定性诊断并校对全环零漂移"
                          className="press-btn inline-flex h-[26px] items-center gap-1 whitespace-nowrap rounded-[6px] border border-[#3E9B76]/45 bg-[#3E9B76]/16 px-2 text-[11px] font-medium text-[#A7F3D0] hover:bg-[#3E9B76]/26 disabled:cursor-default disabled:opacity-45"
                        >
                          <ShieldCheck className="h-3 w-3" strokeWidth={2} />
                          <span>{runningStability ? '压测中' : '3 轮压测'}</span>
                        </button>
                        <button
                          id="btn-compare-runs"
                          type="button"
                          disabled={compareIds.length !== 2}
                          onClick={() => {
                            onOpenCompare();
                            onCloseDrawer();
                          }}
                          className="press-btn inline-flex h-[26px] items-center gap-1 whitespace-nowrap rounded-[6px] border border-[#3B82F6]/45 bg-[#3B82F6]/16 px-2 text-[11px] font-medium text-[#BFDBFE] hover:bg-[#3B82F6]/25 disabled:cursor-default disabled:opacity-35"
                        >
                          <GitCompareArrows className="h-3 w-3" strokeWidth={2} />
                          <span>对比 ({compareIds.length}/2)</span>
                        </button>
                      </div>
                    </div>

                    <label className="inline-flex cursor-pointer items-center gap-1.5 px-0.5 text-[11px] text-[#98A4B5]">
                      <input
                        type="checkbox"
                        checked={includeArchived}
                        onChange={(e) => onToggleIncludeArchived(e.target.checked)}
                      />
                      <span>显示已软归档记录（审计只追加不物理删除）</span>
                    </label>

                    <div className="space-y-1.5">
                      {filteredRuns.length === 0 ? (
                        <div className="rounded-[8px] border border-white/[0.06] bg-white/[0.02] p-6 text-center text-[12px] text-[#627084]">
                          当前筛选条件下暂无历史运行记录。
                        </div>
                      ) : (
                        filteredRuns.map((run) => {
                          const checked = compareIds.includes(run.run_id);
                          const isCur = run.run_id === activeRunId;
                          const lvl = run.summary?.interval_level;
                          const stMeta = RUN_STATUS_META[run.status] ?? {
                            label: run.status,
                            tone: 'neutral',
                          };
                          const isArch = Boolean(run.is_archived);
                          const stBadgeCls =
                            run.status === 'DELIVERED'
                              ? 'bg-[#3E9B76]/20 text-[#86EFAC]'
                              : run.status === 'FAILED'
                              ? 'bg-[#E5484D]/20 text-[#FCA5A5]'
                              : run.status === 'AWAITING_VISION_CONFIRM'
                              ? 'bg-[#D4963A]/20 text-[#FCD34D]'
                              : 'bg-white/[0.08] text-[#98A4B5]';

                          return (
                            <div
                              key={run.run_id}
                              className={`rounded-[8px] border p-2.5 ${
                                isCur
                                  ? 'border-[#3B82F6]/50 bg-[#3B82F6]/12'
                                  : 'border-white/[0.07] bg-white/[0.02]'
                              } ${isArch ? 'opacity-65' : ''}`}
                            >
                              <div className="flex items-start justify-between gap-2">
                                <button
                                  type="button"
                                  onClick={() => onToggleCompareId(run.run_id)}
                                  className="inline-flex min-w-0 items-center gap-1.5 text-left"
                                >
                                  {checked ? (
                                    <CheckSquare className="h-3.5 w-3.5 shrink-0 text-[#60A5FA]" strokeWidth={2} />
                                  ) : (
                                    <Square className="h-3.5 w-3.5 shrink-0 text-[#627084]" strokeWidth={2} />
                                  )}
                                  <span className="truncate text-[12px] font-semibold text-[#F1F4F8]">
                                    {run.preset_label || run.dataset_name || run.dataset_id}
                                  </span>
                                </button>
                                <span className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-medium ${stBadgeCls}`}>
                                  {stMeta.label}
                                </span>
                              </div>

                              <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[10.5px] text-[#98A4B5]">
                                {lvl && (
                                  <span
                                    className="mono font-semibold"
                                    style={{ color: GRADE_COLORS[lvl]?.main ?? '#98A4B5' }}
                                  >
                                    综合 {lvl} 级
                                  </span>
                                )}
                                <span className="mono">{run.rounds} 轮</span>
                                {typeof run.duration_s === 'number' && (
                                  <span className="mono">{run.duration_s.toFixed(1)}s</span>
                                )}
                                {run.fault_mode && run.fault_mode !== 'none' && (
                                  <span className="rounded bg-[#DF6B3B]/20 px-1 text-[#FDBA74]">
                                    演练 {run.fault_mode}
                                  </span>
                                )}
                                {isArch && (
                                  <span className="rounded bg-white/10 px-1 text-[#98A4B5]">已归档</span>
                                )}
                              </div>

                              <div className="mt-2 flex items-center justify-between border-t border-white/[0.06] pt-1.5 text-[11px] text-[#98A4B5]">
                                <span className="mono text-[10.5px] text-[#627084]">
                                  {run.rules_version} · {run.input_sha256.slice(0, 8)}
                                </span>
                                <div className="inline-flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      onViewRun(run.run_id);
                                      onCloseDrawer();
                                    }}
                                    className="rounded px-1.5 py-0.5 text-[#BFDBFE] hover:bg-white/[0.08]"
                                  >
                                    查看
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      onReplayRun(run.run_id);
                                      onCloseDrawer();
                                    }}
                                    className="inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[#F1F4F8] hover:bg-white/[0.08]"
                                  >
                                    <Play className="h-3 w-3" strokeWidth={2} />
                                    <span>回放</span>
                                  </button>
                                  {!run.is_preset && (
                                    <button
                                      type="button"
                                      title={isArch ? '取消归档' : '软归档隐藏'}
                                      onClick={() => onArchiveRun(run.run_id, !isArch)}
                                      className="inline-flex h-6 w-6 items-center justify-center rounded text-[#98A4B5] hover:bg-white/[0.08] hover:text-[#F1F4F8]"
                                    >
                                      {isArch ? (
                                        <ArchiveRestore className="h-3 w-3" />
                                      ) : (
                                        <Archive className="h-3 w-3" />
                                      )}
                                    </button>
                                  )}
                                </div>
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>
                  </div>
                )}
              </div>
            </motion.aside>
          </>
        )}
      </AnimatePresence>
    </>
  );
};
