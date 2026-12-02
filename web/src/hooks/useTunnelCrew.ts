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

function parseMainPage(raw: string | null): MainPage | null {
  if (raw === 'workbench' || raw === 'report' || raw === 'tools') return raw;
  return null;
}

function findBestPresetRun(runs: RunSummary[], datasetId: string): RunSummary | null {
  return (
    runs.find(
      (r) => r.dataset_id === datasetId && r.status === 'DELIVERED' && (r.rounds > 1 || r.is_preset)
    ) ??
    runs.find((r) => r.dataset_id === datasetId && r.status === 'DELIVERED') ??
    null
  );
}

export function useTunnelCrew() {
  const [activePage, setActivePageState] = useState<MainPage>('workbench');

  // 基础数据
  const [datasets, setDatasets] = useState<DatasetSummary[]>([]);
  const [selectedDatasetId, setSelectedDatasetId] = useState<string>('photo_only_clean');
  const [demoPhotos] = useState<DemoPhotoItem[]>([]);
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
  const initDoneRef = useRef<boolean>(false);

  const syncUrlParams = useCallback(
    (
      next: { tab?: MainPage; run?: string | null; ring?: number | null },
      push = false
    ) => {
      if (typeof window === 'undefined' || !initDoneRef.current) return;
      const url = new URL(window.location.href);
      // 保留版本参数 v，更新业务深链参数
      if (next.tab && next.tab !== 'workbench') {
        url.searchParams.set('tab', next.tab);
      } else {
        url.searchParams.delete('tab');
      }
      if (next.run) {
        url.searchParams.set('run', next.run);
        url.searchParams.delete('preset');
      } else {
        url.searchParams.delete('run');
        url.searchParams.delete('preset');
      }
      if (next.ring != null && next.run) {
        url.searchParams.set('ring', String(next.ring));
      } else {
        url.searchParams.delete('ring');
      }
      const nextHref = `${url.pathname}${url.search}${url.hash}`;
      const curHref = `${window.location.pathname}${window.location.search}${window.location.hash}`;
      if (nextHref !== curHref) {
        if (push) window.history.pushState(null, '', nextHref);
        else window.history.replaceState(null, '', nextHref);
      }
    },
    []
  );

  // 切页时自动清理前页遗留的错误/状态条，防止提示条跨页跟随干扰
  const setActivePage = useCallback(
    (page: MainPage) => {
      setActivePageState(page);
      setBannerError(null);
      setBannerInfo(null);
      syncUrlParams({ tab: page, run: activeRunId, ring: selectedRingId }, true);
    },
    [activeRunId, selectedRingId, syncUrlParams]
  );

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
    async (
      runId: string,
      opts?: { switchDataset?: boolean; markPreview?: boolean; preferredRing?: number | null }
    ) => {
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
          const pending = detail.vision_items.find(
            (v) => v.needs_confirm && v.status === 'PENDING_CONFIRM'
          );
          setSelectedPhotoId(pending?.photo_id ?? detail.vision_items[0]?.photo_id ?? null);
        }
        if (opts?.switchDataset !== false && detail.run.dataset_id) {
          setSelectedDatasetId(detail.run.dataset_id);
        }

        const preferred = opts?.preferredRing;
        const hasPreferred =
          preferred != null && detail.result?.ring_results?.some((r) => r.ring_id === preferred);
        if (hasPreferred && preferred != null) {
          setSelectedRingId(preferred);
          setSelectedTraceId(`ring_${preferred}`);
          setFocusRingNonce((n) => n + 1);
        } else {
          const firstG5 = detail.result?.ring_results?.find((r) => r.thir === 5);
          const firstAny = detail.result?.ring_results?.[0];
          const pickedRing = firstG5?.ring_id ?? firstAny?.ring_id ?? null;
          if (pickedRing != null) {
            setSelectedRingId(pickedRing);
            setSelectedTraceId(`ring_${pickedRing}`);
          }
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
        // 无论当前停留在哪个页面，触发照片人工确认门禁时自动切回工作台
        setActivePageState('workbench');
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

  // 初始化加载 + URL 深链解析（?preset=case1_cecs81|case2_shanghai582 & ?run= & ?tab= & ?ring=）
  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const [dsList, runsResp, rulesResp, provResp] = await Promise.all([
          fetchDatasets(),
          fetchRuns(true),
          fetchRules(),
          fetchProviders().catch(() => null),
        ]);
        if (!mounted) return;
        setDatasets(dsList);
        setRuns(runsResp.runs);
        setRules(rulesResp);
        setProviders(provResp);

        const params = new URLSearchParams(window.location.search);
        const tabParam = parseMainPage(params.get('tab'));
        const runParam = params.get('run');
        const presetParam = params.get('preset');
        const ringParamRaw = params.get('ring');
        const preferredRing = ringParamRaw && /^\d+$/.test(ringParamRaw) ? Number(ringParamRaw) : null;

        let targetRunId: string | null = null;
        if (runParam && runsResp.runs.some((r) => r.run_id === runParam)) {
          targetRunId = runParam;
        } else if (presetParam) {
          const matched = findBestPresetRun(runsResp.runs, presetParam);
          if (matched) targetRunId = matched.run_id;
        }

        if (targetRunId) {
          await loadRunFullArtifacts(targetRunId, {
            switchDataset: true,
            markPreview: true,
            preferredRing,
          });
          if (mounted && tabParam) {
            setActivePageState(tabParam);
          }
        } else {
          // 默认无参进入纯净「现场实拍影像独立评估」准备态
          const targetDs =
            (presetParam && dsList.find((d) => d.dataset_id === presetParam)) ||
            dsList.find((d) => d.dataset_id === 'photo_only_clean') ||
            dsList[0];
          if (targetDs) {
            setSelectedDatasetId(targetDs.dataset_id);
            setSelectedRingId(
              preferredRing ?? targetDs.all_rings?.[7] ?? targetDs.all_rings?.[0] ?? null
            );
          }
          if (tabParam) {
            setActivePageState(tabParam);
          }
        }
      } catch (err) {
        if (mounted) {
          setBannerError(
            err instanceof Error ? err.message : '初始化数据加载失败，请确认本地服务已启动'
          );
        }
      } finally {
        if (mounted) {
          initDoneRef.current = true;
          setLoadingInit(false);
        }
      }
    })();

    return () => {
      mounted = false;
      closeActiveStream();
    };
  }, [closeActiveStream, loadRunFullArtifacts]);

  // 支持浏览器前进/后退
  useEffect(() => {
    const onPopState = () => {
      const params = new URLSearchParams(window.location.search);
      const tabParam = parseMainPage(params.get('tab')) ?? 'workbench';
      const runParam = params.get('run');
      setActivePageState(tabParam);
      if (runParam && runParam !== activeRunId) {
        void loadRunFullArtifacts(runParam, { switchDataset: true, markPreview: true });
      } else if (!runParam && activeRunId) {
        closeActiveStream();
        setActiveRunId(null);
        setRunDetail(null);
        setRunStatus('IDLE');
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [activeRunId, closeActiveStream, loadRunFullArtifacts]);

  // 同步当前状态至 URL（刷新不丢报告与归档）
  useEffect(() => {
    if (!initDoneRef.current) return;
    syncUrlParams({ tab: activePage, run: activeRunId, ring: selectedRingId }, false);
  }, [activePage, activeRunId, selectedRingId, syncUrlParams]);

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

  // 切换算例时清理旧照片，若停留在评估报告空态自动回到工作台准备页
  const handleSelectDataset = useCallback(
    (dsId: string) => {
      resetRunView({ clearPhotos: true });
      setSelectedDatasetId(dsId);
      setFilterGrade('all');
      const ds = datasets.find((d) => d.dataset_id === dsId);
      if (ds?.all_rings?.length) {
        setSelectedRingId(ds.all_rings[0]);
      }
      if (activePage === 'report') {
        setActivePageState('workbench');
      }
      setBannerError(null);
      setBannerInfo(null);
    },
    [activePage, datasets, resetRunView]
  );

  const handleUploadDataset = useCallback(
    async (
      file: File,
      options?: { outer_diameter_mm?: number; joint_type?: 'staggered' | 'straight' }
    ): Promise<DatasetSummary | null> => {
      setUploadingDataset(true);
      setBannerError(null);
      try {
        const ds = await uploadDataset(file, options);
        setDatasets((prev) => [ds, ...prev.filter((x) => x.dataset_id !== ds.dataset_id)]);
        resetRunView({ clearPhotos: true });
        setSelectedDatasetId(ds.dataset_id);
        if (ds.all_rings?.length) setSelectedRingId(ds.all_rings[0]);
        setBannerInfo(`已导入「${ds.name}」（共 ${ds.ring_count} 环），点击「开始诊断」即可启动多智能体评估。`);
        return ds;
      } catch (err) {
        setBannerError(err instanceof Error ? err.message : '导入检测台账失败');
        return null;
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
    async (
      file: File,
      ringId: number,
      blockId: string,
      mmPerPixel: number | null
    ): Promise<VisionEvidence | null> => {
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
        return ev;
      } catch (err) {
        setBannerError(err instanceof Error ? err.message : '上传照片识别失败');
        return null;
      } finally {
        setAnalyzingPhoto(false);
      }
    },
    []
  );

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
        // 切换至标准基准算例且显式不带照片时，清空先前实拍照片防串台
        if (overridePhotoIds && overridePhotoIds.length === 0) {
          setVisionItems([]);
          setSelectedPhotoId(null);
        }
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
      setActivePageState('workbench');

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
    [
      attachLiveRunStream,
      closeActiveStream,
      faultMode,
      refreshRunsList,
      rules?.version,
      selectedDatasetId,
      visionItems,
    ]
  );

  const handleQuickDemoWithPhoto = useCallback(async () => {
    await handleStartRun('none', [], 'case1_cecs81');
  }, [handleStartRun]);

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
      setActivePageState('workbench');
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
      setActivePageState('workbench');
      syncUrlParams({ tab: 'workbench', run: runId }, true);
    },
    [closeActiveStream, loadRunFullArtifacts, syncUrlParams]
  );

  const handleArchiveToggle = useCallback(
    async (runId: string, archived: boolean) => {
      try {
        await archiveRun(runId, archived);
        await refreshRunsList();
        setBannerInfo(archived ? '已归档该条评估记录。' : '已取消该条评估记录的归档标记。');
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

  // 从评估报告点击“在三维中定位第 X 环”时，强制切回三维混合视图并聚焦
  const handleJumpToRingFromReport = useCallback(
    (ringId: number) => {
      setViewMode((prev) => (prev === 'unfold2d' ? 'hybrid' : prev));
      setActivePageState('workbench');
      handleFocusRing(ringId);
      syncUrlParams({ tab: 'workbench', run: activeRunId, ring: ringId }, true);
    },
    [activeRunId, handleFocusRing, syncUrlParams]
  );

  const handleNewDiagnosis = useCallback(() => {
    resetRunView({ clearPhotos: true });
    setSelectedDatasetId('photo_only_clean');
    setSelectedRingId(8);
    setActivePageState('workbench');
    setBannerError(null);
    setBannerInfo(null);
    syncUrlParams({ tab: 'workbench', run: null, ring: null }, true);
  }, [resetRunView, syncUrlParams]);

  // 派生状态
  const currentDataset = useMemo(
    () => datasets.find((d) => d.dataset_id === selectedDatasetId) ?? datasets[0] ?? null,
    [datasets, selectedDatasetId]
  );

  const presetRun81 = useMemo(() => findBestPresetRun(runs, 'case1_cecs81'), [runs]);
  const presetRun582 = useMemo(() => findBestPresetRun(runs, 'case2_shanghai582'), [runs]);

  const availablePresetForDataset = useMemo(() => {
    if (runDetail?.result) return null;
    const lookupDs = selectedDatasetId === 'photo_only_clean' ? 'case1_cecs81' : selectedDatasetId;
    return findBestPresetRun(runs, lookupDs);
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
    presetRun81,
    presetRun582,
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
