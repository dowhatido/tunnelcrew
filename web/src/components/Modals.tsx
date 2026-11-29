import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  GitCompare,
  KeyRound,
  RefreshCw,
  Settings,
  ShieldAlert,
  Trash2,
  X,
  XCircle,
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

const TARGET_AGENT_CN: Record<string, string> = {
  coder: '编程智能体',
  planner: '规划智能体',
  vision: '视觉巡检智能体',
  reviewer: '归因路由智能体',
  reporter: '报告仲裁智能体',
};

function extractRoleProviderId(val: RoleOverrideValue): string {
  if (!val) return '';
  if (typeof val === 'string') return val;
  return val.provider_id || '';
}

/* ============================================================================
 * 1. ProviderConfigModal
 * ========================================================================== */
interface ProviderConfigModalProps {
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
  const [selectedPid, setSelectedPid] = useState<string>('deepseek');
  const [baseUrl, setBaseUrl] = useState('');
  const [originalBaseUrl, setOriginalBaseUrl] = useState('');
  const [model, setModel] = useState('');
  const [secretKey, setSecretKey] = useState('');
  const [setAsDefault, setSetAsDefault] = useState(true);
  const [roleMap, setRoleMap] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [probing, setProbing] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    if (!open || !data) return;
    const initialPid = data.default_provider_id || data.providers[0]?.provider_id || 'deepseek';
    setSelectedPid(initialPid);
    const p = data.providers.find((item) => item.provider_id === initialPid) ?? data.providers[0];
    if (p) {
      setBaseUrl(p.base_url);
      setOriginalBaseUrl(p.base_url);
      setModel(p.model);
      setSecretKey('');
      setSetAsDefault(p.provider_id === data.default_provider_id);
    }
    const nextRoles: Record<string, string> = {};
    ROLE_LABELS.forEach((r) => {
      nextRoles[r.key] = extractRoleProviderId(data.role_overrides?.[r.key] ?? null);
    });
    setRoleMap(nextRoles);
    setFeedback(null);
  }, [open, data]);

  if (!open) return null;

  const currentProvider = data?.providers.find((p) => p.provider_id === selectedPid) ?? null;
  const baseUrlChanged =
    originalBaseUrl.trim() !== '' && baseUrl.trim() !== originalBaseUrl.trim();

  const handleSelectProvider = (pid: string) => {
    setSelectedPid(pid);
    const p = data?.providers.find((item) => item.provider_id === pid);
    if (p) {
      setBaseUrl(p.base_url);
      setOriginalBaseUrl(p.base_url);
      setModel(p.model);
      setSecretKey('');
      setSetAsDefault(p.provider_id === data?.default_provider_id);
      setFeedback(null);
    }
  };

  const handleSave = async (revokeKey = false) => {
    setSaving(true);
    setFeedback(null);
    try {
      const overridesPayload: Record<string, RoleOverrideValue> = {};
      Object.entries(roleMap).forEach(([k, v]) => {
        if (v) overridesPayload[k] = v;
      });
      const res = await saveProviders({
        default_provider_id: setAsDefault ? selectedPid : data?.default_provider_id,
        provider_id: selectedPid,
        base_url: baseUrl.trim(),
        model: model.trim(),
        api_key: revokeKey ? undefined : secretKey.trim() || undefined,
        revoke_key: revokeKey,
        role_overrides: overridesPayload,
      });
      onUpdated(res);
      setOriginalBaseUrl(baseUrl.trim());
      setSecretKey('');
      setFeedback({
        ok: true,
        text:
          res.message ||
          (revokeKey
            ? '已安全撤销并清空当前供应商本地密钥。'
            : res.cleared_old_key
              ? '服务地址已变更，已自动清空旧密钥并保存新配置。'
              : '模型供应商与分角色路由配置已保存。'),
      });
    } catch (err) {
      setFeedback({
        ok: false,
        text: err instanceof Error ? err.message : '保存配置失败，请检查输入项。',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleProbe = async () => {
    setProbing(true);
    setFeedback(null);
    try {
      const res: ProbeResponse = await probeProvider({
        provider_id: selectedPid,
        base_url: baseUrl.trim(),
        model: model.trim(),
        api_key: secretKey.trim() || undefined,
      });
      setFeedback({
        ok: res.ok,
        text: res.ok
          ? `连通探活通过 · 模型 ${res.model} · 延迟 ${res.latency_ms ?? '-'} ms`
          : `探活未通过：${res.message}`,
      });
    } catch (err) {
      setFeedback({
        ok: false,
        text: err instanceof Error ? err.message : '连通探活失败，请检查网络或密钥。',
      });
    } finally {
      setProbing(false);
    }
  };

  return (
    <div
      id="modal-providers"
      className="fixed inset-0 z-40 bg-[#141B24]/35 flex items-center justify-center p-6"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[780px] max-h-[86vh] bg-[#FAFBFD] rounded-[8px] border border-[rgba(20,27,36,0.14)] shadow-modal flex flex-col overflow-hidden animate-modal-settle"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-3.5 border-b border-[rgba(20,27,36,0.09)] flex items-center justify-between">
          <div className="inline-flex items-center gap-2">
            <Settings className="w-[18px] h-[18px] text-[#1D5A96]" strokeWidth={2} />
            <h2 className="text-[15px] font-semibold text-[#141B24]">
              多供应商模型路由与凭据安全配置
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭窗口"
            className="btn-ghost w-7 h-7 rounded-[6px] inline-flex items-center justify-center text-[#6D7A89]"
          >
            <X className="w-[16px] h-[16px]" strokeWidth={2} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 grid grid-cols-12 gap-5">
          {/* Left Preset List */}
          <div className="col-span-5 space-y-2">
            <div className="text-[12px] font-semibold text-[#465260] mb-1">
              内置兼容服务预设
            </div>
            {(data?.providers ?? []).map((p) => {
              const active = p.provider_id === selectedPid;
              const isDef = p.provider_id === data?.default_provider_id;
              return (
                <button
                  key={p.provider_id}
                  type="button"
                  onClick={() => handleSelectProvider(p.provider_id)}
                  className={`w-full text-left p-2.5 rounded-[8px] border ${
                    active
                      ? 'bg-[#E8F0F8] border-[#1D5A96]'
                      : 'bg-[#FAFBFD] border-[rgba(20,27,36,0.09)]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[13px] font-semibold text-[#141B24]">{p.name}</span>
                    <div className="inline-flex items-center gap-1">
                      {isDef && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-[#1D5A96] text-[#FAFBFD]">
                          默认
                        </span>
                      )}
                      <span
                        className="text-[10px] px-1.5 py-0.5 rounded-full font-medium"
                        style={
                          p.configured
                            ? { backgroundColor: '#E8F4EE', color: '#2A7B5B' }
                            : { backgroundColor: '#EAEFF3', color: '#6D7A89' }
                        }
                      >
                        {p.configured ? '已配置' : '未配置'}
                      </span>
                    </div>
                  </div>
                  <div className="text-[11px] text-[#6D7A89] font-mono-num truncate mt-1">
                    {p.model} {p.key_masked ? `· ${p.key_masked}` : ''}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Right Form & Role Overrides */}
          <div className="col-span-7 space-y-4">
            <div className="space-y-3 p-3.5 rounded-[8px] bg-[#EAEFF3]/60 border border-[rgba(20,27,36,0.09)]">
              <div className="flex items-center justify-between">
                <span className="text-[13px] font-semibold text-[#141B24]">
                  {currentProvider?.name || selectedPid} 参数设置
                </span>
                <label className="inline-flex items-center gap-1.5 text-[12px] text-[#465260] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={setAsDefault}
                    onChange={(e) => setSetAsDefault(e.target.checked)}
                    className="accent-[#1D5A96]"
                  />
                  <span>设为全局默认供应商</span>
                </label>
              </div>

              <div>
                <label className="block text-[12px] text-[#465260] mb-1">服务地址</label>
                <input
                  type="text"
                  value={baseUrl}
                  onChange={(e) => {
                    setBaseUrl(e.target.value);
                    if (e.target.value.trim() !== originalBaseUrl.trim()) {
                      setSecretKey('');
                    }
                  }}
                  className="w-full h-8 px-2.5 rounded-[6px] bg-[#FAFBFD] border border-[rgba(20,27,36,0.16)] text-[12px] font-mono-num"
                />
                {baseUrlChanged && (
                  <div className="mt-1 text-[11px] text-[#B57614] inline-flex items-center gap-1">
                    <AlertTriangle className="w-[12px] h-[12px]" strokeWidth={2} />
                    <span>检测到服务地址变更，旧密钥将被自动清空，请重新填写访问密钥。</span>
                  </div>
                )}
              </div>

              <div>
                <label className="block text-[12px] text-[#465260] mb-1">默认模型名称</label>
                <input
                  type="text"
                  value={model}
                  onChange={(e) => setModel(e.target.value)}
                  className="w-full h-8 px-2.5 rounded-[6px] bg-[#FAFBFD] border border-[rgba(20,27,36,0.16)] text-[12px] font-mono-num"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-[12px] text-[#465260] inline-flex items-center gap-1">
                    <KeyRound className="w-[13px] h-[13px] text-[#1D5A96]" strokeWidth={2} />
                    <span>访问密钥（仅服务端脱敏保存）</span>
                  </label>
                  {currentProvider?.key_masked && (
                    <span className="text-[11px] font-mono-num text-[#2A7B5B]">
                      当前：{currentProvider.key_masked}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="password"
                    value={secretKey}
                    onChange={(e) => setSecretKey(e.target.value)}
                    placeholder={
                      currentProvider?.requires_key === false
                        ? '本地服务无需密钥'
                        : currentProvider?.configured && !baseUrlChanged
                          ? '留空保留当前已配置密钥，或输入新密钥覆盖'
                          : '请输入访问密钥'
                    }
                    className="flex-1 h-8 px-2.5 rounded-[6px] bg-[#FAFBFD] border border-[rgba(20,27,36,0.16)] text-[12px] font-mono-num"
                  />
                  {currentProvider?.configured && currentProvider?.requires_key && (
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => handleSave(true)}
                      className="btn-surface h-8 px-2.5 rounded-[6px] text-[12px] text-[#B42C32] inline-flex items-center gap-1 shrink-0"
                    >
                      <Trash2 className="w-[13px] h-[13px]" strokeWidth={2} />
                      <span>撤销密钥</span>
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Role Routing Overrides */}
            <div className="space-y-2">
              <div className="text-[12px] font-semibold text-[#465260]">
                分角色路由覆盖（留空则继承全局默认供应商）
              </div>
              <div className="grid grid-cols-1 gap-1.5">
                {ROLE_LABELS.map((r) => (
                  <div
                    key={r.key}
                    className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-[6px] bg-[#FAFBFD] border border-[rgba(20,27,36,0.09)]"
                  >
                    <span className="text-[12px] text-[#141B24]">{r.label}</span>
                    <select
                      value={roleMap[r.key] || ''}
                      onChange={(e) =>
                        setRoleMap((prev) => ({ ...prev, [r.key]: e.target.value }))
                      }
                      className="h-7 px-2 rounded-[4px] bg-[#EAEFF3] border border-[rgba(20,27,36,0.12)] text-[12px] text-[#141B24]"
                    >
                      <option value="">跟随全局默认</option>
                      {(data?.providers ?? []).map((p) => (
                        <option key={p.provider_id} value={p.provider_id}>
                          {p.name}（{p.model}）
                        </option>
                      ))}
                    </select>
                  </div>
                ))}
              </div>
            </div>

            {feedback && (
              <div
                className={`p-2.5 rounded-[6px] text-[12px] inline-flex items-center gap-2 w-full ${
                  feedback.ok
                    ? 'bg-[#E8F4EE] text-[#2A7B5B]'
                    : 'bg-[#FBE9EA] text-[#B42C32]'
                }`}
              >
                {feedback.ok ? (
                  <CheckCircle2 className="w-[15px] h-[15px] shrink-0" strokeWidth={2} />
                ) : (
                  <XCircle className="w-[15px] h-[15px] shrink-0" strokeWidth={2} />
                )}
                <span>{feedback.text}</span>
              </div>
            )}
          </div>
        </div>

        <div className="px-5 py-3 border-t border-[rgba(20,27,36,0.09)] bg-[#EAEFF3]/50 flex items-center justify-between">
          <button
            id="btn-probe-provider"
            type="button"
            disabled={probing || saving}
            onClick={handleProbe}
            className="btn-surface h-8 px-3.5 rounded-[6px] text-[13px] font-medium inline-flex items-center gap-1.5"
          >
            <RefreshCw className={`w-[14px] h-[14px] ${probing ? 'animate-spin' : ''}`} strokeWidth={2} />
            <span>{probing ? '探活检测中...' : '测试连通探活'}</span>
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="btn-surface h-8 px-3.5 rounded-[6px] text-[13px] font-medium"
            >
              关闭
            </button>
            <button
              id="btn-save-provider"
              type="button"
              disabled={saving}
              onClick={() => handleSave(false)}
              className="btn-accent h-8 px-4 rounded-[6px] text-[13px] font-semibold"
            >
              {saving ? '保存中...' : '保存配置'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

/* ============================================================================
 * 2. CodeDiffModal
 * ========================================================================== */
interface CodeDiffModalProps {
  open: boolean;
  diffData: DiffResponse | null;
  onClose: () => void;
}

export const CodeDiffModal: React.FC<CodeDiffModalProps> = ({ open, diffData, onClose }) => {
  const [selectedRound, setSelectedRound] = useState<number>(0);

  useEffect(() => {
    if (!open || !diffData || diffData.revisions.length === 0) return;
    setSelectedRound(diffData.revisions[diffData.revisions.length - 1].round);
  }, [open, diffData]);

  if (!open) return null;

  const revisions = diffData?.revisions ?? [];
  const activeRev = revisions.find((r) => r.round === selectedRound) ?? revisions[revisions.length - 1] ?? null;
  const reviews = diffData?.reviews ?? [];

  return (
    <div
      id="modal-code-diff"
      className="fixed inset-0 z-40 bg-[#141B24]/35 flex items-center justify-center p-6"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[1040px] h-[82vh] bg-[#FAFBFD] rounded-[8px] border border-[rgba(20,27,36,0.14)] shadow-modal flex flex-col overflow-hidden animate-modal-settle"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-3.5 border-b border-[rgba(20,27,36,0.09)] flex items-center justify-between">
          <div className="inline-flex items-center gap-2">
            <GitCompare className="w-[18px] h-[18px] text-[#1D5A96]" strokeWidth={2} />
            <h2 className="text-[15px] font-semibold text-[#141B24]">
              计算脚本多轮迭代红绿差异与归因审阅
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭差异窗口"
            className="btn-ghost w-7 h-7 rounded-[6px] inline-flex items-center justify-center text-[#6D7A89]"
          >
            <X className="w-[16px] h-[16px]" strokeWidth={2} />
          </button>
        </div>

        <div className="px-5 py-2.5 border-b border-[rgba(20,27,36,0.09)] bg-[#EAEFF3]/60 flex items-center justify-between gap-3">
          <div className="flex items-center gap-1.5">
            {revisions.map((rev) => (
              <button
                key={rev.round}
                type="button"
                onClick={() => setSelectedRound(rev.round)}
                className={`h-7 px-3 rounded-[6px] text-[12px] font-mono-num font-medium border ${
                  activeRev?.round === rev.round
                    ? 'bg-[#1D5A96] text-[#FAFBFD] border-[#1D5A96]'
                    : 'bg-[#FAFBFD] text-[#465260] border-[rgba(20,27,36,0.12)]'
                }`}
              >
                第 {rev.round} 轮（{rev.line_count} 行）
              </button>
            ))}
          </div>
          {activeRev && (
            <div className="text-[12px] font-mono-num text-[#465260]">
              安全门禁：{activeRev.ast_passed ? '通过' : '拦截'} · 退出码：{activeRev.exit_code ?? '-'} · 耗时：
              {activeRev.exec_ms ?? '-'} ms
            </div>
          )}
        </div>

        <div className="flex-1 overflow-y-auto p-5 grid grid-cols-12 gap-4">
          {/* Reviewer Attribution */}
          {reviews.length > 0 && (
            <div className="col-span-12 space-y-2">
              {reviews.map((rv, idx) => (
                <div
                  key={idx}
                  className="p-3 rounded-[8px] bg-[#FCECE5] border border-[#C75126] text-[12px] space-y-1"
                >
                  <div className="font-semibold text-[#C75126] font-mono-num">
                    第 {rv.round} 轮归因驳回 · {rv.error_code} · 退回目标：
                    {TARGET_AGENT_CN[rv.target_agent] || rv.target_agent}
                  </div>
                  <div className="text-[#141B24]">根因说明：{rv.root_cause}</div>
                  <div className="text-[#465260]">修复指令：{rv.fix_instructions}</div>
                </div>
              ))}
            </div>
          )}

          {/* Red/Green Diff */}
          <div className="col-span-6 flex flex-col border border-[rgba(20,27,36,0.12)] rounded-[8px] overflow-hidden">
            <div className="px-3 py-2 bg-[#EAEFF3] text-[12px] font-semibold text-[#141B24]">
              相对上一轮红绿代码差异
            </div>
            <pre className="flex-1 p-3 text-[11px] leading-[1.6] font-mono-num overflow-auto bg-[#FAFBFD]">
              {(activeRev?.diff_from_prev || '本轮为首轮生成脚本或未发生代码变更。')
                .split('\n')
                .map((line, i) => {
                  const cls =
                    line.startsWith('+') && !line.startsWith('+++')
                      ? 'bg-[#E8F4EE] text-[#2A7B5B]'
                      : line.startsWith('-') && !line.startsWith('---')
                        ? 'bg-[#FBE9EA] text-[#B42C32]'
                        : line.startsWith('@@')
                          ? 'bg-[#E8F0F8] text-[#1D5A96] font-semibold'
                          : 'text-[#465260]';
                  return (
                    <div key={i} className={`px-1 ${cls}`}>
                      {line || ' '}
                    </div>
                  );
                })}
            </pre>
          </div>

          {/* Full Code of Selected Round */}
          <div className="col-span-6 flex flex-col border border-[rgba(20,27,36,0.12)] rounded-[8px] overflow-hidden">
            <div className="px-3 py-2 bg-[#EAEFF3] text-[12px] font-semibold text-[#141B24]">
              第 {activeRev?.round ?? 1} 轮完整脚本（calc_agent.py）
            </div>
            <pre className="flex-1 p-3 text-[11px] leading-[1.6] font-mono-num overflow-auto bg-[#FAFBFD]">
              {(activeRev?.code_text || '# 暂无脚本源码')
                .split('\n')
                .map((line, i) => (
                  <div
                    key={i}
                    className={`px-1 ${
                      line.includes('@rule[') ? 'bg-[#E8F0F8] text-[#1D5A96] font-semibold' : 'text-[#141B24]'
                    }`}
                  >
                    <span className="inline-block w-8 text-[#6D7A89] select-none">{i + 1}</span>
                    <span>{line}</span>
                  </div>
                ))}
            </pre>
          </div>
        </div>
      </div>
    </div>
  );
};

/* ============================================================================
 * 3. CompareRunsModal
 * ========================================================================== */
interface CompareRunsModalProps {
  open: boolean;
  data: CompareRunsResponse | null;
  loading: boolean;
  onClose: () => void;
}

export const CompareRunsModal: React.FC<CompareRunsModalProps> = ({
  open,
  data,
  loading,
  onClose,
}) => {
  if (!open) return null;

  return (
    <div
      id="modal-compare-runs"
      className="fixed inset-0 z-40 bg-[#141B24]/35 flex items-center justify-center p-6"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[760px] max-h-[82vh] bg-[#FAFBFD] rounded-[8px] border border-[rgba(20,27,36,0.14)] shadow-modal flex flex-col overflow-hidden animate-modal-settle"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-3.5 border-b border-[rgba(20,27,36,0.09)] flex items-center justify-between">
          <div className="inline-flex items-center gap-2">
            <GitCompare className="w-[18px] h-[18px] text-[#1D5A96]" strokeWidth={2} />
            <h2 className="text-[15px] font-semibold text-[#141B24]">
              双历史运行确定性一致性对比
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭对比窗口"
            className="btn-ghost w-7 h-7 rounded-[6px] inline-flex items-center justify-center text-[#6D7A89]"
          >
            <X className="w-[16px] h-[16px]" strokeWidth={2} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {loading || !data ? (
            <div className="py-12 text-center text-[13px] text-[#6D7A89]">
              正在比对两次运行的逐环结果与完整性指纹...
            </div>
          ) : (
            <>
              <div
                className={`p-3 rounded-[8px] border flex items-center justify-between ${
                  data.all_identical
                    ? 'bg-[#E8F4EE] border-[#2A7B5B] text-[#2A7B5B]'
                    : 'bg-[#FBF3E2] border-[#B57614] text-[#B57614]'
                }`}
              >
                <div className="inline-flex items-center gap-2 text-[13px] font-semibold">
                  <CheckCircle2 className="w-[16px] h-[16px]" strokeWidth={2} />
                  <span>
                    {data.all_identical
                      ? '两次运行输出结果 100% 一致，逐环零偏差'
                      : `检测到 ${data.ring_mismatch_count} 环或汇总指标存在差异`}
                  </span>
                </div>
                <span className="text-[12px] font-mono-num">
                  输入指纹：{data.same_input_hash ? '一致' : '不同'} · 输出指纹：
                  {data.same_result_hash ? '一致' : '不同'}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-3 text-[12px]">
                <div className="p-3 rounded-[8px] bg-[#EAEFF3]/70 space-y-1 font-mono-num">
                  <div className="font-semibold text-[#141B24]">
                    运行 A · {data.run_a.preset_label || data.run_a.dataset_name || data.run_a.dataset_id}
                  </div>
                  <div className="text-[#465260]">编号：{data.run_a.run_id.slice(0, 12)}</div>
                  <div className="text-[#465260]">
                    轮次：{data.run_a.rounds} 轮 · 耗时：{data.run_a.duration_s ?? '-'}s
                  </div>
                </div>
                <div className="p-3 rounded-[8px] bg-[#EAEFF3]/70 space-y-1 font-mono-num">
                  <div className="font-semibold text-[#141B24]">
                    运行 B · {data.run_b.preset_label || data.run_b.dataset_name || data.run_b.dataset_id}
                  </div>
                  <div className="text-[#465260]">编号：{data.run_b.run_id.slice(0, 12)}</div>
                  <div className="text-[#465260]">
                    轮次：{data.run_b.rounds} 轮 · 耗时：{data.run_b.duration_s ?? '-'}s
                  </div>
                </div>
              </div>

              <div className="border border-[rgba(20,27,36,0.09)] rounded-[8px] overflow-hidden">
                <table className="w-full text-[12px] font-mono-num">
                  <thead className="bg-[#EAEFF3] text-[#465260]">
                    <tr>
                      <th className="py-2 px-3 text-left font-medium">核心指标</th>
                      <th className="py-2 px-3 text-right font-medium">运行 A</th>
                      <th className="py-2 px-3 text-right font-medium">运行 B</th>
                      <th className="py-2 px-3 text-right font-medium">差值</th>
                      <th className="py-2 px-3 text-center font-medium">判定</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[rgba(20,27,36,0.08)] bg-[#FAFBFD]">
                    {data.metrics_diff.map((row) => (
                      <tr key={row.key}>
                        <td className="py-2 px-3 text-[#141B24] font-sans">{row.label}</td>
                        <td className="py-2 px-3 text-right text-[#141B24]">{row.val_a ?? '-'}</td>
                        <td className="py-2 px-3 text-right text-[#141B24]">{row.val_b ?? '-'}</td>
                        <td className="py-2 px-3 text-right text-[#465260]">
                          {row.abs_diff !== null ? row.abs_diff : row.match ? '0' : '不同'}
                        </td>
                        <td className="py-2 px-3 text-center">
                          <span
                            className="px-2 py-0.5 rounded-full text-[11px] font-semibold"
                            style={
                              row.match
                                ? { backgroundColor: '#E8F4EE', color: '#2A7B5B' }
                                : { backgroundColor: '#FCECE5', color: '#C75126' }
                            }
                          >
                            {row.match ? '一致' : '偏差'}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};

/* ============================================================================
 * 4. RulesViewerModal
 * ========================================================================== */
interface RulesViewerModalProps {
  open: boolean;
  rules: RulesResponse | null;
  onClose: () => void;
}

export const RulesViewerModal: React.FC<RulesViewerModalProps> = ({ open, rules, onClose }) => {
  if (!open) return null;

  const clauses = Object.entries(rules?.clauses ?? {});
  const redlines = Object.entries(rules?.redlines_5012?.items ?? {});

  return (
    <div
      id="modal-rules-viewer"
      className="fixed inset-0 z-40 bg-[#141B24]/35 flex items-center justify-center p-6"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[820px] max-h-[84vh] bg-[#FAFBFD] rounded-[8px] border border-[rgba(20,27,36,0.14)] shadow-modal flex flex-col overflow-hidden animate-modal-settle"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-3.5 border-b border-[rgba(20,27,36,0.09)] flex items-center justify-between">
          <div className="inline-flex items-center gap-2">
            <BookOpen className="w-[18px] h-[18px] text-[#1D5A96]" strokeWidth={2} />
            <h2 className="text-[15px] font-semibold text-[#141B24]">
              国标与学术规则快照查阅 · {rules?.version || 'cecs788_v1.0'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭条款窗口"
            className="btn-ghost w-7 h-7 rounded-[6px] inline-flex items-center justify-center text-[#6D7A89]"
          >
            <X className="w-[16px] h-[16px]" strokeWidth={2} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          <div className="p-3 rounded-[8px] bg-[#E8F0F8] text-[12px] text-[#141B24] space-y-1">
            <div className="font-semibold text-[#1D5A96]">{rules?.title}</div>
            <div className="text-[#465260]">来源依据：{rules?.source}</div>
            <div className="font-mono-num text-[#465260]">
              默认几何参数：外径 {String(rules?.geometry_defaults?.outer_diameter_mm ?? 6200)} mm · 内径{' '}
              {String(rules?.geometry_defaults?.inner_diameter_mm ?? 5500)} mm · 环宽{' '}
              {String(rules?.geometry_defaults?.ring_width_mm ?? 1200)} mm
            </div>
          </div>

          {redlines.length > 0 && (
            <div className="space-y-1.5">
              <div className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[#C75126]">
                <ShieldAlert className="w-[15px] h-[15px]" strokeWidth={2} />
                <span>第 5.0.12 条六类强制安全红线（命中即强制 ≥ 4 级）</span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                {redlines.map(([code, desc]) => (
                  <div
                    key={code}
                    className="p-2.5 rounded-[6px] bg-[#FCECE5]/70 border border-[rgba(199,81,38,0.22)] text-[12px]"
                  >
                    <span className="font-mono-num font-bold text-[#C75126] mr-1.5">{code}</span>
                    <span className="text-[#141B24]">{desc}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="space-y-2">
            <div className="text-[13px] font-semibold text-[#141B24]">
              已通过启动强校验的核心条文（共 {clauses.length} 条）
            </div>
            <div className="space-y-2">
              {clauses.map(([id, c]) => (
                <div
                  key={id}
                  className="p-3 rounded-[8px] bg-[#FAFBFD] border border-[rgba(20,27,36,0.09)] space-y-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[13px] font-semibold text-[#141B24]">
                      <span className="font-mono-num text-[#1D5A96] mr-2">{id}</span>
                      {c.title}
                    </span>
                    <span className="text-[11px] font-mono-num px-2 py-0.5 rounded-[4px] bg-[#EAEFF3] text-[#465260] shrink-0">
                      {c.page}
                    </span>
                  </div>
                  <div className="text-[11px] text-[#6D7A89]">{c.source}</div>
                  <div className="text-[12px] text-[#465260] leading-[1.6]">{c.excerpt}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
