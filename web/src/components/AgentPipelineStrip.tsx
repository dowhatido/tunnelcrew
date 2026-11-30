import React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Code2,
  Cpu,
  FileCheck2,
  GitCompare,
  Loader2,
  RotateCcw,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import type { SseEventEnvelope } from '../types';

export interface AgentPipelineStripProps {
  runStatus: string;
  isReplaying: boolean;
  events: SseEventEnvelope[];
  rounds: number;
  hasDiff: boolean;
  onOpenDiff: () => void;
  onFocusAnomaly?: (ringId: number) => void;
}

type NodeState = 'idle' | 'active' | 'done' | 'error' | 'warn';

interface PipelineNode {
  id: string;
  label: string;
  role: string;
  state: NodeState;
  icon: React.ReactNode;
}

export const AgentPipelineStrip: React.FC<AgentPipelineStripProps> = ({
  runStatus,
  isReplaying,
  events,
  rounds,
  hasDiff,
  onOpenDiff,
  onFocusAnomaly,
}) => {
  const hasEvents = events.length > 0;
  const isVisible =
    isReplaying ||
    hasEvents ||
    !['IDLE'].includes(runStatus);

  if (!isVisible) return null;

  const lastEvent = events[events.length - 1];
  const lastRoute = [...events].reverse().find((e) => e.type === 'route.rejected');
  const lastVerify = [...events].reverse().find((e) => e.type === 'verify.result');
  const anyRouteRejected = Boolean(lastRoute);
  const effectiveState = isReplaying && lastEvent?.state ? lastEvent.state : runStatus;
  const effectiveRound = Math.max(
    rounds || 0,
    ...events.map((e) => e.round || 0),
    1
  );

  const anomalyRings: number[] = Array.isArray(lastVerify?.payload?.anomaly_rings)
    ? (lastVerify.payload.anomaly_rings as number[])
    : [];

  const stageRank: Record<string, number> = {
    QUEUED: 0,
    VALIDATING_INPUT: 0,
    AWAITING_VISION_CONFIRM: 0,
    PLANNING: 1,
    GENERATING: 2,
    STATIC_CHECKING: 3,
    EXECUTING: 3,
    VERIFYING: 4,
    ROUTING: 4,
    SYNTHESIZING: 5,
    DELIVERED: 6,
  };
  const curRank = stageRank[effectiveState] ?? (hasEvents ? 6 : -1);

  const getNodeState = (idx: number): NodeState => {
    if (effectiveState === 'FAILED') {
      if (idx === 0 && !events.some((e) => e.type === 'plan.created')) return 'error';
      if (idx === 4) return 'error';
      if (idx < curRank) return 'done';
      return 'idle';
    }
    if (effectiveState === 'AWAITING_VISION_CONFIRM' && idx === 0) return 'warn';
    if (effectiveState === 'ROUTING' && idx === 4) return 'error';
    if (effectiveState === 'DELIVERED') return 'done';
    if (idx < curRank) return 'done';
    if (idx === curRank) return 'active';
    return 'idle';
  };

  const nodes: PipelineNode[] = [
    { id: 'ingest', label: '规则入检', role: '总控', state: getNodeState(0), icon: <ShieldCheck className="h-3.5 w-3.5" /> },
    { id: 'plan', label: '任务规划', role: '规划体', state: getNodeState(1), icon: <Cpu className="h-3.5 w-3.5" /> },
    { id: 'code', label: '独立编程', role: '编程体', state: getNodeState(2), icon: <Code2 className="h-3.5 w-3.5" /> },
    { id: 'sandbox', label: '门禁沙箱', role: '隔离执行', state: getNodeState(3), icon: <ShieldCheck className="h-3.5 w-3.5" /> },
    { id: 'verify', label: '独立验算', role: '基准对拍', state: getNodeState(4), icon: <CheckCircle2 className="h-3.5 w-3.5" /> },
    { id: 'deliver', label: '锁数交付', role: '报告仲裁', state: getNodeState(5), icon: <FileCheck2 className="h-3.5 w-3.5" /> },
  ];

  const pillClasses = (st: NodeState) => {
    switch (st) {
      case 'done':
        return 'border-[#3E9B76]/45 bg-[#3E9B76]/14 text-[#A7F3D0]';
      case 'active':
        return 'border-[#3B82F6]/65 bg-[#3B82F6]/20 text-[#DBEAFE] shadow-[0_0_14px_rgba(59,130,246,0.28)]';
      case 'error':
        return 'border-[#E5484D]/65 bg-[#E5484D]/18 text-[#FECACA]';
      case 'warn':
        return 'border-[#D4963A]/65 bg-[#D4963A]/18 text-[#FDE68A]';
      default:
        return 'border-white/[0.08] bg-white/[0.025] text-[#7D8A9C]';
    }
  };

  return (
    <section
      aria-label="多智能体实时协作管线"
      className="glass-surface pointer-events-auto mx-auto w-full max-w-[820px] rounded-[11px] px-3 py-2"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 overflow-x-auto">
          {nodes.map((node, i) => (
            <React.Fragment key={node.id}>
              <div
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-[7px] border px-2 py-1 text-[11.5px] font-medium transition-colors ${pillClasses(node.state)}`}
              >
                {node.state === 'active' ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : node.state === 'error' ? (
                  <XCircle className="h-3.5 w-3.5" />
                ) : node.state === 'warn' ? (
                  <AlertTriangle className="h-3.5 w-3.5" />
                ) : (
                  node.icon
                )}
                <span>{node.label}</span>
              </div>
              {i < nodes.length - 1 && (
                <span className="h-px w-3 shrink-0 bg-white/15" aria-hidden="true" />
              )}
            </React.Fragment>
          ))}
        </div>

        <div className="inline-flex shrink-0 items-center gap-2 text-[11px]">
          <span className="mono rounded-full border border-white/[0.09] bg-black/30 px-2 py-0.5 text-[#98A4B5]">
            {isReplaying ? '回放推演' : `第 ${effectiveRound} 轮`}
          </span>
          {hasDiff && (
            <button
              type="button"
              onClick={onOpenDiff}
              className="press-btn inline-flex items-center gap-1 rounded-[6px] border border-[#3B82F6]/45 bg-[#3B82F6]/15 px-2 py-0.5 text-[11px] font-medium text-[#93C5FD] hover:bg-[#3B82F6]/25"
            >
              <GitCompare className="h-3 w-3" />
              <span>源码差异</span>
            </button>
          )}
        </div>
      </div>

      {/* Self-healing feedback loop highlight when Reviewer rejects & routes back to Coder */}
      {anyRouteRejected && (
        <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 rounded-[7px] border border-[#DF6B3B]/40 bg-[#DF6B3B]/12 px-2.5 py-1 text-[11.5px] text-[#FED7AA]">
          <div className="inline-flex items-center gap-1.5">
            <RotateCcw className="h-3.5 w-3.5 shrink-0 text-[#FB923C]" />
            <span>
              {effectiveState === 'DELIVERED'
                ? '已完成闭环自愈：第 1 轮偏差已由归因路由打回编程体自主重写并通过零偏差验算'
                : String(lastRoute?.payload?.root_cause || lastRoute?.msg || '检出偏差并已打回编程智能体重写')}
            </span>
          </div>
          <div className="inline-flex items-center gap-1.5">
            {anomalyRings.slice(0, 3).map((rid) => (
              <button
                key={rid}
                type="button"
                onClick={() => onFocusAnomaly?.(rid)}
                className="press-btn rounded bg-[#E5484D]/25 px-1.5 py-0.5 text-[10.5px] text-[#FECACA] hover:bg-[#E5484D]/40"
              >
                定位第 {rid} 环
              </button>
            ))}
          </div>
        </div>
      )}
    </section>
  );
};
