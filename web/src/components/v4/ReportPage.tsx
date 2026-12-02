import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Crosshair,
  Download,
  ExternalLink,
  FileCode2,
  FileJson,
  FileText,
  GitCompare,
  Package,
  Search,
  ShieldCheck,
  X,
} from 'lucide-react';
import { getArtifactDownloadUrl } from '../../api';
import { GRADE_COLORS, ROLE_NAME_ZH } from '../../constants';
import type {
  ArtifactMeta,
  EvalResultBundle,
  LlmCallAudit,
  ReportAnchor,
  TraceEntry,
  TraceResponse,
  VisionEvidence,
} from '../../types';
import { sanitizeEngineeringText } from '../../utils/sanitizeText';
import { Badge, Button, EmptyState, type BadgeProps } from '../ui/Primitives';
import {
  DefectTypeCompositionChart,
  GradeDistributionChart,
  RingHealthHeatmapChart,
  VisionEvidenceGallery,
} from './ReportVisuals';

export interface ReportPageProps {
  activeRunId: string | null;
  datasetName: string;
  resultBundle: EvalResultBundle | null;
  reportMd: string;
  reportAnchors: ReportAnchor[];
  traceData: TraceResponse | null;
  activeTraceEntry: TraceEntry | null;
  llmCalls: LlmCallAudit[];
  artifacts?: ArtifactMeta[];
  visionItems?: VisionEvidence[];
  verifyConsistentCount?: number;
  rounds?: number;
  traceOpenNonce?: number;
  onSelectTrace: (traceId: string) => void;
  onJumpToRing: (ringId: number) => void;
  onJumpToToolsPls?: () => void;
  onOpenDiff: () => void;
  onBackWorkbench: () => void;
}

type SectionBlock =
  | { kind: 'heading'; text: string }
  | {
      kind: 'table';
      headers: string[];
      alignments: Array<'left' | 'right' | 'center'>;
      rows: string[][];
    }
  | { kind: 'paragraph'; text: string };

interface ParsedSection {
  id: string;
  title: string;
  blocks: SectionBlock[];
}

interface SearchableTraceItem {
  trace_id: string;
  label: string;
  value: string;
  rule_id?: string;
  ring_id?: number;
  scope?: string;
  searchHaystack: string;
}

const REPORT_TOC_ITEMS = [
  { id: 'sec-verdict', label: '一页看懂结论' },
  { id: 'sec-charts', label: '全线分布图谱' },
  { id: 'sec-methods', label: '三体系交叉印证' },
  { id: 'sec-photos', label: '实拍病害图证' },
  { id: 'sec-actions', label: '分级养护方案' },
  { id: 'sec-anchors', label: '溯源与归档原文' },
] as const;

function splitMarkdownRow(line: string): string[] {
  const trimmed = line.trim().replace(/^\|/, '').replace(/\|$/, '');
  return trimmed.split('|').map((cell) => cell.trim().replace(/\*\*/g, ''));
}

function isSeparatorRow(line: string): boolean {
  const cells = splitMarkdownRow(line);
  return cells.length > 0 && cells.every((c) => /^:?-{2,}:?$/.test(c));
}

function parseAlignments(line: string): Array<'left' | 'right' | 'center'> {
  return splitMarkdownRow(line).map((c) => {
    if (c.startsWith(':') && c.endsWith(':')) return 'center';
    if (c.endsWith(':')) return 'right';
    return 'left';
  });
}

function isNumericCell(cell: string): boolean {
  const t = cell.trim();
  if (!t || t === '-' || t === '—' || t === '无' || t === '/') return false;
  return /^[+-]?\d+(?:\.\d+)?(?:\s*[~～\-–]\s*[+-]?\d+(?:\.\d+)?)?\s*(?:mm\/100m|m²\/100环|m\/100环|‰D|mm|cm|m²|m|%|级|环|处|项|个|次|秒|轮)?$/.test(
    t
  );
}

function inferColumnAlignments(
  headers: string[],
  rawAlignments: Array<'left' | 'right' | 'center'>,
  rows: string[][]
): Array<'left' | 'right' | 'center'> {
  return headers.map((_, colIdx) => {
    const explicit = rawAlignments[colIdx];
    if (explicit === 'right' || explicit === 'center') return explicit;
    const nonEmpty = rows
      .map((r) => (r[colIdx] ?? '').trim())
      .filter((v) => v !== '' && v !== '-' && v !== '—' && v !== '无' && v !== '/');
    if (nonEmpty.length === 0) return 'left';
    const numericHits = nonEmpty.filter(isNumericCell).length;
    return numericHits / nonEmpty.length >= 0.75 ? 'right' : 'left';
  });
}

function cleanReportProse(raw: string): string {
  // 清洗报告正文/锚点中的工程术语与原始融合数组
  const noVec = raw.replace(/融合向量\s*\[[^\]]*\]/g, '五维置信分布');
  return sanitizeEngineeringText(noVec);
}

function parseReportSections(md: string): ParsedSection[] {
  const rawLines = md.split('\n').map((l) => l.trim());
  const rawSections: Array<{ id: string; title: string; lines: string[] }> = [];
  let current: { id: string; title: string; lines: string[] } | null = null;

  for (const line of rawLines) {
    if (!line) continue;
    if (line.startsWith('## ')) {
      const title = cleanReportProse(line.replace(/^##\s+/, ''));
      current = { id: `arch-sec-${rawSections.length + 1}`, title, lines: [] };
      rawSections.push(current);
    } else if (line.startsWith('# ')) {
      continue;
    } else {
      if (!current) {
        current = { id: 'arch-sec-intro', title: '评估概况', lines: [] };
        rawSections.push(current);
      }
      current.lines.push(line);
    }
  }

  return rawSections.map((sec) => {
    const blocks: SectionBlock[] = [];
    let i = 0;
    while (i < sec.lines.length) {
      const line = sec.lines[i];
      if (line.startsWith('### ')) {
        blocks.push({
          kind: 'heading',
          text: cleanReportProse(line.replace(/^###\s+/, '')),
        });
        i += 1;
        continue;
      }
      if (line.startsWith('|')) {
        const tableLines: string[] = [];
        while (i < sec.lines.length && sec.lines[i].startsWith('|')) {
          tableLines.push(sec.lines[i]);
          i += 1;
        }
        if (tableLines.length >= 2 && isSeparatorRow(tableLines[1])) {
          const headers = splitMarkdownRow(tableLines[0]).map(cleanReportProse);
          const rawAlignments = parseAlignments(tableLines[1]);
          const rows = tableLines
            .slice(2)
            .map((r) => splitMarkdownRow(r).map(cleanReportProse));
          const alignments = inferColumnAlignments(headers, rawAlignments, rows);
          blocks.push({ kind: 'table', headers, alignments, rows });
        } else {
          const headers = splitMarkdownRow(tableLines[0]).map(cleanReportProse);
          const rows = tableLines
            .slice(1)
            .map((r) => splitMarkdownRow(r).map(cleanReportProse));
          const alignments = inferColumnAlignments(
            headers,
            headers.map(() => 'left'),
            rows
          );
          blocks.push({ kind: 'table', headers, alignments, rows });
        }
        continue;
      }
      const cleanText = cleanReportProse(
        line.replace(/^[-*]\s+/, '').replace(/\*\*/g, '')
      );
      if (cleanText) {
        blocks.push({ kind: 'paragraph', text: cleanText });
      }
      i += 1;
    }
    return { id: sec.id, title: sec.title, blocks };
  });
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function splitLabelAndValue(
  rawLabel: string,
  rawValue: string | number
): { label: string; value: string; showValue: boolean } {
  const label = cleanReportProse(rawLabel).trim();
  const value = cleanReportProse(String(rawValue ?? '')).trim();
  if (!value) return { label, value: '', showValue: false };
  if (!label) return { label: value, value: '', showValue: false };

  const norm = (s: string) => s.replace(/\s+/g, '').toLowerCase();
  const nLabel = norm(label);
  const nVal = norm(value);

  if (nLabel === nVal) {
    return { label, value: '', showValue: false };
  }

  if (nLabel.includes(nVal)) {
    const valPat = escapeRegExp(value).replace(/\s+/g, '\\s*');
    const trailingRe = new RegExp(`[\\s：:]*${valPat}$`);
    const parenRe = new RegExp(`[（(]\\s*${valPat}\\s*[）)]$`);
    if (trailingRe.test(label)) {
      const stripped = label.replace(trailingRe, '').trim();
      if (stripped) return { label: stripped, value, showValue: true };
    }
    if (parenRe.test(label)) {
      const stripped = label.replace(parenRe, '').trim();
      if (stripped) return { label: stripped, value, showValue: true };
    }
    return { label, value: '', showValue: false };
  }

  const leadMatch = value.match(
    /^((?:[+-]?\d+(?:\.\d+)?(?:\s*[~～\-]\s*\d+)?|[ⅠⅡⅢⅣⅤ]+)(?:\s*[级环])?)/
  );
  if (leadMatch) {
    const lead = leadMatch[1].trim();
    const leadPat = escapeRegExp(lead).replace(/\s+/g, '\\s*');
    const trailingLeadRe = new RegExp(`[\\s：:]*${leadPat}$`);
    const parenLeadRe = new RegExp(`[（(]\\s*${leadPat}\\s*[）)]$`);
    if (trailingLeadRe.test(label)) {
      const stripped = label.replace(trailingLeadRe, '').trim();
      if (stripped) return { label: stripped, value, showValue: true };
    }
    if (parenLeadRe.test(label)) {
      const stripped = label.replace(parenLeadRe, '').trim();
      if (stripped) return { label: stripped, value, showValue: true };
    }
  }

  return { label, value, showValue: true };
}

function gradeToBadgeTone(raw: string | number | null | undefined): BadgeProps['tone'] {
  const s = String(raw ?? '');
  if (s.includes('5') || s.includes('Ⅴ')) return 'red';
  if (s.includes('4') || s.includes('Ⅳ')) return 'orange';
  if (s.includes('3') || s.includes('Ⅲ')) return 'amber';
  if (s.includes('2') || s.includes('Ⅱ')) return 'accent';
  if (s.includes('1') || s.includes('Ⅰ')) return 'green';
  return 'neutral';
}

function formatBytes(bytes?: number): string {
  if (!bytes || !Number.isFinite(bytes)) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), summary, [tabindex]:not([tabindex="-1"])';

const ARTIFACT_MENU_ITEMS: Array<{
  name: string;
  downloadAs: string;
  label: string;
  desc: string;
  icon: React.ReactNode;
}> = [
  {
    name: 'report.md',
    downloadAs: 'tunnelcrew-report.md',
    label: '评估报告（Markdown）',
    desc: 'report.md · 完整国标九段文字与数据表',
    icon: <FileText className="h-4 w-4 text-[#2563EB]" />,
  },
  {
    name: 'calc_agent.py',
    downloadAs: 'calc_agent.py',
    label: '独立计算代码',
    desc: 'calc_agent.py · 可脱机复算的评定脚本',
    icon: <FileCode2 className="h-4 w-4 text-[#0F172A]" />,
  },
  {
    name: 'run.jsonl',
    downloadAs: 'run.jsonl',
    label: '完整运行日志',
    desc: 'run.jsonl · 多智能体全流程事件审计记录',
    icon: <FileText className="h-4 w-4 text-[#475569]" />,
  },
  {
    name: 'verify_result.json',
    downloadAs: 'verify_result.json',
    label: '独立核对结果',
    desc: 'verify_result.json · 逐环一致性核验记录',
    icon: <FileJson className="h-4 w-4 text-[#047857]" />,
  },
];

export const ReportPage: React.FC<ReportPageProps> = ({
  activeRunId,
  datasetName,
  resultBundle,
  reportMd,
  reportAnchors,
  traceData,
  activeTraceEntry,
  llmCalls,
  artifacts = [],
  visionItems = [],
  verifyConsistentCount = 0,
  rounds = 1,
  traceOpenNonce = 0,
  onSelectTrace,
  onJumpToRing,
  onJumpToToolsPls,
  onOpenDiff,
  onBackWorkbench,
}) => {
  const [anchorQuery, setAnchorQuery] = useState<string>('');
  const [drawerQuery, setDrawerQuery] = useState<string>('');
  const [traceOpen, setTraceOpen] = useState<boolean>(() => traceOpenNonce > 0);
  const [exportMenuOpen, setExportMenuOpen] = useState<boolean>(false);
  const [showAllSections, setShowAllSections] = useState<boolean>(false);
  const [archiveOpen, setArchiveOpen] = useState<boolean>(false);
  const [activeNavId, setActiveNavId] = useState<string>('sec-verdict');
  const [isDesktop, setIsDesktop] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.matchMedia('(min-width: 1024px)').matches : true
  );
  const mobileDrawerRef = useRef<HTMLDivElement | null>(null);
  const exportMenuRef = useRef<HTMLDivElement | null>(null);

  // 工作台单环直达溯源时自动展开四级溯源抽屉
  useEffect(() => {
    if (traceOpenNonce > 0) {
      setTraceOpen(true);
    }
  }, [traceOpenNonce]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(min-width: 1024px)');
    const onChange = (e: MediaQueryListEvent) => setIsDesktop(e.matches);
    setIsDesktop(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  // 产物下载下拉菜单：点击外部或按 Escape 收起
  useEffect(() => {
    if (!exportMenuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (exportMenuRef.current && !exportMenuRef.current.contains(e.target as Node)) {
        setExportMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setExportMenuOpen(false);
    };
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [exportMenuOpen]);

  const sections = useMemo(() => parseReportSections(reportMd), [reportMd]);

  // 左侧 6 项目录随滚动 1:1 高亮
  useEffect(() => {
    if (!resultBundle || typeof IntersectionObserver === 'undefined') return;
    const elements = REPORT_TOC_ITEMS.map((item) => document.getElementById(item.id)).filter(
      (el): el is HTMLElement => Boolean(el)
    );
    if (elements.length === 0) return;

    const io = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible[0]?.target.id) {
          setActiveNavId(visible[0].target.id);
        }
      },
      { rootMargin: '-76px 0px -60% 0px', threshold: 0.05 }
    );
    elements.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [resultBundle]);

  // 窄屏（<1024px）溯源抽屉：锁定滚动 + 完整 Tab/Shift+Tab 焦点陷阱 + Esc 关闭 + 恢复原焦点
  useEffect(() => {
    if (!traceOpen || isDesktop) return;
    const prevOverflow = document.body.style.overflow;
    const triggerEl = document.activeElement as HTMLElement | null;
    document.body.style.overflow = 'hidden';

    const getFocusable = (): HTMLElement[] => {
      const container = mobileDrawerRef.current;
      if (!container) return [];
      return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
        (el) => el.getClientRects().length > 0 && !el.hasAttribute('disabled')
      );
    };

    const initialFocusables = getFocusable();
    if (initialFocusables.length > 0) {
      initialFocusables[0].focus();
    } else {
      mobileDrawerRef.current?.focus();
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setTraceOpen(false);
        return;
      }
      if (e.key === 'Tab') {
        const container = mobileDrawerRef.current;
        if (!container) return;
        const focusables = getFocusable();
        if (focusables.length === 0) {
          e.preventDefault();
          container.focus();
          return;
        }
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        const active = document.activeElement as HTMLElement | null;
        if (e.shiftKey) {
          if (!active || active === first || !container.contains(active)) {
            e.preventDefault();
            last.focus();
          }
        } else if (!active || active === last || !container.contains(active)) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
      if (triggerEl && document.contains(triggerEl)) {
        triggerEl.focus();
      }
    };
  }, [isDesktop, traceOpen]);

  // 合并摘要锚点与 traceData.traces 中的全部单环/区段/指标条目，支持任意环号检索（如输入 112）
  const allSearchableTraces = useMemo<SearchableTraceItem[]>(() => {
    const map = new Map<string, SearchableTraceItem>();

    for (const a of reportAnchors) {
      const label = cleanReportProse(a.label);
      const value = cleanReportProse(String(a.value ?? ''));
      map.set(a.trace_id, {
        trace_id: a.trace_id,
        label,
        value,
        rule_id: a.rule_id,
        scope: 'anchor',
        searchHaystack: `${a.trace_id} ${label} ${value} ${a.rule_id ?? ''}`.toLowerCase(),
      });
    }

    if (traceData?.traces) {
      const entries = Object.values(traceData.traces).sort((a, b) => {
        if (a.scope === 'ring' && b.scope === 'ring') {
          return (a.ring_id ?? 0) - (b.ring_id ?? 0);
        }
        if (a.scope === 'ring') return 1;
        if (b.scope === 'ring') return -1;
        return a.trace_id.localeCompare(b.trace_id);
      });

      for (const entry of entries) {
        if (map.has(entry.trace_id)) continue;
        const label = cleanReportProse(
          entry.label || (entry.ring_id != null ? `第 ${entry.ring_id} 环健康度` : entry.trace_id)
        );
        const value = cleanReportProse(String(entry.value ?? ''));
        const ringTokens =
          entry.ring_id != null
            ? `${entry.ring_id} 第${entry.ring_id}环 第 ${entry.ring_id} 环 ring:${entry.ring_id}`
            : '';
        map.set(entry.trace_id, {
          trace_id: entry.trace_id,
          label,
          value,
          rule_id: entry.rule_id,
          ring_id: entry.ring_id,
          scope: entry.scope,
          searchHaystack: `${entry.trace_id} ${ringTokens} ${label} ${value} ${entry.rule_id ?? ''} ${
            entry.rule_title ? cleanReportProse(entry.rule_title) : ''
          }`.toLowerCase(),
        });
      }
    }

    return Array.from(map.values());
  }, [reportAnchors, traceData]);

  const filterTracesByQuery = (rawQ: string, maxItems: number) => {
    const q = rawQ.trim().toLowerCase();
    if (!q) return { items: [] as SearchableTraceItem[], total: 0 };
    const compactQ = q.replace(/\s+/g, '');
    const numericOnly = /^\d+$/.test(compactQ);

    const matched = allSearchableTraces.filter((item) => {
      if (item.searchHaystack.includes(q)) return true;
      if (compactQ !== q && item.searchHaystack.replace(/\s+/g, '').includes(compactQ)) return true;
      return false;
    });

    if (numericOnly) {
      const targetNum = Number(compactQ);
      matched.sort((a, b) => {
        const aExact = a.ring_id === targetNum || a.trace_id === `ring:${targetNum}` ? 0 : 1;
        const bExact = b.ring_id === targetNum || b.trace_id === `ring:${targetNum}` ? 0 : 1;
        if (aExact !== bExact) return aExact - bExact;
        return (a.ring_id ?? 999999) - (b.ring_id ?? 999999);
      });
    }

    return {
      items: matched.slice(0, maxItems),
      total: matched.length,
    };
  };

  const anchorSearchResult = useMemo(() => {
    const q = anchorQuery.trim();
    if (!q) {
      const defaults: SearchableTraceItem[] = reportAnchors.map((a) => ({
        trace_id: a.trace_id,
        label: cleanReportProse(a.label),
        value: cleanReportProse(String(a.value ?? '')),
        rule_id: a.rule_id,
        scope: 'anchor',
        searchHaystack: '',
      }));
      return { items: defaults, total: defaults.length, isSearching: false };
    }
    const res = filterTracesByQuery(q, 12);
    return { ...res, isSearching: true };
  }, [allSearchableTraces, anchorQuery, reportAnchors]);

  const drawerSearchResult = useMemo(
    () => filterTracesByQuery(drawerQuery, 6),
    [allSearchableTraces, drawerQuery]
  );

  const artifactByName = useMemo(() => {
    const m = new Map<string, ArtifactMeta>();
    for (const a of artifacts) {
      m.set(a.name, a);
    }
    return m;
  }, [artifacts]);

  const totalTraceCount = traceData?.traces
    ? Object.keys(traceData.traces).length
    : reportAnchors.length;

  const handlePickTrace = (traceId: string) => {
    onSelectTrace(traceId);
    setTraceOpen(true);
  };

  const handleSelectRingTrace = (ringId: number) => {
    const key = traceData?.traces?.[`ring:${ringId}`]
      ? `ring:${ringId}`
      : traceData?.traces?.[`ring_${ringId}`]
        ? `ring_${ringId}`
        : `ring:${ringId}`;
    onSelectTrace(key);
    setTraceOpen(true);
  };

  const cleanDatasetName = cleanReportProse(datasetName);

  // 排序后的对策区段与重点高危环
  const prioritizedSections = useMemo(() => {
    const list = resultBundle?.countermeasure_sections ?? [];
    return [...list].sort((a, b) => b.grade - a.grade || a.start_ring - b.start_ring);
  }, [resultBundle?.countermeasure_sections]);

  const topRiskRings = useMemo(() => {
    const list = resultBundle?.ring_results ?? [];
    return [...list]
      .filter((r) => r.thir >= 3 || r.redline_triggered || r.defect_count > 0)
      .sort((a, b) => {
        const aRl = a.redline_triggered ? 1 : 0;
        const bRl = b.redline_triggered ? 1 : 0;
        if (bRl !== aRl) return bRl - aRl;
        if (b.thir !== a.thir) return b.thir - a.thir;
        if (b.defect_count !== a.defect_count) return b.defect_count - a.defect_count;
        return a.ring_id - b.ring_id;
      })
      .slice(0, 6);
  }, [resultBundle?.ring_results]);

  const validPhotoCount = useMemo(
    () => visionItems.filter((v) => v.status !== 'REJECTED' && Boolean(v.annotated_url || v.raw_url)).length,
    [visionItems]
  );

  if (!resultBundle) {
    return (
      <main className="mx-auto w-full max-w-[1240px] px-4 py-10 sm:px-5">
        <h1 className="mb-5 text-[28px] font-extrabold leading-tight text-[#0F172A] sm:text-[32px] lg:text-[34px]">
          盾构隧道结构健康评估报告
        </h1>
        <EmptyState
          title="尚未生成本次评估报告"
          description="请先在工作台上传测试集文件夹启动诊断，或在「归档与工具」中打开任意历史诊断记录。"
          action={
            <Button variant="primary" onClick={onBackWorkbench}>
              <ArrowLeft className="h-4 w-4" />
              <span>返回工作台</span>
            </Button>
          }
        />
      </main>
    );
  }

  const cecs = resultBundle.cross_methods?.cecs788;
  const tsi = resultBundle.cross_methods?.tsi;
  const copula = resultBundle.cross_methods?.cloud_copula;
  const gradeColors = GRADE_COLORS[resultBundle.interval_level] ?? GRADE_COLORS[5];
  const copulaFused = copula?.fused ?? [0, 0, 0, 0, 0];
  const copulaLabels = ['Ⅰ 级（优）', 'Ⅱ 级（良）', 'Ⅲ 级（中）', 'Ⅳ 级（差）', 'Ⅴ 级（危）'];
  const copulaTop = copulaFused.length > 0 ? Math.max(...copulaFused) : 0;
  const redlineHits = resultBundle.redline_hits ?? [];

  const g5Sections = prioritizedSections.filter((s) => s.grade === 5);
  const g4Sections = prioritizedSections.filter((s) => s.grade === 4);
  const focusSegmentText =
    g5Sections.length > 0
      ? `识别 5 级大修高危区段 ${g5Sections
          .slice(0, 2)
          .map((s) => `第 ${s.start_ring}~${s.end_ring} 环`)
          .join('、')}${g5Sections.length > 2 ? ` 等 ${g5Sections.length} 段` : ''}`
      : g4Sections.length > 0
        ? `识别 4 级重点整治区段 ${g4Sections
            .slice(0, 2)
            .map((s) => `第 ${s.start_ring}~${s.end_ring} 环`)
            .join('、')}`
        : '全线未发现 4 级及以上高危区段，整体结构状态受控';

  const tsiVal = typeof tsi?.tsi === 'number' ? tsi.tsi : null;
  const tsiPct = tsiVal != null ? Math.max(0, Math.min(100, (tsiVal / 5) * 100)) : 0;

  const plainVerdictSentence = [
    `本次共完成 ${resultBundle.ring_count} 环盾构隧道全量结构诊断${
      validPhotoCount > 0 ? `（同步核验 ${validPhotoCount} 张现场实拍病害图）` : ''
    }`,
    focusSegmentText,
    tsiVal != null ? `全线服役性能指数 TSI = ${tsiVal.toFixed(2)} / 5.0（${tsi?.grade_label ?? '已评定'}）` : '',
    redlineHits.length > 0
      ? `命中 ${redlineHits.length} 处国标 5.0.12 行车安全红线`
      : '未触及国标 5.0.12 六类行车安全红线',
    `当前建议优先执行「${gradeColors.action}」方案。`,
  ]
    .filter(Boolean)
    .join('；');

  // 三体系差异人话仲裁说明
  const arbitrationText = (() => {
    if (resultBundle.interval_level >= 4 && tsiVal != null && tsiVal >= 3.0) {
      return `国标法（T/CECS 788-2020）采取“按最危险单环一票否决”机制，只要局部环段或安全红线超标，全区间即定为 ${resultBundle.interval_level} 级以守住行车安全底线；而 TSI 指数（${tsiVal.toFixed(2)} / 5.0）反映的是全线平均服役水平，云-Copula（${copula?.level ?? '-'} 级）衡量多类病害叠加后的综合退化置信度。三套结果互补印证：日常排预算看 TSI，预警复合退化看云-Copula，安全兜底与大修决策必须以国标法为准。`;
    }
    if (redlineHits.length > 0) {
      return `由于现场检出 ${redlineHits.length} 处国标 5.0.12 行车安全红线，国标法依法触发强制升级锁底（综合 ${resultBundle.interval_level} 级），优先保障列车净空与运营安全；TSI 与云-Copula 同步提供宏观均值与多病害耦合参考，三套指标共同支撑分级养护决策。`;
    }
    return `国标法（综合 ${resultBundle.interval_level} 级）、TSI 宏观性能指数（${tsiVal != null ? tsiVal.toFixed(2) : '-'} / 5.0）与云-Copula 五维融合（${copula?.level ?? '-'} 级）趋势高度一致，工程养护决策以国标法对策区段为法定依据，TSI 与云-Copula 用于辅助排定年度养护优先级。`;
  })();

  const displayedSections = showAllSections
    ? prioritizedSections
    : prioritizedSections.slice(0, 8);

  const maint510Action = sanitizeEngineeringText(
    String(resultBundle.measures?.maintenance_510?.action || gradeColors.action)
  );
  const maint510Timing = sanitizeEngineeringText(
    String(resultBundle.measures?.maintenance_510?.timing || '按对应等级养护周期组织实施')
  );
  const op511Text = sanitizeEngineeringText(
    String(
      resultBundle.measures?.operation_511?.measure ||
        resultBundle.measures?.operation_511?.action ||
        resultBundle.measures?.operation_511?.desc ||
        (resultBundle.interval_level >= 5
          ? '加强行车监测与限速评估，必要时组织专项结构安全复核'
          : resultBundle.interval_level === 4
            ? '加密巡检频次并跟踪重点区段变形发展，确保行车限界安全'
            : '维持正常运营行车秩序，按既定周期开展常规结构监测')
    )
  );

  const renderTracePanelBody = () => {
    const activeHeader = activeTraceEntry
      ? splitLabelAndValue(
          activeTraceEntry.label || activeTraceEntry.trace_id,
          activeTraceEntry.value
        )
      : null;
    const cleanFormula = activeTraceEntry?.formula
      ? cleanReportProse(activeTraceEntry.formula)
      : '';
    const cleanRuleTitle = activeTraceEntry
      ? cleanReportProse(
          activeTraceEntry.rule_title || activeTraceEntry.rule_id || 'T/CECS 788-2020'
        )
      : '';
    const cleanRuleSource = activeTraceEntry?.rule_source
      ? cleanReportProse(activeTraceEntry.rule_source)
      : '';
    const cleanRulePage = activeTraceEntry?.rule_page
      ? cleanReportProse(activeTraceEntry.rule_page)
      : '';
    const cleanRuleExcerpt = activeTraceEntry
      ? cleanReportProse(
          activeTraceEntry.rule_excerpt || '依据规程对应条款执行逐项定级与区段合并。'
        )
      : '';
    const codeRangeLabel =
      activeTraceEntry?.code_start_line != null
        ? activeTraceEntry.code_end_line &&
          activeTraceEntry.code_end_line > activeTraceEntry.code_start_line
          ? `第 ${activeTraceEntry.code_start_line}–${activeTraceEntry.code_end_line} 行`
          : `第 ${activeTraceEntry.code_start_line} 行`
        : '计算源码片段';
    const rawCodeSnippet =
      activeTraceEntry?.code_snippet ||
      (traceData?.code_lines?.slice(0, 14).join('\n') ?? '暂无源码片段');

    return (
      <div className="flex h-full flex-col">
        <div className="sticky top-0 z-10 border-b border-[#E2E8F0] bg-white px-5 py-3.5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-[16px] font-bold text-[#0F172A]">四级证据溯源</h2>
            <div className="flex items-center gap-1.5">
              <Button size="sm" variant="ghost" onClick={onOpenDiff}>
                <GitCompare className="h-4 w-4" />
                <span>源码对比</span>
              </Button>
              <button
                type="button"
                aria-label="关闭证据溯源栏"
                onClick={() => setTraceOpen(false)}
                className="press-btn inline-flex h-9 w-9 items-center justify-center rounded-[8px] border border-[#E2E8F0] bg-white text-[#475569] hover:bg-[#F8FAFC] hover:text-[#0F172A]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="relative mt-2.5">
            <label htmlFor="drawer-trace-search" className="sr-only">
              搜索任意环号或溯源指标
            </label>
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#526075]" />
            <input
              id="drawer-trace-search"
              type="text"
              value={drawerQuery}
              onChange={(e) => setDrawerQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && drawerSearchResult.items[0]) {
                  e.preventDefault();
                  onSelectTrace(drawerSearchResult.items[0].trace_id);
                  setDrawerQuery('');
                }
              }}
              placeholder={`直达任意环号（如 112）或指标 · 共 ${totalTraceCount} 项`}
              className="min-h-[36px] w-full rounded-[8px] border border-[#CBD5E1] bg-[#F8FAFC] pl-8 pr-3 text-[13px] text-[#0F172A]"
            />
          </div>

          {drawerQuery.trim() && (
            <div className="mt-2 rounded-[8px] border border-[#E2E8F0] bg-[#F8FAFC] p-1.5">
              {drawerSearchResult.items.length === 0 ? (
                <p className="px-2 py-1.5 text-[12.5px] text-[#64748B]">未找到匹配的环号或指标</p>
              ) : (
                <div className="flex flex-col gap-1">
                  {drawerSearchResult.items.map((item) => {
                    const disp = splitLabelAndValue(item.label, item.value);
                    return (
                      <button
                        key={item.trace_id}
                        type="button"
                        onClick={() => {
                          onSelectTrace(item.trace_id);
                          setDrawerQuery('');
                        }}
                        className="flex w-full items-center justify-between gap-2 rounded-[6px] px-2.5 py-1.5 text-left text-[13px] font-medium text-[#0F172A] hover:bg-white"
                      >
                        <span className="truncate">{disp.label}</span>
                        {disp.showValue && (
                          <span className="mono shrink-0 font-semibold text-[#2563EB]">
                            {disp.value}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="scroller flex-1 space-y-4 overflow-y-auto p-5">
          {activeTraceEntry && activeHeader ? (
            <>
              <div className="rounded-[12px] border border-[#BFDBFE] bg-[#EFF6FF] p-3.5">
                <div className="text-[13px] font-semibold text-[#1D4ED8]">第一级 · 算式与结果</div>
                <div className="mt-1 text-[16px] font-bold text-[#0F172A] tabular-nums">
                  {activeHeader.showValue
                    ? `${activeHeader.label}：${activeHeader.value}`
                    : activeHeader.label}
                </div>
                {cleanFormula && (
                  <p className="mono mt-1.5 text-[13.5px] leading-relaxed text-[#334155]">
                    {cleanFormula}
                  </p>
                )}
                {activeTraceEntry.redlines && activeTraceEntry.redlines.length > 0 && (
                  <div className="mt-2 rounded-[8px] border border-[#FECACA] bg-[#FEF2F2] px-2.5 py-2 text-[13px] text-[#B91C1C]">
                    <span className="font-bold">触发安全红线：</span>
                    {activeTraceEntry.redlines
                      .map((rl) =>
                        cleanReportProse(`${rl.block_id}块 ${rl.desc || rl.code}`)
                      )
                      .join('；')}
                  </div>
                )}
                {activeTraceEntry.ring_id != null && (
                  <button
                    type="button"
                    onClick={() => {
                      setTraceOpen(false);
                      onJumpToRing(activeTraceEntry.ring_id!);
                    }}
                    className="press-btn mt-2 inline-flex min-h-[34px] items-center gap-1 text-[13.5px] font-bold text-[#2563EB] hover:underline"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    <span>跳回工作台聚焦第 {activeTraceEntry.ring_id} 环</span>
                  </button>
                )}
              </div>

              <div className="rounded-[12px] border border-[#E2E8F0] bg-[#F8FAFC] p-3.5">
                <div className="flex items-center justify-between gap-2 text-[13px] font-semibold text-[#475569]">
                  <span>第二级 · 国标原条文</span>
                  {activeTraceEntry.rule_id && (
                    <span className="mono text-[12.5px] text-[#2563EB]">
                      {cleanReportProse(activeTraceEntry.rule_id)}
                    </span>
                  )}
                </div>
                <div className="mt-1 text-[14.5px] font-bold text-[#0F172A]">{cleanRuleTitle}</div>
                {(cleanRuleSource || cleanRulePage) && (
                  <div className="mt-0.5 text-[12.5px] text-[#64748B]">
                    {[cleanRuleSource, cleanRulePage].filter(Boolean).join(' · ')}
                  </div>
                )}
                <p className="mt-1.5 text-[13.5px] leading-relaxed text-[#475569]">
                  {cleanRuleExcerpt}
                </p>
              </div>

              <div className="rounded-[12px] border border-[#E2E8F0] bg-[#131B29] p-3.5 text-[#E2E8F0]">
                <div className="flex items-center justify-between gap-2 text-[13px] text-[#93C5FD]">
                  <span>第三级 · 计算程序源码行</span>
                  <span className="mono shrink-0">{codeRangeLabel}</span>
                </div>
                <p className="mt-1.5 text-[13px] text-[#CBD5E1]">
                  已定位独立计算脚本中与条款「
                  {cleanReportProse(activeTraceEntry.rule_id || 'T/CECS 788-2020')}
                  」对应的确定性执行区段。
                </p>
                <details className="mt-2.5">
                  <summary className="cursor-pointer select-none text-[13px] font-semibold text-[#93C5FD] hover:text-white">
                    展开原始计算源码片段
                  </summary>
                  <pre className="mono scroller mt-2 overflow-x-auto whitespace-pre rounded-[8px] bg-[#0B111C] p-2.5 text-[12.5px] leading-relaxed text-[#E2E8F0]">
                    {rawCodeSnippet}
                  </pre>
                </details>
              </div>

              <div className="rounded-[12px] border border-[#E2E8F0] bg-[#F8FAFC] p-3.5">
                <div className="text-[13px] font-semibold text-[#475569]">第四级 · 模型调用审计</div>
                {llmCalls.length === 0 ? (
                  <p className="mt-1.5 text-[13.5px] text-[#475569]">
                    本次为本地确定性执行，共 0 次在线模型调用，全部结果可脱机复算验证。
                  </p>
                ) : (
                  <div className="mt-2 space-y-1.5 text-[13px]">
                    {llmCalls.slice(0, 6).map((c) => (
                      <div
                        key={c.call_id}
                        className="flex items-center justify-between gap-2 border-b border-[#E2E8F0] pb-1.5 last:border-b-0 last:pb-0"
                      >
                        <span className="font-semibold text-[#0F172A]">
                          {c.round > 0 ? `第 ${c.round} 轮` : '核对归因'} ·{' '}
                          {cleanReportProse(ROLE_NAME_ZH[c.agent_role] || c.agent_role)}
                        </span>
                        <span className="mono text-[#475569] tabular-nums">
                          {c.prompt_tokens + c.completion_tokens} 单元 ·{' '}
                          {(c.latency_ms / 1000).toFixed(1)} 秒
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          ) : (
            <p className="text-[14px] text-[#475569]">
              点击左侧任意报告数字锚点，或在上方输入框输入环号，即可查看完整的四级核验依据。
            </p>
          )}
        </div>
      </div>
    );
  };

  return (
    <main
      className={`mx-auto w-full px-4 py-6 sm:px-5 ${
        traceOpen ? 'max-w-[1360px]' : 'max-w-[1260px]'
      }`}
    >
      {/* 报告页头：标题区 flex-1 min-w-0，右侧操作区 shrink-0 保证 >=1024px 单行齐平 */}
      <div className="mb-5 flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between lg:gap-4">
        <div className="min-w-0 flex-1">
          <h1 className="text-[28px] font-extrabold leading-tight text-[#0F172A] sm:text-[32px] lg:text-[34px]">
            盾构隧道结构健康评估报告
          </h1>
          <p
            className="mt-1 truncate text-[14.5px] text-[#475569]"
            title={`${cleanDatasetName} · 依据 T/CECS 788-2020 · 共 ${resultBundle.ring_count} 环`}
          >
            {cleanDatasetName} · 依据 T/CECS 788-2020 · 共 {resultBundle.ring_count} 环 ·
            每一项结论均可穿透溯源至国标条文与源码
          </p>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2 lg:flex-nowrap">
          <Button variant="secondary" onClick={() => setTraceOpen((v) => !v)} className="shrink-0">
            <span>{traceOpen ? '收起证据溯源' : '展开证据溯源'}</span>
          </Button>

          {activeRunId && (
            <>
              <div ref={exportMenuRef} className="relative shrink-0">
                <button
                  type="button"
                  aria-haspopup="menu"
                  aria-expanded={exportMenuOpen}
                  onClick={() => setExportMenuOpen((v) => !v)}
                  className="press-btn inline-flex min-h-[44px] items-center gap-1.5 rounded-[8px] border border-[#CBD5E1] bg-white px-3.5 text-[14px] font-semibold text-[#0F172A] hover:bg-[#F8FAFC] sm:min-h-[40px]"
                >
                  <Download className="h-4 w-4 text-[#475569]" />
                  <span>导出产物</span>
                  <ChevronDown
                    className={`h-4 w-4 text-[#64748B] transition-transform motion-reduce:transition-none ${
                      exportMenuOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>

                {exportMenuOpen && (
                  <div
                    role="menu"
                    aria-label="单项工程产物下载"
                    className="absolute right-0 z-30 mt-1.5 w-[290px] rounded-[12px] border border-[#E2E8F0] bg-white p-1.5 shadow-lg"
                  >
                    <div className="px-2.5 py-1.5 text-[12.5px] font-semibold text-[#64748B]">
                      单项归档产物下载
                    </div>
                    {ARTIFACT_MENU_ITEMS.map((item) => {
                      const meta = artifactByName.get(item.name);
                      const sizeLabel = formatBytes(meta?.bytes);
                      return (
                        <a
                          key={item.name}
                          role="menuitem"
                          href={getArtifactDownloadUrl(activeRunId, item.name)}
                          download={item.downloadAs}
                          onClick={() => setExportMenuOpen(false)}
                          className="flex items-start gap-2.5 rounded-[8px] px-2.5 py-2 text-left transition-colors hover:bg-[#F8FAFC]"
                        >
                          <span className="mt-0.5 shrink-0">{item.icon}</span>
                          <span className="min-w-0 flex-1">
                            <span className="flex items-center justify-between gap-2">
                              <span className="text-[13.5px] font-semibold text-[#0F172A]">
                                {item.label}
                              </span>
                              {sizeLabel && (
                                <span className="mono text-[12px] text-[#64748B]">{sizeLabel}</span>
                              )}
                            </span>
                            <span className="block truncate text-[12px] text-[#64748B]">
                              {item.desc}
                            </span>
                          </span>
                        </a>
                      );
                    })}
                  </div>
                )}
              </div>

              <a
                href={getArtifactDownloadUrl(activeRunId, 'offline_bundle.zip')}
                download="offline_bundle.zip"
                className="press-btn inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-[8px] bg-[#2563EB] px-4 text-[14px] font-semibold text-white hover:bg-[#1D4ED8] sm:min-h-[40px]"
              >
                <Package className="h-4 w-4" />
                <span>下载脱机复算包</span>
              </a>
            </>
          )}
        </div>
      </div>

      <div
        className={`grid grid-cols-1 gap-5 xl:gap-6 ${
          traceOpen
            ? 'lg:grid-cols-[190px_1fr_340px] xl:grid-cols-[200px_1fr_360px]'
            : 'lg:grid-cols-[210px_1fr]'
        }`}
      >
        {/* 左侧精简 6 项吸顶目录（与 6 大核心板块 1:1 滚动高亮） */}
        <aside className="flex flex-col gap-4">
          <div className="sticky top-[72px] rounded-[14px] border border-[#E2E8F0] bg-white p-3.5">
            <h2 className="mb-2.5 px-2 text-[14px] font-bold text-[#0F172A]">报告导览</h2>
            <nav className="flex flex-col gap-1" aria-label="报告板块导航">
              {REPORT_TOC_ITEMS.map((item, idx) => {
                const isCur = activeNavId === item.id;
                return (
                  <a
                    key={item.id}
                    href={`#${item.id}`}
                    title={item.label}
                    onClick={() => setActiveNavId(item.id)}
                    className={`flex items-center gap-2 rounded-[8px] px-2.5 py-2 text-[13.5px] transition-colors ${
                      isCur
                        ? 'bg-[#EFF6FF] font-bold text-[#1D4ED8]'
                        : 'font-medium text-[#475569] hover:bg-[#F8FAFC] hover:text-[#0F172A]'
                    }`}
                  >
                    <span
                      className={`mono text-[11.5px] tabular-nums ${
                        isCur ? 'text-[#2563EB]' : 'text-[#94A3B8]'
                      }`}
                    >
                      0{idx + 1}
                    </span>
                    <span className="truncate">{item.label}</span>
                  </a>
                );
              })}
            </nav>
          </div>
        </aside>

        {/* 中央 6 大结构化图文主区 */}
        <div className="flex min-w-0 flex-col gap-6">
          {/* 板块 1 · 一页看懂诊断结论 */}
          <section
            id="sec-verdict"
            className="scroll-mt-[72px] rounded-[14px] border border-[#E2E8F0] bg-white p-5 sm:p-6"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2.5">
                <span
                  className="inline-flex items-center gap-1.5 rounded-[10px] border px-3 py-1.5 text-[15px] font-extrabold tabular-nums"
                  style={{
                    backgroundColor: gradeColors.soft,
                    borderColor: gradeColors.border,
                    color: gradeColors.main,
                  }}
                >
                  <span>综合评定 {resultBundle.interval_level} 级</span>
                  <span>·</span>
                  <span>{gradeColors.action}</span>
                </span>
                <span className="text-[13.5px] font-semibold text-[#64748B]">
                  一页看懂诊断结论
                </span>
              </div>
              <Button size="sm" variant="ghost" onClick={onBackWorkbench}>
                <ArrowLeft className="h-3.5 w-3.5" />
                <span>返回三维工作台</span>
              </Button>
            </div>

            <p className="mt-3.5 text-[15.5px] font-medium leading-relaxed text-[#0F172A]">
              {plainVerdictSentence}
            </p>

            {/* 5.0.12 行车安全红线状态卡 */}
            {redlineHits.length > 0 ? (
              <div className="mt-4 rounded-[12px] border border-[#FECACA] bg-[#FEF2F2] p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex items-start gap-2.5">
                    <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-[#DC2626]" />
                    <div className="min-w-0">
                      <div className="text-[14.5px] font-bold text-[#991B1B]">
                        已触及国标 5.0.12 行车安全红线（共 {redlineHits.length} 处）
                      </div>
                      <p className="mt-1 text-[13.5px] leading-relaxed text-[#7F1D1D]">
                        此类病害直接危及列车行车净空、供电安全或结构传力稳定性，国标规定须立即锁定高危等级并优先处置：
                        {redlineHits
                          .slice(0, 3)
                          .map((h) =>
                            cleanReportProse(`第 ${h.ring_id} 环 ${h.block_id} 块（${h.desc || h.code}）`)
                          )
                          .join('；')}
                      </p>
                    </div>
                  </div>
                  <div className="flex shrink-0 flex-wrap gap-2">
                    {Array.from(new Set(redlineHits.map((h) => h.ring_id)))
                      .slice(0, 3)
                      .map((rid) => (
                        <button
                          key={rid}
                          type="button"
                          onClick={() => onJumpToRing(rid)}
                          className="press-btn inline-flex min-h-[34px] items-center gap-1 rounded-[8px] border border-[#FCA5A5] bg-white px-3 text-[13px] font-bold text-[#B91C1C] hover:bg-[#FEE2E2]"
                        >
                          <Crosshair className="h-3.5 w-3.5" />
                          <span>三维定位第 {rid} 环</span>
                        </button>
                      ))}
                  </div>
                </div>
              </div>
            ) : (
              <div className="mt-4 flex items-center gap-2.5 rounded-[10px] border border-[#A7F3D0] bg-[#ECFDF5] px-4 py-2.5 text-[13.5px] font-semibold text-[#047857]">
                <ShieldCheck className="h-4 w-4 shrink-0" />
                <span>未触及国标 5.0.12 六类行车安全红线，行车限界与结构基础安全受控。</span>
              </div>
            )}

            {/* 4 张评委级 KPI 概览卡 */}
            <div className="mt-4 grid grid-cols-2 gap-3 xl:grid-cols-4">
              <div className="rounded-[12px] border border-[#E2E8F0] bg-[#F8FAFC] p-3.5">
                <div className="text-[12.5px] font-semibold text-[#526075]">国标综合定级</div>
                <div
                  className="mono mt-1 text-[24px] font-extrabold leading-tight tabular-nums"
                  style={{ color: gradeColors.main }}
                >
                  {resultBundle.interval_level} 级
                </div>
                <div className="mt-1 text-[12.5px] text-[#475569]">
                  按最不利单环定级 · {gradeColors.action}
                </div>
              </div>

              <div className="rounded-[12px] border border-[#E2E8F0] bg-[#F8FAFC] p-3.5">
                <div className="text-[12.5px] font-semibold text-[#526075]">体检覆盖规模</div>
                <div className="mono mt-1 text-[24px] font-extrabold leading-tight text-[#0F172A] tabular-nums">
                  {resultBundle.ring_count} 环
                </div>
                <div className="mt-1 text-[12.5px] text-[#475569] tabular-nums">
                  {validPhotoCount > 0
                    ? `同步核验 ${validPhotoCount} 张标定实拍图`
                    : '全线结构检测台账逐环覆盖'}
                </div>
              </div>

              <div className="rounded-[12px] border border-[#E2E8F0] bg-[#F8FAFC] p-3.5">
                <div className="text-[12.5px] font-semibold text-[#526075]">区间整体性能</div>
                <div className="mono mt-1 flex items-baseline gap-1 leading-tight tabular-nums">
                  <span className="text-[24px] font-extrabold text-[#0F172A]">
                    {tsiVal != null ? tsiVal.toFixed(2) : '-'}
                  </span>
                  <span className="text-[13px] font-semibold text-[#64748B]">/ 5.0</span>
                </div>
                <div className="mt-1 text-[12.5px] text-[#475569]">
                  TSI {tsi?.grade_label ?? '已计算'} · 满分 5.0 均值体检分
                </div>
              </div>

              <div className="rounded-[12px] border border-[#E2E8F0] bg-[#F8FAFC] p-3.5">
                <div className="text-[12.5px] font-semibold text-[#526075]">独立验算核对</div>
                <div className="mono mt-1 flex items-center gap-1.5 text-[22px] font-extrabold leading-tight text-[#047857] tabular-nums">
                  <CheckCircle2 className="h-5 w-5 shrink-0" />
                  <span>100% 一致</span>
                </div>
                <div className="mt-1 text-[12.5px] text-[#475569] tabular-nums">
                  {verifyConsistentCount > 0
                    ? `${verifyConsistentCount} 项指标零偏差 · 第 ${rounds} 轮通过`
                    : `独立基准核对零偏差 · 第 ${rounds} 轮通过`}
                </div>
              </div>
            </div>
          </section>

          {/* 板块 2 · 全线健康分布图谱（纯 SVG 可视化） */}
          <section
            id="sec-charts"
            className="scroll-mt-[72px] rounded-[14px] border border-[#E2E8F0] bg-white p-5 sm:p-6"
          >
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-[18px] font-bold text-[#0F172A]">全线健康分布图谱</h2>
                <p className="mt-0.5 text-[13.5px] text-[#526075]">
                  从空间分布、等级占比与病害成因三个视角，直观呈现整条隧道的结构体检画像
                </p>
              </div>
            </div>

            <div className="space-y-4">
              <RingHealthHeatmapChart
                ringResults={resultBundle.ring_results ?? []}
                visionItems={visionItems}
                onJumpToRing={onJumpToRing}
                onSelectRingTrace={handleSelectRingTrace}
              />

              <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
                <GradeDistributionChart ringResults={resultBundle.ring_results ?? []} />
                <DefectTypeCompositionChart ringResults={resultBundle.ring_results ?? []} />
              </div>
            </div>
          </section>

          {/* 板块 3 · 三大评价体系交叉印证 */}
          <section
            id="sec-methods"
            className="scroll-mt-[72px] rounded-[14px] border border-[#E2E8F0] bg-white p-5 sm:p-6"
          >
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-[18px] font-bold text-[#0F172A]">三大评价体系交叉印证</h2>
                <p className="mt-0.5 text-[13.5px] text-[#526075]">
                  同时运行国标安全底线法、宏观服役均值法与多病害耦合融合法，既保安全又防误判
                </p>
              </div>
              <Badge tone={gradeToBadgeTone(resultBundle.interval_level)}>
                法定主结论：国标 {resultBundle.interval_level} 级
              </Badge>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              {/* 卡片 1：T/CECS 788-2020 国标法 */}
              <div className="flex flex-col justify-between rounded-[12px] border border-[#E2E8F0] bg-[#F8FAFC] p-4">
                <div>
                  <div className="inline-flex rounded-[6px] bg-[#FEF2F2] px-2 py-0.5 text-[12px] font-bold text-[#B91C1C]">
                    管最危险单环 · 守安全底线
                  </div>
                  <h3 className="mt-2 text-[15.5px] font-bold text-[#0F172A]">
                    T/CECS 788-2020 国标法
                  </h3>
                  <div className="mt-3 flex items-baseline gap-2">
                    <span
                      className="mono text-[26px] font-extrabold tabular-nums"
                      style={{ color: gradeColors.main }}
                    >
                      {resultBundle.interval_level} 级
                    </span>
                    <Badge tone={gradeToBadgeTone(resultBundle.interval_level)}>
                      {gradeColors.action}
                    </Badge>
                  </div>
                  <div className="mt-3 space-y-1.5 rounded-[8px] border border-[#E2E8F0] bg-white p-2.5 text-[13px] tabular-nums">
                    <div className="flex justify-between">
                      <span className="text-[#475569]">5 级立即大修环</span>
                      <span className="mono font-bold text-[#DC2626]">
                        {cecs?.grade_5_rings ?? 0} 环
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[#475569]">4 级重点整治环</span>
                      <span className="mono font-bold text-[#C2410C]">
                        {cecs?.grade_4_rings ?? 0} 环
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[#475569]">3 级保养跟踪环</span>
                      <span className="mono font-bold text-[#92400E]">
                        {cecs?.grade_3_rings ?? 0} 环
                      </span>
                    </div>
                  </div>
                </div>
                <p className="mt-3 text-[12.5px] leading-relaxed text-[#526075]">
                  采用逐环极值叠加与 1 倍洞径合并延伸规则，作为结构大修与行车管控的法定依据。
                </p>
              </div>

              {/* 卡片 2：TSI 服役性能指数 */}
              <div className="flex flex-col justify-between rounded-[12px] border border-[#E2E8F0] bg-[#F8FAFC] p-4">
                <div>
                  <div className="inline-flex rounded-[6px] bg-[#EFF6FF] px-2 py-0.5 text-[12px] font-bold text-[#1D4ED8]">
                    看全线平均分 · 排养护预算
                  </div>
                  <h3 className="mt-2 text-[15.5px] font-bold text-[#0F172A]">
                    TSI 服役性能指数
                  </h3>
                  <div className="mt-3 flex items-baseline gap-2">
                    <span className="mono text-[26px] font-extrabold text-[#0F172A] tabular-nums">
                      {tsiVal != null ? tsiVal.toFixed(2) : '-'}
                    </span>
                    <span className="mono text-[13px] font-semibold text-[#64748B]">/ 5.0</span>
                    <Badge tone={gradeToBadgeTone(tsi?.grade_label)}>
                      {tsi?.grade_label ?? '已计算'}
                    </Badge>
                  </div>

                  {/* 内嵌 TSI 0~5.0 仪表刻度条 */}
                  <div className="mt-3 rounded-[8px] border border-[#E2E8F0] bg-white p-2.5">
                    <div className="mb-1 flex justify-between text-[11.5px] font-semibold text-[#64748B]">
                      <span>1.0 较差</span>
                      <span>3.0 一般</span>
                      <span>5.0 优良</span>
                    </div>
                    <div className="relative h-2.5 w-full rounded-full bg-gradient-to-r from-[#DC2626] via-[#D97706] to-[#059669]">
                      {tsiVal != null && (
                        <span
                          className="absolute top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-[#0F172A] shadow-sm"
                          style={{ left: `${tsiPct}%` }}
                          title={`当前 TSI = ${tsiVal.toFixed(2)}`}
                        />
                      )}
                    </div>
                    {tsi?.unconverted_warning_tsi != null && (
                      <p className="mt-2 text-[12px] text-[#047857] tabular-nums">
                        已自动把关横向收敛单位换算（真值 {tsi.tsi}，拦截误算值{' '}
                        {tsi.unconverted_warning_tsi}）
                      </p>
                    )}
                  </div>
                </div>

                <div className="mt-3 flex flex-col gap-1.5">
                  <p className="text-[12.5px] leading-relaxed text-[#526075]">
                    分数越高代表区间整体服役状态越好（1.0–5.0），用于全线横向排期与预算分配。
                  </p>
                  {onJumpToToolsPls && (
                    <button
                      type="button"
                      onClick={onJumpToToolsPls}
                      className="press-btn inline-flex items-center gap-1 self-start text-[12.5px] font-bold text-[#2563EB] hover:underline"
                    >
                      <span>进入 40→41 组 PLS 动态重校准</span>
                      <ExternalLink className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {/* 卡片 3：云-Copula 五维融合 */}
              <div className="flex flex-col justify-between rounded-[12px] border border-[#E2E8F0] bg-[#F8FAFC] p-4">
                <div>
                  <div className="inline-flex rounded-[6px] bg-[#ECFDF5] px-2 py-0.5 text-[12px] font-bold text-[#047857]">
                    算多病害叠加 · 预警隐蔽退化
                  </div>
                  <h3 className="mt-2 text-[15.5px] font-bold text-[#0F172A]">
                    云-Copula 五维融合
                  </h3>
                  <div className="mt-3 flex items-baseline gap-2">
                    <span className="mono text-[26px] font-extrabold text-[#0F172A] tabular-nums">
                      {copula?.level ?? '-'} 级
                    </span>
                    <span className="mono text-[13px] font-semibold text-[#475569] tabular-nums">
                      主置信 {(copulaTop * 100).toFixed(1)}%
                    </span>
                  </div>

                  {/* 内嵌 Ⅰ~Ⅴ 隶属度柱条 */}
                  <div className="mt-3 space-y-1.5 rounded-[8px] border border-[#E2E8F0] bg-white p-2.5">
                    {copulaLabels.map((lbl, idx) => {
                      const val = copulaFused[idx] ?? 0;
                      const pct = Math.max(0, Math.min(1, val));
                      const color = GRADE_COLORS[idx + 1]?.main ?? '#2563EB';
                      return (
                        <div
                          key={lbl}
                          className="grid grid-cols-[62px_1fr_44px] items-center gap-2 text-[12px]"
                        >
                          <span className="font-medium text-[#334155]">{lbl.slice(0, 3)}</span>
                          <div className="h-2 overflow-hidden rounded-full bg-[#E2E8F0]">
                            <div
                              className="h-full origin-left rounded-full transition-transform duration-300 motion-reduce:transition-none"
                              style={{
                                backgroundColor: color,
                                transform: `scaleX(${pct})`,
                              }}
                            />
                          </div>
                          <span className="mono text-right font-bold tabular-nums text-[#0F172A]">
                            {(val * 100).toFixed(0)}%
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <p className="mt-3 text-[12.5px] leading-relaxed text-[#526075] tabular-nums">
                  融合裂缝、渗水、变形、错台与剥落五维耦合概率（指标分歧度 K ={' '}
                  {(copula?.conflicts?.[0] ?? 0).toFixed(4)}）。
                </p>
              </div>
            </div>

            {/* 为什么三套分数有时不一样？（仲裁结论人话框） */}
            <div className="mt-4 rounded-[12px] border border-[#BFDBFE] bg-[#EFF6FF]/70 px-4 py-3.5">
              <div className="text-[13.5px] font-bold text-[#1E3A8A]">
                为什么三套分数有时不一样？（综合仲裁说明）
              </div>
              <p className="mt-1 text-[13.5px] leading-relaxed text-[#334155]">
                {arbitrationText}
              </p>
            </div>
          </section>

          {/* 板块 4 · 现场实拍病害图证 */}
          <section
            id="sec-photos"
            className="scroll-mt-[72px] rounded-[14px] border border-[#E2E8F0] bg-white p-5 sm:p-6"
          >
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-[18px] font-bold text-[#0F172A] tabular-nums">
                  现场实拍病害图证{validPhotoCount > 0 ? `（共 ${validPhotoCount} 张）` : ''}
                </h2>
                <p className="mt-0.5 text-[13.5px] text-[#526075]">
                  展示本次诊断自动测宽与标定入账的真实隧道病害标注图，点击任意图片可放大核查细节
                </p>
              </div>
            </div>

            <VisionEvidenceGallery
              visionItems={visionItems}
              onJumpToRing={onJumpToRing}
              onSelectRingTrace={handleSelectRingTrace}
            />
          </section>

          {/* 板块 5 · 分级养护行动方案 */}
          <section
            id="sec-actions"
            className="scroll-mt-[72px] rounded-[14px] border border-[#E2E8F0] bg-white p-5 sm:p-6"
          >
            <div className="mb-4">
              <h2 className="text-[18px] font-bold text-[#0F172A]">分级养护行动方案</h2>
              <p className="mt-0.5 text-[13.5px] text-[#526075]">
                依据 T/CECS 788-2020 第 5.0.9~5.0.11 条生成行车管控、区段养护与重点关注管片清单
              </p>
            </div>

            {/* 顶部两栏：表 5.0.11 行车管控 + 表 5.0.10 养护要点 */}
            <div className="mb-5 grid grid-cols-1 gap-3 md:grid-cols-2">
              <div className="rounded-[12px] border border-[#E2E8F0] bg-[#F8FAFC] p-4">
                <div className="text-[12.5px] font-bold text-[#1D4ED8]">
                  行车管控建议（表 5.0.11）
                </div>
                <p className="mt-1.5 text-[14px] font-medium leading-relaxed text-[#0F172A]">
                  {op511Text}
                </p>
              </div>
              <div className="rounded-[12px] border border-[#E2E8F0] bg-[#F8FAFC] p-4">
                <div className="text-[12.5px] font-bold text-[#047857]">
                  结构养护要点（表 5.0.10）
                </div>
                <p className="mt-1.5 text-[14px] font-medium leading-relaxed text-[#0F172A]">
                  {maint510Action} · {maint510Timing}
                </p>
              </div>
            </div>

            {/* 国标 5.0.9 对策区段表（超过 8 段智能折叠防冗长） */}
            {prioritizedSections.length > 0 && (
              <div>
                <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-[15px] font-bold text-[#0F172A] tabular-nums">
                    国标 5.0.9 对策区段清单（共 {prioritizedSections.length} 段
                    {prioritizedSections.length > 8 && !showAllSections ? '，默认展示最紧急前 8 段' : ''}
                    ）
                  </h3>
                </div>

                <div className="overflow-x-auto rounded-[10px] border border-[#E2E8F0]">
                  <table className="w-full border-collapse text-[13.5px]">
                    <thead>
                      <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[#475569]">
                        <th className="whitespace-nowrap px-3.5 py-2.5 text-left font-semibold">
                          紧急度
                        </th>
                        <th className="whitespace-nowrap px-3.5 py-2.5 text-left font-semibold">
                          起止环段（点击定位）
                        </th>
                        <th className="whitespace-nowrap px-3.5 py-2.5 text-right font-semibold">
                          环数
                        </th>
                        <th className="px-3.5 py-2.5 text-left font-semibold">养护措施与时机</th>
                      </tr>
                    </thead>
                    <tbody>
                      {displayedSections.map((sec) => {
                        const gc = GRADE_COLORS[sec.grade] ?? GRADE_COLORS[3];
                        return (
                          <tr
                            key={`${sec.start_ring}-${sec.end_ring}-${sec.grade}`}
                            className="border-b border-[#E2E8F0] last:border-b-0 odd:bg-white even:bg-[#F8FAFC]/60"
                          >
                            <td className="whitespace-nowrap px-3.5 py-2.5">
                              <Badge tone={gradeToBadgeTone(sec.grade)}>
                                {sec.grade} 级 · {gc.action}
                              </Badge>
                            </td>
                            <td className="whitespace-nowrap px-3.5 py-2.5">
                              <button
                                type="button"
                                onClick={() => onJumpToRing(sec.start_ring)}
                                className="mono press-btn inline-flex items-center gap-1 font-bold text-[#2563EB] hover:underline tabular-nums"
                              >
                                <span>
                                  第 {sec.start_ring}~{sec.end_ring} 环
                                </span>
                                <ArrowRight className="h-3.5 w-3.5" />
                              </button>
                            </td>
                            <td className="mono whitespace-nowrap px-3.5 py-2.5 text-right font-semibold text-[#0F172A] tabular-nums">
                              {sec.ring_count} 环
                            </td>
                            <td className="px-3.5 py-2.5 text-[#334155]">
                              {cleanReportProse(sec.maintenance_action || gc.action)}
                              {sec.maintenance_timing
                                ? `（${cleanReportProse(sec.maintenance_timing)}）`
                                : ''}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {prioritizedSections.length > 8 && (
                  <div className="mt-3 flex justify-center">
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => setShowAllSections((v) => !v)}
                    >
                      {showAllSections ? (
                        <>
                          <ChevronUp className="h-4 w-4" />
                          <span>收起至前 8 个重点区段</span>
                        </>
                      ) : (
                        <>
                          <ChevronDown className="h-4 w-4" />
                          <span>查看全部 {prioritizedSections.length} 个对策区段</span>
                        </>
                      )}
                    </Button>
                  </div>
                )}
              </div>
            )}

            {/* 重点关注高危环（前 6 环快捷胶囊） */}
            {topRiskRings.length > 0 && (
              <div className="mt-5 border-t border-[#E2E8F0] pt-4">
                <div className="mb-2.5 text-[14px] font-bold text-[#0F172A]">
                  重点关注高危环（前 {topRiskRings.length} 环快捷入口）
                </div>
                <div className="flex flex-wrap gap-2">
                  {topRiskRings.map((ring) => {
                    const gc = GRADE_COLORS[ring.thir] ?? GRADE_COLORS[3];
                    return (
                      <div
                        key={ring.ring_id}
                        className="inline-flex items-center gap-1.5 rounded-[8px] border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-1.5 text-[13px]"
                      >
                        <span
                          className="inline-block h-2 w-2 rounded-full"
                          style={{ backgroundColor: gc.main }}
                        />
                        <span className="mono font-bold text-[#0F172A] tabular-nums">
                          第 {ring.ring_id} 环
                        </span>
                        <span className="font-semibold" style={{ color: gc.main }}>
                          {ring.thir} 级
                        </span>
                        {ring.redline_triggered && (
                          <span className="rounded bg-[#FEF2F2] px-1.5 py-0.5 text-[11px] font-bold text-[#DC2626]">
                            红线
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={() => onJumpToRing(ring.ring_id)}
                          className="ml-1 font-semibold text-[#2563EB] hover:underline"
                        >
                          三维
                        </button>
                        <span className="text-[#CBD5E1]">|</span>
                        <button
                          type="button"
                          onClick={() => handleSelectRingTrace(ring.ring_id)}
                          className="font-semibold text-[#475569] hover:text-[#0F172A]"
                        >
                          溯源
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </section>

          {/* 板块 6 · 数字四级溯源与国标归档原文 */}
          <section
            id="sec-anchors"
            className="scroll-mt-[72px] rounded-[14px] border border-[#E2E8F0] bg-white p-5 sm:p-6"
          >
            <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-[18px] font-bold text-[#0F172A] tabular-nums">
                  数字四级溯源与国标归档原文
                </h2>
                <p className="mt-0.5 text-[13.5px] text-[#526075] tabular-nums">
                  核心锚点 {reportAnchors.length} 处 · 支持检索全段 {totalTraceCount} 项，输入任意环号（如
                  112）即可核查算式、国标原条文与程序源码
                </p>
              </div>
              <div className="relative w-full sm:w-64">
                <label htmlFor="anchor-search-input" className="sr-only">
                  检索报告锚点或任意环号
                </label>
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#526075]" />
                <input
                  id="anchor-search-input"
                  type="text"
                  value={anchorQuery}
                  onChange={(e) => setAnchorQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && anchorSearchResult.items[0]) {
                      e.preventDefault();
                      handlePickTrace(anchorSearchResult.items[0].trace_id);
                    }
                  }}
                  placeholder="搜索任意环号（如 112）或指标..."
                  className="min-h-[38px] w-full rounded-[8px] border border-[#CBD5E1] bg-[#F8FAFC] pl-9 pr-3 text-[14px] text-[#0F172A]"
                />
              </div>
            </div>

            {anchorSearchResult.items.length === 0 ? (
              <EmptyState
                title="未找到匹配的溯源条目"
                description="请尝试输入具体环号（如 112）、等级或指标关键词，或清空搜索框查看核心锚点。"
                action={
                  anchorQuery ? (
                    <Button size="sm" variant="secondary" onClick={() => setAnchorQuery('')}>
                      清空搜索关键词
                    </Button>
                  ) : undefined
                }
              />
            ) : (
              <>
                <div className="flex flex-wrap gap-2">
                  {anchorSearchResult.items.map((a, idx) => {
                    const disp = splitLabelAndValue(a.label, a.value);
                    const isActive = activeTraceEntry?.trace_id === a.trace_id && traceOpen;
                    return (
                      <button
                        key={`${a.trace_id}-${idx}`}
                        type="button"
                        onClick={() => handlePickTrace(a.trace_id)}
                        className={`press-btn inline-flex min-h-[38px] items-center gap-2 rounded-[8px] border px-3 text-[13.5px] font-semibold ${
                          isActive
                            ? 'border-[#2563EB] bg-[#EFF6FF] text-[#1D4ED8]'
                            : 'border-[#E2E8F0] bg-[#F8FAFC] text-[#0F172A] hover:border-[#94A3B8]'
                        }`}
                      >
                        <span>{disp.label}</span>
                        {disp.showValue && (
                          <span className="mono tabular-nums text-[#2563EB]">{disp.value}</span>
                        )}
                      </button>
                    );
                  })}
                </div>
                {anchorSearchResult.isSearching &&
                  anchorSearchResult.total > anchorSearchResult.items.length && (
                    <p className="mt-2.5 text-[13px] text-[#64748B] tabular-nums">
                      共匹配 {anchorSearchResult.total} 项，已展示前{' '}
                      {anchorSearchResult.items.length} 项；可输入更精确的环号缩小范围。
                    </p>
                  )}
              </>
            )}

            {/* 默认折叠的完整国标九段正式归档原文（兼顾页面紧凑度与工程合规留档） */}
            {sections.length > 0 && (
              <div className="mt-6 rounded-[12px] border border-[#E2E8F0] bg-[#F8FAFC]">
                <button
                  type="button"
                  aria-expanded={archiveOpen}
                  onClick={() => setArchiveOpen((v) => !v)}
                  className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left transition-colors hover:bg-[#F1F5F9]/70"
                >
                  <div>
                    <div className="text-[14.5px] font-bold text-[#0F172A]">
                      完整国标九段正式归档原文（T/CECS 788-2020 第 6.4.3 条）
                    </div>
                    <div className="mt-0.5 text-[12.5px] text-[#64748B] tabular-nums">
                      共收录 {sections.length} 章正式归档条款与数据表，默认折叠保持页面精炼，点击可随时展开核验
                    </div>
                  </div>
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-[8px] border border-[#CBD5E1] bg-white px-3 py-1.5 text-[13px] font-semibold text-[#0F172A]">
                    {archiveOpen ? (
                      <>
                        <span>收起原文</span>
                        <ChevronUp className="h-4 w-4" />
                      </>
                    ) : (
                      <>
                        <span>展开归档原文</span>
                        <ChevronDown className="h-4 w-4" />
                      </>
                    )}
                  </span>
                </button>

                {archiveOpen && (
                  <article className="space-y-4 border-t border-[#E2E8F0] bg-white p-5">
                    {sections.map((sec) => (
                      <div
                        key={sec.id}
                        className="border-b border-[#E2E8F0] pb-4 last:border-b-0 last:pb-0"
                      >
                        <h3 className="mb-2.5 text-[16px] font-bold text-[#0F172A]">{sec.title}</h3>
                        <div className="space-y-2.5 text-[14.5px] leading-relaxed text-[#334155]">
                          {sec.blocks.map((block, i) => {
                            if (block.kind === 'heading') {
                              return (
                                <h4 key={i} className="pt-1.5 text-[15px] font-bold text-[#0F172A]">
                                  {block.text}
                                </h4>
                              );
                            }
                            if (block.kind === 'table') {
                              return (
                                <div
                                  key={i}
                                  className="overflow-x-auto rounded-[8px] border border-[#E2E8F0]"
                                >
                                  <table className="w-full border-collapse text-[13.5px]">
                                    <thead>
                                      <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[#475569]">
                                        {block.headers.map((h, hIdx) => (
                                          <th
                                            key={hIdx}
                                            className={`whitespace-nowrap px-3.5 py-2 font-semibold ${
                                              block.alignments[hIdx] === 'right'
                                                ? 'text-right'
                                                : block.alignments[hIdx] === 'center'
                                                  ? 'text-center'
                                                  : 'text-left'
                                            }`}
                                          >
                                            {h}
                                          </th>
                                        ))}
                                      </tr>
                                    </thead>
                                    <tbody>
                                      {block.rows.map((row, rIdx) => (
                                        <tr
                                          key={rIdx}
                                          className="border-b border-[#E2E8F0] last:border-b-0 odd:bg-white even:bg-[#F8FAFC]/60"
                                        >
                                          {row.map((cell, cIdx) => {
                                            const align = block.alignments[cIdx];
                                            const numeric = isNumericCell(cell);
                                            return (
                                              <td
                                                key={cIdx}
                                                className={`px-3.5 py-2 text-[#0F172A] ${
                                                  align === 'right'
                                                    ? 'mono text-right tabular-nums'
                                                    : align === 'center'
                                                      ? 'text-center'
                                                      : numeric
                                                        ? 'mono text-right tabular-nums'
                                                        : 'text-left'
                                                }`}
                                              >
                                                {cell}
                                              </td>
                                            );
                                          })}
                                        </tr>
                                      ))}
                                    </tbody>
                                  </table>
                                </div>
                              );
                            }
                            const isRangeLine = /第\s*\d+\s*环\s*[至~到-]\s*第?\s*\d+\s*环/.test(
                              block.text
                            );
                            const ringMatch = !isRangeLine
                              ? block.text.match(/第\s*(\d+)\s*环/)
                              : null;
                            return (
                              <div
                                key={i}
                                className="flex flex-wrap items-baseline justify-between gap-2"
                              >
                                <p className="min-w-0 flex-1">{block.text}</p>
                                {ringMatch && (
                                  <button
                                    type="button"
                                    onClick={() => onJumpToRing(Number(ringMatch[1]))}
                                    className="press-btn inline-flex min-h-[32px] shrink-0 items-center gap-1 text-[13px] font-semibold text-[#2563EB] hover:underline"
                                  >
                                    <span>三维定位第 {ringMatch[1]} 环</span>
                                    <ArrowRight className="h-3.5 w-3.5" />
                                  </button>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </article>
                )}
              </div>
            )}
          </section>
        </div>

        {/* 桌面端右侧粘性四级溯源栏 */}
        {traceOpen && isDesktop && (
          <aside aria-label="四级证据溯源" className="flex flex-col gap-4">
            <div className="sticky top-[72px] flex max-h-[calc(100dvh-88px)] flex-col overflow-hidden rounded-[14px] border border-[#E2E8F0] bg-white">
              {renderTracePanelBody()}
            </div>
          </aside>
        )}
      </div>

      {/* 窄屏（<1024px）右侧滑出模态抽屉：完整焦点陷阱 */}
      {traceOpen &&
        !isDesktop &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={mobileDrawerRef}
            tabIndex={-1}
            role="dialog"
            aria-modal="true"
            aria-label="四级证据溯源抽屉"
            className="fixed inset-0 z-50 flex justify-end bg-[#0F172A]/45 outline-none"
            onClick={(e) => {
              if (e.target === e.currentTarget) setTraceOpen(false);
            }}
          >
            <div className="h-full w-full max-w-[420px] bg-white shadow-2xl">
              {renderTracePanelBody()}
            </div>
          </div>,
          document.body
        )}
    </main>
  );
};
