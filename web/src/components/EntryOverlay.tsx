import React from 'react';
import { ArrowRight, Play, ShieldCheck } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';

export interface EntryOverlayProps {
  visible: boolean;
  rulesVersion: string;
  outerDiameterMm: number;
  ringCount: number;
  onEnterWorkbench: () => void;
  onWatchReplay: () => void;
  onOpenRules: () => void;
}

export const EntryOverlay: React.FC<EntryOverlayProps> = ({
  visible,
  rulesVersion,
  outerDiameterMm,
  ringCount,
  onEnterWorkbench,
  onWatchReplay,
  onOpenRules,
}) => {
  const innerDiameterMm = Math.max(4000, outerDiameterMm - 700);
  const approxPts = (Math.min(ringCount || 81, 140) * Math.min(420, Math.max(140, Math.floor(34000 / Math.max(1, ringCount || 81)))) + 1680).toLocaleString('en-US');

  return (
    <AnimatePresence>
      {visible && (
        <motion.section
          id="entry-overlay"
          aria-label="TunnelCrew 工程入口封面"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0, scale: 0.985 }}
          transition={{ duration: 0.24, ease: [0.23, 1, 0.32, 1] }}
          className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between px-9 pb-11"
        >
          {/* 60px minimal hairline header */}
          <header className="pointer-events-auto flex h-[60px] items-center justify-between border-b border-white/[0.06]">
            <div className="inline-flex items-center gap-2.5 text-[14px] font-semibold tracking-[0.01em] text-[#F1F4F8]">
              <span
                className="inline-flex h-[26px] w-[26px] shrink-0 items-center justify-center rounded-[7px] border border-[#3B82F6]/45 text-[#93C5FD]"
                style={{ background: 'linear-gradient(180deg, rgba(59,130,246,0.24), rgba(59,130,246,0.08))' }}
                aria-hidden="true"
              >
                <ShieldCheck className="h-[15px] w-[15px]" strokeWidth={2} />
              </span>
              <span>TunnelCrew</span>
              <span className="h-[13px] w-px bg-white/15" aria-hidden="true" />
              <span className="text-[12.5px] font-normal text-[#98A4B5]">盾构隧道多智能体健康诊断工作台</span>
            </div>

            <button
              id="btn-entry-rules"
              type="button"
              onClick={onOpenRules}
              className="press-btn mono inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-full border border-white/[0.085] bg-[#0E1219]/65 px-3 py-1.5 text-[11.5px] text-[#98A4B5] hover:border-white/20 hover:text-[#F1F4F8]"
            >
              <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#3E9B76]" aria-hidden="true" />
              <span>T/CECS 788-2020 · 规则快照 {rulesVersion}</span>
            </button>
          </header>

          {/* Bottom Editorial Block (ZERO white feature cards!) + Right Geometry Readout */}
          <div className="flex items-end justify-between gap-8">
            <div
              className="pointer-events-auto max-w-[540px] pb-1 pr-6 pt-5"
              style={{
                background:
                  'radial-gradient(ellipse 110% 110% at 15% 85%, rgba(9,11,15,0.84) 0%, rgba(9,11,15,0.46) 62%, transparent 100%)',
              }}
            >
              <div className="mono mb-3 inline-flex items-center gap-2 text-[11.5px] tracking-[0.06em] text-[#93C5FD]">
                <span className="h-px w-[22px] bg-[#3B82F6]" aria-hidden="true" />
                <span>MMS 激光点云 · OpenCV 病害定位 · 确定性验算</span>
              </div>

              <h1 className="m-0 text-[clamp(30px,3vw,42px)] font-semibold leading-[1.18] tracking-[-0.015em] text-[#F1F4F8]">
                每一环盾构健康评估，
                <br />
                皆有算式、条文与代码可查
              </h1>

              <p className="mb-6 mt-3.5 max-w-[470px] text-[14px] leading-[1.65] text-[#98A4B5]">
                多智能体协同编写带国标条款锚点的评估脚本，经隔离沙箱与独立基准逐环对拍锁数，在三维点云与实模剖切隧道中实时标框、纠偏自愈并四级溯源。
              </p>

              <div className="flex flex-wrap items-center gap-3">
                <button
                  id="btn-enter-workbench"
                  type="button"
                  onClick={onEnterWorkbench}
                  className="press-btn inline-flex h-10 items-center justify-center gap-2 whitespace-nowrap rounded-[9px] border border-[#93C5FD]/35 bg-[#3B82F6] px-[18px] text-[13.5px] font-medium text-[#F8FAFC] shadow-[inset_0_1px_0_rgba(255,255,255,0.18),0_8px_20px_rgba(37,99,235,0.28)] hover:bg-[#2563EB]"
                >
                  <span>进入三维诊断工作台</span>
                  <ArrowRight className="h-4 w-4" strokeWidth={2} />
                </button>

                <button
                  id="btn-watch-replay"
                  type="button"
                  onClick={onWatchReplay}
                  className="press-btn inline-flex h-10 items-center justify-center gap-2 whitespace-nowrap rounded-[9px] border border-white/[0.11] bg-white/[0.045] px-[18px] text-[13.5px] font-medium text-[#F1F4F8] hover:border-white/20 hover:bg-white/[0.09]"
                >
                  <Play className="h-[15px] w-[15px]" strokeWidth={2} />
                  <span>观看 81 环自愈回放</span>
                </button>
              </div>

              <div className="mt-5 flex items-center gap-5 border-t border-white/[0.08] pt-4 text-[12px] text-[#627084]">
                <span>
                  <strong className="font-medium text-[#98A4B5]">81 环</strong> 国标官方基准
                </span>
                <span>
                  <strong className="font-medium text-[#98A4B5]">582 环</strong> 上海地铁实测
                </span>
                <span>
                  <strong className="font-medium text-[#98A4B5]">三模型</strong> 逐环零偏差验算
                </span>
              </div>
            </div>

            <aside
              aria-label="三维隧道几何参数"
              className="mono pointer-events-auto rounded-[8px] border border-white/[0.06] bg-[#090B0F]/55 px-3.5 py-2.5 text-right text-[11px] leading-[1.7] text-[#627084]"
            >
              <div>
                OD <span className="text-[#98A4B5]">{outerDiameterMm} mm</span> / ID{' '}
                <span className="text-[#98A4B5]">{innerDiameterMm} mm</span>
              </div>
              <div>
                拼装 <span className="text-[#98A4B5]">6 块错缝管片 · 环宽 1200 mm</span>
              </div>
              <div>
                点云 <span className="text-[#98A4B5]">{approxPts} pts · 实时 OpenCV 标框</span>
              </div>
            </aside>
          </div>
        </motion.section>
      )}
    </AnimatePresence>
  );
};
