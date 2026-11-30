import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  GitCompare,
  GitCompareArrows,
  KeyRound,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { fetchProviders, probeProvider, saveProviders } from '../api';
import { DEFECT_TYPE_LABELS } from '../constants';
import type {
  CompareRunsResponse,
  DiffResponse,
  ProbeResponse,
  ProvidersResponse,
  RoleOverrideValue,
  RulesResponse,
  StabilityBenchmarkResponse,
} from '../types';

const ROLE_LABELS: Array<{ key: string; label: string }> = [
  { key: 'vision', label: '视觉巡检智能体' },
  { key: 'planner', label: '规划智能体' },
  { key: 'coder', label: '编程智能体' },
  { key: 'reviewer', label: '归因路由智能体' },
  { key: 'reporter', label: '报告仲裁智能体' },
];

const AGENT_TARGET_ZH: Record<string, string> = {
  vision: '视觉巡检智能体',
  planner: '规划智能体',
  coder: '编程智能体',
  reviewer: '归因路由智能体',
  reporter: '报告仲裁智能体',
};

let cachedDisplayTransition: boolean | undefined;
function canTransitionDisplay(): boolean {
  if (cachedDisplayTransition !== undefined) return cachedDisplayTransition;
  if (typeof window === 'undefined' || !window.CSS?.supports?.('transition-behavior', 'allow-discrete') || !document.body) {
    return false;
  }
  const probe = document.createElement('div');
  probe.style.cssText = 'transition: display 1s allow-discrete !important; display: block;';
  document.body.appendChild(probe);
  getComputedStyle(probe).display;
  probe.style.display = 'none';
  cachedDisplayTransition = getComputedStyle(probe).display === 'block';
  probe.remove();
  return cachedDisplayTransition;
}

function supportsTopLayerExit(): boolean {
  return typeof window !== 'undefined' && Boolean(window.CSS?.supports?.('overlay', 'auto')) && canTransitionDisplay();
}

interface NativeObsidianDialogProps {
  open: boolean;
  onClose: () => void;
  titleId: string;
  title: string;
  icon: React.ReactNode;
  widthClass?: string;
  children: React.ReactNode;
}

const NativeObsidianDialog: React.FC<NativeObsidianDialogProps> = ({
  open,
  onClose,
  titleId,
  title,
  icon,
  widthClass = 'w-[min(860px,calc(100vw-48px))]',
  children,
}) => {
  const dlgRef = useRef<HTMLDialogElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const requestAnimatedClose = async () => {
    const el = dlgRef.current;
    if (!el || !el.open) {
      onCloseRef.current();
      return;
    }
    if (!supportsTopLayerExit()) {
      el.setAttribute('data-closing', '');
      const anims = el.getAnimations({ subtree: true });
      if (anims.length > 0) {
        await Promise.race([
          Promise.allSettled(anims.map((a) => a.finished)),
          new Promise((r) => setTimeout(r, 350)),
        ]);
      }
      el.removeAttribute('data-closing');
    }
    if (el.open) el.close();
    onCloseRef.current();
  };

  useEffect(() => {
    const el = dlgRef.current;
    if (!el) return;
    if (open && !el.open) {
      el.showModal();
    } else if (!open && el.open) {
      el.close();
    }
  }, [open]);

  useEffect(() => {
    const el = dlgRef.current;
    if (!el) return;

    const handleCancel = (ev: Event) => {
      ev.preventDefault();
      void requestAnimatedClose();
    };
    const handleNativeClose = () => {
      el.returnValue = '';
      onCloseRef.current();
    };

    el.addEventListener('cancel', handleCancel);
    el.addEventListener('close', handleNativeClose);

    let pressedOutside = false;
    const isOutside = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    const onPointerDown = (e: PointerEvent) => {
      if (!('closedBy' in HTMLDialogElement.prototype)) {
        pressedOutside = isOutside(e);
      }
    };
    const onPointerUp = (e: PointerEvent) => {
      if (!('closedBy' in HTMLDialogElement.prototype) && pressedOutside && isOutside(e)) {
        void requestAnimatedClose();
      }
    };

    el.addEventListener('pointerdown', onPointerDown);
    el.addEventListener('pointerup', onPointerUp);

    return () => {
      el.removeEventListener('cancel', handleCancel);
      el.removeEventListener('close', handleNativeClose);
      el.removeEventListener('pointerdown', onPointerDown);
      el.removeEventListener('pointerup', onPointerUp);
    };
  }, []);

  return (
    <dialog
      ref={dlgRef}
      {...({ closedby: 'any' } as Record<string, unknown>)}
      aria-labelledby={titleId}
      className={`obsidian-dialog ${widthClass}`}
    >
      <div className="flex items-center justify-between border-b border-white/[0.085] px-[18px] py-3.5">
        <h1
          id={titleId}
          className="m-0 inline-flex items-center gap-2 text-[14.5px] font-semibold text-[#F1F4F8]"
        >
          {icon}
          <span>{title}</span>
        </h1>
        <button
          type="button"
          aria-label="关闭弹窗"
          onClick={() => void requestAnimatedClose()}
          className="press-btn inline-flex h-7 w-7 items-center justify-center rounded-[6px] text-[#98A4B5] hover:bg-white/[0.08] hover:text-[#F1F4F8]"
        >
          <X className="h-4 w-4" strokeWidth={2} />
        </button>
      </div>
      <div className="scroller min-h-0 flex-1 overflow-y-auto px-[18px] py-4">{children}</div>
    </dialog>
  );
};

/* =====================================================================
 * 1. Provider Config Modal
 * ===================================================================== */
export interface ProviderConfigModalProps {
  open: boolean;
  data: ProvidersResponse | null;
  onClose: () => void;
  onUpdated: (next: ProvidersResponse) => void;
}

export const ProviderConfigModal: React.FC<ProviderConfigModalProps> = ({
  open,
  data,
  onClose,
  onUpdated,
}) => {
  const [selectedId, setSelectedId] = useState<string>('deepseek');
  const [baseUrl, setBaseUrl] = useState<string>('');
  const [model, setModel] = useState<string>('');
  const [apiKeyInput, setApiKeyInput] = useState<string>('');
  const [isDefault, setIsDefault] = useState<boolean>(true);
  const [roleOverrides, setRoleOverrides] = useState<Record<string, RoleOverrideValue>>({});
  const [fallbackOrder, setFallbackOrder] = useState<string[]>([]);
  const [tokenBudget, setTokenBudget] = useState<string>('60000');
  const [saving, setSaving] = useState<boolean>(false);
  const [probing, setProbing] = useState<boolean>(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const providers = data?.providers ?? [];
  const activeProvider = providers.find((p) => p.provider_id === selectedId) ?? providers[0] ?? null;
  const effectiveDefaultId =
    isDefault && activeProvider
      ? activeProvider.provider_id
      : data?.default_provider_id || providers[0]?.provider_id || 'deepseek';

  const wasOpenRef = useRef<boolean>(false);

  useEffect(() => {
    if (open && !wasOpenRef.current && data) {
      const defId = data.default_provider_id || providers[0]?.provider_id || 'deepseek';
      setSelectedId(defId);
      setRoleOverrides({ ...(data.role_overrides ?? {}) });
      setFallbackOrder([...(data.fallback_order ?? [])]);
      setTokenBudget(String(data.token_budget_per_run ?? 60000));
      setFeedback(null);
    }
    wasOpenRef.current = open;
  }, [open, data]);

  useEffect(() => {
    if (!open || !data) return;
    setRoleOverrides({ ...(data.role_overrides ?? {}) });
    setFallbackOrder([...(data.fallback_order ?? [])]);
    setTokenBudget(String(data.token_budget_per_run ?? 60000));
  }, [data?.updated_at]);

  useEffect(() => {
    if (!activeProvider) return;
    setBaseUrl(activeProvider.base_url);
    setModel(activeProvider.model);
    setApiKeyInput('');
    setIsDefault(data?.default_provider_id === activeProvider.provider_id);
  }, [activeProvider?.provider_id, data?.default_provider_id]);

  const toggleFallbackProvider = (pid: string) => {
    setFallbackOrder((prev) =>
      prev.includes(pid) ? prev.filter((x) => x !== pid) : [...prev, pid]
    );
  };

  const handleSave = async (revokeKey = false, resetCircuit = false) => {
    if (!activeProvider) return;
    setSaving(true);
    setFeedback(null);
    try {
      // Normalize role_overrides to structured { provider_id, model } objects
      const normalizedOverrides: Record<string, RoleOverrideValue> = {};
      for (const r of ROLE_LABELS) {
        const cur = roleOverrides[r.key];
        const pid = typeof cur === 'string' ? cur : cur?.provider_id || '';
        if (pid) {
          const pItem = providers.find((x) => x.provider_id === pid);
          const ovModel =
            (typeof cur === 'object' && cur?.model) ||
            (pid === activeProvider.provider_id ? model.trim() : pItem?.model) ||
            '';
          normalizedOverrides[r.key] = { provider_id: pid, model: ovModel };
        } else {
          normalizedOverrides[r.key] = null;
        }
      }

      const cleanedFallback = fallbackOrder.filter((pid) => pid !== effectiveDefaultId);
      const parsedBudget = Math.max(0, Math.floor(Number(tokenBudget) || 0));

      const updated = await saveProviders({
        default_provider_id: isDefault ? activeProvider.provider_id : data?.default_provider_id,
        provider_id: activeProvider.provider_id,
        base_url: baseUrl.trim(),
        model: model.trim(),
        api_key: apiKeyInput.trim() || undefined,
        revoke_key: revokeKey,
        role_overrides: normalizedOverrides,
        fallback_order: cleanedFallback,
        token_budget_per_run: parsedBudget,
        reset_circuit: resetCircuit,
      });
      setApiKeyInput('');
      onUpdated(updated);
      setFeedback({
        ok: true,
        text: resetCircuit
          ? '已解除熔断冷却并恢复线路调用'
          : updated.message || '供应商与高可用网关配置已安全保存',
      });
    } catch (err) {
      setFeedback({ ok: false, text: err instanceof Error ? err.message : '保存失败' });
    } finally {
      setSaving(false);
    }
  };

  const handleProbe = async () => {
    if (!activeProvider) return;
    setProbing(true);
    setFeedback(null);
    try {
      const res: ProbeResponse = await probeProvider({
        provider_id: activeProvider.provider_id,
        base_url: baseUrl.trim(),
        model: model.trim(),
        api_key: apiKeyInput.trim() || undefined,
      });
      // Refresh provider list so persisted status & last_probe_msg update immediately
      const refreshed = await fetchProviders().catch(() => null);
      if (refreshed) onUpdated(refreshed);
      setFeedback({
        ok: res.ok,
        text: res.ok
          ? `连通探活通过（延迟 ${res.latency_ms ?? 0} ms）`
          : res.message || '连通探活未通过',
      });
    } catch (err) {
      setFeedback({ ok: false, text: err instanceof Error ? err.message : '探活失败' });
    } finally {
      setProbing(false);
    }
  };

  return (
    <NativeObsidianDialog
      open={open}
      onClose={onClose}
      titleId="provider-dialog-title"
      title="多供应商模型路由与脱敏凭据配置"
      icon={<KeyRound className="h-4 w-4 text-[#93C5FD]" strokeWidth={2} />}
      widthClass="w-[min(800px,calc(100vw-48px))]"
    >
      <div className="grid grid-cols-[232px_1fr] gap-4">
        <div className="space-y-1.5">
          <div className="mb-1 text-[11px] font-semibold text-[#627084]">兼容供应商预设</div>
          {providers.map((p) => {
            const sel = p.provider_id === activeProvider?.provider_id;
            const isDef = data?.default_provider_id === p.provider_id;
            const statusZh = p.circuit_open
              ? `熔断 ${p.circuit_remaining_s ?? 0}s`
              : p.status === 'VERIFIED' || p.status === 'READY'
              ? '已连通'
              : p.status === 'DEGRADED' || p.status === 'ERROR'
              ? '异常降级'
              : p.configured
              ? '已配置'
              : '未配置';
            const statusCls = p.circuit_open
              ? 'bg-[#D4963A]/22 text-[#FCD34D]'
              : p.status === 'VERIFIED' || p.status === 'READY'
              ? 'bg-[#3E9B76]/22 text-[#86EFAC]'
              : p.status === 'DEGRADED' || p.status === 'ERROR'
              ? 'bg-[#E5484D]/22 text-[#FCA5A5]'
              : p.configured
              ? 'bg-[#3B82F6]/20 text-[#BFDBFE]'
              : 'bg-white/[0.06] text-[#98A4B5]';

            return (
              <button
                key={p.provider_id}
                type="button"
                onClick={() => setSelectedId(p.provider_id)}
                className={`press-btn flex w-full flex-col gap-0.5 rounded-[8px] border px-3 py-2 text-left ${
                  sel
                    ? 'border-[#3B82F6]/50 bg-[#3B82F6]/15'
                    : 'border-white/[0.06] bg-white/[0.02] hover:bg-white/[0.05]'
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[12.5px] font-semibold text-[#F1F4F8]">{p.name}</span>
                  <div className="inline-flex items-center gap-1">
                    {isDef && (
                      <span className="rounded bg-[#3B82F6] px-1.5 py-0.5 text-[9.5px] text-white">
                        默认
                      </span>
                    )}
                    <span className={`rounded px-1.5 py-0.5 text-[9.5px] ${statusCls}`}>
                      {statusZh}
                    </span>
                  </div>
                </div>
                <div className="mono truncate text-[11px] text-[#98A4B5]">
                  {p.model}
                  {p.key_masked ? ` · ${p.key_masked}` : p.requires_key ? '' : ' · 免密钥'}
                </div>
                {p.last_probe_msg && (
                  <div className="truncate text-[10px] text-[#627084]">{p.last_probe_msg}</div>
                )}
              </button>
            );
          })}
        </div>

        {activeProvider && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-[13.5px] font-semibold text-[#F1F4F8]">
                {activeProvider.name} 参数设置
              </span>
              <label className="inline-flex cursor-pointer items-center gap-1.5 text-[12px] text-[#98A4B5]">
                <input
                  type="checkbox"
                  checked={isDefault}
                  onChange={(e) => setIsDefault(e.target.checked)}
                />
                <span>设为全局默认供应商</span>
              </label>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <label className="flex flex-col gap-1 text-[11.5px] text-[#98A4B5]">
                <span>服务地址</span>
                <input
                  type="text"
                  value={baseUrl}
                  onChange={(e) => setBaseUrl(e.target.value)}
                  className="mono h-8 rounded-[7px] border border-white/[0.085] bg-[#06080C]/75 px-2.5 text-[12px] text-[#F1F4F8]"
                />
              </label>
              <label className="flex flex-col gap-1 text-[11.5px] text-[#98A4B5]">
                <span>默认模型名称</span>
                <input
                  type="text"
                  value={model}
                  onChange={(e) => setModel(e.target.value)}
                  className="mono h-8 rounded-[7px] border border-white/[0.085] bg-[#06080C]/75 px-2.5 text-[12px] text-[#F1F4F8]"
                />
              </label>
            </div>

            {activeProvider.requires_key && (
              <div>
                <div className="mb-1 flex items-center justify-between text-[11.5px]">
                  <span className="text-[#98A4B5]">访问密钥（仅服务端脱敏保存）</span>
                  {activeProvider.key_masked && (
                    <span className="mono text-[#86EFAC]">当前：{activeProvider.key_masked}</span>
                  )}
                </div>
                <div className="flex gap-2">
                  <input
                    type="password"
                    value={apiKeyInput}
                    onChange={(e) => setApiKeyInput(e.target.value)}
                    placeholder="留空保留当前已配置密钥，或输入新密钥覆盖"
                    className="h-8 flex-1 rounded-[7px] border border-white/[0.085] bg-[#06080C]/75 px-2.5 text-[12px] text-[#F1F4F8]"
                  />
                  {activeProvider.configured && (
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => void handleSave(true)}
                      className="press-btn inline-flex h-8 items-center gap-1 whitespace-nowrap rounded-[7px] border border-[#E5484D]/40 bg-[#E5484D]/12 px-2.5 text-[11.5px] text-[#FCA5A5] hover:bg-[#E5484D]/22"
                    >
                      <Trash2 className="h-3.5 w-3.5" strokeWidth={2} />
                      <span>撤销密钥</span>
                    </button>
                  )}
                </div>
              </div>
            )}

            <div className="border-t border-white/[0.07] pt-2.5">
              <div className="mb-2 text-[11.5px] font-medium text-[#98A4B5]">
                分角色路由覆盖（留空继承全局默认）
              </div>
              <div className="space-y-1.5">
                {ROLE_LABELS.map((r) => {
                  const cur = roleOverrides[r.key];
                  const val = typeof cur === 'string' ? cur : cur?.provider_id || '';
                  return (
                    <div key={r.key} className="flex items-center justify-between gap-3">
                      <span className="text-[12px] text-[#98A4B5]">{r.label}</span>
                      <select
                        value={val}
                        onChange={(e) => {
                          const nextPid = e.target.value;
                          const matched = providers.find((x) => x.provider_id === nextPid);
                          setRoleOverrides((prev) => ({
                            ...prev,
                            [r.key]: nextPid
                              ? { provider_id: nextPid, model: matched?.model || '' }
                              : null,
                          }));
                        }}
                        className="h-7 w-[240px] rounded-[6px] border border-white/[0.085] bg-[#06080C]/75 px-2 text-[11.5px] text-[#F1F4F8]"
                      >
                        <option value="" className="bg-[#10151E]">
                          跟随全局默认
                        </option>
                        {providers.map((p) => (
                          <option key={p.provider_id} value={p.provider_id} className="bg-[#10151E]">
                            {p.name} ({p.model})
                          </option>
                        ))}
                      </select>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="border-t border-white/[0.07] pt-2.5">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-[11.5px] font-medium text-[#98A4B5]">
                  高可用网关容灾与令牌预算
                </span>
                <span className="text-[10.5px] text-[#627084]">主线路连续失败 3 次自动熔断 60 秒</span>
              </div>

              <div className="space-y-2 rounded-[8px] border border-white/[0.07] bg-white/[0.02] p-2.5">
                <div>
                  <div className="mb-1.5 text-[11px] text-[#98A4B5]">
                    备选故障切换顺序（按点击顺序自动接管）
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {providers
                      .filter((p) => p.provider_id !== effectiveDefaultId)
                      .map((p) => {
                        const orderIdx = fallbackOrder.indexOf(p.provider_id);
                        const active = orderIdx >= 0;
                        return (
                          <button
                            key={p.provider_id}
                            type="button"
                            data-fallback-provider={p.provider_id}
                            aria-pressed={active}
                            onClick={() => toggleFallbackProvider(p.provider_id)}
                            className={`press-btn inline-flex h-6 items-center gap-1 rounded-[5px] border px-2 text-[11px] ${
                              active
                                ? 'border-[#3B82F6]/55 bg-[#3B82F6]/20 text-[#DBEAFE]'
                                : 'border-white/[0.08] bg-[#06080C]/70 text-[#98A4B5] hover:text-[#F1F4F8]'
                            }`}
                          >
                            {active && (
                              <span className="mono font-semibold text-[#93C5FD]">
                                {orderIdx + 1}.
                              </span>
                            )}
                            <span>{p.name}</span>
                          </button>
                        );
                      })}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-3 border-t border-white/[0.06] pt-2">
                  <label
                    htmlFor="input-token-budget"
                    className="text-[11.5px] text-[#98A4B5]"
                  >
                    单次运行令牌预算上限（0 表示不限）
                  </label>
                  <input
                    id="input-token-budget"
                    type="number"
                    min="0"
                    step="5000"
                    value={tokenBudget}
                    onChange={(e) => setTokenBudget(e.target.value)}
                    className="mono h-7 w-[124px] rounded-[6px] border border-white/[0.09] bg-[#06080C]/80 px-2 text-right text-[11.5px] text-[#F1F4F8]"
                  />
                </div>

                {activeProvider.circuit_open && (
                  <div className="flex items-center justify-between gap-2 rounded-[6px] border border-[#D4963A]/40 bg-[#D4963A]/12 px-2.5 py-1.5 text-[11px] text-[#FDE68A]">
                    <span>
                      当前线路熔断冷却中（剩余 {activeProvider.circuit_remaining_s ?? 0} 秒）
                    </span>
                    <button
                      id="btn-reset-circuit"
                      type="button"
                      disabled={saving}
                      onClick={() => void handleSave(false, true)}
                      className="press-btn rounded bg-[#D4963A]/25 px-2 py-0.5 text-[11px] font-medium text-[#FEF3C7] hover:bg-[#D4963A]/40"
                    >
                      解除熔断冷却
                    </button>
                  </div>
                )}
              </div>
            </div>

            {feedback && (
              <div
                className={`rounded-[7px] border px-3 py-2 text-[12px] ${
                  feedback.ok
                    ? 'border-[#3E9B76]/40 bg-[#3E9B76]/14 text-[#86EFAC]'
                    : 'border-[#E5484D]/40 bg-[#E5484D]/14 text-[#FCA5A5]'
                }`}
              >
                {feedback.text}
              </div>
            )}

            <div className="flex items-center justify-between border-t border-white/[0.07] pt-3">
              <button
                type="button"
                disabled={probing}
                onClick={() => void handleProbe()}
                className="press-btn inline-flex h-8 items-center gap-1.5 rounded-[7px] border border-white/[0.1] bg-white/[0.045] px-3 text-[12px] text-[#F1F4F8] hover:bg-white/[0.09] disabled:opacity-45"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${probing ? 'animate-spin' : ''}`} strokeWidth={2} />
                <span>{probing ? '探活中' : '测试连通探活'}</span>
              </button>

              <div className="inline-flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="press-btn h-8 rounded-[7px] border border-white/[0.085] px-3 text-[12px] text-[#98A4B5] hover:bg-white/[0.06] hover:text-[#F1F4F8]"
                >
                  关闭
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleSave(false)}
                  className="press-btn h-8 rounded-[7px] bg-[#3B82F6] px-3.5 text-[12px] font-medium text-white hover:bg-[#2563EB] disabled:opacity-45"
                >
                  {saving ? '保存中' : '保存配置'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </NativeObsidianDialog>
  );
};

/* =====================================================================
 * 2. Code Red/Green Diff Modal
 * ===================================================================== */
export interface CodeDiffModalProps {
  open: boolean;
  diffData: DiffResponse | null;
  onClose: () => void;
}

export const CodeDiffModal: React.FC<CodeDiffModalProps> = ({ open, diffData, onClose }) => {
  const revisions = diffData?.revisions ?? [];
  const reviews = diffData?.reviews ?? [];
  const [selectedRound, setSelectedRound] = useState<number>(1);

  useEffect(() => {
    if (revisions.length > 0) {
      setSelectedRound(revisions[revisions.length - 1].round);
    }
  }, [revisions.length, open]);

  const activeRev = revisions.find((r) => r.round === selectedRound) ?? revisions[0] ?? null;
  const diffLines = (activeRev?.diff_from_prev || '').split('\n').filter((l) => l.length > 0);
  const codeLines = (activeRev?.code_text || '').split('\n');
  const astErrors = activeRev?.ast_errors ?? [];

  return (
    <NativeObsidianDialog
      open={open}
      onClose={onClose}
      titleId="diff-dialog-title"
      title="计算脚本多轮迭代红绿差异与归因审阅"
      icon={<GitCompare className="h-4 w-4 text-[#93C5FD]" strokeWidth={2} />}
      widthClass="w-[min(920px,calc(100vw-48px))]"
    >
      {revisions.length === 0 ? (
        <div className="py-10 text-center text-[13px] text-[#98A4B5]">
          本次运行尚未生成可执行计算脚本（可能在前置规则或数据入检阶段已被安全拦截）。
        </div>
      ) : (
        <>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex items-center gap-1.5">
              {revisions.map((rev) => (
                <button
                  key={rev.round}
                  type="button"
                  onClick={() => setSelectedRound(rev.round)}
                  className={`press-btn mono h-7 rounded-[6px] border px-2.5 text-[11.5px] ${
                    rev.round === activeRev?.round
                      ? 'border-[#3B82F6]/50 bg-[#3B82F6] text-white'
                      : 'border-white/[0.085] bg-white/[0.04] text-[#98A4B5] hover:text-[#F1F4F8]'
                  }`}
                >
                  第 {rev.round} 轮 ({rev.line_count} 行)
                </button>
              ))}
            </div>

            {activeRev && (
              <div className="mono text-[11.5px] text-[#98A4B5]">
                安全门禁：{activeRev.ast_passed ? '通过' : '拦截'} · 退出状态：
                {activeRev.exit_code == null ? '未执行' : activeRev.exit_code} · 耗时：
                {activeRev.exec_ms ?? 0} ms
              </div>
            )}
          </div>

          {astErrors.length > 0 && (
            <div className="mb-3 rounded-[8px] border border-[#E5484D]/40 bg-[#E5484D]/10 px-3 py-2 text-[11.5px] text-[#FECACA]">
              <div className="font-semibold">静态安全门禁拦截明细：</div>
              <ul className="mt-1 list-disc space-y-0.5 pl-4">
                {astErrors.map((err, i) => (
                  <li key={i}>
                    {typeof err === 'string'
                      ? err
                      : `${err.line ? `第 ${err.line} 行 · ` : ''}${err.message || err.kind || '非法语句'}`}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {reviews.map((rev) => (
            <div
              key={`${rev.round}-${rev.error_code}`}
              className="mb-3 rounded-[8px] border border-[#DF6B3B]/35 bg-[#DF6B3B]/10 px-3 py-2.5"
            >
              <div className="text-[12.5px] font-semibold text-[#FDBA74]">
                第 {rev.round} 轮归因驳回 · {rev.error_code} · 退回目标：
                {AGENT_TARGET_ZH[rev.target_agent] ?? rev.target_agent}
              </div>
              <div className="mt-1 text-[12px] text-[#CBD5E1]">根因：{rev.root_cause}</div>
              <div className="mt-0.5 text-[12px] text-[#98A4B5]">修复指令：{rev.fix_instructions}</div>
            </div>
          ))}

          <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
            <div>
              <div className="mb-1.5 text-[11.5px] text-[#627084]">相对上一轮红绿差异</div>
              <div className="scroller max-h-[340px] overflow-auto rounded-[8px] border border-white/[0.08] bg-[#05070B]/90 p-2.5 font-mono text-[11px] leading-[1.6]">
                {diffLines.length === 0 ? (
                  <div className="text-[#627084]">本轮为初始生成版本，无上一轮差异。</div>
                ) : (
                  diffLines.map((line, i) => {
                    const isAdd = line.startsWith('+') && !line.startsWith('+++');
                    const isDel = line.startsWith('-') && !line.startsWith('---');
                    return (
                      <div
                        key={i}
                        className={`whitespace-pre px-1.5 ${
                          isAdd
                            ? 'bg-[#3E9B76]/20 text-[#BBF7D0]'
                            : isDel
                            ? 'bg-[#E5484D]/20 text-[#FECACA]'
                            : 'text-[#98A4B5]'
                        }`}
                      >
                        {line}
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            <div>
              <div className="mb-1.5 text-[11.5px] text-[#627084]">
                第 {activeRev?.round ?? 1} 轮完整计算脚本（calc_agent.py）
              </div>
              <div className="scroller max-h-[340px] overflow-auto rounded-[8px] border border-white/[0.08] bg-[#05070B]/90 p-2.5 font-mono text-[11px] leading-[1.6] text-[#CBD5E1]">
                {codeLines.map((line, i) => (
                  <div
                    key={i}
                    className={`flex gap-2.5 whitespace-pre ${
                      line.includes('@rule[') ? 'bg-[#3B82F6]/15 text-[#93C5FD]' : ''
                    }`}
                  >
                    <span className="min-w-[26px] select-none text-right text-[#627084]">
                      {i + 1}
                    </span>
                    <span>{line}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </>
      )}
    </NativeObsidianDialog>
  );
};

/* =====================================================================
 * 3. Dual-Run Deterministic Compare Modal
 * ===================================================================== */
export interface CompareRunsModalProps {
  open: boolean;
  data: CompareRunsResponse | null;
  error: string | null;
  onClose: () => void;
}

export const CompareRunsModal: React.FC<CompareRunsModalProps> = ({
  open,
  data,
  error,
  onClose,
}) => {
  return (
    <NativeObsidianDialog
      open={open}
      onClose={onClose}
      titleId="compare-dialog-title"
      title="双历史运行确定性一致性对比"
      icon={<GitCompareArrows className="h-4 w-4 text-[#93C5FD]" strokeWidth={2} />}
      widthClass="w-[min(760px,calc(100vw-48px))]"
    >
      {error ? (
        <div className="rounded-[9px] border border-[#E5484D]/45 bg-[#E5484D]/12 p-4 text-[12.5px] text-[#FECACA]">
          <div className="flex items-center gap-2 font-semibold">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>无法完成对比</span>
          </div>
          <p className="mt-1 text-[12px] text-[#FCA5A5]">{error}</p>
        </div>
      ) : !data ? (
        <div className="py-8 text-center text-[13px] text-[#98A4B5]">正在读取双运行对比结果...</div>
      ) : (
        <div className="space-y-3.5">
          <div
            className={`flex items-center justify-between rounded-[8px] border px-3.5 py-2.5 text-[12.5px] ${
              data.all_identical
                ? 'border-[#3E9B76]/45 bg-[#3E9B76]/14 text-[#86EFAC]'
                : 'border-[#DF6B3B]/45 bg-[#DF6B3B]/14 text-[#FDBA74]'
            }`}
          >
            <span className="inline-flex items-center gap-1.5 font-semibold">
              <CheckCircle2 className="h-4 w-4" strokeWidth={2} />
              <span>
                {data.all_identical
                  ? '两次运行输出结果 100% 一致，逐环零偏差'
                  : `发现 ${data.ring_mismatch_count} 处环级差异`}
              </span>
            </span>
            <span className="mono text-[11px]">
              输入指纹：{data.same_input_hash ? '一致' : '不同'} · 输出指纹：
              {data.same_result_hash ? '一致' : '不同'}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-3">
            {[
              { tag: '运行 A', run: data.run_a },
              { tag: '运行 B', run: data.run_b },
            ].map(({ tag, run }) => (
              <div
                key={tag}
                className="rounded-[8px] border border-white/[0.08] bg-white/[0.025] p-3"
              >
                <div className="text-[12.5px] font-semibold text-[#F1F4F8]">
                  {tag} · {run.preset_label || run.dataset_name || run.dataset_id}
                </div>
                <div className="mono mt-1 text-[11px] text-[#98A4B5]">
                  轮次：{run.rounds} 轮 · 耗时：{run.duration_s?.toFixed(3) ?? '0.000'}s
                </div>
              </div>
            ))}
          </div>

          <div className="overflow-hidden rounded-[8px] border border-white/[0.08]">
            <table className="w-full border-collapse text-left text-[12px]">
              <thead>
                <tr className="border-b border-white/[0.08] bg-white/[0.03] text-[#98A4B5]">
                  <th className="px-3 py-2 font-medium">核心指标</th>
                  <th className="px-3 py-2 font-medium">运行 A</th>
                  <th className="px-3 py-2 font-medium">运行 B</th>
                  <th className="px-3 py-2 font-medium">差值</th>
                  <th className="px-3 py-2 font-medium">判定</th>
                </tr>
              </thead>
              <tbody>
                {data.metrics_diff.map((row) => (
                  <tr key={row.key} className="border-b border-white/[0.05] last:border-b-0">
                    <td className="px-3 py-2 text-[#F1F4F8]">{row.label}</td>
                    <td className="mono px-3 py-2 text-[#CBD5E1]">{row.val_a ?? '无'}</td>
                    <td className="mono px-3 py-2 text-[#CBD5E1]">{row.val_b ?? '无'}</td>
                    <td className="mono px-3 py-2 text-[#98A4B5]">{row.abs_diff ?? 0}</td>
                    <td className="px-3 py-2">
                      <span
                        className={`rounded px-1.5 py-0.5 text-[11px] ${
                          row.match
                            ? 'bg-[#3E9B76]/20 text-[#86EFAC]'
                            : 'bg-[#E5484D]/20 text-[#FCA5A5]'
                        }`}
                      >
                        {row.match ? '一致' : '偏差'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </NativeObsidianDialog>
  );
};

/* =====================================================================
 * 4. National Standard Rules Modal
 * ===================================================================== */
export interface RulesModalProps {
  open: boolean;
  rules: RulesResponse | null;
  onSwitchVersion?: (version: string) => void;
  onClose: () => void;
}

export const RulesModal: React.FC<RulesModalProps> = ({
  open,
  rules,
  onSwitchVersion,
  onClose,
}) => {
  const clauseList = Object.entries(rules?.clauses ?? {});
  const redlineItems = Object.entries(rules?.redlines_5012?.items ?? {});
  const defectTables = Object.entries(rules?.defect_tables ?? {});

  return (
    <NativeObsidianDialog
      open={open}
      onClose={onClose}
      titleId="rules-dialog-title"
      title={`国家标准规则快照 · ${rules?.title || 'T/CECS 788-2020'}`}
      icon={<BookOpen className="h-4 w-4 text-[#93C5FD]" strokeWidth={2} />}
      widthClass="w-[min(840px,calc(100vw-48px))]"
    >
      {!rules ? (
        <div className="py-8 text-center text-[13px] text-[#98A4B5]">正在加载规范条文...</div>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-[8px] border border-white/[0.08] bg-white/[0.025] px-3 py-2 text-[11.5px] text-[#98A4B5]">
            <span className="mono">
              当前版本：{rules.version} · 来源：{rules.source}
            </span>
            {rules.versions && rules.versions.length > 1 && onSwitchVersion && (
              <select
                value={rules.version}
                onChange={(e) => onSwitchVersion(e.target.value)}
                aria-label="切换规则快照版本"
                className="mono h-7 rounded-[6px] border border-white/10 bg-[#06080C] px-2 text-[11px] text-[#F1F4F8]"
              >
                {rules.versions.map((v) => (
                  <option key={v} value={v} className="bg-[#10151E]">
                    {v}
                  </option>
                ))}
              </select>
            )}
          </div>

          {redlineItems.length > 0 && (
            <div>
              <div className="mb-1.5 inline-flex items-center gap-1.5 text-[12px] font-semibold text-[#FECACA]">
                <ShieldAlert className="h-3.5 w-3.5 text-[#F87171]" />
                <span>第 5.0.12 条六类安全红线一票否决（命中即强制 ≥4 级）</span>
              </div>
              <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                {redlineItems.map(([code, desc]) => (
                  <div
                    key={code}
                    className="rounded-[7px] border border-[#E5484D]/25 bg-[#E5484D]/[0.07] px-2.5 py-2 text-[11.5px] text-[#CBD5E1]"
                  >
                    <span className="mono mr-1.5 font-semibold text-[#FCA5A5]">{code}</span>
                    <span>{String(desc)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {defectTables.length > 0 && (
            <div>
              <div className="mb-1.5 text-[12px] font-semibold text-[#F1F4F8]">
                核心结构病害分级阈值摘要
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {defectTables.slice(0, 6).map(([key, tbl]) => (
                  <div
                    key={key}
                    className="rounded-[7px] border border-white/[0.07] bg-white/[0.02] p-2.5 text-[11px]"
                  >
                    <div className="flex items-center justify-between text-[#F1F4F8]">
                      <span className="font-semibold">{DEFECT_TYPE_LABELS[key] || key}</span>
                      <span className="mono text-[#93C5FD]">
                        {tbl.rule_id}（{tbl.unit}）
                      </span>
                    </div>
                    <div className="mono mt-1 flex flex-wrap gap-1 text-[10.5px] text-[#98A4B5]">
                      {tbl.intervals.map((iv) => (
                        <span key={iv.grade} className="rounded bg-white/[0.05] px-1.5 py-0.5">
                          {iv.grade}级:{iv.min}~{iv.max == null ? '∞' : iv.max}
                        </span>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div>
            <div className="mb-1.5 text-[12px] font-semibold text-[#F1F4F8]">
              核心标准条文库（{clauseList.length} 条）
            </div>
            <div className="space-y-2">
              {clauseList.map(([id, item]) => (
                <div
                  key={id}
                  className="rounded-[8px] border border-white/[0.07] bg-white/[0.02] p-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[12.5px] font-semibold text-[#F1F4F8]">{item.title}</span>
                    <span className="mono shrink-0 rounded bg-white/[0.06] px-1.5 py-0.5 text-[10.5px] text-[#93C5FD]">
                      {id} · {item.page}
                    </span>
                  </div>
                  <p className="mt-1.5 text-[12px] leading-relaxed text-[#98A4B5]">{item.excerpt}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </NativeObsidianDialog>
  );
};

/* =====================================================================
 * 5. 3-Run Deterministic Stability Benchmark Modal
 * ===================================================================== */
export interface StabilityBenchmarkModalProps {
  open: boolean;
  loading: boolean;
  data: StabilityBenchmarkResponse | null;
  error: string | null;
  onClose: () => void;
}

export const StabilityBenchmarkModal: React.FC<StabilityBenchmarkModalProps> = ({
  open,
  loading,
  data,
  error,
  onClose,
}) => {
  return (
    <NativeObsidianDialog
      open={open}
      onClose={onClose}
      titleId="stability-dialog-title"
      title="多轮确定性零漂移稳定性压测"
      icon={<ShieldCheck className="h-4 w-4 text-[#86EFAC]" strokeWidth={2} />}
      widthClass="w-[min(820px,calc(100vw-48px))]"
    >
      {loading ? (
        <div className="flex flex-col items-center justify-center gap-3 py-12 text-center">
          <RefreshCw className="h-6 w-6 animate-spin text-[#60A5FA]" strokeWidth={2} />
          <div className="text-[13px] font-medium text-[#F1F4F8]">
            正在同输入连续执行 3 轮确定性诊断与全环指纹比对...
          </div>
          <div className="text-[11.5px] text-[#98A4B5]">
            依次完成独立沙箱验算、跨体系交叉计算及逐环结果一致性校验
          </div>
        </div>
      ) : error ? (
        <div className="rounded-[9px] border border-[#E5484D]/45 bg-[#E5484D]/12 p-4 text-[12.5px] text-[#FECACA]">
          <div className="flex items-center gap-2 font-semibold">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>稳定性压测未能完成</span>
          </div>
          <p className="mt-1 text-[12px] text-[#FCA5A5]">{error}</p>
        </div>
      ) : !data ? (
        <div className="py-10 text-center text-[13px] text-[#98A4B5]">
          点击历史归档面板中的「3 轮压测」发起同输入确定性零漂移实测。
        </div>
      ) : (
        <div className="space-y-3.5">
          {/* Verdict Banner */}
          <div
            className={`flex flex-wrap items-center justify-between gap-2 rounded-[8px] border px-3.5 py-2.5 text-[12.5px] ${
              data.all_identical
                ? 'border-[#3E9B76]/45 bg-[#3E9B76]/14 text-[#86EFAC]'
                : 'border-[#DF6B3B]/45 bg-[#DF6B3B]/14 text-[#FDBA74]'
            }`}
          >
            <span className="inline-flex items-center gap-1.5 font-semibold">
              <CheckCircle2 className="h-4 w-4 shrink-0" strokeWidth={2} />
              <span>
                {data.all_identical
                  ? `连续 ${data.repeats} 轮输出 100% 比特级一致 · 逐环最大偏差 0 项`
                  : `发现 ${data.max_ring_mismatch} 处环级偏差`}
              </span>
            </span>
            <span className="mono text-[11px]">
              唯一输出指纹 {data.unique_hash_count} 个 · 总耗时 {data.total_duration_s.toFixed(2)}s
            </span>
          </div>

          {/* Academic Paper Benchmark Contrast */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="rounded-[8px] border border-[#D4963A]/35 bg-[#D4963A]/[0.08] p-3">
              <div className="text-[11.5px] font-semibold text-[#FDE68A]">
                基线对照 · {data.benchmark_reference.paper}
              </div>
              <p className="mt-1 text-[11.5px] leading-relaxed text-[#CBD5E1]">
                {data.benchmark_reference.baseline_finding}
              </p>
            </div>
            <div className="rounded-[8px] border border-[#3E9B76]/40 bg-[#3E9B76]/[0.09] p-3">
              <div className="text-[11.5px] font-semibold text-[#86EFAC]">
                TunnelCrew 工程实测 · {data.dataset_name}
              </div>
              <p className="mt-1 text-[11.5px] leading-relaxed text-[#E2E8F0]">
                {data.benchmark_reference.tunnelcrew_finding}
              </p>
            </div>
          </div>

          {/* Trial Table */}
          <div className="overflow-x-auto rounded-[8px] border border-white/[0.08]">
            <table className="w-full border-collapse text-left text-[11.5px]">
              <thead>
                <tr className="border-b border-white/[0.08] bg-white/[0.03] text-[#98A4B5]">
                  <th className="px-3 py-2 font-medium">压测轮次</th>
                  <th className="px-3 py-2 font-medium">综合等级</th>
                  <th className="px-3 py-2 font-medium">TSI 指数</th>
                  <th className="px-3 py-2 font-medium">云-Copula</th>
                  <th className="px-3 py-2 font-medium">耗时</th>
                  <th className="px-3 py-2 font-medium">输出指纹（SHA-256）</th>
                </tr>
              </thead>
              <tbody>
                {data.runs.map((row) => {
                  const cleanCloud = row.cloud_copula_level
                    ? `${String(row.cloud_copula_level).replace(/级$/g, '').trim()} 级`
                    : '—';
                  return (
                    <tr
                      key={row.run_id}
                      className="border-b border-white/[0.05] last:border-b-0"
                    >
                      <td className="mono px-3 py-2 font-semibold text-[#F1F4F8]">
                        第 {row.trial} 轮
                      </td>
                      <td className="mono px-3 py-2 text-[#FF6B72]">
                        {row.interval_level != null ? `${row.interval_level} 级` : '—'}
                      </td>
                      <td className="mono px-3 py-2 text-[#CBD5E1]">
                        {row.tsi != null ? row.tsi.toFixed(2) : '—'}
                      </td>
                      <td className="px-3 py-2 text-[#F08A58]">{cleanCloud}</td>
                      <td className="mono px-3 py-2 text-[#98A4B5]">
                        {row.duration_s.toFixed(2)}s
                      </td>
                      <td className="mono px-3 py-2 text-[11px] text-[#86EFAC]">
                        {row.result_sha256 ? row.result_sha256.slice(0, 16) : '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </NativeObsidianDialog>
  );
};
