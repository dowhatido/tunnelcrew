import React from 'react';
import {
  AlertTriangle,
  BookOpen,
  Check,
  ChevronDown,
  Database,
  History,
  Image as ImageIcon,
  Play,
  RotateCcw,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Square,
} from 'lucide-react';
import { FAULT_MODES, RUN_STATUS_META } from '../constants';
import type { DrawerSection, ReplaySpeed, RightTab } from '../types';

export interface TopControlBarProps {
  datasetName: string;
  runStatus: string;
  isRunning: boolean;
  isAwaitingVision: boolean;
  isReplaying: boolean;
  replaySpeed: ReplaySpeed;
  faultMode: string;
  hasResult: boolean;
  mountedPhotoCount: number;
  pendingVisionCount: number;
  demoGuideOpen: boolean;
  onBackToEntry: () => void;
  onOpenDrawer: (section: DrawerSection) => void;
  onFocusTab: (tab: RightTab) => void;
  onChangeFaultMode: (mode: string) => void;
  onChangeReplaySpeed: (speed: ReplaySpeed) => void;
  onStartRun: () => void;
  onCancelRun: () => void;
  onExitReplay: () => void;
  onTriggerReplay: () => void;
  onToggleDemoGuide: () => void;
  onOpenRules: () => void;
  onOpenProviders: () => void;
}

const TONE_DOT: Record<string, string> = {
  neutral: '#627084',
  accent: '#3B82F6',
  grade1: '#3E9B76',
  grade2: '#3D8FA6',
  grade3: '#D4963A',
  grade4: '#DF6B3B',
  grade5: '#E5484D',
};

export const TopControlBar: React.FC<TopControlBarProps> = ({
  datasetName,
  runStatus,
  isRunning,
  isAwaitingVision,
  isReplaying,
  replaySpeed,
  faultMode,
  hasResult,
  mountedPhotoCount,
  pendingVisionCount,
  demoGuideOpen,
  onBackToEntry,
  onOpenDrawer,
  onFocusTab,
  onChangeFaultMode,
  onChangeReplaySpeed,
  onStartRun,
  onCancelRun,
  onExitReplay,
  onTriggerReplay,
  onToggleDemoGuide,
  onOpenRules,
  onOpenProviders,
}) => {
  const effectiveStatus = isReplaying ? 'REPLAYING' : runStatus;
  const statusMeta = RUN_STATUS_META[effectiveStatus] ?? RUN_STATUS_META.IDLE;
  const dotColor = TONE_DOT[statusMeta.tone] ?? '#627084';

  const closePopover = (id: string) => {
    const el = document.getElementById(id) as (HTMLElement & { hidePopover?: () => void }) | null;
    el?.hidePopover?.();
  };

  // Compute 4-step workflow status
  const step1State = 'done';
  const step2State = isRunning || isReplaying
    ? 'active'
    : runStatus === 'FAILED'
    ? 'error'
    : hasResult || runStatus === 'DELIVERED'
    ? 'done'
    : 'idle';
  const step3State = isAwaitingVision
    ? 'warn'
    : pendingVisionCount > 0 && mountedPhotoCount > 0
    ? 'pending'
    : mountedPhotoCount > 0
    ? 'done'
    : 'idle';
  const step4State = runStatus === 'DELIVERED' && hasResult
    ? 'done'
    : runStatus === 'FAILED'
    ? 'error'
    : 'idle';

  const stepClass = (st: string) => {
    if (st === 'active') return 'border-[#3B82F6]/60 bg-[#3B82F6]/18 text-[#DBEAFE]';
    if (st === 'warn') return 'border-[#D4963A]/70 bg-[#D4963A]/20 text-[#FDE68A]';
    if (st === 'error') return 'border-[#E5484D]/60 bg-[#E5484D]/16 text-[#FECACA]';
    if (st === 'done') return 'border-[#3E9B76]/35 bg-[#3E9B76]/10 text-[#A7F3D0]';
    if (st === 'pending') return 'border-[#D4963A]/35 bg-[#D4963A]/10 text-[#FCD34D]';
    return 'border-white/[0.07] bg-white/[0.025] text-[#8A97A8] hover:text-[#F1F4F8]';
  };

  const faultActive = faultMode !== 'none';

  return (
    <header
      id="top-control-bar"
      className="z-30 flex h-[52px] shrink-0 items-center justify-between gap-3 border-b border-white/[0.08] bg-[#0C1017]/95 px-3.5 backdrop-blur-md"
    >
      {/* Group 1: Brand + Dataset & Live Status Capsule */}
      <div className="flex min-w-0 items-center gap-2">
        <button
          id="btn-back-entry"
          type="button"
          onClick={onBackToEntry}
          title="返回封面首页"
          className="press-btn inline-flex h-8 shrink-0 items-center gap-2 rounded-[7px] px-1.5 text-[13px] font-semibold text-[#F1F4F8] hover:bg-white/[0.06]"
        >
          <span
            className="inline-flex h-[24px] w-[24px] shrink-0 items-center justify-center rounded-[6px] border border-[#3B82F6]/45 text-[#93C5FD]"
            style={{ background: 'linear-gradient(180deg, rgba(59,130,246,0.24), rgba(59,130,246,0.08))' }}
            aria-hidden="true"
          >
            <ShieldCheck className="h-3.5 w-3.5" strokeWidth={2} />
          </span>
          <span>TunnelCrew</span>
        </button>

        <span className="h-4 w-px bg-white/10" aria-hidden="true" />

        <button
          id="btn-dataset-pill"
          type="button"
          onClick={() => onOpenDrawer('datasets')}
          title={`切换或导入算例台账（当前状态：${statusMeta.label}）`}
          className="press-btn inline-flex h-8 min-w-0 max-w-[260px] items-center gap-2 rounded-[7px] border border-white/[0.09] bg-white/[0.035] px-2.5 text-[12px] text-[#E2E8F0] hover:border-white/20 hover:bg-white/[0.07]"
        >
          <span
            className="h-2 w-2 shrink-0 rounded-full"
            style={{ backgroundColor: dotColor }}
            aria-hidden="true"
          />
          <span className="truncate font-medium">{datasetName}</span>
          <span className="hidden shrink-0 rounded bg-white/[0.06] px-1.5 py-0.5 text-[10px] text-[#98A4B5] 2xl:inline">
            {statusMeta.label}
          </span>
          <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[#627084]" strokeWidth={2} />
        </button>
      </div>

      {/* Group 2: 4-Step Guided Workflow Stepper */}
      <nav
        aria-label="诊断作业四步流程引导"
        className="hidden items-center gap-1 lg:flex"
      >
        <button
          type="button"
          onClick={() => onOpenDrawer('datasets')}
          className={`press-btn inline-flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-[11.5px] font-medium ${stepClass(step1State)}`}
        >
          <Database className="h-3 w-3" />
          <span>1. 数据影像</span>
          {mountedPhotoCount > 0 && (
            <span className="mono rounded-full bg-white/15 px-1 text-[10px]">{mountedPhotoCount}</span>
          )}
        </button>
        <span className="h-px w-2 bg-white/15" aria-hidden="true" />
        <button
          type="button"
          onClick={() => onFocusTab('timeline')}
          className={`press-btn inline-flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-[11.5px] font-medium ${stepClass(step2State)}`}
        >
          {step2State === 'done' ? <Check className="h-3 w-3" /> : <Play className="h-3 w-3" />}
          <span>2. 智能体推演</span>
        </button>
        <span className="h-px w-2 bg-white/15" aria-hidden="true" />
        <button
          type="button"
          onClick={() => onFocusTab('vision')}
          className={`press-btn inline-flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-[11.5px] font-medium ${stepClass(step3State)}`}
        >
          {isAwaitingVision ? <AlertTriangle className="h-3 w-3" /> : <ImageIcon className="h-3 w-3" />}
          <span>3. 人工复核</span>
          {pendingVisionCount > 0 && (
            <span className="mono rounded-full bg-[#D4963A]/35 px-1 text-[10px] text-[#FEF3C7]">
              {pendingVisionCount}
            </span>
          )}
        </button>
        <span className="h-px w-2 bg-white/15" aria-hidden="true" />
        <button
          type="button"
          onClick={() => onFocusTab('report')}
          className={`press-btn inline-flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-[11.5px] font-medium ${stepClass(step4State)}`}
        >
          <BookOpen className="h-3 w-3" />
          <span>4. 溯源交付</span>
        </button>
      </nav>

      {/* Group 3 & 4: Secondary Tools Popover + Single Dynamic Primary CTA */}
      <div className="flex shrink-0 items-center gap-2">
        <button
          id="btn-history-top"
          type="button"
          onClick={() => onOpenDrawer('history')}
          className="press-btn inline-flex h-8 items-center gap-1.5 rounded-[7px] border border-white/[0.09] bg-white/[0.03] px-2.5 text-[12px] text-[#CBD5E1] hover:bg-white/[0.08]"
          title="查看历史归档与双运行一致性对比"
        >
          <History className="h-3.5 w-3.5 text-[#98A4B5]" />
          <span className="hidden xl:inline">历史归档</span>
        </button>

        {/* Native Popover trigger for Drill / Replay / Rules / Providers (modern-web-guidance: content-first-noise-reduction + viewport-aware-dropdowns) */}
        <button
          id="btn-tools-popover"
          type="button"
          {...({ popovertarget: 'workbench-tools-popover' } as Record<string, string>)}
          className={`press-btn inline-flex h-8 items-center gap-1.5 rounded-[7px] border px-2.5 text-[12px] ${
            faultActive || demoGuideOpen
              ? 'border-[#D4963A]/55 bg-[#D4963A]/15 text-[#FDE68A]'
              : 'border-white/[0.09] bg-white/[0.03] text-[#CBD5E1] hover:bg-white/[0.08]'
          }`}
          title="演练剧本、故障注入、回放与系统设置"
        >
          <SlidersHorizontal className="h-3.5 w-3.5" />
          <span>{faultActive ? '故障演练中' : '演练与设置'}</span>
        </button>

        <div
          id="workbench-tools-popover"
          {...({ popover: 'auto' } as Record<string, string>)}
          className="obsidian-popover w-[320px] p-3"
        >
          <div className="space-y-3">
            <div>
              <label htmlFor="fault-mode-select" className="mb-1.5 block text-[11px] font-medium text-[#98A4B5]">
                多智能体故障自愈演练模式
              </label>
              <select
                id="fault-mode-select"
                aria-label="故障注入演练选择"
                value={faultMode}
                disabled={isRunning || isAwaitingVision}
                onChange={(e) => onChangeFaultMode(e.target.value)}
                className="h-8 w-full rounded-[7px] border border-white/[0.1] bg-[#06080C] px-2.5 text-[12px] text-[#F1F4F8] disabled:opacity-45"
              >
                {FAULT_MODES.map((m) => (
                  <option key={m.id} value={m.id} className="bg-[#10151E]">
                    {m.label}
                  </option>
                ))}
              </select>
              <p className="mt-1 text-[11px] text-[#627084]">
                {FAULT_MODES.find((m) => m.id === faultMode)?.desc}
              </p>
            </div>

            <div className="border-t border-white/[0.07] pt-2.5">
              <div className="mb-1.5 flex items-center justify-between text-[11px] text-[#98A4B5]">
                <span>离线自愈回放倍速</span>
                <div className="inline-flex rounded-[6px] border border-white/[0.08] bg-[#06080C] p-0.5">
                  {(
                    [
                      { id: '1', label: '1倍' },
                      { id: '2', label: '2倍' },
                      { id: 'instant', label: '瞬时' },
                    ] as Array<{ id: ReplaySpeed; label: string }>
                  ).map((sp) => (
                    <button
                      key={sp.id}
                      type="button"
                      onClick={() => onChangeReplaySpeed(sp.id)}
                      className={`rounded-[4px] px-2 py-0.5 text-[11px] ${
                        replaySpeed === sp.id
                          ? 'bg-[#3B82F6] text-white'
                          : 'text-[#98A4B5] hover:text-[#F1F4F8]'
                      }`}
                    >
                      {sp.label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    closePopover('workbench-tools-popover');
                    onTriggerReplay();
                  }}
                  className="press-btn inline-flex h-8 items-center justify-center gap-1.5 rounded-[7px] border border-white/[0.09] bg-white/[0.04] text-[12px] text-[#F1F4F8] hover:bg-white/[0.09]"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>自愈回放</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    closePopover('workbench-tools-popover');
                    onToggleDemoGuide();
                  }}
                  className={`press-btn inline-flex h-8 items-center justify-center gap-1.5 rounded-[7px] border text-[12px] ${
                    demoGuideOpen
                      ? 'border-[#3B82F6]/55 bg-[#3B82F6]/18 text-[#DBEAFE]'
                      : 'border-white/[0.09] bg-white/[0.04] text-[#F1F4F8] hover:bg-white/[0.09]'
                  }`}
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>{demoGuideOpen ? '关闭演示引导' : '3分钟答辩引导'}</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-1.5 border-t border-white/[0.07] pt-2.5">
              <button
                type="button"
                onClick={() => {
                  closePopover('workbench-tools-popover');
                  onOpenDrawer('photos');
                }}
                className="press-btn inline-flex h-8 items-center justify-center gap-1.5 rounded-[7px] border border-white/[0.08] bg-white/[0.03] text-[11.5px] text-[#CBD5E1] hover:bg-white/[0.08]"
              >
                <ImageIcon className="h-3.5 w-3.5" />
                <span>实拍影像库</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  closePopover('workbench-tools-popover');
                  onOpenRules();
                }}
                className="press-btn inline-flex h-8 items-center justify-center gap-1.5 rounded-[7px] border border-white/[0.08] bg-white/[0.03] text-[11.5px] text-[#CBD5E1] hover:bg-white/[0.08]"
              >
                <BookOpen className="h-3.5 w-3.5" />
                <span>国标条款库</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => {
                closePopover('workbench-tools-popover');
                onOpenProviders();
              }}
              className="press-btn flex h-8 w-full items-center justify-center gap-1.5 rounded-[7px] border border-white/[0.08] bg-white/[0.03] text-[12px] text-[#CBD5E1] hover:bg-white/[0.08]"
            >
              <Settings className="h-3.5 w-3.5" />
              <span>多供应商模型与分角色路由配置</span>
            </button>
          </div>
        </div>

        {/* Dynamic Single Primary CTA */}
        {isReplaying ? (
          <button
            id="btn-exit-replay"
            type="button"
            onClick={onExitReplay}
            className="press-btn inline-flex h-8 items-center gap-1.5 rounded-[7px] border border-[#3B82F6]/50 bg-[#3B82F6]/18 px-3 text-[12px] font-medium text-[#DBEAFE] hover:bg-[#3B82F6]/28"
          >
            <Square className="h-3 w-3" />
            <span>退出回放</span>
          </button>
        ) : isAwaitingVision ? (
          <div className="inline-flex items-center gap-1.5">
            <button
              id="btn-handle-vision"
              type="button"
              onClick={() => onFocusTab('vision')}
              className="press-btn inline-flex h-8 items-center gap-1.5 rounded-[7px] border border-[#D4963A]/65 bg-[#D4963A]/22 px-3 text-[12px] font-medium text-[#FEF3C7] hover:bg-[#D4963A]/32"
            >
              <AlertTriangle className="h-3.5 w-3.5" />
              <span>去人工复核</span>
            </button>
            <button
              id="btn-cancel-run"
              type="button"
              onClick={onCancelRun}
              className="press-btn inline-flex h-8 items-center gap-1 rounded-[7px] border border-[#E5484D]/55 bg-[#E5484D]/18 px-2.5 text-[12px] font-medium text-[#FECACA] hover:bg-[#E5484D]/28"
            >
              <Square className="h-3 w-3" />
              <span>终止</span>
            </button>
          </div>
        ) : isRunning ? (
          <button
            id="btn-cancel-run"
            type="button"
            onClick={onCancelRun}
            className="press-btn inline-flex h-8 items-center gap-1.5 rounded-[7px] border border-[#E5484D]/55 bg-[#E5484D]/20 px-3 text-[12px] font-medium text-[#FECACA] hover:bg-[#E5484D]/30"
          >
            <Square className="h-3 w-3" />
            <span>终止诊断</span>
          </button>
        ) : (
          <button
            id="btn-start-run"
            type="button"
            onClick={onStartRun}
            className="press-btn inline-flex h-8 items-center gap-1.5 rounded-[7px] border border-[#93C5FD]/35 bg-[#3B82F6] px-3.5 text-[12px] font-medium text-white shadow-[0_6px_16px_rgba(37,99,235,0.28)] hover:bg-[#2563EB]"
          >
            <Play className="h-3.5 w-3.5" strokeWidth={2} />
            <span>开始诊断</span>
          </button>
        )}
      </div>
    </header>
  );
};
