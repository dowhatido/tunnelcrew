import React from 'react';
import { ArrowRight, CheckCircle2, Play, Sparkles, X } from 'lucide-react';

export interface DemoActItem {
  id: 'act1' | 'act2' | 'act3' | 'act4';
  step: string;
  title: string;
  pitch: string;
  cta: string;
}

export const DEMO_ACTS: DemoActItem[] = [
  {
    id: 'act1',
    step: '第 1 幕 / 4',
    title: '多智能体两轮纠偏自愈闭环',
    pitch: '回放国标 81 环基准：第 1 轮精准抓出第 112、116 环银行家舍入误判，归因打回编程体自主重写，第 2 轮 100% 零偏差锁定 110~160 环 5 级大修段。',
    cta: '演练自愈闭环',
  },
  {
    id: 'act2',
    step: '第 2 幕 / 4',
    title: '低照度病害影像人工复核门禁',
    pitch: '载入第 144 环低照度无标尺实拍，展示视觉双引擎自动拒编毫米尺寸并触发工程师复核门禁，守住高风险安全底线。',
    cta: '加载实拍复核',
  },
  {
    id: 'act3',
    step: '第 3 幕 / 4',
    title: '582 环大区间与二维展布图联动',
    pitch: '切换上海地铁 582 环实测台账，演示缩略热力带长隧道定位、国标展布图 6 块错缝管片联动及三方法跨尺度仲裁。',
    cta: '切换 582 环算例',
  },
  {
    id: 'act4',
    step: '第 4 幕 / 4',
    title: '四级穿透溯源与脱机复算交付',
    pitch: '点击报告核心数值与第 112 环，穿透查看算式明细、国标条文、脚本源码行号、模型审计账单并下载脱机复算验证包。',
    cta: '展开四级溯源',
  },
];

export interface DemoGuideOverlayProps {
  open: boolean;
  activeIndex: number;
  completedIds: string[];
  onRunAct: (index: number) => void;
  onSelectIndex: (index: number) => void;
  onClose: () => void;
}

export const DemoGuideOverlay: React.FC<DemoGuideOverlayProps> = ({
  open,
  activeIndex,
  completedIds,
  onRunAct,
  onSelectIndex,
  onClose,
}) => {
  if (!open) return null;
  const act = DEMO_ACTS[activeIndex] ?? DEMO_ACTS[0];
  const isLast = activeIndex >= DEMO_ACTS.length - 1;

  return (
    <aside
      aria-label="答辩演示引导剧本"
      className="glass-surface pointer-events-auto w-[340px] rounded-[12px] border-[#3B82F6]/40 p-3.5"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-[11.5px] font-semibold text-[#93C5FD]">
          <Sparkles className="h-3.5 w-3.5" />
          <span>答辩引导 · {act.step}</span>
        </span>
        <button
          type="button"
          onClick={onClose}
          aria-label="关闭答辩引导"
          className="inline-flex h-6 w-6 items-center justify-center rounded text-[#98A4B5] hover:bg-white/[0.08] hover:text-[#F1F4F8]"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Act progress dots */}
      <div className="mt-2 flex items-center gap-1.5">
        {DEMO_ACTS.map((item, idx) => {
          const done = completedIds.includes(item.id);
          const current = idx === activeIndex;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectIndex(idx)}
              className={`h-1.5 flex-1 rounded-full transition-colors ${
                current
                  ? 'bg-[#3B82F6]'
                  : done
                  ? 'bg-[#3E9B76]'
                  : 'bg-white/15 hover:bg-white/30'
              }`}
              title={item.title}
            />
          );
        })}
      </div>

      <h3 className="mt-2.5 text-[13.5px] font-semibold text-[#F1F4F8]">{act.title}</h3>
      <p className="mt-1 text-[12px] leading-relaxed text-[#98A4B5]">{act.pitch}</p>

      <div className="mt-3 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => onRunAct(activeIndex)}
          className="press-btn inline-flex h-8 items-center gap-1.5 rounded-[7px] bg-[#3B82F6] px-3 text-[12px] font-medium text-white hover:bg-[#2563EB]"
        >
          {completedIds.includes(act.id) ? (
            <CheckCircle2 className="h-3.5 w-3.5" />
          ) : (
            <Play className="h-3.5 w-3.5" />
          )}
          <span>{act.cta}</span>
        </button>

        {!isLast ? (
          <button
            type="button"
            onClick={() => onSelectIndex(activeIndex + 1)}
            className="press-btn inline-flex h-8 items-center gap-1 rounded-[7px] border border-white/[0.1] bg-white/[0.04] px-2.5 text-[12px] text-[#CBD5E1] hover:bg-white/[0.08]"
          >
            <span>下一幕</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        ) : (
          <button
            type="button"
            onClick={onClose}
            className="press-btn inline-flex h-8 items-center gap-1 rounded-[7px] border border-[#3E9B76]/45 bg-[#3E9B76]/15 px-2.5 text-[12px] text-[#86EFAC] hover:bg-[#3E9B76]/25"
          >
            <span>完成演示</span>
          </button>
        )}
      </div>
    </aside>
  );
};
