import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowRight,
  CheckCircle2,
  CircleDot,
  Code2,
  Cpu,
  FileCheck2,
  Layers,
  Menu,
  RotateCcw,
  ScanLine,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  X,
} from 'lucide-react';
import {
  AGENT_STEPS,
  CONTRAST_ROWS,
  EVALUATION_SYSTEMS,
  REWRITE_ROUNDS,
  TRACE_LEVELS,
  VALUE_PILLARS,
  VISION_CASES,
  type EvaluationSystemItem,
  type RewriteRoundItem,
  type TraceLevelItem,
  type VisionCaseItem,
} from '../../data/landingEvidenceData';
import { BeforeAfterSlider } from './BeforeAfterSlider';
import './landing.css';

export type HeroCameraPreset = 'overview' | 'ring112' | 'ring152';
export type LandingCameraPreset = HeroCameraPreset;

export interface EnterWorkbenchOptions {
  tab?: 'workbench' | 'report' | 'tools';
  ring?: number;
}
export type LandingEnterOptions = EnterWorkbenchOptions;

export interface LandingViewProps {
  heroViewportSlotRef: React.RefObject<HTMLDivElement> | React.RefObject<HTMLDivElement | null>;
  activePreset?: HeroCameraPreset;
  onSelectPreset?: (preset: HeroCameraPreset) => void;
  scanPaused?: boolean;
  onToggleScan?: () => void;
  onResetCamera?: () => void;
  scanTelemetry?: { ringId: number; meter: number };
  onEnterWorkbench: (opts?: EnterWorkbenchOptions) => void;
  isTransitioningOut?: boolean;
  isEnteringFromApp?: boolean;
}

type VisionFilter = 'all' | 'human' | 'auto';

const HEADER_JUMP_LINKS = [
  { href: '#agent-loop', label: '高效协作' },
  { href: '#vision-evidence', label: '实拍门禁' },
  { href: '#truth-bench', label: '三体系溯源' },
  { href: '#contrast-ledger', label: '顶刊对照' },
] as const;

const VISION_ASPECT_RATIOS: Record<string, '1/1' | '4/3' | '16/9'> = {
  P01: '1/1',
  P06: '1/1',
  P07: '4/3',
  P04: '16/9',
  P09: '16/9',
};

function handleRovingTabKeyDown<T extends string>(
  e: React.KeyboardEvent<HTMLButtonElement>,
  items: readonly T[],
  currentIndex: number,
  onSelect: (id: T) => void,
  refs: React.MutableRefObject<Array<HTMLButtonElement | null>>
) {
  let nextIndex: number | null = null;
  if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
    nextIndex = (currentIndex + 1) % items.length;
  } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
    nextIndex = (currentIndex - 1 + items.length) % items.length;
  } else if (e.key === 'Home') {
    nextIndex = 0;
  } else if (e.key === 'End') {
    nextIndex = items.length - 1;
  }
  if (nextIndex === null) return;
  e.preventDefault();
  onSelect(items[nextIndex]);
  refs.current[nextIndex]?.focus();
}

type PipelineNodeState = 'done' | 'active-red' | 'active-amber' | 'active-green' | 'standby';

function getPipelineNodeState(
  stepNumber: string,
  roundId: RewriteRoundItem['id']
): { state: PipelineNodeState; liveTag: string } {
  if (roundId === 'round1') {
    if (stepNumber === '01' || stepNumber === '02') {
      return { state: 'done', liveTag: '已交付' };
    }
    if (stepNumber === '03') {
      return { state: 'active-red', liveTag: '拦截偏差' };
    }
    return { state: 'standby', liveTag: '等待锁数' };
  }
  if (roundId === 'round2') {
    if (stepNumber === '01') {
      return { state: 'done', liveTag: '已交付' };
    }
    if (stepNumber === '02') {
      return { state: 'active-amber', liveTag: '↺ 定向重写' };
    }
    if (stepNumber === '03') {
      return { state: 'active-amber', liveTag: '退回核查' };
    }
    return { state: 'standby', liveTag: '等待锁数' };
  }
  if (stepNumber === '04') {
    return { state: 'active-green', liveTag: '绿灯签发' };
  }
  return { state: 'done', liveTag: '校验通过' };
}

export const LandingView: React.FC<LandingViewProps> = ({
  heroViewportSlotRef,
  onEnterWorkbench,
  isTransitioningOut = false,
  isEnteringFromApp = false,
}) => {
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const [selectedRoundId, setSelectedRoundId] = useState<RewriteRoundItem['id']>('round1');
  const activeRound = useMemo(
    () => REWRITE_ROUNDS.find((r) => r.id === selectedRoundId) ?? REWRITE_ROUNDS[0],
    [selectedRoundId]
  );

  const [visionFilter, setVisionFilter] = useState<VisionFilter>('all');
  const [selectedVisionId, setSelectedVisionId] = useState<string>(VISION_CASES[0].id);

  const filteredVisionCases = useMemo(() => {
    if (visionFilter === 'human') return VISION_CASES.filter((c) => c.requiresHumanConfirm);
    if (visionFilter === 'auto') return VISION_CASES.filter((c) => !c.requiresHumanConfirm);
    return VISION_CASES;
  }, [visionFilter]);

  const activeVision: VisionCaseItem = useMemo(() => {
    const found = filteredVisionCases.find((c) => c.id === selectedVisionId);
    return found ?? filteredVisionCases[0] ?? VISION_CASES[0];
  }, [filteredVisionCases, selectedVisionId]);

  const [selectedSystemId, setSelectedSystemId] = useState<EvaluationSystemItem['id']>('cecs788');
  const activeSystem = useMemo(
    () => EVALUATION_SYSTEMS.find((s) => s.id === selectedSystemId) ?? EVALUATION_SYSTEMS[0],
    [selectedSystemId]
  );

  const [selectedTraceId, setSelectedTraceId] = useState<TraceLevelItem['id']>('formula');
  const activeTrace = useMemo(
    () => TRACE_LEVELS.find((t) => t.id === selectedTraceId) ?? TRACE_LEVELS[0],
    [selectedTraceId]
  );

  // Roving tabindex refs for accessible tablists
  const roundTabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const systemTabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const traceTabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const exitingAttr = isTransitioningOut ? 'true' : 'false';

  const handleSelectVisionFilter = (next: VisionFilter) => {
    setVisionFilter(next);
    const nextList =
      next === 'human'
        ? VISION_CASES.filter((c) => c.requiresHumanConfirm)
        : next === 'auto'
        ? VISION_CASES.filter((c) => !c.requiresHumanConfirm)
        : VISION_CASES;
    if (nextList.length > 0 && !nextList.some((item) => item.id === selectedVisionId)) {
      setSelectedVisionId(nextList[0].id);
    }
  };

  return (
    <div className="min-h-dvh bg-[#F5F7FA] text-[#0F172A]">
      {/* Top Hero Header (Cool-White frosted bar, 60px, z-40 above shared 3D stage) */}
      <header className="sticky top-0 z-40 h-[60px] border-b border-[#E2E8F0] bg-white/92 backdrop-blur-md">
        <div className="mx-auto flex h-full max-w-[1580px] items-center justify-between gap-4 px-6 sm:px-8 lg:px-10">
          <a
            href="#hero-top"
            className="inline-flex min-h-[40px] items-center gap-2.5 text-[#0F172A] focus-visible:rounded-[8px]"
          >
            <span
              className="inline-flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded-[8px] bg-[#0F172A] text-white"
              aria-hidden="true"
            >
              <CircleDot className="h-[17px] w-[17px]" strokeWidth={2.2} />
            </span>
            <span className="text-[17px] font-extrabold tracking-[-0.02em]">TunnelCrew</span>
          </a>

          <nav className="hidden items-center gap-8 md:flex" aria-label="首页章节导航">
            {HEADER_JUMP_LINKS.map((item) => (
              <a
                key={item.href}
                href={item.href}
                className="inline-flex min-h-[38px] items-center text-[14px] font-semibold text-[#475569] transition-colors hover:text-[#0F172A]"
              >
                {item.label}
              </a>
            ))}
          </nav>

          <button
            type="button"
            onClick={() => setMobileNavOpen((prev) => !prev)}
            aria-expanded={mobileNavOpen}
            aria-controls="landing-mobile-nav"
            aria-label={mobileNavOpen ? '收起页面导航' : '展开页面导航'}
            className="landing-btn inline-flex h-10 w-10 items-center justify-center rounded-[8px] border border-[#E2E8F0] bg-white text-[#0F172A] hover:bg-[#F8FAFC] md:hidden"
          >
            {mobileNavOpen ? (
              <X className="h-5 w-5" aria-hidden="true" />
            ) : (
              <Menu className="h-5 w-5" aria-hidden="true" />
            )}
          </button>
        </div>

        {/* Mobile navigation drawer */}
        <div
          id="landing-mobile-nav"
          hidden={!mobileNavOpen}
          className="border-t border-[#E2E8F0] bg-white px-5 py-3 shadow-sm md:hidden"
        >
          <nav className="flex flex-col gap-1" aria-label="移动端页面导航">
            {HEADER_JUMP_LINKS.map((item) => (
              <a
                key={item.href}
                href={item.href}
                onClick={() => setMobileNavOpen(false)}
                className="flex min-h-[42px] items-center rounded-[8px] px-3 text-[15px] font-medium text-[#0F172A] hover:bg-[#F8FAFC]"
              >
                {item.label}
              </a>
            ))}
          </nav>
        </div>
      </header>

      <main>
        {/* SECTION 1 · FULL-BLEED COOL-WHITE CONCEPT A PRECISION DRAFTING HERO (LOCKED) */}
        <section
          id="hero-top"
          aria-label="冷白精密测绘三维盾构激光扫描首屏"
          className="landing-drafting-hero relative flex min-h-[680px] flex-col overflow-x-clip border-b border-[#E2E8F0] lg:h-[calc(100vh-60px)] lg:max-h-[920px]"
        >
          {/* z-0: Subtle architectural drafting grid behind the shared 3D canvas */}
          <div
            aria-hidden="true"
            className="landing-drafting-grid-overlay pointer-events-none absolute inset-0 z-0"
          />

          {/* z-0: Full-bleed transparent viewport slot (shared live 3D tunnel docks here at z-10) */}
          <div
            ref={heroViewportSlotRef as React.RefObject<HTMLDivElement>}
            aria-label="盾构隧道三维激光点云实时扫描原理视口"
            className="pointer-events-auto absolute inset-0 z-0 h-full w-full bg-transparent"
          />

          {/* z-20: Luminous left cool-white studio veil strictly behind left editorial copy */}
          <div
            data-exiting={exitingAttr}
            data-entering={isEnteringFromApp && !isTransitioningOut ? 'scrim' : undefined}
            aria-hidden="true"
            className="landing-hero-chrome pointer-events-none absolute inset-0 z-20"
            style={{
              background:
                'linear-gradient(90deg, rgba(245,247,250,0.95) 0%, rgba(245,247,250,0.82) 34%, rgba(245,247,250,0.18) 44%, rgba(245,247,250,0) 50%), linear-gradient(180deg, rgba(255,255,255,0.42) 0%, rgba(255,255,255,0) 14%, rgba(255,255,255,0) 80%, rgba(245,247,250,0.76) 100%)',
            }}
          />

          {/* z-30: Foreground overlay layer (pointer-events-none wrapper so open right side orbits 3D directly) */}
          <div className="pointer-events-none relative z-30 mx-auto flex w-full max-w-[1580px] flex-1 flex-col justify-center px-6 py-10 sm:px-8 lg:px-10 lg:py-12">
            {/* Left Editorial Copy Block floating cleanly over open full-bleed 3D stage */}
            <div
              data-exiting={exitingAttr}
              data-entering={isEnteringFromApp && !isTransitioningOut ? 'copy' : undefined}
              className="landing-hero-chrome pointer-events-auto max-w-[460px]"
            >
              <div className="inline-flex items-center gap-2 rounded-full border border-[#BFDBFE] bg-[#EFF6FF] px-3 py-1 text-[13px] font-bold text-[#1D4ED8]">
                <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>盾构隧道确定性多智能体健康诊断平台</span>
              </div>

              <h1 className="mt-4 text-[clamp(40px,3.8vw,54px)] font-extrabold leading-[1.14] tracking-[-0.025em] text-[#0F172A]">
                多智能体写计算，
                <br />
                确定性底座定对错
              </h1>

              <p className="mt-4 max-w-[440px] text-[16.5px] leading-[1.62] text-[#475569]">
                确定性底座把关国标算式与安全红线，台账、实拍图像与三体系报告全链路可溯源。
              </p>

              <div className="mt-6 flex flex-wrap items-center gap-3">
                {/* SINGLE #2563EB Primary Cobalt CTA in the entire Hero */}
                <button
                  type="button"
                  onClick={() => onEnterWorkbench()}
                  className="landing-btn inline-flex h-[48px] items-center gap-2 rounded-[9px] border border-[#2563EB] bg-[#2563EB] px-5 text-[15px] font-bold text-white shadow-[0_10px_24px_-10px_rgba(37,99,235,0.52)] hover:border-[#1D4ED8] hover:bg-[#1D4ED8]"
                >
                  <span>进入工作台发起诊断</span>
                  <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                </button>

                <a
                  href="#value-manifesto"
                  className="landing-btn inline-flex h-[48px] items-center gap-1.5 rounded-[9px] border border-[#CBD5E1] bg-white/95 px-4 text-[15px] font-semibold text-[#0F172A] hover:border-[#94A3B8] hover:bg-white"
                >
                  <span>下滑了解核心能力</span>
                  <ArrowDown className="h-4 w-4 shrink-0 text-[#475569]" aria-hidden="true" />
                </a>
              </div>

              {/* Crisp 3-stat tabular hairline row */}
              <dl className="mt-7 grid grid-cols-3 gap-4 border-t border-[#CBD5E1] pt-4">
                <div>
                  <dt className="text-[13px] font-semibold text-[#526075]">逐环独立核对一致</dt>
                  <dd className="mono mt-1 text-[24px] font-extrabold tracking-[-0.02em] text-[#0F172A] tabular-nums">
                    100%
                  </dd>
                </div>
                <div>
                  <dt className="text-[13px] font-semibold text-[#526075]">多轮复算结果漂移</dt>
                  <dd className="mono mt-1 text-[24px] font-extrabold tracking-[-0.02em] text-[#0F172A] tabular-nums">
                    0
                  </dd>
                </div>
                <div>
                  <dt className="text-[13px] font-semibold text-[#526075]">依据到源码溯源</dt>
                  <dd className="mono mt-1 text-[24px] font-extrabold tracking-[-0.02em] text-[#0F172A] tabular-nums">
                    4 级
                  </dd>
                </div>
              </dl>
            </div>
          </div>
        </section>

        {/* BAND A · PRODUCT VALUE MANIFESTO (#FFFFFF · Airy editorial statement + 3 crisp value cards) */}
        <section
          id="value-manifesto"
          className="scroll-mt-[72px] border-b border-[#E2E8F0] bg-white py-24 sm:py-28"
        >
          <div className="mx-auto max-w-[1320px] px-6 sm:px-8 lg:px-10">
            <div className="max-w-4xl">
              <p className="text-[13px] font-bold tracking-[0.04em] text-[#1D4ED8]">
                为什么是 TunnelCrew
              </p>
              <h2 className="mt-3 text-[clamp(26px,3vw,38px)] font-extrabold leading-[1.24] tracking-[-0.02em] text-[#0F172A]">
                把几小时的规范翻查与人工复核，压缩成一次确定性的智能协同。
              </h2>
            </div>

            <div className="mt-12 grid grid-cols-1 gap-6 md:grid-cols-3">
              {VALUE_PILLARS.map((pillar) => (
                <article
                  key={pillar.title}
                  className="rounded-[16px] border border-[#E2E8F0] bg-[#F8FAFC] p-7 sm:p-8"
                >
                  <span className="mono inline-flex items-center rounded-full border border-[#BFDBFE] bg-[#EFF6FF] px-3 py-0.5 text-[13px] font-bold text-[#1D4ED8]">
                    {pillar.tag}
                  </span>
                  <h3 className="mt-5 text-[20px] font-extrabold tracking-[-0.015em] text-[#0F172A]">
                    {pillar.title}
                  </h3>
                  <p className="mt-2.5 text-[15px] leading-[1.65] text-[#475569]">
                    {pillar.summary}
                  </p>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* BAND B · HIGH-EFFICIENCY MULTI-AGENT COLLABORATION PIPELINE + LIVE SYNCED DIFF (#F5F7FA) */}
        <section
          id="agent-loop"
          className="scroll-mt-[72px] border-b border-[#E2E8F0] bg-[#F5F7FA] py-24 sm:py-28"
        >
          <div className="mx-auto max-w-[1320px] px-6 sm:px-8 lg:px-10">
            <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-end">
              <div className="max-w-[700px]">
                <p className="text-[13px] font-bold tracking-[0.04em] text-[#1D4ED8]">
                  多智能体高效协同
                </p>
                <h2 className="mt-2.5 text-[clamp(28px,3vw,40px)] font-extrabold leading-[1.2] tracking-[-0.02em] text-[#0F172A]">
                  四位专职智能体高速接力，算错当场打回重写
                </h2>
                <p className="mt-3 text-[16px] leading-[1.65] text-[#475569]">
                  拒绝黑盒串聊与人工返工，各司其职、秒级交接、闭环纠偏。
                </p>
              </div>

              {/* Sleek compact Vision Dual-Engine input chip feeding into Step 01 */}
              <div className="inline-flex items-center gap-2.5 self-start rounded-full border border-[#E2E8F0] bg-white px-4 py-2 text-[13px] font-semibold text-[#0F172A] shadow-sm lg:self-auto">
                <ScanLine className="h-4 w-4 shrink-0 text-[#2563EB]" aria-hidden="true" />
                <span>前端双引擎入检：视觉理解 + 几何测宽并行</span>
              </div>
            </div>

            {/* Horizontal 4-Node Live Efficiency Pipeline */}
            <div className="mt-12 rounded-[16px] border border-[#E2E8F0] bg-white p-5 sm:p-7">
              {/* Top subtle animated progress/signal track */}
              <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
                <div className="inline-flex items-center gap-2.5">
                  <span
                    aria-hidden="true"
                    className={`h-2.5 w-2.5 rounded-full ${
                      activeRound.statusTone === 'red'
                        ? 'bg-[#DC2626]'
                        : activeRound.statusTone === 'amber'
                        ? 'bg-[#D97706]'
                        : 'bg-[#059669]'
                    }`}
                  />
                  <span className="mono text-[14px] font-bold text-[#0F172A]">
                    {activeRound.pipelineRibbon}
                  </span>
                </div>

                <span
                  className={`inline-flex items-center rounded-full border px-3 py-0.5 text-[13px] font-bold ${
                    activeRound.statusTone === 'red'
                      ? 'border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C]'
                      : activeRound.statusTone === 'amber'
                      ? 'border-[#FDE68A] bg-[#FFFBEB] text-[#92400E]'
                      : 'border-[#A7F3D0] bg-[#ECFDF5] text-[#047857]'
                  }`}
                >
                  {activeRound.pipelineRibbonBadge}
                </span>
              </div>

              {/* Animated hairline flow signal bar */}
              <div
                aria-hidden="true"
                className="pipeline-track mb-6 h-[2px] w-full rounded-full bg-[#E2E8F0]"
              >
                <div
                  className={`pipeline-track-pulse ${
                    activeRound.statusTone === 'red'
                      ? 'bg-[#DC2626]'
                      : activeRound.statusTone === 'amber'
                      ? 'bg-[#D97706]'
                      : 'bg-[#059669]'
                  }`}
                />
              </div>

              {/* 4 Horizontal Connected Nodes */}
              <ol className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {AGENT_STEPS.map((step, idx) => {
                  const { state, liveTag } = getPipelineNodeState(step.stepNumber, activeRound.id);
                  const cardTone =
                    state === 'active-red'
                      ? 'border-[#DC2626] bg-[#FEF2F2]/60 shadow-[0_8px_24px_-16px_rgba(220,38,38,0.45)]'
                      : state === 'active-amber'
                      ? 'border-[#D97706] bg-[#FFFBEB]/75 shadow-[0_8px_24px_-16px_rgba(217,119,6,0.4)]'
                      : state === 'active-green'
                      ? 'border-[#059669] bg-[#ECFDF5]/65 shadow-[0_8px_24px_-16px_rgba(5,150,105,0.38)]'
                      : state === 'done'
                      ? 'border-[#CBD5E1] bg-[#F8FAFC]'
                      : 'border-[#E2E8F0] bg-[#F8FAFC]/70';

                  const livePillTone =
                    state === 'active-red'
                      ? 'bg-[#DC2626] text-white'
                      : state === 'active-amber'
                      ? 'bg-[#B45309] text-white'
                      : state === 'active-green'
                      ? 'bg-[#047857] text-white'
                      : state === 'done'
                      ? 'bg-[#E2E8F0] text-[#0F172A]'
                      : 'bg-[#F1F5F9] text-[#526075]';

                  const StepIcon =
                    step.stepNumber === '01'
                      ? Sparkles
                      : step.stepNumber === '02'
                      ? Cpu
                      : step.stepNumber === '03'
                      ? RotateCcw
                      : FileCheck2;

                  return (
                    <li key={step.stepNumber} className="relative flex items-stretch">
                      <div
                        className={`flex w-full flex-col justify-between rounded-[12px] border p-5 transition-colors duration-200 ${cardTone}`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-2">
                            <span className="inline-flex h-8 w-8 items-center justify-center rounded-[8px] border border-[#E2E8F0] bg-white text-[#0F172A]">
                              <StepIcon className="h-4 w-4" aria-hidden="true" />
                            </span>
                            <span className="mono text-[13px] font-extrabold text-[#1D4ED8] tabular-nums">
                              {step.stepNumber}
                            </span>
                          </span>
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-[13px] font-bold ${livePillTone}`}
                          >
                            {liveTag}
                          </span>
                        </div>

                        <div className="mt-4">
                          <h3 className="text-[16px] font-extrabold text-[#0F172A]">
                            {step.roleTitle}
                          </h3>
                          <p className="mt-1 text-[14px] font-medium text-[#475569]">
                            {step.tagline}
                          </p>
                        </div>

                        <div className="mt-4 border-t border-[#E2E8F0]/80 pt-3">
                          <span className="text-[13px] font-semibold text-[#526075]">
                            {step.efficiencyBadge}
                          </span>
                        </div>
                      </div>

                      {/* Desktop directional connector between cards */}
                      {idx < AGENT_STEPS.length - 1 && (
                        <span
                          aria-hidden="true"
                          className="pointer-events-none absolute -right-3 top-1/2 z-10 hidden h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full border border-[#CBD5E1] bg-white text-[#475569] shadow-sm lg:inline-flex"
                        >
                          <ArrowRight className="h-3.5 w-3.5" />
                        </span>
                      )}
                    </li>
                  );
                })}
              </ol>

              {/* Directly linked Interactive 3-Round Code Diff Theater */}
              <div className="mt-6 overflow-hidden rounded-[14px] border border-[#1E293B] bg-[#0F172A] text-[#F1F5F9]">
                <div className="flex flex-col justify-between gap-3 border-b border-white/10 px-5 py-4 md:flex-row md:items-center">
                  <div className="flex items-center gap-2.5 text-[14px] font-bold text-white">
                    <Code2 className="h-4 w-4 shrink-0 text-[#60A5FA]" aria-hidden="true" />
                    <span>calc_agent.py · 三轮自动纠偏实录</span>
                  </div>

                  {/* Unified refined pill tabs */}
                  <div
                    className="inline-flex flex-wrap gap-1 rounded-[10px] border border-white/15 bg-white/[0.06] p-1"
                    role="tablist"
                    aria-label="多智能体三轮纠错实录"
                  >
                    {REWRITE_ROUNDS.map((round, idx) => {
                      const active = round.id === activeRound.id;
                      return (
                        <button
                          key={round.id}
                          ref={(el) => {
                            roundTabRefs.current[idx] = el;
                          }}
                          type="button"
                          role="tab"
                          id={`rewrite-tab-${round.id}`}
                          aria-selected={active}
                          aria-controls={`rewrite-panel-${round.id}`}
                          tabIndex={active ? 0 : -1}
                          onClick={() => setSelectedRoundId(round.id)}
                          onKeyDown={(e) =>
                            handleRovingTabKeyDown(
                              e,
                              REWRITE_ROUNDS.map((r) => r.id),
                              idx,
                              setSelectedRoundId,
                              roundTabRefs
                            )
                          }
                          className={`landing-btn min-h-[36px] rounded-[8px] px-3.5 py-1 text-[13.5px] font-bold ${
                            active
                              ? 'bg-white text-[#0F172A] shadow-sm'
                              : 'text-[#CBD5E1] hover:bg-white/10 hover:text-white'
                          }`}
                        >
                          {round.tabLabel}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Active round panel with @keyframes .panel-swap */}
                <div
                  key={activeRound.id}
                  id={`rewrite-panel-${activeRound.id}`}
                  role="tabpanel"
                  aria-labelledby={`rewrite-tab-${activeRound.id}`}
                  className="panel-swap p-5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-[15.5px] font-bold text-white">{activeRound.headline}</h3>
                    <span
                      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[13px] font-semibold ${
                        activeRound.statusTone === 'red'
                          ? 'border-[#EF4444]/40 bg-[#EF4444]/15 text-[#FCA5A5]'
                          : activeRound.statusTone === 'amber'
                          ? 'border-[#F59E0B]/40 bg-[#F59E0B]/15 text-[#FCD34D]'
                          : 'border-[#10B981]/40 bg-[#10B981]/15 text-[#6EE7B7]'
                      }`}
                    >
                      {activeRound.statusLabel}
                    </span>
                  </div>

                  <div className="mono mt-4 overflow-x-auto rounded-[10px] border border-white/10 bg-[#090F1A] text-[13px] leading-[1.72]">
                    {activeRound.diffLines.map((line, i) => {
                      const rowBg =
                        line.type === 'remove'
                          ? 'bg-[#DC2626]/20 text-[#FECACA]'
                          : line.type === 'add'
                          ? 'bg-[#059669]/20 text-[#A7F3D0]'
                          : 'text-[#CBD5E1]';
                      const marker = line.type === 'remove' ? '-' : line.type === 'add' ? '+' : ' ';
                      return (
                        <div
                          key={`${activeRound.id}-${i}`}
                          className={`flex gap-3 px-4 py-1 ${rowBg}`}
                        >
                          <span className="w-6 shrink-0 select-none text-right text-[#94A3B8] tabular-nums">
                            {line.lineNo}
                          </span>
                          <span className="w-3 shrink-0 select-none font-bold">{marker}</span>
                          <code className="whitespace-pre">{line.code}</code>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* BAND C · REAL TUNNEL VISION GALLERY & DRAG SLIDER (#FFFFFF) */}
        <section
          id="vision-evidence"
          className="scroll-mt-[72px] border-b border-[#E2E8F0] bg-white py-24 sm:py-28"
        >
          <div className="mx-auto max-w-[1320px] px-6 sm:px-8 lg:px-10">
            <div className="flex flex-col justify-between gap-6 md:flex-row md:items-end">
              <div className="max-w-[700px]">
                <p className="text-[13px] font-bold tracking-[0.04em] text-[#1D4ED8]">
                  实拍病害与复核门禁
                </p>
                <h2 className="mt-2.5 text-[clamp(28px,3vw,40px)] font-extrabold leading-[1.2] tracking-[-0.02em] text-[#0F172A]">
                  真图实测，没有标尺绝不编造毫米
                </h2>
                <p className="mt-3 text-[16px] leading-[1.65] text-[#475569]">
                  拖动滑杆直看原图与几何测宽，无标尺或触红线自动交工程师签核。
                </p>
              </div>

              {/* Unified Segmented Filter Control (Reset button hidden when unfiltered) */}
              <div className="flex flex-wrap items-center gap-2">
                <div
                  className="inline-flex items-center rounded-[10px] border border-[#E2E8F0] bg-[#F1F5F9] p-1"
                  role="group"
                  aria-label="筛选实拍病害样本"
                >
                  {(
                    [
                      { id: 'all', label: `全部 (${VISION_CASES.length})` },
                      {
                        id: 'human',
                        label: `需人工确认 (${VISION_CASES.filter((c) => c.requiresHumanConfirm).length})`,
                      },
                      {
                        id: 'auto',
                        label: `自动通过 (${VISION_CASES.filter((c) => !c.requiresHumanConfirm).length})`,
                      },
                    ] as const
                  ).map((chip) => {
                    const active = visionFilter === chip.id;
                    return (
                      <button
                        key={chip.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => handleSelectVisionFilter(chip.id)}
                        className={`landing-btn min-h-[38px] rounded-[8px] px-3.5 py-1.5 text-[14px] font-bold tabular-nums ${
                          active
                            ? 'bg-[#0F172A] text-white shadow-sm'
                            : 'text-[#475569] hover:text-[#0F172A]'
                        }`}
                      >
                        {chip.label}
                      </button>
                    );
                  })}
                </div>

                {visionFilter !== 'all' && (
                  <button
                    type="button"
                    onClick={() => handleSelectVisionFilter('all')}
                    className="landing-btn inline-flex min-h-[42px] items-center gap-1.5 rounded-[8px] border border-[#CBD5E1] bg-white px-3.5 py-1.5 text-[14px] font-semibold text-[#0F172A] hover:bg-[#F8FAFC]"
                  >
                    <SlidersHorizontal className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>重置</span>
                  </button>
                )}
              </div>
            </div>

            <div className="mt-12 grid grid-cols-1 items-start gap-7 lg:grid-cols-12">
              {/* Left Unified Optical Comparison Card (7 cols) */}
              <div className="overflow-hidden rounded-[16px] border border-[#E2E8F0] bg-white lg:col-span-7">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E8F0] bg-white px-5 py-3.5">
                  <div className="flex items-center gap-2.5">
                    <span className="mono rounded-[6px] bg-[#EFF6FF] px-2 py-0.5 text-[13px] font-bold text-[#1D4ED8]">
                      {activeVision.code}
                    </span>
                    <span className="text-[15px] font-bold text-[#0F172A]">
                      {activeVision.title}
                    </span>
                  </div>
                  <span className="mono text-[13px] font-semibold text-[#526075] tabular-nums">
                    {activeVision.scaleText}
                  </span>
                </div>

                <BeforeAfterSlider
                  caseId={activeVision.id}
                  title={activeVision.title}
                  rawSrc={activeVision.rawSrc}
                  annotatedSrc={activeVision.annotatedSrc}
                  aspectRatio={VISION_ASPECT_RATIOS[activeVision.id] ?? '4/3'}
                />

                <div
                  key={activeVision.id}
                  className="panel-swap border-t border-[#E2E8F0] bg-white px-5 py-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-0.5 text-[13px] font-bold ${
                        activeVision.gateTone === 'red'
                          ? 'border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C]'
                          : activeVision.gateTone === 'amber'
                          ? 'border-[#FDE68A] bg-[#FFFBEB] text-[#92400E]'
                          : 'border-[#A7F3D0] bg-[#ECFDF5] text-[#047857]'
                      }`}
                    >
                      {activeVision.requiresHumanConfirm ? (
                        <ShieldAlert className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      ) : (
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      )}
                      <span>{activeVision.gateLabel}</span>
                    </span>
                    <span className="text-[13px] text-[#526075]">{activeVision.citationText}</span>
                  </div>
                  <p className="mt-2.5 text-[14.5px] leading-[1.6] text-[#475569]">
                    {activeVision.findingText}
                  </p>
                </div>
              </div>

              {/* Right Streamlined Sample List (5 cols) */}
              <div
                className="space-y-3 lg:col-span-5"
                role="listbox"
                aria-label="隧道病害实拍样例列表"
              >
                {filteredVisionCases.map((item) => {
                  const selected = item.id === activeVision.id;
                  const pillClass =
                    item.gateTone === 'red'
                      ? 'border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C]'
                      : item.gateTone === 'amber'
                      ? 'border-[#FDE68A] bg-[#FFFBEB] text-[#92400E]'
                      : item.annotatedSrc
                      ? 'border-[#BFDBFE] bg-[#EFF6FF] text-[#1D4ED8]'
                      : 'border-[#A7F3D0] bg-[#ECFDF5] text-[#047857]';
                  const pillText = item.requiresHumanConfirm
                    ? item.gateTone === 'red'
                      ? '红线签核'
                      : '人工确认'
                    : item.annotatedSrc
                    ? '拖动对比'
                    : '自动通过';

                  return (
                    <button
                      key={item.id}
                      type="button"
                      role="option"
                      aria-selected={selected}
                      onClick={() => setSelectedVisionId(item.id)}
                      className={`landing-btn flex w-full items-center gap-4 rounded-[14px] border p-3.5 text-left ${
                        selected
                          ? 'border-[#0F172A] bg-[#F8FAFC] shadow-sm'
                          : 'border-[#E2E8F0] bg-white hover:border-[#94A3B8] hover:bg-[#F8FAFC]/60'
                      }`}
                    >
                      <img
                        src={item.rawSrc}
                        alt=""
                        loading="lazy"
                        decoding="async"
                        className="h-14 w-16 shrink-0 rounded-[9px] border border-[#E2E8F0] bg-[#0F172A] object-cover"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="mono text-[13px] font-bold text-[#1D4ED8]">
                            {item.code} · {item.ringText}
                          </span>
                          <span
                            className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[13px] font-semibold ${pillClass}`}
                          >
                            {pillText}
                          </span>
                        </div>
                        <p className="mt-1 truncate text-[14.5px] font-bold text-[#0F172A]">
                          {item.title}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </section>

        {/* BAND D · THREE-SYSTEM PARALLEL EVALUATION + 4-LEVEL TRACEABILITY (#F5F7FA) */}
        <section
          id="truth-bench"
          className="scroll-mt-[72px] border-b border-[#E2E8F0] bg-[#F5F7FA] py-24 sm:py-28"
        >
          <div className="mx-auto max-w-[1320px] px-6 sm:px-8 lg:px-10">
            <div className="flex flex-col justify-between gap-6 md:flex-row md:items-end">
              <div className="max-w-[700px]">
                <p className="text-[13px] font-bold tracking-[0.04em] text-[#1D4ED8]">
                  三体系互证与穿透溯源
                </p>
                <h2 className="mt-2.5 text-[clamp(28px,3vw,40px)] font-extrabold leading-[1.2] tracking-[-0.02em] text-[#0F172A]">
                  三套体系同台印证，每个结论追到底
                </h2>
                <p className="mt-3 text-[16px] leading-[1.65] text-[#475569]">
                  国标守底线、TSI 看趋势、云-Copula 融合评估，四级证据一键穿透。
                </p>
              </div>

              {/* Unified Segmented Tab Control */}
              <div
                className="inline-flex flex-wrap items-center rounded-[10px] border border-[#E2E8F0] bg-[#F1F5F9] p-1"
                role="tablist"
                aria-label="切换三套并行评价体系"
              >
                {EVALUATION_SYSTEMS.map((sys, idx) => {
                  const active = sys.id === activeSystem.id;
                  return (
                    <button
                      key={sys.id}
                      ref={(el) => {
                        systemTabRefs.current[idx] = el;
                      }}
                      type="button"
                      role="tab"
                      id={`system-tab-${sys.id}`}
                      aria-selected={active}
                      aria-controls={`system-panel-${sys.id}`}
                      tabIndex={active ? 0 : -1}
                      onClick={() => setSelectedSystemId(sys.id)}
                      onKeyDown={(e) =>
                        handleRovingTabKeyDown(
                          e,
                          EVALUATION_SYSTEMS.map((s) => s.id),
                          idx,
                          setSelectedSystemId,
                          systemTabRefs
                        )
                      }
                      className={`landing-btn min-h-[38px] rounded-[8px] px-4 py-1.5 text-[14px] font-bold ${
                        active
                          ? 'bg-[#0F172A] text-white shadow-sm'
                          : 'text-[#475569] hover:text-[#0F172A]'
                      }`}
                    >
                      {sys.tabLabel}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Unified 2-Column Evaluation System Card (no redundant stat row) */}
            <div
              key={activeSystem.id}
              id={`system-panel-${activeSystem.id}`}
              role="tabpanel"
              aria-labelledby={`system-tab-${activeSystem.id}`}
              className="panel-swap mt-12 rounded-[16px] border border-[#E2E8F0] bg-white p-6 sm:p-8"
            >
              <div className="border-b border-[#E2E8F0] pb-5">
                <h3 className="text-[20px] font-extrabold text-[#0F172A]">{activeSystem.title}</h3>
                <p className="mt-1.5 text-[15px] text-[#475569]">{activeSystem.subtitle}</p>
              </div>

              <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12">
                {/* Left: 3 crisp single-line mechanisms with clause badge */}
                <div className="space-y-3 lg:col-span-7">
                  <p className="text-[13px] font-bold text-[#526075]">核心判定机制</p>
                  <ul className="space-y-2.5">
                    {activeSystem.mechanisms.map((mech) => (
                      <li
                        key={mech.name}
                        className="flex flex-wrap items-center justify-between gap-3 rounded-[12px] border border-[#E2E8F0]/80 bg-[#F8FAFC] px-4 py-3.5"
                      >
                        <span className="text-[14.5px] font-semibold text-[#0F172A]">
                          {mech.name}
                        </span>
                        <span className="mono shrink-0 rounded-full border border-[#BFDBFE] bg-[#EFF6FF] px-2.5 py-0.5 text-[13px] font-bold text-[#1D4ED8]">
                          {mech.clause}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>

                {/* Right: 2 visual Red-strike -> Green-check error-guardrail pills */}
                <div className="space-y-3 lg:col-span-5">
                  <p className="text-[13px] font-bold text-[#526075]">内置防错勘误护栏</p>
                  <ul className="space-y-3">
                    {activeSystem.guardrails.map((guard) => (
                      <li
                        key={guard.title}
                        className="rounded-[12px] border border-[#E2E8F0]/80 bg-[#F8FAFC] p-4"
                      >
                        <p className="text-[14px] font-bold text-[#0F172A]">{guard.title}</p>
                        <div className="mono mt-2 flex flex-wrap items-center gap-2 text-[13px] tabular-nums">
                          <span className="rounded-[6px] bg-[#FEF2F2] px-2 py-0.5 text-[#B91C1C] line-through">
                            {guard.wrongValue}
                          </span>
                          <span className="text-[#526075]">→</span>
                          <span className="rounded-[6px] bg-[#ECFDF5] px-2 py-0.5 font-bold text-[#047857]">
                            {guard.rightValue}
                          </span>
                        </div>
                        <p className="mt-2 text-[13px] text-[#475569]">{guard.reason}</p>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>

            {/* Sleek Compact 4-Level Traceability Bar */}
            <div className="mt-6 rounded-[16px] border border-[#E2E8F0] bg-white p-6 sm:p-7">
              <div className="flex flex-col justify-between gap-4 border-b border-[#E2E8F0] pb-5 md:flex-row md:items-center">
                <div className="flex items-center gap-2.5">
                  <Layers className="h-5 w-5 shrink-0 text-[#2563EB]" aria-hidden="true" />
                  <h3 className="text-[17px] font-extrabold text-[#0F172A]">
                    四级穿透溯源链路
                  </h3>
                </div>

                <div
                  className="inline-flex flex-wrap items-center rounded-[10px] border border-[#E2E8F0] bg-[#F1F5F9] p-1"
                  role="tablist"
                  aria-label="四级穿透溯源视图"
                >
                  {TRACE_LEVELS.map((level, idx) => {
                    const active = level.id === activeTrace.id;
                    return (
                      <button
                        key={level.id}
                        ref={(el) => {
                          traceTabRefs.current[idx] = el;
                        }}
                        type="button"
                        role="tab"
                        id={`trace-tab-${level.id}`}
                        aria-selected={active}
                        aria-controls={`trace-panel-${level.id}`}
                        tabIndex={active ? 0 : -1}
                        onClick={() => setSelectedTraceId(level.id)}
                        onKeyDown={(e) =>
                          handleRovingTabKeyDown(
                            e,
                            TRACE_LEVELS.map((t) => t.id),
                            idx,
                            setSelectedTraceId,
                            traceTabRefs
                          )
                        }
                        className={`landing-btn min-h-[36px] rounded-[8px] px-3.5 py-1 text-[13.5px] font-bold ${
                          active
                            ? 'bg-[#0F172A] text-white shadow-sm'
                            : 'text-[#475569] hover:text-[#0F172A]'
                        }`}
                      >
                        {level.tabLabel}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div
                key={activeTrace.id}
                id={`trace-panel-${activeTrace.id}`}
                role="tabpanel"
                aria-labelledby={`trace-tab-${activeTrace.id}`}
                className="panel-swap mt-5 grid grid-cols-1 items-center gap-6 lg:grid-cols-12"
              >
                <div className="lg:col-span-5">
                  <span className="inline-flex rounded-full border border-[#BFDBFE] bg-[#EFF6FF] px-2.5 py-0.5 text-[13px] font-bold text-[#1D4ED8]">
                    {activeTrace.badge}
                  </span>
                  <h4 className="mt-2.5 text-[17px] font-extrabold text-[#0F172A]">
                    {activeTrace.title}
                  </h4>
                  <p className="mt-1.5 text-[14.5px] leading-relaxed text-[#475569]">
                    {activeTrace.summary}
                  </p>
                </div>

                <div className="mono rounded-[12px] border border-[#1E293B] bg-[#0F172A] p-4 text-[13px] leading-[1.75] text-[#E2E8F0] lg:col-span-7">
                  {activeTrace.contentLines.map((line) => (
                    <div key={line} className="break-words">
                      {line}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* BAND E · ACADEMIC CONTRAST (DISASTELLER) + INSPIRING CLOSING CTA (#FFFFFF) */}
        <section id="contrast-ledger" className="scroll-mt-[72px] bg-white py-24 sm:py-28">
          <div className="mx-auto max-w-[1320px] px-6 sm:px-8 lg:px-10">
            <div className="max-w-[700px]">
              <p className="text-[13px] font-bold tracking-[0.04em] text-[#1D4ED8]">
                Nature Communications 2026 · DisasTeller 实测对照
              </p>
              <h2 className="mt-2.5 text-[clamp(28px,3vw,40px)] font-extrabold leading-[1.2] tracking-[-0.02em] text-[#0F172A]">
                为什么它敢在真实地铁工程里签发报告？
              </h2>
              <p className="mt-3 text-[16px] leading-[1.65] text-[#475569]">
                直面自由多智能体的 5 项工程硬伤，用确定性底座逐一兜底。
              </p>
            </div>

            {/* Desktop Spacious 5-Row Comparison Table */}
            <div className="mt-12 hidden overflow-hidden rounded-[16px] border border-[#E2E8F0] bg-white md:block">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[13px] font-bold text-[#475569]">
                    <th scope="col" className="w-[16%] px-6 py-4">
                      工程维度
                    </th>
                    <th scope="col" className="w-[40%] px-6 py-4">
                      自由对话多智能体短板
                    </th>
                    <th scope="col" className="w-[44%] px-6 py-4 text-[#1D4ED8]">
                      TunnelCrew 确定性底座方案
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0] text-[14.5px]">
                  {CONTRAST_ROWS.map((row) => (
                    <tr key={row.dimension} className="align-middle">
                      <th scope="row" className="px-6 py-5 font-extrabold text-[#0F172A]">
                        {row.dimension}
                      </th>
                      <td className="px-6 py-5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-[#475569]">{row.freeAgentIssue}</span>
                          <span className="mono rounded-[6px] bg-[#F1F5F9] px-2 py-0.5 text-[13px] font-semibold text-[#526075] tabular-nums">
                            {row.freeAgentMetric}
                          </span>
                        </div>
                      </td>
                      <td className="bg-[#FAFBFD] px-6 py-5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-semibold text-[#0F172A]">
                            {row.tunnelCrewSolution}
                          </span>
                          <span className="mono shrink-0 rounded-full border border-[#BFDBFE] bg-[#EFF6FF] px-2.5 py-0.5 text-[13px] font-bold text-[#1D4ED8] tabular-nums">
                            {row.tunnelCrewMetric}
                          </span>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile Stacked Comparison Cards */}
            <div className="mt-10 space-y-4 md:hidden">
              {CONTRAST_ROWS.map((row) => (
                <article
                  key={row.dimension}
                  className="rounded-[16px] border border-[#E2E8F0] bg-white p-5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-[16px] font-extrabold text-[#0F172A]">{row.dimension}</h3>
                    <span className="mono rounded-full border border-[#BFDBFE] bg-[#EFF6FF] px-2.5 py-0.5 text-[13px] font-bold text-[#1D4ED8]">
                      {row.tunnelCrewMetric}
                    </span>
                  </div>
                  <p className="mt-3 text-[14px] text-[#526075]">
                    自由协作：{row.freeAgentIssue}（{row.freeAgentMetric}）
                  </p>
                  <p className="mt-2 text-[14.5px] font-semibold text-[#0F172A]">
                    TunnelCrew：{row.tunnelCrewSolution}
                  </p>
                </article>
              ))}
            </div>
          </div>
        </section>
      </main>

      {/* Clean Minimal Footer aligned to uniform 1320px container */}
      <footer className="border-t border-[#E2E8F0] bg-[#F5F7FA] py-8 text-[13px] text-[#526075]">
        <div className="mx-auto flex max-w-[1320px] flex-col justify-between gap-4 px-6 sm:flex-row sm:items-center sm:px-8 lg:px-10">
          <div>
            <p className="font-bold text-[#0F172A]">
              TunnelCrew · 盾构隧道确定性多智能体健康诊断平台
            </p>
            <p className="mt-1">
              支持评价体系：T/CECS 788-2020、TSI（Li et al., TUST 2017）、云-Copula-证据理论
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-6">
            <a
              href="#hero-top"
              className="inline-flex min-h-[38px] items-center font-medium text-[#475569] hover:text-[#0F172A]"
            >
              返回顶部
            </a>
            <button
              type="button"
              onClick={() => onEnterWorkbench()}
              className="inline-flex min-h-[38px] items-center font-bold text-[#1D4ED8] hover:text-[#1E40AF]"
            >
              进入工作台
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
};
