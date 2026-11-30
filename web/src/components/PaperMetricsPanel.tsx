import React, { useEffect, useState } from 'react';
import { AlertTriangle, BarChart3, RefreshCw, Sliders } from 'lucide-react';
import { refitTsiPls } from '../api';
import type { EvalResultBundle, PlsRefitResponse } from '../types';

export interface PaperMetricsPanelProps {
  result: EvalResultBundle;
  runId?: string | null;
  datasetId?: string | null;
  rulesVersion?: string | null;
}

const ROMAN_LEVELS = ['Ⅰ 级', 'Ⅱ 级', 'Ⅲ 级', 'Ⅳ 级', 'Ⅴ 级'] as const;
const LEVEL_BAR_COLORS = ['#3E9B76', '#3D8FA6', '#D4963A', '#DF6B3B', '#E5484D'] as const;

const FEATURE_META = [
  { key: 'save', label: '平均沉降', unit: 'mm' },
  { key: 'sdiff_ave', label: '差异沉降', unit: 'mm/100m' },
  { key: 'cave_permille_D', label: '横向收敛', unit: '‰D' },
  { key: 'dl', label: '渗漏面积', unit: 'm²/100环' },
  { key: 'dc', label: '裂缝长度', unit: 'm/100环' },
  { key: 'ds', label: '剥落面积', unit: 'm²/100环' },
] as const;

export const PaperMetricsPanel: React.FC<PaperMetricsPanelProps> = ({
  result,
  runId,
  datasetId,
  rulesVersion,
}) => {
  const [subTab, setSubTab] = useState<'cloud' | 'pls'>('cloud');
  const [tsrInput, setTsrInput] = useState<string>('4.0');
  const [loadingRefit, setLoadingRefit] = useState<boolean>(false);
  const [refitErr, setRefitErr] = useState<string | null>(null);
  const [refitData, setRefitData] = useState<PlsRefitResponse | null>(null);

  // Reset dynamic 41st-sample refit whenever run changes
  useEffect(() => {
    setRefitData(null);
    setRefitErr(null);
    const defaultTsr = result.cross_methods?.tsi?.tsi;
    if (typeof defaultTsr === 'number' && defaultTsr >= 1 && defaultTsr <= 5) {
      setTsrInput(defaultTsr.toFixed(2));
    } else {
      setTsrInput('4.00');
    }
  }, [runId, datasetId, result.cross_methods?.tsi?.tsi]);

  const cc = result.cross_methods?.cloud_copula;
  const tsi = result.cross_methods?.tsi;
  if (!cc && !tsi) return null;

  const fused = cc?.fused ?? [];
  const secondaryList = Object.entries(cc?.secondary ?? {});
  const maxConflict = cc?.conflicts?.length ? Math.max(...cc.conflicts) : 0;

  const basePls = tsi?.pls_refit ?? refitData?.baseline_40 ?? null;

  const handleRefit = async (e: React.FormEvent) => {
    e.preventDefault();
    const num = Number(tsrInput.trim());
    if (Number.isNaN(num) || num < 1 || num > 5) {
      setRefitErr('请输入 1.0~5.0 之间的实测状态评分（TSR）');
      return;
    }
    setLoadingRefit(true);
    setRefitErr(null);
    try {
      const resp = await refitTsiPls({
        run_id: runId || undefined,
        dataset_id: datasetId || undefined,
        rules_version: rulesVersion || undefined,
        extra_tsr: num,
        inputs: tsi?.inputs,
      });
      setRefitData(resp);
    } catch (err) {
      setRefitErr(err instanceof Error ? err.message : '动态重拟合计算失败');
    } finally {
      setLoadingRefit(false);
    }
  };

  return (
    <div id="paper-metrics-panel" className="hl-row">
      <div className="mb-2 flex items-center justify-between gap-2">
        <span className="text-[11.5px] font-semibold text-[#F1F4F8]">
          多源评价模型深入拆解
        </span>
        <div
          role="group"
          aria-label="评价模型视图切换"
          className="inline-flex rounded-[6px] border border-white/[0.08] bg-[#06080C]/80 p-0.5 text-[10.5px]"
        >
          <button
            type="button"
            aria-pressed={subTab === 'cloud'}
            onClick={() => setSubTab('cloud')}
            className={`inline-flex items-center gap-1 rounded-[4px] px-2 py-0.5 font-medium ${
              subTab === 'cloud'
                ? 'bg-[#3B82F6]/25 text-[#DBEAFE]'
                : 'text-[#98A4B5] hover:text-[#F1F4F8]'
            }`}
          >
            <BarChart3 className="h-3 w-3" />
            <span>云-Copula 五维</span>
          </button>
          <button
            type="button"
            aria-pressed={subTab === 'pls'}
            onClick={() => setSubTab('pls')}
            className={`inline-flex items-center gap-1 rounded-[4px] px-2 py-0.5 font-medium ${
              subTab === 'pls'
                ? 'bg-[#3B82F6]/25 text-[#DBEAFE]'
                : 'text-[#98A4B5] hover:text-[#F1F4F8]'
            }`}
          >
            <Sliders className="h-3 w-3" />
            <span>TSI 动态 PLS</span>
          </button>
        </div>
      </div>

      {/* PANEL A: Cloud-Copula-D-S 5D Fusion */}
      {subTab === 'cloud' && cc && (
        <div className="space-y-2.5">
          {/* I ~ V Final Fused Membership Distribution */}
          <div className="rounded-[7px] border border-white/[0.07] bg-white/[0.02] p-2.5">
            <div className="mb-1.5 flex items-center justify-between text-[11px]">
              <span className="text-[#CBD5E1]">Ⅰ~Ⅴ 级最终融合隶属度分布</span>
              <span className="mono text-[#98A4B5]">
                证据冲突度 K = {maxConflict.toFixed(4)}
                {cc.high_conflict_warning ? '（高冲突预警）' : '（低冲突一致）'}
              </span>
            </div>
            <div className="space-y-1">
              {ROMAN_LEVELS.map((label, idx) => {
                const prob = Number(fused[idx] ?? 0);
                const pct = Math.max(0, Math.min(100, prob * 100));
                return (
                  <div key={label} className="flex items-center gap-2 text-[10.5px]">
                    <span className="w-8 shrink-0 text-[#98A4B5]">{label}</span>
                    <div className="h-2 flex-1 overflow-hidden rounded-full bg-[#06080C]">
                      <div
                        className="h-full rounded-full transition-[width] duration-300"
                        style={{
                          width: `${pct}%`,
                          backgroundColor: LEVEL_BAR_COLORS[idx],
                        }}
                      />
                    </div>
                    <span className="mono w-12 shrink-0 text-right text-[#CBD5E1]">
                      {pct.toFixed(1)}%
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* 5 Secondary Dimensions BPA & Uncertainty Theta */}
          {secondaryList.length > 0 && (
            <div className="rounded-[7px] border border-white/[0.07] bg-white/[0.02] p-2.5">
              <div className="mb-1.5 text-[11px] text-[#CBD5E1]">
                五维二级指标基本概率分配（含剥落维度 X5）
              </div>
              <div className="space-y-1.5">
                {secondaryList.map(([key, item]) => {
                  const masses = item.mass ?? [0, 0, 0, 0, 0];
                  const maxVal = Math.max(...masses);
                  const maxIdx = masses.indexOf(maxVal);
                  const thetaPct = Math.round((item.theta_mass ?? 0) * 100);
                  const mainPct = Math.round(maxVal * 100);
                  return (
                    <div
                      key={key}
                      className="flex items-center justify-between gap-2 border-b border-white/[0.04] pb-1 text-[11px] last:border-b-0 last:pb-0"
                    >
                      <div className="min-w-0">
                        <span className="mono mr-1.5 text-[#93C5FD]">{key}</span>
                        <span className="text-[#F1F4F8]">{item.name}</span>
                      </div>
                      <div className="mono flex shrink-0 items-center gap-2 text-[10.5px]">
                        <span
                          style={{
                            color: maxVal > 0 ? LEVEL_BAR_COLORS[maxIdx] : '#627084',
                          }}
                        >
                          {maxVal > 0 ? `${ROMAN_LEVELS[maxIdx]} ${mainPct}%` : '无显著劣化'}
                        </span>
                        <span className="text-[#627084]">Θ {thetaPct}%</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* PANEL B: TSI PLS 40/41-Sample Dynamic Refit & Unit Conversion Audit */}
      {subTab === 'pls' && tsi && (
        <div className="space-y-2.5">
          {/* Unit Conversion Audit Callout (e.g. Shanghai 582-ring 3.97 vs 2.43) */}
          {tsi.unconverted_warning_tsi != null && (
            <div className="rounded-[7px] border border-[#D4963A]/40 bg-[#D4963A]/10 p-2.5 text-[11px] text-[#FDE68A]">
              <div className="flex items-center gap-1.5 font-semibold">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-[#F59E0B]" />
                <span>横向收敛量纲换算勘误对照已激活</span>
              </div>
              <div className="mono mt-1 text-[#FEF3C7]">
                原始收敛 {tsi.cave_input} {tsi.cave_unit} → 换算 {tsi.cave_permille_D} ‰D：
                真实 TSI = <strong>{tsi.tsi.toFixed(2)}</strong>（若未换算将误算为{' '}
                {tsi.unconverted_warning_tsi.toFixed(2)}）
              </div>
            </div>
          )}

          {/* 40-Sample Baseline & Optional 41-Sample Refit Table */}
          {basePls && (
            <div className="rounded-[7px] border border-white/[0.07] bg-white/[0.02] p-2.5">
              <div className="mb-1.5 flex flex-wrap items-center justify-between gap-1 text-[11px]">
                <span className="whitespace-nowrap text-[#CBD5E1]">PLS 回归系数</span>
                <span className="mono whitespace-nowrap text-[#93C5FD]">
                  {refitData?.refit_41
                    ? `40→41 组 · R² ${refitData.baseline_40.r2.toFixed(4)}→${refitData.refit_41.r2.toFixed(4)}`
                    : `40 组基准 · R² = ${basePls.r2.toFixed(4)}`}
                </span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-[10.5px]">
                  <thead>
                    <tr className="border-b border-white/[0.08] text-[#627084]">
                      <th className="py-1 pr-1.5">物理指标</th>
                      <th className="py-1 pr-1.5 text-right">当前值</th>
                      <th className="py-1 pr-1.5 text-right">40组系数</th>
                      {refitData?.refit_41 && (
                        <th className="py-1 text-right text-[#93C5FD]">41组重拟合</th>
                      )}
                    </tr>
                  </thead>
                  <tbody>
                    {FEATURE_META.map((fm, idx) => {
                      const row41 = refitData?.features?.[idx];
                      const inVal =
                        row41?.input_val ??
                        (tsi.inputs ? Number(tsi.inputs[fm.key] ?? 0) : null);
                      const c40 = row41?.coef_40 ?? Number(basePls.coef[idx] ?? 0);
                      const c41 = row41?.coef_41 ?? null;
                      const dc = row41?.delta_coef ?? null;
                      return (
                        <tr key={fm.key} className="border-b border-white/[0.04] last:border-b-0">
                          <td className="py-1 pr-1.5 text-[#CBD5E1]">
                            {fm.label}{' '}
                            <span className="text-[9.5px] text-[#627084]">({fm.unit})</span>
                          </td>
                          <td className="mono py-1 pr-1.5 text-right text-[#98A4B5]">
                            {inVal != null ? inVal.toFixed(2) : '—'}
                          </td>
                          <td className="mono py-1 pr-1.5 text-right text-[#CBD5E1]">
                            {c40.toFixed(4)}
                          </td>
                          {refitData?.refit_41 && (
                            <td className="mono py-1 text-right text-[#BFDBFE]">
                              {c41 != null ? c41.toFixed(4) : '—'}
                              {dc != null && Math.abs(dc) >= 0.0001 && (
                                <span
                                  className={`ml-1 text-[9.5px] ${
                                    dc > 0 ? 'text-[#86EFAC]' : 'text-[#FCA5A5]'
                                  }`}
                                >
                                  ({dc > 0 ? '+' : ''}
                                  {dc.toFixed(4)})
                                </span>
                              )}
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {refitData?.refit_41 && (
                <div className="mono mt-2 rounded-[5px] border border-[#3B82F6]/35 bg-[#3B82F6]/12 px-2 py-1 text-[10.5px] text-[#DBEAFE]">
                  截距 {refitData.baseline_40.intercept.toFixed(4)} →{' '}
                  {refitData.refit_41.intercept.toFixed(4)} · 重拟合预测 TSI：
                  {refitData.predicted_tsi_40?.toFixed(3)} →{' '}
                  <strong>{refitData.predicted_tsi_41?.toFixed(3)}</strong>
                </div>
              )}
            </div>
          )}

          {/* Interactive 41st-Sample Refit Form */}
          <form
            onSubmit={handleRefit}
            className="rounded-[7px] border border-white/[0.08] bg-white/[0.025] p-2.5"
          >
            <div className="mb-1.5 text-[11px] font-medium text-[#CBD5E1]">
              将当前区间作为第 41 组样本在线重拟合系数
            </div>
            <div className="flex items-center gap-2">
              <input
                id="pls-extra-tsr-input"
                type="number"
                step="0.05"
                min="1"
                max="5"
                value={tsrInput}
                onChange={(e) => setTsrInput(e.target.value)}
                aria-label="输入第 41 组实测 TSR 评分"
                placeholder="实测 TSR (1~5)"
                className="mono h-7 w-[92px] rounded-[6px] border border-white/[0.1] bg-[#06080C] px-2 text-[11.5px] text-[#F1F4F8]"
              />
              <button
                id="btn-pls-refit"
                type="submit"
                disabled={loadingRefit}
                className="press-btn inline-flex h-7 flex-1 items-center justify-center gap-1.5 rounded-[6px] border border-[#3B82F6]/45 bg-[#3B82F6]/18 px-2.5 text-[11.5px] font-medium text-[#DBEAFE] hover:bg-[#3B82F6]/28 disabled:opacity-45"
              >
                <RefreshCw className={`h-3 w-3 ${loadingRefit ? 'animate-spin' : ''}`} />
                <span>{loadingRefit ? '重拟合计算中...' : '动态重拟合 41 组系数'}</span>
              </button>
            </div>
            {refitErr && <div className="mt-1.5 text-[11px] text-[#FCA5A5]">{refitErr}</div>}
          </form>
        </div>
      )}
    </div>
  );
};
