import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  BookOpen,
  CheckCircle2,
  GitCompare,
  Play,
  RefreshCw,
  SlidersHorizontal,
} from 'lucide-react';
import { probeProvider, refitTsiPls, runStabilityBenchmark, saveProviders } from '../../api';
import { FAULT_MODES, ROLE_NAME_ZH, RUN_STATUS_META } from '../../constants';
import type {
  CompareRunsResponse,
  DatasetSummary,
  PlsRefitResponse,
  ProvidersResponse,
  RulesResponse,
  RunSummary,
  StabilityBenchmarkResponse,
} from '../../types';
import { Badge, Button, EmptyState } from '../ui/Primitives';

type ToolsTab = 'history' | 'rules' | 'debug';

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
  onOpenRun: (runId: string) => void;
  onReplayRun: (runId: string) => void;
  onArchiveToggle: (runId: string, archived: boolean) => void;
  onCompareRuns: (runA: string, runB: string) => Promise<void>;
  onRunFaultDrill: (faultMode: string) => void;
  onRefreshProviders: () => Promise<void>;
  onRefreshRuns: () => Promise<void>;
}

function formatLocalTimestamp(iso: string | undefined): string {
  if (!iso) return '';
  const hasTz = /[zZ]$|[+-]\d{2}:?\d{2}$/.test(iso);
  const d = new Date(hasTz ? iso : `${iso}Z`);
  if (Number.isNaN(d.getTime())) return iso.replace('T', ' ').slice(0, 16);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export const ToolsPage: React.FC<ToolsPageProps> = ({
  runs,
  datasets,
  selectedDatasetId,
  activeRunId,
  rules,
  providers,
  compareData,
  onOpenRun,
  onReplayRun,
  onArchiveToggle,
  onCompareRuns,
  onRunFaultDrill,
  onRefreshProviders,
  onRefreshRuns,
}) => {
  const [tab, setTab] = useState<ToolsTab>('history');

  // 历史筛选与对比勾选
  const [archiveFilter, setArchiveFilter] = useState<'all' | 'archived'>('all');
  const [selectedCompare, setSelectedCompare] = useState<string[]>([]);
  const [comparing, setComparing] = useState<boolean>(false);

  // 3 轮一致性校验：自动排除空白纯图模板，默认选 81 环权威基准避免开箱失败
  const benchmarkDatasets = useMemo(
    () => datasets.filter((d) => d.dataset_id !== 'photo_only_clean'),
    [datasets]
  );
  const defaultBenchDs = useMemo(() => {
    if (selectedDatasetId && selectedDatasetId !== 'photo_only_clean') return selectedDatasetId;
    return benchmarkDatasets[0]?.dataset_id ?? 'case1_cecs81';
  }, [benchmarkDatasets, selectedDatasetId]);

  const [benchDatasetId, setBenchDatasetId] = useState<string>(defaultBenchDs);
  const [benchLoading, setBenchLoading] = useState<boolean>(false);
  const [benchRes, setBenchRes] = useState<StabilityBenchmarkResponse | null>(null);
  const [benchError, setBenchError] = useState<string | null>(null);

  useEffect(() => {
    if (!benchDatasetId || benchDatasetId === 'photo_only_clean') {
      setBenchDatasetId(defaultBenchDs);
    }
  }, [benchDatasetId, defaultBenchDs]);

  // 国标条款检索
  const [ruleSearch, setRuleSearch] = useState<string>('');

  // TSI 动态 40→41 组在线重拟合（自报告页迁入，报告页为签署性交付文档不留模型修改入口）
  const [extraTsr, setExtraTsr] = useState<string>('3.5');
  const [plsResult, setPlsResult] = useState<PlsRefitResponse | null>(null);
  const [plsLoading, setPlsLoading] = useState<boolean>(false);
  const [plsError, setPlsError] = useState<string | null>(null);

  // tablist roving tabindex：仅当前选中 tab 可聚焦，方向键切换并移动焦点
  const tabRefs = useRef<Partial<Record<ToolsTab, HTMLButtonElement | null>>>({});

  const handleTabKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    const idx = TAB_ITEMS.findIndex((t) => t.id === tab);
    const delta = e.key === 'ArrowRight' ? 1 : TAB_ITEMS.length - 1;
    const next = TAB_ITEMS[(idx + delta) % TAB_ITEMS.length];
    setTab(next.id);
    tabRefs.current[next.id]?.focus();
  };

  // 模型供应商配置（监听异步 providers 同步初始化）
  const firstProv = providers?.providers?.[0];
  const [editProvId, setEditProvId] = useState<string>(firstProv?.provider_id ?? 'deepseek');
  const currentProv =
    providers?.providers?.find((p) => p.provider_id === editProvId) ?? firstProv ?? null;
  const [baseUrl, setBaseUrl] = useState<string>(currentProv?.base_url ?? '');
  const [modelName, setModelName] = useState<string>(currentProv?.model ?? '');
  const [apiKeyInput, setApiKeyInput] = useState<string>('');
  const [provNotice, setProvNotice] = useState<{ text: string; tone: 'info' | 'error' } | null>(null);
  const [provBusy, setProvBusy] = useState<boolean>(false);

  useEffect(() => {
    if (!providers?.providers?.length) return;
    const matched =
      providers.providers.find((p) => p.provider_id === editProvId) ?? providers.providers[0];
    if (matched) {
      if (matched.provider_id !== editProvId) setEditProvId(matched.provider_id);
      setBaseUrl((prev) => prev || matched.base_url || '');
      setModelName((prev) => prev || matched.model || '');
    }
  }, [editProvId, providers]);

  const handleSelectEditProvider = (pid: string) => {
    setEditProvId(pid);
    const p = providers?.providers?.find((x) => x.provider_id === pid);
    setBaseUrl(p?.base_url ?? '');
    setModelName(p?.model ?? '');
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
    setBenchLoading(true);
    setBenchError(null);
    try {
      const res = await runStabilityBenchmark({
        dataset_id: benchDatasetId || defaultBenchDs,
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
    setPlsLoading(true);
    setPlsError(null);
    try {
      const res = await refitTsiPls({
        run_id: activeRunId ?? undefined,
        dataset_id: selectedDatasetId,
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
        text: resp.message || '模型配置已保存并设为当前默认模型。',
        tone: 'info',
      });
      await onRefreshProviders();
    } catch (err) {
      setProvNotice({
        text: err instanceof Error ? err.message : '保存配置失败',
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
        text: res.message,
        tone: res.ok ? 'info' : 'error',
      });
      await onRefreshProviders();
    } catch (err) {
      setProvNotice({
        text: err instanceof Error ? err.message : '连通性测试失败',
        tone: 'error',
      });
    } finally {
      setProvBusy(false);
    }
  };

  const visibleRuns = useMemo(() => {
    if (archiveFilter === 'archived') return runs.filter((r) => Boolean(r.is_archived));
    return runs;
  }, [archiveFilter, runs]);

  const clausesList = useMemo(() => {
    const map = rules?.clauses ?? {};
    const q = ruleSearch.trim().toLowerCase();
    return Object.entries(map).filter(
      ([id, c]) =>
        !q ||
        id.toLowerCase().includes(q) ||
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

  const resolveRoleProviderLabel = (roleKey: string): string => {
    const override = providers?.role_overrides?.[roleKey] as
      | string
      | { provider_id?: string; model?: string }
      | undefined;
    const pid =
      typeof override === 'string'
        ? override
        : override?.provider_id || providers?.default_provider_id || '';
    const meta = providerNameById.get(pid);
    const model =
      (typeof override === 'object' && override?.model) || meta?.model || '';
    if (meta) {
      return model ? `${meta.name} · ${model}` : meta.name;
    }
    return pid || '未配置';
  };

  return (
    <main className="mx-auto w-full max-w-[1180px] px-4 py-6 sm:px-5">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[28px] font-extrabold leading-tight text-[#0F172A] sm:text-[30px]">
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
                  历史评估记录（显示 {visibleRuns.length} / 共 {runs.length} 条）
                </h2>
                <p className="text-[14px] text-[#475569]">勾选任意 2 条记录即可执行逐项并排对比</p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <div className="inline-flex rounded-[8px] border border-[#E2E8F0] bg-[#F8FAFC] p-0.5">
                  <button
                    type="button"
                    onClick={() => setArchiveFilter('all')}
                    className={`press-btn min-h-[34px] rounded-[6px] px-3 text-[13.5px] font-semibold ${
                      archiveFilter === 'all'
                        ? 'bg-white text-[#0F172A] shadow-sm'
                        : 'text-[#475569]'
                    }`}
                  >
                    全部记录
                  </button>
                  <button
                    type="button"
                    onClick={() => setArchiveFilter('archived')}
                    className={`press-btn min-h-[34px] rounded-[6px] px-3 text-[13.5px] font-semibold ${
                      archiveFilter === 'archived'
                        ? 'bg-white text-[#0F172A] shadow-sm'
                        : 'text-[#475569]'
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
                    {comparing ? '正在对比...' : `对比选中的 2 次运行（已选 ${selectedCompare.length}/2）`}
                  </span>
                </Button>
              </div>
            </div>

            {visibleRuns.length === 0 ? (
              <EmptyState
                title={archiveFilter === 'archived' ? '暂无已归档记录' : '暂无历史评估记录'}
                description={
                  archiveFilter === 'archived'
                    ? '可在全部记录中点击右侧「归档」按钮收藏重要评估结果。'
                    : '在工作台完成一次诊断后，结果会自动保存在这里。'
                }
                action={
                  archiveFilter === 'archived' ? (
                    <Button size="sm" variant="secondary" onClick={() => setArchiveFilter('all')}>
                      查看全部记录
                    </Button>
                  ) : undefined
                }
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-[14px]">
                  <thead>
                    <tr className="border-y border-[#E2E8F0] bg-[#F8FAFC] text-[#475569]">
                      <th className="w-12 whitespace-nowrap px-3 py-2.5 text-center font-semibold">对比</th>
                      <th className="px-3 py-2.5 text-left font-semibold">算例与说明</th>
                      <th className="whitespace-nowrap px-3 py-2.5 text-left font-semibold">状态</th>
                      <th className="whitespace-nowrap px-3 py-2.5 text-right font-semibold">综合定级</th>
                      <th className="whitespace-nowrap px-3 py-2.5 text-right font-semibold">TSI</th>
                      <th className="whitespace-nowrap px-3 py-2.5 text-right font-semibold">轮次</th>
                      <th className="w-[240px] whitespace-nowrap px-3 py-2.5 text-right font-semibold">操作</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleRuns.map((r) => {
                      const checked = selectedCompare.includes(r.run_id);
                      const st = RUN_STATUS_META[r.status] ?? { label: r.status, tone: 'neutral' };
                      const formattedTime = formatLocalTimestamp(r.started_at);
                      return (
                        <tr key={r.run_id} className="border-b border-[#E2E8F0] hover:bg-[#F8FAFC]">
                          <td className="px-3 py-3 text-center">
                            <input
                              type="checkbox"
                              aria-label={`勾选对比 ${r.dataset_name || r.dataset_id}`}
                              checked={checked}
                              onChange={() => toggleCompareId(r.run_id)}
                              className="h-4 w-4 accent-[#2563EB]"
                            />
                          </td>
                          <td className="px-3 py-3">
                            <div className="flex flex-wrap items-center gap-2 font-bold text-[#0F172A]">
                              <span>
                                {(r.preset_label || r.dataset_name || r.dataset_id)
                                  .replace(/E-401\s*/g, '')
                                  .replace(/自愈/g, '自动查错重算')}
                              </span>
                              {r.is_archived && <Badge tone="accent">已归档</Badge>}
                            </div>
                            <div className="mono text-[13px] text-[#526075]">{formattedTime}</div>
                          </td>
                          <td className="whitespace-nowrap px-3 py-3">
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
                          <td className="mono whitespace-nowrap px-3 py-3 text-right font-bold text-[#0F172A]">
                            {r.summary?.interval_level != null ? `${r.summary.interval_level} 级` : '-'}
                          </td>
                          <td className="mono whitespace-nowrap px-3 py-3 text-right font-semibold text-[#0F172A]">
                            {r.summary?.tsi ?? '-'}
                          </td>
                          <td className="mono whitespace-nowrap px-3 py-3 text-right text-[#475569]">
                            第 {r.rounds} 轮
                          </td>
                          <td className="whitespace-nowrap px-3 py-3 text-right">
                            {/* 固定三槽位对齐，降级行内「打开」为次级按钮，彻底消除 25 个亮蓝按钮刷屏 */}
                            <div className="inline-grid grid-cols-[72px_84px_76px] items-center justify-end gap-1.5">
                              <Button
                                size="sm"
                                variant="secondary"
                                onClick={() => onOpenRun(r.run_id)}
                                className="w-full"
                              >
                                查看结果
                              </Button>
                              {r.status === 'DELIVERED' ? (
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  onClick={() => onReplayRun(r.run_id)}
                                  className="w-full"
                                >
                                  回放协作
                                </Button>
                              ) : (
                                <span aria-hidden="true" />
                              )}
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => onArchiveToggle(r.run_id, !Boolean(r.is_archived))}
                                className="w-full"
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
            )}
          </section>

          {compareData && (
            <section className="rounded-[14px] border border-[#BFDBFE] bg-white p-6">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-[18px] font-bold text-[#0F172A]">双运行逐项对比结果</h2>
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
                        <td className="px-3.5 py-2.5 font-semibold text-[#0F172A]">{m.label}</td>
                        <td className="mono px-3.5 py-2.5 text-right text-[#0F172A]">
                          {String(m.val_a ?? '-')}
                        </td>
                        <td className="mono px-3.5 py-2.5 text-right text-[#0F172A]">
                          {String(m.val_b ?? '-')}
                        </td>
                        <td className="px-3.5 py-2.5 text-right">
                          <Badge tone={m.match ? 'green' : 'amber'}>{m.match ? '一致' : '有差异'}</Badge>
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

      {/* 分区 3：工程调试（一致性压测、查错演练、模型服务配置、TSI 重拟合） */}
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
              工程调试区用于演示与自检，不属于日常评估流程。
            </p>
          </div>

          <section className="rounded-[14px] border border-[#E2E8F0] bg-white p-6">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <h2 className="text-[18px] font-bold text-[#0F172A]">一键 3 轮重复一致性校验</h2>
                <p className="mt-1 text-[14px] text-[#475569]">
                  连续独立运行 3 轮完整评估，检验同一份隧道数据是否 100% 产出完全一致的评估结论
                </p>
              </div>
              <div className="flex flex-wrap items-end gap-3">
                <div>
                  <label htmlFor="bench-ds" className="mb-1 block text-[13px] font-semibold text-[#334155]">
                    校验算例
                  </label>
                  <select
                    id="bench-ds"
                    value={benchDatasetId}
                    onChange={(e) => setBenchDatasetId(e.target.value)}
                    className="min-h-[40px] rounded-[8px] border border-[#CBD5E1] bg-[#F8FAFC] px-3 text-[14px] font-semibold"
                  >
                    {benchmarkDatasets.map((d) => (
                      <option key={d.dataset_id} value={d.dataset_id}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                </div>
                <Button variant="primary" disabled={benchLoading} onClick={() => void handleRunBenchmark()}>
                  <RefreshCw className={`h-4 w-4 ${benchLoading ? 'animate-spin' : ''}`} />
                  <span>{benchLoading ? '正在连续执行 3 轮...' : '运行 3 轮一致性校验'}</span>
                </Button>
              </div>
            </div>

            {benchError && (
              <p role="alert" className="mt-3 text-[14px] font-semibold text-[#B91C1C]">
                {benchError}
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
                          <td className="px-3.5 py-2.5 font-bold text-[#0F172A] tabular-nums">第 {item.trial} 轮</td>
                          <td className="mono px-3.5 py-2.5 text-right">{item.interval_level ?? '-'} 级</td>
                          <td className="mono px-3.5 py-2.5 text-right">{item.tsi ?? '-'}</td>
                          <td className="mono px-3.5 py-2.5 text-right">{item.cloud_copula_level ?? '-'} 级</td>
                          <td className="mono px-3.5 py-2.5 text-right">{item.duration_s.toFixed(2)}</td>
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

          <section className="rounded-[14px] border border-[#E2E8F0] bg-white p-6">
            <h2 className="text-[18px] font-bold text-[#0F172A]">多智能体查错打回演练</h2>
            <p className="mt-1 text-[14px] text-[#475569]">
              选择任意演练场景，系统将自动以国标基准算例切回工作台，实时演示审查智能体抓出错误并打回编程智能体重写
            </p>
            <div className="mt-4 divide-y divide-[#E2E8F0] rounded-[12px] border border-[#E2E8F0]">
              {FAULT_MODES.filter((f) => f.id !== 'none').map((fm) => (
                <div
                  key={fm.id}
                  className="flex flex-col justify-between gap-3 bg-white px-4 py-3.5 sm:flex-row sm:items-center"
                >
                  <div className="min-w-0">
                    <h3 className="text-[15px] font-bold text-[#0F172A]">{fm.label}</h3>
                    <p className="mt-0.5 text-[14px] text-[#475569]">{fm.desc}</p>
                  </div>
                  <div className="shrink-0">
                    <Button size="sm" variant="secondary" onClick={() => onRunFaultDrill(fm.id)}>
                      <Play className="h-3.5 w-3.5 text-[#2563EB]" />
                      <span>启动此演练</span>
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          </section>

          <section className="rounded-[14px] border border-[#E2E8F0] bg-white p-6">
            <h2 className="text-[18px] font-bold text-[#0F172A]">在线大模型服务设置</h2>
            <p className="mt-1 text-[14px] text-[#475569]">
              配置多智能体使用的在线大模型地址与密钥；密钥仅在本地安全保存，不在界面明文显示
            </p>

            <div className="mt-4 space-y-4">
              <div>
                <label htmlFor="prov-select" className="mb-1 block text-[13.5px] font-semibold text-[#334155]">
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
                      {p.name}（{p.status === 'VERIFIED' ? '已连通' : p.configured ? '已配置' : '未配置'}）
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="prov-url" className="mb-1 block text-[13.5px] font-semibold text-[#334155]">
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
                <label htmlFor="prov-model" className="mb-1 block text-[13.5px] font-semibold text-[#334155]">
                  模型名称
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
                <label htmlFor="prov-key" className="mb-1 block text-[13.5px] font-semibold text-[#334155]">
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

              {providers && (
                <div className="rounded-[12px] bg-[#F8FAFC] p-4 text-[13.5px]">
                  <div className="mb-2.5 font-bold text-[#0F172A]">各执行角色当前生效模型</div>
                  <div className="space-y-2">
                    {(['vision', 'planner', 'coder', 'reviewer', 'reporter'] as const).map((r) => (
                      <div
                        key={r}
                        className="flex items-center justify-between gap-3 border-b border-[#E2E8F0] pb-1.5 last:border-b-0 last:pb-0"
                      >
                        <span className="shrink-0 font-medium text-[#475569]">
                          {ROLE_NAME_ZH[r] || (r === 'vision' ? '视觉识别智能体' : r)}
                        </span>
                        <span className="mono truncate font-semibold text-[#0F172A]">
                          {resolveRoleProviderLabel(r)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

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

              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                <Button variant="primary" disabled={provBusy} onClick={() => void handleSaveProvider(false)}>
                  保存并设为默认
                </Button>
                <Button variant="secondary" disabled={provBusy} onClick={() => void handleProbe()}>
                  测试连通性
                </Button>
                {currentProv?.circuit_open && (
                  <Button variant="amber" disabled={provBusy} onClick={() => void handleSaveProvider(true)}>
                    恢复服务连接
                  </Button>
                )}
              </div>
            </div>
          </section>

          <section className="rounded-[14px] border border-[#E2E8F0] bg-white p-6">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-[18px] font-bold text-[#0F172A]">TSI 动态 40→41 组在线重拟合</h2>
              <SlidersHorizontal className="h-4 w-4 text-[#2563EB]" />
            </div>
            <p className="mt-1 text-[14px] text-[#475569]">
              输入新增实测服役评分（TSR），实时验证追加第 41 组样本后回归权重与预测 TSI 的变化。
            </p>

            <div className="mt-4 flex flex-wrap items-end gap-2.5">
              <div className="w-full max-w-[280px] min-w-[160px] flex-1">
                <label htmlFor="tools-pls-extra-tsr" className="mb-1 block text-[13px] font-semibold text-[#334155]">
                  追加第 41 组实测 TSR（1.0 ~ 5.0）
                </label>
                <input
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
              <Button variant="secondary" disabled={plsLoading} onClick={() => void handleRunPlsRefit()}>
                {plsLoading ? '重拟合中...' : '运行 41 组重拟合'}
              </Button>
            </div>

            {plsError && (
              <p role="alert" className="mt-2 text-[13.5px] font-semibold text-[#B91C1C]">
                {plsError}
              </p>
            )}

            {plsResult && (
              <div className="mt-4 grid grid-cols-1 gap-2.5 rounded-[8px] border border-[#BFDBFE] bg-[#EFF6FF] p-3 text-[13.5px] sm:grid-cols-2">
                <div>
                  <span className="text-[#475569]">40 组基准预测</span>
                  <div className="mono font-bold text-[#0F172A]">
                    TSI = {plsResult.predicted_tsi_40?.toFixed(3) ?? '-'}（R² {plsResult.baseline_40.r2.toFixed(3)}）
                  </div>
                </div>
                <div>
                  <span className="text-[#475569]">41 组重拟合预测</span>
                  <div className="mono font-bold text-[#1D4ED8]">
                    TSI = {plsResult.predicted_tsi_41?.toFixed(3) ?? '-'}（R² {plsResult.refit_41?.r2.toFixed(3) ?? '-'}）
                  </div>
                </div>
              </div>
            )}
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
              <label htmlFor="rule-search-input" className="mb-1 block text-[13.5px] font-semibold text-[#334155]">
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
                {clausesList.map(([id, c]) => (
                  <div key={id} className="rounded-[12px] bg-[#F8FAFC] p-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <strong className="text-[14.5px] text-[#0F172A]">{c.title}</strong>
                      <span className="mono shrink-0 text-[13px] font-semibold text-[#2563EB]">{id}</span>
                    </div>
                    <p className="mt-1.5 text-[13.5px] leading-relaxed text-[#475569]">{c.excerpt}</p>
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
