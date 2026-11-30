import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { MotionConfig } from 'motion/react';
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
  RulesModal,
} from './components/Modals';
import { RightDrawer } from './components/RightDrawer';
import { TopControlBar } from './components/TopControlBar';
import type {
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
  TraceResponse,
  ViewMode,
  VisionEvidence,
} from './types';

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

  // Domain Data State
  const [rules, setRules] = useState<RulesResponse | null>(null);
  const [datasets, setDatasets] = useState<DatasetSummary[]>([]);
  const [selectedDatasetId, setSelectedDatasetId] = useState<string>('case1_cecs81');
  const [demoPhotos, setDemoPhotos] = useState<DemoPhotoItem[]>([]);
  const [visionItems, setVisionItems] = useState<VisionEvidence[]>([]);
  const [runs, setRuns] = useState<RunSummary[]>([]);
  const [activeRunId, setActiveRunId] = useState<string | null>(null);
  const [currentRun, setCurrentRun] = useState<RunSummary | null>(null);
  const [result, setResult] = useState<EvalResultBundle | null>(null);
  const [reportMd, setReportMd] = useState<string | null>(null);
  const [reportAnchors, setReportAnchors] = useState<ReportAnchor[]>([]);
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

  const isRunning = [
    'QUEUED',
    'VALIDATING_INPUT',
    'PLANNING',
    'GENERATING',
    'STATIC_CHECKING',
    'EXECUTING',
    'VERIFYING',
    'ROUTING',
    'SYNTHESIZING',
  ].includes(runStatus);

  const closeActiveStream = useCallback(() => {
    if (streamCleanupRef.current) {
      streamCleanupRef.current();
      streamCleanupRef.current = null;
    }
  }, []);

  const refreshRunsList = useCallback(async () => {
    try {
      const res = await fetchRuns();
      setRuns(res.runs);
      setCompareIds((prev) => {
        if (prev.length === 2) return prev;
        return res.runs.slice(0, 2).map((r) => r.run_id);
      });
      return res.runs;
    } catch {
      return [];
    }
  }, []);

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
      setLlmCalls(detail.llm_calls ?? []);
      if (detail.events?.length) setEvents(detail.events);
      if (detail.vision_items?.length) {
        setVisionItems(detail.vision_items);
      }
      setTraceData(trace);
      setDiffData(diff);
      setAnomalyRings([]);
      setLiveRingGrades([]);
      if (detail.run.dataset_id) {
        setSelectedDatasetId(detail.run.dataset_id);
      }
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : '读取运行归档失败');
    }
  }, []);

  // Bootstrap initial state
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const [rRules, rDatasets, rPhotos, rRuns, rProviders] = await Promise.all([
          fetchRules().catch(() => null),
          fetchDatasets().catch(() => []),
          fetchDemoPhotos().catch(() => []),
          fetchRuns().catch(() => ({ runs: [], active_run_id: null })),
          fetchProviders().catch(() => null),
        ]);
        if (!alive) return;
        if (rRules) setRules(rRules);
        setDatasets(rDatasets);
        if (rDatasets.length > 0) setSelectedDatasetId(rDatasets[0].dataset_id);
        setDemoPhotos(rPhotos);
        setRuns(rRuns.runs);
        setCompareIds(rRuns.runs.slice(0, 2).map((r) => r.run_id));
        if (rProviders) setProvidersData(rProviders);
      } catch (err) {
        if (alive) setBannerError(err instanceof Error ? err.message : '初始化数据加载失败');
      }
    })();
    return () => {
      alive = false;
      closeActiveStream();
    };
  }, [closeActiveStream]);

  const handleStreamEvent = useCallback((ev: SseEventEnvelope) => {
    setEvents((prev) => {
      if (prev.some((x) => x.seq === ev.seq && x.type === ev.type)) return prev;
      return [...prev, ev];
    });
    if (ev.state) setRunStatus(ev.state);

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
    if (ev.type === 'vision.pending') {
      setRightTab('vision');
      setInspectorCollapsed(false);
    }
  }, []);

  const startReplayByRunId = useCallback(
    (runId: string, speed: ReplaySpeed) => {
      closeActiveStream();
      setIsEntryView(false);
      setBannerError(null);
      setIsReplaying(true);
      setRunStatus('REPLAYING');
      setRightTab('timeline');
      setInspectorCollapsed(false);
      setEvents([]);
      setAnomalyRings([]);
      setLiveRingGrades([]);
      setActiveRunId(runId);

      const url = getRunReplayUrl(runId, speed);
      streamCleanupRef.current = subscribeEventStream(url, {
        onEvent: handleStreamEvent,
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

  const handleWatchOfficialReplay = useCallback(() => {
    const preferred =
      runs.find((r) => (r.preset_label || '').includes('E-401')) ??
      runs.find((r) => r.fault_mode === 'E-401') ??
      runs[0];
    if (preferred) {
      startReplayByRunId(preferred.run_id, replaySpeed);
    } else {
      setIsEntryView(false);
    }
  }, [runs, replaySpeed, startReplayByRunId]);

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
    setTraceData(null);
    setDiffData(null);
    setAnomalyRings([]);
    setLiveRingGrades([]);

    try {
      const created = await createRun({
        dataset_id: selectedDatasetId,
        rules_version: rules?.version,
        photo_ids: visionItems.map((v) => v.photo_id),
        fault_mode: faultMode,
      });
      setActiveRunId(created.run_id);
      setRunStatus(created.status);

      const url = getRunEventsUrl(created.run_id);
      streamCleanupRef.current = subscribeEventStream(url, {
        onEvent: handleStreamEvent,
        onDone: () => {
          void loadFullRunArtifacts(created.run_id);
          void refreshRunsList();
        },
        onError: (errMsg) => {
          setBannerError(errMsg);
          void loadFullRunArtifacts(created.run_id);
        },
      });
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : '启动诊断任务失败');
    }
  }, [
    selectedDatasetId,
    rules?.version,
    visionItems,
    faultMode,
    closeActiveStream,
    handleStreamEvent,
    loadFullRunArtifacts,
    refreshRunsList,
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

  const handleUploadDataset = useCallback(async (file: File) => {
    setUploadingDataset(true);
    setBannerError(null);
    try {
      const ds = await uploadDataset(file);
      setDatasets((prev) => [ds, ...prev.filter((x) => x.dataset_id !== ds.dataset_id)]);
      setSelectedDatasetId(ds.dataset_id);
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : '导入检测表格失败');
    } finally {
      setUploadingDataset(false);
    }
  }, []);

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
      action: 'confirm' | 'reject';
      defect_type?: string;
      mm_per_pixel?: number | null;
      width_mm?: number | null;
      area_m2?: number | null;
      diameter_mm?: number | null;
      depth_mm?: number | null;
      redline_code?: string | null;
      note?: string;
    }) => {
      setSubmittingVision(true);
      setBannerError(null);
      try {
        if (activeRunId && runStatus === 'AWAITING_VISION_CONFIRM') {
          const res = await confirmVision(activeRunId, [decision]);
          setVisionItems(res.vision_items);
        } else {
          setVisionItems((prev) =>
            prev.map((v) =>
              v.photo_id === decision.photo_id
                ? {
                    ...v,
                    status: decision.action === 'confirm' ? 'CONFIRMED' : 'REJECTED',
                    needs_confirm: false,
                    mm_per_pixel: decision.mm_per_pixel ?? v.mm_per_pixel,
                  }
                : v
            )
          );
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
    try {
      const res = await compareRuns(compareIds[0], compareIds[1]);
      setCompareResult(res);
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : '运行一致性对比失败');
    }
  }, [compareIds]);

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

  const handleSelectRing = useCallback((ringId: number) => {
    setSelectedRingId(ringId);
    setActiveTraceKey(`ring:${ringId}`);
    setFocusRingNonce((n) => n + 1);
    setRightTab('report');
    setInspectorCollapsed(false);
  }, []);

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

  const handleWebGLUnavailable = useCallback(() => {
    setWebglFailed(true);
    setViewMode('unfold2d');
  }, []);

  const handleToggleDrawer = useCallback(
    (section: DrawerSection) => {
      if (drawerOpen && drawerSection === section) {
        setDrawerOpen(false);
      } else {
        setDrawerSection(section);
        setDrawerOpen(true);
      }
    },
    [drawerOpen, drawerSection]
  );

  return (
    <MotionConfig reducedMotion="user">
      <div className="relative h-dvh w-screen overflow-hidden bg-[#090B0F] text-[#F1F4F8]">
        {/* Full-Bleed 3D LiDAR Stage + 2D Matrix + Floating Bottom Telemetry Dock */}
        <CenterCanvasArea
          allRings={allRings}
          result={result}
          liveRingGrades={liveRingGrades}
          anomalyRings={anomalyRings}
          redlineHits={effectiveRedlines}
          countermeasureSections={effectiveSections}
          visionItems={visionItems}
          currentRun={currentRun}
          viewMode={viewMode}
          showCvBoxes={showCvBoxes}
          filterGrade={filterGrade}
          selectedRingId={selectedRingId}
          isEntryView={isEntryView}
          inspectorCollapsed={inspectorCollapsed}
          resetCameraNonce={resetCameraNonce}
          focusRingNonce={focusRingNonce}
          onSelectRing={handleSelectRing}
          onSelectCvBox={handleSelectCvBox}
          onChangeFilter={setFilterGrade}
          onJumpRing={(rid) => {
            setSelectedRingId(rid);
            setActiveTraceKey(`ring:${rid}`);
            setFocusRingNonce((n) => n + 1);
            setRightTab('report');
            setInspectorCollapsed(false);
          }}
          onClickKpiTrace={(traceKey, focusRing) => {
            setActiveTraceKey(traceKey);
            if (focusRing) {
              setSelectedRingId(focusRing);
              setFocusRingNonce((n) => n + 1);
            }
            setRightTab('report');
            setInspectorCollapsed(false);
          }}
          onWebGLUnavailable={handleWebGLUnavailable}
        />

        {/* 1-Screen Poster Entry Overlay */}
        <EntryOverlay
          visible={isEntryView}
          rulesVersion={rules?.version || 'cecs788_v1.0'}
          outerDiameterMm={activeDataset?.outer_diameter_mm || 6200}
          ringCount={allRings.length}
          onEnterWorkbench={() => {
            setIsEntryView(false);
            if (!currentRun && runs.length > 0) {
              void loadFullRunArtifacts(runs[0].run_id);
            }
          }}
          onWatchReplay={handleWatchOfficialReplay}
          onOpenRules={() => setRulesModalOpen(true)}
        />

        {/* Full-Bleed Workbench HUD Chrome */}
        {!isEntryView && (
          <>
            <TopControlBar
              datasetName={activeDataset?.name || '国标 81 环官方基准'}
              runStatus={runStatus}
              isRunning={isRunning}
              isReplaying={isReplaying}
              replaySpeed={replaySpeed}
              faultMode={faultMode}
              viewMode={viewMode}
              showCvBoxes={showCvBoxes}
              webglFailed={webglFailed}
              onBackToEntry={() => {
                setDrawerOpen(false);
                if (viewMode === 'unfold2d' && !webglFailed) setViewMode('hybrid');
                setIsEntryView(true);
              }}
              onOpenDatasetDrawer={() => handleToggleDrawer('datasets')}
              onChangeViewMode={setViewMode}
              onToggleCvBoxes={() => setShowCvBoxes((v) => !v)}
              onChangeFaultMode={setFaultMode}
              onChangeReplaySpeed={(spd) => {
                setReplaySpeed(spd);
                if (isReplaying && activeRunId) {
                  startReplayByRunId(activeRunId, spd);
                }
              }}
              onStartRun={() => void handleStartRun()}
              onCancelRun={() => void handleCancelRun()}
              onTriggerReplay={handleWatchOfficialReplay}
              onOpenProviders={() => setProvidersModalOpen(true)}
            />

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
              uploadingDataset={uploadingDataset}
              analyzingPhoto={analyzingPhoto}
              onToggleDrawer={handleToggleDrawer}
              onCloseDrawer={() => setDrawerOpen(false)}
              onSelectDataset={(dsId) => {
                setSelectedDatasetId(dsId);
                setFilterGrade('all');
              }}
              onUploadDataset={(f) => void handleUploadDataset(f)}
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
              onResetCamera={() => setResetCameraNonce((n) => n + 1)}
              onOpenRules={() => setRulesModalOpen(true)}
            />

            <RightDrawer
              activeTab={rightTab}
              collapsed={inspectorCollapsed}
              events={events}
              visionItems={visionItems}
              demoPhotos={demoPhotos}
              selectedPhotoId={selectedPhotoId}
              selectedRingId={selectedRingId}
              activeTraceKey={activeTraceKey}
              currentRun={currentRun}
              result={result}
              reportMd={reportMd}
              reportAnchors={reportAnchors}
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
              onFocusRing={(rid) => {
                setSelectedRingId(rid);
                setActiveTraceKey(`ring:${rid}`);
                setFocusRingNonce((n) => n + 1);
                if (viewMode === 'unfold2d' && !webglFailed) setViewMode('hybrid');
              }}
              onSelectTraceKey={(key) => {
                setActiveTraceKey(key);
                if (key.startsWith('ring:')) {
                  const rid = Number(key.replace('ring:', ''));
                  if (!Number.isNaN(rid)) {
                    setSelectedRingId(rid);
                    setFocusRingNonce((n) => n + 1);
                  }
                }
              }}
              onOpenDiffModal={() => void handleOpenDiffModal()}
            />
          </>
        )}

        {/* Non-blocking Error Toast */}
        {bannerError && (
          <div
            role="alert"
            className="glass-surface fixed left-1/2 top-[68px] z-40 flex -translate-x-1/2 items-center gap-3 rounded-[9px] border-[#E5484D]/50 bg-[#1B1115]/92 px-3.5 py-2 text-[12px] text-[#FECACA]"
          >
            <span>{bannerError}</span>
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
          onClose={() => setCompareModalOpen(false)}
        />
        <RulesModal
          open={rulesModalOpen}
          rules={rules}
          onClose={() => setRulesModalOpen(false)}
        />
      </div>
    </MotionConfig>
  );
}

export default App;
