import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  CheckCircle2,
  CircleDot,
  Code2,
  Eye,
  FileCheck2,
  FileText,
  Layers,
  Menu,
  Scale,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { HeroTunnel3D } from './components/HeroTunnel3D';
import { RevealSection } from './components/RevealSection';
import { VerificationDialog } from './components/VerificationDialog';
import {
  AGENT_STEPS,
  BENCHMARK_CASES,
  CONTRAST_ROWS,
  HERO_PRESETS,
  REWRITE_ROUNDS,
  TRACE_LEVELS,
  VISION_CASES,
  type BenchmarkCase,
  type HeroPreset,
  type RewriteRoundItem,
  type TraceLevelItem,
  type VisionCaseItem,
} from './data/evidenceData';

type VisionFilter = 'all' | 'human' | 'auto';

const NAV_LINKS = [
  { href: '#contrast-ledger', label: '痛点对照' },
  { href: '#agent-loop', label: '多智能体闭环' },
  { href: '#vision-evidence', label: '实拍影像与门禁' },
  { href: '#truth-bench', label: '三体系真值' },
] as const;

function getGradeBadgeClass(level: 1 | 2 | 3 | 4 | 5): string {
  switch (level) {
    case 1:
      return 'border-[#A7F3D0] bg-[#ECFDF5] text-[#047857]';
    case 2:
      return 'border-[#BAE6FD] bg-[#F0F9FF] text-[#0369A1]';
    case 3:
      return 'border-[#FDE68A] bg-[#FFFBEB] text-[#92400E]';
    case 4:
      return 'border-[#FED7AA] bg-[#FFF7ED] text-[#C2410C]';
    case 5:
      return 'border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C]';
  }
}

export const App: React.FC = () => {
  const progressBarRef = useRef<HTMLDivElement | null>(null);

  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [heroPreset, setHeroPreset] = useState<HeroPreset>(HERO_PRESETS[0]);
  const [heroResetNonce, setHeroResetNonce] = useState<number>(0);

  const [selectedRoundId, setSelectedRoundId] = useState<RewriteRoundItem['id']>('round1');
  const activeRound = useMemo(
    () => REWRITE_ROUNDS.find((r) => r.id === selectedRoundId) ?? REWRITE_ROUNDS[0],
    [selectedRoundId]
  );

  const [visionFilter, setVisionFilter] = useState<VisionFilter>('all');
  const [selectedVisionId, setSelectedVisionId] = useState<string>(VISION_CASES[0].id);
  const [showAnnotated, setShowAnnotated] = useState<boolean>(true);
  const [imageErrorMap, setImageErrorMap] = useState<Record<string, boolean>>({});

  const filteredVisionCases = useMemo(() => {
    if (visionFilter === 'human') return VISION_CASES.filter((c) => c.requiresHumanConfirm);
    if (visionFilter === 'auto') return VISION_CASES.filter((c) => !c.requiresHumanConfirm);
    return VISION_CASES;
  }, [visionFilter]);

  const activeVision: VisionCaseItem = useMemo(() => {
    const inFiltered = filteredVisionCases.find((c) => c.id === selectedVisionId);
    return inFiltered ?? filteredVisionCases[0] ?? VISION_CASES[0];
  }, [filteredVisionCases, selectedVisionId]);

  const activeVisionSrc =
    showAnnotated && activeVision.annotatedSrc ? activeVision.annotatedSrc : activeVision.rawSrc;

  const [selectedCaseId, setSelectedCaseId] = useState<BenchmarkCase['id']>('case81');
  const activeBenchmark = useMemo(
    () => BENCHMARK_CASES.find((c) => c.id === selectedCaseId) ?? BENCHMARK_CASES[0],
    [selectedCaseId]
  );

  const [selectedTraceId, setSelectedTraceId] = useState<TraceLevelItem['id']>('formula');
  const activeTrace = useMemo(
    () => TRACE_LEVELS.find((t) => t.id === selectedTraceId) ?? TRACE_LEVELS[0],
    [selectedTraceId]
  );

  const [dialogOpen, setDialogOpen] = useState(false);

  // Fallback for browsers without CSS scroll-driven animation-timeline support
  useEffect(() => {
    const bar = progressBarRef.current;
    if (!bar || typeof window === 'undefined') return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    if (typeof CSS !== 'undefined' && CSS.supports('animation-timeline', 'scroll()')) return;

    const onScroll = () => {
      const scrollable = document.documentElement.scrollHeight - window.innerHeight;
      const ratio = scrollable > 0 ? Math.min(1, Math.max(0, window.scrollY / scrollable)) : 0;
      bar.style.transform = `scaleX(${ratio})`;
    };

    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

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
      {/* Subtle grain layer per STANDARDS.md */}
      <div className="grain-overlay" aria-hidden="true" />

      {/* Native CSS Scroll-Driven Progress Bar */}
      <div id="scroll-progress-bar" ref={progressBarRef} aria-hidden="true" />

      {/* Top Navigation Bar (62px, unified with workbench) */}
      <header className="sticky top-0 z-50 border-b border-[#E2E8F0] bg-white">
        <div className="mx-auto flex h-[62px] max-w-[1220px] items-center justify-between gap-4 px-5 sm:px-8">
          <a
            href="#hero-top"
            className="inline-flex min-h-[44px] items-center gap-2.5 text-[#0F172A] focus-visible:rounded-[8px]"
          >
            <span
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] bg-[#2563EB] text-white"
              aria-hidden="true"
            >
              <CircleDot className="h-[18px] w-[18px]" strokeWidth={2.2} />
            </span>
            <span className="text-[17px] font-bold tracking-tight">TunnelCrew</span>
          </a>

          <nav className="hidden items-center gap-7 md:flex" aria-label="页面主导航">
            {NAV_LINKS.map((item) => (
              <a
                key={item.href}
                href={item.href}
                className="inline-flex min-h-[40px] items-center text-[14.5px] font-semibold text-[#475569] transition-colors hover:text-[#0F172A]"
              >
                {item.label}
              </a>
            ))}
          </nav>

          <div className="flex items-center gap-2.5">
            <a
              href="/app/?preset=case1_cecs81"
              className="tc-btn inline-flex min-h-[44px] items-center gap-1.5 rounded-[8px] bg-[#2563EB] px-4 py-2 text-[14px] font-semibold text-white hover:bg-[#1D4ED8] sm:min-h-[40px]"
            >
              <span>进入工作台</span>
              <ArrowUpRight className="h-4 w-4 shrink-0" aria-hidden="true" />
            </a>

            <button
              type="button"
              onClick={() => setMobileNavOpen((prev) => !prev)}
              aria-expanded={mobileNavOpen}
              aria-controls="mobile-nav-drawer"
              aria-label={mobileNavOpen ? '收起页面导航' : '展开页面导航'}
              className="tc-btn inline-flex h-11 w-11 items-center justify-center rounded-[8px] border border-[#E2E8F0] bg-white text-[#0F172A] hover:bg-[#F8FAFC] md:hidden"
            >
              {mobileNavOpen ? (
                <X className="h-5 w-5" aria-hidden="true" />
              ) : (
                <Menu className="h-5 w-5" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>

        {/* Mobile navigation drawer */}
        <div
          id="mobile-nav-drawer"
          hidden={!mobileNavOpen}
          className="border-t border-[#E2E8F0] bg-white px-5 py-3 md:hidden"
        >
          <nav className="flex flex-col gap-1" aria-label="移动端页面导航">
            {NAV_LINKS.map((item) => (
              <a
                key={item.href}
                href={item.href}
                onClick={() => setMobileNavOpen(false)}
                className="flex min-h-[44px] items-center rounded-[8px] px-3 text-[15px] font-medium text-[#0F172A] hover:bg-[#F8FAFC]"
              >
                {item.label}
              </a>
            ))}
          </nav>
        </div>
      </header>

      <main>
        {/* SECTION 1 · HERO */}
        <section
          id="hero-top"
          className="scroll-mt-[72px] border-b border-[#E2E8F0] bg-[#F5F7FA] pb-14 pt-8 sm:pb-20 sm:pt-10"
        >
          <div className="mx-auto grid max-w-[1220px] grid-cols-1 items-start gap-8 px-5 sm:px-8 lg:grid-cols-12 lg:gap-10">
            {/* Left narrative & CTA column (5 cols) */}
            <div className="lg:col-span-5 lg:pt-1">
              <p className="inline-flex items-center gap-2 rounded-full border border-[#BFDBFE] bg-[#EFF6FF] px-3.5 py-1 text-[13px] font-semibold text-[#1D4ED8]">
                <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>城市轨道交通盾构隧道健康诊断平台</span>
              </p>

              <h1 className="mt-4 text-[clamp(30px,3.3vw,46px)] font-extrabold leading-[1.18] tracking-[-0.02em] text-[#0F172A]">
                让多智能体写计算，
                <br />
                让确定性底座管对错
              </h1>

              <p className="mt-4 text-[15.5px] leading-[1.7] text-[#475569]">
                面向地铁结构运维与科研核查的盾构隧道多智能体诊断工作台。4 个协作智能体（规划、编程、审查验算、报告）负责制定方案、编写带国标条款锚点的计算脚本与解释分歧；照片识别采用多模态视觉理解（可选配置视觉模型）与本地几何测宽双引擎，未配置视觉模型时自动以纯本地确定性算法运行；独立确定性程序负责逐环核对验算、拦截错判打回重写、锁定安全红线并导出脱机复算包。
              </p>

              <div className="mt-7 flex flex-wrap items-center gap-3">
                <a
                  href="/app/?preset=case1_cecs81"
                  className="tc-btn inline-flex min-h-[46px] items-center gap-2 rounded-[8px] bg-[#2563EB] px-5 py-2.5 text-[15px] font-semibold text-white hover:bg-[#1D4ED8]"
                >
                  <span>进入工作台体验 81 环</span>
                  <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                </a>
                <a
                  href="/app/"
                  className="tc-btn inline-flex min-h-[46px] items-center gap-2 rounded-[8px] border border-[#CBD5E1] bg-white px-5 py-2.5 text-[15px] font-semibold text-[#0F172A] hover:border-[#94A3B8] hover:bg-[#F8FAFC]"
                >
                  <span>上传现场实拍照片</span>
                </a>
              </div>

              {/* Verified hairline metric strip */}
              <dl className="mt-8 grid grid-cols-3 gap-3 border-t border-[#E2E8F0] pt-5 sm:gap-4">
                <div>
                  <dt className="text-[13px] text-[#526075]">81 环一致率</dt>
                  <dd className="mt-1 font-mono text-[22px] font-bold tracking-tight text-[#0F172A] tabular-nums sm:text-[26px]">
                    100%
                  </dd>
                </div>
                <div className="border-l border-[#E2E8F0] pl-3 sm:pl-4">
                  <dt className="text-[13px] text-[#526075]">3 轮复算偏差</dt>
                  <dd className="mt-1 font-mono text-[22px] font-bold tracking-tight text-[#0F172A] tabular-nums sm:text-[26px]">
                    0
                  </dd>
                </div>
                <div className="border-l border-[#E2E8F0] pl-3 sm:pl-4">
                  <dt className="text-[13px] text-[#526075]">582 环 TSI</dt>
                  <dd className="mt-1 font-mono text-[22px] font-bold tracking-tight text-[#0F172A] tabular-nums sm:text-[26px]">
                    3.97
                  </dd>
                </div>
              </dl>
            </div>

            {/* Right dominant optical stage (7 cols) */}
            <div className="lg:col-span-7">
              <HeroTunnel3D
                activePreset={heroPreset}
                resetNonce={heroResetNonce}
                onSelectPreset={setHeroPreset}
                onResetView={() => {
                  setHeroPreset(HERO_PRESETS[0]);
                  setHeroResetNonce((n) => n + 1);
                }}
              />
            </div>
          </div>
        </section>

        {/* SECTION 2 · CONTRAST LEDGER (builds · #FFFFFF · Dense structured ledger table) */}
        <RevealSection
          id="contrast-ledger"
          className="border-b border-[#E2E8F0] bg-[#FFFFFF] py-20 sm:py-24"
        >
          <div className="mx-auto max-w-[1220px] px-5 sm:px-8">
            <div className="max-w-[760px]">
              <h2 className="text-[clamp(24px,2.6vw,34px)] font-bold leading-[1.25] tracking-[-0.015em] text-[#0F172A]">
                为什么自由协作的多智能体，在真实地铁隧道工程里不敢直接签发报告？
              </h2>
              <p className="mt-3.5 text-[15px] leading-[1.7] text-[#475569]">
                2026 年发表于 Nature Communications 的土木多智能体框架 DisasTeller 证明了多角色协作的效率潜力，同时也如实暴露了自由对话式架构在工程定级中的 5 项硬伤。TunnelCrew 将这 5 项硬伤逐一拆解为可验证的确定性工程门禁，并以 T/CECS 788-2020 国标 81 环官方基准逐项实测核验。
              </p>
            </div>

            {/* Desktop table */}
            <div className="mt-10 hidden overflow-hidden rounded-[12px] border border-[#E2E8F0] md:block">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="border-b border-[#E2E8F0] bg-[#F5F7FA] text-[13px] font-semibold text-[#475569]">
                    <th scope="col" className="w-[15%] px-5 py-3.5">
                      工程核查维度
                    </th>
                    <th scope="col" className="w-[41%] px-5 py-3.5">
                      自由对话多智能体短板 (DisasTeller 实测)
                    </th>
                    <th scope="col" className="w-[44%] px-5 py-3.5 text-[#1D4ED8]">
                      TunnelCrew 确定性底座解法与实测结果
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0] bg-white text-[14px]">
                  {CONTRAST_ROWS.map((row) => (
                    <tr key={row.dimension} className="align-top">
                      <th scope="row" className="px-5 py-4 font-semibold text-[#0F172A]">
                        {row.dimension}
                      </th>
                      <td className="px-5 py-4">
                        <p className="font-medium text-[#334155]">{row.freeAgentIssue}</p>
                        <p className="mt-1.5 font-mono text-[13px] text-[#526075] tabular-nums">
                          {row.freeAgentEvidence}
                        </p>
                      </td>
                      <td className="bg-[#FAFBFD] px-5 py-4">
                        <p className="font-semibold text-[#0F172A]">{row.tunnelCrewSolution}</p>
                        <p className="mt-1.5 font-mono text-[13px] font-semibold text-[#1D4ED8] tabular-nums">
                          {row.tunnelCrewEvidence}
                        </p>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile stacked ledger */}
            <div className="mt-8 space-y-4 md:hidden">
              {CONTRAST_ROWS.map((row) => (
                <article
                  key={row.dimension}
                  className="rounded-[12px] border border-[#E2E8F0] bg-white p-4"
                >
                  <h3 className="text-[16px] font-bold text-[#0F172A]">{row.dimension}</h3>
                  <div className="mt-3 border-t border-[#E2E8F0] pt-3">
                    <p className="text-[13px] font-semibold text-[#526075]">自由协作短板</p>
                    <p className="mt-1 text-[14px] text-[#334155]">{row.freeAgentIssue}</p>
                    <p className="mt-1 font-mono text-[13px] text-[#526075] tabular-nums">
                      {row.freeAgentEvidence}
                    </p>
                  </div>
                  <div className="mt-3 rounded-[8px] border border-[#DBEAFE] bg-[#EFF6FF]/60 p-3">
                    <p className="text-[13px] font-semibold text-[#1D4ED8]">TunnelCrew 解法</p>
                    <p className="mt-1 text-[14px] font-semibold text-[#0F172A]">
                      {row.tunnelCrewSolution}
                    </p>
                    <p className="mt-1 font-mono text-[13px] font-semibold text-[#1D4ED8] tabular-nums">
                      {row.tunnelCrewEvidence}
                    </p>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </RevealSection>

        {/* SECTION 3 · NEGATIVE SPACE DOCTRINE (rests · #F5F7FA · Deliberately sparse W3 pause) */}
        <RevealSection
          id="split-doctrine"
          className="border-b border-[#E2E8F0] bg-[#F5F7FA] py-20 sm:py-28"
        >
          <div className="mx-auto max-w-[960px] px-5 sm:px-8">
            <h2 className="text-[clamp(22px,2.5vw,32px)] font-bold leading-[1.48] tracking-[-0.015em] text-[#0F172A]">
              大模型负责看图、制定方案、编写计算脚本与解释分歧；确定性底座负责安全门禁、受限运行、逐环验算与红线锁定。
            </h2>
            <div className="mt-10 grid grid-cols-1 gap-8 border-t border-[#CBD5E1] pt-8 sm:grid-cols-2">
              <div>
                <h3 className="text-[15px] font-bold text-[#0F172A]">概率型智能体的能力边界</h3>
                <p className="mt-2 text-[14px] leading-[1.7] text-[#475569]">
                  发挥视觉理解、规范解读、代码生成与多体系仲裁优势，但绝不让模型自行决定流程放行，更不允许口头修改验算数字。
                </p>
              </div>
              <div>
                <h3 className="text-[15px] font-bold text-[#1D4ED8]">确定性运行底座的铁律职责</h3>
                <p className="mt-2 text-[14px] leading-[1.7] text-[#475569]">
                  状态流转、安全隔离、独立基准核对、最多 3 轮自动终止、第 5.0.12 条红线强制升级与本地审计落盘，全部由确定性代码执行。
                </p>
              </div>
            </div>
          </div>
        </RevealSection>

        {/* SECTION 4 · MULTI-AGENT 4-STEP REWRITE THEATER (builds · #FFFFFF · Interactive Diff) */}
        <RevealSection
          id="agent-loop"
          className="border-b border-[#E2E8F0] bg-[#FFFFFF] py-20 sm:py-24"
        >
          <div className="mx-auto max-w-[1220px] px-5 sm:px-8">
            <div className="max-w-[740px]">
              <h2 className="text-[clamp(24px,2.6vw,34px)] font-bold leading-[1.25] tracking-[-0.015em] text-[#0F172A]">
                四步大白话分工，查出算错自动打回重写
              </h2>
              <p className="mt-3.5 text-[15px] leading-[1.7] text-[#475569]">
                不是把多智能体藏在黑盒日志里，而是把每一次分工、拦截与改码清清楚楚摆在台面上。4 个协作智能体（规划、编程、审查验算、报告）配合视觉理解与几何测宽双引擎（支持配置多模态视觉模型，未配置时自动以纯本地确定性算法运行）协同工作。下面展示国标 81 环实测中，系统如何捕获默认银行家舍入错误并在 3 轮内自主修正至零偏差。
              </p>
            </div>

            <div className="mt-10 grid grid-cols-1 items-start gap-8 lg:grid-cols-12">
              {/* Left 4-step plain-Chinese workflow + vision engine card (5 cols) */}
              <div className="lg:col-span-5">
              <ol className="space-y-4">
                {AGENT_STEPS.map((step) => (
                  <li
                    key={step.stepNumber}
                    className="rounded-[12px] border border-[#E2E8F0] bg-[#F8FAFC] p-4 sm:p-5"
                  >
                    <div className="flex items-baseline justify-between gap-3">
                      <div className="flex items-baseline gap-2.5">
                        <span className="font-mono text-[14px] font-bold text-[#2563EB] tabular-nums">
                          {step.stepNumber}
                        </span>
                        <h3 className="text-[16px] font-bold text-[#0F172A]">{step.plainTitle}</h3>
                      </div>
                      <span className="text-[13px] font-medium text-[#526075]">{step.roleTitle}</span>
                    </div>
                    <p className="mt-2 text-[14px] leading-relaxed text-[#475569]">
                      {step.responsibility}
                    </p>
                    <p className="mt-2.5 border-t border-[#E2E8F0] pt-2 text-[13px] font-medium text-[#0F172A]">
                      权限边界：{step.boundary}
                    </p>
                  </li>
                ))}
              </ol>

              {/* 视觉识别双引擎卡：与 4 个协作智能体卡保持统一冷白实线语言 */}
              <div className="mt-4 rounded-[12px] border border-[#E2E8F0] bg-[#F8FAFC] p-4 sm:p-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h3 className="text-[16px] font-bold text-[#0F172A]">识别照片并实测尺寸</h3>
                  <span className="rounded-full border border-[#BFDBFE] bg-[#EFF6FF] px-2.5 py-0.5 text-[13px] font-semibold text-[#1D4ED8]">
                    视觉+测宽双引擎
                  </span>
                </div>
                <p className="mt-2 text-[14px] leading-relaxed text-[#475569]">
                  支持多模态视觉模型辅助初判与本地几何分割测宽双引擎；未配置视觉模型时自动以纯本地确定性算法运行；低把握、无标尺或触及第 5.0.12 条红线的照片自动暂停流转，交由工程师人工确认。
                </p>
                <p className="mt-2.5 border-t border-[#E2E8F0] pt-2 text-[13px] font-medium text-[#0F172A]">
                  权限边界：只输出可复算的测量结果，缺比例尺时绝不编造毫米数值。
                </p>
              </div>
              </div>

              {/* Right interactive 3-round code rewrite diff theater (7 cols) */}
              <div className="overflow-hidden rounded-[14px] border border-[#243248] bg-[#131B29] text-[#F1F5F9] shadow-[0_18px_46px_-22px_rgba(14,23,38,0.45)] lg:col-span-7">
                <div className="border-b border-white/10 px-4 py-3.5 sm:px-5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2 text-[14px] font-semibold text-white">
                      <Code2 className="h-4 w-4 shrink-0 text-[#60A5FA]" aria-hidden="true" />
                      <span>真实改码追踪 · calc_agent.py</span>
                    </div>
                    <span className="font-mono text-[13px] text-[#94A3B8] tabular-nums">
                      {activeRound.consistency}
                    </span>
                  </div>

                  {/* Round selector tabs */}
                  <div
                    className="mt-3.5 flex flex-wrap gap-2"
                    role="tablist"
                    aria-label="多智能体三轮纠错实录"
                  >
                    {REWRITE_ROUNDS.map((round) => {
                      const active = round.id === activeRound.id;
                      return (
                        <button
                          key={round.id}
                          type="button"
                          role="tab"
                          aria-selected={active}
                          onClick={() => setSelectedRoundId(round.id)}
                          className={`tc-btn min-h-[38px] rounded-[8px] border px-3.5 py-1.5 text-[14px] font-medium ${
                            active
                              ? 'border-[#2563EB] bg-[#2563EB] text-white'
                              : 'border-white/15 bg-white/5 text-[#CBD5E1] hover:bg-white/10 hover:text-white'
                          }`}
                        >
                          {round.tabLabel}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Active round explanation + real code diff */}
                <div key={activeRound.id} className="panel-swap p-4 sm:p-5">
                  <div className="flex flex-wrap items-center gap-2.5">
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

                  <h3 className="mt-3 text-[16px] font-bold leading-snug text-white">
                    {activeRound.headline}
                  </h3>
                  <p className="mt-2 text-[14px] leading-relaxed text-[#CBD5E1]">
                    {activeRound.explanation}
                  </p>

                  <div className="mt-4 overflow-x-auto rounded-[10px] border border-white/10 bg-[#0B101A] font-mono text-[13px] leading-[1.7]">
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
                          className={`flex gap-3 px-3.5 py-1 ${rowBg}`}
                        >
                          <span className="w-6 shrink-0 select-none text-right text-[#8494A7] tabular-nums">
                            {line.lineNo}
                          </span>
                          <span className="w-3 shrink-0 select-none font-bold">{marker}</span>
                          <code className="whitespace-pre">{line.code}</code>
                        </div>
                      );
                    })}
                  </div>

                  <p className="mt-4 text-[13px] text-[#94A3B8]">
                    若连续 3 轮仍未通过独立验算，底座将强制终止并生成失败诊断清单，绝不静默降级或捏造通过结论。
                  </p>
                </div>
              </div>
            </div>
          </div>
        </RevealSection>

        {/* SECTION 5 · REAL TUNNEL PHOTO EVIDENCE & HUMAN-IN-THE-LOOP GATE (builds · #F8FAFC) */}
        <RevealSection
          id="vision-evidence"
          className="border-b border-[#E2E8F0] bg-[#F8FAFC] py-20 sm:py-24"
        >
          <div className="mx-auto max-w-[1220px] px-5 sm:px-8">
            <div className="flex flex-col justify-between gap-5 md:flex-row md:items-end">
              <div className="max-w-[760px]">
                <h2 className="text-[clamp(24px,2.6vw,34px)] font-bold leading-[1.25] tracking-[-0.015em] text-[#0F172A]">
                  真实隧道病害实拍测量，无标尺绝不编造尺寸
                </h2>
                <p className="mt-3 text-[15px] leading-[1.7] text-[#475569]">
                  结合视觉理解与零训练 OpenCV 经典几何分割，裂缝平均交并比提升至 41.80%。遇到缺少物理标定比例尺、把握度偏低或命中第 5.0.12 条安全红线的照片，系统强制暂停并请工程师看大图确认。
                </p>
              </div>

              {/* Filter controls with honest idle reset state */}
              <div className="flex flex-wrap items-center gap-2">
                <div
                  className="inline-flex items-center rounded-[10px] border border-[#E2E8F0] bg-white p-1"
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
                        className={`tc-btn min-h-[38px] rounded-[8px] px-3 py-1.5 text-[14px] font-medium tabular-nums ${
                          active
                            ? 'bg-[#2563EB] text-white'
                            : 'text-[#475569] hover:bg-[#F5F7FA] hover:text-[#0F172A]'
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
                    className="tc-btn inline-flex min-h-[42px] items-center gap-1.5 rounded-[8px] border border-[#CBD5E1] bg-white px-3.5 py-1.5 text-[14px] font-medium text-[#0F172A] hover:bg-[#F5F7FA]"
                  >
                    <SlidersHorizontal className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>重置筛选</span>
                  </button>
                )}
              </div>
            </div>

            <div className="mt-9 grid grid-cols-1 items-start gap-7 lg:grid-cols-12">
              {/* Left large optical photo inspector (7 cols) */}
              <div className="overflow-hidden rounded-[14px] border border-[#243248] bg-[#131B29] text-[#F1F5F9] shadow-[0_18px_46px_-22px_rgba(14,23,38,0.4)] lg:col-span-7">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 px-4 py-3 sm:px-5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-[13px] font-bold text-[#93C5FD]">
                      {activeVision.code}
                    </span>
                    <span className="text-[14px] font-semibold text-white">
                      {activeVision.ringText}
                    </span>
                  </div>

                  {/* Toggle between Raw and OpenCV Annotated only when annotated photo exists */}
                  {activeVision.annotatedSrc ? (
                    <div
                      className="inline-flex rounded-[8px] border border-white/15 bg-white/5 p-0.5"
                      role="group"
                      aria-label="切换原始影像与测量标注"
                    >
                      <button
                        type="button"
                        aria-pressed={!showAnnotated}
                        onClick={() => setShowAnnotated(false)}
                        className={`tc-btn min-h-[44px] rounded-[6px] px-3 text-[13px] font-medium sm:min-h-[34px] ${
                          !showAnnotated
                            ? 'bg-[#2563EB] text-white'
                            : 'text-[#CBD5E1] hover:text-white'
                        }`}
                      >
                        原始实拍
                      </button>
                      <button
                        type="button"
                        aria-pressed={showAnnotated}
                        onClick={() => setShowAnnotated(true)}
                        className={`tc-btn min-h-[44px] rounded-[6px] px-3 text-[13px] font-medium sm:min-h-[34px] ${
                          showAnnotated
                            ? 'bg-[#2563EB] text-white'
                            : 'text-[#CBD5E1] hover:text-white'
                        }`}
                      >
                        测量标注
                      </button>
                    </div>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 text-[13px] text-[#94A3B8]">
                      <Eye className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>原始实拍对照图</span>
                    </span>
                  )}
                </div>

                {/* Real photo viewport with honest error fallback */}
                <div className="relative flex aspect-[16/10] w-full items-center justify-center bg-[#0B101A]">
                  {!imageErrorMap[activeVisionSrc] ? (
                    <img
                      src={activeVisionSrc}
                      alt={`${activeVision.title} ${showAnnotated && activeVision.annotatedSrc ? '测量标注图' : '原始实拍图'}`}
                      loading="lazy"
                      decoding="async"
                      onError={() =>
                        setImageErrorMap((prev) => ({ ...prev, [activeVisionSrc]: true }))
                      }
                      className="h-full w-full object-contain"
                    />
                  ) : (
                    <div className="flex flex-col items-center gap-2 px-6 text-center text-[#CBD5E1]">
                      <AlertTriangle className="h-6 w-6 text-[#F59E0B]" aria-hidden="true" />
                      <p className="text-[14px] font-semibold">实拍影像未能加载</p>
                      <p className="text-[13px] text-[#94A3B8]">
                        请确认本地服务已运行或静态资源目录完整。
                      </p>
                    </div>
                  )}
                </div>

                {/* Caption & gate decision */}
                <div key={activeVision.id} className="panel-swap border-t border-white/10 p-4 sm:p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-0.5 text-[13px] font-semibold ${
                        activeVision.gateTone === 'red'
                          ? 'border-[#EF4444]/40 bg-[#EF4444]/15 text-[#FCA5A5]'
                          : activeVision.gateTone === 'amber'
                          ? 'border-[#F59E0B]/40 bg-[#F59E0B]/15 text-[#FCD34D]'
                          : 'border-[#10B981]/40 bg-[#10B981]/15 text-[#6EE7B7]'
                      }`}
                    >
                      {activeVision.requiresHumanConfirm ? (
                        <ShieldAlert className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      ) : (
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      )}
                      <span>{activeVision.gateLabel}</span>
                    </span>
                    <span className="font-mono text-[13px] text-[#CBD5E1] tabular-nums">
                      {activeVision.scaleText}
                    </span>
                  </div>

                  <h3 className="mt-3 text-[16px] font-bold text-white">{activeVision.title}</h3>
                  <p className="mt-1.5 text-[14px] leading-relaxed text-[#CBD5E1]">
                    {activeVision.findingText}
                  </p>
                  <p className="mt-3 text-[13px] text-[#94A3B8]">{activeVision.citationText}</p>
                </div>
              </div>

              {/* Right clickable sample list (5 cols) */}
              <div className="space-y-3 lg:col-span-5" role="listbox" aria-label="隧道病害实拍样例列表">
                {filteredVisionCases.map((item) => {
                  const selected = item.id === activeVision.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      role="option"
                      aria-selected={selected}
                      onClick={() => setSelectedVisionId(item.id)}
                      className={`tc-btn flex w-full items-start gap-3.5 rounded-[12px] border p-3.5 text-left ${
                        selected
                          ? 'border-[#2563EB] bg-white shadow-[0_8px_24px_-16px_rgba(37,99,235,0.4)]'
                          : 'border-[#E2E8F0] bg-white/80 hover:border-[#94A3B8] hover:bg-white'
                      }`}
                    >
                      <img
                        src={item.rawSrc}
                        alt=""
                        loading="lazy"
                        decoding="async"
                        className="h-16 w-20 shrink-0 rounded-[8px] border border-[#E2E8F0] bg-[#131B29] object-cover"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center justify-between gap-1.5">
                          <span className="font-mono text-[13px] font-bold text-[#2563EB]">
                            {item.code} {item.ringText}
                          </span>
                          {item.requiresHumanConfirm && (
                            <span className="rounded-full border border-[#FED7AA] bg-[#FFF7ED] px-2 py-0.5 text-[13px] font-semibold text-[#C2410C]">
                              需确认
                            </span>
                          )}
                        </div>
                        <p className="mt-1 text-[14px] font-semibold text-[#0F172A]">{item.title}</p>
                        <p className="mt-0.5 text-[13px] text-[#526075]">{item.category}</p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </RevealSection>

        {/* SECTION 6 · DUAL GOLDEN BENCHMARK & 4-LEVEL TRACEABILITY (builds · #FFFFFF · Dense) */}
        <RevealSection
          id="truth-bench"
          className="border-b border-[#E2E8F0] bg-[#FFFFFF] py-20 sm:py-24"
        >
          <div className="mx-auto max-w-[1220px] px-5 sm:px-8">
            <div className="flex flex-col justify-between gap-5 md:flex-row md:items-end">
              <div className="max-w-[700px]">
                <h2 className="text-[clamp(24px,2.6vw,34px)] font-bold leading-[1.25] tracking-[-0.015em] text-[#0F172A]">
                  双黄金算例并行验算，每一项数字均可四级穿透溯源
                </h2>
                <p className="mt-3 text-[15px] leading-[1.7] text-[#475569]">
                  内置经过逐页核验的国标官方 81 环基准与上海地铁 582 环实测数据，完整纳入 T/CECS 788、TSI 与云-Copula 三套 5 级兼容体系，直接切换查看真实勘误与对策结论。
                </p>
              </div>

              {/* Dual case switcher (375px responsive grid, zero overflow) */}
              <div
                className="grid w-full grid-cols-1 gap-1 rounded-[10px] border border-[#E2E8F0] bg-[#F5F7FA] p-1 sm:inline-flex sm:w-auto sm:gap-0"
                role="tablist"
                aria-label="切换内置黄金算例"
              >
                {BENCHMARK_CASES.map((bc) => {
                  const active = bc.id === activeBenchmark.id;
                  return (
                    <button
                      key={bc.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setSelectedCaseId(bc.id)}
                      className={`tc-btn min-h-[44px] rounded-[8px] px-4 py-1.5 text-[14px] font-semibold sm:min-h-[40px] ${
                        active
                          ? 'bg-white text-[#2563EB] shadow-sm'
                          : 'text-[#475569] hover:text-[#0F172A]'
                      }`}
                    >
                      {bc.tabLabel}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Active benchmark readout (direct deep-link to workbench preset) */}
            <div key={activeBenchmark.id} className="panel-swap mt-8 border-t border-[#E2E8F0] pt-6">
              <div className="flex flex-col justify-between gap-3 pb-5 md:flex-row md:items-end">
                <div>
                  <h3 className="text-[19px] font-bold text-[#0F172A]">{activeBenchmark.title}</h3>
                  <p className="mt-1.5 text-[14px] text-[#475569]">{activeBenchmark.subtitle}</p>
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <p className="text-[13px] font-medium text-[#526075]">{activeBenchmark.sourceNote}</p>
                  <a
                    href={
                      activeBenchmark.id === 'case582'
                        ? '/app/?preset=case2_shanghai582'
                        : '/app/?preset=case1_cecs81'
                    }
                    className="tc-btn inline-flex min-h-[44px] items-center gap-1.5 rounded-[8px] border border-[#BFDBFE] bg-[#EFF6FF] px-3.5 py-1.5 text-[13.5px] font-semibold text-[#1D4ED8] hover:bg-[#DBEAFE] sm:min-h-[36px]"
                  >
                    <span>
                      {activeBenchmark.id === 'case582'
                        ? '在工作台打开 582 环成品'
                        : '在工作台打开 81 环成品'}
                    </span>
                    <ArrowUpRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                  </a>
                </div>
              </div>

              {/* 3 hairline-separated stats */}
              <dl className="mt-6 grid grid-cols-1 gap-5 sm:grid-cols-3">
                {activeBenchmark.headlineStats.map((stat) => (
                  <div
                    key={stat.label}
                    className="rounded-[10px] border border-[#E2E8F0] bg-white p-4"
                  >
                    <dt className="text-[13px] font-medium text-[#526075]">{stat.label}</dt>
                    <dd className="mt-1.5 font-mono text-[24px] font-bold text-[#0F172A] tabular-nums">
                      {stat.value}
                    </dd>
                    <p className="mt-1 text-[13px] text-[#475569]">{stat.detail}</p>
                  </div>
                ))}
              </dl>

              {/* Sections table + engineering corrections side by side */}
              <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12">
                <div className="overflow-hidden rounded-[10px] border border-[#E2E8F0] bg-white lg:col-span-7">
                  <div className="border-b border-[#E2E8F0] bg-[#F5F7FA] px-4 py-3 text-[13px] font-semibold text-[#475569]">
                    对策区段与体系判定明细
                  </div>
                  <div className="divide-y divide-[#E2E8F0]">
                    {activeBenchmark.sections.map((sec) => (
                      <div
                        key={sec.range}
                        className="flex flex-col gap-2 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-[14px] font-bold text-[#0F172A] tabular-nums">
                              {sec.range}
                            </span>
                            <span
                              className={`inline-flex rounded-full border px-2.5 py-0.5 text-[13px] font-semibold ${getGradeBadgeClass(
                                sec.gradeLevel
                              )}`}
                            >
                              {sec.grade}
                            </span>
                          </div>
                          <p className="mt-1 text-[14px] text-[#475569]">{sec.measure}</p>
                        </div>
                        <span className="shrink-0 font-mono text-[13px] text-[#526075]">
                          {sec.basis}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="overflow-hidden rounded-[10px] border border-[#E2E8F0] bg-white lg:col-span-5">
                  <div className="flex items-center gap-2 border-b border-[#E2E8F0] bg-[#F5F7FA] px-4 py-3 text-[13px] font-semibold text-[#475569]">
                    <Scale className="h-4 w-4 shrink-0 text-[#2563EB]" aria-hidden="true" />
                    <span>内置规范与论文勘误清单</span>
                  </div>
                  <ul className="divide-y divide-[#E2E8F0]">
                    {activeBenchmark.corrections.map((corr) => (
                      <li key={corr.title} className="px-4 py-3.5">
                        <p className="text-[14px] font-bold text-[#0F172A]">{corr.title}</p>
                        <div className="mt-1.5 flex flex-wrap items-center gap-2 font-mono text-[13px] tabular-nums">
                          <span className="rounded bg-[#FEF2F2] px-2 py-0.5 text-[#B91C1C] line-through">
                            {corr.wrongValue}
                          </span>
                          <span className="text-[#526075]">→</span>
                          <span className="rounded bg-[#ECFDF5] px-2 py-0.5 font-semibold text-[#047857]">
                            {corr.rightValue}
                          </span>
                        </div>
                        <p className="mt-1.5 text-[13px] leading-relaxed text-[#475569]">
                          {corr.reason}
                        </p>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>

            {/* 4-Level Traceability Interactive Strip */}
            <div className="mt-10 rounded-[14px] border border-[#E2E8F0] bg-white p-5 sm:p-6">
              <div className="flex flex-col justify-between gap-4 border-b border-[#E2E8F0] pb-4 md:flex-row md:items-center">
                <div className="flex items-center gap-2.5">
                  <Layers className="h-5 w-5 shrink-0 text-[#2563EB]" aria-hidden="true" />
                  <h3 className="text-[18px] font-bold text-[#0F172A]">
                    点击体验四级穿透溯源链路
                  </h3>
                </div>
                <div
                  className="flex flex-wrap gap-2"
                  role="tablist"
                  aria-label="四级穿透溯源视图"
                >
                  {TRACE_LEVELS.map((level) => {
                    const active = level.id === activeTrace.id;
                    return (
                      <button
                        key={level.id}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => setSelectedTraceId(level.id)}
                        className={`tc-btn min-h-[38px] rounded-[8px] border px-3.5 py-1.5 text-[14px] font-medium ${
                          active
                            ? 'border-[#2563EB] bg-[#2563EB] text-white'
                            : 'border-[#E2E8F0] bg-[#F8FAFC] text-[#475569] hover:border-[#94A3B8] hover:text-[#0F172A]'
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
                className="panel-swap mt-5 grid grid-cols-1 items-start gap-6 lg:grid-cols-12"
              >
                <div className="lg:col-span-5">
                  <span className="inline-flex rounded-full border border-[#BFDBFE] bg-[#EFF6FF] px-3 py-0.5 text-[13px] font-semibold text-[#1D4ED8]">
                    {activeTrace.badge}
                  </span>
                  <h4 className="mt-3 text-[17px] font-bold text-[#0F172A]">{activeTrace.title}</h4>
                  <p className="mt-2 text-[14px] leading-relaxed text-[#475569]">
                    {activeTrace.summary}
                  </p>
                </div>

                <div className="rounded-[10px] border border-[#243248] bg-[#131B29] p-4 font-mono text-[13px] leading-[1.75] text-[#E2E8F0] lg:col-span-7">
                  {activeTrace.contentLines.map((line) => (
                    <div key={line} className="break-words">
                      {line}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </RevealSection>

        {/* SECTION 7 · CALM LANDING CLOSE (lands · #F5F7FA · Steady, clear handoff into workbench) */}
        <RevealSection id="launch-close" className="bg-[#F5F7FA] py-20 sm:py-24">
          <div className="mx-auto max-w-[1220px] px-5 sm:px-8">
            <div className="tc-panel rounded-[16px] p-7 sm:p-10">
              <div className="grid grid-cols-1 items-center gap-8 lg:grid-cols-12">
                <div className="lg:col-span-7">
                  <h2 className="text-[clamp(24px,2.5vw,32px)] font-bold leading-[1.3] text-[#0F172A]">
                    三页极简工作台，
                    <br className="hidden sm:inline" />
                    开箱运行 81 环与 582 环实测诊断
                  </h2>
                  <p className="mt-3.5 text-[15px] leading-[1.7] text-[#475569]">
                    落地页之外，完整桌面工作台已按高频操作收束为三个清晰页面，所有实拍照片、三维点云、九段国标报告与脱机验证包均可在本地直接打开与断网回放。
                  </p>

                  <div className="mt-6 space-y-2.5 text-[14px] text-[#334155]">
                    <div className="flex items-start gap-2.5">
                      <FileCheck2 className="mt-0.5 h-4 w-4 shrink-0 text-[#2563EB]" aria-hidden="true" />
                      <span>
                        <strong className="text-[#0F172A]">工作台</strong>：全景三维激光点云、二维管片展开、大白话四步协作与宽画幅照片人工确认。
                      </span>
                    </div>
                    <div className="flex items-start gap-2.5">
                      <FileText className="mt-0.5 h-4 w-4 shrink-0 text-[#2563EB]" aria-hidden="true" />
                      <span>
                        <strong className="text-[#0F172A]">评估报告</strong>：九段式国标完整中文报告、三体系分歧对比、点击数字四级溯源与脱机复算包下载。
                      </span>
                    </div>
                    <div className="flex items-start gap-2.5">
                      <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#2563EB]" aria-hidden="true" />
                      <span>
                        <strong className="text-[#0F172A]">归档与工具</strong>：历史记录双运行比对、连续 3 轮一致性压测、查错演练、国标条款库与模型设置。
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex flex-col gap-3 lg:col-span-5 lg:items-end">
                  <a
                    href="/app/?preset=case1_cecs81"
                    className="tc-btn inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-[8px] bg-[#2563EB] px-6 py-3 text-[15px] font-semibold text-white hover:bg-[#1D4ED8] sm:w-auto lg:min-w-[240px]"
                  >
                    <span>进入工作台体验 81 环</span>
                    <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                  </a>
                  <button
                    type="button"
                    onClick={() => setDialogOpen(true)}
                    className="tc-btn inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-[8px] border border-[#CBD5E1] bg-white px-6 py-2.5 text-[15px] font-semibold text-[#0F172A] hover:border-[#94A3B8] hover:bg-[#F8FAFC] sm:w-auto lg:min-w-[240px]"
                  >
                    <span>查看脱机验证清单</span>
                  </button>
                  <a
                    href="/app/"
                    className="tc-btn inline-flex min-h-[44px] w-full items-center justify-center text-[14px] font-semibold text-[#2563EB] hover:underline sm:w-auto"
                  >
                    或直接上传自有现场照片独立评估
                  </a>
                </div>
              </div>
            </div>
          </div>
        </RevealSection>
      </main>

      {/* Clean minimal footer */}
      <footer className="border-t border-[#E2E8F0] bg-white py-8 text-[13px] text-[#526075]">
        <div className="mx-auto flex max-w-[1220px] flex-col justify-between gap-4 px-5 sm:flex-row sm:items-center sm:px-8">
          <div>
            <p className="font-semibold text-[#0F172A]">
              TunnelCrew · 盾构隧道多智能体健康诊断与三维数字孪生工作台
            </p>
            <p className="mt-1">
              内置评价规范：T/CECS 788-2020、TSI（Li et al., TUST 2017）、云-Copula-证据理论
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-5">
            <a href="#hero-top" className="inline-flex min-h-[44px] items-center hover:text-[#0F172A] sm:min-h-[36px]">
              返回顶部
            </a>
            <a href="/app/?preset=case1_cecs81" className="inline-flex min-h-[44px] items-center font-semibold text-[#2563EB] hover:text-[#1D4ED8] sm:min-h-[36px]">
              进入工作台
            </a>
          </div>
        </div>
      </footer>

      <VerificationDialog open={dialogOpen} onClose={() => setDialogOpen(false)} />
    </div>
  );
};
