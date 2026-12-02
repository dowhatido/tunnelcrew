import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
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
export type AppMode = 'landing' | 'app';

function resolveAppModeFromLocation(): AppMode {
  if (typeof window === 'undefined') return 'app';
  const pathname = window.location.pathname || '/';
  if (pathname === '/app' || pathname.startsWith('/app/')) return 'app';
  const params = new URLSearchParams(window.location.search);
  if (params.has('preset') || params.has('run') || params.has('tab')) return 'app';
  return 'landing';
}

function scrollWindowToTop() {
  if (typeof window !== 'undefined') {
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }
}

function parseMainPage(raw: string | null): MainPage | null {
  if (raw === 'workbench' || raw === 'report' || raw === 'tools') return raw;
  return null;
}

export function useTunnelCrew() {
  const [appMode, setAppModeState] = useState<AppMode>(() => resolveAppModeFromLocation());
  const [activePage, setActivePageState] = useState<MainPage>('workbench');
  const [surfaceTheme, setSurfaceTheme] = useState<'light' | 'dark'>('light');

  // 基础数据
  const [datasets, setDatasets] = useState<DatasetSummary[]>([]);
  const [selectedDatasetId, setSelectedDatasetId] = useState<string>('photo_only_clean');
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
  const [traceOpenNonce, setTraceOpenNonce] = useState<number>(0);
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
  const analyzingCountRef = useRef<number>(0);
  const startRunInFlightRef = useRef<boolean>(false);

  const syncUrlParams = useCallback(
    (
      next: { mode?: AppMode; tab?: MainPage; run?: string | null; ring?: number | null },
      push = false
    ) => {
      if (typeof window === 'undefined' || !initDoneRef.current) return;
      const targetMode = next.mode ?? appMode;
      const url = new URL(window.location.href);

      if (targetMode === 'landing') {
        url.pathname = '/';
        url.searchParams.delete('tab');
        url.searchParams.delete('run');
        url.searchParams.delete('preset');
        url.searchParams.delete('ring');
      } else {
        url.pathname = '/app/';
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
      }

      const nextHref = `${url.pathname}${url.search}${url.hash}`;
      const curHref = `${window.location.pathname}${window.location.search}${window.location.hash}`;
      if (nextHref !== curHref) {
        if (push) window.history.pushState(null, '', nextHref);
        else window.history.replaceState(null, '', nextHref);
      }
    },
    [appMode]
  );

  // 切页时自动清理前页遗留的错误/状态条，并回到页面顶部
  const setActivePage = useCallback(
    (page: MainPage) => {
      setActivePageState(page);
      setBannerError(null);
      setBannerInfo(null);
      syncUrlParams({ mode: 'app', tab: page, run: activeRunId, ring: selectedRingId }, true);
      scrollWindowToTop();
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
    ): Promise<RunDetailResponse | null> => {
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
        if (detail.run.status) {
          setRunStatus(detail.run.status);
        }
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
          setSelectedTraceId(`ring:${preferred}`);
          setFocusRingNonce((n) => n + 1);
        } else {
          const firstG5 = detail.result?.ring_results?.find((r) => r.thir === 5);
          const firstAny = detail.result?.ring_results?.[0];
          const pickedRing = firstG5?.ring_id ?? firstAny?.ring_id ?? null;
          if (pickedRing != null) {
            setSelectedRingId(pickedRing);
            setSelectedTraceId(`ring:${pickedRing}`);
          }
        }

        const rejEvents = (detail.events || []).filter((e) => e.type === 'route.rejected');
        const anom: number[] = [];
        for (const ev of rejEvents) {
          const rings = (ev.payload?.mismatch_rings as number[] | undefined) || [];
          for (const r of rings) if (typeof r === 'number' && !anom.includes(r)) anom.push(r);
        }
        setAnomalyRings(anom);
        return detail;
      } catch (err) {
        setBannerError(err instanceof Error ? err.message : '读取评估详情失败');
        return null;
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
    (runId: string, lastEventId?: number) => {
      closeActiveStream();
      setIsReplaying(false);
      const unsub = subscribeEventStream(getRunEventsUrl(runId, lastEventId), {
        initialLastEventId: lastEventId,
        onEvent: handleIncomingEvent,
        onDone: () => {
          void refreshRunsList();
        },
        onError: (msg) => {
          // 退避重连耗尽后回查服务端真实快照对账，防止前端假卡死
          void loadRunFullArtifacts(runId, { switchDataset: false, markPreview: false }).then(
            (detail) => {
              const st = detail?.run?.status ?? '';
              if (!detail || !['DELIVERED', 'FAILED', 'CANCELLED'].includes(st)) {
                setBannerInfo(msg);
              }
            }
          );
          void refreshRunsList();
        },
      });
      streamUnsubRef.current = unsub;
    },
    [closeActiveStream, handleIncomingEvent, loadRunFullArtifacts, refreshRunsList]
  );

  // 初始化加载 + URL 深链解析 + 刷新自动恢复运行中任务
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

        const initialMode = resolveAppModeFromLocation();
        setAppModeState(initialMode);

        const params = new URLSearchParams(window.location.search);
        const tabParam = parseMainPage(params.get('tab'));
        const runParam = params.get('run');
        const ringParamRaw = params.get('ring');
        const preferredRing = ringParamRaw && /^\d+$/.test(ringParamRaw) ? Number(ringParamRaw) : null;

        let targetRunId: string | null = null;
        if (
          initialMode === 'app' &&
          runParam &&
          runsResp.runs.some((r) => r.run_id === runParam && !r.is_preset)
        ) {
          targetRunId = runParam;
        } else if (initialMode === 'app' && runsResp.active_run_id) {
          targetRunId = runsResp.active_run_id;
        }

        if (targetRunId) {
          const detail = await loadRunFullArtifacts(targetRunId, {
            switchDataset: true,
            markPreview: true,
            preferredRing,
          });
          if (!mounted) return;
          const st = detail?.run?.status ?? '';
          const isTerminal = ['DELIVERED', 'FAILED', 'CANCELLED', 'IDLE'].includes(st);
          if (detail && st && !isTerminal) {
            setIsArchivedPreview(false);
            const lastSeq = (detail.events ?? []).reduce(
              (maxSeq, ev) => (typeof ev.seq === 'number' && ev.seq > maxSeq ? ev.seq : maxSeq),
              0
            );
            attachLiveRunStream(targetRunId, lastSeq);
          }
          if (tabParam) {
            setActivePageState(tabParam);
          }
        } else {
          // 统一进入纯净文件夹上传就绪态（绝不自动加载预置考卷）
          const cleanTemplate =
            dsList.find((d) => d.dataset_id === 'photo_only_clean') ??
            dsList.find((d) => !d.is_builtin) ??
            null;
          if (cleanTemplate) {
            setSelectedDatasetId(cleanTemplate.dataset_id);
            setSelectedRingId(
              preferredRing ?? cleanTemplate.all_rings?.[0] ?? null
            );
          }
          if (mounted && initialMode === 'app' && tabParam) {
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
  }, [attachLiveRunStream, closeActiveStream, loadRunFullArtifacts]);

  // 支持浏览器前进/后退（含 / 落地页 <-> /app/ 工作台无刷新切换）
  useEffect(() => {
    const onPopState = () => {
      const nextMode = resolveAppModeFromLocation();
      setAppModeState(nextMode);
      if (nextMode === 'landing') {
        scrollWindowToTop();
        return;
      }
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
      scrollWindowToTop();
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [activeRunId, closeActiveStream, loadRunFullArtifacts]);

  // 同步当前状态至 URL（刷新不丢报告与归档）
  useEffect(() => {
    if (!initDoneRef.current) return;
    syncUrlParams(
      { mode: appMode, tab: activePage, run: activeRunId, ring: selectedRingId },
      false
    );
  }, [activePage, activeRunId, appMode, selectedRingId, syncUrlParams]);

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

  const handleUploadPhoto = useCallback(
    async (
      file: File,
      ringId: number,
      blockId: string,
      mmPerPixel: number | null
    ): Promise<VisionEvidence | null> => {
      analyzingCountRef.current += 1;
      setAnalyzingPhoto(true);
      setBannerError(null);
      try {
        const ev = await analyzeUploadedPhoto({
          file,
          ring_id: ringId,
          block_id: blockId,
          mm_per_pixel: mmPerPixel,
          auto_accept: true,
        });
        setVisionItems((prev) => [ev, ...prev.filter((x) => x.photo_id !== ev.photo_id)]);
        setSelectedPhotoId(ev.photo_id);
        setSelectedRingId(ev.ring_id);
        setBannerInfo(`已完成现场照片识别并自动通过（第 ${ev.ring_id} 环 ${ev.block_id} 块）。`);
        return ev;
      } catch (err) {
        setBannerError(err instanceof Error ? err.message : '上传照片识别失败');
        return null;
      } finally {
        analyzingCountRef.current = Math.max(0, analyzingCountRef.current - 1);
        setAnalyzingPhoto(analyzingCountRef.current > 0);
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
      if (startRunInFlightRef.current) return;
      const mode = overrideFaultMode ?? faultMode;
      const targetDsId = overrideDatasetId ?? selectedDatasetId;
      const photoIds = overridePhotoIds ?? visionItems.map((v) => v.photo_id);
      if (targetDsId === 'photo_only_clean' && photoIds.length === 0) {
        setBannerError('请先选择并上传包含检测台账与现场照片的测试集文件夹。');
        return;
      }
      startRunInFlightRef.current = true;
      if (overrideDatasetId) {
        setSelectedDatasetId(overrideDatasetId);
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
          auto_accept_vision: true,
        });
        setActiveRunId(created.run_id);
        setRunStatus(created.status || 'QUEUED');
        attachLiveRunStream(created.run_id);
        void refreshRunsList();
      } catch (err) {
        setRunStatus('IDLE');
        setBannerError(err instanceof Error ? err.message : '启动诊断失败');
      } finally {
        startRunInFlightRef.current = false;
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

  const handleCancelRun = useCallback(async () => {
    if (!activeRunId) return;
    // 彻底分离「停止回放」与「取消运行」：回放态绝不调用后端 /cancel，绝不覆盖原 DELIVERED 终态
    if (isReplaying || runStatus === 'REPLAYING') {
      closeActiveStream();
      setIsReplaying(false);
      setBannerError(null);
      setBannerInfo('已停止协作过程回放，已恢复该次评估的完整结果。');
      await loadRunFullArtifacts(activeRunId, { switchDataset: false, markPreview: true });
      return;
    }
    try {
      const res = await cancelRun(activeRunId);
      closeActiveStream();
      if (res?.status) {
        setRunStatus(res.status);
      }
      await loadRunFullArtifacts(activeRunId, { switchDataset: false, markPreview: false });
      setBannerInfo('已手动终止本次评估。');
      void refreshRunsList();
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : '终止任务失败');
    }
  }, [activeRunId, closeActiveStream, isReplaying, loadRunFullArtifacts, refreshRunsList, runStatus]);

  const handleStartReplay = useCallback(
    (runId: string, speed?: ReplaySpeed) => {
      const sp = speed ?? replaySpeed;
      if (speed) setReplaySpeed(speed);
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
      setBannerInfo(
        sp === 'instant'
          ? '正在快速回放本次多智能体协作全过程...'
          : `正在以 ${sp}x 倍速回放本次多智能体协作与查错重算全过程。`
      );
      const unsub = subscribeEventStream(getRunReplayUrl(runId, sp), {
        onEvent: handleIncomingEvent,
        onDone: () => setIsReplaying(false),
        onError: () => {
          setIsReplaying(false);
          void loadRunFullArtifacts(runId, { switchDataset: false, markPreview: true });
        },
      });
      streamUnsubRef.current = unsub;
    },
    [closeActiveStream, handleIncomingEvent, loadRunFullArtifacts, replaySpeed]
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
      setAppModeState('app');
      setActivePageState('workbench');
      syncUrlParams({ mode: 'app', tab: 'workbench', run: runId }, true);
      scrollWindowToTop();
    },
    [closeActiveStream, loadRunFullArtifacts, syncUrlParams]
  );

  // 从落地页无刷新丝滑进入工作台（始终进入纯净文件夹上传就绪态，或保留当前已上传诊断结果）
  const enterWorkbench = useCallback(
    async (opts?: { preset?: string; tab?: MainPage; ring?: number }) => {
      const targetTab: MainPage = opts?.tab ?? 'workbench';
      setBannerError(null);
      setBannerInfo(null);
      setAppModeState('app');
      setActivePageState(targetTab);

      const hasUserRun = Boolean(activeRunId && !runDetail?.run?.is_preset);
      const nextRunId = hasUserRun ? activeRunId : null;
      const nextRing = hasUserRun ? (opts?.ring ?? selectedRingId) : null;

      if (!hasUserRun && activeRunId) {
        resetRunView({ clearPhotos: false });
        setSelectedDatasetId('photo_only_clean');
      } else if (hasUserRun && opts?.ring != null) {
        setSelectedRingId(opts.ring);
        setSelectedTraceId(`ring:${opts.ring}`);
        setFocusRingNonce((n) => n + 1);
      }

      syncUrlParams(
        { mode: 'app', tab: targetTab, run: nextRunId, ring: nextRing },
        true
      );
      scrollWindowToTop();
    },
    [activeRunId, resetRunView, runDetail?.run?.is_preset, selectedRingId, syncUrlParams]
  );

  // 点击工作台品牌标识无刷新返回冷白落地页（触发共享 3D 反向形变）
  const returnToLanding = useCallback(() => {
    setBannerError(null);
    setBannerInfo(null);
    setFullscreen3D(false);
    setAppModeState('landing');
    syncUrlParams({ mode: 'landing' }, true);
    scrollWindowToTop();
  }, [syncUrlParams]);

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
    setSelectedTraceId(`ring:${ringId}`);
    setFocusRingNonce((n) => n + 1);
  }, []);

  // 从工作台单环详情直达报告页并自动打开该环的四级溯源（国标条文 + 源码行 + 复核记录）
  const handleOpenRingTrace = useCallback(
    (ringId: number) => {
      setSelectedRingId(ringId);
      setSelectedTraceId(`ring:${ringId}`);
      setTraceOpenNonce((n) => n + 1);
      setBannerError(null);
      setBannerInfo(null);
      setActivePageState('report');
      syncUrlParams({ mode: 'app', tab: 'report', run: activeRunId, ring: ringId }, true);
      scrollWindowToTop();
    },
    [activeRunId, syncUrlParams]
  );

  // 从评估报告点击“在三维中定位第 X 环”时，强制切回三维混合视图并聚焦
  const handleJumpToRingFromReport = useCallback(
    (ringId: number) => {
      setViewMode((prev) => (prev === 'unfold2d' ? 'hybrid' : prev));
      setActivePageState('workbench');
      handleFocusRing(ringId);
      syncUrlParams({ mode: 'app', tab: 'workbench', run: activeRunId, ring: ringId }, true);
      scrollWindowToTop();
    },
    [activeRunId, handleFocusRing, syncUrlParams]
  );

  const handleNewDiagnosis = useCallback(() => {
    const isLiveBackendRunning =
      Boolean(activeRunId) &&
      !isReplaying &&
      !['IDLE', 'DELIVERED', 'FAILED', 'CANCELLED', 'REPLAYING'].includes(runStatus);
    if (isLiveBackendRunning && activeRunId) {
      void cancelRun(activeRunId).catch(() => {});
    }
    resetRunView({ clearPhotos: true });
    setSelectedDatasetId('photo_only_clean');
    setFilterGrade('all');
    setFaultMode('none');
    setSelectedRingId(8);
    setAppModeState('app');
    setActivePageState('workbench');
    setBannerError(null);
    setBannerInfo(null);
    syncUrlParams({ mode: 'app', tab: 'workbench', run: null, ring: null }, true);
    scrollWindowToTop();
  }, [activeRunId, isReplaying, resetRunView, runStatus, syncUrlParams]);

  const handleRetryCurrentRun = useCallback(async () => {
    const runDsId = runDetail?.run?.dataset_id;
    const targetDsId =
      selectedDatasetId && selectedDatasetId !== 'photo_only_clean'
        ? selectedDatasetId
        : runDsId && runDsId !== 'photo_only_clean'
          ? runDsId
          : selectedDatasetId;
    const fallbackItems = runDetail?.vision_items ?? runDetail?.run?.vision_items ?? [];
    const activeItems = visionItems.length > 0 ? visionItems : fallbackItems;
    const photoIds = activeItems.map((v) => v.photo_id);

    if ((!targetDsId || targetDsId === 'photo_only_clean') && photoIds.length === 0) {
      handleNewDiagnosis();
      return;
    }

    const isLiveBackendRunning =
      Boolean(activeRunId) &&
      !isReplaying &&
      !['IDLE', 'DELIVERED', 'FAILED', 'CANCELLED', 'REPLAYING'].includes(runStatus);
    if (isLiveBackendRunning && activeRunId) {
      await cancelRun(activeRunId).catch(() => {});
    }

    setFaultMode('none');
    if (activeItems.length > 0 && visionItems.length === 0) {
      setVisionItems(activeItems);
    }
    await handleStartRun('none', photoIds, targetDsId);
  }, [
    activeRunId,
    handleNewDiagnosis,
    handleStartRun,
    isReplaying,
    runDetail,
    runStatus,
    selectedDatasetId,
    visionItems,
  ]);

  // 派生状态（严格过滤内置预置考卷，仅向前端暴露用户上传数据集与用户诊断记录）
  const visibleDatasets = useMemo(
    () => datasets.filter((d) => !d.is_builtin || d.dataset_id === 'photo_only_clean'),
    [datasets]
  );

  const visibleRuns = useMemo(
    () => runs.filter((r) => !r.is_preset),
    [runs]
  );

  const currentDataset = useMemo(
    () =>
      visibleDatasets.find((d) => d.dataset_id === selectedDatasetId) ??
      datasets.find((d) => d.dataset_id === selectedDatasetId) ??
      visibleDatasets.find((d) => d.dataset_id === 'photo_only_clean') ??
      null,
    [datasets, selectedDatasetId, visibleDatasets]
  );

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
    const traces = traceData?.traces;
    if (!traces) return null;
    if (selectedTraceId) {
      if (traces[selectedTraceId]) return traces[selectedTraceId];
      if (selectedTraceId.startsWith('ring:')) {
        const legacyKey = `ring_${selectedTraceId.slice(5)}`;
        if (traces[legacyKey]) return traces[legacyKey];
      } else if (selectedTraceId.startsWith('ring_')) {
        const canonicalKey = `ring:${selectedTraceId.slice(5)}`;
        if (traces[canonicalKey]) return traces[canonicalKey];
      }
    }
    if (selectedRingId != null) {
      const byRing = traces[`ring:${selectedRingId}`] ?? traces[`ring_${selectedRingId}`];
      if (byRing) return byRing;
    }
    const keys = Object.keys(traces);
    return keys.length ? traces[keys[0]] : null;
  }, [selectedRingId, selectedTraceId, traceData]);

  return {
    appMode,
    enterWorkbench,
    returnToLanding,
    surfaceTheme,
    setSurfaceTheme,
    activePage,
    setActivePage,
    datasets,
    visibleDatasets,
    currentDataset,
    selectedDatasetId,
    runs,
    visibleRuns,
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
    traceOpenNonce,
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
    handleSelectDataset,
    handleUploadDataset,
    handleUploadPhoto,
    handleRemovePhoto,
    handleClearPhotos,
    handleStartRun,
    handleCancelRun,
    handleStartReplay,
    handleConfirmPhotoDecision,
    handleOpenHistoryRun,
    handleNewDiagnosis,
    handleRetryCurrentRun,
    handleArchiveToggle,
    handleCompareRuns,
    handleFocusRing,
    handleOpenRingTrace,
    handleJumpToRingFromReport,
    refreshProviders,
    refreshRunsList,
    resetRunView,
  };
}
