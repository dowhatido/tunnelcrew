import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  ArrowDown,
  ArrowUp,
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  GitCompare,
  Play,
  RefreshCw,
  ShieldCheck,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { probeProvider, refitTsiPls, runStabilityBenchmark, saveProviders } from '../../api';
import { FAULT_MODES, ROLE_NAME_ZH, RUN_STATUS_META } from '../../constants';
import type {
  CompareRunsResponse,
  DatasetSummary,
  PlsRefitResponse,
  ProvidersResponse,
  RoleOverrideValue,
  RulesResponse,
  RunSummary,
  StabilityBenchmarkResponse,
} from '../../types';
import { sanitizeEngineeringText } from '../../utils/sanitizeText';
import { Badge, Button, EmptyState } from '../ui/Primitives';

type ToolsTab = 'history' | 'rules' | 'debug';
type AgentRoleKey = 'vision' | 'planner' | 'coder' | 'reviewer' | 'reporter';

const PAGE_SIZE = 8;
const AGENT_ROLES: readonly AgentRoleKey[] = ['vision', 'planner', 'coder', 'reviewer', 'reporter'];

const TAB_ITEMS: Array<{ id: ToolsTab; label: string; icon: React.ReactNode }> = [
  { id: 'history', label: '历史与对比', icon: <Archive className="h-4 w-4" /> },
  { id: 'rules', label: '规范条款库', icon: <BookOpen className="h-4 w-4" /> },
  { id: 'debug', label: '工程调试', icon: <SlidersHorizontal className="h-4 w-4" /> },
];

export interface ToolsPageProps {
  runs: RunSummary[];
  datasets: DatasetSummary[];
  selectedDatasetId: string;
  activeRunId?: string | null;
  rules: RulesResponse | null;
  providers: ProvidersResponse | null;
  compareData: CompareRunsResponse | null;
  initialTab?: ToolsTab;
  focusSection?: 'pls' | null;
  focusNonce?: number;
  onOpenRun: (runId: string) => void;
  onReplayRun: (runId: string) => void;
  onArchiveToggle: (runId: string, archived: boolean) => void;
  onCompareRuns: (runA: string, runB: string) => Promise<void>;
  onRunFaultDrill: (faultMode: string, datasetId?: string) => void;
  onRefreshProviders: () => Promise<void>;
  onRefreshRuns: () => Promise<void>;
  onGoWorkbench?: () => void;
}

function formatLocalTimestamp(iso: string | undefined): string {
  if (!iso) return '';
  const hasTz = /[zZ]$|[+-]\d{2}:?\d{2}$/.test(iso);
  const d = new Date(hasTz ? iso : `${iso}Z`);
  if (Number.isNaN(d.getTime())) return iso.replace('T', ' ').slice(0, 16);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function formatSigned(val: number | null | undefined, digits = 4): string {
  if (val == null || !Number.isFinite(val)) return '-';
  const fixed = val.toFixed(digits);
  return val > 0 ? `+${fixed}` : fixed;
}

function formatDuration(seconds: number | null | undefined): string {
  if (seconds == null || !Number.isFinite(seconds)) return '-';
  if (seconds < 0.05) return '<0.1 秒';
  return `${seconds.toFixed(1)} 秒`;
}

function buildRoleDrafts(
  providers: ProvidersResponse | null
): Record<AgentRoleKey, { provider_id: string; model: string }> {
  const drafts = {} as Record<AgentRoleKey, { provider_id: string; model: string }>;
  const provMap = new Map((providers?.providers ?? []).map((p) => [p.provider_id, p]));
  for (const role of AGENT_ROLES) {
    const raw = providers?.role_overrides?.[role];
    if (typeof raw === 'string' && raw.trim()) {
      const pid = raw.trim();
      drafts[role] = { provider_id: pid, model: provMap.get(pid)?.model ?? '' };
    } else if (raw && typeof raw === 'object' && raw.provider_id) {
      drafts[role] = {
        provider_id: raw.provider_id,
        model: raw.model ?? provMap.get(raw.provider_id)?.model ?? '',
      };
    } else {
      drafts[role] = { provider_id: '', model: '' };
    }
  }
  return drafts;
}

export const ToolsPage: React.FC<ToolsPageProps> = ({
  runs,
  datasets,
  selectedDatasetId,
  activeRunId,
  rules,
  providers,
  compareData,
  initialTab,
  focusSection = null,
  focusNonce = 0,
  onOpenRun,
  onReplayRun,
  onArchiveToggle,
  onCompareRuns,
  onRunFaultDrill,
  onRefreshProviders,
  onRefreshRuns,
  onGoWorkbench,
}) => {
  const [tab, setTab] = useState<ToolsTab>(() => {
    if (focusNonce > 0 && focusSection === 'pls') return initialTab ?? 'debug';
    return initialTab ?? 'history';
  });

  const plsSectionRef = useRef<HTMLElement | null>(null);
  const plsInputRef = useRef<HTMLInputElement | null>(null);

  // 从报告页 TSI 入口直达 41 组重拟合面板
  useEffect(() => {
    if (focusNonce <= 0) return;
    const targetTab: ToolsTab = initialTab ?? (focusSection === 'pls' ? 'debug' : 'history');
    setTab(targetTab);
    if (focusSection === 'pls') {
      const timer = window.setTimeout(() => {
        const reduced =
          typeof window !== 'undefined' &&
          window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        plsSectionRef.current?.scrollIntoView({
          behavior: reduced ? 'auto' : 'smooth',
          block: 'start',
        });
        plsInputRef.current?.focus({ preventScroll: true });
      }, 60);
      return () => window.clearTimeout(timer);
    }
  }, [focusNonce, focusSection, initialTab]);

  // 历史筛选、分页与对比勾选
  const [archiveFilter, setArchiveFilter] = useState<'all' | 'archived'>('all');
  const [datasetFilter, setDatasetFilter] = useState<string>('all');
  const [page, setPage] = useState<number>(1);
  const [selectedCompare, setSelectedCompare] = useState<string[]>([]);
  const [comparing, setComparing] = useState<boolean>(false);

  // 仅保留用户实际发起的诊断记录（防御性过滤系统自带演示记录）
  const userRuns = useMemo(() => runs.filter((r) => !r.is_preset), [runs]);

  // 3 轮一致性校验、TSI 重拟合与查错演练：仅针对用户已上传的非空测试集，绝不回退至内置演示集
  const uploadedDatasets = useMemo(
    () =>
      datasets.filter(
        (d) => !d.is_builtin && d.dataset_id !== 'photo_only_clean' && d.ring_count > 0
      ),
    [datasets]
  );
  const defaultUploadedDs = useMemo(() => {
    if (
      selectedDatasetId &&
      uploadedDatasets.some((d) => d.dataset_id === selectedDatasetId)
    ) {
      return selectedDatasetId;
    }
    return uploadedDatasets[uploadedDatasets.length - 1]?.dataset_id ?? '';
  }, [selectedDatasetId, uploadedDatasets]);

  const [benchDatasetId, setBenchDatasetId] = useState<string>(defaultUploadedDs);
  const [benchLoading, setBenchLoading] = useState<boolean>(false);
  const [benchRes, setBenchRes] = useState<StabilityBenchmarkResponse | null>(null);
  const [benchError, setBenchError] = useState<string | null>(null);

  useEffect(() => {
    if (!benchDatasetId || !uploadedDatasets.some((d) => d.dataset_id === benchDatasetId)) {
      setBenchDatasetId(defaultUploadedDs);
    }
  }, [benchDatasetId, defaultUploadedDs, uploadedDatasets]);

  // 国标条款检索
  const [ruleSearch, setRuleSearch] = useState<string>('');

  // TSI 动态 40→41 组在线重拟合
  const [refitDatasetId, setRefitDatasetId] = useState<string>(defaultUploadedDs);
  const [extraTsr, setExtraTsr] = useState<string>('3.5');
  const [plsResult, setPlsResult] = useState<PlsRefitResponse | null>(null);
  const [plsLoading, setPlsLoading] = useState<boolean>(false);
  const [plsError, setPlsError] = useState<string | null>(null);

  useEffect(() => {
    if (!refitDatasetId || !uploadedDatasets.some((d) => d.dataset_id === refitDatasetId)) {
      setRefitDatasetId(defaultUploadedDs);
    }
  }, [defaultUploadedDs, refitDatasetId, uploadedDatasets]);

  // tablist roving tabindex：支持左右方向键与 Home/End 键切换并移动焦点
  const tabRefs = useRef<Partial<Record<ToolsTab, HTMLButtonElement | null>>>({});

  const handleTabKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    const idx = TAB_ITEMS.findIndex((t) => t.id === tab);
    let nextIdx = idx;
    if (e.key === 'ArrowRight') {
      nextIdx = (idx + 1) % TAB_ITEMS.length;
    } else if (e.key === 'ArrowLeft') {
      nextIdx = (idx - 1 + TAB_ITEMS.length) % TAB_ITEMS.length;
    } else if (e.key === 'Home') {
      nextIdx = 0;
    } else if (e.key === 'End') {
      nextIdx = TAB_ITEMS.length - 1;
    } else {
      return;
    }
    e.preventDefault();
    const next = TAB_ITEMS[nextIdx];
    setTab(next.id);
    tabRefs.current[next.id]?.focus();
  };

  // 模型供应商配置、分角色路由（role_overrides）与主备切换链（fallback_order）
  const firstProv = providers?.providers?.[0];
  const [editProvId, setEditProvId] = useState<string>(firstProv?.provider_id ?? 'deepseek');
  const currentProv =
    providers?.providers?.find((p) => p.provider_id === editProvId) ?? firstProv ?? null;
  const [baseUrl, setBaseUrl] = useState<string>(currentProv?.base_url ?? '');
  const [modelName, setModelName] = useState<string>(currentProv?.model ?? '');
  const [apiKeyInput, setApiKeyInput] = useState<string>('');
  const [provNotice, setProvNotice] = useState<{ text: string; tone: 'info' | 'error' } | null>(
    null
  );
  const [provBusy, setProvBusy] = useState<boolean>(false);
  const lastSyncedProvKeyRef = useRef<string>('');

  const [roleDrafts, setRoleDrafts] = useState<
    Record<AgentRoleKey, { provider_id: string; model: string }>
  >(() => buildRoleDrafts(providers));
  const [fallbackDraft, setFallbackDraft] = useState<string[]>(
    () => providers?.fallback_order ?? []
  );
  const [routingNotice, setRoutingNotice] = useState<{
    text: string;
    tone: 'info' | 'error';
  } | null>(null);
  const lastRoutingSyncRef = useRef<string>('');

  useEffect(() => {
    if (!providers?.providers?.length) return;
    const matched =
      providers.providers.find((p) => p.provider_id === editProvId) ?? providers.providers[0];
    if (matched) {
      if (matched.provider_id !== editProvId) setEditProvId(matched.provider_id);
      const syncKey = `${matched.provider_id}:${matched.base_url || ''}:${matched.model || ''}`;
      if (syncKey !== lastSyncedProvKeyRef.current) {
        lastSyncedProvKeyRef.current = syncKey;
        setBaseUrl(matched.base_url || '');
        setModelName(matched.model || '');
      }
    }

    const routingSig = JSON.stringify({
      role_overrides: providers.role_overrides ?? {},
      fallback_order: providers.fallback_order ?? [],
    });
    if (routingSig !== lastRoutingSyncRef.current) {
      lastRoutingSyncRef.current = routingSig;
      setRoleDrafts(buildRoleDrafts(providers));
      setFallbackDraft(providers.fallback_order ?? []);
    }
  }, [editProvId, providers]);

  const handleSelectEditProvider = (pid: string) => {
    setEditProvId(pid);
    const p = providers?.providers?.find((x) => x.provider_id === pid);
    const nextUrl = p?.base_url ?? '';
    const nextModel = p?.model ?? '';
    lastSyncedProvKeyRef.current = `${pid}:${nextUrl}:${nextModel}`;
    setBaseUrl(nextUrl);
    setModelName(nextModel);
    setApiKeyInput('');
    setProvNotice(null);
  };

  const toggleCompareId = (id: string) => {
    setSelectedCompare((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= 2) return [prev[1], id];
      return [...prev, id];
    });
  };

  const handleDoCompare = async () => {
    if (selectedCompare.length !== 2) return;
    setComparing(true);
    try {
      await onCompareRuns(selectedCompare[0], selectedCompare[1]);
    } finally {
      setComparing(false);
    }
  };

  const handleRunBenchmark = async () => {
    const targetDsId = benchDatasetId || defaultUploadedDs;
    if (!targetDsId) {
      setBenchError('请先在「诊断工作台」上传测试集文件夹，再执行 3 轮重复一致性校验。');
      return;
    }
    setBenchLoading(true);
    setBenchError(null);
    try {
      const res = await runStabilityBenchmark({
        dataset_id: targetDsId,
        repeats: 3,
      });
      setBenchRes(res);
      await onRefreshRuns();
    } catch (err) {
      setBenchError(err instanceof Error ? err.message : '一致性校验执行失败');
    } finally {
      setBenchLoading(false);
    }
  };

  const handleRunPlsRefit = async () => {
    const trimmed = extraTsr.trim();
    const val = Number(trimmed);
    if (!trimmed || !Number.isFinite(val) || val < 1.0 || val > 5.0) {
      setPlsError('请输入 1.0 至 5.0 之间的有效实测目标值（TSR）');
      return;
    }
    const targetDsId = refitDatasetId || defaultUploadedDs;
    if (!targetDsId) {
      setPlsError('请先在「诊断工作台」上传包含检测台账的测试集文件夹，再运行 41 组在线重拟合。');
      return;
    }
    const activeRunObj = activeRunId ? userRuns.find((r) => r.run_id === activeRunId) : null;
    const matchedRunId =
      activeRunObj && activeRunObj.dataset_id === targetDsId ? activeRunObj.run_id : undefined;

    setPlsLoading(true);
    setPlsError(null);
    try {
      const res = await refitTsiPls({
        run_id: matchedRunId,
        dataset_id: targetDsId,
        extra_tsr: val,
      });
      setPlsResult(res);
    } catch (err) {
      setPlsError(err instanceof Error ? err.message : '在线重拟合计算失败');
    } finally {
      setPlsLoading(false);
    }
  };

  const handleSaveProvider = async (resetCircuit = false) => {
    if (!editProvId) return;
    setProvBusy(true);
    setProvNotice(null);
    try {
      const resp = await saveProviders({
        default_provider_id: editProvId,
        provider_id: editProvId,
        base_url: baseUrl.trim() || undefined,
        model: modelName.trim() || undefined,
        api_key: apiKeyInput.trim() || undefined,
        reset_circuit: resetCircuit,
      });
      setApiKeyInput('');
      setProvNotice({
        text: sanitizeEngineeringText(resp.message || '模型配置已保存并设为当前默认模型。'),
        tone: 'info',
      });
      await onRefreshProviders();
    } catch (err) {
      setProvNotice({
        text: sanitizeEngineeringText(err instanceof Error ? err.message : '保存配置失败'),
        tone: 'error',
      });
    } finally {
      setProvBusy(false);
    }
  };

  const handleSaveRoleRouting = async () => {
    const pid = editProvId || providers?.default_provider_id || 'deepseek';
    setProvBusy(true);
    setRoutingNotice(null);
    try {
      const roleOverridesPayload: Record<string, RoleOverrideValue> = {};
      for (const role of AGENT_ROLES) {
        const draft = roleDrafts[role];
        if (!draft.provider_id) {
          roleOverridesPayload[role] = null;
        } else {
          roleOverridesPayload[role] = {
            provider_id: draft.provider_id,
            model: draft.model.trim() || undefined,
          };
        }
      }
      await saveProviders({
        provider_id: pid,
        role_overrides: roleOverridesPayload,
        fallback_order: fallbackDraft,
      });
      setRoutingNotice({
        text: '分角色模型分配与主备切换顺序已保存并立即生效。',
        tone: 'info',
      });
      await onRefreshProviders();
    } catch (err) {
      setRoutingNotice({
        text: sanitizeEngineeringText(
          err instanceof Error ? err.message : '保存分角色路由与备用链失败'
        ),
        tone: 'error',
      });
    } finally {
      setProvBusy(false);
    }
  };

  const handleProbe = async () => {
    if (!editProvId) return;
    setProvBusy(true);
    setProvNotice(null);
    try {
      const res = await probeProvider({
        provider_id: editProvId,
        base_url: baseUrl.trim() || undefined,
        model: modelName.trim() || undefined,
        api_key: apiKeyInput.trim() || undefined,
      });
      setProvNotice({
        text: sanitizeEngineeringText(res.message),
        tone: res.ok ? 'info' : 'error',
      });
      await onRefreshProviders();
    } catch (err) {
      setProvNotice({
        text: sanitizeEngineeringText(err instanceof Error ? err.message : '连通性测试失败'),
        tone: 'error',
      });
    } finally {
      setProvBusy(false);
    }
  };

  // 历史记录中出现过的数据集选项（用于数据集筛选下拉）
  const historyDatasetOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const d of uploadedDatasets) {
      if (d.dataset_id) map.set(d.dataset_id, sanitizeEngineeringText(d.name));
    }
    const used = new Map<string, string>();
    for (const r of userRuns) {
      if (!used.has(r.dataset_id)) {
        used.set(
          r.dataset_id,
          map.get(r.dataset_id) || sanitizeEngineeringText(r.dataset_name || r.dataset_id)
        );
      }
    }
    return Array.from(used.entries()).map(([id, name]) => ({ id, name }));
  }, [uploadedDatasets, userRuns]);

  const visibleRuns = useMemo(() => {
    return userRuns.filter((r) => {
      if (archiveFilter === 'archived' && !r.is_archived) return false;
      if (datasetFilter !== 'all' && r.dataset_id !== datasetFilter) return false;
      return true;
    });
  }, [archiveFilter, datasetFilter, userRuns]);

  const totalPages = Math.max(1, Math.ceil(visibleRuns.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pagedRuns = useMemo(
    () => visibleRuns.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE),
    [safePage, visibleRuns]
  );

  // 切换筛选条件时回到第 1 页，并剔除不在当前可见列表中的对比项
  useEffect(() => {
    setPage(1);
  }, [archiveFilter, datasetFilter]);

  useEffect(() => {
    const visibleIds = new Set(visibleRuns.map((r) => r.run_id));
    setSelectedCompare((prev) => {
      const next = prev.filter((id) => visibleIds.has(id));
      return next.length === prev.length ? prev : next;
    });
  }, [visibleRuns]);

  const clausesList = useMemo(() => {
    const map = rules?.clauses ?? {};
    const q = ruleSearch.trim().toLowerCase();
    return Object.entries(map)
      .map(([id, c]) => ({
        id,
        title: sanitizeEngineeringText(c.title),
        excerpt: sanitizeEngineeringText(c.excerpt),
        source: sanitizeEngineeringText(c.source || ''),
        page: sanitizeEngineeringText(c.page || ''),
      }))
      .filter(
        (c) =>
          !q ||
          c.id.toLowerCase().includes(q) ||
          c.title.toLowerCase().includes(q) ||
          c.excerpt.toLowerCase().includes(q)
      );
  }, [ruleSearch, rules?.clauses]);

  const providerNameById = useMemo(() => {
    const m = new Map<string, { name: string; model: string }>();
    for (const p of providers?.providers ?? []) {
      m.set(p.provider_id, { name: p.name, model: p.model });
    }
    return m;
  }, [providers?.providers]);

  const defaultProviderMeta = providers?.default_provider_id
    ? providerNameById.get(providers.default_provider_id)
    : undefined;

  const remainingFallbackCandidates = useMemo(
    () => (providers?.providers ?? []).filter((p) => !fallbackDraft.includes(p.provider_id)),
    [fallbackDraft, providers?.providers]
  );

  const moveFallbackItem = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= fallbackDraft.length) return;
    setFallbackDraft((prev) => {
      const next = [...prev];
      const [item] = next.splice(index, 1);
      next.splice(target, 0, item);
      return next;
    });
    setRoutingNotice(null);
  };

  const removeFallbackItem = (pid: string) => {
    setFallbackDraft((prev) => prev.filter((x) => x !== pid));
    setRoutingNotice(null);
  };

  const addFallbackItem = (pid: string) => {
    if (!pid || fallbackDraft.includes(pid)) return;
    setFallbackDraft((prev) => [...prev, pid]);
    setRoutingNotice(null);
  };

  const startRowNum = visibleRuns.length === 0 ? 0 : (safePage - 1) * PAGE_SIZE + 1;
  const endRowNum = Math.min(safePage * PAGE_SIZE, visibleRuns.length);

  return (
    <main className="mx-auto w-full max-w-[1180px] px-4 py-6 sm:px-5">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[28px] font-extrabold leading-tight text-[#0F172A] sm:text-[32px] lg:text-[34px]">
            归档与工程工具
          </h1>
          <p className="mt-1 text-[15px] text-[#475569]">
            管理历史评估记录、并排对比结果、验证多轮一致性、演练查错重写或配置模型与国标规则
          </p>
        </div>

        <div
          className="flex w-full flex-wrap rounded-[12px] border border-[#E2E8F0] bg-white p-1 sm:inline-flex sm:w-auto"
          role="tablist"
          aria-label="工具分类"
        >
          {TAB_ITEMS.map((item) => (
            <button
              key={item.id}
              id={`tools-tab-${item.id}`}
              ref={(el) => {
                tabRefs.current[item.id] = el;
              }}
              type="button"
              role="tab"
              aria-selected={tab === item.id}
              aria-controls={`tools-panel-${item.id}`}
              tabIndex={tab === item.id ? 0 : -1}
              onKeyDown={handleTabKeyDown}
              onClick={() => setTab(item.id)}
              className={`press-btn inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-[8px] px-3.5 text-[14px] font-semibold sm:min-h-[38px] sm:flex-initial sm:px-4 ${
                tab === item.id
                  ? 'bg-[#0F172A] text-white'
                  : 'text-[#475569] hover:bg-[#F8FAFC] hover:text-[#0F172A]'
              }`}
            >
              {item.icon}
              <span>{item.label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* 分区 1：历史归档与双运行对比 */}
      {tab === 'history' && (
        <div
          id="tools-panel-history"
          role="tabpanel"
          aria-labelledby="tools-tab-history"
          tabIndex={0}
          className="space-y-6"
        >
          <section className="rounded-[14px] border border-[#E2E8F0] bg-white p-5 sm:p-6">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-[18px] font-bold text-[#0F172A] tabular-nums">
                  历史诊断记录（筛选 {visibleRuns.length} / 共 {userRuns.length} 条）
                </h2>
                <p className="text-[14px] text-[#475569]">
                  勾选任意 2 条记录即可执行逐项并排对比，核对输入指纹与输出一致性
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                {historyDatasetOptions.length > 1 && (
                  <div>
                    <label htmlFor="history-dataset-filter" className="sr-only">
                      按数据集筛选历史记录
                    </label>
                    <select
                      id="history-dataset-filter"
                      value={datasetFilter}
                      onChange={(e) => setDatasetFilter(e.target.value)}
                      className="min-h-[38px] rounded-[8px] border border-[#CBD5E1] bg-[#F8FAFC] px-3 text-[13.5px] font-semibold text-[#0F172A]"
                    >
                      <option value="all">全部数据集</option>
                      {historyDatasetOptions.map((opt) => (
                        <option key={opt.id} value={opt.id}>
                          {opt.name}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div
                  className="inline-flex rounded-[8px] border border-[#E2E8F0] bg-[#F8FAFC] p-0.5"
                  role="group"
                  aria-label="归档状态筛选"
                >
                  <button
                    type="button"
                    aria-pressed={archiveFilter === 'all'}
                    onClick={() => setArchiveFilter('all')}
                    className={`press-btn min-h-[34px] rounded-[6px] px-3 text-[13.5px] font-semibold ${
                      archiveFilter === 'all'
                        ? 'bg-white text-[#0F172A] shadow-sm'
                        : 'text-[#475569] hover:text-[#0F172A]'
                    }`}
                  >
                    全部记录
                  </button>
                  <button
                    type="button"
                    aria-pressed={archiveFilter === 'archived'}
                    onClick={() => setArchiveFilter('archived')}
                    className={`press-btn min-h-[34px] rounded-[6px] px-3 text-[13.5px] font-semibold ${
                      archiveFilter === 'archived'
                        ? 'bg-white text-[#0F172A] shadow-sm'
                        : 'text-[#475569] hover:text-[#0F172A]'
                    }`}
                  >
                    仅看已归档
                  </button>
                </div>

                <Button
                  variant="primary"
                  disabled={selectedCompare.length !== 2 || comparing}
                  onClick={() => void handleDoCompare()}
                >
                  <GitCompare className="h-4 w-4" />
                  <span className="tabular-nums">
                    {comparing
                      ? '正在对比...'
                      : `对比选中 2 项（${selectedCompare.length}/2）`}
                  </span>
                </Button>
              </div>
            </div>

            {visibleRuns.length === 0 ? (
              <EmptyState
                title={
                  userRuns.length === 0
                    ? '暂无诊断历史记录'
                    : archiveFilter === 'archived'
                      ? '暂无已归档记录'
                      : '暂无匹配的历史诊断记录'
                }
                description={
                  userRuns.length === 0
                    ? '前往工作台上传测试集文件夹发起一次诊断后，即可在此查看历史与双运行对比。'
                    : archiveFilter === 'archived'
                      ? '可在全部记录中点击右侧「归档」按钮收藏重要评估结果。'
                      : '可切换筛选条件，或在工作台上传测试集文件夹发起新的诊断。'
                }
                action={
                  userRuns.length === 0 ? (
                    onGoWorkbench ? (
                      <Button size="sm" variant="primary" onClick={onGoWorkbench}>
                        前往工作台上传文件夹
                      </Button>
                    ) : undefined
                  ) : archiveFilter === 'archived' || datasetFilter !== 'all' ? (
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => {
                        setArchiveFilter('all');
                        setDatasetFilter('all');
                      }}
                    >
                      查看全部记录
                    </Button>
                  ) : undefined
                }
              />
            ) : (
              <>
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-[14px]">
                    <thead>
                      <tr className="border-y border-[#E2E8F0] bg-[#F8FAFC] text-[#475569]">
                        <th className="w-12 whitespace-nowrap px-2 py-2.5 text-center font-semibold">
                          对比
                        </th>
                        <th className="px-3 py-2.5 text-left font-semibold">数据集与审计指纹</th>
                        <th className="whitespace-nowrap px-3 py-2.5 text-left font-semibold">
                          状态
                        </th>
                        <th className="whitespace-nowrap px-3 py-2.5 text-right font-semibold">
                          综合定级
                        </th>
                        <th className="whitespace-nowrap px-3 py-2.5 text-right font-semibold">
                          TSI
                        </th>
                        <th className="whitespace-nowrap px-3 py-2.5 text-right font-semibold">
                          轮次
                        </th>
                        <th className="whitespace-nowrap px-3 py-2.5 text-right font-semibold">
                          耗时
                        </th>
                        <th className="whitespace-nowrap px-3 py-2.5 text-right font-semibold">
                          操作
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {pagedRuns.map((r) => {
                        const checked = selectedCompare.includes(r.run_id);
                        const st = RUN_STATUS_META[r.status] ?? {
                          label: r.status,
                          tone: 'neutral',
                        };
                        const formattedTime = formatLocalTimestamp(r.started_at);
                        const cleanTitle = sanitizeEngineeringText(
                          (r.preset_label || r.dataset_name || r.dataset_id).replace(
                            /E-401\s*/g,
                            ''
                          )
                        );
                        const shaShort = r.input_sha256 ? r.input_sha256.slice(0, 8) : '';
                        return (
                          <tr
                            key={r.run_id}
                            className="border-b border-[#E2E8F0] hover:bg-[#F8FAFC]"
                          >
                            <td className="px-2 py-2 text-center">
                              <label
                                className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-[8px] transition-colors hover:bg-[#EFF6FF]"
                                title={`勾选对比 ${cleanTitle}`}
                              >
                                <input
                                  type="checkbox"
                                  aria-label={`勾选对比 ${cleanTitle}`}
                                  checked={checked}
                                  onChange={() => toggleCompareId(r.run_id)}
                                  className="h-4 w-4 cursor-pointer accent-[#2563EB]"
                                />
                              </label>
                            </td>
                            <td className="px-3 py-2.5">
                              <div className="flex flex-wrap items-center gap-2 font-bold text-[#0F172A]">
                                <span>{cleanTitle}</span>
                                {r.is_archived && <Badge tone="accent">已归档</Badge>}
                              </div>
                              <div className="mono mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[12.5px] text-[#526075]">
                                <span>{formattedTime}</span>
                                {shaShort && (
                                  <span
                                    title={`输入数据完整校验码：${r.input_sha256}`}
                                    className="rounded bg-[#F1F5F9] px-1.5 py-0.5 text-[#334155]"
                                  >
                                    输入指纹 {shaShort}
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="whitespace-nowrap px-3 py-2.5">
                              <Badge
                                tone={
                                  r.status === 'DELIVERED'
                                    ? 'green'
                                    : r.status === 'FAILED'
                                      ? 'red'
                                      : 'neutral'
                                }
                              >
                                {st.label}
                              </Badge>
                            </td>
                            <td className="mono whitespace-nowrap px-3 py-2.5 text-right font-bold tabular-nums text-[#0F172A]">
                              {r.summary?.interval_level != null
                                ? `${r.summary.interval_level} 级`
                                : '-'}
                            </td>
                            <td className="mono whitespace-nowrap px-3 py-2.5 text-right font-semibold tabular-nums text-[#0F172A]">
                              {r.summary?.tsi ?? '-'}
                            </td>
                            <td className="mono whitespace-nowrap px-3 py-2.5 text-right tabular-nums text-[#475569]">
                              第 {r.rounds} 轮
                            </td>
                            <td className="mono whitespace-nowrap px-3 py-2.5 text-right tabular-nums text-[#475569]">
                              {formatDuration(r.duration_s)}
                            </td>
                            <td className="whitespace-nowrap px-3 py-2.5 text-right">
                              <div className="flex items-center justify-end gap-1.5">
                                <Button
                                  size="sm"
                                  variant="secondary"
                                  onClick={() => onOpenRun(r.run_id)}
                                >
                                  查看结果
                                </Button>
                                {r.status === 'DELIVERED' && (
                                  <Button
                                    size="sm"
                                    variant="ghost"
                                    onClick={() => onReplayRun(r.run_id)}
                                  >
                                    回放协作
                                  </Button>
                                )}
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  onClick={() =>
                                    onArchiveToggle(r.run_id, !Boolean(r.is_archived))
                                  }
                                >
                                  {r.is_archived ? '取消归档' : '归档'}
                                </Button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* 分页底栏：每页固定 8 条，控制首屏按钮密度 */}
                <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[#E2E8F0] pt-3.5 text-[13.5px] text-[#475569]">
                  <span className="tabular-nums">
                    当前显示第 {startRowNum}–{endRowNum} 条，共 {visibleRuns.length} 条记录（每页{' '}
                    {PAGE_SIZE} 条）
                  </span>
                  {totalPages > 1 && (
                    <div className="flex items-center gap-2">
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={safePage <= 1}
                        onClick={() => setPage((p) => Math.max(1, p - 1))}
                      >
                        <ChevronLeft className="h-4 w-4" />
                        <span>上一页</span>
                      </Button>
                      <span className="mono px-2 font-semibold tabular-nums text-[#0F172A]">
                        第 {safePage} / {totalPages} 页
                      </span>
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={safePage >= totalPages}
                        onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                      >
                        <span>下一页</span>
                        <ChevronRight className="h-4 w-4" />
                      </Button>
                    </div>
                  )}
                </div>
              </>
            )}
          </section>

          {compareData && (
            <section className="rounded-[14px] border border-[#BFDBFE] bg-white p-6">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-[18px] font-bold text-[#0F172A]">双运行逐项对比结果</h2>
                  <p className="mt-0.5 text-[13.5px] text-[#475569]">
                    输入数据指纹：{compareData.same_input_hash ? '一致' : '不同'} · 输出结果指纹：
                    {compareData.same_result_hash ? '完全一致' : '存在差异'}
                  </p>
                </div>
                <Badge tone={compareData.all_identical ? 'green' : 'amber'}>
                  {compareData.all_identical
                    ? '两次评估结果 100% 一致'
                    : `发现 ${compareData.ring_mismatch_count} 环存在差异`}
                </Badge>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-[14px]">
                  <thead>
                    <tr className="border-y border-[#E2E8F0] bg-[#F8FAFC] text-[#475569]">
                      <th className="px-3.5 py-2.5 text-left font-semibold">核对指标</th>
                      <th className="px-3.5 py-2.5 text-right font-semibold">运行 A</th>
                      <th className="px-3.5 py-2.5 text-right font-semibold">运行 B</th>
                      <th className="px-3.5 py-2.5 text-right font-semibold">一致判定</th>
                    </tr>
                  </thead>
                  <tbody>
                    {compareData.metrics_diff.map((m) => (
                      <tr key={m.key} className="border-b border-[#E2E8F0]">
                        <td className="px-3.5 py-2.5 font-semibold text-[#0F172A]">
                          {sanitizeEngineeringText(m.label)}
                        </td>
                        <td className="mono px-3.5 py-2.5 text-right tabular-nums text-[#0F172A]">
                          {String(m.val_a ?? '-')}
                        </td>
                        <td className="mono px-3.5 py-2.5 text-right tabular-nums text-[#0F172A]">
                          {String(m.val_b ?? '-')}
                        </td>
                        <td className="px-3.5 py-2.5 text-right">
                          <Badge tone={m.match ? 'green' : 'amber'}>
                            {m.match ? '一致' : '有差异'}
                          </Badge>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </div>
      )}

      {/* 分区 3：工程调试（一致性压测 + 学术对照、TSI 41 组重拟合、查错演练、多模型分角色配置） */}
      {tab === 'debug' && (
        <div
          id="tools-panel-debug"
          role="tabpanel"
          aria-labelledby="tools-tab-debug"
          tabIndex={0}
          className="space-y-6"
        >
          <div className="rounded-[12px] border border-[#E2E8F0] bg-white px-4 py-3">
            <p className="text-[14px] font-medium text-[#475569]">
              工程调试区用于多轮零漂移压测、TSI 系数在线重校准、查错演练与分角色大模型设置。
            </p>
          </div>

          {/* 3.1 一键 3 轮重复一致性校验 + DisasTeller (Nature Communications 2026) 学术对照 */}
          <section className="rounded-[14px] border border-[#E2E8F0] bg-white p-6">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <h2 className="text-[18px] font-bold text-[#0F172A]">一键 3 轮重复一致性校验</h2>
                <p className="mt-1 text-[14px] text-[#475569]">
                  对标 Nature Communications (2026) DisasTeller 稳定性基准，检验同一份隧道数据连续 3
                  轮是否实现 100% 确定性零漂移
                </p>
              </div>
              <div className="flex flex-wrap items-end gap-3">
                <div>
                  <label
                    htmlFor="bench-ds"
                    className="mb-1 block text-[13px] font-semibold text-[#334155]"
                  >
                    压测数据集
                  </label>
                  <select
                    id="bench-ds"
                    value={benchDatasetId}
                    disabled={uploadedDatasets.length === 0}
                    onChange={(e) => setBenchDatasetId(e.target.value)}
                    className="min-h-[40px] rounded-[8px] border border-[#CBD5E1] bg-[#F8FAFC] px-3 text-[14px] font-semibold disabled:opacity-60"
                  >
                    {uploadedDatasets.length === 0 ? (
                      <option value="">暂未上传测试集</option>
                    ) : (
                      uploadedDatasets.map((d) => (
                        <option key={d.dataset_id} value={d.dataset_id}>
                          {sanitizeEngineeringText(d.name)}
                        </option>
                      ))
                    )}
                  </select>
                </div>
                <Button
                  variant="secondary"
                  disabled={benchLoading || uploadedDatasets.length === 0 || !benchDatasetId}
                  onClick={() => void handleRunBenchmark()}
                >
                  <RefreshCw className={`h-4 w-4 ${benchLoading ? 'animate-spin' : ''}`} />
                  <span>{benchLoading ? '正在连续执行 3 轮...' : '运行 3 轮一致性校验'}</span>
                </Button>
              </div>
            </div>

            {uploadedDatasets.length === 0 && (
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-[10px] border border-[#E2E8F0] bg-[#F8FAFC] px-4 py-3 text-[13.5px] text-[#475569]">
                <span>
                  请先在「诊断工作台」上传测试集文件夹完成导入，即可直接对当前测试集执行 3
                  轮稳定性压测与 TSI 重拟合。
                </span>
                {onGoWorkbench && (
                  <Button size="sm" variant="secondary" onClick={onGoWorkbench}>
                    前往工作台上传文件夹
                  </Button>
                )}
              </div>
            )}

            {benchError && (
              <p role="alert" className="mt-3 text-[14px] font-semibold text-[#B91C1C]">
                {sanitizeEngineeringText(benchError)}
              </p>
            )}

            {benchRes && (
              <div className="mt-5 space-y-4">
                <div className="flex flex-wrap items-center gap-3 rounded-[12px] border border-[#A7F3D0] bg-[#ECFDF5] px-4 py-3 text-[14.5px] font-semibold text-[#047857] tabular-nums">
                  <CheckCircle2 className="h-5 w-5 shrink-0" />
                  <span>
                    {benchRes.all_identical
                      ? `3 轮独立连跑 100% 一致（唯一校验码数 ${benchRes.unique_hash_count}，总用时 ${benchRes.total_duration_s.toFixed(2)} 秒）`
                      : `检测到 ${benchRes.max_ring_mismatch} 环存在波动`}
                  </span>
                </div>

                {/* DisasTeller (Nature Communications 2026) vs TunnelCrew 零漂移学术对照卡 */}
                {benchRes.benchmark_reference && (
                  <div className="rounded-[12px] border border-[#BFDBFE] bg-[#F8FAFC] p-4">
                    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <ShieldCheck className="h-4 w-4 text-[#2563EB]" />
                        <h3 className="text-[15px] font-bold text-[#0F172A]">
                          顶刊稳定性学术对照 · {benchRes.benchmark_reference.paper}
                        </h3>
                      </div>
                      <Badge tone={benchRes.all_identical ? 'green' : 'amber'}>
                        {benchRes.all_identical ? '零漂移复现通过' : '存在波动'}
                      </Badge>
                    </div>
                    <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                      <div className="rounded-[10px] border border-[#FDE68A] bg-[#FFFBEB] p-3.5">
                        <div className="text-[12.5px] font-bold text-[#92400E]">
                          自由协作多智能体基线（DisasTeller 实测）
                        </div>
                        <p className="mt-1.5 text-[13.5px] leading-relaxed text-[#78350F]">
                          {sanitizeEngineeringText(benchRes.benchmark_reference.baseline_finding)}
                        </p>
                      </div>
                      <div className="rounded-[10px] border border-[#A7F3D0] bg-[#ECFDF5] p-3.5">
                        <div className="text-[12.5px] font-bold text-[#047857]">
                          TunnelCrew 确定性底座（本次实测）
                        </div>
                        <p className="mt-1.5 text-[13.5px] leading-relaxed text-[#065F46]">
                          {sanitizeEngineeringText(benchRes.benchmark_reference.tunnelcrew_finding)}
                        </p>
                      </div>
                    </div>
                  </div>
                )}

                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-[14px]">
                    <thead>
                      <tr className="border-y border-[#E2E8F0] bg-[#F8FAFC] text-[#475569]">
                        <th className="px-3.5 py-2.5 text-left font-semibold">轮次</th>
                        <th className="px-3.5 py-2.5 text-right font-semibold">综合定级</th>
                        <th className="px-3.5 py-2.5 text-right font-semibold">TSI 指数</th>
                        <th className="px-3.5 py-2.5 text-right font-semibold">云-Copula</th>
                        <th className="px-3.5 py-2.5 text-right font-semibold">耗时（秒）</th>
                        <th className="px-3.5 py-2.5 text-right font-semibold">结果校验码</th>
                      </tr>
                    </thead>
                    <tbody>
                      {benchRes.runs.map((item) => (
                        <tr key={item.run_id} className="border-b border-[#E2E8F0]">
                          <td className="px-3.5 py-2.5 font-bold text-[#0F172A] tabular-nums">
                            第 {item.trial} 轮
                          </td>
                          <td className="mono px-3.5 py-2.5 text-right tabular-nums">
                            {item.interval_level ?? '-'} 级
                          </td>
                          <td className="mono px-3.5 py-2.5 text-right tabular-nums">
                            {item.tsi ?? '-'}
                          </td>
                          <td className="mono px-3.5 py-2.5 text-right tabular-nums">
                            {item.cloud_copula_level ?? '-'} 级
                          </td>
                          <td className="mono px-3.5 py-2.5 text-right tabular-nums">
                            {item.duration_s.toFixed(2)}
                          </td>
                          <td className="mono px-3.5 py-2.5 text-right text-[#475569]">
                            {item.result_sha256.slice(0, 14)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </section>

          {/* 3.2 TSI 动态 40→41 组 PLS 在线重拟合与 6 系数变化表 */}
          <section
            ref={plsSectionRef}
            id="tools-pls-section"
            className="scroll-mt-[72px] rounded-[14px] border border-[#E2E8F0] bg-white p-6"
          >
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-[18px] font-bold text-[#0F172A]">TSI 动态 40→41 组在线重拟合</h2>
              <SlidersHorizontal className="h-4 w-4 text-[#2563EB]" />
            </div>
            <p className="mt-1 text-[14px] text-[#475569]">
              将当前隧道区间作为第 41 组样本并入 40 组历史实测，实时核验 6 项物理指标回归系数、
              R² 与截距的动态变化。
            </p>

            <div className="mt-4 flex flex-wrap items-end gap-2.5">
              <div className="min-w-[200px]">
                <label
                  htmlFor="tools-pls-ds"
                  className="mb-1 block text-[13px] font-semibold text-[#334155]"
                >
                  目标数据集
                </label>
                <select
                  id="tools-pls-ds"
                  value={refitDatasetId}
                  disabled={uploadedDatasets.length === 0}
                  onChange={(e) => {
                    setRefitDatasetId(e.target.value);
                    if (plsError) setPlsError(null);
                  }}
                  className="min-h-[40px] w-full rounded-[8px] border border-[#CBD5E1] bg-[#F8FAFC] px-3 text-[14px] font-semibold disabled:opacity-60"
                >
                  {uploadedDatasets.length === 0 ? (
                    <option value="">暂未上传测试集</option>
                  ) : (
                    uploadedDatasets.map((d) => (
                      <option key={d.dataset_id} value={d.dataset_id}>
                        {sanitizeEngineeringText(d.name)}
                      </option>
                    ))
                  )}
                </select>
              </div>
              <div className="w-full max-w-[260px] min-w-[160px] flex-1">
                <label
                  htmlFor="tools-pls-extra-tsr"
                  className="mb-1 block text-[13px] font-semibold text-[#334155]"
                >
                  追加第 41 组实测 TSR（1.0 ~ 5.0）
                </label>
                <input
                  ref={plsInputRef}
                  id="tools-pls-extra-tsr"
                  type="number"
                  step="0.1"
                  min="1"
                  max="5"
                  value={extraTsr}
                  onChange={(e) => {
                    setExtraTsr(e.target.value);
                    if (plsError) setPlsError(null);
                  }}
                  className="mono min-h-[40px] w-full rounded-[8px] border border-[#CBD5E1] bg-white px-3 text-[14px]"
                />
              </div>
              <Button
                variant="secondary"
                disabled={plsLoading || uploadedDatasets.length === 0 || !refitDatasetId}
                onClick={() => void handleRunPlsRefit()}
              >
                {plsLoading ? '重拟合中...' : '运行 41 组重拟合'}
              </Button>
            </div>

            {uploadedDatasets.length === 0 && (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-[10px] border border-[#E2E8F0] bg-[#F8FAFC] px-4 py-2.5 text-[13.5px] text-[#475569]">
                <span>
                  请先在「诊断工作台」上传测试集文件夹完成导入，即可针对当前测试集运行 41 组在线重拟合。
                </span>
                {onGoWorkbench && (
                  <Button size="sm" variant="secondary" onClick={onGoWorkbench}>
                    前往工作台上传文件夹
                  </Button>
                )}
              </div>
            )}

            {plsError && (
              <p role="alert" className="mt-2 text-[13.5px] font-semibold text-[#B91C1C]">
                {sanitizeEngineeringText(plsError)}
              </p>
            )}

            {plsResult && (
              <div className="mt-5 space-y-4">
                <div className="grid grid-cols-1 gap-3 rounded-[12px] border border-[#BFDBFE] bg-[#EFF6FF] p-4 text-[13.5px] sm:grid-cols-3">
                  <div>
                    <span className="text-[#475569]">40 组基准预测</span>
                    <div className="mono mt-0.5 text-[16px] font-bold tabular-nums text-[#0F172A]">
                      TSI = {plsResult.predicted_tsi_40?.toFixed(3) ?? '-'}
                    </div>
                    <div className="mono mt-0.5 text-[12.5px] text-[#475569]">
                      R² = {plsResult.baseline_40.r2.toFixed(4)} · 截距{' '}
                      {plsResult.baseline_40.intercept.toFixed(4)}
                    </div>
                  </div>
                  <div>
                    <span className="text-[#475569]">41 组重拟合预测</span>
                    <div className="mono mt-0.5 text-[16px] font-bold tabular-nums text-[#1D4ED8]">
                      TSI = {plsResult.predicted_tsi_41?.toFixed(3) ?? '-'}
                    </div>
                    <div className="mono mt-0.5 text-[12.5px] text-[#334155]">
                      R² = {plsResult.refit_41?.r2.toFixed(4) ?? '-'} · 截距{' '}
                      {plsResult.refit_41?.intercept.toFixed(4) ?? '-'}
                    </div>
                  </div>
                  <div>
                    <span className="text-[#475569]">整体模型参数变化</span>
                    <div className="mono mt-0.5 text-[15px] font-bold tabular-nums text-[#0F172A]">
                      ΔR² = {formatSigned(plsResult.delta_r2, 4)}
                    </div>
                    <div className="mono mt-0.5 text-[12.5px] text-[#334155]">
                      Δ截距 = {formatSigned(plsResult.delta_intercept, 4)}
                    </div>
                  </div>
                </div>

                {/* 6 项物理指标 PLS 回归系数变化表 */}
                {plsResult.features && plsResult.features.length > 0 && (
                  <div className="overflow-x-auto rounded-[10px] border border-[#E2E8F0]">
                    <table className="w-full border-collapse text-[13.5px]">
                      <thead>
                        <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[#475569]">
                          <th className="px-3.5 py-2.5 text-left font-semibold">物理指标（单位）</th>
                          <th className="px-3.5 py-2.5 text-right font-semibold">当前区间输入值</th>
                          <th className="px-3.5 py-2.5 text-right font-semibold">40 组基准系数</th>
                          <th className="px-3.5 py-2.5 text-right font-semibold">41 组重拟合系数</th>
                          <th className="px-3.5 py-2.5 text-right font-semibold">系数变化 Δ</th>
                        </tr>
                      </thead>
                      <tbody>
                        {plsResult.features.map((feat) => {
                          const d = feat.delta_coef;
                          const deltaTone =
                            d == null || Math.abs(d) < 1e-6
                              ? 'text-[#64748B]'
                              : d > 0
                                ? 'text-[#047857]'
                                : 'text-[#B91C1C]';
                          return (
                            <tr
                              key={feat.key}
                              className="border-b border-[#E2E8F0] last:border-b-0 odd:bg-white even:bg-[#F8FAFC]/60"
                            >
                              <td className="px-3.5 py-2.5 font-semibold text-[#0F172A]">
                                {feat.label}
                                <span className="ml-1 font-normal text-[#64748B]">
                                  （{feat.unit}）
                                </span>
                              </td>
                              <td className="mono px-3.5 py-2.5 text-right tabular-nums text-[#334155]">
                                {feat.input_val != null ? feat.input_val.toFixed(4) : '-'}
                              </td>
                              <td className="mono px-3.5 py-2.5 text-right tabular-nums text-[#0F172A]">
                                {feat.coef_40.toFixed(4)}
                              </td>
                              <td className="mono px-3.5 py-2.5 text-right font-semibold tabular-nums text-[#1D4ED8]">
                                {feat.coef_41 != null ? feat.coef_41.toFixed(4) : '-'}
                              </td>
                              <td
                                className={`mono px-3.5 py-2.5 text-right font-bold tabular-nums ${deltaTone}`}
                              >
                                {formatSigned(feat.delta_coef, 4)}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
          </section>

          {/* 3.3 多智能体查错打回演练 */}
          <section className="rounded-[14px] border border-[#E2E8F0] bg-white p-6">
            <h2 className="text-[18px] font-bold text-[#0F172A]">多智能体查错打回演练</h2>
            <p className="mt-1 text-[14px] text-[#475569]">
              选择任意演练场景，系统将针对当前已上传测试集切回工作台，实时演示审查智能体抓出错误并打回编程智能体重写
            </p>
            {uploadedDatasets.length === 0 && (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-[10px] border border-[#E2E8F0] bg-[#F8FAFC] px-4 py-2.5 text-[13.5px] text-[#475569]">
                <span>
                  请先在「诊断工作台」上传测试集文件夹，即可针对已上传数据启动多智能体查错演练。
                </span>
                {onGoWorkbench && (
                  <Button size="sm" variant="secondary" onClick={onGoWorkbench}>
                    前往工作台上传文件夹
                  </Button>
                )}
              </div>
            )}
            <div className="mt-4 divide-y divide-[#E2E8F0] rounded-[12px] border border-[#E2E8F0]">
              {FAULT_MODES.filter((f) => f.id !== 'none').map((fm) => (
                <div
                  key={fm.id}
                  className="flex flex-col justify-between gap-3 bg-white px-4 py-3.5 sm:flex-row sm:items-center"
                >
                  <div className="min-w-0">
                    <h3 className="text-[15px] font-bold text-[#0F172A]">
                      {sanitizeEngineeringText(fm.label)}
                    </h3>
                    <p className="mt-0.5 text-[14px] text-[#475569]">
                      {sanitizeEngineeringText(fm.desc)}
                    </p>
                  </div>
                  <div className="shrink-0">
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={uploadedDatasets.length === 0 || !defaultUploadedDs}
                      onClick={() => onRunFaultDrill(fm.id, benchDatasetId || defaultUploadedDs)}
                    >
                      <Play className="h-3.5 w-3.5 text-[#2563EB]" />
                      <span>启动此演练</span>
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* 3.4 在线大模型服务设置（含供应商凭据、分角色模型路由与主备切换顺序） */}
          <section className="rounded-[14px] border border-[#E2E8F0] bg-white p-6">
            <h2 className="text-[18px] font-bold text-[#0F172A]">在线大模型服务设置</h2>
            <p className="mt-1 text-[14px] text-[#475569]">
              配置多智能体默认供应商、按角色独立指定模型（如为视觉识别指定多模态模型）及主备自动切换链；密钥仅本地加密留存
            </p>

            <div className="mt-4 space-y-4">
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div>
                  <label
                    htmlFor="prov-select"
                    className="mb-1 block text-[13.5px] font-semibold text-[#334155]"
                  >
                    选择模型供应商
                  </label>
                  <select
                    id="prov-select"
                    value={editProvId}
                    onChange={(e) => handleSelectEditProvider(e.target.value)}
                    className="min-h-[40px] w-full rounded-[8px] border border-[#CBD5E1] bg-[#F8FAFC] px-3 text-[14px] font-semibold"
                  >
                    {(providers?.providers ?? []).map((p) => (
                      <option key={p.provider_id} value={p.provider_id}>
                        {p.name}（
                        {p.status === 'VERIFIED'
                          ? '已连通'
                          : p.configured
                            ? '已配置'
                            : '未配置'}
                        ）
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="prov-model"
                    className="mb-1 block text-[13.5px] font-semibold text-[#334155]"
                  >
                    默认模型名称
                  </label>
                  <input
                    id="prov-model"
                    type="text"
                    value={modelName}
                    onChange={(e) => setModelName(e.target.value)}
                    className="mono min-h-[40px] w-full rounded-[8px] border border-[#CBD5E1] bg-white px-3 text-[14px]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="prov-url"
                    className="mb-1 block text-[13.5px] font-semibold text-[#334155]"
                  >
                    服务地址
                  </label>
                  <input
                    id="prov-url"
                    type="text"
                    value={baseUrl}
                    onChange={(e) => setBaseUrl(e.target.value)}
                    className="mono min-h-[40px] w-full rounded-[8px] border border-[#CBD5E1] bg-white px-3 text-[14px]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="prov-key"
                    className="mb-1 block text-[13.5px] font-semibold text-[#334155]"
                  >
                    访问密钥（留空则保持当前已存密钥）
                  </label>
                  <input
                    id="prov-key"
                    type="password"
                    value={apiKeyInput}
                    onChange={(e) => setApiKeyInput(e.target.value)}
                    placeholder={currentProv?.key_masked || '输入新密钥'}
                    className="mono min-h-[40px] w-full rounded-[8px] border border-[#CBD5E1] bg-white px-3 text-[14px]"
                  />
                </div>
              </div>

              {provNotice && (
                <div
                  role={provNotice.tone === 'error' ? 'alert' : 'status'}
                  className={`rounded-[8px] border px-3.5 py-2.5 text-[14px] font-medium ${
                    provNotice.tone === 'error'
                      ? 'border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C]'
                      : 'border-[#BFDBFE] bg-[#EFF6FF] text-[#1D4ED8]'
                  }`}
                >
                  {provNotice.text}
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2.5">
                <Button
                  variant="primary"
                  disabled={provBusy}
                  onClick={() => void handleSaveProvider(false)}
                >
                  保存并设为默认
                </Button>
                <Button
                  variant="secondary"
                  disabled={provBusy}
                  onClick={() => void handleProbe()}
                >
                  测试连通性
                </Button>
                {currentProv?.circuit_open && (
                  <Button
                    variant="amber"
                    disabled={provBusy}
                    onClick={() => void handleSaveProvider(true)}
                  >
                    恢复服务连接
                  </Button>
                )}
              </div>

              {/* 分角色模型分配（role_overrides）与主备故障切换顺序（fallback_order） */}
              {providers && (
                <div className="mt-6 space-y-4 rounded-[12px] border border-[#E2E8F0] bg-[#F8FAFC] p-4">
                  <div>
                    <h3 className="text-[15px] font-bold text-[#0F172A]">
                      分角色模型路由与主备切换顺序
                    </h3>
                    <p className="mt-0.5 text-[13px] text-[#526075]">
                      默认跟随当前主供应商（
                      {defaultProviderMeta
                        ? `${defaultProviderMeta.name} · ${defaultProviderMeta.model}`
                        : providers.default_provider_id}
                      ）；可为「现场照片识别」单独指定多模态视觉模型，未配置时自动使用本地确定性测宽引擎。
                    </p>
                  </div>

                  <div className="space-y-2.5">
                    {AGENT_ROLES.map((role) => {
                      const draft = roleDrafts[role];
                      const selectedProvObj = providers.providers.find(
                        (p) => p.provider_id === draft.provider_id
                      );
                      const roleLabel =
                        role === 'vision'
                          ? '现场照片识别（视觉多模态）'
                          : ROLE_NAME_ZH[role] || role;
                      return (
                        <div
                          key={role}
                          className="grid grid-cols-1 items-center gap-2 rounded-[8px] border border-[#E2E8F0] bg-white px-3 py-2.5 sm:grid-cols-[200px_180px_1fr]"
                        >
                          <label
                            htmlFor={`role-prov-${role}`}
                            className="text-[13.5px] font-semibold text-[#0F172A]"
                          >
                            {roleLabel}
                          </label>
                          <select
                            id={`role-prov-${role}`}
                            value={draft.provider_id}
                            onChange={(e) => {
                              const nextPid = e.target.value;
                              const nextDefaultModel =
                                providers.providers.find((p) => p.provider_id === nextPid)
                                  ?.model ?? '';
                              setRoleDrafts((prev) => ({
                                ...prev,
                                [role]: {
                                  provider_id: nextPid,
                                  model: nextPid ? nextDefaultModel : '',
                                },
                              }));
                              setRoutingNotice(null);
                            }}
                            className="min-h-[36px] rounded-[8px] border border-[#CBD5E1] bg-[#F8FAFC] px-2.5 text-[13.5px] font-medium text-[#0F172A]"
                          >
                            <option value="">跟随默认供应商</option>
                            {providers.providers.map((p) => (
                              <option key={p.provider_id} value={p.provider_id}>
                                {p.name}
                              </option>
                            ))}
                          </select>
                          {draft.provider_id ? (
                            <input
                              id={`role-model-${role}`}
                              type="text"
                              aria-label={`${roleLabel} 模型名称`}
                              value={draft.model}
                              onChange={(e) => {
                                const val = e.target.value;
                                setRoleDrafts((prev) => ({
                                  ...prev,
                                  [role]: { ...prev[role], model: val },
                                }));
                                setRoutingNotice(null);
                              }}
                              placeholder={
                                role === 'vision'
                                  ? '例如 qwen-vl-max / glm-4v-plus'
                                  : selectedProvObj?.model || '输入模型名称'
                              }
                              className="mono min-h-[36px] w-full rounded-[8px] border border-[#CBD5E1] bg-white px-2.5 text-[13.5px] text-[#0F172A]"
                            />
                          ) : (
                            <div className="mono truncate px-2 text-[13px] text-[#64748B]">
                              当前生效：
                              {defaultProviderMeta
                                ? `${defaultProviderMeta.name} · ${defaultProviderMeta.model}`
                                : '默认供应商'}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {/* 主备自动切换顺序（fallback_order） */}
                  <div className="border-t border-[#E2E8F0] pt-3.5">
                    <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="text-[14px] font-bold text-[#0F172A]">
                          主备自动切换链（备用顺序）
                        </div>
                        <p className="text-[12.5px] text-[#526075]">
                          主供应商超时、限流或暂缓保护时，按下列顺序自动切换至备用供应商
                        </p>
                      </div>
                      {remainingFallbackCandidates.length > 0 && (
                        <div>
                          <label htmlFor="fallback-add-select" className="sr-only">
                            添加备用供应商
                          </label>
                          <select
                            id="fallback-add-select"
                            value=""
                            onChange={(e) => addFallbackItem(e.target.value)}
                            className="min-h-[36px] rounded-[8px] border border-[#CBD5E1] bg-white px-2.5 text-[13px] font-semibold text-[#0F172A]"
                          >
                            <option value="">+ 添加备用供应商...</option>
                            {remainingFallbackCandidates.map((p) => (
                              <option key={p.provider_id} value={p.provider_id}>
                                {p.name}（{p.model}）
                              </option>
                            ))}
                          </select>
                        </div>
                      )}
                    </div>

                    {fallbackDraft.length === 0 ? (
                      <p className="rounded-[8px] border border-dashed border-[#CBD5E1] bg-white px-3 py-2.5 text-[13px] text-[#64748B]">
                        当前未配置备用供应商；可从右上角下拉框按优先级加入。
                      </p>
                    ) : (
                      <div className="space-y-1.5">
                        {fallbackDraft.map((pid, idx) => {
                          const meta = providerNameById.get(pid);
                          return (
                            <div
                              key={pid}
                              className="flex items-center justify-between gap-2 rounded-[8px] border border-[#E2E8F0] bg-white px-3 py-2 text-[13.5px]"
                            >
                              <div className="flex min-w-0 items-center gap-2">
                                <span className="mono inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#EFF6FF] text-[12px] font-bold text-[#1D4ED8]">
                                  {idx + 1}
                                </span>
                                <span className="font-semibold text-[#0F172A]">
                                  {meta?.name || pid}
                                </span>
                                {meta?.model && (
                                  <span className="mono truncate text-[12.5px] text-[#64748B]">
                                    {meta.model}
                                  </span>
                                )}
                              </div>
                              <div className="flex shrink-0 items-center gap-1">
                                <button
                                  type="button"
                                  disabled={idx === 0}
                                  aria-label={`将 ${meta?.name || pid} 上移`}
                                  onClick={() => moveFallbackItem(idx, -1)}
                                  className="inline-flex h-8 w-8 items-center justify-center rounded-[6px] border border-[#E2E8F0] text-[#475569] hover:bg-[#F8FAFC] disabled:opacity-40"
                                >
                                  <ArrowUp className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  disabled={idx === fallbackDraft.length - 1}
                                  aria-label={`将 ${meta?.name || pid} 下移`}
                                  onClick={() => moveFallbackItem(idx, 1)}
                                  className="inline-flex h-8 w-8 items-center justify-center rounded-[6px] border border-[#E2E8F0] text-[#475569] hover:bg-[#F8FAFC] disabled:opacity-40"
                                >
                                  <ArrowDown className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  aria-label={`移除备用供应商 ${meta?.name || pid}`}
                                  onClick={() => removeFallbackItem(pid)}
                                  className="inline-flex h-8 w-8 items-center justify-center rounded-[6px] border border-[#E2E8F0] text-[#64748B] hover:bg-[#FEF2F2] hover:text-[#B91C1C]"
                                >
                                  <X className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {routingNotice && (
                    <div
                      role={routingNotice.tone === 'error' ? 'alert' : 'status'}
                      className={`rounded-[8px] border px-3.5 py-2.5 text-[13.5px] font-medium ${
                        routingNotice.tone === 'error'
                          ? 'border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C]'
                          : 'border-[#A7F3D0] bg-[#ECFDF5] text-[#047857]'
                      }`}
                    >
                      {routingNotice.text}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                    <Button
                      variant="secondary"
                      disabled={provBusy}
                      onClick={() => void handleSaveRoleRouting()}
                    >
                      保存分角色路由与备用链
                    </Button>
                  </div>
                </div>
              )}
            </div>
          </section>
        </div>
      )}

      {/* 分区 2：国标规范条款库 */}
      {tab === 'rules' && (
        <div
          id="tools-panel-rules"
          role="tabpanel"
          aria-labelledby="tools-tab-rules"
          tabIndex={0}
        >
          <section className="rounded-[14px] border border-[#E2E8F0] bg-white p-6">
            <div className="mb-4 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <BookOpen className="h-5 w-5 text-[#2563EB]" />
                <h2 className="text-[18px] font-bold text-[#0F172A]">国标规范条款库</h2>
              </div>
              <span className="mono text-[13.5px] text-[#475569]">
                T/CECS 788-2020（{rules?.version ?? 'v1.0'}）
              </span>
            </div>

            <div className="mb-4">
              <label
                htmlFor="rule-search-input"
                className="mb-1 block text-[13.5px] font-semibold text-[#334155]"
              >
                检索条款编号或关键字
              </label>
              <input
                id="rule-search-input"
                type="text"
                value={ruleSearch}
                onChange={(e) => setRuleSearch(e.target.value)}
                placeholder="例如 5.0.4、5.0.12、四舍五入、收敛"
                className="min-h-[40px] w-full rounded-[8px] border border-[#CBD5E1] bg-[#F8FAFC] px-3 text-[14px]"
              />
            </div>

            {clausesList.length === 0 ? (
              <EmptyState
                title="未找到匹配的规范条款"
                description="请更换条款编号或关键词重新检索。"
                action={
                  ruleSearch ? (
                    <Button size="sm" variant="secondary" onClick={() => setRuleSearch('')}>
                      清空检索词
                    </Button>
                  ) : undefined
                }
              />
            ) : (
              <div className="scroller max-h-[460px] space-y-3 overflow-y-auto pr-1">
                {clausesList.map((c) => (
                  <div key={c.id} className="rounded-[12px] bg-[#F8FAFC] p-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <strong className="text-[14.5px] text-[#0F172A]">{c.title}</strong>
                      <span className="mono shrink-0 text-[13px] font-semibold text-[#2563EB]">
                        {c.id}
                      </span>
                    </div>
                    <p className="mt-1.5 text-[13.5px] leading-relaxed text-[#475569]">
                      {c.excerpt}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}
    </main>
  );
};
