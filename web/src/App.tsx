import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, X } from 'lucide-react';
import {
  analyzeDemoPhoto,
  analyzeUploadedPhoto,
  cancelRun,
  compareRuns,
  confirmVision,
  createRun,
  fetchDatasets,
  fetchDemoPhotos,
  fetchProviders,
  fetchRules,
  fetchRunDetail,
  fetchRunDiff,
  fetchRuns,
  fetchRunTrace,
  getRunEventsUrl,
  getRunReplayUrl,
  subscribeEventStream,
  uploadDataset,
} from './api';
import { CenterCanvasArea } from './components/CenterCanvasArea';
import { EntryOverlay } from './components/EntryOverlay';
import { LeftSidebar } from './components/LeftSidebar';
import {
  CodeDiffModal,
  CompareRunsModal,
  ProviderConfigModal,
  RulesViewerModal,
} from './components/Modals';
import { MineralNoiseOverlay } from './components/MineralNoiseOverlay';
import { RightDrawer } from './components/RightDrawer';
import { TopControlBar } from './components/TopControlBar';
import type { CameraFocusCommand } from './components/TunnelCanvas3D';
import type {
  ArtifactMeta,
  CompareRunsResponse,
  CountermeasureSection,
  DatasetSummary,
  DemoPhotoItem,
  DiffResponse,
  EvalResultBundle,
  GradeFilter,
  LiveRingGrade,
  LlmCallAudit,
  ProvidersResponse,
  ReplaySpeed,
  ReportAnchor,
  RightTab,
  RingEvalResult,
  RulesResponse,
  RunSummary,
  SseEventEnvelope,
  TraceResponse,
  ViewMode,
  VisionEvidence,
} from './types';

const DEFAULT_RINGS_81 = Array.from({ length: 81 }, (_, i) => 100 + i);

const TERMINAL_STATES = new Set(['DELIVERED', 'FAILED', 'CANCELLED']);

export const App: React.FC = () => {
  // Entry cover vs workbench (shared TunnelCanvas3D never unmounts!)
  const [isEntryView, setIsEntryView] = useState(true);

  // Core loaded backend metadata
  const [rules, setRules] = useState<RulesResponse | null>(null);
  const [datasets, setDatasets] = useState<DatasetSummary[]>([]);
  const [selectedDatasetId, setSelectedDatasetId] = useState<string>('case1_cecs81');
  const [demoPhotos, setDemoPhotos] = useState<DemoPhotoItem[]>([]);
  const [analyzedPhotos, setAnalyzedPhotos] = useState<VisionEvidence[]>([]);
  const [runs, setRuns] = useState<RunSummary[]>([]);
  const [providers, setProviders] = useState<ProvidersResponse | null>(null);

  // Active run & SSE live state
  const [activeRunId, setActiveRunId] = useState<string | null>(null);
  const [runStatus, setRunStatus] = useState<string>('IDLE');
  const [isReplaying, setIsReplaying] = useState(false);
  const [replaySpeed, setReplaySpeed] = useState<ReplaySpeed>('2');
  const [faultMode, setFaultMode] = useState<string>('none');
  const [events, setEvents] = useState<SseEventEnvelope[]>([]);
  const [rounds, setRounds] = useState<number>(0);
  const [elapsedS, setElapsedS] = useState<number | null>(null);
  const [verifyPassed, setVerifyPassed] = useState<boolean | null>(null);

  // 3D/2D live spatial state driven by SSE & results
  const [liveGrades, setLiveGrades] = useState<Map<number, number>>(new Map());
  const [liveRedlineRings, setLiveRedlineRings] = useState<Set<number>>(new Set());
  const [anomalyRings, setAnomalyRings] = useState<Set<number>>(new Set());
  const [scanningRingIndex, setScanningRingIndex] = useState<number | null>(null);
  const [liveSections, setLiveSections] = useState<CountermeasureSection[]>([]);

  // Delivered artifacts, report & 4-level trace
  const [result, setResult] = useState<EvalResultBundle | null>(null);
  const [reportMd, setReportMd] = useState<string>('');
  const [reportAnchors, setReportAnchors] = useState<ReportAnchor[]>([]);
  const [traceData, setTraceData] = useState<TraceResponse | null>(null);
  const [selectedTraceId, setSelectedTraceId] = useState<string | null>(null);
  const [diffData, setDiffData] = useState<DiffResponse | null>(null);
  const [artifacts, setArtifacts] = useState<ArtifactMeta[]>([]);
  const [llmCalls, setLlmCalls] = useState<LlmCallAudit[]>([]);

  // Layout & UI state
  const [leftCollapsed, setLeftCollapsed] = useState(false);
  const [rightExpanded, setRightExpanded] = useState(false);
  const [activeRightTab, setActiveRightTab] = useState<RightTab>('timeline');
  const [viewMode, setViewMode] = useState<ViewMode>('cutaway3d');
  const [webglFailed, setWebglFailed] = useState(false);
  const [gradeFilter, setGradeFilter] = useState<GradeFilter>('all');
  const [selectedRingId, setSelectedRingId] = useState<number | null>(112);
  const [focusCommand, setFocusCommand] = useState<CameraFocusCommand | null>(null);
  const [resetCameraNonce, setResetCameraNonce] = useState<number>(0);

  // Async flags & modals
  const [uploadingDataset, setUploadingDataset] = useState(false);
  const [analyzingPhotoId, setAnalyzingPhotoId] = useState<string | null>(null);
  const [submittingVision, setSubmittingVision] = useState(false);
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [compareData, setCompareData] = useState<CompareRunsResponse | null>(null);
  const [compareLoading, setCompareLoading] = useState(false);

  const [showProvidersModal, setShowProvidersModal] = useState(false);
  const [showDiffModal, setShowDiffModal] = useState(false);
  const [showCompareModal, setShowCompareModal] = useState(false);
  const [showRulesModal, setShowRulesModal] = useState(false);
  const [noticeBanner, setNoticeBanner] = useState<string | null>(null);

  const streamCleanupRef = useRef<(() => void) | null>(null);

  const isRunning =
    !isReplaying &&
    runStatus !== 'IDLE' &&
    !TERMINAL_STATES.has(runStatus);

  const selectedDataset = useMemo(
    () => datasets.find((d) => d.dataset_id === selectedDatasetId) ?? datasets[0] ?? null,
    [datasets, selectedDatasetId]
  );

  const rings = useMemo(() => {
    if (result?.ring_results && result.ring_results.length > 0) {
      return result.ring_results.map((r) => r.ring_id);
    }
    if (selectedDataset?.all_rings && selectedDataset.all_rings.length > 0) {
      return selectedDataset.all_rings;
    }
    return DEFAULT_RINGS_81;
  }, [result, selectedDataset]);

  const ringResultMap = useMemo(() => {
    const map = new Map<number, RingEvalResult>();
    if (result?.ring_results) {
      for (const r of result.ring_results) {
        map.set(r.ring_id, r);
      }
    }
    return map;
  }, [result]);

  const sections = useMemo(() => {
    if (result?.countermeasure_sections && result.countermeasure_sections.length > 0) {
      return result.countermeasure_sections;
    }
    return liveSections;
  }, [result, liveSections]);

  // Initial bootstrap data fetch
  const refreshRunsList = useCallback(async () => {
    try {
      const { runs: list } = await fetchRuns();
      setRuns(list);
      return list;
    } catch {
      return [];
    }
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [rulesRes, dsList, photoList, runsRes, provRes] = await Promise.allSettled([
          fetchRules(),
          fetchDatasets(),
          fetchDemoPhotos(),
          fetchRuns(),
          fetchProviders(),
        ]);
        if (!active) return;
        if (rulesRes.status === 'fulfilled') setRules(rulesRes.value);
        if (dsList.status === 'fulfilled' && dsList.value.length > 0) {
          setDatasets(dsList.value);
          setSelectedDatasetId((prev) =>
            dsList.value.some((d) => d.dataset_id === prev) ? prev : dsList.value[0].dataset_id
          );
        }
        if (photoList.status === 'fulfilled') setDemoPhotos(photoList.value);
        if (runsRes.status === 'fulfilled') setRuns(runsRes.value.runs);
        if (provRes.status === 'fulfilled') setProviders(provRes.value);
      } catch {
        // graceful bootstrap
      }
    })();
    return () => {
      active = false;
      streamCleanupRef.current?.();
    };
  }, []);

  const stopStream = useCallback(() => {
    if (streamCleanupRef.current) {
      streamCleanupRef.current();
      streamCleanupRef.current = null;
    }
  }, []);

  const triggerFocusRing = useCallback((ringId: number, endRingId?: number) => {
    setSelectedRingId(ringId);
    setFocusCommand({ ringId, endRingId, nonce: Date.now() + Math.random() });
  }, []);

  // Load complete archived/delivered run details, trace & diff
  const hydrateRunComplete = useCallback(
    async (runId: string, jumpToReport = false) => {
      try {
        const [detailRes, traceRes, diffRes] = await Promise.allSettled([
          fetchRunDetail(runId),
          fetchRunTrace(runId),
          fetchRunDiff(runId),
        ]);

        if (detailRes.status === 'fulfilled') {
          const d = detailRes.value;
          setActiveRunId(d.run.run_id);
          setRunStatus(d.run.status);
          setRounds(d.run.rounds || 1);
          setElapsedS(d.run.duration_s ?? null);
          if (d.run.dataset_id) {
            setSelectedDatasetId(d.run.dataset_id);
          }
          if (d.result) {
            setResult(d.result);
            setLiveSections(d.result.countermeasure_sections || []);
            const nextGrades = new Map<number, number>();
            const nextRedlines = new Set<number>();
            for (const r of d.result.ring_results || []) {
              nextGrades.set(r.ring_id, r.thir);
              if (r.redline_triggered) nextRedlines.add(r.ring_id);
            }
            setLiveGrades(nextGrades);
            setLiveRedlineRings(nextRedlines);
            setAnomalyRings(new Set());
          }
          if (d.report_md) setReportMd(d.report_md);
          if (d.report_anchors) setReportAnchors(d.report_anchors);
          if (d.artifacts) setArtifacts(d.artifacts);
          if (d.llm_calls) setLlmCalls(d.llm_calls);
          if (d.vision_items && d.vision_items.length > 0) {
            setAnalyzedPhotos(d.vision_items);
          }
          if (d.events && d.events.length > 0) {
            setEvents(d.events);
          }
          const passed =
            d.run.status === 'DELIVERED'
              ? true
              : d.run.status === 'FAILED'
                ? false
                : d.run.summary?.verify_passed ?? null;
          setVerifyPassed(passed);
        }

        if (traceRes.status === 'fulfilled') {
          setTraceData(traceRes.value);
          setSelectedTraceId((prev) => prev || 'metric:interval_level');
        }
        if (diffRes.status === 'fulfilled') {
          setDiffData(diffRes.value);
        }
        if (jumpToReport) {
          setActiveRightTab('report');
        }
      } catch (err) {
        setNoticeBanner(err instanceof Error ? err.message : '加载运行详情失败');
      }
    },
    []
  );

  // Process each incoming 8-field SSE event -> drive 4-act 3D coloring & state machine
  const handleSseEvent = useCallback(
    (ev: SseEventEnvelope) => {
      setEvents((prev) => {
        if (prev.some((p) => p.seq === ev.seq && p.type === ev.type)) return prev;
        return [...prev, ev];
      });
      if (ev.state) {
        setRunStatus(ev.state);
      }
      if (typeof ev.round === 'number' && ev.round > 0) {
        setRounds(ev.round);
      }
      if (typeof ev.t === 'number') {
        setElapsedS(ev.t);
      }

      const payload = ev.payload || {};

      // Act 1: Scanning sweep during planning / generating
      if (ev.type === 'plan.created') {
        setScanningRingIndex(Math.floor(rings.length * 0.25));
      } else if (ev.type === 'code.generated') {
        setScanningRingIndex(Math.floor(rings.length * 0.55));
      } else if (ev.type === 'static.checked') {
        setScanningRingIndex(Math.floor(rings.length * 0.78));
      }

      // Act 2: Vision HITL pending
      if (ev.type === 'vision.pending') {
        setScanningRingIndex(null);
        const pendingItems = payload.vision_items as VisionEvidence[] | undefined;
        if (Array.isArray(pendingItems) && pendingItems.length > 0) {
          setAnalyzedPhotos(pendingItems);
          const first = pendingItems.find((p) => p.needs_confirm || p.status === 'PENDING_CONFIRM');
          if (first) {
            triggerFocusRing(first.ring_id);
          }
        } else if (typeof payload.ring_id === 'number') {
          triggerFocusRing(payload.ring_id);
        }
        setActiveRightTab('vision');
      }

      // Act 2/3/4: Live ring grades, anomaly rings, countermeasure sections, redlines
      if (Array.isArray(payload.ring_grades)) {
        const rgList = payload.ring_grades as LiveRingGrade[];
        const nextGrades = new Map<number, number>();
        const nextRedlines = new Set<number>();
        rgList.forEach((item) => {
          nextGrades.set(item.ring_id, item.thir);
          if (item.redline_triggered) nextRedlines.add(item.ring_id);
        });
        setLiveGrades(nextGrades);
        setLiveRedlineRings((prev) => {
          const merged = new Set(prev);
          nextRedlines.forEach((r) => merged.add(r));
          return merged;
        });
        setScanningRingIndex(null);
      }

      if (Array.isArray(payload.anomaly_rings)) {
        const anomalies = (payload.anomaly_rings as number[]).filter((n) => typeof n === 'number');
        setAnomalyRings(new Set(anomalies));
        if (anomalies.length > 0) {
          triggerFocusRing(anomalies[0]);
        }
      }

      if (Array.isArray(payload.countermeasure_sections)) {
        setLiveSections(payload.countermeasure_sections as CountermeasureSection[]);
      }

      if (Array.isArray(payload.redline_hits)) {
        const hits = payload.redline_hits as Array<{ ring_id?: number }>;
        setLiveRedlineRings((prev) => {
          const merged = new Set(prev);
          hits.forEach((h) => {
            if (typeof h.ring_id === 'number') merged.add(h.ring_id);
          });
          return merged;
        });
      }

      if (ev.type === 'verify.result') {
        const bad = Number(payload.mismatch_count ?? 0);
        const passed = payload.passed === true || bad === 0;
        setVerifyPassed(passed);
        if (passed) {
          setAnomalyRings(new Set());
        }
      }

      if (ev.type === 'deliver.done') {
        setScanningRingIndex(null);
        setAnomalyRings(new Set());
        setVerifyPassed(true);
      }

      if (ev.type === 'run.failed') {
        setScanningRingIndex(null);
        setVerifyPassed(false);
      }
    },
    [rings.length, triggerFocusRing]
  );

  // Start Offline Replay of a specific or best preset run
  const startReplay = useCallback(
    async (targetRunId?: string, speed: ReplaySpeed = replaySpeed) => {
      stopStream();
      setNoticeBanner(null);

      let availableRuns = runs;
      if (availableRuns.length === 0) {
        availableRuns = await refreshRunsList();
      }
      if (availableRuns.length === 0) {
        setNoticeBanner('本地暂无可回放的历史运行记录，请先发起一次诊断。');
        return;
      }

      const chosen =
        (targetRunId ? availableRuns.find((r) => r.run_id === targetRunId) : null) ||
        availableRuns.find(
          (r) => r.is_preset && (r.fault_mode === 'E-401' || (r.preset_label ?? '').includes('纠偏'))
        ) ||
        availableRuns.find((r) => r.is_preset) ||
        availableRuns[0];

      if (!chosen) return;

      setIsEntryView(false);
      setIsReplaying(true);
      setReplaySpeed(speed);
      setActiveRunId(chosen.run_id);
      if (chosen.dataset_id) setSelectedDatasetId(chosen.dataset_id);
      setRunStatus('REPLAYING');
      setEvents([]);
      setResult(null);
      setReportMd('');
      setReportAnchors([]);
      setTraceData(null);
      setDiffData(null);
      setLiveGrades(new Map());
      setLiveRedlineRings(new Set());
      setAnomalyRings(new Set());
      setLiveSections([]);
      setVerifyPassed(null);
      setGradeFilter('all');
      setActiveRightTab('timeline');

      const url = getRunReplayUrl(chosen.run_id, speed);
      streamCleanupRef.current = subscribeEventStream(url, {
        onEvent: handleSseEvent,
        onDone: async () => {
          setIsReplaying(false);
          await hydrateRunComplete(chosen.run_id, false);
        },
        onError: async (msg) => {
          setIsReplaying(false);
          await hydrateRunComplete(chosen.run_id, false);
          setNoticeBanner(msg);
        },
      });
    },
    [runs, replaySpeed, stopStream, refreshRunsList, handleSseEvent, hydrateRunComplete]
  );

  // Start Real Diagnosis Run
  const handleStartDiagnosis = useCallback(async () => {
    stopStream();
    setNoticeBanner(null);
    setIsReplaying(false);
    setEvents([]);
    setResult(null);
    setReportMd('');
    setReportAnchors([]);
    setTraceData(null);
    setDiffData(null);
    setLiveGrades(new Map());
    setLiveRedlineRings(new Set());
    setAnomalyRings(new Set());
    setLiveSections([]);
    setVerifyPassed(null);
    setGradeFilter('all');
    setActiveRightTab('timeline');

    try {
      const photoIds = analyzedPhotos
        .filter((p) => p.status !== 'REJECTED')
        .map((p) => p.photo_id);
      const created = await createRun({
        dataset_id: selectedDatasetId,
        rules_version: rules?.version,
        photo_ids: photoIds,
        fault_mode: faultMode,
      });

      setActiveRunId(created.run_id);
      setRunStatus(created.status || 'QUEUED');

      const url = getRunEventsUrl(created.run_id);
      streamCleanupRef.current = subscribeEventStream(url, {
        onEvent: handleSseEvent,
        onDone: async () => {
          await hydrateRunComplete(created.run_id, false);
          await refreshRunsList();
        },
        onError: async () => {
          await hydrateRunComplete(created.run_id, false);
          await refreshRunsList();
        },
      });
    } catch (err) {
      setRunStatus('FAILED');
      setNoticeBanner(err instanceof Error ? err.message : '启动诊断失败，请检查配置或切换离线回放。');
    }
  }, [
    stopStream,
    analyzedPhotos,
    selectedDatasetId,
    rules?.version,
    faultMode,
    handleSseEvent,
    hydrateRunComplete,
    refreshRunsList,
  ]);

  const handleCancelDiagnosis = useCallback(async () => {
    if (!activeRunId) return;
    try {
      await cancelRun(activeRunId);
      stopStream();
      setRunStatus('CANCELLED');
      setScanningRingIndex(null);
      await refreshRunsList();
    } catch (err) {
      setNoticeBanner(err instanceof Error ? err.message : '终止任务失败');
    }
  }, [activeRunId, stopStream, refreshRunsList]);

  // Dataset switching & upload
  const handleSelectDataset = useCallback(
    (dsId: string) => {
      setSelectedDatasetId(dsId);
      setResult(null);
      setLiveGrades(new Map());
      setLiveRedlineRings(new Set());
      setAnomalyRings(new Set());
      setLiveSections([]);
      setGradeFilter('all');
      setRunStatus('IDLE');
      setVerifyPassed(null);
      const ds = datasets.find((d) => d.dataset_id === dsId);
      if (ds?.all_rings?.length) {
        setSelectedRingId(ds.all_rings[0]);
      }
    },
    [datasets]
  );

  const handleUploadDataset = useCallback(async (file: File) => {
    setUploadingDataset(true);
    setNoticeBanner(null);
    try {
      const ds = await uploadDataset(file);
      setDatasets((prev) => [ds, ...prev.filter((d) => d.dataset_id !== ds.dataset_id)]);
      setSelectedDatasetId(ds.dataset_id);
      setResult(null);
      setLiveGrades(new Map());
      setLiveSections([]);
      setGradeFilter('all');
      if (ds.all_rings?.length) setSelectedRingId(ds.all_rings[0]);
    } catch (err) {
      setNoticeBanner(err instanceof Error ? err.message : '导入巡检表失败，请检查列格式。');
    } finally {
      setUploadingDataset(false);
    }
  }, []);

  // Vision analysis (demo photo or local upload)
  const handleAnalyzeDemoPhoto = useCallback(
    async (dp: DemoPhotoItem) => {
      setAnalyzingPhotoId(dp.photo_id);
      setNoticeBanner(null);
      try {
        const res = await analyzeDemoPhoto({
          demo_photo_id: dp.photo_id,
          ring_id: dp.demo_ring_id,
          block_id: dp.segment_code,
          mm_per_pixel: dp.mm_per_pixel,
        });
        const enriched: VisionEvidence = { ...res, title_zh: dp.title_zh };
        setAnalyzedPhotos((prev) => [
          enriched,
          ...prev.filter((p) => p.photo_id !== enriched.photo_id),
        ]);
        triggerFocusRing(enriched.ring_id);
        setActiveRightTab('vision');
      } catch (err) {
        setNoticeBanner(err instanceof Error ? err.message : '视觉分析失败');
      } finally {
        setAnalyzingPhotoId(null);
      }
    },
    [triggerFocusRing]
  );

  const handleUploadVisionPhoto = useCallback(
    async (params: {
      file: File;
      ring_id: number;
      block_id: string;
      mm_per_pixel: number | null;
    }) => {
      setAnalyzingPhotoId('__upload__');
      setNoticeBanner(null);
      try {
        const res = await analyzeUploadedPhoto(params);
        setAnalyzedPhotos((prev) => [res, ...prev.filter((p) => p.photo_id !== res.photo_id)]);
        triggerFocusRing(res.ring_id);
        setActiveRightTab('vision');
      } catch (err) {
        setNoticeBanner(err instanceof Error ? err.message : '上传并分析病害照片失败');
      } finally {
        setAnalyzingPhotoId(null);
      }
    },
    [triggerFocusRing]
  );

  // Vision HITL Confirm / Reject
  const handleConfirmVisionItem = useCallback(
    async (decision: {
      photo_id: string;
      action: 'confirm' | 'reject';
      defect_type: string;
      mm_per_pixel: number | null;
      width_mm: number | null;
      length_m: number | null;
      area_m2: number | null;
      leakage_state: number | null;
      redline_code: string | null;
      note: string;
    }) => {
      setSubmittingVision(true);
      setNoticeBanner(null);
      try {
        if (activeRunId && runStatus === 'AWAITING_VISION_CONFIRM') {
          const resp = await confirmVision(activeRunId, [decision]);
          if (resp.vision_items) {
            setAnalyzedPhotos(resp.vision_items);
          }
          if (resp.status) {
            setRunStatus(resp.status);
          }
          if (resp.remaining_pending === 0) {
            setActiveRightTab('timeline');
          }
        } else {
          // Local pre-run confirmation in ledger
          setAnalyzedPhotos((prev) =>
            prev.map((p) => {
              if (p.photo_id !== decision.photo_id) return p;
              return {
                ...p,
                defect_type: decision.defect_type,
                mm_per_pixel: decision.mm_per_pixel,
                leakage_state: decision.leakage_state,
                redline_flags: decision.redline_code ? [decision.redline_code] : [],
                status: decision.action === 'confirm' ? 'CONFIRMED' : 'REJECTED',
                needs_confirm: false,
                measurements: {
                  ...p.measurements,
                  width_mm: decision.width_mm,
                  length_m: decision.length_m,
                  area_m2: decision.area_m2,
                },
              };
            })
          );
        }
      } catch (err) {
        setNoticeBanner(err instanceof Error ? err.message : '提交人工复核决策失败');
      } finally {
        setSubmittingVision(false);
      }
    },
    [activeRunId, runStatus]
  );

  // Dual run comparison
  const handleToggleCompareRun = useCallback((runId: string) => {
    setCompareIds((prev) => {
      if (prev.includes(runId)) return prev.filter((id) => id !== runId);
      if (prev.length >= 2) return [prev[1], runId];
      return [...prev, runId];
    });
  }, []);

  const handleOpenCompareModal = useCallback(async () => {
    if (compareIds.length !== 2) return;
    setShowCompareModal(true);
    setCompareLoading(true);
    setCompareData(null);
    try {
      const res = await compareRuns(compareIds[0], compareIds[1]);
      setCompareData(res);
    } catch (err) {
      setNoticeBanner(err instanceof Error ? err.message : '对比两次历史运行失败');
      setShowCompareModal(false);
    } finally {
      setCompareLoading(false);
    }
  }, [compareIds]);

  // 4-way linkage: click ring -> highlight & sync right drawer
  const handleSelectRing = useCallback(
    (ringId: number) => {
      setSelectedRingId(ringId);
      if (traceData?.traces?.[`ring:${ringId}`]) {
        setSelectedTraceId(`ring:${ringId}`);
      }
      if (activeRightTab === 'timeline') {
        setActiveRightTab('vision');
      }
    },
    [traceData, activeRightTab]
  );

  // Trace click from KPI bar or report anchors
  const handleSelectTrace = useCallback(
    (traceId: string) => {
      setSelectedTraceId(traceId);
      setActiveRightTab('report');
      const entry = traceData?.traces?.[traceId];
      if (entry?.ring_id !== undefined) {
        triggerFocusRing(entry.ring_id);
      } else if (traceId.startsWith('section:')) {
        const parts = traceId.replace('section:', '').split('-').map(Number);
        if (parts.length === 2 && !Number.isNaN(parts[0]) && !Number.isNaN(parts[1])) {
          triggerFocusRing(parts[0], parts[1]);
        }
      }
    },
    [traceData, triggerFocusRing]
  );

  // Open Code Diff modal (fetch on demand if needed)
  const handleOpenDiffModal = useCallback(async () => {
    if (activeRunId && !diffData) {
      try {
        const d = await fetchRunDiff(activeRunId);
        setDiffData(d);
      } catch {
        // show empty modal gracefully
      }
    }
    setShowDiffModal(true);
  }, [activeRunId, diffData]);

  // Open Providers modal (refresh latest status)
  const handleOpenProvidersModal = useCallback(async () => {
    setShowProvidersModal(true);
    try {
      const p = await fetchProviders();
      setProviders(p);
    } catch {
      // keep existing
    }
  }, []);

  const handleWebGLUnavailable = useCallback(() => {
    setWebglFailed(true);
    setViewMode('unfold2d');
  }, []);

  return (
    <div className="h-screen w-screen flex flex-col overflow-hidden bg-[#F4F6F8] text-[#141B24] relative">
      {/* Subtle fixed mineral grain overlay (z-1, pointer-events: none) */}
      <MineralNoiseOverlay />

      {/* Top 52px Control Bar (hidden on Entry View) */}
      {!isEntryView && (
        <TopControlBar
          rulesVersion={rules?.version || 'cecs788_v1.0'}
          runStatus={runStatus}
          isRunning={isRunning}
          isReplaying={isReplaying}
          replaySpeed={replaySpeed}
          faultMode={faultMode}
          hasReplaySource={runs.length > 0}
          onReturnToEntry={() => setIsEntryView(true)}
          onOpenRulesModal={() => setShowRulesModal(true)}
          onOpenProvidersModal={handleOpenProvidersModal}
          onFaultModeChange={setFaultMode}
          onStartReplay={(spd) => startReplay(activeRunId || undefined, spd || '2')}
          onChangeReplaySpeed={(spd) => {
            setReplaySpeed(spd);
            if (isReplaying && activeRunId) {
              startReplay(activeRunId, spd);
            }
          }}
          onStartDiagnosis={handleStartDiagnosis}
          onCancelDiagnosis={handleCancelDiagnosis}
        />
      )}

      {/* Non-blocking Notice Banner */}
      {!isEntryView && noticeBanner && (
        <div
          id="workbench-notice-banner"
          className="px-4 py-1.5 bg-[#FCECE5] border-b border-[#C75126] text-[#141B24] text-[12px] flex items-center justify-between gap-2 z-20 shrink-0"
        >
          <span className="inline-flex items-center gap-1.5">
            <AlertCircle className="w-[14px] h-[14px] text-[#C75126] shrink-0" strokeWidth={2} />
            <span>{noticeBanner}</span>
          </span>
          <button
            type="button"
            onClick={() => setNoticeBanner(null)}
            aria-label="关闭提示"
            className="text-[#465260] hover:text-[#141B24]"
          >
            <X className="w-[14px] h-[14px]" strokeWidth={2} />
          </button>
        </div>
      )}

      {/* Main 3-Column Workspace (CenterCanvasArea stays mounted at stable slot!) */}
      <div className="flex-1 min-h-0 flex relative overflow-hidden">
        {!isEntryView && (
          <LeftSidebar
            collapsed={leftCollapsed}
            datasets={datasets}
            selectedDatasetId={selectedDatasetId}
            demoPhotos={demoPhotos}
            analyzedPhotos={analyzedPhotos}
            runs={runs}
            activeRunId={activeRunId}
            compareIds={compareIds}
            isRunning={isRunning}
            uploadingDataset={uploadingDataset}
            analyzingPhotoId={analyzingPhotoId}
            onToggleCollapse={() => setLeftCollapsed((v) => !v)}
            onSelectDataset={handleSelectDataset}
            onUploadDataset={handleUploadDataset}
            onAnalyzeDemoPhoto={handleAnalyzeDemoPhoto}
            onUploadVisionPhoto={handleUploadVisionPhoto}
            onSelectPhoto={(ph) => {
              triggerFocusRing(ph.ring_id);
              setActiveRightTab('vision');
            }}
            onToggleCompareRun={handleToggleCompareRun}
            onOpenCompareModal={handleOpenCompareModal}
            onReplayRun={(rid) => startReplay(rid, '2')}
            onOpenRunDetail={(rid) => {
              stopStream();
              setIsReplaying(false);
              hydrateRunComplete(rid, true);
            }}
          />
        )}

        <CenterCanvasArea
          key="shared-center-canvas"
          isEntryView={isEntryView}
          rings={rings}
          ringResultMap={ringResultMap}
          liveGrades={liveGrades}
          liveRedlineRings={liveRedlineRings}
          anomalyRings={anomalyRings}
          scanningRingIndex={scanningRingIndex}
          sections={sections}
          photos={analyzedPhotos}
          result={result}
          verifyPassed={verifyPassed}
          rounds={rounds}
          elapsedS={elapsedS}
          viewMode={viewMode}
          webglFailed={webglFailed}
          gradeFilter={gradeFilter}
          selectedRingId={selectedRingId}
          focusCommand={focusCommand}
          resetCameraNonce={resetCameraNonce}
          jointType={selectedDataset?.joint_type}
          onViewModeChange={setViewMode}
          onGradeFilterChange={setGradeFilter}
          onJumpToRing={(rid) => {
            triggerFocusRing(rid);
            if (traceData?.traces?.[`ring:${rid}`]) {
              setSelectedTraceId(`ring:${rid}`);
            }
          }}
          onSelectRing={handleSelectRing}
          onResetCamera={() => setResetCameraNonce((n) => n + 1)}
          onWebGLUnavailable={handleWebGLUnavailable}
          onTraceMetric={handleSelectTrace}
        />

        {!isEntryView && (
          <RightDrawer
            expanded={rightExpanded}
            activeTab={activeRightTab}
            runId={activeRunId}
            runStatus={runStatus}
            events={events}
            selectedRingId={selectedRingId}
            ringResultMap={ringResultMap}
            photos={analyzedPhotos}
            result={result}
            reportMd={reportMd}
            reportAnchors={reportAnchors}
            traceData={traceData}
            selectedTraceId={selectedTraceId}
            diffData={diffData}
            artifacts={artifacts}
            llmCalls={llmCalls}
            submittingVision={submittingVision}
            onToggleExpand={() => setRightExpanded((v) => !v)}
            onTabChange={setActiveRightTab}
            onOpenDiffModal={handleOpenDiffModal}
            onSelectTrace={handleSelectTrace}
            onFocusRing={triggerFocusRing}
            onConfirmVisionItem={handleConfirmVisionItem}
            onRetryDiagnosis={handleStartDiagnosis}
            onEnterReplay={() => startReplay(undefined, '2')}
          />
        )}
      </div>

      {/* 1-Screen Engineering Cover Overlay sharing the exact live 3D Canvas */}
      <EntryOverlay
        visible={isEntryView}
        rulesVersion={rules?.version || 'cecs788_v1.0'}
        onEnterWorkbench={() => setIsEntryView(false)}
        onStartBenchmarkReplay={() => startReplay(undefined, '2')}
      />

      {/* On-Demand Modals */}
      <ProviderConfigModal
        open={showProvidersModal}
        data={providers}
        onClose={() => setShowProvidersModal(false)}
        onUpdated={(next) => setProviders(next)}
      />

      <CodeDiffModal
        open={showDiffModal}
        diffData={diffData}
        onClose={() => setShowDiffModal(false)}
      />

      <CompareRunsModal
        open={showCompareModal}
        data={compareData}
        loading={compareLoading}
        onClose={() => setShowCompareModal(false)}
      />

      <RulesViewerModal
        open={showRulesModal}
        rules={rules}
        onClose={() => setShowRulesModal(false)}
      />
    </div>
  );
};
export default App;
