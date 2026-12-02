import React, { useMemo, useState } from 'react';
import {
  Archive,
  BookOpen,
  CheckCircle2,
  GitCompare,
  Play,
  RefreshCw,
  Settings,
  ShieldCheck,
} from 'lucide-react';
import { probeProvider, runStabilityBenchmark, saveProviders } from '../../api';
import { FAULT_MODES, ROLE_NAME_ZH, RUN_STATUS_META } from '../../constants';
import type {
  CompareRunsResponse,
  DatasetSummary,
  ProvidersResponse,
  RulesResponse,
  RunSummary,
  StabilityBenchmarkResponse,
} from '../../types';
import { Badge, Button, EmptyState } from '../ui/Primitives';

type ToolsTab = 'history' | 'verify' | 'settings';

export interface ToolsPageProps {
  runs: RunSummary[];
  datasets: DatasetSummary[];
  selectedDatasetId: string;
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

export const ToolsPage: React.FC<ToolsPageProps> = ({
  runs,
  datasets,
  selectedDatasetId,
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

  // 历史对比勾选
  const [selectedCompare, setSelectedCompare] = useState<string[]>([]);
  const [comparing, setComparing] = useState<boolean>(false);

  // 3 轮确定性稳定性压测
  const [benchDatasetId, setBenchDatasetId] = useState<string>(selectedDatasetId);
  const [benchLoading, setBenchLoading] = useState<boolean>(false);
  const [benchRes, setBenchRes] = useState<StabilityBenchmarkResponse | null>(null);
  const [benchError, setBenchError] = useState<string | null>(null);

  // 国标条款检索
  const [ruleSearch, setRuleSearch] = useState<string>('');

  // 模型供应商配置
  const firstProv = providers?.providers?.[0];
  const [editProvId, setEditProvId] = useState<string>(firstProv?.provider_id ?? 'deepseek');
  const currentProv =
    providers?.providers?.find((p) => p.provider_id === editProvId) ?? firstProv ?? null;
  const [baseUrl, setBaseUrl] = useState<string>(currentProv?.base_url ?? '');
  const [modelName, setModelName] = useState<string>(currentProv?.model ?? '');
  const [apiKeyInput, setApiKeyInput] = useState<string>('');
  const [provNotice, setProvNotice] = useState<string | null>(null);
  const [provBusy, setProvBusy] = useState<boolean>(false);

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
        dataset_id: benchDatasetId || selectedDatasetId,
        repeats: 3,
      });
      setBenchRes(res);
      await onRefreshRuns();
    } catch (err) {
      setBenchError(err instanceof Error ? err.message : '稳定性压测执行失败');
    } finally {
      setBenchLoading(false);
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
      setProvNotice(resp.message || '模型配置已保存并设为默认路由。');
      await onRefreshProviders();
    } catch (err) {
      setProvNotice(err instanceof Error ? err.message : '保存配置失败');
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
      setProvNotice(res.message);
      await onRefreshProviders();
    } catch (err) {
      setProvNotice(err instanceof Error ? err.message : '连通性探测失败');
    } finally {
      setProvBusy(false);
    }
  };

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

  return (
    <main className="mx-auto w-full max-w-[1180px] px-5 py-6">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[30px] font-extrabold leading-tight text-[#0F172A]">归档与工程工具</h1>
          <p className="mt-1 text-[15px] text-[#475569]">
            管理历史评估记录、并排对比结果、验证多轮一致性、演练查错重写或配置模型与国标规则
          </p>
        </div>

        <div
          className="inline-flex rounded-[10px] border border-[#E2E8F0] bg-white p-1"
          role="tablist"
          aria-label="工具分类"
        >
          {(
            [
              { id: 'history', label: '历史归档与对比', icon: <Archive className="h-4 w-4" /> },
              { id: 'verify', label: '一致性压测与演练', icon: <ShieldCheck className="h-4 w-4" /> },
              { id: 'settings', label: '国标条款与模型设置', icon: <Settings className="h-4 w-4" /> },
            ] as Array<{ id: ToolsTab; label: string; icon: React.ReactNode }>
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={tab === item.id}
              onClick={() => setTab(item.id)}
              className={`press-btn inline-flex h-10 items-center gap-2 rounded-[8px] px-4 text-[14.5px] font-semibold ${
                tab === item.id
                  ? 'bg-[#2563EB] text-white'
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
        <div className="space-y-6">
          <section className="rounded-[14px] border border-[#E2E8F0] bg-white p-6">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-[18px] font-bold text-[#0F172A]">历史评估记录（共 {runs.length} 条）</h2>
                <p className="text-[14px] text-[#475569]">勾选任意 2 条记录即可执行逐项并排对比</p>
              </div>
              <Button
                variant="primary"
                disabled={selectedCompare.length !== 2 || comparing}
                onClick={() => void handleDoCompare()}
              >
                <GitCompare className="h-4 w-4" />
                <span>
                  {comparing ? '正在对比...' : `对比选中的 2 次运行（已选 ${selectedCompare.length}/2）`}
                </span>
              </Button>
            </div>

            {runs.length === 0 ? (
              <EmptyState title="暂无历史评估记录" description="在工作台完成一次诊断后，结果会自动保存在这里。" />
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
                      <th className="whitespace-nowrap px-3 py-2.5 text-right font-semibold">操作</th>
                    </tr>
                  </thead>
                  <tbody>
                    {runs.map((r) => {
                      const checked = selectedCompare.includes(r.run_id);
                      const st = RUN_STATUS_META[r.status] ?? { label: r.status, tone: 'neutral' };
                      const formattedTime = r.started_at
                        ? r.started_at.replace('T', ' ').slice(0, 16)
                        : '';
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
                            <div className="font-bold text-[#0F172A]">
                              {(r.preset_label || r.dataset_name || r.dataset_id)
                                .replace(/E-401\s*/g, '')
                                .replace(/自愈/g, '自动查错重算')}
                            </div>
                            <div className="mono text-[13px] text-[#526075]">{formattedTime}</div>
                          </td>
                          <td className="whitespace-nowrap px-3 py-3">
                            <Badge tone={r.status === 'DELIVERED' ? 'green' : r.status === 'FAILED' ? 'red' : 'neutral'}>
                              {st.label}
                            </Badge>
                          </td>
                          <td className="mono whitespace-nowrap px-3 py-3 text-right font-bold text-[#0F172A]">
                            {r.summary?.interval_level != null ? `${r.summary.interval_level} 级` : '-'}
                          </td>
                          <td className="mono whitespace-nowrap px-3 py-3 text-right font-semibold text-[#0F172A]">
                            {r.summary?.tsi ?? '-'}
                          </td>
                          <td className="mono whitespace-nowrap px-3 py-3 text-right text-[#475569]">第 {r.rounds} 轮</td>
                          <td className="whitespace-nowrap px-3 py-3 text-right">
                            <div className="inline-flex items-center gap-2">
                              <Button size="sm" variant="primary" onClick={() => onOpenRun(r.run_id)}>
                                打开
                              </Button>
                              {r.status === 'DELIVERED' && (
                                <Button size="sm" variant="secondary" onClick={() => onReplayRun(r.run_id)}>
                                  回放协作
                                </Button>
                              )}
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => onArchiveToggle(r.run_id, !Boolean(r.is_archived))}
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

      {/* 分区 2：3 轮一致性压测 + 查错打回演练 */}
      {tab === 'verify' && (
        <div className="space-y-6">
          <section className="rounded-[14px] border border-[#E2E8F0] bg-white p-6">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <h2 className="text-[18px] font-bold text-[#0F172A]">一键 3 轮确定性一致性压测</h2>
                <p className="mt-1 text-[14px] text-[#475569]">
                  连续独立运行 3 轮完整评估，检验同一份隧道数据是否 100% 产出完全一致的结果指纹
                </p>
              </div>
              <div className="flex items-end gap-3">
                <div>
                  <label htmlFor="bench-ds" className="mb-1 block text-[13px] font-semibold text-[#334155]">
                    压测算例
                  </label>
                  <select
                    id="bench-ds"
                    value={benchDatasetId}
                    onChange={(e) => setBenchDatasetId(e.target.value)}
                    className="h-10 rounded-[8px] border border-[#CBD5E1] bg-[#F8FAFC] px-3 text-[14px] font-semibold"
                  >
                    {datasets.map((d) => (
                      <option key={d.dataset_id} value={d.dataset_id}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                </div>
                <Button variant="primary" disabled={benchLoading} onClick={() => void handleRunBenchmark()}>
                  <RefreshCw className={`h-4 w-4 ${benchLoading ? 'animate-spin' : ''}`} />
                  <span>{benchLoading ? '正在连续执行 3 轮...' : '立即运行 3 轮压测'}</span>
                </Button>
              </div>
            </div>

            {benchError && <p className="mt-3 text-[14px] text-[#DC2626]">{benchError}</p>}

            {benchRes && (
              <div className="mt-5 space-y-4">
                <div className="flex flex-wrap items-center gap-3 rounded-[10px] border border-[#A7F3D0] bg-[#ECFDF5] px-4 py-3 text-[14.5px] font-semibold text-[#047857]">
                  <CheckCircle2 className="h-5 w-5" />
                  <span>
                    {benchRes.all_identical
                      ? `3 轮独立连跑 100% 一致（结果指纹数 ${benchRes.unique_hash_count}，总用时 ${benchRes.total_duration_s.toFixed(2)} 秒）`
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
                        <th className="px-3.5 py-2.5 text-right font-semibold">结果指纹</th>
                      </tr>
                    </thead>
                    <tbody>
                      {benchRes.runs.map((item) => (
                        <tr key={item.run_id} className="border-b border-[#E2E8F0]">
                          <td className="px-3.5 py-2.5 font-bold text-[#0F172A]">第 {item.trial} 轮</td>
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
              点击任意演练卡片，将自动跳转回工作台，让你实时观看审查智能体如何抓出错误并打回编程智能体重写
            </p>
            <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
              {FAULT_MODES.filter((f) => f.id !== 'none').map((fm) => (
                <div
                  key={fm.id}
                  className="flex flex-col justify-between gap-3 rounded-[12px] border border-[#E2E8F0] bg-[#F8FAFC] p-4"
                >
                  <div>
                    <h3 className="text-[15.5px] font-bold text-[#0F172A]">{fm.label}</h3>
                    <p className="mt-1 text-[14px] text-[#475569]">{fm.desc}</p>
                  </div>
                  <div>
                    <Button size="sm" variant="primary" onClick={() => onRunFaultDrill(fm.id)}>
                      <Play className="h-3.5 w-3.5" />
                      <span>启动本次演练</span>
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* 分区 3：国标条款库与模型路由设置 */}
      {tab === 'settings' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1.1fr_1fr]">
          <section className="rounded-[14px] border border-[#E2E8F0] bg-white p-6">
            <div className="mb-4 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <BookOpen className="h-5 w-5 text-[#2563EB]" />
                <h2 className="text-[18px] font-bold text-[#0F172A]">国标规范条款库</h2>
              </div>
              <span className="mono text-[13.5px] text-[#475569]">{rules?.version ?? 'cecs788_v1.0'}</span>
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
                className="h-10 w-full rounded-[8px] border border-[#CBD5E1] bg-[#F8FAFC] px-3 text-[14px]"
              />
            </div>

            <div className="scroller max-h-[460px] space-y-3 overflow-y-auto pr-1">
              {clausesList.map(([id, c]) => (
                <div key={id} className="rounded-[10px] border border-[#E2E8F0] bg-[#F8FAFC] p-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <strong className="text-[14.5px] text-[#0F172A]">{c.title}</strong>
                    <span className="mono text-[13px] font-semibold text-[#2563EB]">{id}</span>
                  </div>
                  <p className="mt-1.5 text-[13.5px] leading-relaxed text-[#475569]">{c.excerpt}</p>
                </div>
              ))}
            </div>
          </section>

          <section className="rounded-[14px] border border-[#E2E8F0] bg-white p-6">
            <h2 className="text-[18px] font-bold text-[#0F172A]">模型服务与角色路由</h2>
            <p className="mt-1 text-[14px] text-[#475569]">
              配置各智能体使用的在线大模型地址与密钥；密钥仅在本地安全保存，不在前端明文显示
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
                  className="h-10 w-full rounded-[8px] border border-[#CBD5E1] bg-[#F8FAFC] px-3 text-[14px] font-semibold"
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
                  className="mono h-10 w-full rounded-[8px] border border-[#CBD5E1] bg-white px-3 text-[14px]"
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
                  className="mono h-10 w-full rounded-[8px] border border-[#CBD5E1] bg-white px-3 text-[14px]"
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
                  className="mono h-10 w-full rounded-[8px] border border-[#CBD5E1] bg-white px-3 text-[14px]"
                />
              </div>

              {providers?.role_overrides && (
                <div className="rounded-[10px] border border-[#E2E8F0] bg-[#F8FAFC] p-3.5 text-[13.5px]">
                  <div className="mb-2 font-bold text-[#0F172A]">当前智能体分工模型</div>
                  <div className="grid grid-cols-2 gap-2">
                    {['planner', 'coder', 'reviewer', 'reporter'].map((r) => (
                      <div key={r} className="flex items-center justify-between gap-2">
                        <span className="text-[#475569]">{ROLE_NAME_ZH[r] || r}</span>
                        <span className="mono font-semibold text-[#0F172A]">
                          {providers.default_provider_id}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {provNotice && (
                <div className="rounded-[8px] border border-[#BFDBFE] bg-[#EFF6FF] px-3.5 py-2.5 text-[14px] text-[#1D4ED8]">
                  {provNotice}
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
                    解除熔断冷却
                  </Button>
                )}
              </div>
            </div>
          </section>
        </div>
      )}
    </main>
  );
};
