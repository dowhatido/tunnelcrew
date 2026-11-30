import React from 'react';
import {
  ChevronDown,
  Play,
  RotateCcw,
  Scan,
  Settings,
  ShieldCheck,
  Square,
} from 'lucide-react';
import { motion } from 'motion/react';
import { FAULT_MODES, RUN_STATUS_META } from '../constants';
import type { ReplaySpeed, ViewMode } from '../types';

export interface TopControlBarProps {
  datasetName: string;
  runStatus: string;
  isRunning: boolean;
  isReplaying: boolean;
  replaySpeed: ReplaySpeed;
  faultMode: string;
  viewMode: ViewMode;
  showCvBoxes: boolean;
  webglFailed: boolean;
  onBackToEntry: () => void;
  onOpenDatasetDrawer: () => void;
  onChangeViewMode: (mode: ViewMode) => void;
  onToggleCvBoxes: () => void;
  onChangeFaultMode: (mode: string) => void;
  onChangeReplaySpeed: (speed: ReplaySpeed) => void;
  onStartRun: () => void;
  onCancelRun: () => void;
  onTriggerReplay: () => void;
  onOpenProviders: () => void;
}

const VIEW_TABS: Array<{ mode: ViewMode; label: string }> = [
  { mode: 'hybrid', label: '点云混合' },
  { mode: 'particle', label: '纯点云' },
  { mode: 'solid', label: '实模剖切' },
  { mode: 'unfold2d', label: '二维展布图' },
];

const STATUS_DOT_COLOR: Record<string, string> = {
  grade1: '#3E9B76',
  grade2: '#3D8FA6',
  grade3: '#D4963A',
  grade4: '#DF6B3B',
  grade5: '#E5484D',
  accent: '#3B82F6',
  neutral: '#627084',
};

export const TopControlBar: React.FC<TopControlBarProps> = ({
  datasetName,
  runStatus,
  isRunning,
  isReplaying,
  replaySpeed,
  faultMode,
  viewMode,
  showCvBoxes,
  webglFailed,
  onBackToEntry,
  onOpenDatasetDrawer,
  onChangeViewMode,
  onToggleCvBoxes,
  onChangeFaultMode,
  onChangeReplaySpeed,
  onStartRun,
  onCancelRun,
  onTriggerReplay,
  onOpenProviders,
}) => {
  const statusMeta = RUN_STATUS_META[runStatus] ?? RUN_STATUS_META.IDLE;
  const dotColor = STATUS_DOT_COLOR[statusMeta.tone] ?? '#3E9B76';

  return (
    <header
      id="top-control-bar"
      className="glass-surface pointer-events-auto fixed left-[14px] right-[14px] top-[12px] z-[18] flex h-[48px] items-center justify-between gap-2.5 rounded-[12px] px-2.5 pl-3"
    >
      {/* Left: Brand Home + Context Dataset Pill (+ Replay Speed only when replaying) */}
      <div className="flex min-w-0 shrink items-center gap-2">
        <button
          id="btn-brand-home"
          type="button"
          onClick={onBackToEntry}
          title="返回封面视口"
          className="press-btn inline-flex h-[30px] shrink-0 items-center gap-2 whitespace-nowrap rounded-[8px] px-2 text-[13px] font-semibold text-[#F1F4F8] hover:bg-white/[0.06]"
        >
          <span
            className="inline-flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-[6px] border border-[#3B82F6]/45 text-[#93C5FD]"
            style={{ background: 'linear-gradient(180deg, rgba(59,130,246,0.24), rgba(59,130,246,0.08))' }}
            aria-hidden="true"
          >
            <ShieldCheck className="h-[13px] w-[13px]" strokeWidth={2} />
          </span>
          <span>TunnelCrew</span>
        </button>

        <span className="h-[13px] w-px shrink-0 bg-white/15" aria-hidden="true" />

        <button
          id="btn-context-drawer"
          type="button"
          onClick={onOpenDatasetDrawer}
          title={`${datasetName}（${statusMeta.label}）`}
          className="press-btn inline-flex h-[30px] max-w-[215px] items-center gap-1.5 whitespace-nowrap rounded-[8px] border border-white/[0.085] bg-white/[0.04] px-2.5 text-[12px] font-medium text-[#F1F4F8] hover:border-white/20 hover:bg-white/[0.08] min-[1400px]:max-w-[250px]"
        >
          <span
            className="h-1.5 w-1.5 shrink-0 rounded-full"
            style={{ backgroundColor: dotColor }}
            aria-hidden="true"
          />
          <span className="truncate">{datasetName || '国标 81 环官方基准'}</span>
          <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[#98A4B5]" strokeWidth={2} />
        </button>

        {isReplaying && (
          <div className="hidden shrink-0 items-center gap-1 rounded-[7px] border border-[#3B82F6]/40 bg-[#3B82F6]/15 px-1.5 py-0.5 text-[11px] text-[#BFDBFE] xl:inline-flex">
            <span className="px-1 font-medium">回放</span>
            {(['1', '2', 'instant'] as ReplaySpeed[]).map((spd) => (
              <button
                key={spd}
                type="button"
                onClick={() => onChangeReplaySpeed(spd)}
                className={`rounded px-1.5 py-0.5 text-[10.5px] transition-colors ${
                  replaySpeed === spd
                    ? 'bg-[#3B82F6] text-white'
                    : 'text-[#93C5FD] hover:bg-white/10'
                }`}
              >
                {spd === 'instant' ? '瞬时' : `${spd}x`}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Center: Motion Sliding-Pill View Mode Switcher + OpenCV Toggle */}
      <div className="flex shrink-0 items-center gap-2">
        <div
          id="view-mode-tabs"
          role="group"
          aria-label="三维与二维视图切换"
          className="relative inline-flex items-center rounded-[8px] border border-white/[0.085] bg-[#06080C]/65 p-[3px]"
        >
          {VIEW_TABS.map((tab) => {
            const active = viewMode === tab.mode;
            const disabled = webglFailed && tab.mode !== 'unfold2d';
            return (
              <button
                key={tab.mode}
                type="button"
                disabled={disabled}
                aria-pressed={active}
                onClick={() => onChangeViewMode(tab.mode)}
                className={`relative z-10 inline-flex h-[26px] items-center whitespace-nowrap rounded-[6px] px-2.5 text-[12px] font-medium transition-colors ${
                  active ? 'text-[#F1F4F8]' : 'text-[#98A4B5] hover:text-[#F1F4F8]'
                } disabled:cursor-not-allowed disabled:opacity-35`}
              >
                {active && (
                  <motion.span
                    layoutId="top-view-pill"
                    transition={{ duration: 0.2, ease: [0.23, 1, 0.32, 1] }}
                    className="absolute inset-0 -z-10 rounded-[6px] border border-white/10 bg-white/[0.11]"
                  />
                )}
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        <button
          id="btn-toggle-cv"
          type="button"
          aria-pressed={showCvBoxes}
          onClick={onToggleCvBoxes}
          title="开关三维病害 OpenCV 方框标注"
          className={`press-btn inline-flex h-[32px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-[8px] border px-2.5 text-[12px] font-medium ${
            showCvBoxes
              ? 'border-[#E5484D]/45 bg-[#E5484D]/15 text-[#FCA5A5]'
              : 'border-white/[0.085] bg-[#06080C]/65 text-[#98A4B5] hover:text-[#F1F4F8]'
          }`}
        >
          <Scan className="h-3.5 w-3.5 shrink-0" strokeWidth={2} />
          <span>OpenCV 标框</span>
        </button>
      </div>

      {/* Right: Fault Drill Selector + Replay/Cancel + Primary CTA + Settings */}
      <div className="flex shrink-0 items-center gap-1.5">
        <select
          id="fault-mode-select"
          aria-label="故障注入演练选择"
          value={faultMode}
          disabled={isRunning}
          onChange={(e) => onChangeFaultMode(e.target.value)}
          className="h-[32px] max-w-[152px] cursor-pointer rounded-[8px] border border-white/[0.085] bg-white/[0.04] px-2.5 text-[12px] text-[#98A4B5] outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6] disabled:opacity-45 min-[1400px]:max-w-[192px]"
        >
          {FAULT_MODES.map((m) => (
            <option key={m.id} value={m.id} className="bg-[#10151E] text-[#F1F4F8]">
              {m.label}
            </option>
          ))}
        </select>

        {isRunning ? (
          <button
            id="btn-cancel-run"
            type="button"
            onClick={onCancelRun}
            className="press-btn inline-flex h-[32px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-[8px] border border-[#E5484D]/45 bg-[#E5484D]/15 px-3 text-[12px] font-medium text-[#FCA5A5] hover:bg-[#E5484D]/25"
          >
            <Square className="h-3.5 w-3.5" strokeWidth={2} />
            <span>停止</span>
          </button>
        ) : (
          <button
            id="btn-replay-run"
            type="button"
            onClick={onTriggerReplay}
            title="回放 81 环 E-401 两轮自愈归档"
            className="press-btn inline-flex h-[32px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-[8px] border border-white/[0.085] bg-white/[0.045] px-2.5 text-[12px] font-medium text-[#F1F4F8] hover:border-white/20 hover:bg-white/[0.09]"
          >
            <RotateCcw className="h-3.5 w-3.5" strokeWidth={2} />
            <span>自愈回放</span>
          </button>
        )}

        <button
          id="btn-start-diagnosis"
          type="button"
          disabled={isRunning}
          onClick={onStartRun}
          className="press-btn inline-flex h-[32px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-[8px] border border-[#93C5FD]/35 bg-[#3B82F6] px-3 text-[12px] font-medium text-[#F8FAFC] shadow-[inset_0_1px_0_rgba(255,255,255,0.18),0_6px_16px_rgba(37,99,235,0.28)] hover:bg-[#2563EB] disabled:opacity-45"
        >
          <Play className="h-3.5 w-3.5" strokeWidth={2} />
          <span>{isRunning ? '诊断中' : '开始诊断'}</span>
        </button>

        <button
          id="btn-open-providers"
          type="button"
          onClick={onOpenProviders}
          title="多供应商模型路由与凭据配置"
          aria-label="打开模型配置"
          className="press-btn inline-flex h-[32px] w-[32px] shrink-0 items-center justify-center rounded-[8px] border border-white/[0.085] bg-white/[0.045] text-[#98A4B5] hover:border-white/20 hover:bg-white/[0.09] hover:text-[#F1F4F8]"
        >
          <Settings className="h-[15px] w-[15px]" strokeWidth={2} />
        </button>
      </div>
    </header>
  );
};
