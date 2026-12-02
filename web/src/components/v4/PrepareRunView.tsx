import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  Eye,
  FileSpreadsheet,
  FolderOpen,
  Image as ImageIcon,
  Play,
  Sparkles,
  Trash2,
  UploadCloud,
  X,
} from 'lucide-react';
import { DEFECT_TYPE_LABELS, SEGMENT_BLOCKS, SEGMENT_BLOCK_NAMES } from '../../constants';
import type { DatasetSummary, RunSummary, VisionEvidence } from '../../types';
import { Badge, Button } from '../ui/Primitives';

export interface PrepareRunViewProps {
  currentDataset: DatasetSummary | null;
  availablePreset: RunSummary | null;
  presetRun81: RunSummary | null;
  presetRun582: RunSummary | null;
  visionItems: VisionEvidence[];
  uploadingDataset: boolean;
  analyzingPhoto: boolean;
  onUploadDataset: (file: File) => Promise<DatasetSummary | null>;
  onUploadPhoto: (
    file: File,
    ringId: number,
    blockId: string,
    mmPerPixel: number | null
  ) => Promise<VisionEvidence | null>;
  onRemovePhoto: (photoId: string) => void;
  onClearPhotos: () => void;
  onStartRun: (photoIds?: string[]) => void;
  onStagedCountChange?: (count: number) => void;
  registerStartAction?: (fn: (() => Promise<void>) | null) => void;
  registerClearStaged?: (fn: (() => void) | null) => void;
  onRunBenchmark: (datasetId: string) => void;
  onLoadPresetRun: (runId: string) => void;
}

interface StagedPhoto {
  id: string;
  file: File;
  url: string;
  ringInput: string;
  blockInput: string;
  error: string | null;
}

interface WebkitFileSystemEntry {
  isFile: boolean;
  isDirectory: boolean;
  name: string;
  file?: (success: (file: File) => void, error?: (err: unknown) => void) => void;
  createReader?: () => {
    readEntries: (
      success: (entries: WebkitFileSystemEntry[]) => void,
      error?: (err: unknown) => void
    ) => void;
  };
}

function isHiddenOrIgnored(name: string): boolean {
  return name.startsWith('.') || name.startsWith('__') || name.toLowerCase().includes('_mask.');
}

function isTableFile(file: File): boolean {
  const name = file.name.toLowerCase();
  return name.endsWith('.csv') || name.endsWith('.xlsx') || name.endsWith('.xls');
}

function isImageFile(file: File): boolean {
  if (file.type.startsWith('image/')) return true;
  const name = file.name.toLowerCase();
  return (
    name.endsWith('.jpg') ||
    name.endsWith('.jpeg') ||
    name.endsWith('.png') ||
    name.endsWith('.webp') ||
    name.endsWith('.bmp')
  );
}

async function readEntryRecursively(entry: WebkitFileSystemEntry): Promise<File[]> {
  if (isHiddenOrIgnored(entry.name)) return [];
  if (entry.isFile && entry.file) {
    return new Promise((resolve) => {
      entry.file!(
        (f) => resolve([f]),
        () => resolve([])
      );
    });
  }
  if (entry.isDirectory && entry.createReader) {
    const reader = entry.createReader();
    const allEntries: WebkitFileSystemEntry[] = [];
    while (true) {
      const batch = await new Promise<WebkitFileSystemEntry[]>((resolve) => {
        reader.readEntries(
          (entries) => resolve(entries),
          () => resolve([])
        );
      });
      if (!batch.length) break;
      allEntries.push(...batch);
    }
    allEntries.sort((a, b) => a.name.localeCompare(b.name));
    const files: File[] = [];
    for (const child of allEntries) {
      const sub = await readEntryRecursively(child);
      files.push(...sub);
    }
    return files;
  }
  return [];
}

async function extractDroppedFiles(dataTransfer: DataTransfer): Promise<File[]> {
  const items = Array.from(dataTransfer.items || []);
  const entries = items
    .map((it) => {
      const getEntry = (
        it as DataTransferItem & { webkitGetAsEntry?: () => WebkitFileSystemEntry | null }
      ).webkitGetAsEntry;
      return getEntry ? getEntry.call(it) : null;
    })
    .filter((e): e is WebkitFileSystemEntry => Boolean(e));

  if (entries.length > 0) {
    const collected: File[] = [];
    for (const entry of entries) {
      const sub = await readEntryRecursively(entry);
      collected.push(...sub);
    }
    return collected;
  }
  return Array.from(dataTransfer.files || []).filter((f) => !isHiddenOrIgnored(f.name));
}

export const PrepareRunView: React.FC<PrepareRunViewProps> = ({
  currentDataset,
  availablePreset,
  presetRun81,
  presetRun582,
  visionItems,
  uploadingDataset,
  analyzingPhoto,
  onUploadDataset,
  onUploadPhoto,
  onRemovePhoto,
  onClearPhotos,
  onStartRun,
  onStagedCountChange,
  registerStartAction,
  registerClearStaged,
  onRunBenchmark,
  onLoadPresetRun,
}) => {
  const [dragging, setDragging] = useState<boolean>(false);
  const [dropError, setDropError] = useState<string | null>(null);
  const [batchProgress, setBatchProgress] = useState<string | null>(null);
  const [stagedPhotos, setStagedPhotos] = useState<StagedPhoto[]>([]);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);
  const stagedSeqRef = useRef(0);
  const stagedPhotosRef = useRef<StagedPhoto[]>([]);
  stagedPhotosRef.current = stagedPhotos;

  // 组件卸载时释放所有尚未上传的本地预览 Blob URL，避免内存泄漏
  useEffect(() => {
    return () => {
      stagedPhotosRef.current.forEach((p) => URL.revokeObjectURL(p.url));
    };
  }, []);

  // 将暂存照片数同步给顶栏与父组件（用于切换算例提醒与顶栏启动按钮状态）
  useEffect(() => {
    onStagedCountChange?.(stagedPhotos.length);
  }, [stagedPhotos.length, onStagedCountChange]);

  const clearAllStaged = useCallback(() => {
    stagedPhotosRef.current.forEach((p) => URL.revokeObjectURL(p.url));
    setStagedPhotos([]);
    setDropError(null);
  }, []);

  const isPhotoOnlyMode = !currentDataset || currentDataset.dataset_id === 'photo_only_clean';
  const allRings = currentDataset?.all_rings ?? [];
  const ringMin = currentDataset?.ring_min ?? allRings[0] ?? 1;
  const ringMax = currentDataset?.ring_max ?? allRings[allRings.length - 1] ?? 20;
  const ringCount = currentDataset?.ring_count ?? 20;

  const busy = uploadingDataset || analyzingPhoto || Boolean(batchProgress);
  const totalPhotoCount = visionItems.length + stagedPhotos.length;
  const canStart = !busy && Boolean(currentDataset) && (!isPhotoOnlyMode || totalPhotoCount > 0);

  const handleFiles = async (rawFiles: File[]) => {
    const validFiles = rawFiles.filter((f) => !isHiddenOrIgnored(f.name));
    if (validFiles.length === 0) {
      setDropError('未在所选内容中找到可用的照片或表格文件。');
      return;
    }

    const tables = validFiles.filter(isTableFile);
    const images = validFiles.filter(isImageFile);
    if (tables.length === 0 && images.length === 0) {
      setDropError('暂不支持该文件格式，请拖入现场照片（JPG / PNG）、数据表（CSV / Excel）或包含它们的文件夹。');
      return;
    }

    setDropError(null);

    // 1. 若文件夹里包含数据表，先导入数据表
    if (tables.length > 0) {
      setBatchProgress(`正在解析数据表「${tables[0].name}」...`);
      try {
        await onUploadDataset(tables[0]);
      } finally {
        setBatchProgress(null);
      }
    }

    // 2. 照片先在客户端暂存，等用户逐张填写环号与管片块后再随诊断上传
    if (images.length > 0) {
      const stamp = Date.now();
      const additions: StagedPhoto[] = images.map((file) => {
        stagedSeqRef.current += 1;
        return {
          id: `staged-${stamp}-${stagedSeqRef.current}`,
          file,
          url: URL.createObjectURL(file),
          ringInput: '',
          blockInput: '',
          error: null,
        };
      });
      setStagedPhotos((prev) => [...prev, ...additions]);
    }
  };

  const updateStaged = (id: string, patch: Partial<StagedPhoto>) => {
    setStagedPhotos((prev) => prev.map((p) => (p.id === id ? { ...p, ...patch } : p)));
  };

  const removeStaged = (id: string) => {
    const target = stagedPhotos.find((p) => p.id === id);
    if (target) URL.revokeObjectURL(target.url);
    setStagedPhotos((prev) => prev.filter((p) => p.id !== id));
  };

  const handleStart = async () => {
    if (busy) return;

    if (!canStart) {
      setDropError('请先上传至少一张现场照片或数据表，再开始诊断。');
      return;
    }
    setDropError(null);

    const snapshot = [...stagedPhotos];
    let hasValidationError = false;
    const validated = snapshot.map((p) => {
      const ringRaw = p.ringInput.trim();
      const blockRaw = p.blockInput.trim();
      if (!ringRaw || !blockRaw) {
        hasValidationError = true;
        return { ...p, error: '请先填写环号并选择管片块，再开始诊断。' };
      }
      const ringId = Number(ringRaw);
      if (!Number.isInteger(ringId) || ringId < 1) {
        hasValidationError = true;
        return { ...p, error: '环号必须为大于 0 的整数，请修正后重试。' };
      }
      if (!isPhotoOnlyMode && allRings.length > 0 && !allRings.includes(ringId)) {
        hasValidationError = true;
        return {
          ...p,
          error: `环号需在当前算例范围内（第 ${ringMin}~${ringMax} 环），请修正后重试。`,
        };
      }
      if (!(SEGMENT_BLOCKS as readonly string[]).includes(blockRaw)) {
        hasValidationError = true;
        return {
          ...p,
          error: '请从下拉列表选择有效的管片块（F / L1 / L2 / B1 / B2 / B3）。',
        };
      }
      return { ...p, error: null };
    });

    if (hasValidationError) {
      setStagedPhotos(validated);
      return;
    }

    const uploadedIds: string[] = [];
    for (let i = 0; i < snapshot.length; i++) {
      const p = snapshot[i];
      const ringId = Number(p.ringInput.trim());
      const blockId = p.blockInput.trim();
      setBatchProgress(
        snapshot.length > 1
          ? `正在上传并识别第 ${i + 1} / ${snapshot.length} 张照片（${p.file.name}）...`
          : `正在上传并识别照片（${p.file.name}）...`
      );
      // 比例尺一律不预填（传 null），缺比例尺将由系统触发人工确认门禁
      const ev = await onUploadPhoto(p.file, ringId, blockId, null);
      if (!ev) {
        updateStaged(p.id, {
          error: '本张照片上传或识别未成功，已停止后续上传；请查看页面顶部提示修正后重试。',
        });
        setBatchProgress(null);
        return;
      }
      uploadedIds.push(ev.photo_id);
      URL.revokeObjectURL(p.url);
      setStagedPhotos((prev) => prev.filter((x) => x.id !== p.id));
    }

    setBatchProgress(null);
    const finalPhotoIds = [
      ...visionItems.map((v) => v.photo_id),
      ...uploadedIds.filter((id) => !visionItems.some((v) => v.photo_id === id)),
    ];
    onStartRun(finalPhotoIds);
  };

  const handleStartRef = useRef(handleStart);
  handleStartRef.current = handleStart;

  useEffect(() => {
    registerStartAction?.(() => handleStartRef.current());
    registerClearStaged?.(clearAllStaged);
    return () => {
      registerStartAction?.(null);
      registerClearStaged?.(null);
    };
  }, [clearAllStaged, registerClearStaged, registerStartAction]);

  // 4 个协作智能体 + 现场照片识别双引擎模块
  const agentPreviewSteps = [
    { num: '1', name: '规划智能体', desc: '核验数据完整性并拆解三体系方案' },
    { num: '2', name: '编程智能体', desc: '独立编写带国标锚点的计算程序' },
    { num: '3', name: '审查与验算智能体', desc: '逐环独立核对，查出偏差打回重写' },
    { num: '4', name: '报告智能体', desc: '生成完整国标报告与脱机复算包' },
  ];

  const folderInputAttrs = {
    webkitdirectory: '',
    directory: '',
  } as React.InputHTMLAttributes<HTMLInputElement>;

  const presetButtonLabel = isPhotoOnlyMode
    ? '查看 81 环示范归档'
    : '查看当前算例归档';

  return (
    <main className="mx-auto w-full max-w-[1180px] px-4 py-7 sm:px-5">
      {/* 1. 顶部标题区（唯一 <h1>） */}
      <section className="flex flex-wrap items-end justify-between gap-4 pb-6">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-[28px] font-extrabold leading-tight tracking-tight text-[#0F172A] sm:text-[32px]">
              盾构隧道健康智能诊断
            </h1>
            <Badge tone="accent">内置 T/CECS 788-2020 国标</Badge>
          </div>
          <p className="mt-1.5 text-[15px] text-[#475569]">
            已内置国标主标准及云-Copula / TSI 双交叉印证，拖入单张照片、整个文件夹或数据表即可一键启动。
          </p>
        </div>

        {availablePreset && (
          <Button variant="secondary" onClick={() => onLoadPresetRun(availablePreset.run_id)}>
            <Eye className="h-4 w-4 text-[#2563EB]" />
            <span>{presetButtonLabel}</span>
            <ArrowRight className="h-4 w-4" />
          </Button>
        )}
      </section>

      {/* 2. 统一上传与启动主卡片（避免嵌套交互角色违规与多余边框套娃） */}
      <section
        aria-label="上传病害照片、文件夹或数据表"
        className="rounded-[14px] border border-[#E2E8F0] bg-white p-5 sm:p-7"
      >
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            if (busy) return;
            void extractDroppedFiles(e.dataTransfer).then((files) => handleFiles(files));
          }}
          className={`flex flex-col items-center justify-center gap-3 rounded-[12px] border-2 border-dashed px-5 py-9 text-center transition-colors ${
            dragging
              ? 'border-[#2563EB] bg-[#EFF6FF]'
              : 'border-[#CBD5E1] bg-[#F8FAFC]'
          }`}
        >
          <span className="inline-flex h-12 w-12 items-center justify-center rounded-full bg-[#EFF6FF] text-[#2563EB]">
            <UploadCloud className="h-6 w-6" />
          </span>

          <div aria-live="polite">
            <h2 className="text-[17px] font-bold text-[#0F172A] tabular-nums">
              {batchProgress
                ? batchProgress
                : uploadingDataset
                  ? '正在解析上传的数据表...'
                  : analyzingPhoto
                    ? '正在识别病害照片并测算尺寸...'
                    : '拖入病害照片、整个文件夹，或检测数据表'}
            </h2>
            <p className="mt-1 text-[14px] text-[#475569]">
              支持单图、批量多图、直接拖入文件夹（JPG / PNG）与 CSV / Excel 表格；照片会先暂存，填写环号与管片块后随诊断上传
            </p>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept="image/*,.csv,.xlsx,.xls"
            className="hidden"
            onChange={(e) => {
              if (e.target.files) void handleFiles(Array.from(e.target.files));
              e.target.value = '';
            }}
          />

          <input
            ref={folderInputRef}
            type="file"
            multiple
            {...folderInputAttrs}
            className="hidden"
            onChange={(e) => {
              if (e.target.files) void handleFiles(Array.from(e.target.files));
              e.target.value = '';
            }}
          />

          <div className="mt-1 flex flex-wrap items-center justify-center gap-2.5">
            <Button
              variant="secondary"
              size="sm"
              disabled={busy}
              onClick={() => fileInputRef.current?.click()}
            >
              <span>选择本地文件</span>
            </Button>
            <Button
              variant="secondary"
              size="sm"
              disabled={busy}
              onClick={() => folderInputRef.current?.click()}
            >
              <FolderOpen className="h-4 w-4" />
              <span>选择文件夹</span>
            </Button>
          </div>
        </div>

        {dropError && (
          <p role="alert" className="mt-3 text-[14px] font-semibold text-[#B91C1C]">
            {dropError}
          </p>
        )}

        {/* 客户端暂存照片：逐张填写环号与管片块，点击「开始诊断」时才真正上传识别 */}
        {stagedPhotos.length > 0 && (
          <div className="mt-4 rounded-[12px] border border-[#E2E8F0] bg-[#F8FAFC] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[14px] font-bold text-[#0F172A] tabular-nums">
                暂存待上传照片（{stagedPhotos.length} 张）
              </span>
              <span className="text-[13px] text-[#475569]">
                请为每张照片填写环号与管片块，点击「开始诊断」时逐张上传识别
              </span>
            </div>
            <div className="mt-3 space-y-2.5">
              {stagedPhotos.map((p) => (
                <div key={p.id} className="rounded-[12px] border border-[#E2E8F0] bg-white p-2.5">
                  <div className="flex flex-wrap items-center gap-3">
                    <img
                      src={p.url}
                      alt={`暂存照片 ${p.file.name} 缩略图`}
                      className="h-12 w-16 shrink-0 rounded-[8px] border border-[#CBD5E1] bg-[#131B29] object-cover"
                    />
                    <span className="min-w-0 flex-1 truncate text-[13.5px] font-semibold text-[#0F172A]">
                      {p.file.name}
                    </span>
                    <label className="flex items-center gap-1.5 text-[13px] font-semibold text-[#334155]">
                      <span>环号</span>
                      <input
                        type="number"
                        min={isPhotoOnlyMode ? 1 : ringMin}
                        max={isPhotoOnlyMode ? undefined : ringMax}
                        step={1}
                        disabled={busy}
                        value={p.ringInput}
                        onChange={(e) => updateStaged(p.id, { ringInput: e.target.value, error: null })}
                        placeholder={isPhotoOnlyMode ? '如 112' : `${ringMin}-${ringMax}`}
                        aria-label={`照片 ${p.file.name} 的环号`}
                        className="mono min-h-[36px] w-[96px] rounded-[8px] border border-[#CBD5E1] bg-white px-2.5 text-[14px] text-[#0F172A] tabular-nums disabled:cursor-not-allowed disabled:bg-[#F1F5F9] disabled:text-[#64748B]"
                      />
                    </label>
                    <label className="flex items-center gap-1.5 text-[13px] font-semibold text-[#334155]">
                      <span>管片块</span>
                      <select
                        disabled={busy}
                        value={p.blockInput}
                        onChange={(e) => updateStaged(p.id, { blockInput: e.target.value, error: null })}
                        aria-label={`照片 ${p.file.name} 的管片块`}
                        className="min-h-[36px] rounded-[8px] border border-[#CBD5E1] bg-white px-2.5 text-[14px] text-[#0F172A] disabled:cursor-not-allowed disabled:bg-[#F1F5F9] disabled:text-[#64748B]"
                      >
                        <option value="">请选择管片块</option>
                        {SEGMENT_BLOCKS.map((code) => (
                          <option key={code} value={code}>
                            {SEGMENT_BLOCK_NAMES[code]}
                          </option>
                        ))}
                      </select>
                    </label>
                    <button
                      type="button"
                      disabled={busy}
                      aria-label={`移除暂存照片 ${p.file.name}`}
                      onClick={() => removeStaged(p.id)}
                      className="press-btn inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-[8px] text-[#526075] hover:bg-[#FEF2F2] hover:text-[#B91C1C] disabled:pointer-events-none disabled:opacity-40"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                  {p.error && (
                    <p role="alert" className="mt-2 text-[13px] font-semibold text-[#B91C1C]">
                      {p.error}
                    </p>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* 当前已就绪的输入状态条 + 本页唯一主 CTA */}
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-[12px] bg-[#F8FAFC] px-4 py-3.5">
          <div className="flex flex-wrap items-center gap-3 text-[14px]">
            {isPhotoOnlyMode ? (
              totalPhotoCount > 0 ? (
                <span className="inline-flex items-center gap-1.5 font-bold text-[#1D4ED8] tabular-nums">
                  <ImageIcon className="h-4 w-4 shrink-0" />
                  <span>
                    已上传 {visionItems.length} 张现场照片
                    {stagedPhotos.length > 0 ? `，另暂存 ${stagedPhotos.length} 张待填写环号与管片块` : ''}
                    （仅依据所传照片独立定级，不含历史旧病害）
                  </span>
                </span>
              ) : (
                <span className="text-[#475569]">
                  请先拖入病害照片或检测表格；上传后系统只针对你上传的内容做真实定级
                </span>
              )
            ) : (
              <>
                <span className="inline-flex items-center gap-1.5 font-bold text-[#0F172A] tabular-nums">
                  <FileSpreadsheet className="h-4 w-4 shrink-0 text-[#2563EB]" />
                  <span>
                    {currentDataset?.name}（第 {ringMin}~{ringMax} 环 · 共 {ringCount} 环）
                  </span>
                </span>
                {totalPhotoCount > 0 && (
                  <span className="inline-flex items-center gap-1.5 font-semibold text-[#1D4ED8] tabular-nums">
                    <ImageIcon className="h-4 w-4 shrink-0" />
                    <span>
                      另附 {visionItems.length} 张现场照片
                      {stagedPhotos.length > 0 ? `，另暂存 ${stagedPhotos.length} 张待填写环号与管片块` : ''}
                    </span>
                  </span>
                )}
              </>
            )}
          </div>

          <Button
            variant="primary"
            size="lg"
            disabled={busy}
            onClick={() => void handleStart()}
            className="w-full sm:w-auto"
          >
            <Play className="h-4 w-4" strokeWidth={2.2} />
            <span className="tabular-nums">
              {isPhotoOnlyMode
                ? totalPhotoCount > 0
                  ? `开始诊断（评估 ${totalPhotoCount} 张照片）`
                  : '开始诊断'
                : '开始诊断当前数据'}
            </span>
          </Button>
        </div>

        {/* 已上传照片列表（仅上传了图片时出现） */}
        {visionItems.length > 0 && (
          <div className="mt-5 space-y-2.5 border-t border-[#E2E8F0] pt-4">
            <div className="flex items-center justify-between">
              <span className="text-[14px] font-bold text-[#0F172A] tabular-nums">
                已附现场照片（{visionItems.length} 张）
              </span>
              <button
                type="button"
                onClick={() => {
                  if (window.confirm(`确定清空已上传的 ${visionItems.length} 张现场照片吗？`)) {
                    onClearPhotos();
                  }
                }}
                className="press-btn inline-flex min-h-[34px] items-center gap-1 rounded-[8px] px-2.5 text-[13px] font-semibold text-[#B91C1C] hover:bg-[#FEF2F2]"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>清空已传照片</span>
              </button>
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {visionItems.map((it) => (
                <div
                  key={it.photo_id}
                  className="flex items-center justify-between gap-3 rounded-[12px] border border-[#E2E8F0] bg-white p-2.5"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <img
                      src={it.annotated_url || it.raw_url}
                      alt={`第 ${it.ring_id} 环病害照片缩略图`}
                      className="h-12 w-16 shrink-0 rounded-[8px] border border-[#CBD5E1] bg-[#131B29] object-cover"
                    />
                    <div className="min-w-0">
                      <div className="truncate text-[14px] font-bold text-[#0F172A] tabular-nums">
                        {DEFECT_TYPE_LABELS[it.defect_type] || it.defect_type} · 第 {it.ring_id} 环
                      </div>
                      <div className="text-[13px] text-[#475569] tabular-nums">
                        {it.measurements?.width_mm != null
                          ? `初测宽 ${it.measurements.width_mm} mm`
                          : it.measurements?.area_m2 != null
                            ? `初测面积 ${it.measurements.area_m2} ㎡`
                            : '已完成图像识别'}
                        {it.needs_confirm ? ' · 需人工核实' : ' · 已自动确认'}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    aria-label={`移除第 ${it.ring_id} 环照片`}
                    onClick={() => onRemovePhoto(it.photo_id)}
                    className="press-btn inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-[8px] text-[#526075] hover:bg-[#FEF2F2] hover:text-[#B91C1C]"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* 权威基准算例入口：清晰区分「重新实时验算」与「秒开预置归档」 */}
        <div className="mt-5 flex flex-col gap-3 border-t border-[#E2E8F0] pt-4 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="inline-flex items-center gap-1.5 text-[13.5px] font-semibold text-[#475569]">
              <Sparkles className="h-4 w-4 text-[#2563EB]" />
              <span>权威基准实时验算：</span>
            </span>
            <Button
              size="sm"
              variant="secondary"
              disabled={busy}
              onClick={() => onRunBenchmark('case1_cecs81')}
            >
              <span>国标 81 环基准（条文说明表 2）</span>
            </Button>
            <Button
              size="sm"
              variant="secondary"
              disabled={busy}
              onClick={() => onRunBenchmark('case2_shanghai582')}
            >
              <span>上海地铁 582 环实测</span>
            </Button>
          </div>

          {(presetRun81 || presetRun582) && (
            <div className="flex flex-wrap items-center gap-2 text-[13.5px]">
              <span className="text-[#526075]">秒看预置成品：</span>
              {presetRun81 && (
                <button
                  type="button"
                  onClick={() => onLoadPresetRun(presetRun81.run_id)}
                  className="press-btn inline-flex min-h-[34px] items-center rounded-[8px] px-2 font-semibold text-[#2563EB] hover:bg-[#EFF6FF]"
                >
                  81 环三维与报告
                </button>
              )}
              {presetRun582 && (
                <button
                  type="button"
                  onClick={() => onLoadPresetRun(presetRun582.run_id)}
                  className="press-btn inline-flex min-h-[34px] items-center rounded-[8px] px-2 font-semibold text-[#2563EB] hover:bg-[#EFF6FF]"
                >
                  582 环三维与报告
                </button>
              )}
            </div>
          )}
        </div>
      </section>

      {/* 3. 下方分工条：现场照片识别双引擎 + 4 个协作智能体 */}
      <section
        aria-label="多智能体协作分工"
        className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5"
      >
        <div className="flex items-start gap-2.5 rounded-[12px] border border-[#E2E8F0] bg-white px-3.5 py-3.5">
          <span className="mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#EFF6FF] text-[#2563EB]">
            <Eye className="h-3.5 w-3.5" />
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[14px] font-bold text-[#0F172A]">现场照片识别</span>
              <span className="rounded-full bg-[#EFF6FF] px-2 py-0.5 text-[13px] font-semibold leading-none text-[#1D4ED8]">
                视觉+测宽双引擎
              </span>
            </div>
            <div className="mt-1 text-[13px] leading-snug text-[#475569]">
              支持多模态视觉模型与本地几何测宽双引擎；未配置视觉模型时自动以纯本地确定性算法运行，缺标尺或触及红线强制人工复核
            </div>
          </div>
        </div>
        {agentPreviewSteps.map((s) => (
          <div
            key={s.num}
            className="flex items-start gap-2.5 rounded-[12px] border border-[#E2E8F0] bg-white px-3.5 py-3.5"
          >
            <span className="mono mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#EFF6FF] text-[13px] font-bold text-[#2563EB]">
              {s.num}
            </span>
            <div className="min-w-0">
              <div className="text-[14px] font-bold text-[#0F172A]">{s.name}</div>
              <div className="mt-0.5 text-[13px] leading-snug text-[#475569]">{s.desc}</div>
            </div>
          </div>
        ))}
      </section>
    </main>
  );
};
