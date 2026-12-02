import React, { useRef, useState } from 'react';
import {
  ArrowRight,
  FileSpreadsheet,
  FolderOpen,
  Image as ImageIcon,
  Play,
  Sparkles,
  Trash2,
  UploadCloud,
  X,
} from 'lucide-react';
import { DEFECT_TYPE_LABELS } from '../../constants';
import type { DatasetSummary, RunSummary, VisionEvidence } from '../../types';
import { Badge, Button } from '../ui/Primitives';

export interface PrepareRunViewProps {
  currentDataset: DatasetSummary | null;
  availablePreset: RunSummary | null;
  visionItems: VisionEvidence[];
  uploadingDataset: boolean;
  analyzingPhoto: boolean;
  onUploadDataset: (file: File) => Promise<void> | void;
  onUploadPhoto: (
    file: File,
    ringId: number,
    blockId: string,
    mmPerPixel: number | null
  ) => Promise<void> | void;
  onRemovePhoto: (photoId: string) => void;
  onClearPhotos: () => void;
  onStartRun: () => void;
  onRunBenchmark: (datasetId: string) => void;
  onLoadPresetRun: (runId: string) => void;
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
      const getEntry = (it as DataTransferItem & { webkitGetAsEntry?: () => WebkitFileSystemEntry | null })
        .webkitGetAsEntry;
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
  visionItems,
  uploadingDataset,
  analyzingPhoto,
  onUploadDataset,
  onUploadPhoto,
  onRemovePhoto,
  onClearPhotos,
  onStartRun,
  onRunBenchmark,
  onLoadPresetRun,
}) => {
  const [dragging, setDragging] = useState<boolean>(false);
  const [dropError, setDropError] = useState<string | null>(null);
  const [batchProgress, setBatchProgress] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);

  const isPhotoOnlyMode = !currentDataset || currentDataset.dataset_id === 'photo_only_clean';
  const allRings = currentDataset?.all_rings ?? [];
  const ringMin = currentDataset?.ring_min ?? allRings[0] ?? 1;
  const ringMax = currentDataset?.ring_max ?? allRings[allRings.length - 1] ?? 20;
  const ringCount = currentDataset?.ring_count ?? 20;
  const defaultRing = isPhotoOnlyMode ? 8 : allRings.includes(112) ? 112 : ringMin;

  const busy = uploadingDataset || analyzingPhoto || Boolean(batchProgress);
  const canStart = !busy && Boolean(currentDataset) && (!isPhotoOnlyMode || visionItems.length > 0);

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
      await onUploadDataset(tables[0]);
    }

    // 2. 逐张顺序识别图片（多张自动错开环号，3D 隧道标框更清晰）
    const blocks = ['B2', 'L1', 'B1', 'L2', 'F', 'B3'];
    const step = isPhotoOnlyMode ? 2 : 4;
    const baseIdx = Math.max(0, allRings.indexOf(defaultRing));
    for (let i = 0; i < images.length; i++) {
      const f = images[i];
      setBatchProgress(
        images.length > 1
          ? `正在识别第 ${i + 1} / ${images.length} 张照片（${f.name}）...`
          : `正在识别照片（${f.name}）...`
      );
      const ringOffset = (visionItems.length + i) * step;
      const ringId =
        allRings.length > 0
          ? allRings[Math.min(allRings.length - 1, baseIdx + ringOffset)]
          : defaultRing + ringOffset;
      const blockId = blocks[(visionItems.length + i) % blocks.length];
      await onUploadPhoto(f, ringId, blockId, 0.2);
    }

    setBatchProgress(null);
  };

  const agentPreviewSteps = [
    { num: '1', name: '规划智能体', desc: '自动识别输入类型并拆解评估方案' },
    { num: '2', name: '编程智能体', desc: '独立编写程序计算国标与双交叉指标' },
    { num: '3', name: '审查与验算智能体', desc: '逐环核对算分，查出偏差打回重写' },
    { num: '4', name: '报告智能体', desc: '生成 9 段国标报告与脱机复算包' },
  ];

  const folderInputAttrs = {
    webkitdirectory: '',
    directory: '',
  } as React.InputHTMLAttributes<HTMLInputElement>;

  return (
    <main className="mx-auto w-full max-w-[960px] px-5 py-8">
      {/* 1. 顶部居中标题区（唯一 <h1>） */}
      <section className="flex flex-wrap items-end justify-between gap-4 pb-6">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-[30px] font-extrabold leading-tight tracking-tight text-[#0F172A] sm:text-[32px]">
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
            <span>查看已有评估归档</span>
            <ArrowRight className="h-4 w-4" />
          </Button>
        )}
      </section>

      {/* 2. 单一极简统一上传卡（单图 / 整个文件夹 / 表格通吃，零前置表单） */}
      <section
        aria-label="上传病害照片、文件夹或数据表"
        className="rounded-[16px] border border-[#E2E8F0] bg-white p-6 sm:p-7"
      >
        <div
          role="button"
          tabIndex={0}
          onClick={() => {
            if (!busy) fileInputRef.current?.click();
          }}
          onKeyDown={(e) => {
            if ((e.key === 'Enter' || e.key === ' ') && !busy) {
              e.preventDefault();
              fileInputRef.current?.click();
            }
          }}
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
          className={`flex cursor-pointer flex-col items-center justify-center gap-3 rounded-[12px] border-2 border-dashed px-6 py-10 text-center transition-colors ${
            dragging
              ? 'border-[#2563EB] bg-[#EFF6FF]'
              : 'border-[#CBD5E1] bg-[#F8FAFC] hover:border-[#94A3B8]'
          }`}
        >
          <span className="inline-flex h-12 w-12 items-center justify-center rounded-full bg-[#EFF6FF] text-[#2563EB]">
            <UploadCloud className="h-6 w-6" />
          </span>

          <div>
            <div className="text-[17px] font-bold text-[#0F172A]">
              {batchProgress
                ? batchProgress
                : uploadingDataset
                  ? '正在解析上传的数据表...'
                  : analyzingPhoto
                    ? '正在识别病害照片并测算尺寸...'
                    : '拖入病害照片、整个文件夹，或检测数据表'}
            </div>
            <p className="mt-1 text-[14px] text-[#475569]">
              支持单图、批量多图、直接拖入文件夹（JPG / PNG）与 CSV / Excel 表格，无需提前填写参数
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
              onClick={(e) => {
                e.stopPropagation();
                fileInputRef.current?.click();
              }}
            >
              <span>选择本地文件</span>
            </Button>
            <Button
              variant="secondary"
              size="sm"
              disabled={busy}
              onClick={(e) => {
                e.stopPropagation();
                folderInputRef.current?.click();
              }}
            >
              <FolderOpen className="h-4 w-4" />
              <span>选择文件夹</span>
            </Button>
          </div>
        </div>

        {dropError && (
          <p className="mt-3 text-[14px] font-semibold text-[#DC2626]">{dropError}</p>
        )}

        {/* 当前已就绪的输入状态条（纯照片与基准算例彻底隔离，绝不混入旧病害） */}
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-[10px] border border-[#E2E8F0] bg-[#F8FAFC] px-4 py-3">
          <div className="flex flex-wrap items-center gap-3 text-[14px]">
            {isPhotoOnlyMode ? (
              visionItems.length > 0 ? (
                <span className="inline-flex items-center gap-1.5 font-bold text-[#1D4ED8]">
                  <ImageIcon className="h-4 w-4" />
                  <span>已上传 {visionItems.length} 张现场照片（仅依据所传照片独立定级，不含其他旧病害）</span>
                </span>
              ) : (
                <span className="text-[#475569]">
                  请先拖入病害照片或检测表格；上传后系统只针对你上传的内容做真实定级
                </span>
              )
            ) : (
              <>
                <span className="inline-flex items-center gap-1.5 font-bold text-[#0F172A]">
                  <FileSpreadsheet className="h-4 w-4 text-[#2563EB]" />
                  <span>
                    {currentDataset?.name}（第 {ringMin}~{ringMax} 环 · 共 {ringCount} 环）
                  </span>
                </span>
                {visionItems.length > 0 && (
                  <span className="inline-flex items-center gap-1.5 font-semibold text-[#1D4ED8]">
                    <ImageIcon className="h-4 w-4" />
                    <span>另附 {visionItems.length} 张现场照片</span>
                  </span>
                )}
              </>
            )}
          </div>

          <Button
            variant="primary"
            size="lg"
            disabled={!canStart}
            onClick={onStartRun}
          >
            <Play className="h-4 w-4" strokeWidth={2.2} />
            <span>
              {isPhotoOnlyMode
                ? visionItems.length > 0
                  ? `开始诊断（评估 ${visionItems.length} 张照片）`
                  : '请先上传照片或数据表'
                : '开始诊断当前数据'}
            </span>
          </Button>
        </div>

        {/* 已上传照片列表（仅上传了图片时出现） */}
        {visionItems.length > 0 && (
          <div className="mt-4 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[14px] font-bold text-[#0F172A]">
                已附现场照片（{visionItems.length} 张）
              </span>
              <button
                type="button"
                onClick={onClearPhotos}
                className="press-btn inline-flex items-center gap-1 rounded-[6px] px-2 py-1 text-[13px] font-semibold text-[#DC2626] hover:bg-[#FEF2F2]"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>清空全部</span>
              </button>
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {visionItems.map((it) => (
                <div
                  key={it.photo_id}
                  className="flex items-center justify-between gap-3 rounded-[10px] border border-[#E2E8F0] bg-white p-2.5"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <img
                      src={it.annotated_url || it.raw_url}
                      alt={`第 ${it.ring_id} 环病害照片缩略图`}
                      className="h-12 w-16 shrink-0 rounded-[6px] border border-[#CBD5E1] bg-[#131B29] object-cover"
                    />
                    <div className="min-w-0">
                      <div className="truncate text-[14px] font-bold text-[#0F172A]">
                        {DEFECT_TYPE_LABELS[it.defect_type] || it.defect_type} · 第 {it.ring_id} 环
                      </div>
                      <div className="text-[13px] text-[#475569]">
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
                    className="press-btn inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[6px] text-[#64748B] hover:bg-[#FEF2F2] hover:text-[#DC2626]"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* 标准算例单独体验区（与用户上传照片严格分离） */}
        <div className="mt-5 flex flex-wrap items-center gap-2.5 border-t border-[#E2E8F0] pt-4">
          <span className="inline-flex items-center gap-1.5 text-[13.5px] font-semibold text-[#475569]">
            <Sparkles className="h-4 w-4 text-[#2563EB]" />
            <span>或运行权威基准算例：</span>
          </span>
          <Button size="sm" variant="secondary" disabled={busy} onClick={() => onRunBenchmark('case1_cecs81')}>
            <span>国标 81 环官方表 2 验算</span>
          </Button>
          <Button size="sm" variant="secondary" disabled={busy} onClick={() => onRunBenchmark('case2_shanghai582')}>
            <span>上海地铁 582 环实测验算</span>
          </Button>
        </div>
      </section>

      {/* 3. 下方一行 4 个智能体分工预览 */}
      <section aria-label="多智能体协作分工" className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {agentPreviewSteps.map((s) => (
          <div
            key={s.num}
            className="flex items-start gap-2.5 rounded-[12px] border border-[#E2E8F0] bg-white px-4 py-3.5"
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
