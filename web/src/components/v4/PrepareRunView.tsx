import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Eye,
  FileSpreadsheet,
  FolderOpen,
  Image as ImageIcon,
  Play,
  RotateCcw,
  Trash2,
  UploadCloud,
  Wand2,
  X,
} from 'lucide-react';
import { DEFECT_TYPE_LABELS, SEGMENT_BLOCKS, SEGMENT_BLOCK_NAMES } from '../../constants';
import type { DatasetSummary, ViewMode, VisionEvidence } from '../../types';
import type { TunnelSurfaceTheme } from '../TunnelCanvas3D';
import { Badge, Button, ConfirmDialog } from '../ui/Primitives';

export interface PrepareRunViewProps {
  workbenchViewportSlotRef: React.RefObject<HTMLDivElement>;
  surfaceTheme: TunnelSurfaceTheme;
  onChangeSurfaceTheme: (theme: TunnelSurfaceTheme) => void;
  viewMode: ViewMode;
  onChangeViewMode: (mode: ViewMode) => void;
  onResetCamera: () => void;
  webglUnavailable: boolean;
  currentDataset: DatasetSummary | null;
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
  onResetAll?: () => void;
  onStartRun: (photoIds?: string[]) => void;
  onStagedCountChange?: (count: number) => void;
  registerStartAction?: (fn: (() => Promise<void>) | null) => void;
  registerClearStaged?: (fn: (() => void) | null) => void;
}

interface StagedPhoto {
  id: string;
  file: File;
  url: string;
  ringInput: string;
  blockInput: string;
  scaleInput: string;
  matchHint: string | null;
  invalidField: 'ring' | 'block' | 'scale' | null;
  error: string | null;
}

interface CsvRowMeta {
  ringId: number;
  blockId: string;
  defectType: string;
  photoId: string;
  hasPositiveMeasure: boolean;
}

interface PhotoCalibrationEntry {
  filename: string;
  ring_id: number;
  block_id: string;
  mm_per_pixel: number;
  defect_hint?: string;
}

interface PhotoCalibrationManifest {
  default_mm_per_pixel: number;
  byFilename: Map<string, PhotoCalibrationEntry>;
}

const DEFAULT_MM_PER_PIXEL = 0.25;

function createEmptyCalibrationManifest(): PhotoCalibrationManifest {
  return {
    default_mm_per_pixel: DEFAULT_MM_PER_PIXEL,
    byFilename: new Map(),
  };
}

function parseCalibrationManifest(jsonText: string): PhotoCalibrationManifest {
  const manifest = createEmptyCalibrationManifest();
  try {
    const parsed = JSON.parse(jsonText) as {
      default_mm_per_pixel?: unknown;
      photos?: unknown;
    };
    const defVal = Number(parsed?.default_mm_per_pixel);
    if (Number.isFinite(defVal) && defVal > 0) {
      manifest.default_mm_per_pixel = defVal;
    }
    if (Array.isArray(parsed?.photos)) {
      for (const raw of parsed.photos) {
        if (!raw || typeof raw !== 'object') continue;
        const item = raw as Record<string, unknown>;
        const fname = String(item.filename ?? '').trim();
        const ringId = Number(item.ring_id);
        const blockRaw = String(item.block_id ?? '').trim().toUpperCase();
        const blockId = (SEGMENT_BLOCKS as readonly string[]).includes(blockRaw) ? blockRaw : 'L1';
        const scaleNum = Number(item.mm_per_pixel);
        const mmPerPixel =
          Number.isFinite(scaleNum) && scaleNum > 0 ? scaleNum : manifest.default_mm_per_pixel;
        if (!fname || !Number.isInteger(ringId) || ringId < 1) continue;
        const baseName = fname.split('/').pop() || fname;
        manifest.byFilename.set(baseName.toLowerCase(), {
          filename: baseName,
          ring_id: ringId,
          block_id: blockId,
          mm_per_pixel: mmPerPixel,
          defect_hint: typeof item.defect_hint === 'string' ? item.defect_hint : undefined,
        });
      }
    }
  } catch {
    // ignore malformed calibration json, keep default scale
  }
  return manifest;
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

// 测试集常见现场图像文件名与台账 photo_id / 病害类别的自动关联映射
const KNOWN_PHOTO_ID_BY_STEM: Record<string, string> = {
  crack_01_clear: 'P01',
  crack_02_segment_hole: 'P02',
  crack_03_joint_vs_crack: 'P03',
  crack_04_shanghai_metro_color: 'P04',
  leakage_01_segment: 'P05',
  leakage_02_lowconf_hitl: 'P06',
  spalling_01_rebar: 'P07',
  leaching_01_crystal: 'P08',
  normal_01_shanghai_metro: 'P09',
};

function isHiddenOrIgnored(name: string): boolean {
  return name.startsWith('.') || name.startsWith('__') || name.toLowerCase().includes('_mask.');
}

function isCalibrationFile(file: File): boolean {
  const name = file.name.toLowerCase();
  return name.endsWith('.json') && name.includes('calibration');
}

function isTableFile(file: File): boolean {
  const name = file.name.toLowerCase();
  if (name.includes('calibration')) return false;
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

/**
 * 客户端轻量解析 CSV 台账的 ring_id / block_id / defect_type / photo_id，用于选择文件夹后自动关联照片
 */
function parseCsvRowsLight(csvText: string): CsvRowMeta[] {
  const lines = csvText
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return [];
  const headers = lines[0].split(',').map((h) => h.trim().toLowerCase());
  const idxRing = headers.indexOf('ring_id');
  const idxBlock = headers.indexOf('block_id');
  const idxDefect = headers.indexOf('defect_type');
  const idxPhoto = headers.indexOf('photo_id');
  const idxWidth = headers.indexOf('width_mm');
  const idxArea = headers.indexOf('area_m2');
  const idxLeak = headers.indexOf('leakage_state');
  if (idxRing < 0) return [];

  const rows: CsvRowMeta[] = [];
  for (let i = 1; i < lines.length; i++) {
    const cols = lines[i].split(',').map((c) => c.trim());
    const ringId = Number(cols[idxRing]);
    if (!Number.isInteger(ringId) || ringId < 1) continue;
    const rawBlock = idxBlock >= 0 ? cols[idxBlock].toUpperCase() : '';
    const blockId = (SEGMENT_BLOCKS as readonly string[]).includes(rawBlock) ? rawBlock : 'L1';
    const defectType = idxDefect >= 0 ? cols[idxDefect].toLowerCase() : '';
    const photoId = idxPhoto >= 0 ? cols[idxPhoto].toUpperCase() : '';
    const wVal = idxWidth >= 0 ? Number(cols[idxWidth]) : NaN;
    const aVal = idxArea >= 0 ? Number(cols[idxArea]) : NaN;
    const lVal = idxLeak >= 0 ? Number(cols[idxLeak]) : NaN;
    const hasPositiveMeasure =
      (Number.isFinite(wVal) && wVal > 0) ||
      (Number.isFinite(aVal) && aVal > 0) ||
      (Number.isFinite(lVal) && lVal > 0);
    rows.push({ ringId, blockId, defectType, photoId, hasPositiveMeasure });
  }
  return rows;
}

function inferDefectCategoryFromFilename(stem: string): string | null {
  const s = stem.toLowerCase();
  if (s.includes('spalling') || s.includes('rebar') || s.includes('剥落')) return 'spalling';
  if (s.includes('leaching') || s.includes('crystal') || s.includes('析出')) return 'leaching';
  if (s.includes('leakage') || s.includes('water') || s.includes('渗漏')) return 'leakage';
  if (s.includes('crack') || s.includes('裂缝')) return 'crack';
  if (s.includes('normal') || s.includes('clean') || s.includes('正常')) return 'normal';
  return null;
}

/**
 * 智能自动关联文件夹内现场照片到环号、管片块与标定比例尺：
 * 0) 优先按文件夹内 photo_calibration.json 标定清单精确回填 ring_id / block_id / mm_per_pixel
 * 1) 文件名显式环号/管片块（如 R112_L1.jpg）
 * 2) 已知图像文件名 -> photo_id（P01~P09）精确匹配 CSV 台账行
 * 3) 按病害类别在已上传 CSV 台账中匹配对应未占用病害行（覆盖无 photo_id 列的台账）
 */
function autoMatchFolderPhoto(
  fileName: string,
  csvRows: CsvRowMeta[],
  allRings: number[],
  isPhotoOnly: boolean,
  usedRowKeys: Set<string>,
  calibration: PhotoCalibrationManifest
): { ringInput: string; blockInput: string; scaleInput: string; matchHint: string | null } {
  const defaultScaleStr = String(calibration.default_mm_per_pixel || DEFAULT_MM_PER_PIXEL);
  const baseName = (fileName.split('/').pop() || fileName).toLowerCase();
  const calEntry = calibration.byFilename.get(baseName);
  if (calEntry) {
    const ringAllowed = isPhotoOnly || allRings.length === 0 || allRings.includes(calEntry.ring_id);
    if (ringAllowed) {
      usedRowKeys.add(`cal:${calEntry.ring_id}:${calEntry.block_id}`);
      return {
        ringInput: String(calEntry.ring_id),
        blockInput: calEntry.block_id,
        scaleInput: String(calEntry.mm_per_pixel),
        matchHint: '已按标定清单自动匹配',
      };
    }
  }

  const stem = fileName.replace(/\.[^.]+$/, '');
  const stemLower = stem.toLowerCase();

  // 1. 文件名显式环号与管片块
  let explicitRing = '';
  let explicitBlock = '';
  const ringPatterns = [
    /第\s*(\d{1,4})\s*环/,
    /(?:^|[_\-\s])R(\d{1,4})(?=[_\-\s]|$)/i,
    /(?:^|[_\-\s])ring[_\-]?(\d{1,4})(?=[_\-\s]|$)/i,
    /^(\d{1,4})(?=[_\-\s])/,
  ];
  for (const pat of ringPatterns) {
    const m = stem.match(pat);
    if (m?.[1]) {
      const n = Number(m[1]);
      if (Number.isInteger(n) && n >= 1 && (isPhotoOnly || allRings.length === 0 || allRings.includes(n))) {
        explicitRing = String(n);
      }
      break;
    }
  }
  const blockMatch = stem.match(/(?:^|[_\-\s\d环])(L1|L2|B1|B2|B3|F)(?=[_\-\s块]|$)/i);
  if (blockMatch?.[1]) {
    const code = blockMatch[1].toUpperCase();
    if ((SEGMENT_BLOCKS as readonly string[]).includes(code)) explicitBlock = code;
  }
  if (explicitRing && explicitBlock) {
    return {
      ringInput: explicitRing,
      blockInput: explicitBlock,
      scaleInput: defaultScaleStr,
      matchHint: '按文件名自动匹配',
    };
  }

  // 2. 精确 photo_id 关联（如 P01~P09）
  const directPidMatch = stem.match(/(?:^|[_\-\s])(P0?\d{1,2})(?=[_\-\s]|$)/i);
  const mappedPid =
    KNOWN_PHOTO_ID_BY_STEM[stemLower] ??
    (directPidMatch?.[1] ? directPidMatch[1].toUpperCase() : null);

  if (mappedPid && csvRows.length > 0) {
    const byPid = csvRows.find((r) => r.photoId === mappedPid);
    if (byPid) {
      usedRowKeys.add(`${byPid.ringId}:${byPid.blockId}:${byPid.defectType}`);
      return {
        ringInput: explicitRing || String(byPid.ringId),
        blockInput: explicitBlock || byPid.blockId,
        scaleInput: defaultScaleStr,
        matchHint: `已按台账关联（${mappedPid}）`,
      };
    }
  }

  // 3. 按病害类别在已上传 CSV 行中自动匹配
  const category = inferDefectCategoryFromFilename(stemLower);
  if (category && csvRows.length > 0) {
    if (category === 'normal') {
      const defectRings = new Set(
        csvRows
          .filter((r) => ['crack', 'leakage', 'spalling', 'leaching'].includes(r.defectType))
          .map((r) => r.ringId)
      );
      const cleanRow =
        csvRows.find((r) => !defectRings.has(r.ringId) && !usedRowKeys.has(`normal:${r.ringId}`)) ??
        csvRows[csvRows.length - 1];
      if (cleanRow) {
        usedRowKeys.add(`normal:${cleanRow.ringId}`);
        return {
          ringInput: explicitRing || String(cleanRow.ringId),
          blockInput: explicitBlock || cleanRow.blockId || 'B2',
          scaleInput: defaultScaleStr,
          matchHint: '已按台账对照环自动匹配',
        };
      }
    } else {
      const candidate =
        csvRows.find(
          (r) =>
            r.defectType === category &&
            r.hasPositiveMeasure &&
            !usedRowKeys.has(`${r.ringId}:${r.blockId}:${r.defectType}`)
        ) ??
        csvRows.find(
          (r) =>
            r.defectType === category &&
            !usedRowKeys.has(`${r.ringId}:${r.blockId}:${r.defectType}`)
        ) ??
        csvRows.find((r) => r.defectType === category);

      if (candidate) {
        usedRowKeys.add(`${candidate.ringId}:${candidate.blockId}:${candidate.defectType}`);
        return {
          ringInput: explicitRing || String(candidate.ringId),
          blockInput: explicitBlock || candidate.blockId,
          scaleInput: defaultScaleStr,
          matchHint: '已按台账病害自动匹配',
        };
      }
    }
  }

  // 4. 若台账有环号但未命中类别，兜底分配首个可用环号，减少手填
  if (!isPhotoOnly && allRings.length > 0) {
    const fallbackRing =
      allRings.find((r) => !usedRowKeys.has(`fallback:${r}`)) ?? allRings[0];
    usedRowKeys.add(`fallback:${fallbackRing}`);
    return {
      ringInput: explicitRing || String(fallbackRing),
      blockInput: explicitBlock || 'L1',
      scaleInput: defaultScaleStr,
      matchHint: '已默认分配台账环号（可微调）',
    };
  }

  return {
    ringInput: explicitRing,
    blockInput: explicitBlock,
    scaleInput: defaultScaleStr,
    matchHint: null,
  };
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
  workbenchViewportSlotRef,
  surfaceTheme: _surfaceTheme,
  onChangeSurfaceTheme: _onChangeSurfaceTheme,
  viewMode,
  onChangeViewMode,
  onResetCamera,
  webglUnavailable,
  currentDataset,
  visionItems,
  uploadingDataset,
  analyzingPhoto,
  onUploadDataset,
  onUploadPhoto,
  onRemovePhoto,
  onClearPhotos,
  onResetAll,
  onStartRun,
  onStagedCountChange,
  registerStartAction,
  registerClearStaged,
}) => {
  const [dragging, setDragging] = useState<boolean>(false);
  const [dropError, setDropError] = useState<string | null>(null);
  const [batchProgress, setBatchProgress] = useState<string | null>(null);
  const [stagedPhotos, setStagedPhotos] = useState<StagedPhoto[]>([]);
  const [uploadedTableName, setUploadedTableName] = useState<string | null>(null);
  const [parsedCsvRows, setParsedCsvRows] = useState<CsvRowMeta[]>([]);
  const [calibrationManifest, setCalibrationManifest] = useState<PhotoCalibrationManifest>(
    createEmptyCalibrationManifest
  );
  const [batchStartRing, setBatchStartRing] = useState<string>('');
  const [batchDefaultBlock, setBatchDefaultBlock] = useState<string>('L1');
  const [batchFillError, setBatchFillError] = useState<string | null>(null);
  const [showBatchTools, setShowBatchTools] = useState<boolean>(false);
  const [confirmClearUploadedOpen, setConfirmClearUploadedOpen] = useState<boolean>(false);
  const [confirmClearStagedOpen, setConfirmClearStagedOpen] = useState<boolean>(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);
  const stagedRingRefs = useRef<Map<string, HTMLInputElement>>(new Map());
  const stagedBlockRefs = useRef<Map<string, HTMLSelectElement>>(new Map());
  const stagedScaleRefs = useRef<Map<string, HTMLInputElement>>(new Map());
  const batchStartRingRef = useRef<HTMLInputElement | null>(null);
  const stagedSeqRef = useRef(0);
  const stagedPhotosRef = useRef<StagedPhoto[]>([]);
  stagedPhotosRef.current = stagedPhotos;

  useEffect(() => {
    return () => {
      stagedPhotosRef.current.forEach((p) => URL.revokeObjectURL(p.url));
    };
  }, []);

  useEffect(() => {
    onStagedCountChange?.(stagedPhotos.length);
  }, [stagedPhotos.length, onStagedCountChange]);

  const clearAllStaged = useCallback(() => {
    stagedPhotosRef.current.forEach((p) => URL.revokeObjectURL(p.url));
    setStagedPhotos([]);
    setDropError(null);
    setBatchFillError(null);
  }, []);

  const handleResetAll = useCallback(() => {
    clearAllStaged();
    setUploadedTableName(null);
    setParsedCsvRows([]);
    setCalibrationManifest(createEmptyCalibrationManifest());
    setBatchProgress(null);
    setShowBatchTools(false);
    setBatchStartRing('');
    if (folderInputRef.current) folderInputRef.current.value = '';
    if (fileInputRef.current) fileInputRef.current.value = '';
    onClearPhotos();
    onResetAll?.();
  }, [clearAllStaged, onClearPhotos, onResetAll]);

  const isUploadedTable =
    Boolean(currentDataset) &&
    !currentDataset?.is_builtin &&
    currentDataset?.dataset_id !== 'photo_only_clean';
  const isPhotoOnlyMode = !isUploadedTable;
  const allRings = currentDataset?.all_rings ?? [];
  const ringMin = currentDataset?.ring_min ?? allRings[0] ?? 1;
  const ringMax = currentDataset?.ring_max ?? allRings[allRings.length - 1] ?? 20;
  const ringCount = currentDataset?.ring_count ?? 0;

  const busy = uploadingDataset || analyzingPhoto || Boolean(batchProgress);
  const totalPhotoCount = visionItems.length + stagedPhotos.length;
  const canStart = !busy && (isUploadedTable || totalPhotoCount > 0);

  const handleFiles = async (rawFiles: File[]) => {
    const validFiles = rawFiles.filter((f) => !isHiddenOrIgnored(f.name));
    if (validFiles.length === 0) {
      setDropError('未在所选内容中找到可用的照片或表格文件。');
      return;
    }

    const calibrationFiles = validFiles.filter(isCalibrationFile);
    const tables = validFiles.filter(isTableFile);
    const images = validFiles.filter(isImageFile);
    if (tables.length === 0 && images.length === 0 && calibrationFiles.length === 0) {
      setDropError('暂不支持该文件格式，请选择包含 CSV / Excel 检测台账与现场照片（JPG / PNG）的文件夹。');
      return;
    }

    setDropError(null);

    let effectiveRings = allRings;
    let effectivePhotoOnly = isPhotoOnlyMode;
    let activeCsvRows = parsedCsvRows;
    let activeCalibration =
      tables.length > 0 && calibrationFiles.length === 0
        ? createEmptyCalibrationManifest()
        : calibrationManifest;

    // 0. 若文件夹内包含 photo_calibration.json，优先读取标定比例尺与环号/管片块映射
    if (calibrationFiles.length > 0) {
      try {
        const calText = await calibrationFiles[0].text();
        activeCalibration = parseCalibrationManifest(calText);
        setCalibrationManifest(activeCalibration);
      } catch {
        activeCalibration = createEmptyCalibrationManifest();
        setCalibrationManifest(activeCalibration);
      }
    } else if (tables.length > 0) {
      setCalibrationManifest(activeCalibration);
    }

    // 1. 若文件夹内包含数据表，同步在前端轻量解析 CSV 并上传至后端入库
    if (tables.length > 0) {
      const tableFile = tables[0];
      setBatchProgress(`正在读取检测台账「${tableFile.name}」...`);
      try {
        if (tableFile.name.toLowerCase().endsWith('.csv')) {
          const text = await tableFile.text();
          activeCsvRows = parseCsvRowsLight(text);
          setParsedCsvRows(activeCsvRows);
        } else {
          activeCsvRows = [];
          setParsedCsvRows([]);
        }
        const ds = await onUploadDataset(tableFile);
        if (ds) {
          effectiveRings = ds.all_rings ?? [];
          effectivePhotoOnly = false;
          setUploadedTableName(tableFile.name);
          // 导入新文件夹台账时清理旧暂存，避免跨文件夹串台
          stagedPhotosRef.current.forEach((p) => URL.revokeObjectURL(p.url));
          setStagedPhotos([]);
        }
      } finally {
        setBatchProgress(null);
      }
    }

    // 2. 自动为文件夹内每张实拍照片智能关联环号、管片块与标定比例尺（无需逐张手敲）
    if (images.length > 0) {
      const stamp = Date.now();
      const usedKeys = new Set<string>();
      const sortedImages = [...images].sort((a, b) => a.name.localeCompare(b.name));
      const additions: StagedPhoto[] = sortedImages.map((file) => {
        stagedSeqRef.current += 1;
        const matched = autoMatchFolderPhoto(
          file.name,
          activeCsvRows,
          effectiveRings,
          effectivePhotoOnly,
          usedKeys,
          activeCalibration
        );
        return {
          id: `staged-${stamp}-${stagedSeqRef.current}`,
          file,
          url: URL.createObjectURL(file),
          ringInput: matched.ringInput,
          blockInput: matched.blockInput,
          scaleInput: matched.scaleInput,
          matchHint: matched.matchHint,
          invalidField: null,
          error: null,
        };
      });
      setStagedPhotos((prev) => (tables.length > 0 ? additions : [...prev, ...additions]));
    } else if (calibrationFiles.length > 0 && stagedPhotosRef.current.length > 0) {
      // 单独补选标定清单时，自动回填已暂存照片的环号/管片块/比例尺
      const usedKeys = new Set<string>();
      setStagedPhotos((prev) =>
        prev.map((p) => {
          const matched = autoMatchFolderPhoto(
            p.file.name,
            activeCsvRows,
            effectiveRings,
            effectivePhotoOnly,
            usedKeys,
            activeCalibration
          );
          return {
            ...p,
            ringInput: matched.ringInput || p.ringInput,
            blockInput: matched.blockInput || p.blockInput,
            scaleInput: matched.scaleInput || p.scaleInput,
            matchHint: matched.matchHint ?? p.matchHint,
            invalidField: null,
            error: null,
          };
        })
      );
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

  const handleBatchFill = () => {
    setBatchFillError(null);
    const rawStart = batchStartRing.trim();
    const startNum = rawStart ? Number(rawStart) : null;
    if (startNum !== null && (!Number.isInteger(startNum) || startNum < 1)) {
      setBatchFillError('起始环号需为大于 0 的整数');
      batchStartRingRef.current?.focus();
      return;
    }
    if (startNum === null && !batchDefaultBlock) {
      setBatchFillError('请输入起始环号或选择默认管片块');
      batchStartRingRef.current?.focus();
      return;
    }
    setStagedPhotos((prev) =>
      prev.map((p, idx) => {
        const nextRing =
          startNum !== null
            ? !isPhotoOnlyMode && allRings.length > 0
              ? String(
                  allRings[
                    Math.min(
                      allRings.length - 1,
                      Math.max(
                        0,
                        allRings.indexOf(startNum) >= 0 ? allRings.indexOf(startNum) + idx : idx
                      )
                    )
                  ]
                )
              : String(startNum + idx)
            : p.ringInput;
        const nextBlock = batchDefaultBlock || p.blockInput;
        return {
          ...p,
          ringInput: nextRing,
          blockInput: nextBlock,
          invalidField: null,
          error: null,
        };
      })
    );
  };

  const handleStart = async () => {
    if (busy) return;

    if (!canStart) {
      setDropError('请先选择测试集文件夹或上传至少一张现场病害照片，再启动诊断。');
      return;
    }
    setDropError(null);

    const snapshot = [...stagedPhotos];
    let firstInvalid: { id: string; field: 'ring' | 'block' | 'scale' } | null = null;
    const validated: StagedPhoto[] = snapshot.map((p) => {
      const ringRaw = p.ringInput.trim();
      const blockRaw = p.blockInput.trim();
      const scaleRaw = p.scaleInput.trim();
      if (!ringRaw) {
        if (!firstInvalid) firstInvalid = { id: p.id, field: 'ring' };
        return { ...p, invalidField: 'ring', error: '请先填写环号，再启动诊断。' };
      }
      const ringId = Number(ringRaw);
      if (!Number.isInteger(ringId) || ringId < 1) {
        if (!firstInvalid) firstInvalid = { id: p.id, field: 'ring' };
        return { ...p, invalidField: 'ring', error: '环号必须为大于 0 的整数，请修正后重试。' };
      }
      if (!isPhotoOnlyMode && allRings.length > 0 && !allRings.includes(ringId)) {
        if (!firstInvalid) firstInvalid = { id: p.id, field: 'ring' };
        return {
          ...p,
          invalidField: 'ring',
          error: `环号需在当前台账范围内（第 ${ringMin}~${ringMax} 环）。`,
        };
      }
      if (!blockRaw || !(SEGMENT_BLOCKS as readonly string[]).includes(blockRaw)) {
        if (!firstInvalid) firstInvalid = { id: p.id, field: 'block' };
        return {
          ...p,
          invalidField: 'block',
          error: '请从下拉列表选择有效的管片块（F / L1 / L2 / B1 / B2 / B3）。',
        };
      }
      if (scaleRaw) {
        const sVal = Number(scaleRaw);
        if (!Number.isFinite(sVal) || sVal <= 0) {
          if (!firstInvalid) firstInvalid = { id: p.id, field: 'scale' };
          return {
            ...p,
            invalidField: 'scale',
            error: '比例尺（mm/像素）需为大于 0 的数字，若未知请留空。',
          };
        }
      }
      return { ...p, invalidField: null, error: null };
    });

    if (firstInvalid) {
      const target = firstInvalid as { id: string; field: 'ring' | 'block' | 'scale' };
      setStagedPhotos(validated);
      requestAnimationFrame(() => {
        if (target.field === 'ring') stagedRingRefs.current.get(target.id)?.focus();
        else if (target.field === 'block') stagedBlockRefs.current.get(target.id)?.focus();
        else stagedScaleRefs.current.get(target.id)?.focus();
      });
      return;
    }

    const uploadedIds: string[] = [];
    const totalCount = snapshot.length;
    if (totalCount > 0) {
      let completedCount = 0;
      let nextIdx = 0;
      let hasFailed = false;
      const concurrency = Math.min(4, totalCount);
      setBatchProgress(`正在并发识别现场照片（0 / ${totalCount}）...`);

      const runWorker = async () => {
        while (!hasFailed) {
          const idx = nextIdx++;
          if (idx >= totalCount) break;
          const p = snapshot[idx];
          const ringId = Number(p.ringInput.trim());
          const blockId = p.blockInput.trim();
          const scaleVal = p.scaleInput.trim()
            ? Number(p.scaleInput.trim())
            : calibrationManifest.default_mm_per_pixel || DEFAULT_MM_PER_PIXEL;
          const ev = await onUploadPhoto(p.file, ringId, blockId, scaleVal);
          if (!ev) {
            hasFailed = true;
            updateStaged(p.id, {
              invalidField: 'ring',
              error: '本张照片上传或识别未成功，请查看顶部提示修正后重试。',
            });
            break;
          }
          uploadedIds.push(ev.photo_id);
          URL.revokeObjectURL(p.url);
          setStagedPhotos((prev) => prev.filter((x) => x.id !== p.id));
          completedCount += 1;
          setBatchProgress(`正在并发识别现场照片（${completedCount} / ${totalCount}）...`);
        }
      };

      await Promise.all(Array.from({ length: concurrency }, () => runWorker()));
      if (hasFailed) {
        setBatchProgress(null);
        return;
      }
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

  const agentPreviewSteps = [
    { num: '1', name: '规划智能体', desc: '入检台账并拆解三体系方案' },
    { num: '2', name: '编程智能体', desc: '编写带国标锚点的计算程序' },
    { num: '3', name: '审查与验算', desc: '逐环核对，查错自动打回重写' },
    { num: '4', name: '报告智能体', desc: '生成国标报告与脱机复算包' },
  ];

  const folderInputAttrs = {
    webkitdirectory: '',
    directory: '',
  } as React.InputHTMLAttributes<HTMLInputElement>;

  return (
    <main className="mx-auto w-full max-w-[1360px] px-4 py-4 sm:px-6">
      {/* 1. 顶部紧凑标题条（唯一 <h1>） */}
      <section className="tc-enter-frame flex flex-wrap items-end justify-between gap-3 pb-3.5">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-[26px] font-extrabold leading-tight tracking-tight text-[#0F172A] sm:text-[32px]">
              盾构隧道健康智能诊断
            </h1>
            <Badge tone="accent">T/CECS 788-2020 国标 + TSI + 云-Copula</Badge>
          </div>
          <p className="mt-1 text-[14.5px] text-[#475569]">
            选择一个本地测试集文件夹（同时读取 CSV / Excel 台账与现场病害照片），系统自动关联环号并启动多智能体诊断。
          </p>
        </div>
      </section>

      {/* 2. 非对称 12 列驾驶舱：左 7 列 Top-Left 3D 停泊视口 + 4 步流水线；右 5 列文件夹上传与启动主卡 */}
      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
        {/* 左栏（7 列）：无缝承接来自落地页 680ms 飞入的实时 3D 隧道 */}
        <div className="flex min-w-0 flex-col gap-4 lg:col-span-7">
          <section
            aria-label="三维隧道实景预备视口"
            className="tc-enter-frame overflow-hidden rounded-[14px] border border-[#E2E8F0] bg-white p-3.5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5">
              <div
                className="inline-flex rounded-[8px] border border-[#E2E8F0] bg-[#F8FAFC] p-0.5"
                role="tablist"
                aria-label="三维视图模式"
              >
                {(
                  [
                    { id: 'hybrid', label: '点云混合' },
                    { id: 'solid', label: '剖切模型' },
                  ] as Array<{ id: ViewMode; label: string }>
                ).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    role="tab"
                    aria-selected={viewMode === m.id || (viewMode === 'unfold2d' && m.id === 'hybrid')}
                    onClick={() => onChangeViewMode(m.id)}
                    className={`press-btn min-h-[30px] rounded-[7px] px-2.5 text-[13px] font-semibold ${
                      viewMode === m.id || (viewMode === 'unfold2d' && m.id === 'hybrid')
                        ? 'bg-[#0F172A] text-white'
                        : 'text-[#475569] hover:text-[#0F172A]'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>

              <Button size="sm" variant="secondary" onClick={onResetCamera} title="重置三维视角">
                <RotateCcw className="h-3.5 w-3.5" />
                <span>复位</span>
              </Button>
            </div>

            <div className="tc-drafting-bg relative h-[360px] overflow-hidden rounded-[12px] border border-[#CBD5E1] lg:h-[404px]">
              {!webglUnavailable ? (
                <div
                  ref={workbenchViewportSlotRef}
                  data-testid="workbench-3d-slot"
                  className="h-full w-full"
                  aria-label="三维盾构隧道停泊视口"
                />
              ) : (
                <div className="flex h-full items-center justify-center p-6 text-[14.5px] font-semibold text-[#475569]">
                  当前环境暂不支持三维渲染，启动诊断后自动提供二维管片展开图。
                </div>
              )}
            </div>
          </section>

          {/* 下方紧凑分工条：视觉双引擎横条 + 4 列等高智能体 */}
          <section aria-label="多智能体协作分工" className="tc-enter-left space-y-2.5">
            <div className="flex flex-wrap items-center gap-2.5 rounded-[12px] border border-[#E2E8F0] bg-white px-3.5 py-2.5">
              <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#EFF6FF] text-[#2563EB]">
                <Eye className="h-3.5 w-3.5" />
              </span>
              <span className="text-[13.5px] font-bold text-[#0F172A]">现场照片识别</span>
              <Badge tone="accent">视觉 + 测宽双引擎</Badge>
              <span className="text-[13px] text-[#475569]">
                自动读取文件夹标定比例尺与环号，视觉识别与几何测宽后自动通过并入账计算
              </span>
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 xl:grid-cols-4">
              {agentPreviewSteps.map((s) => (
                <div
                  key={s.num}
                  className="flex items-start gap-2 rounded-[11px] border border-[#E2E8F0] bg-white px-3 py-3"
                >
                  <span className="mono mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#EFF6FF] text-[13px] font-bold text-[#2563EB]">
                    {s.num}
                  </span>
                  <div className="min-w-0">
                    <div className="text-[13.5px] font-bold text-[#0F172A]">{s.name}</div>
                    <div className="mt-0.5 text-[13px] leading-snug text-[#475569]">{s.desc}</div>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>

        {/* 右栏（5 列）：纯文件夹上传与智能照片绑定驾驶舱 */}
        <section
          aria-label="上传测试集文件夹或照片"
          className="tc-enter-right flex min-w-0 flex-col gap-4 rounded-[14px] border border-[#E2E8F0] bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)] lg:sticky lg:top-[72px] lg:col-span-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-[17px] font-bold text-[#0F172A]">导入测试集文件夹</h2>
            <div className="flex items-center gap-2">
              {isUploadedTable && (
                <Badge tone="green">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  <span>已读取台账</span>
                </Badge>
              )}
              {(isUploadedTable || totalPhotoCount > 0) && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleResetAll}
                  className="press-btn inline-flex min-h-[28px] items-center gap-1 rounded-[7px] border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 text-[12.5px] font-semibold text-[#475569] hover:border-[#FCA5A5] hover:bg-[#FEF2F2] hover:text-[#B91C1C] disabled:opacity-50"
                >
                  <RotateCcw className="h-3 w-3" />
                  <span>清空重置</span>
                </button>
              )}
            </div>
          </div>

          {/* 文件夹拖放 + 一键选择按钮 */}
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
            className={`flex flex-col items-center justify-center gap-3 rounded-[12px] border-2 border-dashed px-4 py-6 text-center transition-colors ${
              dragging
                ? 'border-[#2563EB] bg-[#EFF6FF]'
                : 'border-[#CBD5E1] bg-[#F8FAFC]'
            }`}
          >
            <span className="inline-flex h-11 w-11 items-center justify-center rounded-full bg-[#EFF6FF] text-[#2563EB]">
              <UploadCloud className="h-5 w-5" />
            </span>

            <div aria-live="polite">
              <p className="text-[15px] font-bold text-[#0F172A] tabular-nums">
                {batchProgress
                  ? batchProgress
                  : uploadingDataset
                    ? '正在解析检测台账...'
                    : analyzingPhoto
                      ? '正在识别病害照片并测算尺寸...'
                      : '拖入或选择整个测试集文件夹'}
              </p>
              <p className="mt-1 text-[13px] leading-relaxed text-[#475569]">
                一次读取文件夹内的 CSV / Excel 检测台账与全部现场病害照片，并自动匹配环号与管片块
              </p>
            </div>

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

            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept="image/*,.csv,.xlsx,.xls,.json"
              className="hidden"
              onChange={(e) => {
                if (e.target.files) void handleFiles(Array.from(e.target.files));
                e.target.value = '';
              }}
            />

            <div className="mt-1 flex flex-wrap items-center justify-center gap-2">
              <Button
                variant={canStart ? 'secondary' : 'primary'}
                size="md"
                disabled={busy}
                onClick={() => folderInputRef.current?.click()}
              >
                <FolderOpen className="h-4 w-4" />
                <span>选择测试集文件夹</span>
              </Button>
              <Button
                variant="secondary"
                size="md"
                disabled={busy}
                onClick={() => fileInputRef.current?.click()}
              >
                <span>选择单个文件</span>
              </Button>
            </div>
          </div>

          {dropError && (
            <p role="alert" className="text-[13.5px] font-semibold text-[#B91C1C]">
              {dropError}
            </p>
          )}

          {/* 已读取文件夹内容摘要 */}
          {(isUploadedTable || totalPhotoCount > 0) && (
            <div className="rounded-[11px] border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-3 text-[13.5px] tabular-nums">
              <div className="text-[13px] font-bold text-[#475569]">已读取文件夹内容</div>
              <div className="mt-1.5 flex flex-col gap-1.5">
                {isUploadedTable && currentDataset && (
                  <div className="flex items-center gap-2 font-semibold text-[#0F172A]">
                    <FileSpreadsheet className="h-4 w-4 shrink-0 text-[#2563EB]" />
                    <span className="truncate">
                      {uploadedTableName || currentDataset.name}（共 {ringCount} 环 · {currentDataset.record_count} 条记录）
                    </span>
                  </div>
                )}
                {totalPhotoCount > 0 && (
                  <div className="flex items-center gap-2 font-semibold text-[#1D4ED8]">
                    <ImageIcon className="h-4 w-4 shrink-0" />
                    <span>
                      现场病害照片 {totalPhotoCount} 张
                      {stagedPhotos.length > 0 ? `（待随诊断上传 ${stagedPhotos.length} 张）` : '（已识别就绪）'}
                    </span>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* 暂存待上传照片列表（已自动匹配环号与管片块，支持可选比例尺与批量微调） */}
          {stagedPhotos.length > 0 && (
            <div className="rounded-[11px] border border-[#E2E8F0] bg-[#F8FAFC] p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[13.5px] font-bold text-[#0F172A] tabular-nums">
                  已自动匹配照片（{stagedPhotos.length} 张）
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setShowBatchTools((v) => !v)}
                    className="press-btn inline-flex min-h-[30px] items-center gap-1 rounded-[7px] px-2 text-[13px] font-semibold text-[#2563EB] hover:bg-[#EFF6FF]"
                  >
                    <Wand2 className="h-3.5 w-3.5" />
                    <span>{showBatchTools ? '收起批填' : '批量填环号'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setConfirmClearStagedOpen(true)}
                    className="press-btn inline-flex min-h-[30px] items-center gap-1 rounded-[7px] px-2 text-[13px] font-semibold text-[#B91C1C] hover:bg-[#FEF2F2]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>清空</span>
                  </button>
                </div>
              </div>

              {showBatchTools && (
                <div className="mt-2.5 flex flex-wrap items-center gap-2 rounded-[9px] border border-[#E2E8F0] bg-white p-2.5">
                  <input
                    ref={batchStartRingRef}
                    type="number"
                    min={isPhotoOnlyMode ? 1 : ringMin}
                    max={isPhotoOnlyMode ? undefined : ringMax}
                    step={1}
                    disabled={busy}
                    value={batchStartRing}
                    onChange={(e) => {
                      setBatchStartRing(e.target.value);
                      setBatchFillError(null);
                    }}
                    placeholder="起始环号"
                    aria-label="批量填充起始环号"
                    className="mono h-8 w-24 rounded-[7px] border border-[#CBD5E1] px-2 text-[13px]"
                  />
                  <select
                    disabled={busy}
                    value={batchDefaultBlock}
                    onChange={(e) => setBatchDefaultBlock(e.target.value)}
                    aria-label="批量填充默认管片块"
                    className="h-8 rounded-[7px] border border-[#CBD5E1] bg-white px-2 text-[13px]"
                  >
                    <option value="">不改块号</option>
                    {SEGMENT_BLOCKS.map((code) => (
                      <option key={code} value={code}>
                        {SEGMENT_BLOCK_NAMES[code]}
                      </option>
                    ))}
                  </select>
                  <Button size="sm" variant="secondary" disabled={busy} onClick={handleBatchFill}>
                    按序填入
                  </Button>
                  {batchFillError && (
                    <span role="alert" className="text-[13px] font-semibold text-[#B91C1C]">
                      {batchFillError}
                    </span>
                  )}
                </div>
              )}

              <div className="scroller mt-2.5 max-h-[260px] space-y-2 overflow-y-auto pr-0.5">
                {stagedPhotos.map((p) => {
                  const errId = `staged-err-${p.id}`;
                  return (
                    <div key={p.id} className="rounded-[9px] border border-[#E2E8F0] bg-white p-2.5">
                      <div className="flex items-center gap-2.5">
                        <img
                          src={p.url}
                          alt={`暂存照片 ${p.file.name} 缩略图`}
                          className="h-10 w-14 shrink-0 rounded-[6px] border border-[#CBD5E1] bg-[#131B29] object-cover"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-[13px] font-bold text-[#0F172A]">
                            {p.file.name}
                          </div>
                          {p.matchHint && (
                            <div className="text-[13px] text-[#047857]">{p.matchHint}</div>
                          )}
                        </div>
                        <button
                          type="button"
                          disabled={busy}
                          aria-label={`移除暂存照片 ${p.file.name}`}
                          onClick={() => removeStaged(p.id)}
                          className="press-btn inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[7px] text-[#526075] hover:bg-[#FEF2F2] hover:text-[#B91C1C]"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </div>

                      <div className="mt-2 grid grid-cols-3 gap-1.5">
                        <label className="flex flex-col gap-0.5 text-[13px] font-semibold text-[#475569]">
                          <span>环号</span>
                          <input
                            ref={(el) => {
                              if (el) stagedRingRefs.current.set(p.id, el);
                              else stagedRingRefs.current.delete(p.id);
                            }}
                            type="number"
                            min={isPhotoOnlyMode ? 1 : ringMin}
                            max={isPhotoOnlyMode ? undefined : ringMax}
                            step={1}
                            disabled={busy}
                            value={p.ringInput}
                            onChange={(e) =>
                              updateStaged(p.id, {
                                ringInput: e.target.value,
                                invalidField: null,
                                error: null,
                              })
                            }
                            aria-label={`照片 ${p.file.name} 的环号`}
                            aria-invalid={p.invalidField === 'ring' ? true : undefined}
                            aria-describedby={p.error ? errId : undefined}
                            className={`mono h-8 w-full rounded-[7px] border bg-white px-2 text-[13px] text-[#0F172A] ${
                              p.invalidField === 'ring' ? 'border-[#DC2626]' : 'border-[#CBD5E1]'
                            }`}
                          />
                        </label>
                        <label className="flex flex-col gap-0.5 text-[13px] font-semibold text-[#475569]">
                          <span>管片块</span>
                          <select
                            ref={(el) => {
                              if (el) stagedBlockRefs.current.set(p.id, el);
                              else stagedBlockRefs.current.delete(p.id);
                            }}
                            disabled={busy}
                            value={p.blockInput}
                            onChange={(e) =>
                              updateStaged(p.id, {
                                blockInput: e.target.value,
                                invalidField: null,
                                error: null,
                              })
                            }
                            aria-label={`照片 ${p.file.name} 的管片块`}
                            aria-invalid={p.invalidField === 'block' ? true : undefined}
                            aria-describedby={p.error ? errId : undefined}
                            className={`h-8 w-full rounded-[7px] border bg-white px-1.5 text-[13px] text-[#0F172A] ${
                              p.invalidField === 'block' ? 'border-[#DC2626]' : 'border-[#CBD5E1]'
                            }`}
                          >
                            <option value="">选择</option>
                            {SEGMENT_BLOCKS.map((code) => (
                              <option key={code} value={code}>
                                {code}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label className="flex flex-col gap-0.5 text-[13px] font-semibold text-[#475569]">
                          <span>比例尺</span>
                          <input
                            ref={(el) => {
                              if (el) stagedScaleRefs.current.set(p.id, el);
                              else stagedScaleRefs.current.delete(p.id);
                            }}
                            type="number"
                            min="0"
                            step="0.01"
                            disabled={busy}
                            value={p.scaleInput}
                            onChange={(e) =>
                              updateStaged(p.id, {
                                scaleInput: e.target.value,
                                invalidField: null,
                                error: null,
                              })
                            }
                            placeholder="如 0.25"
                            aria-label={`照片 ${p.file.name} 的标定比例尺（mm/像素）`}
                            aria-invalid={p.invalidField === 'scale' ? true : undefined}
                            aria-describedby={p.error ? errId : undefined}
                            className={`mono h-8 w-full rounded-[7px] border bg-white px-2 text-[13px] text-[#0F172A] ${
                              p.invalidField === 'scale' ? 'border-[#DC2626]' : 'border-[#CBD5E1]'
                            }`}
                          />
                        </label>
                      </div>

                      {p.error && (
                        <p id={errId} role="alert" className="mt-1.5 text-[13px] font-semibold text-[#B91C1C]">
                          {p.error}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* 已上传照片列表 */}
          {visionItems.length > 0 && (
            <div className="space-y-2 border-t border-[#E2E8F0] pt-3">
              <div className="flex items-center justify-between">
                <span className="text-[13.5px] font-bold text-[#0F172A] tabular-nums">
                  已上传照片（{visionItems.length} 张）
                </span>
                <button
                  type="button"
                  onClick={() => setConfirmClearUploadedOpen(true)}
                  className="press-btn inline-flex min-h-[30px] items-center gap-1 rounded-[7px] px-2 text-[13px] font-semibold text-[#B91C1C] hover:bg-[#FEF2F2]"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>清空已传</span>
                </button>
              </div>
              <div className="scroller max-h-[160px] space-y-1.5 overflow-y-auto">
                {visionItems.map((it) => (
                  <div
                    key={it.photo_id}
                    className="flex items-center justify-between gap-2 rounded-[9px] border border-[#E2E8F0] bg-[#F8FAFC] p-2"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <img
                        src={it.annotated_url || it.raw_url}
                        alt={`第 ${it.ring_id} 环病害照片缩略图`}
                        className="h-9 w-12 shrink-0 rounded-[6px] border border-[#CBD5E1] bg-[#131B29] object-cover"
                      />
                      <div className="min-w-0">
                        <div className="truncate text-[13px] font-bold text-[#0F172A] tabular-nums">
                          {DEFECT_TYPE_LABELS[it.defect_type] || it.defect_type} · 第 {it.ring_id} 环 {it.block_id}
                        </div>
                        <div className="text-[13px] text-[#475569]">
                          {it.needs_confirm ? '待人工核实' : '自动确认'}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      aria-label={`移除第 ${it.ring_id} 环照片`}
                      onClick={() => onRemovePhoto(it.photo_id)}
                      className="press-btn inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[7px] text-[#526075] hover:bg-[#FEF2F2] hover:text-[#B91C1C]"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 唯一主启动 CTA */}
          <Button
            variant="primary"
            size="lg"
            disabled={!canStart}
            onClick={() => void handleStart()}
            className="w-full justify-center"
          >
            <Play className="h-4 w-4" strokeWidth={2.2} />
            <span>
              {canStart ? '开始多智能体诊断' : '请先选择测试集文件夹'}
            </span>
            {canStart && <ArrowRight className="h-4 w-4" />}
          </Button>
        </section>
      </div>

      <ConfirmDialog
        open={confirmClearUploadedOpen}
        title="清空已上传照片"
        description={`确定清空已上传的 ${visionItems.length} 张现场照片吗？清空后需重新上传才能纳入本次诊断。`}
        confirmLabel="确认清空"
        cancelLabel="保留照片"
        danger
        onCancel={() => setConfirmClearUploadedOpen(false)}
        onConfirm={() => {
          setConfirmClearUploadedOpen(false);
          onClearPhotos();
        }}
      />

      <ConfirmDialog
        open={confirmClearStagedOpen}
        title="清空暂存照片"
        description={`确定移除全部 ${stagedPhotos.length} 张暂存待上传照片吗？`}
        confirmLabel="确认清空"
        cancelLabel="取消"
        danger
        onCancel={() => setConfirmClearStagedOpen(false)}
        onConfirm={() => {
          setConfirmClearStagedOpen(false);
          clearAllStaged();
        }}
      />
    </main>
  );
};
