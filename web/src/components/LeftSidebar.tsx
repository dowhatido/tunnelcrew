import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  CheckSquare,
  Clock,
  Crosshair,
  Database,
  GitCompareArrows,
  Image as ImageIcon,
  Play,
  Square,
  Upload,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { GRADE_COLORS, SEGMENT_BLOCKS } from '../constants';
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
  uploadingDataset: boolean;
  analyzingPhoto: boolean;
  onToggleDrawer: (section: DrawerSection) => void;
  onCloseDrawer: () => void;
  onSelectDataset: (datasetId: string) => void;
  onUploadDataset: (file: File) => void;
  onAnalyzeDemoPhoto: (photo: DemoPhotoItem) => void;
  onUploadPhoto: (params: { file: File; ringId: number; blockId: string; scale: number | null }) => void;
  onSelectVisionItem: (photoId: string, ringId: number) => void;
  onViewRun: (runId: string) => void;
  onReplayRun: (runId: string) => void;
  onToggleCompareId: (runId: string) => void;
  onOpenCompare: () => void;
  onResetCamera: () => void;
  onOpenRules: () => void;
}

const SECTION_TITLES: Record<DrawerSection, string> = {
  datasets: '检测算例与台账',
  photos: '管片病害实拍影像库',
  history: '历史运行归档与一致性对比',
};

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
  uploadingDataset,
  analyzingPhoto,
  onToggleDrawer,
  onCloseDrawer,
  onSelectDataset,
  onUploadDataset,
  onAnalyzeDemoPhoto,
  onUploadPhoto,
  onSelectVisionItem,
  onViewRun,
  onReplayRun,
  onToggleCompareId,
  onOpenCompare,
  onResetCamera,
  onOpenRules,
}) => {
  const dsInputRef = useRef<HTMLInputElement | null>(null);
  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const [uploadRingId, setUploadRingId] = useState<string>('112');
  const [uploadBlockId, setUploadBlockId] = useState<string>('L1');
  const [uploadScale, setUploadScale] = useState<string>('');

  const pendingVisionCount = visionItems.filter(
    (v) => v.status === 'PENDING_CONFIRM' || v.needs_confirm
  ).length;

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
      {/* 44px Left Edge Slim Floating Tool Rail */}
      <nav
        id="left-tool-rail"
        aria-label="数据与工具导航"
        className="glass-surface pointer-events-auto fixed left-[14px] top-1/2 z-[16] flex w-[44px] -translate-y-1/2 flex-col items-center gap-1.5 rounded-[12px] p-1.5"
      >
        <button
          id="rail-btn-datasets"
          type="button"
          aria-label="检测算例库"
          aria-expanded={drawerOpen && drawerSection === 'datasets'}
          title="检测算例库与表格导入"
          onClick={() => onToggleDrawer('datasets')}
          className={`press-btn relative inline-flex h-8 w-8 items-center justify-center rounded-[8px] border ${
            drawerOpen && drawerSection === 'datasets'
              ? 'border-[#3B82F6]/45 bg-[#3B82F6]/15 text-[#93C5FD]'
              : 'border-transparent text-[#98A4B5] hover:bg-white/[0.06] hover:text-[#F1F4F8]'
          }`}
        >
          <Database className="h-4 w-4" strokeWidth={2} />
        </button>

        <button
          id="rail-btn-photos"
          type="button"
          aria-label="病害影像库"
          aria-expanded={drawerOpen && drawerSection === 'photos'}
          title="病害实拍影像与视觉分析"
          onClick={() => onToggleDrawer('photos')}
          className={`press-btn relative inline-flex h-8 w-8 items-center justify-center rounded-[8px] border ${
            drawerOpen && drawerSection === 'photos'
              ? 'border-[#3B82F6]/45 bg-[#3B82F6]/15 text-[#93C5FD]'
              : 'border-transparent text-[#98A4B5] hover:bg-white/[0.06] hover:text-[#F1F4F8]'
          }`}
        >
          <ImageIcon className="h-4 w-4" strokeWidth={2} />
          {pendingVisionCount > 0 && (
            <span
              className="absolute right-[3px] top-[3px] h-1.5 w-1.5 rounded-full bg-[#D4963A]"
              aria-hidden="true"
            />
          )}
        </button>

        <button
          id="rail-btn-history"
          type="button"
          aria-label="历史运行归档"
          aria-expanded={drawerOpen && drawerSection === 'history'}
          title="历史运行归档与一致性对比"
          onClick={() => onToggleDrawer('history')}
          className={`press-btn relative inline-flex h-8 w-8 items-center justify-center rounded-[8px] border ${
            drawerOpen && drawerSection === 'history'
              ? 'border-[#3B82F6]/45 bg-[#3B82F6]/15 text-[#93C5FD]'
              : 'border-transparent text-[#98A4B5] hover:bg-white/[0.06] hover:text-[#F1F4F8]'
          }`}
        >
          <Clock className="h-4 w-4" strokeWidth={2} />
        </button>

        <span className="my-0.5 h-px w-[18px] bg-white/[0.085]" aria-hidden="true" />

        <button
          id="rail-btn-reset-cam"
          type="button"
          aria-label="复位三维视角"
          title="复位三维相机视角"
          onClick={onResetCamera}
          className="press-btn inline-flex h-8 w-8 items-center justify-center rounded-[8px] border border-transparent text-[#98A4B5] hover:bg-white/[0.06] hover:text-[#F1F4F8]"
        >
          <Crosshair className="h-4 w-4" strokeWidth={2} />
        </button>

        <button
          id="rail-btn-rules"
          type="button"
          aria-label="查阅国标规范条款"
          title="查阅 T/CECS 788-2020 条款"
          onClick={onOpenRules}
          className="press-btn inline-flex h-8 w-8 items-center justify-center rounded-[8px] border border-transparent text-[#98A4B5] hover:bg-white/[0.06] hover:text-[#F1F4F8]"
        >
          <BookOpen className="h-4 w-4" strokeWidth={2} />
        </button>
      </nav>

      {/* Hidden File Inputs */}
      <input
        ref={dsInputRef}
        type="file"
        accept=".csv,.xlsx"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) onUploadDataset(file);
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
              scale: parsedScale !== null && !Number.isNaN(parsedScale) ? parsedScale : null,
            });
          }
          e.target.value = '';
        }}
      />

      {/* Slide-Over Left MotionDrawer (adapted from codex-bridge_ui_layouts motion-drawer) */}
      <AnimatePresence>
        {drawerOpen && (
          <>
            <motion.div
              key="drawer-backdrop"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2, ease: [0.23, 1, 0.32, 1] }}
              onClick={onCloseDrawer}
              className="fixed inset-0 z-[28] bg-[#04060A]/55"
            />
            <motion.aside
              key="drawer-panel"
              id="left-motion-drawer"
              aria-label={SECTION_TITLES[drawerSection]}
              initial={{ x: -356 }}
              animate={{ x: 0 }}
              exit={{ x: -356 }}
              transition={{ duration: 0.26, ease: [0.32, 0.72, 0, 1] }}
              className="glass-surface pointer-events-auto fixed bottom-3 left-[14px] top-3 z-[30] flex w-[336px] flex-col overflow-hidden rounded-[12px]"
            >
              <div className="flex items-center justify-between border-b border-white/[0.085] px-4 py-3.5">
                <h2 className="m-0 text-[13.5px] font-semibold text-[#F1F4F8]">
                  {SECTION_TITLES[drawerSection]}
                </h2>
                <button
                  id="btn-close-drawer"
                  type="button"
                  aria-label="关闭抽屉"
                  onClick={onCloseDrawer}
                  className="press-btn inline-flex h-7 w-7 items-center justify-center rounded-[6px] text-[#98A4B5] hover:bg-white/[0.07] hover:text-[#F1F4F8]"
                >
                  <X className="h-4 w-4" strokeWidth={2} />
                </button>
              </div>

              <div className="scroller min-h-0 flex-1 overflow-y-auto px-3 py-2.5">
                {/* PANE 1: Datasets */}
                {drawerSection === 'datasets' && (
                  <div>
                    <div className="mb-2 flex items-center justify-between px-1">
                      <span className="text-[11px] font-semibold tracking-[0.04em] text-[#627084]">
                        内置基准与导入台账
                      </span>
                      <button
                        type="button"
                        disabled={uploadingDataset}
                        onClick={() => dsInputRef.current?.click()}
                        className="press-btn inline-flex h-[26px] items-center gap-1 rounded-[6px] border border-[#3B82F6]/40 bg-[#3B82F6]/15 px-2 text-[11px] font-medium text-[#BFDBFE] hover:bg-[#3B82F6]/25 disabled:opacity-45"
                      >
                        <Upload className="h-3 w-3" strokeWidth={2} />
                        <span>{uploadingDataset ? '解析中' : '导入表格'}</span>
                      </button>
                    </div>

                    <div className="space-y-1.5">
                      {datasets.map((ds) => {
                        const selected = ds.dataset_id === selectedDatasetId;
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
                                ? 'border-[#3B82F6]/45 bg-[#3B82F6]/15'
                                : 'border-transparent hover:bg-white/[0.045]'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="truncate text-[12.5px] font-semibold text-[#F1F4F8]">
                                {ds.name}
                              </span>
                              <span className="mono shrink-0 text-[11px] text-[#98A4B5]">
                                {ds.ring_count} 环
                              </span>
                            </div>
                            <div className="mono flex items-center justify-between text-[11px] text-[#98A4B5]">
                              <span>第 {ds.ring_min}~{ds.ring_max} 环</span>
                              <span>{ds.record_count} 条记录</span>
                            </div>
                            {(ds.unknown_defect_count ?? 0) > 0 && (
                              <div className="mt-0.5 inline-flex items-center gap-1 text-[11px] text-[#D4963A]">
                                <AlertTriangle className="h-3 w-3 shrink-0" strokeWidth={2} />
                                <span>含 {ds.unknown_defect_count} 条未知病害告警</span>
                              </div>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* PANE 2: Vision Photos */}
                {drawerSection === 'photos' && (
                  <div>
                    <div className="mb-2 text-[11px] font-semibold tracking-[0.04em] text-[#627084]">
                      本地实拍上传分析
                    </div>
                    <div className="mb-3 rounded-[8px] border border-white/[0.08] bg-white/[0.025] p-2.5">
                      <div className="mb-2 grid grid-cols-3 gap-1.5">
                        <input
                          type="number"
                          value={uploadRingId}
                          onChange={(e) => setUploadRingId(e.target.value)}
                          placeholder="环号"
                          aria-label="上传照片环号"
                          className="mono h-7 rounded-[6px] border border-white/[0.085] bg-[#06080C]/70 px-2 text-[11.5px] text-[#F1F4F8]"
                        />
                        <select
                          value={uploadBlockId}
                          onChange={(e) => setUploadBlockId(e.target.value)}
                          aria-label="上传照片管片块"
                          className="mono h-7 rounded-[6px] border border-white/[0.085] bg-[#06080C]/70 px-1.5 text-[11.5px] text-[#F1F4F8]"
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
                          value={uploadScale}
                          onChange={(e) => setUploadScale(e.target.value)}
                          placeholder="mm/px"
                          aria-label="标定比例尺"
                          className="mono h-7 rounded-[6px] border border-white/[0.085] bg-[#06080C]/70 px-2 text-[11.5px] text-[#F1F4F8]"
                        />
                      </div>
                      <button
                        type="button"
                        disabled={analyzingPhoto}
                        onClick={() => photoInputRef.current?.click()}
                        className="press-btn inline-flex h-7 w-full items-center justify-center gap-1.5 rounded-[6px] border border-[#3B82F6]/40 bg-[#3B82F6]/15 text-[11.5px] font-medium text-[#BFDBFE] hover:bg-[#3B82F6]/25 disabled:opacity-45"
                      >
                        <Upload className="h-3.5 w-3.5" strokeWidth={2} />
                        <span>{analyzingPhoto ? '视觉测量分析中' : '选择本地病害照片分析'}</span>
                      </button>
                    </div>

                    {visionItems.length > 0 && (
                      <div className="mb-3">
                        <div className="mb-1.5 text-[11px] font-semibold text-[#627084]">
                          本次已分析影像（{visionItems.length}）
                        </div>
                        <div className="space-y-1">
                          {visionItems.map((v) => {
                            const pending = v.status === 'PENDING_CONFIRM' || v.needs_confirm;
                            return (
                              <button
                                key={v.photo_id}
                                type="button"
                                onClick={() => {
                                  onSelectVisionItem(v.photo_id, v.ring_id);
                                  onCloseDrawer();
                                }}
                                className="press-btn flex w-full items-center gap-2.5 rounded-[8px] border border-white/[0.06] bg-white/[0.025] p-2 text-left hover:bg-white/[0.06]"
                              >
                                <img
                                  src={v.annotated_url || v.raw_url}
                                  alt={v.photo_id}
                                  className="h-9 w-11 shrink-0 rounded-[5px] object-cover"
                                />
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center justify-between gap-1">
                                    <span className="truncate text-[12px] font-semibold text-[#F1F4F8]">
                                      {v.photo_id} · 第 {v.ring_id} 环 {v.block_id}
                                    </span>
                                    <span
                                      className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-medium ${
                                        pending
                                          ? 'bg-[#D4963A]/20 text-[#FCD34D]'
                                          : 'bg-[#3E9B76]/20 text-[#86EFAC]'
                                      }`}
                                    >
                                      {pending ? '待复核' : '已确认'}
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

                    <div className="mb-1.5 text-[11px] font-semibold text-[#627084]">
                      精选演示实拍（点击即刻执行 OpenCV 测量）
                    </div>
                    <div className="space-y-1">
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
                          className="press-btn flex w-full items-center gap-2.5 rounded-[8px] border border-transparent p-2 text-left hover:border-white/[0.08] hover:bg-white/[0.045] disabled:opacity-45"
                        >
                          <img
                            src={p.raw_url}
                            alt={p.title_zh}
                            className="h-9 w-11 shrink-0 rounded-[5px] border border-white/10 object-cover"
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
                )}

                {/* PANE 3: History Archive & Deterministic Compare */}
                {drawerSection === 'history' && (
                  <div>
                    <div className="mb-2 flex items-center justify-between px-1">
                      <span className="text-[11px] font-semibold text-[#627084]">
                        只追加审计归档（{runs.length}）
                      </span>
                      <button
                        id="btn-compare-runs"
                        type="button"
                        disabled={compareIds.length !== 2}
                        onClick={() => {
                          onOpenCompare();
                          onCloseDrawer();
                        }}
                        className="press-btn inline-flex h-[26px] items-center gap-1 rounded-[6px] border border-[#3B82F6]/40 bg-[#3B82F6]/15 px-2 text-[11px] font-medium text-[#BFDBFE] hover:bg-[#3B82F6]/25 disabled:cursor-default disabled:opacity-35"
                      >
                        <GitCompareArrows className="h-3 w-3" strokeWidth={2} />
                        <span>对比 ({compareIds.length}/2)</span>
                      </button>
                    </div>

                    <div className="space-y-1.5">
                      {runs.map((run) => {
                        const checked = compareIds.includes(run.run_id);
                        const isCur = run.run_id === activeRunId;
                        const lvl = run.summary?.interval_level;
                        return (
                          <div
                            key={run.run_id}
                            className={`rounded-[8px] border p-2.5 ${
                              isCur
                                ? 'border-[#3B82F6]/45 bg-[#3B82F6]/12'
                                : 'border-white/[0.07] bg-white/[0.02]'
                            }`}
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
                              {lvl && (
                                <span
                                  className="mono shrink-0 text-[11px] font-semibold"
                                  style={{ color: GRADE_COLORS[lvl]?.main ?? '#98A4B5' }}
                                >
                                  {lvl} 级
                                </span>
                              )}
                            </div>

                            <div className="mt-2 flex items-center justify-between text-[11px] text-[#98A4B5]">
                              <span className="mono">
                                {run.rounds} 轮 · {run.input_sha256.slice(0, 8)}
                              </span>
                              <div className="inline-flex items-center gap-1.5">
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
                              </div>
                            </div>
                          </div>
                        );
                      })}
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
