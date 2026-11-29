import React from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Eye,
  FileSearch,
  Play,
  ShieldCheck,
} from 'lucide-react';

interface EntryOverlayProps {
  visible: boolean;
  rulesVersion: string;
  onEnterWorkbench: () => void;
  onStartBenchmarkReplay: () => void;
}

export const EntryOverlay: React.FC<EntryOverlayProps> = ({
  visible,
  rulesVersion,
  onEnterWorkbench,
  onStartBenchmarkReplay,
}) => {
  if (!visible) return null;

  return (
    <div
      id="entry-view-overlay"
      data-testid="entry-view-overlay"
      className="fixed inset-0 z-30 flex pointer-events-none select-none"
    >
      {/* Left 45% Hero Column */}
      <div
        className="w-[45%] min-w-[520px] max-w-[680px] h-full flex flex-col justify-between px-9 py-7 min-[1400px]:px-12 min-[1400px]:py-10 pointer-events-auto border-r border-[rgba(20,27,36,0.09)]"
        style={{
          background:
            'linear-gradient(90deg, #F4F6F8 0%, #F4F6F8 86%, rgba(244, 246, 248, 0.92) 100%)',
        }}
      >
        {/* Top rule micro-badge */}
        <div className="flex items-center gap-2.5">
          <div className="w-7 h-7 rounded-[6px] bg-[#1D5A96] text-[#FAFBFD] inline-flex items-center justify-center shrink-0">
            <ShieldCheck className="w-[16px] h-[16px]" strokeWidth={2} />
          </div>
          <span className="text-[12px] font-medium text-[#465260] tracking-normal">
            城市轨道交通盾构隧道结构健康诊断系统 · T/CECS 788-2020
          </span>
        </div>

        {/* Center Main Proposition */}
        <div className="my-auto py-6">
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#E8F0F8] text-[#1D5A96] text-[12px] font-medium mb-5">
            <span>规则快照 {rulesVersion}</span>
            <span>·</span>
            <span>确定性多智能体工作台</span>
          </div>

          <h1 className="text-[30px] leading-[1.32] font-bold text-[#141B24] mb-6">
            让每一环盾构隧道的健康评估，都有算式、国标条文与代码可查
          </h1>

          <p className="text-[14px] leading-[1.7] text-[#465260] mb-8">
            将概率推理与确定性工程底座解耦：由专职智能体协同编写带条款锚点的评估脚本，经隔离沙箱与独立基准逐环对拍锁数，最终在三维错缝盾构模型中实现实时纠偏与四级溯源交付。
          </p>

          {/* 3 Compact Engineering Evidence Strips */}
          <div className="space-y-3 mb-9">
            <div className="flex items-start gap-3 p-3 rounded-[8px] bg-[#FAFBFD] border border-[rgba(20,27,36,0.09)]">
              <div className="mt-0.5 text-[#2A7B5B] shrink-0">
                <CheckCircle2 className="w-[18px] h-[18px]" strokeWidth={2} />
              </div>
              <div>
                <div className="text-[13px] font-semibold text-[#141B24]">
                  三大国标与学术模型确定性验算
                </div>
                <div className="text-[12px] text-[#465260] tabular-nums">
                  内置 T/CECS 788-2020 官方 81 环、上海 582 环 TSI 与云-Copula 交叉仲裁，逐环对拍零误差
                </div>
              </div>
            </div>

            <div className="flex items-start gap-3 p-3 rounded-[8px] bg-[#FAFBFD] border border-[rgba(20,27,36,0.09)]">
              <div className="mt-0.5 text-[#B57614] shrink-0">
                <Eye className="w-[18px] h-[18px]" strokeWidth={2} />
              </div>
              <div>
                <div className="text-[13px] font-semibold text-[#141B24]">
                  视觉测量与人工复核双门禁
                </div>
                <div className="text-[12px] text-[#465260]">
                  低置信度、缺少物理比例尺或命中第 5.0.12 条安全红线时强制挂起，严禁编造毫米数值
                </div>
              </div>
            </div>

            <div className="flex items-start gap-3 p-3 rounded-[8px] bg-[#FAFBFD] border border-[rgba(20,27,36,0.09)]">
              <div className="mt-0.5 text-[#1D5A96] shrink-0">
                <FileSearch className="w-[18px] h-[18px]" strokeWidth={2} />
              </div>
              <div>
                <div className="text-[13px] font-semibold text-[#141B24]">
                  三维管片到代码行的四级溯源
                </div>
                <div className="text-[12px] text-[#465260]">
                  点击任意环号或报告数字，直接穿透查看算式拆解、国标页码、脚本行号与轮次差异
                </div>
              </div>
            </div>
          </div>

          {/* Dual Real Action Buttons */}
          <div className="flex items-center gap-3">
            <button
              id="btn-enter-workbench"
              type="button"
              onClick={onEnterWorkbench}
              className="btn-accent inline-flex items-center justify-center gap-2 h-11 px-5 rounded-[6px] text-[14px] font-semibold"
            >
              <span>进入三维诊断工作台</span>
              <ArrowRight className="w-[16px] h-[16px]" strokeWidth={2} />
            </button>

            <button
              id="btn-entry-replay-81"
              type="button"
              onClick={onStartBenchmarkReplay}
              className="btn-surface inline-flex items-center justify-center gap-2 h-11 px-5 rounded-[6px] text-[14px] font-medium text-[#141B24]"
            >
              <Play className="w-[16px] h-[16px] text-[#1D5A96]" strokeWidth={2} />
              <span>观看 81 环官方基准回放</span>
            </button>
          </div>
        </div>

        {/* Bottom engineering footer telemetry */}
        <div className="flex items-center justify-between text-[12px] text-[#6D7A89] pt-4 border-t border-[rgba(20,27,36,0.09)] tabular-nums">
          <span>TunnelCrew · 精密盾构结构诊断仪器台</span>
          <span>81 环基准 · 582 环实测 · 5 类故障自愈</span>
        </div>
      </div>

      {/* Right 55% Transparent Window over Live 3D Tunnel with Restrained Engineering Callouts */}
      <div className="flex-1 h-full relative pointer-events-none">
        {/* Top-right subtle instrument scale readout */}
        <div className="absolute top-8 right-8 floating-toolbar rounded-[8px] px-4 py-2.5">
          <div className="text-[11px] font-medium text-[#6D7A89] mb-0.5">
            实时三维半剖错缝管片模型
          </div>
          <div className="text-[13px] font-semibold text-[#141B24] font-mono-num">
            OD 6200 mm · ID 5500 mm · 6 块错缝拼装
          </div>
        </div>

        {/* Ring 112 readout callout */}
        <div className="absolute top-[28%] left-[12%] floating-toolbar rounded-[8px] px-3.5 py-2.5 max-w-[240px]">
          <div className="flex items-center gap-2 mb-1">
            <span className="inline-block w-2 h-2 rounded-full bg-[#B42C32]" />
            <span className="text-[12px] font-semibold text-[#141B24] font-mono-num">
              第 112 环 · 5 级（危）
            </span>
          </div>
          <div className="text-[12px] text-[#465260] font-mono-num">
            THIR = 4 + 0.5 = 4.5 → 5 级
          </div>
          <div className="text-[11px] text-[#6D7A89] mt-0.5">
            式 5.0.4 数学四舍五入 · 110~160 环大修区段
          </div>
        </div>

        {/* Ring 152 redline callout */}
        <div className="absolute bottom-[20%] right-[10%] floating-toolbar rounded-[8px] px-3.5 py-2.5 max-w-[250px]">
          <div className="flex items-center gap-2 mb-1">
            <span className="inline-block w-2 h-2 rounded-full bg-[#C75126]" />
            <span className="text-[12px] font-semibold text-[#141B24] font-mono-num">
              第 152 环 · 5.0.12 安全红线
            </span>
          </div>
          <div className="text-[12px] text-[#465260]">
            顶部剥落露筋触发强制 4 级以上管控
          </div>
          <div className="text-[11px] text-[#6D7A89] mt-0.5">
            视觉复核门禁联动三维红线标记
          </div>
        </div>
      </div>
    </div>
  );
};
