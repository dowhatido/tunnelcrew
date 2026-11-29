import React from 'react';
import {
  AlertTriangle,
  BookOpen,
  History,
  Play,
  Settings,
  ShieldCheck,
  Square,
} from 'lucide-react';
import { FAULT_MODES, RUN_STATUS_META } from '../constants';
import type { ReplaySpeed } from '../types';

interface TopControlBarProps {
  rulesVersion: string;
  runStatus: string;
  isRunning: boolean;
  isReplaying: boolean;
  replaySpeed: ReplaySpeed;
  faultMode: string;
  hasReplaySource: boolean;
  onReturnToEntry: () => void;
  onOpenRulesModal: () => void;
  onOpenProvidersModal: () => void;
  onFaultModeChange: (mode: string) => void;
  onStartReplay: (speed?: ReplaySpeed) => void;
  onChangeReplaySpeed: (speed: ReplaySpeed) => void;
  onStartDiagnosis: () => void;
  onCancelDiagnosis: () => void;
}

const TONE_STYLES: Record<string, { bg: string; fg: string; dot: string }> = {
  neutral: { bg: '#EAEFF3', fg: '#465260', dot: '#6D7A89' },
  accent: { bg: '#E8F0F8', fg: '#1D5A96', dot: '#1D5A96' },
  grade1: { bg: '#E8F4EE', fg: '#2A7B5B', dot: '#2A7B5B' },
  grade2: { bg: '#E7F3F6', fg: '#2B7A8C', dot: '#2B7A8C' },
  grade3: { bg: '#FBF3E2', fg: '#B57614', dot: '#B57614' },
  grade4: { bg: '#FCECE5', fg: '#C75126', dot: '#C75126' },
  grade5: { bg: '#FBE9EA', fg: '#B42C32', dot: '#B42C32' },
};

export const TopControlBar: React.FC<TopControlBarProps> = ({
  rulesVersion,
  runStatus,
  isRunning,
  isReplaying,
  replaySpeed,
  faultMode,
  hasReplaySource,
  onReturnToEntry,
  onOpenRulesModal,
  onOpenProvidersModal,
  onFaultModeChange,
  onStartReplay,
  onChangeReplaySpeed,
  onStartDiagnosis,
  onCancelDiagnosis,
}) => {
  const effectiveKey = isReplaying ? 'REPLAYING' : runStatus || 'IDLE';
  const statusInfo = RUN_STATUS_META[effectiveKey] ?? RUN_STATUS_META.IDLE;
  const tone = TONE_STYLES[statusInfo.tone] ?? TONE_STYLES.neutral;

  return (
    <header
      id="workbench-topbar"
      className="h-[52px] shrink-0 bg-[#FAFBFD] border-b border-[rgba(20,27,36,0.09)] px-4 flex items-center justify-between gap-3 z-20 relative"
    >
      {/* Left: Brand Identity + Rules Version Badge */}
      <div className="flex items-center gap-3 min-w-0">
        <button
          id="btn-brand-home"
          type="button"
          onClick={onReturnToEntry}
          title="返回工程封面页"
          className="btn-ghost inline-flex items-center gap-2 px-2 py-1.5 rounded-[6px] text-left shrink-0"
        >
          <span className="w-6 h-6 rounded-[6px] bg-[#1D5A96] text-[#FAFBFD] inline-flex items-center justify-center shrink-0">
            <ShieldCheck className="w-[15px] h-[15px]" strokeWidth={2} />
          </span>
          <span className="text-[15px] font-semibold leading-[1.25] text-[#141B24] whitespace-nowrap">
            TunnelCrew · 盾构隧道健康诊断工作台
          </span>
        </button>

        <button
          id="btn-rules-badge"
          type="button"
          title={`当前规则快照 ${rulesVersion}`}
          onClick={onOpenRulesModal}
          className="btn-surface inline-flex items-center gap-1.5 h-7 px-2.5 rounded-[6px] text-[12px] font-medium text-[#465260] shrink-0"
        >
          <BookOpen className="w-[14px] h-[14px] text-[#1D5A96]" strokeWidth={2} />
          <span className="font-mono-num">T/CECS 788-2020</span>
        </button>
      </div>

      {/* Center: Fixed-width Status Capsule + Replay Speed Control */}
      <div className="flex items-center gap-2 shrink-0">
        <div
          id="run-status-pill"
          className="inline-flex items-center justify-center gap-2 h-7 px-3 rounded-full text-[12px] font-semibold min-w-[136px] tabular-nums"
          style={{ backgroundColor: tone.bg, color: tone.fg }}
        >
          <span
            className="w-2 h-2 rounded-full shrink-0"
            style={{ backgroundColor: tone.dot }}
          />
          <span>{statusInfo.label}</span>
        </div>

        {isReplaying && (
          <div
            id="replay-speed-group"
            className="inline-flex items-center bg-[#EAEFF3] p-0.5 rounded-[6px] border border-[rgba(20,27,36,0.09)]"
          >
            {(
              [
                { id: '1', label: '1x' },
                { id: '2', label: '2x' },
                { id: 'instant', label: '立即完成' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => onChangeReplaySpeed(opt.id)}
                className={`h-6 px-2 rounded-[4px] text-[12px] font-medium font-mono-num transition-colors ${
                  replaySpeed === opt.id
                    ? 'bg-[#FAFBFD] text-[#1D5A96] shadow-sm'
                    : 'text-[#465260]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Right: Model Settings + Fault Injection + Offline Replay + Primary Run/Cancel */}
      <div className="flex items-center gap-2 shrink-0">
        <button
          id="btn-open-providers"
          type="button"
          onClick={onOpenProvidersModal}
          className="btn-surface inline-flex items-center gap-1.5 h-8 px-2.5 rounded-[6px] text-[13px] font-medium text-[#141B24]"
        >
          <Settings className="w-[16px] h-[16px] text-[#465260]" strokeWidth={2} />
          <span>模型配置</span>
        </button>

        <div className="inline-flex items-center gap-1.5 h-8 px-2 rounded-[6px] bg-[#FAFBFD] border border-[rgba(20,27,36,0.16)]">
          <AlertTriangle
            className="w-[15px] h-[15px] shrink-0"
            style={{ color: faultMode === 'none' ? '#6D7A89' : '#C75126' }}
            strokeWidth={2}
          />
          <select
            id="select-fault-mode"
            aria-label="故障演练模式"
            value={faultMode}
            disabled={isRunning}
            onChange={(e) => onFaultModeChange(e.target.value)}
            className="bg-transparent text-[12px] font-medium text-[#141B24] focus:outline-none pr-1 cursor-pointer disabled:opacity-50 max-w-[146px] min-[1400px]:max-w-[190px]"
          >
            {FAULT_MODES.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label}
              </option>
            ))}
          </select>
        </div>

        <button
          id="btn-offline-replay"
          type="button"
          disabled={!hasReplaySource || isRunning}
          aria-disabled={!hasReplaySource || isRunning}
          onClick={() => onStartReplay('2')}
          className={`btn-surface inline-flex items-center gap-1.5 h-8 px-2.5 rounded-[6px] text-[13px] font-medium ${
            !hasReplaySource || isRunning ? 'opacity-45 cursor-default' : 'text-[#141B24]'
          }`}
        >
          <History className="w-[16px] h-[16px] text-[#1D5A96]" strokeWidth={2} />
          <span>离线回放</span>
        </button>

        {isRunning ? (
          <button
            id="btn-cancel-run"
            type="button"
            onClick={onCancelDiagnosis}
            className="inline-flex items-center gap-1.5 h-8 px-3.5 rounded-[6px] text-[13px] font-semibold bg-[#B42C32] text-[#FAFBFD] active:scale-[0.98]"
          >
            <Square className="w-[15px] h-[15px]" strokeWidth={2} />
            <span>终止本次诊断</span>
          </button>
        ) : (
          <button
            id="btn-start-run"
            type="button"
            onClick={onStartDiagnosis}
            className="btn-accent inline-flex items-center gap-1.5 h-8 px-3.5 rounded-[6px] text-[13px] font-semibold"
          >
            <Play className="w-[15px] h-[15px]" strokeWidth={2} />
            <span>开始健康诊断</span>
          </button>
        )}
      </div>
    </header>
  );
};
