import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { MotionConfig } from 'motion/react';
import {
  analyzeDemoPhoto,
  analyzeUploadedPhoto,
  archiveRun,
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
  runStabilityBenchmark,
  subscribeEventStream,
  uploadDataset,
} from './api';
import { CenterCanvasArea } from './components/CenterCanvasArea';
import { DEMO_ACTS } from './components/DemoGuideOverlay';
import { EntryOverlay } from './components/EntryOverlay';
import { LeftSidebar } from './components/LeftSidebar';
import {
  CodeDiffModal,
  CompareRunsModal,
  ProviderConfigModal,
  RulesModal,
  StabilityBenchmarkModal,
} from './components/Modals';
import { RightDrawer } from './components/RightDrawer';
import { TopControlBar } from './components/TopControlBar';
import type {
  ArtifactMeta,
  CompareRunsResponse,
  CountermeasureSection,
  DatasetSummary,
  DemoPhotoItem,
  DiffResponse,
  DrawerSection,
  EvalResultBundle,
  GradeFilter,
  LiveRingGrade,
  LlmCallAudit,
  ProvidersResponse,
  RedlineHit,
  ReplaySpeed,
  ReportAnchor,
  RightTab,
  RulesResponse,
  RunSummary,
  SseEventEnvelope,
  StabilityBenchmarkResponse,
  TraceResponse,
  ViewMode,
  VisionEvidence,
} from './types';

const RUNNING_STATES = new Set([
  'QUEUED',
  'VALIDATING_INPUT',
  'PLANNING',
  'GENERATING',
  'STATIC_CHECKING',
  'EXECUTING',
  'VERIFYING',
  'ROUTING',
  'SYNTHESIZING',
]);

export function App() {
  // Layout & View State
  const [isEntryView, setIsEntryView] = useState<boolean>(true);
  const [viewMode, setViewMode] = useState<ViewMode>('hybrid');
  const [showCvBoxes, setShowCvBoxes] = useState<boolean>(true);
  const [webglFailed, setWebglFailed] = useState<boolean>(false);
  const [rightTab, setRightTab] = useState<RightTab>('timeline');
  const [inspectorCollapsed, setInspectorCollapsed] = useState<boolean>(false);
  const [drawerOpen, setDrawerOpen] = useState<boolean>(false);
  const [drawerSection, setDrawerSection] = useState<DrawerSection>('datasets');
  const [filterGrade, setFilterGrade] = useState<GradeFilter>('all');
  const [selectedRingId, setSelectedRingId] = useState<number | null>(112);
  const [selectedPhotoId, setSelectedPhotoId] = useState<string | null>(null);
  const [activeTraceKey, setActiveTraceKey] = useState<string | null>(null);
  const [resetCameraNonce, setResetCameraNonce] = useState<number>(0);
  const [focusRingNonce, setFocusRingNonce] = useState<number>(0);

  // Judge Guided Demo State
  const [demoGuideOpen, setDemoGuideOpen] = useState<boolean>(false);
  const [demoActIndex, setDemoActIndex] = useState<number>(0);
  const [demoCompletedIds, setDemoCompletedIds] = useState<string[]>([]);

  // Domain Data State
  const [rules, setRules] = useState<RulesResponse | null>(null);
  const [datasets, setDatasets] = useState<DatasetSummary[]>([]);
  const [selectedDatasetId, setSelectedDatasetId] = useState<string>('case1_cecs81');
  const [demoPhotos, setDemoPhotos] = useState<DemoPhotoItem[]>([]);
  const [visionItems, setVisionItems] = useState<VisionEvidence[]>([]);
  const [runs, setRuns] = useState<RunSummary[]>([]);
  const [includeArchived, setIncludeArchived] = useState<boolean>(false);
  const [activeRunId, setActiveRunId] = useState<string | null>(null);
  const [currentRun, setCurrentRun] = useState<RunSummary | null>(null);
  const [result, setResult] = useState<EvalResultBundle | null>(null);
  const [reportMd, setReportMd] = useState<string | null>(null);
  const [reportAnchors, setReportAnchors] = useState<ReportAnchor[]>([]);
  const [artifacts, setArtifacts] = useState<ArtifactMeta[]>([]);
  const [traceData, setTraceData] = useState<TraceResponse | null>(null);
  const [diffData, setDiffData] = useState<DiffResponse | null>(null);
  const [llmCalls, setLlmCalls] = useState<LlmCallAudit[]>([]);
  const [providersData, setProvidersData] = useState<ProvidersResponse | null>(null);

  // Live Streaming & Interactive Status
  const [events, setEvents] = useState<SseEventEnvelope[]>([]);
  const [liveRingGrades, setLiveRingGrades] = useState<LiveRingGrade[]>([]);
  const [anomalyRings, setAnomalyRings] = useState<number[]>([]);
  const [liveRedlines, setLiveRedlines] = useState<RedlineHit[]>([]);
  const [liveSections, setLiveSections] = useState<CountermeasureSection[]>([]);
  const [runStatus, setRunStatus] = useState<string>('IDLE');
  const [faultMode, setFaultMode] = useState<string>('none');
  const [isReplaying, setIsReplaying] = useState<boolean>(false);
  const [replaySpeed, setReplaySpeed] = useState<ReplaySpeed>('2');
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [compareResult, setCompareResult] = useState<CompareRunsResponse | null>(null);
  const [compareError, setCompareError] = useState<string | null>(null);

  // Busy & Toast
  const [uploadingDataset, setUploadingDataset] = useState<boolean>(false);
  const [analyzingPhoto, setAnalyzingPhoto] = useState<boolean>(false);
  const [submittingVision, setSubmittingVision] = useState<boolean>(false);
  const [bannerError, setBannerError] = useState<string | null>(null);

  // Modals
  const [providersModalOpen, setProvidersModalOpen] = useState<boolean>(false);
  const [diffModalOpen, setDiffModalOpen] = useState<boolean>(false);
  const [compareModalOpen, setCompareModalOpen] = useState<boolean>(false);
  const [rulesModalOpen, setRulesModalOpen] = useState<boolean>(false);
  const [stabilityModalOpen, setStabilityModalOpen] = useState<boolean>(false);
  const [stabilityLoading, setStabilityLoading] = useState<boolean>(false);
  const [stabilityData, setStabilityData] = useState<StabilityBenchmarkResponse | null>(null);
  const [stabilityError, setStabilityError] = useState<string | null>(null);

  const streamCleanupRef = useRef<(() => void) | null>(null);

  const activeDataset = useMemo(
    () => datasets.find((d) => d.dataset_id === selectedDatasetId) ?? datasets[0] ?? null,
    [datasets, selectedDatasetId]
  );

  const allRings = useMemo(() => {
    if (result?.ring_results?.length) return result.ring_results.map((r) => r.ring_id);
    if (activeDataset?.all_rings?.length) return activeDataset.all_rings;
    return Array.from({ length: 81 }, (_, i) => 100 + i);
  }, [result, activeDataset]);

  const effectiveRedlines = result?.redline_hits ?? liveRedlines;
  const effectiveSections = result?.countermeasure_sections ?? liveSections;
  const isRunning = !isReplaying && RUNNING_STATES.has(runStatus);
  const isAwaitingVision = !isReplaying && runStatus === 'AWAITING_VISION_CONFIRM';

  const pendingVisionCount = useMemo(
    () => visionItems.filter((v) => v.status === 'PENDING_CONFIRM' || v.needs_confirm).length,
    [visionItems]
  );

  const closeActiveStream = useCallback(() => {
    if (streamCleanupRef.current) {
      streamCleanupRef.current();
      streamCleanupRef.current = null;
    }
  }, []);

  const resetRunView = useCallback(() => {
    closeActiveStream();
    setIsReplaying(false);
    setRunStatus('IDLE');
    setActiveRunId(null);
    setCurrentRun(null);
    setResult(null);
    setReportMd(null);
    setReportAnchors([]);
    setArtifacts([]);
    setTraceData(null);
    setDiffData(null);
    setLlmCalls([]);
    setEvents([]);
    setLiveRingGrades([]);
    setAnomalyRings([]);
    setLiveRedlines([]);
    setLiveSections([]);
    setActiveTraceKey(null);
  }, [closeActiveStream]);

  const refreshRunsList = useCallback(
    async (withArchived = includeArchived) => {
      try {
        const res = await fetchRuns(withArchived);
        setRuns(res.runs);
        setCompareIds((prev) => {
          const valid = prev.filter((id) => res.runs.some((r) => r.run_id === id));
          if (valid.length === 2) return valid;
          const delivered = res.runs.filter((r) => r.status === 'DELIVERED');
          return (delivered.length >= 2 ? delivered : res.runs).slice(0, 2).map((r) => r.run_id);
        });
        return res;
      } catch {
        return { runs: [] as RunSummary[], active_run_id: null };
      }
    },
    [includeArchived]
  );

  const loadFullRunArtifacts = useCallback(async (runId: string) => {
    try {
      const [detail, trace, diff] = await Promise.all([
        fetchRunDetail(runId),
        fetchRunTrace(runId).catch(() => null),
        fetchRunDiff(runId).catch(() => null),
      ]);
      setCurrentRun(detail.run);
      setActiveRunId(detail.run.run_id);
      setRunStatus(detail.run.status);
      setResult(detail.result ?? null);
      setReportMd(detail.report_md ?? null);
      setReportAnchors(detail.report_anchors ?? []);
      setArtifacts(detail.artifacts ?? []);
      setLlmCalls(detail.llm_calls ?? []);
      if (detail.events?.length) setEvents(detail.events);
      if (detail.vision_items?.length) {
        setVisionItems(detail.vision_items);
      }
      setTraceData(trace);
      setDiffData(diff);
      setAnomalyRings([]);
      setLiveRingGrades([]);
      setLiveRedlines(detail.result?.redline_hits ?? []);
      setLiveSections(detail.result?.countermeasure_sections ?? []);
      if (detail.run.dataset_id) {
        setSelectedDatasetId(detail.run.dataset_id);
      }
      if (detail.result?.ring_results?.length) {
        const rings = detail.result.ring_results.map((r) => r.ring_id);
        setSelectedRingId((prev) => (prev !== null && rings.includes(prev) ? prev : rings[0]));
      }
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : '读取运行归档失败');
    }
  }, []);

  const handleStreamEvent = useCallback((ev: SseEventEnvelope, isReplayStream: boolean) => {
    setEvents((prev) => {
      if (prev.some((x) => x.seq === ev.seq && x.type === ev.type)) return prev;
      return [...prev, ev];
    });

    if (!isReplayStream && ev.state) {
      setRunStatus(ev.state);
    }

    const payload = ev.payload ?? {};
    if (Array.isArray(payload.ring_grades)) {
      setLiveRingGrades(payload.ring_grades as LiveRingGrade[]);
    }
    if (Array.isArray(payload.anomaly_rings)) {
      setAnomalyRings(payload.anomaly_rings as number[]);
    } else if (ev.type === 'deliver.done') {
      setAnomalyRings([]);
    }
    if (Array.isArray(payload.redline_hits)) {
      setLiveRedlines(payload.redline_hits as RedlineHit[]);
    }
    if (Array.isArray(payload.countermeasure_sections)) {
      setLiveSections(payload.countermeasure_sections as CountermeasureSection[]);
    }

    // Merge real-time vision item updates emitted on confirm / reject
    if (payload.vision_item && typeof payload.vision_item === 'object') {
      const updatedItem = payload.vision_item as VisionEvidence;
      if (updatedItem.photo_id) {
        setVisionItems((prev) => {
          const exists = prev.some((x) => x.photo_id === updatedItem.photo_id);
          return exists
            ? prev.map((x) => (x.photo_id === updatedItem.photo_id ? { ...x, ...updatedItem } : x))
            : [updatedItem, ...prev];
        });
      }
    }

    if (!isReplayStream && ev.type === 'vision.pending') {
      setRightTab('vision');
      setInspectorCollapsed(false);
    }
  }, []);

  const attachLiveRunStream = useCallback(
    (runId: string) => {
      closeActiveStream();
      setActiveRunId(runId);
      const url = getRunEventsUrl(runId);
      streamCleanupRef.current = subscribeEventStream(url, {
        onEvent: (ev) => handleStreamEvent(ev, false),
        onDone: () => {
          void loadFullRunArtifacts(runId);
          void refreshRunsList();
        },
        onError: (errMsg) => {
          setBannerError(errMsg);
          void loadFullRunArtifacts(runId);
        },
      });
    },
    [closeActiveStream, handleStreamEvent, loadFullRunArtifacts, refreshRunsList]
  );

  // Bootstrap initial state & reconnect active live run if present
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const [rRules, rDatasets, rPhotos, rRuns, rProviders] = await Promise.all([
          fetchRules().catch(() => null),
          fetchDatasets().catch(() => []),
          fetchDemoPhotos().catch(() => []),
          fetchRuns(false).catch(() => ({ runs: [] as RunSummary[], active_run_id: null })),
          fetchProviders().catch(() => null),
        ]);
        if (!alive) return;
        if (rRules) setRules(rRules);
        setDatasets(rDatasets);
        if (rDatasets.length > 0) setSelectedDatasetId(rDatasets[0].dataset_id);
        setDemoPhotos(rPhotos);
        setRuns(rRuns.runs);
        const delivered = rRuns.runs.filter((r) => r.status === 'DELIVERED');
        setCompareIds((delivered.length >= 2 ? delivered : rRuns.runs).slice(0, 2).map((r) => r.run_id));
        if (rProviders) setProvidersData(rProviders);

        if (rRuns.active_run_id) {
          setIsEntryView(false);
          await loadFullRunArtifacts(rRuns.active_run_id);
          attachLiveRunStream(rRuns.active_run_id);
        }
      } catch (err) {
        if (alive) setBannerError(err instanceof Error ? err.message : '初始化数据加载失败');
      }
    })();
    return () => {
      alive = false;
      closeActiveStream();
    };
  }, [attachLiveRunStream, closeActiveStream, loadFullRunArtifacts]);

  const startReplayByRunId = useCallback(
    (runId: string, speed: ReplaySpeed) => {
      closeActiveStream();
      setIsEntryView(false);
      setBannerError(null);
      setIsReplaying(true);
      setRightTab('timeline');
      setInspectorCollapsed(false);
      setEvents([]);
      setAnomalyRings([]);
      setLiveRingGrades([]);
      setActiveRunId(runId);

      const url = getRunReplayUrl(runId, speed);
      streamCleanupRef.current = subscribeEventStream(url, {
        onEvent: (ev) => handleStreamEvent(ev, true),
        onDone: () => {
          setIsReplaying(false);
          void loadFullRunArtifacts(runId);
          void refreshRunsList();
        },
        onError: (errMsg) => {
          setIsReplaying(false);
          setBannerError(errMsg);
          void loadFullRunArtifacts(runId);
        },
      });
    },
    [closeActiveStream, handleStreamEvent, loadFullRunArtifacts, refreshRunsList]
  );

  const handleExitReplay = useCallback(() => {
    closeActiveStream();
    setIsReplaying(false);
    if (activeRunId) {
      void loadFullRunArtifacts(activeRunId);
    }
  }, [activeRunId, closeActiveStream, loadFullRunArtifacts]);

  const findPreferredDeliveredRun = useCallback(
    (preferDatasetId?: string) => {
      const delivered = runs.filter((r) => r.status === 'DELIVERED');
      if (preferDatasetId) {
        const byDs =
          delivered.find((r) => r.dataset_id === preferDatasetId && r.is_preset) ??
          delivered.find((r) => r.dataset_id === preferDatasetId);
        if (byDs) return byDs;
      }
      return (
        delivered.find((r) => (r.preset_label || '').includes('E-401')) ??
        delivered.find((r) => r.dataset_id === 'case1_cecs81') ??
        delivered[0] ??
        null
      );
    },
    [runs]
  );

  const handleWatchOfficialReplay = useCallback(() => {
    const preferred =
      runs.find((r) => r.status === 'DELIVERED' && (r.preset_label || '').includes('E-401')) ??
      runs.find((r) => r.status === 'DELIVERED' && r.fault_mode === 'E-401') ??
      findPreferredDeliveredRun('case1_cecs81');
    if (preferred) {
      startReplayByRunId(preferred.run_id, replaySpeed);
    } else {
      setIsEntryView(false);
    }
  }, [runs, replaySpeed, findPreferredDeliveredRun, startReplayByRunId]);

  const handleEnterWorkbench = useCallback(() => {
    setIsEntryView(false);
    if (!currentRun) {
      const delivered = findPreferredDeliveredRun(selectedDatasetId);
      if (delivered) {
        void loadFullRunArtifacts(delivered.run_id);
      }
    }
  }, [currentRun, findPreferredDeliveredRun, selectedDatasetId, loadFullRunArtifacts]);

  const handleStartRun = useCallback(async () => {
    if (!selectedDatasetId) return;
    closeActiveStream();
    setBannerError(null);
    setIsEntryView(false);
    setIsReplaying(false);
    setRightTab('timeline');
    setInspectorCollapsed(false);
    setEvents([]);
    setResult(null);
    setReportMd(null);
    setReportAnchors([]);
    setArtifacts([]);
    setTraceData(null);
    setDiffData(null);
    setAnomalyRings([]);
    setLiveRingGrades([]);
    setLiveRedlines([]);
    setLiveSections([]);

    try {
      const created = await createRun({
        dataset_id: selectedDatasetId,
        rules_version: rules?.version,
        photo_ids: visionItems.map((v) => v.photo_id),
        fault_mode: faultMode,
      });
      setActiveRunId(created.run_id);
      setRunStatus(created.status);
      attachLiveRunStream(created.run_id);
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : '启动诊断任务失败');
    }
  }, [
    selectedDatasetId,
    rules?.version,
    visionItems,
    faultMode,
    closeActiveStream,
    attachLiveRunStream,
  ]);

  const handleCancelRun = useCallback(async () => {
    if (!activeRunId) return;
    try {
      await cancelRun(activeRunId);
      closeActiveStream();
      setRunStatus('CANCELLED');
      void refreshRunsList();
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : '终止任务失败');
    }
  }, [activeRunId, closeActiveStream, refreshRunsList]);

  const handleSelectDataset = useCallback(
    (dsId: string) => {
      resetRunView();
      setSelectedDatasetId(dsId);
      setFilterGrade('all');
      const ds = datasets.find((d) => d.dataset_id === dsId);
      if (ds?.all_rings?.length) {
        setSelectedRingId(ds.all_rings[0]);
      }
    },
    [datasets, resetRunView]
  );

  const handleUploadDataset = useCallback(
    async (
      file: File,
      options?: { outer_diameter_mm?: number; joint_type?: 'staggered' | 'straight' }
    ) => {
      setUploadingDataset(true);
      setBannerError(null);
      try {
        const ds = await uploadDataset(file, options);
        setDatasets((prev) => [ds, ...prev.filter((x) => x.dataset_id !== ds.dataset_id)]);
        resetRunView();
        setSelectedDatasetId(ds.dataset_id);
        if (ds.all_rings?.length) setSelectedRingId(ds.all_rings[0]);
      } catch (err) {
        setBannerError(err instanceof Error ? err.message : '导入检测表格失败');
      } finally {
        setUploadingDataset(false);
      }
    },
    [resetRunView]
  );

  const handleAnalyzeDemoPhoto = useCallback(async (photo: DemoPhotoItem) => {
    setAnalyzingPhoto(true);
    setBannerError(null);
    try {
      const analyzed = await analyzeDemoPhoto({
        demo_photo_id: photo.photo_id,
        ring_id: photo.demo_ring_id,
        block_id: photo.segment_code,
        mm_per_pixel: photo.mm_per_pixel,
      });
      const enriched: VisionEvidence = { ...analyzed, title_zh: photo.title_zh };
      setVisionItems((prev) => [
        enriched,
        ...prev.filter((x) => x.photo_id !== enriched.photo_id),
      ]);
      setSelectedPhotoId(enriched.photo_id);
      setSelectedRingId(enriched.ring_id);
      setFocusRingNonce((n) => n + 1);
      setRightTab('vision');
      setInspectorCollapsed(false);
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : '病害影像分析失败');
    } finally {
      setAnalyzingPhoto(false);
    }
  }, []);

  const handleUploadPhoto = useCallback(
    async (params: { file: File; ringId: number; blockId: string; scale: number | null }) => {
      setAnalyzingPhoto(true);
      setBannerError(null);
      try {
        const analyzed = await analyzeUploadedPhoto({
          file: params.file,
          ring_id: params.ringId,
          block_id: params.blockId,
          mm_per_pixel: params.scale,
        });
        setVisionItems((prev) => [
          analyzed,
          ...prev.filter((x) => x.photo_id !== analyzed.photo_id),
        ]);
        setSelectedPhotoId(analyzed.photo_id);
        setSelectedRingId(analyzed.ring_id);
        setFocusRingNonce((n) => n + 1);
        setRightTab('vision');
        setInspectorCollapsed(false);
      } catch (err) {
        setBannerError(err instanceof Error ? err.message : '上传实拍分析失败');
      } finally {
        setAnalyzingPhoto(false);
      }
    },
    []
  );

  const handleConfirmVision = useCallback(
    async (decision: {
      photo_id: string;
      action: 'confirm' | 'reject' | 'reopen';
      defect_type?: string;
      leakage_state?: number | null;
      mm_per_pixel?: number | null;
      width_mm?: number | null;
      area_m2?: number | null;
      diameter_mm?: number | null;
      depth_mm?: number | null;
      redline_code?: string | null;
      note?: string;
    }) => {
      if (!activeRunId || runStatus !== 'AWAITING_VISION_CONFIRM') return;
      setSubmittingVision(true);
      setBannerError(null);
      try {
        const res = await confirmVision(activeRunId, [decision]);
        setVisionItems(res.vision_items);
        if (res.remaining_pending === 0) {
          setRightTab('timeline');
        }
      } catch (err) {
        setBannerError(err instanceof Error ? err.message : '提交人工复核失败');
      } finally {
        setSubmittingVision(false);
      }
    },
    [activeRunId, runStatus]
  );

  const handleOpenCompare = useCallback(async () => {
    if (compareIds.length !== 2) return;
    setCompareModalOpen(true);
    setCompareResult(null);
    setCompareError(null);
    try {
      const res = await compareRuns(compareIds[0], compareIds[1]);
      setCompareResult(res);
    } catch (err) {
      setCompareError(err instanceof Error ? err.message : '运行一致性对比失败，请确保两条记录均为已验算交付状态');
    }
  }, [compareIds]);

  const handleRunStabilityBenchmark = useCallback(async () => {
    setStabilityModalOpen(true);
    setStabilityLoading(true);
    setStabilityData(null);
    setStabilityError(null);
    try {
      const res = await runStabilityBenchmark({
        dataset_id: selectedDatasetId || 'case1_cecs81',
        rules_version: rules?.version || 'cecs788_v1.0',
        repeats: 3,
      });
      setStabilityData(res);
      await refreshRunsList();
    } catch (err) {
      setStabilityError(
        err instanceof Error ? err.message : '3 轮确定性稳定性压测执行失败，请稍后重试'
      );
    } finally {
      setStabilityLoading(false);
    }
  }, [selectedDatasetId, rules?.version, refreshRunsList]);

  const handleOpenDiffModal = useCallback(async () => {
    if (!activeRunId) return;
    setDiffModalOpen(true);
    if (!diffData || diffData.run_id !== activeRunId) {
      try {
        const d = await fetchRunDiff(activeRunId);
        setDiffData(d);
      } catch {
        // handled cleanly inside modal
      }
    }
  }, [activeRunId, diffData]);

  const handleArchiveRun = useCallback(
    async (runId: string, archived: boolean) => {
      try {
        await archiveRun(runId, archived);
        await refreshRunsList(includeArchived);
      } catch (err) {
        setBannerError(err instanceof Error ? err.message : '更新归档状态失败');
      }
    },
    [includeArchived, refreshRunsList]
  );

  const handleToggleIncludeArchived = useCallback(
    async (next: boolean) => {
      setIncludeArchived(next);
      await refreshRunsList(next);
    },
    [refreshRunsList]
  );

  const handleSwitchRulesVersion = useCallback(async (version: string) => {
    try {
      const r = await fetchRules(version);
      setRules(r);
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : '切换规则版本失败');
    }
  }, []);

  const handleSelectRing = useCallback((ringId: number) => {
    setSelectedRingId(ringId);
    setActiveTraceKey(`ring:${ringId}`);
    setFocusRingNonce((n) => n + 1);
    setRightTab('report');
    setInspectorCollapsed(false);
  }, []);

  const handleSelectTraceKey = useCallback(
    (key: string) => {
      setActiveTraceKey(key);
      if (key.startsWith('ring:')) {
        const rid = Number(key.replace('ring:', ''));
        if (!Number.isNaN(rid)) {
          setSelectedRingId(rid);
          setFocusRingNonce((n) => n + 1);
        }
      } else if (key.startsWith('section:')) {
        const m = key.match(/^section:(\d+)-(\d+)$/);
        if (m) {
          const mid = Math.round((Number(m[1]) + Number(m[2])) / 2);
          const nearest = allRings.includes(mid)
            ? mid
            : allRings.find((r) => r >= Number(m[1]) && r <= Number(m[2])) ?? allRings[0];
          if (nearest !== undefined) {
            setSelectedRingId(nearest);
            setFocusRingNonce((n) => n + 1);
          }
        }
      }
    },
    [allRings]
  );

  const handleSelectCvBox = useCallback(
    (ringId: number, photoId?: string, severity?: string) => {
      if (isEntryView) setIsEntryView(false);
      setSelectedRingId(ringId);
      setActiveTraceKey(`ring:${ringId}`);
      setInspectorCollapsed(false);
      if (photoId) {
        const existing = visionItems.find((v) => v.photo_id === photoId);
        if (existing) {
          setSelectedPhotoId(existing.photo_id);
          setRightTab('vision');
          return;
        }
        const demo = demoPhotos.find((d) => d.photo_id === photoId);
        if (demo && severity === 'amber') {
          void handleAnalyzeDemoPhoto(demo);
          return;
        }
      }
      setRightTab(severity === 'amber' ? 'vision' : 'report');
    },
    [isEntryView, visionItems, demoPhotos, handleAnalyzeDemoPhoto]
  );

  const handleRunDemoAct = useCallback(
    (index: number) => {
      const act = DEMO_ACTS[index];
      if (!act) return;
      setDemoActIndex(index);
      setDemoCompletedIds((prev) => (prev.includes(act.id) ? prev : [...prev, act.id]));

      if (act.id === 'act1') {
        if (viewMode === 'unfold2d' && !webglFailed) setViewMode('hybrid');
        handleWatchOfficialReplay();
      } else if (act.id === 'act2') {
        const p06 = demoPhotos.find((p) => p.photo_id === 'P06') ?? demoPhotos[0];
        if (p06) void handleAnalyzeDemoPhoto(p06);
      } else if (act.id === 'act3') {
        const run582 = findPreferredDeliveredRun('case2_shanghai582');
        if (run582) {
          closeActiveStream();
          setIsReplaying(false);
          void loadFullRunArtifacts(run582.run_id).then(() => {
            setSelectedRingId(120);
            setFocusRingNonce((n) => n + 1);
            setRightTab('report');
            setInspectorCollapsed(false);
          });
        } else {
          handleSelectDataset('case2_shanghai582');
        }
      } else if (act.id === 'act4') {
        const run81 = findPreferredDeliveredRun('case1_cecs81');
        if (run81 && currentRun?.run_id !== run81.run_id) {
          closeActiveStream();
          setIsReplaying(false);
          void loadFullRunArtifacts(run81.run_id).then(() => {
            setSelectedRingId(112);
            setActiveTraceKey('ring:112');
            setFocusRingNonce((n) => n + 1);
            setRightTab('report');
            setInspectorCollapsed(false);
          });
        } else {
          setSelectedRingId(112);
          setActiveTraceKey('ring:112');
          setFocusRingNonce((n) => n + 1);
          setRightTab('report');
          setInspectorCollapsed(false);
        }
      }
    },
    [
      viewMode,
      webglFailed,
      handleWatchOfficialReplay,
      demoPhotos,
      handleAnalyzeDemoPhoto,
      findPreferredDeliveredRun,
      closeActiveStream,
      loadFullRunArtifacts,
      handleSelectDataset,
      currentRun?.run_id,
    ]
  );

  const handleStartGuidedDemo = useCallback(() => {
    setIsEntryView(false);
    setDemoGuideOpen(true);
    handleRunDemoAct(0);
  }, [handleRunDemoAct]);

  const handleWebGLUnavailable = useCallback(() => {
    setWebglFailed(true);
    setViewMode('unfold2d');
  }, []);

  const handleOpenDrawer = useCallback((section: DrawerSection) => {
    setDrawerSection(section);
    setDrawerOpen(true);
  }, []);

  const hasDiff = (diffData?.revisions?.length ?? 0) > 0 || Boolean(currentRun && currentRun.rounds >= 1);

  return (
    <MotionConfig reducedMotion="user">
      <div className="flex h-dvh w-screen flex-col overflow-hidden bg-[#090B0F] text-[#F1F4F8]">
        {/* Top Single-Row Guided Control Bar (only in Workbench mode) */}
        {!isEntryView && (
          <TopControlBar
            datasetName={activeDataset?.name || '国标 81 环官方基准'}
            runStatus={runStatus}
            isRunning={isRunning}
            isAwaitingVision={isAwaitingVision}
            isReplaying={isReplaying}
            replaySpeed={replaySpeed}
            faultMode={faultMode}
            hasResult={Boolean(result)}
            mountedPhotoCount={visionItems.length}
            pendingVisionCount={pendingVisionCount}
            demoGuideOpen={demoGuideOpen}
            onBackToEntry={() => {
              setDrawerOpen(false);
              if (viewMode === 'unfold2d' && !webglFailed) setViewMode('hybrid');
              setIsEntryView(true);
            }}
            onOpenDrawer={handleOpenDrawer}
            onFocusTab={(tab) => {
              setRightTab(tab);
              setInspectorCollapsed(false);
            }}
            onChangeFaultMode={setFaultMode}
            onChangeReplaySpeed={(spd) => {
              setReplaySpeed(spd);
              if (isReplaying && activeRunId) {
                startReplayByRunId(activeRunId, spd);
              }
            }}
            onStartRun={() => void handleStartRun()}
            onCancelRun={() => void handleCancelRun()}
            onExitReplay={handleExitReplay}
            onTriggerReplay={handleWatchOfficialReplay}
            onToggleDemoGuide={() => setDemoGuideOpen((v) => !v)}
            onOpenRules={() => setRulesModalOpen(true)}
            onOpenProviders={() => setProvidersModalOpen(true)}
          />
        )}

        {/* Strict 2-Column Docked Workbench Body (Zero Overlap between Stage & Inspector) */}
        <div className="relative flex min-h-0 flex-1 overflow-hidden">
          <CenterCanvasArea
            allRings={allRings}
            result={result}
            liveRingGrades={liveRingGrades}
            anomalyRings={anomalyRings}
            redlineHits={effectiveRedlines}
            countermeasureSections={effectiveSections}
            visionItems={visionItems}
            currentRun={currentRun}
            events={events}
            runStatus={runStatus}
            isRunning={isRunning}
            isReplaying={isReplaying}
            hasDiff={hasDiff}
            viewMode={viewMode}
            showCvBoxes={showCvBoxes}
            webglFailed={webglFailed}
            filterGrade={filterGrade}
            selectedRingId={selectedRingId}
            isEntryView={isEntryView}
            inspectorCollapsed={inspectorCollapsed}
            demoGuideOpen={demoGuideOpen}
            demoActIndex={demoActIndex}
            demoCompletedIds={demoCompletedIds}
            resetCameraNonce={resetCameraNonce}
            focusRingNonce={focusRingNonce}
            onSelectRing={handleSelectRing}
            onSelectCvBox={handleSelectCvBox}
            onChangeViewMode={setViewMode}
            onToggleCvBoxes={() => setShowCvBoxes((v) => !v)}
            onResetCamera={() => setResetCameraNonce((n) => n + 1)}
            onChangeFilter={setFilterGrade}
            onJumpRing={(rid) => {
              setSelectedRingId(rid);
              setActiveTraceKey(`ring:${rid}`);
              setFocusRingNonce((n) => n + 1);
              setRightTab('report');
              setInspectorCollapsed(false);
            }}
            onInvalidRingJump={(msg) => setBannerError(msg)}
            onClickKpiTrace={(traceKey, focusRing) => {
              handleSelectTraceKey(traceKey);
              if (focusRing) {
                setSelectedRingId(focusRing);
                setFocusRingNonce((n) => n + 1);
              }
              setRightTab('report');
              setInspectorCollapsed(false);
            }}
            onOpenDiffModal={() => void handleOpenDiffModal()}
            onFocusVisionTab={() => {
              setRightTab('vision');
              setInspectorCollapsed(false);
            }}
            onCancelRun={() => void handleCancelRun()}
            onExpandInspector={() => setInspectorCollapsed(false)}
            onRunDemoAct={handleRunDemoAct}
            onSelectDemoAct={setDemoActIndex}
            onCloseDemoGuide={() => setDemoGuideOpen(false)}
            onWebGLUnavailable={handleWebGLUnavailable}
          />

          {!isEntryView && (
            <RightDrawer
              activeTab={rightTab}
              collapsed={inspectorCollapsed}
              runStatus={runStatus}
              events={events}
              visionItems={visionItems}
              demoPhotos={demoPhotos}
              rules={rules}
              selectedPhotoId={selectedPhotoId}
              selectedRingId={selectedRingId}
              activeTraceKey={activeTraceKey}
              currentRun={currentRun}
              result={result}
              reportMd={reportMd}
              reportAnchors={reportAnchors}
              artifacts={artifacts}
              traceData={traceData}
              diffData={diffData}
              llmCalls={llmCalls}
              submittingVision={submittingVision}
              analyzingPhoto={analyzingPhoto}
              onChangeTab={setRightTab}
              onToggleCollapse={() => setInspectorCollapsed((v) => !v)}
              onSelectPhoto={(pid, rid) => {
                setSelectedPhotoId(pid);
                setSelectedRingId(rid);
                setFocusRingNonce((n) => n + 1);
              }}
              onAnalyzeDemoPhoto={(p) => void handleAnalyzeDemoPhoto(p)}
              onConfirmVision={(d) => void handleConfirmVision(d)}
              onStartRunWithPhotos={() => void handleStartRun()}
              onTriggerReplay={handleWatchOfficialReplay}
              onFocusRing={(rid) => {
                setSelectedRingId(rid);
                setActiveTraceKey(`ring:${rid}`);
                setFocusRingNonce((n) => n + 1);
                if (viewMode === 'unfold2d' && !webglFailed) setViewMode('hybrid');
              }}
              onSelectTraceKey={handleSelectTraceKey}
              onOpenDiffModal={() => void handleOpenDiffModal()}
            />
          )}
        </div>

        {/* 1-Screen Poster Entry Overlay */}
        <EntryOverlay
          visible={isEntryView}
          rulesVersion={rules?.version || 'cecs788_v1.0'}
          outerDiameterMm={activeDataset?.outer_diameter_mm || 6200}
          ringWidthMm={activeDataset?.ring_width_mm || 1200}
          ringCount={allRings.length}
          onEnterWorkbench={handleEnterWorkbench}
          onStartGuidedDemo={handleStartGuidedDemo}
          onOpenRules={() => setRulesModalOpen(true)}
        />

        {/* Slide-Over Workspace Drawer (Datasets / Photos / History) */}
        {!isEntryView && (
          <LeftSidebar
            drawerOpen={drawerOpen}
            drawerSection={drawerSection}
            datasets={datasets}
            selectedDatasetId={selectedDatasetId}
            demoPhotos={demoPhotos}
            visionItems={visionItems}
            runs={runs}
            activeRunId={activeRunId}
            compareIds={compareIds}
            includeArchived={includeArchived}
            uploadingDataset={uploadingDataset}
            analyzingPhoto={analyzingPhoto}
            runningStability={stabilityLoading}
            onChangeSection={setDrawerSection}
            onCloseDrawer={() => setDrawerOpen(false)}
            onSelectDataset={handleSelectDataset}
            onUploadDataset={(f, opts) => void handleUploadDataset(f, opts)}
            onAnalyzeDemoPhoto={(p) => void handleAnalyzeDemoPhoto(p)}
            onUploadPhoto={(p) => void handleUploadPhoto(p)}
            onSelectVisionItem={(pid, rid) => {
              setSelectedPhotoId(pid);
              setSelectedRingId(rid);
              setFocusRingNonce((n) => n + 1);
              setRightTab('vision');
              setInspectorCollapsed(false);
            }}
            onViewRun={(rid) => {
              closeActiveStream();
              setIsReplaying(false);
              void loadFullRunArtifacts(rid);
            }}
            onReplayRun={(rid) => startReplayByRunId(rid, replaySpeed)}
            onArchiveRun={(rid, arch) => void handleArchiveRun(rid, arch)}
            onToggleIncludeArchived={(next) => void handleToggleIncludeArchived(next)}
            onToggleCompareId={(rid) =>
              setCompareIds((prev) =>
                prev.includes(rid)
                  ? prev.filter((x) => x !== rid)
                  : prev.length >= 2
                  ? [prev[1], rid]
                  : [...prev, rid]
              )
            }
            onOpenCompare={() => void handleOpenCompare()}
            onRunStabilityBenchmark={() => void handleRunStabilityBenchmark()}
          />
        )}

        {/* Non-blocking Error Toast with One-Click Offline Fallback */}
        {bannerError && (
          <div
            role="alert"
            className="glass-surface fixed left-1/2 top-[62px] z-40 flex max-w-[min(640px,calc(100vw-32px))] -translate-x-1/2 flex-wrap items-center gap-2.5 rounded-[9px] border-[#E5484D]/55 bg-[#1B1115]/95 px-3.5 py-2 text-[12px] text-[#FECACA]"
          >
            <span className="flex-1">{bannerError}</span>
            <button
              type="button"
              onClick={() => {
                setBannerError(null);
                handleWatchOfficialReplay();
              }}
              className="rounded border border-[#3E9B76]/50 bg-[#3E9B76]/18 px-2 py-0.5 text-[11px] font-medium text-[#A7F3D0] hover:bg-[#3E9B76]/28"
            >
              切换离线自愈回放
            </button>
            <button
              type="button"
              onClick={() => setBannerError(null)}
              className="rounded px-1.5 py-0.5 text-[11px] text-[#FCA5A5] hover:bg-white/10"
            >
              关闭
            </button>
          </div>
        )}

        {/* 4 Native <dialog> Modals */}
        <ProviderConfigModal
          open={providersModalOpen}
          data={providersData}
          onClose={() => setProvidersModalOpen(false)}
          onUpdated={setProvidersData}
        />
        <CodeDiffModal
          open={diffModalOpen}
          diffData={diffData}
          onClose={() => setDiffModalOpen(false)}
        />
        <CompareRunsModal
          open={compareModalOpen}
          data={compareResult}
          error={compareError}
          onClose={() => setCompareModalOpen(false)}
        />
        <RulesModal
          open={rulesModalOpen}
          rules={rules}
          onSwitchVersion={(ver) => void handleSwitchRulesVersion(ver)}
          onClose={() => setRulesModalOpen(false)}
        />
        <StabilityBenchmarkModal
          open={stabilityModalOpen}
          loading={stabilityLoading}
          data={stabilityData}
          error={stabilityError}
          onClose={() => setStabilityModalOpen(false)}
        />
      </div>
    </MotionConfig>
  );
}

export default App;
