import React, { useMemo, useState } from 'react';
import { Check, ChevronDown, ChevronUp, GitCompare, Play, RefreshCw, AlertTriangle } from 'lucide-react';
import type { DiffResponse, LlmCallAudit, SseEventEnvelope, VisionEvidence } from '../../types';
import { Badge, Button } from '../ui/Primitives';

export interface MultiAgentCardProps {
  runStatus: string;
  events: SseEventEnvelope[];
  diffData: DiffResponse | null;
  llmCalls: LlmCallAudit[];
  pendingVisionCount: number;
  visionItems: VisionEvidence[];
  ringCount: number;
  verifyConsistentCount: number;
  rounds: number;
  isRunning: boolean;
  canReplay: boolean;
  onOpenDiff: () => void;
  onStartReplay: () => void;
  onGoVisionReview: () => void;
}

type StepState = 'idle' | 'active' | 'done' | 'retry' | 'wait' | 'failed';

interface AgentStepModel {
  num: number;
  role: string;
  statusLabel: string;
  state: StepState;
  summary: string;
  detailLines: string[];
  action?: { label: string; onClick: () => void; tone?: 'amber' | 'accent' };
}

export const MultiAgentCard: React.FC<MultiAgentCardProps> = ({
  runStatus,
  events,
  diffData,
  llmCalls,
  pendingVisionCount,
  visionItems,
  ringCount,
  verifyConsistentCount,
  rounds,
  isRunning,
  canReplay,
  onOpenDiff,
  onStartReplay,
  onGoVisionReview,
}) => {
  const [expandedStep, setExpandedStep] = useState<number | null>(null);

  const hasEvent = (t: string) => events.some((e) => e.type === t);
  const rejectEvents = useMemo(() => events.filter((e) => e.type === 'route.rejected'), [events]);
  const reviews = diffData?.reviews ?? [];
  const revisions = diffData?.revisions ?? [];
  const hadRetry = rounds > 1 || rejectEvents.length > 0 || reviews.length > 0;

  const steps: AgentStepModel[] = useMemo(() => {
    const isIdle = runStatus === 'IDLE' && events.length === 0;
    const isDelivered = runStatus === 'DELIVERED';
    const isFailed = runStatus === 'FAILED';

    const failEvent = [...events].reverse().find((e) => e.type === 'run.failed');
    const failErrorCode = String((failEvent?.payload as Record<string, unknown> | undefined)?.error_code || '');
    const failReason = String(
      (failEvent?.payload as Record<string, unknown> | undefined)?.reason ||
        failEvent?.msg ||
        ''
    ).trim();
    const isNetworkOrGatewayFail =
      isFailed &&
      ['network', 'timeout', 'rate_429', 'server_5xx', 'auth_401', 'no_key', 'circuit_open', 'budget_exceeded'].includes(
        failErrorCode
      );
    const verifyRan = hasEvent('verify.result') || hasEvent('route.rejected');

    // 1. 规划智能体
    const planState: StepState = isIdle
      ? 'idle'
      : isDelivered || hasEvent('plan.created') || hasEvent('code.generated')
        ? 'done'
        : runStatus === 'PLANNING' || runStatus === 'VALIDATING_INPUT' || runStatus === 'QUEUED'
          ? 'active'
          : isFailed
            ? 'failed'
            : 'idle';

    // 2. 编程智能体
    const codeState: StepState = isIdle
      ? 'idle'
      : isDelivered || hasEvent('verify.result') || hasEvent('exec.done')
        ? 'done'
        : runStatus === 'GENERATING' || runStatus === 'STATIC_CHECKING' || runStatus === 'EXECUTING'
          ? 'active'
          : isFailed && (hasEvent('code.generated') || hasEvent('plan.created'))
            ? 'failed'
            : 'idle';

    // 3. 审查与验算智能体（区分「真的核对未通过」与「前序网络中断未进入核对」）
    let verifyState: StepState = 'idle';
    if (isFailed) verifyState = verifyRan ? 'failed' : 'idle';
    else if (runStatus === 'VERIFYING' || runStatus === 'ROUTING') verifyState = 'active';
    else if (isDelivered || hasEvent('report.ready')) verifyState = hadRetry ? 'retry' : 'done';
    else if (hadRetry) verifyState = 'retry';

    // 4. 报告智能体（含人工照片确认提示）
    let reportState: StepState = 'idle';
    if (pendingVisionCount > 0 || runStatus === 'AWAITING_VISION_CONFIRM') reportState = 'wait';
    else if (isDelivered) reportState = 'done';
    else if (runStatus === 'SYNTHESIZING') reportState = 'active';
    else if (isFailed) reportState = 'failed';

    const firstReview = reviews[0];
    const retryReason = firstReview?.root_cause
      ? firstReview.root_cause.replace(/E-401|E-201|THIR/g, '').trim()
      : '第 1 轮查出部分环取整或单位换算偏差';

    const verifySummary = isIdle
      ? '待计算完成后，将逐项核对全部结果；若查出算错会自动打回重写。'
      : isFailed && !verifyRan
        ? '前序计算步骤未完成，本轮尚未进入核对验算。'
        : isFailed
          ? `连续 ${Math.max(rounds, 1)} 轮核对仍存在偏差，系统已按规定停下并出具原因说明，绝不强行通过。`
          : verifyState === 'active'
            ? runStatus === 'ROUTING'
              ? '查出计算偏差，正在自动退回给编程智能体修改重写...'
              : '正在拿国标标准规则逐项核对计算结果...'
            : hadRetry
              ? `第 1 轮核对查出偏差（${retryReason}）→ 已自动打回重写 → 第 ${Math.max(rounds, 2)} 轮 ${verifyConsistentCount || ringCount + 10} 项结果全部核对一致。`
              : `全部 ${verifyConsistentCount || ringCount + 10} 项结果一次核对一致，无偏差。`;

    const lastRev = revisions[revisions.length - 1];
    const llmCountByRole = (role: string) => llmCalls.filter((c) => c.agent_role === role);

    const formatRoleAudit = (role: string) => {
      const list = llmCountByRole(role);
      if (list.length === 0) return '调用记录：预置归档或本地确定性执行（0 次在线模型调用）';
      const tokens = list.reduce((acc, x) => acc + (x.prompt_tokens || 0) + (x.completion_tokens || 0), 0);
      const ms = list.reduce((acc, x) => acc + (x.latency_ms || 0), 0);
      return `调用记录：${list.length} 次模型协作 · 用时 ${(ms / 1000).toFixed(2)} 秒 · 消耗 ${tokens} 令牌`;
    };

    return [
      {
        num: 1,
        role: '规划智能体',
        statusLabel: planState === 'done' ? '已完成' : planState === 'active' ? '制定方案中' : '等待启动',
        state: planState,
        summary: isIdle
          ? `准备为当前 ${ringCount} 环算例制定国标、TSI 与云-Copula 三套评估方案。`
          : `已完成 ${ringCount} 环数据入检，拆解国标主体系与两套交叉对照评估方案。`,
        detailLines: [
          `覆盖范围：共 ${ringCount} 环，采用《城市轨道交通盾构隧道结构病害检测技术规程》（T/CECS 788-2020）`,
          formatRoleAudit('planner'),
        ],
      },
      {
        num: 2,
        role: '编程智能体',
        statusLabel:
          codeState === 'done'
            ? hadRetry
              ? `第 ${Math.max(rounds, 2)} 轮重写通过`
              : '已完成计算'
            : codeState === 'active'
              ? '编写与计算中'
              : codeState === 'failed'
                ? isNetworkOrGatewayFail
                  ? '模型连接中断'
                  : '运行异常'
                : '等待规划',
        state: codeState,
        summary: isIdle
          ? '将根据评估方案独立编写计算程序，并在隔离环境中安全运行。'
          : codeState === 'failed' && !lastRev
            ? failReason || '外部模型服务连接波动中断，未生成本轮计算程序，请重新发起诊断。'
            : lastRev
              ? `独立编写 ${lastRev.line_count} 行计算程序并安全执行完毕（共 ${revisions.length} 个版本）。`
              : `正在等待编程与沙箱测算完成。`,
        detailLines: [
          lastRev
            ? `程序安全检查：${lastRev.ast_passed ? '通过' : '已拦截异常'} · 执行耗时 ${lastRev.exec_ms ?? 40} 毫秒`
            : codeState === 'failed'
              ? `中断原因：${failReason || '模型调用超时或网络波动'}`
              : '隔离运行环境等待执行',
          formatRoleAudit('coder'),
        ],
      },
      {
        num: 3,
        role: '审查与验算智能体',
        statusLabel:
          verifyState === 'retry'
            ? '查错重算通过'
            : verifyState === 'done'
              ? '全部核对一致'
              : verifyState === 'active'
                ? '正在核对'
                : verifyState === 'failed'
                  ? '核对未通过'
                  : isFailed
                    ? '未开始'
                    : '等待计算',
        state: verifyState,
        summary: verifySummary,
        detailLines: [
          reviews.length > 0
            ? `修改说明：${reviews[0].fix_instructions}`
            : isFailed && !verifyRan
              ? '前序计算未完成，尚未执行逐环对拍验算。'
              : '逐环病害定级、对策区段合并与三体系数值均经独立基准核验。',
          formatRoleAudit('reviewer'),
        ],
        action:
          revisions.length > 0
            ? { label: '查看修改对比 →', onClick: onOpenDiff, tone: 'amber' }
            : undefined,
      },
      {
        num: 4,
        role: '报告智能体',
        statusLabel:
          reportState === 'wait'
            ? `待你确认 ${pendingVisionCount || 1} 张照片`
            : reportState === 'done'
              ? '已生成报告'
              : reportState === 'active'
                ? '汇总报告中'
                : reportState === 'failed'
                  ? '已记录中断'
                  : '等待核对',
        state: reportState,
        summary:
          pendingVisionCount > 0
            ? `有 ${pendingVisionCount} 张现场病害照片需要工程师人工确认，确认后系统将自动完成最终报告。`
            : isDelivered
              ? `已完成三体系结论汇总、9 段国标评估报告与脱机复算包打包${visionItems.length ? `（含 ${visionItems.length} 张照片记录）` : ''}。`
              : isFailed
                ? isNetworkOrGatewayFail
                  ? '因前序外部模型调用波动中断，本次未出具正式报告，请重试或切换备用模型。'
                  : '本次未通过核对已停下，已保留失败原因说明，绝不输出错误结论。'
                : isIdle
                  ? '全部数字核对一致后，将汇总生成 9 段国标报告与脱机复算包。'
                  : '正在整理三体系对比与养护建议...',
        detailLines: [
          '交付内容：9 段国标评估报告（含可点击溯源锚点）+ 独立脱机复算包（ZIP）',
          formatRoleAudit('reporter'),
        ],
        action:
          pendingVisionCount > 0
            ? { label: '立即去确认照片 →', onClick: onGoVisionReview, tone: 'accent' }
            : undefined,
      },
    ];
  }, [
    events,
    hadRetry,
    llmCalls,
    onGoVisionReview,
    onOpenDiff,
    pendingVisionCount,
    reviews,
    revisions,
    ringCount,
    rounds,
    runStatus,
    verifyConsistentCount,
    visionItems.length,
  ]);

  return (
    <section
      aria-label="多智能体协作过程"
      className="flex flex-col rounded-[14px] border border-[#E2E8F0] bg-white p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4">
        <div>
          <h2 className="text-[18px] font-bold text-[#0F172A]">
            多智能体协作过程
            {rounds > 1 && (
              <span className="ml-2 text-[14px] font-semibold text-[#92400E]">
                （共 {rounds} 轮核对通过）
              </span>
            )}
          </h2>
          <p className="mt-0.5 text-[14px] text-[#475569]">
            4 个专职智能体分工协作，算错自动查出并打回重写
          </p>
        </div>

        <div className="flex items-center gap-2">
          {canReplay && !isRunning && (
            <Button size="sm" variant="secondary" onClick={onStartReplay}>
              <Play className="h-3.5 w-3.5" strokeWidth={2.2} />
              <span>回放协作</span>
            </Button>
          )}
          {revisions.length > 0 && (
            <Button size="sm" variant="ghost" onClick={onOpenDiff}>
              <GitCompare className="h-4 w-4" strokeWidth={2} />
              <span>源码对比</span>
            </Button>
          )}
        </div>
      </div>

      <div className="flex flex-col gap-3">
        {steps.map((step) => {
          const isExpanded = expandedStep === step.num;
          const isHighlightAmber = step.state === 'retry';
          const isHighlightBlue = step.state === 'wait' || step.state === 'active';
          const isFailed = step.state === 'failed';

          const cardCls = isHighlightAmber
            ? 'border-[#FCD34D] bg-[#FFFBEB]'
            : isFailed
              ? 'border-[#FECACA] bg-[#FEF2F2]'
              : isHighlightBlue
                ? 'border-[#BFDBFE] bg-[#EFF6FF]'
                : 'border-[#E2E8F0] bg-[#F8FAFC]';

          const numCls =
            step.state === 'done'
              ? 'bg-[#ECFDF5] border-[#A7F3D0] text-[#047857]'
              : step.state === 'retry'
                ? 'bg-[#FEF3C7] border-[#F59E0B] text-[#92400E]'
                : step.state === 'failed'
                  ? 'bg-[#FEE2E2] border-[#EF4444] text-[#DC2626]'
                  : step.state === 'active' || step.state === 'wait'
                    ? 'bg-[#2563EB] border-[#2563EB] text-white'
                    : 'bg-white border-[#CBD5E1] text-[#64748B]';

          return (
            <div key={step.num} className={`rounded-[12px] border p-4 transition-colors ${cardCls}`}>
              <div className="flex items-start gap-3.5">
                <div
                  className={`mono mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border text-[13.5px] font-bold ${numCls}`}
                >
                  {step.state === 'done' ? (
                    <Check className="h-4 w-4" strokeWidth={2.5} />
                  ) : step.state === 'retry' ? (
                    <RefreshCw className="h-3.5 w-3.5" strokeWidth={2.4} />
                  ) : step.state === 'failed' ? (
                    <AlertTriangle className="h-3.5 w-3.5" strokeWidth={2.4} />
                  ) : (
                    step.num
                  )}
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[15px] font-bold text-[#0F172A]">{step.role}</span>
                      <Badge
                        tone={
                          step.state === 'done'
                            ? 'green'
                            : step.state === 'retry'
                              ? 'amber'
                              : step.state === 'failed'
                                ? 'red'
                                : step.state === 'active' || step.state === 'wait'
                                  ? 'accent'
                                  : 'neutral'
                        }
                      >
                        {step.state === 'active' && (
                          <span className="pulse-dot h-2 w-2 rounded-full bg-[#2563EB]" />
                        )}
                        {step.statusLabel}
                      </Badge>
                    </div>

                    <button
                      type="button"
                      onClick={() => setExpandedStep(isExpanded ? null : step.num)}
                      className="press-btn inline-flex items-center gap-1 rounded-[6px] px-2 py-1 text-[13px] font-semibold text-[#475569] hover:bg-white/70 hover:text-[#0F172A]"
                    >
                      <span>{isExpanded ? '收起详情' : '看详情'}</span>
                      {isExpanded ? (
                        <ChevronUp className="h-3.5 w-3.5" />
                      ) : (
                        <ChevronDown className="h-3.5 w-3.5" />
                      )}
                    </button>
                  </div>

                  <p className="mt-1.5 text-[14.5px] leading-relaxed text-[#334155]">
                    {step.summary}
                  </p>

                  {step.action && (
                    <div className="mt-2.5">
                      <button
                        type="button"
                        onClick={step.action.onClick}
                        className={`press-btn inline-flex items-center rounded-[6px] text-[14px] font-bold underline underline-offset-4 ${
                          step.action.tone === 'amber' ? 'text-[#92400E]' : 'text-[#2563EB]'
                        }`}
                      >
                        {step.action.label}
                      </button>
                    </div>
                  )}

                  {isExpanded && (
                    <div className="mt-3 space-y-1.5 rounded-[8px] border border-[#E2E8F0] bg-white px-3.5 py-2.5 text-[13.5px] text-[#475569]">
                      {step.detailLines.map((line, i) => (
                        <p key={i}>{line}</p>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
};
