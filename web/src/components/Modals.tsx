import React, { useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  CheckCircle2,
  GitCompare,
  GitCompareArrows,
  KeyRound,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react';
import { probeProvider, saveProviders } from '../api';
import type {
  CompareRunsResponse,
  DiffResponse,
  ProbeResponse,
  ProvidersResponse,
  RoleOverrideValue,
  RulesResponse,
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

    // Fallback light-dismiss when native `closedby="any"` is unsupported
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
  const [saving, setSaving] = useState<boolean>(false);
  const [probing, setProbing] = useState<boolean>(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const providers = data?.providers ?? [];
  const activeProvider = providers.find((p) => p.provider_id === selectedId) ?? providers[0] ?? null;

  useEffect(() => {
    if (!open || !data) return;
    const defId = data.default_provider_id || providers[0]?.provider_id || 'deepseek';
    setSelectedId(defId);
    setRoleOverrides({ ...(data.role_overrides ?? {}) });
    setFeedback(null);
  }, [open, data]);

  useEffect(() => {
    if (!activeProvider) return;
    setBaseUrl(activeProvider.base_url);
    setModel(activeProvider.model);
    setApiKeyInput('');
    setIsDefault(data?.default_provider_id === activeProvider.provider_id);
  }, [activeProvider?.provider_id, data?.default_provider_id]);

  const handleSave = async (revokeKey = false) => {
    if (!activeProvider) return;
    setSaving(true);
    setFeedback(null);
    try {
      const updated = await saveProviders({
        default_provider_id: isDefault ? activeProvider.provider_id : data?.default_provider_id,
        provider_id: activeProvider.provider_id,
        base_url: baseUrl.trim(),
        model: model.trim(),
        api_key: apiKeyInput.trim() || undefined,
        revoke_key: revokeKey,
        role_overrides: roleOverrides,
      });
      setApiKeyInput('');
      onUpdated(updated);
      setFeedback({ ok: true, text: updated.message || '供应商配置已安全保存' });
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
      setFeedback({
        ok: res.ok,
        text: res.ok
          ? `连通探活通过（${res.latency_ms ?? 0} ms）`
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
      widthClass="w-[min(780px,calc(100vw-48px))]"
    >
      <div className="grid grid-cols-[220px_1fr] gap-4">
        {/* Left Provider List */}
        <div className="space-y-1.5">
          <div className="mb-1 text-[11px] font-semibold text-[#627084]">兼容供应商预设</div>
          {providers.map((p) => {
            const sel = p.provider_id === activeProvider?.provider_id;
            const isDef = data?.default_provider_id === p.provider_id;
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
                    <span
                      className={`rounded px-1.5 py-0.5 text-[9.5px] ${
                        p.configured
                          ? 'bg-[#3E9B76]/20 text-[#86EFAC]'
                          : 'bg-white/[0.06] text-[#98A4B5]'
                      }`}
                    >
                      {p.configured ? '已配置' : '未配置'}
                    </span>
                  </div>
                </div>
                <div className="mono truncate text-[11px] text-[#98A4B5]">
                  {p.model}
                  {p.key_masked ? ` · ${p.key_masked}` : p.requires_key ? '' : ' · 免密钥'}
                </div>
              </button>
            );
          })}
        </div>

        {/* Right Form */}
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

            {/* Per-Role Routing */}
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
                        onChange={(e) =>
                          setRoleOverrides((prev) => ({
                            ...prev,
                            [r.key]: e.target.value || null,
                          }))
                        }
                        className="h-7 w-[220px] rounded-[6px] border border-white/[0.085] bg-[#06080C]/75 px-2 text-[11.5px] text-[#F1F4F8]"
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

  return (
    <NativeObsidianDialog
      open={open}
      onClose={onClose}
      titleId="diff-dialog-title"
      title="计算脚本多轮迭代红绿差异与归因审阅"
      icon={<GitCompare className="h-4 w-4 text-[#93C5FD]" strokeWidth={2} />}
      widthClass="w-[min(920px,calc(100vw-48px))]"
    >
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
            安全门禁：{activeRev.ast_passed ? '通过' : '拦截'} · 退出码：{activeRev.exit_code ?? 0} · 耗时：
            {activeRev.exec_ms ?? 0} ms
          </div>
        )}
      </div>

      {reviews.map((rev) => (
        <div
          key={`${rev.round}-${rev.error_code}`}
          className="mb-3 rounded-[8px] border border-[#DF6B3B]/35 bg-[#DF6B3B]/10 px-3 py-2.5"
        >
          <div className="text-[12.5px] font-semibold text-[#FDBA74]">
            第 {rev.round} 轮归因驳回 · {rev.error_code} · 退回目标：
            {AGENT_TARGET_ZH[rev.target_agent] ?? rev.target_agent}
          </div>
          <div className="mt-1 text-[12px] text-[#98A4B5]">根因：{rev.root_cause}</div>
          <div className="mt-0.5 text-[12px] text-[#CBD5E1]">修复指令：{rev.fix_instructions}</div>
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
                <span className="min-w-[26px] select-none text-right text-[#627084]">{i + 1}</span>
                <span>{line}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </NativeObsidianDialog>
  );
};

/* =====================================================================
 * 3. Dual-Run Deterministic Compare Modal
 * ===================================================================== */
export interface CompareRunsModalProps {
  open: boolean;
  data: CompareRunsResponse | null;
  onClose: () => void;
}

export const CompareRunsModal: React.FC<CompareRunsModalProps> = ({ open, data, onClose }) => {
  return (
    <NativeObsidianDialog
      open={open}
      onClose={onClose}
      titleId="compare-dialog-title"
      title="双历史运行确定性一致性对比"
      icon={<GitCompareArrows className="h-4 w-4 text-[#93C5FD]" strokeWidth={2} />}
      widthClass="w-[min(760px,calc(100vw-48px))]"
    >
      {!data ? (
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
  onClose: () => void;
}

export const RulesModal: React.FC<RulesModalProps> = ({ open, rules, onClose }) => {
  const clauseList = Object.entries(rules?.clauses ?? {});
  return (
    <NativeObsidianDialog
      open={open}
      onClose={onClose}
      titleId="rules-dialog-title"
      title={`国家标准规则快照 · ${rules?.title || 'T/CECS 788-2020'}`}
      icon={<BookOpen className="h-4 w-4 text-[#93C5FD]" strokeWidth={2} />}
      widthClass="w-[min(800px,calc(100vw-48px))]"
    >
      {!rules ? (
        <div className="py-8 text-center text-[13px] text-[#98A4B5]">正在加载规范条文...</div>
      ) : (
        <div className="space-y-3">
          <div className="mono rounded-[8px] border border-white/[0.08] bg-white/[0.025] px-3 py-2 text-[11.5px] text-[#98A4B5]">
            规则版本：{rules.version} · 来源：{rules.source}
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
      )}
    </NativeObsidianDialog>
  );
};
