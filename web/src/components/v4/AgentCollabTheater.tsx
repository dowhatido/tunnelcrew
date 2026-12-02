import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronUp,
  GitCompare,
  Play,
  RefreshCw,
} from 'lucide-react';
import type {
  DiffResponse,
  EvalResultBundle,
  LlmCallAudit,
  ReplaySpeed,
  SseEventEnvelope,
  VisionEvidence,
} from '../../types';
import { sanitizeEngineeringText } from '../../utils/sanitizeText';
import { Button } from '../ui/Primitives';

export interface AgentCollabTheaterProps {
  activeRunId: string | null;
  runStatus: string;
  isRunning: boolean;
  isReplaying: boolean;
  replaySpeed: ReplaySpeed;
  rounds: number;
  ringCount: number;
  events: SseEventEnvelope[];
  resultBundle: EvalResultBundle | null;
  diffData: DiffResponse | null;
  llmCalls: LlmCallAudit[];
  verifyConsistentCount: number;
  pendingVisionItems: VisionEvidence[];
  onStartReplay: (speed?: ReplaySpeed) => void;
  onOpenDiff: () => void;
}

type NodeState = 'idle' | 'active' | 'done' | 'retry' | 'wait' | 'failed';
type ConnectorState = 'idle' | 'active' | 'done' | 'retry';

interface AgentNodeModel {
  num: 1 | 2 | 3 | 4;
  code: string;
  role: string;
  agentKey: 'planner' | 'coder' | 'reviewer' | 'reporter';
  state: NodeState;
  badge: string;
  summary: string;
  footerMeta: string;
  outputDetail: string;
  auditDetail: string;
  governanceDetail: string;
}

interface HandoffItem {
  key: string;
  round: number;
  t: number;
  direction: string;
  tone: 'neutral' | 'active' | 'done' | 'retry' | 'failed';
  text: string;
}

function formatSeconds(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0.0s';
  if (sec < 60) return `${sec.toFixed(1)}s`;
  const m = Math.floor(sec / 60);
  const s = (sec % 60).toFixed(0).padStart(2, '0');
  return `${m}m${s}s`;
}

function summarizeHandoffEvent(
  ev: SseEventEnvelope,
  ringCount: number,
  verifyConsistentCount: number
): HandoffItem | null {
  const round = Math.max(1, ev.round || 1);
  const t = typeof ev.t === 'number' && Number.isFinite(ev.t) ? ev.t : 0;
  const payload = (ev.payload ?? {}) as Record<string, unknown>;
  const safeMsg = ev.msg ? sanitizeEngineeringText(ev.msg) : '';

  switch (ev.type) {
    case 'input.validated':
      return {
        key: `${ev.seq}-input`,
        round,
        t,
        direction: '台账 → 规划',
        tone: 'active',
        text: `已完成 ${ringCount} 环台账格式与范围入检，移交规划智能体拆解计算方案`,
      };
    case 'plan.created':
      return {
        key: `${ev.seq}-plan`,
        round,
        t,
        direction: '规划 → 编程',
        tone: 'active',
        text: `已拆解国标 / TSI / 云-Copula 三体系算式与红线规则，下发编程智能体`,
      };
    case 'code.generated': {
      const lines = Number(payload.line_count ?? 0);
      return {
        key: `${ev.seq}-code`,
        round,
        t,
        direction: '编程 → 安全检查',
        tone: round > 1 ? 'retry' : 'active',
        text:
          lines > 0
            ? `第 ${round} 轮已生成 ${lines} 行隔离计算程序，送入语法与安全静态核查`
            : `第 ${round} 轮已生成独立计算程序，送入语法与安全静态核查`,
      };
    }
    case 'static.checked':
      return {
        key: `${ev.seq}-static`,
        round,
        t,
        direction: '编程智能体',
        tone: 'active',
        text: '隔离计算程序静态安全核查通过，进入隔离环境逐环计算',
      };
    case 'exec.done': {
      const ms = Number(payload.exec_ms ?? 0);
      return {
        key: `${ev.seq}-exec`,
        round,
        t,
        direction: '编程 → 审查',
        tone: 'active',
        text:
          ms > 0
            ? `第 ${round} 轮独立计算执行完毕（耗时 ${Math.round(ms)} ms），移交审查智能体逐环复核`
            : `第 ${round} 轮独立计算执行完毕，移交审查智能体逐环复核`,
      };
    }
    case 'verify.result': {
      const passed = payload.passed !== false;
      const consistent = Number(payload.consistent_count ?? verifyConsistentCount ?? ringCount);
      return {
        key: `${ev.seq}-verify`,
        round,
        t,
        direction: passed ? '审查 → 报告' : '审查验算',
        tone: passed ? 'done' : 'retry',
        text: passed
          ? `独立基准逐环核对一致（${consistent || ringCount} 项零偏差），放行签发报告`
          : safeMsg || `第 ${round} 轮独立基准复核检出边界偏差，准备定向打回重写`,
      };
    }
    case 'route.rejected':
      return {
        key: `${ev.seq}-reject`,
        round,
        t,
        direction: '审查 ↺ 编程',
        tone: 'retry',
        text:
          safeMsg ||
          `第 ${round} 轮检出边界判定偏差，已打回编程智能体定向修正并重算`,
      };
    case 'report.ready':
      return {
        key: `${ev.seq}-report`,
        round,
        t,
        direction: '报告智能体',
        tone: 'done',
        text: '已汇编国标诊断报告、四级条文源码溯源与脱机复算包',
      };
    case 'deliver.done':
      return {
        key: `${ev.seq}-deliver`,
        round,
        t,
        direction: '全链交付',
        tone: 'done',
        text: `全段 ${ringCount} 环零偏差协作交付完成，可查阅报告或回放过程`,
      };
    case 'run.failed':
      return {
        key: `${ev.seq}-failed`,
        round,
        t,
        direction: '安全拦截',
        tone: 'failed',
        text: safeMsg || '复核未通过，系统已主动拦截交付并保留过程审计',
      };
    default:
      return null;
  }
}

const FlowConnector: React.FC<{ state: ConnectorState }> = ({ state }) => {
  const isDone = state === 'done';
  const isActive = state === 'active';
  const isRetry = state === 'retry';
  const strokeColor = isDone
    ? '#059669'
    : isRetry
      ? '#D97706'
      : isActive
        ? '#2563EB'
        : '#CBD5E1';

  return (
    <div
      aria-hidden="true"
      className="hidden h-full items-center justify-center lg:flex"
    >
      <svg
        viewBox="0 0 44 24"
        className="h-6 w-[44px] overflow-visible"
        fill="none"
      >
        {/* 底层轨道线 */}
        <line
          x1="2"
          y1="12"
          x2="35"
          y2="12"
          stroke={isActive || isRetry ? '#DBEAFE' : strokeColor}
          strokeWidth={isDone ? 2 : 1.75}
          strokeLinecap="round"
        />

        {/* 动态流光脉冲（仅在活跃交接或纠错重算时激活） */}
        {(isActive || isRetry) && (
          <line
            x1="2"
            y1="12"
            x2="35"
            y2="12"
            stroke={strokeColor}
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeDasharray="7 5"
            className="tc-flow-dash"
          />
        )}

        {/* 末端定向箭头 */}
        <path
          d="M32 7.5 L39.5 12 L32 16.5"
          stroke={strokeColor}
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </div>
  );
};

export const AgentCollabTheater: React.FC<AgentCollabTheaterProps> = ({
  activeRunId,
  runStatus,
  isRunning,
  isReplaying,
  replaySpeed,
  rounds,
  ringCount,
  events,
  resultBundle,
  diffData,
  llmCalls,
  verifyConsistentCount,
  pendingVisionItems,
  onStartReplay,
  onOpenDiff,
}) => {
  const [selectedNodeNum, setSelectedNodeNum] = useState<1 | 2 | 3 | 4 | null>(null);
  const [timelineExpanded, setTimelineExpanded] = useState<boolean>(false);
  const [liveElapsedSec, setLiveElapsedSec] = useState<number>(0);

  // 运行或回放期间实时跳秒计时器（tabular-nums）
  useEffect(() => {
    if (!isRunning) {
      const lastT = events.length > 0 ? events[events.length - 1].t : 0;
      if (typeof lastT === 'number' && Number.isFinite(lastT) && lastT > 0) {
        setLiveElapsedSec(lastT);
      }
      return;
    }
    const baseT = events.length > 0 && Number.isFinite(events[events.length - 1].t)
      ? events[events.length - 1].t
      : 0;
    const startedAt = performance.now() - baseT * 1000;
    const timer = window.setInterval(() => {
      setLiveElapsedSec(Math.max(0, (performance.now() - startedAt) / 1000));
    }, 100);
    return () => window.clearInterval(timer);
  }, [isRunning, activeRunId, events.length]);

  const reviews = diffData?.reviews ?? [];
  const revisions = diffData?.revisions ?? [];
  const rejectEvents = useMemo(() => events.filter((e) => e.type === 'route.rejected'), [events]);
  const hadRetry = rounds > 1 || rejectEvents.length > 0 || reviews.length > 0;
  const hasRealDiff =
    revisions.length > 1 || revisions.some((r) => Boolean(r.diff_from_prev?.trim()));

  const isLiveRouting =
    isRunning &&
    (runStatus === 'ROUTING' ||
      (rejectEvents.length > 0 &&
        ['GENERATING', 'STATIC_CHECKING', 'EXECUTING', 'VERIFYING'].includes(runStatus)));

  const currentRound = useMemo(() => {
    if (events.length > 0) {
      const maxEvRound = Math.max(...events.map((e) => e.round || 1));
      return Math.max(rounds, maxEvRound, 1);
    }
    return Math.max(rounds, 1);
  }, [events, rounds]);

  const nodes = useMemo<AgentNodeModel[]>(() => {
    const hasEvent = (t: string) => events.some((e) => e.type === t);
    const isIdle = runStatus === 'IDLE' && events.length === 0;
    const isDelivered = runStatus === 'DELIVERED';
    const isFailed = runStatus === 'FAILED';
    const verifyRan = hasEvent('verify.result') || hasEvent('route.rejected');
    const lastRev = revisions[revisions.length - 1];
    const latestReview = reviews[reviews.length - 1];
    const retryCause = latestReview?.root_cause
      ? sanitizeEngineeringText(latestReview.root_cause)
      : '';
    const fixText = latestReview?.fix_instructions
      ? sanitizeEngineeringText(latestReview.fix_instructions)
      : '';

    const roleStats = (role: string) => {
      const list = llmCalls.filter((c) => c.agent_role === role);
      const count = list.length;
      const totalMs = list.reduce((sum, c) => sum + (c.latency_ms || 0), 0);
      // 优先展示成功调用或主供应商首调模型，避免末尾失败的回退模型覆盖主模型名称
      const succeeded = list.filter(
        (c) =>
          Boolean(c.model) &&
          ['ok', 'success', 'succeeded'].includes(String(c.status || '').toLowerCase())
      );
      const uniqueSuccessModels = Array.from(new Set(succeeded.map((c) => c.model)));
      const primaryModel = list.find((c) => Boolean(c.model))?.model || '';
      const model =
        uniqueSuccessModels.length > 0 ? uniqueSuccessModels.join(' / ') : primaryModel;
      return { count, totalMs, model };
    };

    const planStats = roleStats('planner');
    const codeStats = roleStats('coder');
    const reviewStats = roleStats('reviewer');
    const reportStats = roleStats('reporter');

    const planState: NodeState = isIdle
      ? 'idle'
      : isDelivered || hasEvent('plan.created') || hasEvent('code.generated')
        ? 'done'
        : ['PLANNING', 'VALIDATING_INPUT', 'QUEUED'].includes(runStatus)
          ? 'active'
          : isFailed
            ? 'failed'
            : 'idle';

    const codeState: NodeState = isIdle
      ? 'idle'
      : ['GENERATING', 'STATIC_CHECKING', 'EXECUTING'].includes(runStatus)
        ? 'active'
        : runStatus === 'ROUTING'
          ? 'retry'
          : isDelivered || hasEvent('verify.result') || hasEvent('exec.done')
            ? 'done'
            : isFailed && (hasEvent('code.generated') || hasEvent('plan.created'))
              ? 'failed'
              : 'idle';

    let verifyState: NodeState = 'idle';
    if (isFailed) verifyState = verifyRan ? 'failed' : 'idle';
    else if (runStatus === 'ROUTING') verifyState = 'retry';
    else if (runStatus === 'VERIFYING') verifyState = 'active';
    else if (isDelivered || hasEvent('report.ready')) verifyState = hadRetry ? 'retry' : 'done';
    else if (hadRetry) verifyState = 'retry';

    let reportState: NodeState = 'idle';
    if (pendingVisionItems.length > 0 || runStatus === 'AWAITING_VISION_CONFIRM') {
      reportState = 'wait';
    } else if (isDelivered) {
      reportState = 'done';
    } else if (runStatus === 'SYNTHESIZING') {
      reportState = 'active';
    } else if (isFailed) {
      reportState = 'failed';
    }

    const fmtAudit = (
      stats: { count: number; totalMs: number; model: string },
      fallback: string
    ) => {
      if (stats.count === 0) return fallback;
      const parts = [
        stats.model ? `模型 ${stats.model}` : null,
        `调用 ${stats.count} 次`,
        stats.totalMs > 0 ? `累计耗时 ${(stats.totalMs / 1000).toFixed(2)}s` : null,
      ].filter(Boolean);
      return parts.join(' · ');
    };

    return [
      {
        num: 1,
        code: '01',
        role: '规划智能体',
        agentKey: 'planner',
        state: planState,
        badge:
          planState === 'done'
            ? '已完成'
            : planState === 'active'
              ? '拆解中'
              : planState === 'failed'
                ? '已拦截'
                : '待命',
        summary: isIdle
          ? `制定 ${ringCount} 环三体系检测与计算方案`
          : `完成 ${ringCount} 环台账入检与国标 / TSI / 云-Copula 方案拆解`,
        footerMeta:
          planStats.count > 0
            ? `调用 ${planStats.count} 次${planStats.totalMs > 0 ? ` · ${(planStats.totalMs / 1000).toFixed(1)}s` : ''}`
            : `覆盖 ${ringCount} 环 · 三体系`,
        outputDetail: `入检全段 ${ringCount} 环检测数据，确定 T/CECS 788-2020 分级算式、5.0.12 安全红线清单与 TSI / 云-Copula 平行对照任务。`,
        auditDetail: fmtAudit(planStats, '已按固定规程模板完成方案编排（零模型漂移）'),
        governanceDetail: '输出结构化计算任务清单，锁定输入校验哈希与规程版本。',
      },
      {
        num: 2,
        code: '02',
        role: '编程智能体',
        agentKey: 'coder',
        state: codeState,
        badge:
          codeState === 'active'
            ? currentRound > 1
              ? `第 ${currentRound} 轮重写`
              : '编码执行'
            : codeState === 'retry'
              ? '准备重写'
              : codeState === 'done'
                ? hadRetry
                  ? `第 ${Math.max(rounds, 2)} 轮通过`
                  : '已完成'
                : codeState === 'failed'
                  ? '异常'
                  : '待命',
        summary: lastRev
          ? `独立编写 ${lastRev.line_count} 行计算程序并隔离运行（${revisions.length} 版）`
          : '根据方案编写独立计算程序并在隔离环境运行',
        footerMeta: lastRev
          ? `${lastRev.line_count} 行${lastRev.exec_ms != null ? ` · ${Math.round(lastRev.exec_ms)} ms` : ''}`
          : '隔离计算环境',
        outputDetail: lastRev
          ? `已生成第 ${lastRev.round} 版独立计算程序（${lastRev.line_count} 行），静态安全检查${lastRev.ast_passed ? '全部通过' : '已拦截'}${lastRev.exec_ms != null ? `，隔离环境执行耗时 ${Math.round(lastRev.exec_ms)} ms` : ''}。`
          : '等待规划方案下发后编写可执行工程计算脚本并在隔离环境中运行。',
        auditDetail: fmtAudit(
          codeStats,
          lastRev?.exec_ms != null
            ? `隔离环境独立运行 · 执行耗时 ${Math.round(lastRev.exec_ms)} ms`
            : '等待进入隔离计算环境'
        ),
        governanceDetail: hadRetry
          ? fixText || `收到审查智能体打回指令后，已按条款锚点定向重写边界计算逻辑并重算通过。`
          : '严禁修改固定国标常量与红线阈值，计算代码完整归档支持逐行对比。',
      },
      {
        num: 3,
        code: '03',
        role: '审查与验算',
        agentKey: 'reviewer',
        state: verifyState,
        badge:
          runStatus === 'ROUTING'
            ? '打回重写中'
            : verifyState === 'active'
              ? '逐环核对中'
              : verifyState === 'retry'
                ? '纠偏后一致'
                : verifyState === 'done'
                  ? '零偏差一致'
                  : verifyState === 'failed'
                    ? '未通过'
                    : '待命',
        summary: hadRetry
          ? rounds > 2
            ? `共经 ${rounds - 1} 次查错打回重写，第 ${rounds} 轮核对零偏差通过`
            : '第 1 轮核对检出计算偏差，已自动打回重写并复核一致'
          : isDelivered
            ? `${verifyConsistentCount || ringCount} 项指标与独立基准逐一核对一致`
            : '逐环对照独立国标基准核验，检出偏差自动打回',
        footerMeta: hadRetry
          ? `自动纠偏 ${Math.max(rounds - 1, 1)} 次 · 0 偏差`
          : isDelivered
            ? `${verifyConsistentCount || ringCount} 项核对一致`
            : '独立基准复核',
        outputDetail: isDelivered
          ? `全段 ${ringCount} 环单环定级、区段等级、安全红线及三体系交叉指标均通过独立基准程序 100% 核对一致。`
          : '独立运行确定性基准核验引擎，逐环比对单环综合等级与三体系关键数值。',
        auditDetail: fmtAudit(
          reviewStats,
          '确定性独立基准程序逐环比对（0 浮点与舍入容忍偏差）'
        ),
        governanceDetail:
          fixText ||
          retryCause ||
          '一旦检出任何 1 环定级或红线偏差，立即触发 03 ↺ 02 纠错闭环打回编程智能体重写。',
      },
      {
        num: 4,
        code: '04',
        role: '报告智能体',
        agentKey: 'reporter',
        state: reportState,
        badge:
          reportState === 'wait'
            ? `待确认 ${pendingVisionItems.length} 图`
            : reportState === 'done'
              ? '已签发'
              : reportState === 'active'
                ? '汇编中'
                : reportState === 'failed'
                  ? '已中断'
                  : '待命',
        summary:
          isDelivered
            ? '已签发国标报告、四级溯源与复算包'
            : '核对一致后签发国标报告与复算包',
        footerMeta: isDelivered ? '报告 + 溯源 + 脱机包' : '等待复核放行',
        outputDetail: isDelivered
          ? '已输出完整工程诊断报告、逐环四级条文源码溯源索引以及可离线独立验证的脱机复算压缩包。'
          : '仅在审查与验算节点确认零偏差放行后，才开始汇编正式报告与交付包。',
        auditDetail: fmtAudit(reportStats, '按结构化规程模板汇编交付物，数值全部绑定核验锚点'),
        governanceDetail: '每条结论均可一键定位至国标条款、计算源码行号与独立复核记录。',
      },
    ];
  }, [
    currentRound,
    events,
    hadRetry,
    llmCalls,
    pendingVisionItems.length,
    reviews,
    revisions,
    ringCount,
    rounds,
    runStatus,
    verifyConsistentCount,
  ]);

  // 3 条定向连线状态（01→02、02→03、03→04）
  const connectorStates = useMemo<[ConnectorState, ConnectorState, ConnectorState]>(() => {
    const [n1, n2, n3, n4] = nodes;
    const c12: ConnectorState =
      n2.state === 'active' || n2.state === 'retry'
        ? n2.state === 'retry'
          ? 'retry'
          : 'active'
        : n1.state === 'done' && (n2.state === 'done' || n3.state !== 'idle' || n4.state !== 'idle')
          ? 'done'
          : n1.state === 'active'
            ? 'active'
            : 'idle';

    const c23: ConnectorState =
      runStatus === 'ROUTING'
        ? 'retry'
        : n3.state === 'active'
          ? 'active'
          : n2.state === 'done' && (n3.state === 'done' || n3.state === 'retry')
            ? 'done'
            : n2.state === 'active'
              ? currentRound > 1
                ? 'retry'
                : 'active'
              : 'idle';

    const c34: ConnectorState =
      n4.state === 'active'
        ? 'active'
        : (n3.state === 'done' || n3.state === 'retry') && n4.state === 'done'
          ? 'done'
          : n3.state === 'active'
            ? 'active'
            : 'idle';

    return [c12, c23, c34];
  }, [currentRound, nodes, runStatus]);

  // 从真实 SSE events 提炼人话交接流
  const handoffItems = useMemo<HandoffItem[]>(() => {
    const list: HandoffItem[] = [];
    for (const ev of events) {
      const item = summarizeHandoffEvent(ev, ringCount, verifyConsistentCount);
      if (item) list.push(item);
    }
    if (list.length === 0 && resultBundle) {
      list.push(
        {
          key: 'synth-1',
          round: 1,
          t: 0.4,
          direction: '规划 → 编程',
          tone: 'done',
          text: `已完成 ${ringCount} 环台账入检，下发国标 / TSI / 云-Copula 三体系方案`,
        },
        {
          key: 'synth-2',
          round: Math.max(rounds, 1),
          t: 1.8,
          direction: '编程 → 审查',
          tone: 'done',
          text: revisions[revisions.length - 1]
            ? `${revisions[revisions.length - 1].line_count} 行隔离计算程序运行完毕，移交逐环复核`
            : '隔离计算程序运行完毕，移交审查智能体逐环复核',
        },
        {
          key: 'synth-3',
          round: Math.max(rounds, 1),
          t: 2.6,
          direction: '审查 → 报告',
          tone: 'done',
          text: hadRetry
            ? `自动纠偏 ${Math.max(rounds - 1, 1)} 次后逐环零偏差一致，已签发完整国标报告与脱机复算包`
            : `${verifyConsistentCount || ringCount} 项指标逐环核对一致，已签发完整国标报告与脱机复算包`,
        }
      );
    }
    return list;
  }, [events, hadRetry, resultBundle, revisions, ringCount, rounds, verifyConsistentCount]);

  const latestHandoff = handoffItems[handoffItems.length - 1] ?? null;
  const selectedNode = selectedNodeNum
    ? nodes.find((n) => n.num === selectedNodeNum) ?? null
    : null;

  // 顶部阶段状态胶囊
  const activeNode = nodes.find((n) => n.state === 'active' || n.state === 'retry');
  const stageStatusPill = useMemo(() => {
    if (runStatus === 'FAILED') {
      return {
        dotCls: 'bg-[#DC2626]',
        pillCls: 'border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C]',
        label: '复核未通过 · 已主动拦截交付',
      };
    }
    if (isLiveRouting) {
      return {
        dotCls: 'pulse-dot bg-[#D97706]',
        pillCls: 'border-[#FCD34D] bg-[#FFFBEB] text-[#92400E]',
        label: `第 ${currentRound} 轮 · 检出偏差打回重写 · ${formatSeconds(liveElapsedSec)}`,
      };
    }
    if (isRunning) {
      const roleText = activeNode ? `${activeNode.role}执行中` : isReplaying ? '回放演进中' : '协同计算中';
      return {
        dotCls: 'pulse-dot bg-[#2563EB]',
        pillCls: 'border-[#BFDBFE] bg-[#EFF6FF] text-[#1D4ED8]',
        label: `第 ${currentRound} 轮 · ${roleText} · ${formatSeconds(liveElapsedSec)}`,
      };
    }
    if (runStatus === 'DELIVERED') {
      return {
        dotCls: 'bg-[#059669]',
        pillCls: 'border-[#A7F3D0] bg-[#ECFDF5] text-[#047857]',
        label: hadRetry
          ? `经 ${Math.max(rounds - 1, 1)} 次自动纠偏 · 全链 4 节点零偏差交付`
          : '全链 4 节点协作交付完成 · 零偏差锁定',
      };
    }
    return {
      dotCls: 'bg-[#94A3B8]',
      pillCls: 'border-[#E2E8F0] bg-[#F8FAFC] text-[#475569]',
      label: '4 节点协同流水线就绪',
    };
  }, [activeNode, currentRound, hadRetry, isLiveRouting, isReplaying, isRunning, liveElapsedSec, rounds, runStatus]);

  return (
    <section
      aria-label="多智能体实时协作剧场"
      className="tc-enter-left rounded-[14px] border border-[#E2E8F0] bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)] sm:p-5"
    >
      {/* 1. 顶栏状态带 */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <h2 className="text-[16px] font-bold tracking-tight text-[#0F172A]">
            多智能体实时协作
          </h2>
          <span
            aria-live="polite"
            className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-[13px] font-semibold tabular-nums ${stageStatusPill.pillCls}`}
          >
            <span className={`h-2 w-2 shrink-0 rounded-full ${stageStatusPill.dotCls}`} aria-hidden="true" />
            <span>{stageStatusPill.label}</span>
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {activeRunId && resultBundle && !isRunning && (
            <Button size="sm" variant="secondary" onClick={() => onStartReplay(replaySpeed)}>
              <Play className="h-3.5 w-3.5" strokeWidth={2.2} />
              <span>回放协作</span>
            </Button>
          )}
          {revisions.length > 0 && (
            <Button size="sm" variant="ghost" onClick={onOpenDiff}>
              <GitCompare className="h-4 w-4" />
              <span>{hasRealDiff ? '源码对比' : '查看计算源码'}</span>
            </Button>
          )}
        </div>
      </div>

      {/* 2. 顶部 03 ↺ 02 纠错回环 SVG 弧线轨（桌面端 lg+ 跨节点 2 与节点 3 上方） */}
      <div className="relative mt-3 hidden h-[44px] w-full lg:block" aria-hidden="true">
        <svg
          viewBox="0 0 1200 44"
          preserveAspectRatio="none"
          className="h-full w-full overflow-visible"
          fill="none"
        >
          {/* 底层工程弧线：从节点 3（x=755）优雅拱回节点 2（x=445） */}
          <path
            d="M 755 41 C 742 10, 458 10, 445 41"
            stroke={isLiveRouting || hadRetry ? '#F59E0B' : '#CBD5E1'}
            strokeWidth={isLiveRouting ? 2.2 : hadRetry ? 1.8 : 1.35}
            strokeDasharray={isLiveRouting ? '7 5' : hadRetry ? 'none' : '5 5'}
            strokeOpacity={isLiveRouting ? 0.95 : hadRetry ? 0.78 : 0.72}
            className={isLiveRouting ? 'tc-flow-dash-reverse' : undefined}
          />
          {/* 节点 3 起点圆点 */}
          <circle
            cx="755"
            cy="41"
            r="3"
            fill={isLiveRouting || hadRetry ? '#D97706' : '#CBD5E1'}
          />
          {/* 节点 2 终点回环箭头 */}
          <path
            d="M 439 34 L 445 42 L 452 35"
            stroke={isLiveRouting || hadRetry ? '#D97706' : '#94A3B8'}
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>

        {/* 弧线正中央状态微标 */}
        <div className="pointer-events-none absolute inset-x-0 top-[2px] flex justify-center">
          {isLiveRouting ? (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#FCD34D] bg-[#FFFBEB] px-3 py-0.5 text-[12.5px] font-bold text-[#92400E] shadow-[0_1px_4px_rgba(217,119,6,0.14)] tabular-nums">
              <span className="pulse-dot h-1.5 w-1.5 rounded-full bg-[#D97706]" />
              <span>03 ↺ 02 检出偏差 · 正在打回重写</span>
            </span>
          ) : hadRetry ? (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#FDE68A] bg-[#FFFBEB] px-3 py-0.5 text-[12.5px] font-semibold text-[#92400E] tabular-nums">
              <RefreshCw className="h-3 w-3 text-[#D97706]" strokeWidth={2.2} />
              <span>03 ↺ 02 已自动纠偏 {Math.max(rounds - 1, 1)} 次 · 复核一致</span>
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#E2E8F0] bg-white px-2.5 py-0.5 text-[12px] font-medium text-[#64748B]">
              <span>偏差自动打回闭环 · 03 ↺ 02</span>
            </span>
          )}
        </div>
      </div>

      {/* 3. 横向 4 节点 + 3 条 SVG 流光交接连线 */}
      <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:mt-1 lg:grid-cols-[1fr_44px_1fr_44px_1fr_44px_1fr] lg:gap-0">
        {nodes.map((node, idx) => {
          const isSelected = selectedNodeNum === node.num;
          const isActive = node.state === 'active';
          const isRetry = node.state === 'retry';
          const isDone = node.state === 'done';
          const isFailed = node.state === 'failed';

          const cardTone = isSelected
            ? 'border-[#0F172A] bg-white ring-2 ring-[#0F172A]/10 shadow-[0_4px_14px_-6px_rgba(15,23,42,0.14)]'
            : isActive
              ? 'border-[#2563EB] bg-[#F8FBFF] ring-4 ring-[#2563EB]/10'
              : isRetry
                ? 'border-[#F59E0B] bg-[#FFFDF7]'
                : isFailed
                  ? 'border-[#FCA5A5] bg-[#FEF2F2]'
                  : isDone
                    ? 'border-[#CBD5E1] bg-white hover:border-[#94A3B8]'
                    : 'border-[#E2E8F0] bg-[#F8FAFC] hover:border-[#CBD5E1]';

          const numBadgeTone = isDone
            ? 'border-[#A7F3D0] bg-[#ECFDF5] text-[#047857]'
            : isRetry
              ? 'border-[#F59E0B] bg-[#FEF3C7] text-[#92400E]'
              : isFailed
                ? 'border-[#EF4444] bg-[#FEE2E2] text-[#B91C1C]'
                : isActive
                  ? 'border-[#2563EB] bg-[#2563EB] text-white'
                  : 'border-[#CBD5E1] bg-white text-[#475569]';

          const statusChipTone = isDone
            ? 'bg-[#ECFDF5] text-[#047857]'
            : isRetry
              ? 'bg-[#FEF3C7] text-[#92400E]'
              : isFailed
                ? 'bg-[#FEE2E2] text-[#B91C1C]'
                : isActive
                  ? 'bg-[#DBEAFE] text-[#1D4ED8]'
                  : 'bg-[#F1F5F9] text-[#526075]';

          return (
            <React.Fragment key={node.num}>
              <button
                type="button"
                aria-pressed={isSelected}
                onClick={() => setSelectedNodeNum(isSelected ? null : node.num)}
                className={`group relative flex min-w-0 flex-col justify-between overflow-hidden rounded-[12px] border p-3.5 text-left transition-all duration-150 hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB] ${cardTone}`}
              >
                {/* 活跃节点顶部 2px 纯 GPU 流光扫过条 */}
                {(isActive || (isLiveRouting && node.num === 3)) && (
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-0 top-0 h-[2px] overflow-hidden bg-[#DBEAFE]"
                  >
                    <span
                      className={`tc-node-sweep block h-full w-1/3 rounded-full ${
                        isLiveRouting && (node.num === 2 || node.num === 3)
                          ? 'bg-[#D97706]'
                          : 'bg-[#2563EB]'
                      }`}
                    />
                  </span>
                )}

                <div>
                  {/* 第 1 层：圆形编号徽标 + 角色名 + 右侧状态胶囊 */}
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2">
                      <span
                        className={`mono inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-[12px] font-bold ${numBadgeTone}`}
                      >
                        {isDone ? (
                          <Check className="h-3.5 w-3.5" strokeWidth={2.5} />
                        ) : isRetry ? (
                          <RefreshCw className="h-3 w-3" strokeWidth={2.4} />
                        ) : isFailed ? (
                          <AlertTriangle className="h-3 w-3" strokeWidth={2.4} />
                        ) : (
                          node.code
                        )}
                      </span>
                      <span className="truncate text-[14.5px] font-bold text-[#0F172A]">
                        {node.role}
                      </span>
                    </div>

                    <span
                      className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[12px] font-semibold whitespace-nowrap ${statusChipTone}`}
                    >
                      {isActive && (
                        <span className="pulse-dot h-1.5 w-1.5 rounded-full bg-[#2563EB]" aria-hidden="true" />
                      )}
                      <span>{node.badge}</span>
                    </span>
                  </div>

                  {/* 第 2 层：凝练实时产出指标（宽裕两行内） */}
                  <p className="mt-2.5 min-h-[40px] text-[13px] leading-[1.55] text-[#334155] tabular-nums">
                    {node.summary}
                  </p>
                </div>

                {/* 第 3 层：底部微元信息条 + 点击查看提示 */}
                <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-[#E2E8F0]/80 pt-2 text-[12px]">
                  <span className="truncate font-medium text-[#526075] tabular-nums">
                    {node.footerMeta}
                  </span>
                  <span
                    className={`shrink-0 font-semibold transition-colors ${
                      isSelected
                        ? 'text-[#0F172A]'
                        : 'text-[#64748B] group-hover:text-[#2563EB]'
                    }`}
                  >
                    {isSelected ? '已选中' : '点击查看'}
                  </span>
                </div>
              </button>

              {idx < 3 && <FlowConnector state={connectorStates[idx]} />}
            </React.Fragment>
          );
        })}
      </div>

      {/* 4. 底部通栏：默认实时交接动态条 / 点击节点切换为横向详情检查抽屉 */}
      <div className="mt-3.5 rounded-[12px] border border-[#E2E8F0] bg-[#F8FAFC] px-4 py-3">
        {selectedNode ? (
          <div key={`detail-${selectedNode.num}`} className="tc-ticker-enter space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E8F0] pb-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="mono rounded-[6px] bg-[#0F172A] px-2 py-0.5 text-[12px] font-bold text-white">
                  {selectedNode.code}
                </span>
                <span className="text-[14.5px] font-bold text-[#0F172A]">
                  {selectedNode.role} · 节点详查
                </span>
                <span className="rounded-full border border-[#CBD5E1] bg-white px-2.5 py-0.5 text-[12px] font-semibold text-[#334155]">
                  {selectedNode.badge}
                </span>
              </div>

              <div className="flex items-center gap-2">
                {(selectedNode.num === 2 || selectedNode.num === 3) && revisions.length > 0 && (
                  <Button size="sm" variant="secondary" onClick={onOpenDiff}>
                    <GitCompare className="h-3.5 w-3.5" />
                    <span>{hasRealDiff ? '查看源码对比' : '查看计算源码'}</span>
                  </Button>
                )}
                <button
                  type="button"
                  onClick={() => setSelectedNodeNum(null)}
                  className="press-btn inline-flex min-h-[30px] items-center gap-1 rounded-[7px] border border-[#CBD5E1] bg-white px-2.5 text-[12.5px] font-semibold text-[#334155] hover:border-[#94A3B8] hover:text-[#0F172A]"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  <span>返回实时动态</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
              <div className="rounded-[9px] border border-[#E2E8F0] bg-white p-3">
                <div className="text-[12px] font-bold text-[#64748B]">本节点核心产出</div>
                <p className="mt-1 text-[13px] leading-relaxed text-[#0F172A] tabular-nums">
                  {selectedNode.outputDetail}
                </p>
              </div>
              <div className="rounded-[9px] border border-[#E2E8F0] bg-white p-3">
                <div className="text-[12px] font-bold text-[#64748B]">模型与执行审计</div>
                <p className="mt-1 text-[13px] leading-relaxed text-[#334155] tabular-nums">
                  {selectedNode.auditDetail}
                </p>
              </div>
              <div className="rounded-[9px] border border-[#E2E8F0] bg-white p-3">
                <div className="text-[12px] font-bold text-[#64748B]">核验与改码意见</div>
                <p className="mt-1 text-[13px] leading-relaxed text-[#334155] tabular-nums">
                  {selectedNode.governanceDetail}
                </p>
              </div>
            </div>
          </div>
        ) : (
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              {latestHandoff ? (
                <div
                  key={latestHandoff.key}
                  className="tc-ticker-enter flex min-w-0 flex-1 flex-wrap items-center gap-2.5"
                >
                  <span
                    className={`inline-flex shrink-0 items-center rounded-[6px] px-2 py-0.5 text-[12px] font-bold ${
                      latestHandoff.tone === 'done'
                        ? 'bg-[#ECFDF5] text-[#047857]'
                        : latestHandoff.tone === 'retry'
                          ? 'bg-[#FEF3C7] text-[#92400E]'
                          : latestHandoff.tone === 'failed'
                            ? 'bg-[#FEE2E2] text-[#B91C1C]'
                            : 'bg-[#EFF6FF] text-[#1D4ED8]'
                    }`}
                  >
                    {latestHandoff.direction}
                  </span>
                  <span className="min-w-0 text-[13.5px] font-medium text-[#1E293B] tabular-nums">
                    {latestHandoff.text}
                  </span>
                </div>
              ) : (
                <span className="text-[13.5px] text-[#475569]">
                  点击上方任意智能体节点可查看产出与审计详情，发起诊断后实时播报各节点交接动态。
                </span>
              )}

              {handoffItems.length > 1 && (
                <button
                  type="button"
                  aria-expanded={timelineExpanded}
                  onClick={() => setTimelineExpanded((v) => !v)}
                  className="press-btn inline-flex min-h-[30px] shrink-0 items-center gap-1 rounded-[7px] border border-[#CBD5E1] bg-white px-2.5 text-[12.5px] font-semibold text-[#334155] hover:border-[#94A3B8] hover:text-[#0F172A] tabular-nums"
                >
                  <span>协作时间线（{handoffItems.length} 步）</span>
                  {timelineExpanded ? (
                    <ChevronUp className="h-3.5 w-3.5" />
                  ) : (
                    <ChevronDown className="h-3.5 w-3.5" />
                  )}
                </button>
              )}
            </div>

            {timelineExpanded && handoffItems.length > 0 && (
              <ol className="mt-3 space-y-1.5 border-t border-[#E2E8F0] pt-3">
                {handoffItems.map((item) => (
                  <li
                    key={item.key}
                    className="flex flex-wrap items-baseline gap-2.5 rounded-[8px] bg-white px-3 py-2 text-[13px] tabular-nums"
                  >
                    <span className="mono shrink-0 text-[12px] font-semibold text-[#64748B]">
                      第 {item.round} 轮 · {formatSeconds(item.t)}
                    </span>
                    <span
                      className={`shrink-0 rounded-[5px] px-1.5 py-0.5 text-[11.5px] font-bold ${
                        item.tone === 'done'
                          ? 'bg-[#ECFDF5] text-[#047857]'
                          : item.tone === 'retry'
                            ? 'bg-[#FEF3C7] text-[#92400E]'
                            : item.tone === 'failed'
                              ? 'bg-[#FEE2E2] text-[#B91C1C]'
                              : 'bg-[#EFF6FF] text-[#1D4ED8]'
                      }`}
                    >
                      {item.direction}
                    </span>
                    <span className="min-w-0 flex-1 text-[#334155]">{item.text}</span>
                  </li>
                ))}
              </ol>
            )}
          </div>
        )}
      </div>
    </section>
  );
};
