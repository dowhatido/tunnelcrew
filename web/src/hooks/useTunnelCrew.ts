import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
  subscribeEventStream,
  uploadDataset,
} from '../api';
import type {
  ArtifactMeta,
  CompareRunsResponse,
  DatasetSummary,
  DemoPhotoItem,
  DiffResponse,
  EvalResultBundle,
  GradeFilter,
  LiveRingGrade,
  LlmCallAudit,
  ProvidersResponse,
  ReportAnchor,
  ReplaySpeed,
  RulesResponse,
  RunDetailResponse,
  RunSummary,
  SseEventEnvelope,
  TraceEntry,
  TraceResponse,
  ViewMode,
  VisionEvidence,
} from '../types';

export type MainPage = 'workbench' | 'report' | 'tools';

export function useTunnelCrew() {
  const [activePage, setActivePage] = useState<MainPage>('workbench');

  // 基础数据
  const [datasets, setDatasets] = useState<DatasetSummary[]>([]);
  const [selectedDatasetId, setSelectedDatasetId] = useState<string>('photo_only_clean');
  const [demoPhotos, setDemoPhotos] = useState<DemoPhotoItem[]>([]);
  const [runs, setRuns] = useState<RunSummary[]>([]);
  const [rules, setRules] = useState<RulesResponse | null>(null);
  const [providers, setProviders] = useState<ProvidersResponse | null>(null);

  // 运行态与结果态
  const [activeRunId, setActiveRunId] = useState<string | null>(null);
  const [runStatus, setRunStatus] = useState<string>('IDLE');
  const [isArchivedPreview, setIsArchivedPreview] = useState<boolean>(false);
  const [isReplaying, setIsReplaying] = useState<boolean>(false);
  const [replaySpeed, setReplaySpeed] = useState<ReplaySpeed>('2');
  const [faultMode, setFaultMode] = useState<string>('none');
  const [events, setEvents] = useState<SseEventEnvelope[]>([]);
  const [runDetail, setRunDetail] = useState<RunDetailResponse | null>(null);
  const [traceData, setTraceData] = useState<TraceResponse | null>(null);
  const [diffData, setDiffData] = useState<DiffResponse | null>(null);
  const [compareData, setCompareData] = useState<CompareRunsResponse | null>(null);

  // 实时环与异常
  const [liveRingGrades, setLiveRingGrades] = useState<LiveRingGrade[]>([]);
  const [anomalyRings, setAnomalyRings] = useState<number[]>([]);

  // 影像挂载与人工确认
  const [visionItems, setVisionItems] = useState<VisionEvidence[]>([]);
  const [selectedPhotoId, setSelectedPhotoId] = useState<string | null>(null);
  const [analyzingPhoto, setAnalyzingPhoto] = useState<boolean>(false);
  const [uploadingDataset, setUploadingDataset] = useState<boolean>(false);

  // 3D/2D 视图与选中环
  const [viewMode, setViewMode] = useState<ViewMode>('hybrid');
  const [showCvBoxes, setShowCvBoxes] = useState<boolean>(true);
  const [filterGrade, setFilterGrade] = useState<GradeFilter>('all');
  const [selectedRingId, setSelectedRingId] = useState<number | null>(122);
  const [selectedTraceId, setSelectedTraceId] = useState<string | null>(null);
  const [resetCameraNonce, setResetCameraNonce] = useState<number>(0);
  const [focusRingNonce, setFocusRingNonce] = useState<number>(0);
  const [fullscreen3D, setFullscreen3D] = useState<boolean>(false);
  const [webglUnavailable, setWebglUnavailable] = useState<boolean>(false);

  // 弹窗与提示
  const [diffModalOpen, setDiffModalOpen] = useState<boolean>(false);
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [bannerInfo, setBannerInfo] = useState<string | null>(null);
  const [loadingInit, setLoadingInit] = useState<boolean>(true);

  const streamUnsubRef = useRef<(() => void) | null>(null);

  const closeActiveStream = useCallback(() => {
    if (streamUnsubRef.current) {
      streamUnsubRef.current();
      streamUnsubRef.current = null;
    }
  }, []);

  const refreshRunsList = useCallback(async () => {
    try {
      const resp = await fetchRuns(true);
      setRuns(resp.runs);
    } catch {
      // ignore transient refresh failure
    }
  }, []);

  const refreshProviders = useCallback(async () => {
    try {
      const p = await fetchProviders();
      setProviders(p);
    } catch {
      // ignore
    }
  }, []);

  const loadRunFullArtifacts = useCallback(
    async (runId: string, opts?: { switchDataset?: boolean; markPreview?: boolean }) => {
      try {
        const [detail, trace, diff] = await Promise.all([
          fetchRunDetail(runId),
          fetchRunTrace(runId).catch(() => null),
          fetchRunDiff(runId).catch(() => null),
        ]);
        setRunDetail(detail);
        setTraceData(trace);
        setDiffData(diff);
        setActiveRunId(runId);
        setRunStatus(detail.run.status || 'DELIVERED');
        if (opts?.markPreview !== undefined) {
          setIsArchivedPreview(opts.markPreview);
        }
        if (detail.events?.length) {
          setEvents(detail.events);
        }
        if (detail.vision_items) {
          setVisionItems(detail.vision_items);
          const pending = detail.vision_items.find((v) => v.needs_confirm && v.status === 'PENDING_CONFIRM');
          setSelectedPhotoId(pending?.photo_id ?? detail.vision_items[0]?.photo_id ?? null);
        }
        if (opts?.switchDataset !== false && detail.run.dataset_id) {
          setSelectedDatasetId(detail.run.dataset_id);
        }
        const firstG5 = detail.result?.ring_results?.find((r) => r.thir === 5);
        if (firstG5) {
          setSelectedRingId(firstG5.ring_id);
          setSelectedTraceId(`ring_${firstG5.ring_id}`);
        }
        const rejEvents = (detail.events || []).filter((e) => e.type === 'route.rejected');
        const anom: number[] = [];
        for (const ev of rejEvents) {
          const rings = (ev.payload?.mismatch_rings as number[] | undefined) || [];
          for (const r of rings) if (typeof r === 'number' && !anom.includes(r)) anom.push(r);
        }
        setAnomalyRings(anom);
      } catch (err) {
        setBannerError(err instanceof Error ? err.message : '读取评估详情失败');
      }
    },
    []
  );

  const handleIncomingEvent = useCallback(
    (ev: SseEventEnvelope) => {
      setEvents((prev) => {
        if (prev.some((x) => x.seq === ev.seq && x.run_id === ev.run_id && x.type === ev.type)) {
          return prev;
        }
        return [...prev, ev];
      });
      if (ev.state) {
        setRunStatus(ev.state);
      }
      if (ev.type === 'verify.result' || ev.type === 'exec.done') {
        const rings = ev.payload?.ring_grades as LiveRingGrade[] | undefined;
        if (Array.isArray(rings) && rings.length > 0) {
          setLiveRingGrades(rings);
        }
      }
      if (ev.type === 'route.rejected') {
        const mis = ev.payload?.mismatch_rings as number[] | undefined;
        if (Array.isArray(mis)) setAnomalyRings(mis);
      }
      if (ev.type === 'vision.pending' && ev.run_id) {
        void loadRunFullArtifacts(ev.run_id, { switchDataset: false, markPreview: false });
      }
      if (ev.type === 'deliver.done' || ev.type === 'run.failed' || ev.type === 'run.cancelled') {
        setIsReplaying(false);
        if (ev.run_id) {
          void loadRunFullArtifacts(ev.run_id, { switchDataset: false, markPreview: false });
        }
        void refreshRunsList();
      }
      if (ev.type === 'replay.done') {
        setIsReplaying(false);
        if (ev.run_id) {
          void loadRunFullArtifacts(ev.run_id, { switchDataset: false, markPreview: true });
        }
      }
    },
    [loadRunFullArtifacts, refreshRunsList]
  );

  const attachLiveRunStream = useCallback(
    (runId: string) => {
      closeActiveStream();
      setIsReplaying(false);
      const unsub = subscribeEventStream(getRunEventsUrl(runId), {
        onEvent: handleIncomingEvent,
        onDone: () => {
          void refreshRunsList();
        },
        onError: (msg) => {
          setBannerInfo(msg);
        },
      });
      streamUnsubRef.current = unsub;
    },
    [closeActiveStream, handleIncomingEvent, refreshRunsList]
  );

  // 初始化加载
  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const [dsList, photos, runsResp, rulesResp, provResp] = await Promise.all([
          fetchDatasets(),
          fetchDemoPhotos(),
          fetchRuns(true),
          fetchRules(),
          fetchProviders().catch(() => null),
        ]);
        if (!mounted) return;
        setDatasets(dsList);
        setDemoPhotos(photos);
        setRuns(runsResp.runs);
        setRules(rulesResp);
        setProviders(provResp);

        // 默认进入纯净「现场实拍影像独立评估」准备态，绝不把国标 81 环例题当用户测试集
        const photoOnlyDs = dsList.find((d) => d.dataset_id === 'photo_only_clean') ?? dsList[0];
        if (photoOnlyDs) {
          setSelectedDatasetId(photoOnlyDs.dataset_id);
          setSelectedRingId(photoOnlyDs.all_rings?.[7] ?? photoOnlyDs.all_rings?.[0] ?? null);
        }
      } catch (err) {
        if (mounted) {
          setBannerError(err instanceof Error ? err.message : '初始化数据加载失败，请确认本地服务已启动');
        }
      } finally {
        if (mounted) setLoadingInit(false);
      }
    })();

    return () => {
      mounted = false;
      closeActiveStream();
    };
  }, [closeActiveStream, loadRunFullArtifacts]);

  const resetRunView = useCallback(
    (opts?: { clearPhotos?: boolean }) => {
      closeActiveStream();
      setActiveRunId(null);
      setRunStatus('IDLE');
      setIsArchivedPreview(false);
      setIsReplaying(false);
      setEvents([]);
      setRunDetail(null);
      setTraceData(null);
      setDiffData(null);
      setLiveRingGrades([]);
      setAnomalyRings([]);
      setSelectedTraceId(null);
      if (opts?.clearPhotos) {
        setVisionItems([]);
        setSelectedPhotoId(null);
      }
    },
    [closeActiveStream]
  );

  // 修复断链 1 & 2：切换算例时清理旧照片，防跨算例串台
  const handleSelectDataset = useCallback(
    (dsId: string) => {
      resetRunView({ clearPhotos: true });
      setSelectedDatasetId(dsId);
      setFilterGrade('all');
      const ds = datasets.find((d) => d.dataset_id === dsId);
      if (ds?.all_rings?.length) {
        setSelectedRingId(ds.all_rings[0]);
      }
      setBannerError(null);
      setBannerInfo(null);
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
        resetRunView({ clearPhotos: true });
        setSelectedDatasetId(ds.dataset_id);
        if (ds.all_rings?.length) setSelectedRingId(ds.all_rings[0]);
        setBannerInfo(`已导入「${ds.name}」（共 ${ds.ring_count} 环），点击「开始诊断」即可启动多智能体评估。`);
      } catch (err) {
        setBannerError(err instanceof Error ? err.message : '导入检测台账失败');
      } finally {
        setUploadingDataset(false);
      }
    },
    [resetRunView]
  );

  const handleMountDemoPhoto = useCallback(
    async (demo: DemoPhotoItem) => {
      setAnalyzingPhoto(true);
      setBannerError(null);
      try {
        const ds = datasets.find((d) => d.dataset_id === selectedDatasetId);
        const safeRing =
          ds && ds.all_rings.includes(demo.demo_ring_id)
            ? demo.demo_ring_id
            : ds?.all_rings?.[Math.min(22, (ds.all_rings.length || 1) - 1)] ?? demo.demo_ring_id;
        const ev = await analyzeDemoPhoto({
          demo_photo_id: demo.photo_id,
          ring_id: safeRing,
          block_id: demo.segment_code,
          mm_per_pixel: demo.mm_per_pixel,
        });
        setVisionItems((prev) => [ev, ...prev.filter((x) => x.photo_id !== ev.photo_id)]);
        setSelectedPhotoId(ev.photo_id);
        setSelectedRingId(ev.ring_id);
        setBannerInfo(`已挂载现场照片「${demo.title_zh}」（第 ${ev.ring_id} 环），启动诊断后将自动进入识别与确认。`);
      } catch (err) {
        setBannerError(err instanceof Error ? err.message : '病害照片分析失败');
      } finally {
        setAnalyzingPhoto(false);
      }
    },
    [datasets, selectedDatasetId]
  );

  const handleUploadPhoto = useCallback(
    async (file: File, ringId: number, blockId: string, mmPerPixel: number | null) => {
      setAnalyzingPhoto(true);
      setBannerError(null);
      try {
        const ev = await analyzeUploadedPhoto({
          file,
          ring_id: ringId,
          block_id: blockId,
          mm_per_pixel: mmPerPixel,
        });
        setVisionItems((prev) => [ev, ...prev.filter((x) => x.photo_id !== ev.photo_id)]);
        setSelectedPhotoId(ev.photo_id);
        setSelectedRingId(ev.ring_id);
        setBannerInfo(`已挂载自定义照片（第 ${ev.ring_id} 环 ${ev.block_id} 块）。`);
      } catch (err) {
        setBannerError(err instanceof Error ? err.message : '上传照片识别失败');
      } finally {
        setAnalyzingPhoto(false);
      }
    },
    []
  );

  // 修复断链 1：支持单张移除和一键清空照片
  const handleRemovePhoto = useCallback((photoId: string) => {
    setVisionItems((prev) => {
      const next = prev.filter((x) => x.photo_id !== photoId);
      setSelectedPhotoId((cur) => (cur === photoId ? next[0]?.photo_id ?? null : cur));
      return next;
    });
  }, []);

  const handleClearPhotos = useCallback(() => {
    setVisionItems([]);
    setSelectedPhotoId(null);
  }, []);

  const handleStartRun = useCallback(
    async (overrideFaultMode?: string, overridePhotoIds?: string[], overrideDatasetId?: string) => {
      const mode = overrideFaultMode ?? faultMode;
      const targetDsId = overrideDatasetId ?? selectedDatasetId;
      const photoIds = overridePhotoIds ?? visionItems.map((v) => v.photo_id);
      if (targetDsId === 'photo_only_clean' && photoIds.length === 0) {
        setBannerError('请先拖入现场病害照片或检测数据表，或点击下方标准算例按钮进行验算体验。');
        return;
      }
      if (overrideDatasetId) {
        setSelectedDatasetId(overrideDatasetId);
      }
      setBannerError(null);
      setBannerInfo(null);
      closeActiveStream();
      setIsArchivedPreview(false);
      setIsReplaying(false);
      setRunDetail(null);
      setTraceData(null);
      setDiffData(null);
      setEvents([]);
      setLiveRingGrades([]);
      setAnomalyRings([]);
      setRunStatus('QUEUED');
      setActivePage('workbench');

      try {
        const created = await createRun({
          dataset_id: targetDsId,
          rules_version: rules?.version,
          photo_ids: photoIds,
          fault_mode: mode,
        });
        setActiveRunId(created.run_id);
        setRunStatus(created.status || 'QUEUED');
        attachLiveRunStream(created.run_id);
        void refreshRunsList();
      } catch (err) {
        setRunStatus('IDLE');
        setBannerError(err instanceof Error ? err.message : '启动诊断失败');
      }
    },
    [attachLiveRunStream, closeActiveStream, faultMode, refreshRunsList, rules?.version, selectedDatasetId, visionItems]
  );

  // 一键体验：自动挂载 1 张真实裂缝现场图并立即在纯净隧道上独立诊断
  const handleQuickDemoWithPhoto = useCallback(async () => {
    const demo = demoPhotos[0];
    if (!demo) {
      await handleStartRun('none', [], 'case1_cecs81');
      return;
    }
    setAnalyzingPhoto(true);
    setBannerError(null);
    try {
      const ev = await analyzeDemoPhoto({
        demo_photo_id: demo.photo_id,
        ring_id: 8,
        block_id: demo.segment_code,
        mm_per_pixel: demo.mm_per_pixel,
      });
      setVisionItems([ev]);
      setSelectedPhotoId(ev.photo_id);
      setSelectedRingId(ev.ring_id);
      setAnalyzingPhoto(false);
      await handleStartRun('none', [ev.photo_id], 'photo_only_clean');
    } catch (err) {
      setAnalyzingPhoto(false);
      setBannerError(err instanceof Error ? err.message : '挂载示例照片失败');
    }
  }, [demoPhotos, handleStartRun]);

  const handleCancelRun = useCallback(async () => {
    if (!activeRunId) return;
    try {
      await cancelRun(activeRunId);
      closeActiveStream();
      setRunStatus('CANCELLED');
      setBannerInfo('已手动终止本次评估。');
      void refreshRunsList();
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : '终止任务失败');
    }
  }, [activeRunId, closeActiveStream, refreshRunsList]);

  const handleStartReplay = useCallback(
    (runId: string, speed?: ReplaySpeed) => {
      const sp = speed ?? replaySpeed;
      closeActiveStream();
      setActivePage('workbench');
      setActiveRunId(runId);
      setIsReplaying(true);
      setIsArchivedPreview(true);
      setRunStatus('REPLAYING');
      setEvents([]);
      setLiveRingGrades([]);
      setAnomalyRings([]);
      setBannerError(null);
      setBannerInfo('正在回放本次多智能体协作与查错重算全过程。');
      const unsub = subscribeEventStream(getRunReplayUrl(runId, sp), {
        onEvent: handleIncomingEvent,
        onDone: () => setIsReplaying(false),
        onError: (msg) => {
          setIsReplaying(false);
          setBannerInfo(msg);
        },
      });
      streamUnsubRef.current = unsub;
    },
    [closeActiveStream, handleIncomingEvent, replaySpeed]
  );

  // 修复断链 3：多图人工复核签完自动跳下一张待确认，全部签完自动继续流转
  const handleConfirmPhotoDecision = useCallback(
    async (
      photoId: string,
      action: 'confirm' | 'reject' | 'reopen',
      fields: {
        defect_type?: string;
        leakage_state?: number | null;
        mm_per_pixel?: number | null;
        width_mm?: number | null;
        length_m?: number | null;
        area_m2?: number | null;
        diameter_mm?: number | null;
        depth_mm?: number | null;
        redline_code?: string | null;
        note?: string;
      }
    ) => {
      if (!activeRunId) return;
      setBannerError(null);
      try {
        const res = await confirmVision(activeRunId, [{ photo_id: photoId, action, ...fields }]);
        setVisionItems(res.vision_items);
        setRunStatus(res.status);

        const nextPending = res.vision_items.find(
          (v) => v.photo_id !== photoId && v.needs_confirm && v.status === 'PENDING_CONFIRM'
        );
        if (nextPending) {
          setSelectedPhotoId(nextPending.photo_id);
          setBannerInfo(`已处理 1 张照片，自动切换至下一张待确认照片（还剩 ${res.remaining_pending} 张）。`);
        } else if (res.remaining_pending === 0 && action !== 'reopen') {
          setBannerInfo('全部现场照片已确认完成，多智能体已自动继续完成剩余计算与报告汇总。');
          attachLiveRunStream(activeRunId);
        } else {
          setBannerInfo(action === 'reopen' ? '已重新打开该照片的复核状态。' : '已保存人工复核决定。');
        }
        void refreshRunsList();
      } catch (err) {
        setBannerError(err instanceof Error ? err.message : '提交人工确认失败');
      }
    },
    [activeRunId, attachLiveRunStream, refreshRunsList]
  );

  const handleOpenHistoryRun = useCallback(
    async (runId: string) => {
      closeActiveStream();
      setIsReplaying(false);
      setBannerError(null);
      setBannerInfo(null);
      await loadRunFullArtifacts(runId, { switchDataset: true, markPreview: true });
      setActivePage('workbench');
    },
    [closeActiveStream, loadRunFullArtifacts]
  );

  const handleArchiveToggle = useCallback(
    async (runId: string, archived: boolean) => {
      try {
        await archiveRun(runId, archived);
        await refreshRunsList();
      } catch (err) {
        setBannerError(err instanceof Error ? err.message : '归档状态更新失败');
      }
    },
    [refreshRunsList]
  );

  const handleCompareRuns = useCallback(async (runA: string, runB: string) => {
    setBannerError(null);
    try {
      const resp = await compareRuns(runA, runB);
      setCompareData(resp);
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : '对比两次评估失败');
    }
  }, []);

  const handleFocusRing = useCallback((ringId: number) => {
    setSelectedRingId(ringId);
    setSelectedTraceId(`ring_${ringId}`);
    setFocusRingNonce((n) => n + 1);
  }, []);

  const handleJumpToRingFromReport = useCallback(
    (ringId: number) => {
      setActivePage('workbench');
      handleFocusRing(ringId);
    },
    [handleFocusRing]
  );

  const handleNewDiagnosis = useCallback(() => {
    resetRunView({ clearPhotos: true });
    setSelectedDatasetId('photo_only_clean');
    setSelectedRingId(8);
    setActivePage('workbench');
    setBannerError(null);
    setBannerInfo(null);
  }, [resetRunView]);

  // 派生状态
  const currentDataset = useMemo(
    () => datasets.find((d) => d.dataset_id === selectedDatasetId) ?? datasets[0] ?? null,
    [datasets, selectedDatasetId]
  );

  // 为当前算例查找库内最新归档（纯净照片模式时默认指向 81 环预置归档供快速查看成品）
  const availablePresetForDataset = useMemo(() => {
    if (runDetail?.result) return null;
    const lookupDs = selectedDatasetId === 'photo_only_clean' ? 'case1_cecs81' : selectedDatasetId;
    return (
      runs.find(
        (r) => r.dataset_id === lookupDs && r.status === 'DELIVERED' && (r.rounds > 1 || r.is_preset)
      ) ??
      runs.find((r) => r.dataset_id === lookupDs && r.status === 'DELIVERED') ??
      null
    );
  }, [runDetail?.result, runs, selectedDatasetId]);

  const resultBundle: EvalResultBundle | null = runDetail?.result ?? null;
  const ringResults = resultBundle?.ring_results ?? [];
  const countermeasureSections = resultBundle?.countermeasure_sections ?? [];
  const redlineHits = resultBundle?.redline_hits ?? [];
  const reportMd = runDetail?.report_md ?? '';
  const reportAnchors: ReportAnchor[] = runDetail?.report_anchors ?? [];
  const artifacts: ArtifactMeta[] = runDetail?.artifacts ?? [];
  const llmCalls: LlmCallAudit[] = runDetail?.llm_calls ?? [];

  const pendingVisionItems = useMemo(
    () =>
      activeRunId && runStatus === 'AWAITING_VISION_CONFIRM'
        ? visionItems.filter((v) => v.needs_confirm && v.status === 'PENDING_CONFIRM')
        : [],
    [activeRunId, runStatus, visionItems]
  );

  const isRunning = useMemo(
    () =>
      [
        'QUEUED',
        'VALIDATING_INPUT',
        'PLANNING',
        'GENERATING',
        'STATIC_CHECKING',
        'EXECUTING',
        'VERIFYING',
        'ROUTING',
        'SYNTHESIZING',
        'REPLAYING',
      ].includes(runStatus),
    [runStatus]
  );

  const isAwaitingVision = Boolean(activeRunId) && runStatus === 'AWAITING_VISION_CONFIRM';

  const selectedRingResult = useMemo(
    () => ringResults.find((r) => r.ring_id === selectedRingId) ?? null,
    [ringResults, selectedRingId]
  );

  const activeTraceEntry: TraceEntry | null = useMemo(() => {
    if (!traceData?.traces) return null;
    if (selectedTraceId && traceData.traces[selectedTraceId]) {
      return traceData.traces[selectedTraceId];
    }
    if (selectedRingId && traceData.traces[`ring_${selectedRingId}`]) {
      return traceData.traces[`ring_${selectedRingId}`];
    }
    const keys = Object.keys(traceData.traces);
    return keys.length ? traceData.traces[keys[0]] : null;
  }, [selectedRingId, selectedTraceId, traceData]);

  return {
    activePage,
    setActivePage,
    datasets,
    currentDataset,
    selectedDatasetId,
    demoPhotos,
    runs,
    rules,
    providers,
    activeRunId,
    runStatus,
    isRunning,
    isAwaitingVision,
    isArchivedPreview,
    isReplaying,
    replaySpeed,
    setReplaySpeed,
    faultMode,
    setFaultMode,
    events,
    runDetail,
    resultBundle,
    ringResults,
    countermeasureSections,
    redlineHits,
    reportMd,
    reportAnchors,
    artifacts,
    llmCalls,
    traceData,
    diffData,
    compareData,
    liveRingGrades,
    anomalyRings,
    visionItems,
    pendingVisionItems,
    selectedPhotoId,
    setSelectedPhotoId,
    analyzingPhoto,
    uploadingDataset,
    viewMode,
    setViewMode,
    showCvBoxes,
    setShowCvBoxes,
    filterGrade,
    setFilterGrade,
    selectedRingId,
    setSelectedRingId,
    selectedRingResult,
    selectedTraceId,
    setSelectedTraceId,
    activeTraceEntry,
    resetCameraNonce,
    triggerResetCamera: () => setResetCameraNonce((n) => n + 1),
    focusRingNonce,
    fullscreen3D,
    setFullscreen3D,
    webglUnavailable,
    setWebglUnavailable,
    diffModalOpen,
    setDiffModalOpen,
    bannerError,
    setBannerError,
    bannerInfo,
    setBannerInfo,
    loadingInit,
    availablePresetForDataset,
    handleSelectDataset,
    handleUploadDataset,
    handleMountDemoPhoto,
    handleUploadPhoto,
    handleRemovePhoto,
    handleClearPhotos,
    handleStartRun,
    handleQuickDemoWithPhoto,
    handleCancelRun,
    handleStartReplay,
    handleConfirmPhotoDecision,
    handleOpenHistoryRun,
    handleNewDiagnosis,
    handleArchiveToggle,
    handleCompareRuns,
    handleFocusRing,
    handleJumpToRingFromReport,
    refreshProviders,
    refreshRunsList,
    resetRunView,
  };
}
