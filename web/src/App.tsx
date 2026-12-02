import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, X } from 'lucide-react';
import { useTunnelCrew } from './hooks/useTunnelCrew';
import { TunnelCanvas3D, type HeroCameraPreset } from './components/TunnelCanvas3D';
import {
  LandingView,
  type EnterWorkbenchOptions,
} from './components/landing/LandingView';
import { ConfirmDialog } from './components/ui/Primitives';
import { CodeDiffDialog } from './components/v4/CodeDiffDialog';
import { PrepareRunView } from './components/v4/PrepareRunView';
import { ReportPage } from './components/v4/ReportPage';
import { ToolsPage } from './components/v4/ToolsPage';
import { TopNavBar } from './components/v4/TopNavBar';
import { WorkbenchPage } from './components/v4/WorkbenchPage';

type TransitionPhase =
  | 'idle'
  | 'preparing-to-app'
  | 'morphing-to-app'
  | 'preparing-to-landing'
  | 'morphing-to-landing';

interface StageRect {
  mode: 'absolute' | 'fixed';
  x: number;
  y: number;
  w: number;
  h: number;
  scale: number;
  radius: number;
  clipPath: string;
}

const DEFAULT_HERO_RINGS = Array.from({ length: 81 }, (_, i) => 100 + i);
const MORPH_DURATION_MS = 740;
const HERO_EXIT_MS = 170;

function computeFlipTarget(
  srcW: number,
  srcH: number,
  dst: DOMRect,
  targetRadius: number
): StageRect {
  const safeSrcW = Math.max(1, srcW);
  const safeSrcH = Math.max(1, srcH);
  const s = Math.max(dst.width / safeSrcW, dst.height / safeSrcH);
  const padX = Math.max(0, (safeSrcW - dst.width / s) / 2);
  const padY = Math.max(0, (safeSrcH - dst.height / s) / 2);
  const targetX = dst.left - padX * s;
  const targetY = dst.top - padY * s;
  const scaledRadius = s > 0 ? targetRadius / s : targetRadius;
  return {
    mode: 'fixed',
    x: targetX,
    y: targetY,
    w: safeSrcW,
    h: safeSrcH,
    scale: s,
    radius: 0,
    clipPath: `inset(${padY.toFixed(2)}px ${padX.toFixed(2)}px ${padY.toFixed(2)}px ${padX.toFixed(2)}px round ${scaledRadius.toFixed(2)}px)`,
  };
}

export const App: React.FC = () => {
  const tc = useTunnelCrew();
  const [showVisionWorkspace, setShowVisionWorkspace] = useState<boolean>(false);
  const [stagedPhotoCount, setStagedPhotoCount] = useState<number>(0);
  const [confirmCancelRunOpen, setConfirmCancelRunOpen] = useState<boolean>(false);
  const [toolsInitialTab, setToolsInitialTab] = useState<'history' | 'rules' | 'debug'>('history');
  const [toolsFocusSection, setToolsFocusSection] = useState<'pls' | null>(null);
  const [toolsFocusNonce, setToolsFocusNonce] = useState<number>(0);

  // Landing Cool-White Concept A 激光扫描与视角预设状态
  const [heroPreset, setHeroPreset] = useState<HeroCameraPreset>('overview');
  const [scanPaused, setScanPaused] = useState<boolean>(() =>
    typeof window !== 'undefined'
      ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
      : false
  );
  const [scanTelemetry, setScanTelemetry] = useState<{ ringId: number; meter: number }>({
    ringId: 146,
    meter: 51.5,
  });

  // 共享 3D 空间形变（/ Landing <-> /app/ Workbench 零重载、零 WebGL 重分配 720ms FLIP 飞行）
  const [transitionPhase, setTransitionPhase] = useState<TransitionPhase>('idle');
  const [stageRect, setStageRect] = useState<StageRect | null>(null);
  const [landingExiting, setLandingExiting] = useState<boolean>(false);
  const [enteringWorkbench, setEnteringWorkbench] = useState<boolean>(false);
  const [enteringLanding, setEnteringLanding] = useState<boolean>(false);

  const heroViewportSlotRef = useRef<HTMLDivElement | null>(null);
  const workbenchViewportSlotRef = useRef<HTMLDivElement | null>(null);
  const morphTimerRef = useRef<number | null>(null);
  const morphFadeTimerRef = useRef<number | null>(null);
  const morphRafRef = useRef<number | null>(null);
  const prepareStartActionRef = useRef<(() => Promise<void>) | null>(null);
  const clearStagedActionRef = useRef<(() => void) | null>(null);

  const autoOpenedVisionRef = useRef<boolean>(false);
  const prevRunStatusRef = useRef<string>(tc.runStatus);

  const clearMorphTimers = useCallback(() => {
    if (morphTimerRef.current !== null) {
      window.clearTimeout(morphTimerRef.current);
      morphTimerRef.current = null;
    }
    if (morphFadeTimerRef.current !== null) {
      window.clearTimeout(morphFadeTimerRef.current);
      morphFadeTimerRef.current = null;
    }
    if (morphRafRef.current !== null) {
      cancelAnimationFrame(morphRafRef.current);
      morphRafRef.current = null;
    }
  }, []);

  useEffect(() => clearMorphTimers, [clearMorphTimers]);

  // 挂起等待人工复核照片时自动展开复核工作区；确认完成后自动切回三维结果
  useEffect(() => {
    const prevStatus = prevRunStatusRef.current;
    prevRunStatusRef.current = tc.runStatus;
    const pendingCount = tc.pendingVisionItems.length;

    if (tc.runStatus === 'AWAITING_VISION_CONFIRM' && pendingCount > 0) {
      autoOpenedVisionRef.current = true;
      setShowVisionWorkspace(true);
      return;
    }

    const confirmedDone =
      prevStatus === 'AWAITING_VISION_CONFIRM' && tc.runStatus !== 'AWAITING_VISION_CONFIRM';
    const delivered = tc.runStatus === 'DELIVERED' || tc.runStatus === 'IDLE';
    if (confirmedDone || delivered) {
      setShowVisionWorkspace(false);
      if (autoOpenedVisionRef.current && (confirmedDone || tc.runStatus === 'DELIVERED')) {
        autoOpenedVisionRef.current = false;
        tc.setActivePage('workbench');
      }
      if (delivered) autoOpenedVisionRef.current = false;
    }
  }, [tc.pendingVisionItems.length, tc.runStatus, tc.setActivePage]);

  const verifyConsistentCount =
    Number(
      (tc.runDetail?.verify_result as { consistent_count?: number } | null)?.consistent_count ?? 0
    ) || 0;

  const activeRounds = tc.runDetail?.run?.rounds ?? (tc.diffData?.revisions?.length || 1);
  const isPrepareScreen = !tc.activeRunId && !tc.resultBundle && !tc.isRunning;

  const isLanding = tc.appMode === 'landing';
  const isMorphing =
    transitionPhase === 'morphing-to-app' || transitionPhase === 'morphing-to-landing';
  const isFlightActive = transitionPhase !== 'idle';

  // 即使处于文件夹上传准备态（isPrepareScreen），共享 3D 仍停泊在左上角槽位，确保落地页 -> 工作台 720ms 空间形变始终贯通
  const shared3DVisible =
    !tc.webglUnavailable &&
    (isFlightActive ||
      isLanding ||
      (tc.appMode === 'app' &&
        !tc.loadingInit &&
        tc.activePage === 'workbench' &&
        !showVisionWorkspace &&
        (isPrepareScreen || tc.viewMode !== 'unfold2d') &&
        !tc.fullscreen3D));

  // 停泊态同步：使用 document-space absolute 坐标紧贴目标槽位，滚动零抖动
  const syncDockedSlotRect = useCallback(() => {
    if (transitionPhase !== 'idle') return;
    const slotEl = isLanding ? heroViewportSlotRef.current : workbenchViewportSlotRef.current;
    if (!slotEl) return;
    const r = slotEl.getBoundingClientRect();
    if (r.width < 40 || r.height < 40) return;
    setStageRect({
      mode: 'absolute',
      x: Math.round(r.left + window.scrollX),
      y: Math.round(r.top + window.scrollY),
      w: Math.round(r.width),
      h: Math.round(r.height),
      scale: 1,
      radius: isLanding ? 0 : 12,
      clipPath: 'none',
    });
  }, [isLanding, transitionPhase]);

  useLayoutEffect(() => {
    if (transitionPhase !== 'idle' || !shared3DVisible) return;
    syncDockedSlotRect();
    const raf = requestAnimationFrame(syncDockedSlotRect);
    const slotEl = isLanding ? heroViewportSlotRef.current : workbenchViewportSlotRef.current;
    const ro = slotEl ? new ResizeObserver(syncDockedSlotRect) : null;
    if (slotEl && ro) ro.observe(slotEl);
    window.addEventListener('resize', syncDockedSlotRect);
    return () => {
      cancelAnimationFrame(raf);
      ro?.disconnect();
      window.removeEventListener('resize', syncDockedSlotRect);
    };
  }, [
    isLanding,
    isPrepareScreen,
    shared3DVisible,
    showVisionWorkspace,
    syncDockedSlotRect,
    tc.activePage,
    tc.bannerError,
    tc.bannerInfo,
    tc.fullscreen3D,
    tc.loadingInit,
    tc.resultBundle,
    tc.viewMode,
    transitionPhase,
  ]);

  // 正向空间形变：t=0ms 即刻启动 720ms Uniform-Scale FLIP + clip-path 零重分配飞行 -> /app/ 工作台左上角停泊槽
  const handleEnterWorkbench = useCallback(
    async (opts?: EnterWorkbenchOptions) => {
      clearMorphTimers();
      setEnteringLanding(false);
      const targetTab = opts?.tab ?? 'workbench';
      const reduced =
        typeof window !== 'undefined' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;

      if (reduced || targetTab !== 'workbench' || tc.webglUnavailable) {
        setLandingExiting(false);
        setEnteringWorkbench(false);
        await tc.enterWorkbench(opts);
        setTransitionPhase('idle');
        return;
      }

      const srcEl = heroViewportSlotRef.current;
      const srcRect = srcEl?.getBoundingClientRect();
      const srcInView =
        srcRect &&
        srcRect.width > 80 &&
        srcRect.height > 80 &&
        srcRect.bottom > 40 &&
        srcRect.top < window.innerHeight - 40;

      const srcW = srcInView ? Math.round(srcRect.width) : Math.round(window.innerWidth);
      const srcH = srcInView
        ? Math.round(srcRect.height)
        : Math.round(Math.max(600, window.innerHeight - 60));
      const srcX = srcInView ? Math.round(srcRect.left) : 0;
      const srcY = srcInView ? Math.round(srcRect.top) : 60;

      const startRect: StageRect = {
        mode: 'fixed',
        x: srcX,
        y: srcY,
        w: srcW,
        h: srcH,
        scale: 1,
        radius: 0,
        clipPath: 'inset(0px 0px 0px 0px round 0px)',
      };

      // t = 0ms: 锁定固定宽高起始帧（零 ResizeObserver 触发），同时卸载过渡 Landing 覆盖层并挂载工作台
      setStageRect(startRect);
      setTransitionPhase('preparing-to-app');
      setLandingExiting(true);
      setEnteringWorkbench(true);
      await tc.enterWorkbench(opts);

      morphFadeTimerRef.current = window.setTimeout(() => {
        setLandingExiting(false);
      }, HERO_EXIT_MS);

      morphRafRef.current = requestAnimationFrame(() => {
        morphRafRef.current = requestAnimationFrame(() => {
          const dstEl = workbenchViewportSlotRef.current;
          if (dstEl) {
            const dst = dstEl.getBoundingClientRect();
            if (dst.width > 40 && dst.height > 40) {
              setTransitionPhase('morphing-to-app');
              setStageRect(computeFlipTarget(srcW, srcH, dst, 12));
            }
          }
          morphTimerRef.current = window.setTimeout(() => {
            const finalDst = workbenchViewportSlotRef.current?.getBoundingClientRect();
            if (finalDst && finalDst.width > 40 && finalDst.height > 40) {
              setStageRect({
                mode: 'absolute',
                x: Math.round(finalDst.left + window.scrollX),
                y: Math.round(finalDst.top + window.scrollY),
                w: Math.round(finalDst.width),
                h: Math.round(finalDst.height),
                scale: 1,
                radius: 12,
                clipPath: 'none',
              });
            }
            setTransitionPhase('idle');
            setEnteringWorkbench(false);
            setLandingExiting(false);
          }, MORPH_DURATION_MS);
        });
      });
    },
    [clearMorphTimers, tc]
  );

  // 反向空间形变：点击工作台品牌 TunnelCrew 零重分配 FLIP 飞回 / 冷白 Hero（720ms 零重载）
  const handleReturnToLanding = useCallback(() => {
    clearMorphTimers();
    setLandingExiting(false);
    setEnteringWorkbench(false);
    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const srcEl = workbenchViewportSlotRef.current;
    const canReverseMorph =
      !reduced &&
      !tc.webglUnavailable &&
      tc.appMode === 'app' &&
      tc.activePage === 'workbench' &&
      !showVisionWorkspace &&
      (isPrepareScreen || tc.viewMode !== 'unfold2d') &&
      Boolean(srcEl);

    if (!canReverseMorph || !srcEl) {
      setEnteringLanding(false);
      tc.returnToLanding();
      setTransitionPhase('idle');
      return;
    }

    const src = srcEl.getBoundingClientRect();
    const srcW = Math.round(src.width);
    const srcH = Math.round(src.height);

    setStageRect({
      mode: 'fixed',
      x: Math.round(src.left),
      y: Math.round(src.top),
      w: srcW,
      h: srcH,
      scale: 1,
      radius: 0,
      clipPath: 'inset(0px 0px 0px 0px round 12px)',
    });
    setTransitionPhase('preparing-to-landing');
    setHeroPreset('overview');
    setEnteringLanding(true);
    tc.returnToLanding();

    morphRafRef.current = requestAnimationFrame(() => {
      morphRafRef.current = requestAnimationFrame(() => {
        const dstEl = heroViewportSlotRef.current;
        if (dstEl) {
          const dst = dstEl.getBoundingClientRect();
          if (dst.width > 40 && dst.height > 40) {
            setTransitionPhase('morphing-to-landing');
            setStageRect(computeFlipTarget(srcW, srcH, dst, 0));
          }
        }
        morphTimerRef.current = window.setTimeout(() => {
          const finalDst = heroViewportSlotRef.current?.getBoundingClientRect();
          if (finalDst && finalDst.width > 40 && finalDst.height > 40) {
            setStageRect({
              mode: 'absolute',
              x: Math.round(finalDst.left + window.scrollX),
              y: Math.round(finalDst.top + window.scrollY),
              w: Math.round(finalDst.width),
              h: Math.round(finalDst.height),
              scale: 1,
              radius: 0,
              clipPath: 'none',
            });
          }
          setTransitionPhase('idle');
          setEnteringLanding(false);
        }, MORPH_DURATION_MS);
      });
    });
  }, [clearMorphTimers, isPrepareScreen, showVisionWorkspace, tc]);

  const handleJumpToToolsPls = useCallback(() => {
    autoOpenedVisionRef.current = false;
    setShowVisionWorkspace(false);
    setToolsInitialTab('debug');
    setToolsFocusSection('pls');
    setToolsFocusNonce((n) => n + 1);
    tc.setActivePage('tools');
  }, [tc]);

  const sharedTheme =
    isLanding ||
    transitionPhase === 'preparing-to-landing' ||
    transitionPhase === 'morphing-to-landing'
      ? 'light'
      : tc.surfaceTheme;
  const sharedLandingMode =
    isLanding ||
    transitionPhase === 'preparing-to-landing' ||
    transitionPhase === 'morphing-to-landing';
  const stageZIndex =
    transitionPhase === 'preparing-to-app' || transitionPhase === 'morphing-to-app'
      ? 35
      : transitionPhase === 'preparing-to-landing' || transitionPhase === 'morphing-to-landing'
      ? 15
      : isLanding
      ? 10
      : 20;

  const uploadedDatasetRings =
    !sharedLandingMode &&
    tc.currentDataset &&
    !tc.currentDataset.is_builtin &&
    tc.currentDataset.dataset_id !== 'photo_only_clean' &&
    tc.currentDataset.all_rings?.length
      ? tc.currentDataset.all_rings
      : DEFAULT_HERO_RINGS;

  return (
    <div className="relative flex min-h-dvh flex-col bg-[#F5F7FA] text-[#0F172A]">
      {/* 持久化共享 3D 舞台：跨 / Landing 与 /app/ Workbench 永不卸载、零重分配、720ms FLIP + clip-path 空间飞行 */}
      <div
        aria-hidden={!shared3DVisible}
        className={`shared-3d-stage ${isMorphing ? 'is-morphing' : ''} ${
          sharedTheme === 'light' ? 'bg-transparent' : 'bg-[#131B29]'
        }`}
        style={{
          position: stageRect?.mode === 'fixed' ? 'fixed' : 'absolute',
          top: 0,
          left: 0,
          transform: stageRect
            ? `translate3d(${stageRect.x}px, ${stageRect.y}px, 0) scale(${stageRect.scale})`
            : 'translate3d(-9999px, 0, 0)',
          width: stageRect ? `${stageRect.w}px` : '640px',
          height: stageRect ? `${stageRect.h}px` : '420px',
          clipPath: stageRect?.clipPath ?? 'none',
          borderRadius: stageRect ? `${stageRect.radius}px` : '0px',
          zIndex: stageZIndex,
          opacity: shared3DVisible && stageRect ? 1 : 0,
          visibility: shared3DVisible ? 'visible' : 'hidden',
          pointerEvents: shared3DVisible && !isFlightActive ? 'auto' : 'none',
        }}
      >
        <TunnelCanvas3D
          allRings={uploadedDatasetRings}
          ringResults={sharedLandingMode ? [] : tc.ringResults}
          liveRingGrades={sharedLandingMode ? [] : tc.liveRingGrades}
          anomalyRings={sharedLandingMode ? [] : tc.anomalyRings}
          redlineHits={sharedLandingMode ? [] : tc.redlineHits}
          countermeasureSections={sharedLandingMode ? [] : tc.countermeasureSections}
          visionItems={sharedLandingMode ? [] : tc.visionItems}
          viewMode={sharedLandingMode || isPrepareScreen ? (tc.viewMode === 'solid' ? 'solid' : 'hybrid') : tc.viewMode}
          surfaceTheme={sharedTheme}
          landingMode={sharedLandingMode}
          isFlightMorphing={isFlightActive}
          cameraPreset={heroPreset}
          scanPaused={scanPaused}
          onScanTelemetry={setScanTelemetry}
          showCvBoxes={sharedLandingMode || isPrepareScreen ? false : tc.showCvBoxes}
          filterGrade={sharedLandingMode || isPrepareScreen ? 'all' : tc.filterGrade}
          selectedRingId={tc.selectedRingId}
          isEntryView={sharedLandingMode}
          inspectorCollapsed={true}
          resetCameraNonce={tc.resetCameraNonce}
          focusRingNonce={tc.focusRingNonce}
          visible={shared3DVisible}
          onSelectRing={(rid) => tc.handleFocusRing(rid)}
          onSelectCvBox={(rid, photoId) => {
            tc.handleFocusRing(rid);
            if (photoId) {
              tc.setSelectedPhotoId(photoId);
              setShowVisionWorkspace(true);
            }
          }}
          onWebGLUnavailable={() => tc.setWebglUnavailable(true)}
        />
      </div>

      {(isLanding || landingExiting) && (
        <div
          className={
            landingExiting
              ? 'tc-landing-exit-layer pointer-events-none fixed inset-0 z-[25] overflow-hidden'
              : undefined
          }
        >
          <LandingView
            heroViewportSlotRef={heroViewportSlotRef}
            activePreset={heroPreset}
            onSelectPreset={setHeroPreset}
            scanPaused={scanPaused}
            onToggleScan={() => setScanPaused((v) => !v)}
            onResetCamera={() => {
              setHeroPreset('overview');
              tc.triggerResetCamera();
            }}
            scanTelemetry={scanTelemetry}
            onEnterWorkbench={(opts) => void handleEnterWorkbench(opts)}
            isTransitioningOut={landingExiting}
            isEnteringFromApp={enteringLanding}
          />
        </div>
      )}

      {!isLanding && (
        <div
          data-workbench-entering={enteringWorkbench ? 'true' : undefined}
          className="flex min-h-dvh flex-col"
        >
          <TopNavBar
            activePage={tc.activePage}
            onChangePage={(p) => {
              autoOpenedVisionRef.current = false;
              tc.setActivePage(p);
              if (p !== 'workbench') setShowVisionWorkspace(false);
            }}
            onReturnToLanding={handleReturnToLanding}
            currentDataset={tc.currentDataset}
            hasUploadedPhotos={tc.visionItems.length > 0 || stagedPhotoCount > 0}
            isRunning={tc.isRunning}
            isReplaying={tc.isReplaying}
            isAwaitingVision={tc.isAwaitingVision}
            hasResultView={!isPrepareScreen}
            runStatus={tc.runStatus}
            ringCount={tc.currentDataset?.ring_count ?? tc.ringResults.length ?? 0}
            intervalLevel={tc.resultBundle?.interval_level ?? null}
            pendingCount={tc.pendingVisionItems.length}
            onGoReport={() => tc.setActivePage('report')}
            onNewDiagnosis={() => {
              clearStagedActionRef.current?.();
              setStagedPhotoCount(0);
              setShowVisionWorkspace(false);
              tc.handleNewDiagnosis();
            }}
            onCancelRun={() => setConfirmCancelRunOpen(true)}
            onGoVisionReview={() => {
              autoOpenedVisionRef.current = false;
              tc.setActivePage('workbench');
              setShowVisionWorkspace(true);
            }}
          />

          {/* 全局轻量状态提示条 */}
          {(tc.bannerError || tc.bannerInfo) && (
            <div className="mx-auto mt-3 w-full max-w-[1360px] px-4 sm:px-6">
              {tc.bannerError && (
                <div
                  role="alert"
                  className="flex items-center justify-between gap-3 rounded-[12px] border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-[14px] font-semibold text-[#B91C1C]"
                >
                  <div className="flex items-center gap-2">
                    <AlertCircle className="h-4 w-4 shrink-0" />
                    <span>{tc.bannerError}</span>
                  </div>
                  <button
                    type="button"
                    aria-label="关闭错误提示"
                    onClick={() => tc.setBannerError(null)}
                    className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] hover:bg-[#FEE2E2]"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              )}

              {!tc.bannerError && tc.bannerInfo && (
                <div
                  role="status"
                  className="flex items-center justify-between gap-3 rounded-[12px] border border-[#BFDBFE] bg-[#EFF6FF] px-4 py-3 text-[14px] font-semibold text-[#1D4ED8]"
                >
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                    <span>{tc.bannerInfo}</span>
                  </div>
                  <button
                    type="button"
                    aria-label="关闭状态提示"
                    onClick={() => tc.setBannerInfo(null)}
                    className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] hover:bg-[#DBEAFE]"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              )}
            </div>
          )}

          <div className="flex-1">
            {tc.loadingInit ? (
              <main className="mx-auto flex max-w-[1360px] flex-col items-center justify-center gap-2 px-5 py-24 text-center">
                <h1 className="text-[22px] font-bold text-[#0F172A]">TunnelCrew 盾构隧道健康诊断工作台</h1>
                <p className="text-[15px] font-medium text-[#475569]">正在初始化工作台环境...</p>
              </main>
            ) : tc.activePage === 'workbench' && isPrepareScreen ? (
              <div key="page-prepare" className="tc-page-in">
                <PrepareRunView
                  workbenchViewportSlotRef={workbenchViewportSlotRef}
                  surfaceTheme={tc.surfaceTheme}
                  onChangeSurfaceTheme={tc.setSurfaceTheme}
                  viewMode={tc.viewMode}
                  onChangeViewMode={tc.setViewMode}
                  onResetCamera={tc.triggerResetCamera}
                  webglUnavailable={tc.webglUnavailable}
                  currentDataset={tc.currentDataset}
                  visionItems={tc.visionItems}
                  uploadingDataset={tc.uploadingDataset}
                  analyzingPhoto={tc.analyzingPhoto}
                  onUploadDataset={(f) => tc.handleUploadDataset(f)}
                  onUploadPhoto={(f, r, b, s) => tc.handleUploadPhoto(f, r, b, s)}
                  onRemovePhoto={tc.handleRemovePhoto}
                  onClearPhotos={tc.handleClearPhotos}
                  onResetAll={() => {
                    setStagedPhotoCount(0);
                    setShowVisionWorkspace(false);
                    tc.handleNewDiagnosis();
                  }}
                  onStartRun={(photoIds) => {
                    setShowVisionWorkspace(false);
                    void tc.handleStartRun('none', photoIds);
                  }}
                  onStagedCountChange={setStagedPhotoCount}
                  registerStartAction={(fn) => {
                    prepareStartActionRef.current = fn;
                  }}
                  registerClearStaged={(fn) => {
                    clearStagedActionRef.current = fn;
                  }}
                />
              </div>
            ) : tc.activePage === 'workbench' ? (
              <div key="page-workbench" className="tc-page-in">
                <WorkbenchPage
                  workbenchViewportSlotRef={workbenchViewportSlotRef}
                  surfaceTheme={tc.surfaceTheme}
                  onChangeSurfaceTheme={tc.setSurfaceTheme}
                  dataset={tc.currentDataset}
                  activeRunId={tc.activeRunId}
                  runStatus={tc.runStatus}
                  isRunning={tc.isRunning}
                  isReplaying={tc.isReplaying}
                  replaySpeed={tc.replaySpeed}
                  onChangeReplaySpeed={tc.setReplaySpeed}
                  rounds={activeRounds}
                  events={tc.events}
                  resultBundle={tc.resultBundle}
                  ringResults={tc.ringResults}
                  countermeasureSections={tc.countermeasureSections}
                  redlineHits={tc.redlineHits}
                  liveRingGrades={tc.liveRingGrades}
                  anomalyRings={tc.anomalyRings}
                  diffData={tc.diffData}
                  llmCalls={tc.llmCalls}
                  verifyConsistentCount={verifyConsistentCount}
                  visionItems={tc.visionItems}
                  pendingVisionItems={tc.pendingVisionItems}
                  selectedPhotoId={tc.selectedPhotoId}
                  onSelectPhoto={tc.setSelectedPhotoId}
                  viewMode={tc.viewMode}
                  onChangeViewMode={tc.setViewMode}
                  showCvBoxes={tc.showCvBoxes}
                  onToggleCvBoxes={() => tc.setShowCvBoxes((v) => !v)}
                  filterGrade={tc.filterGrade}
                  onChangeFilterGrade={tc.setFilterGrade}
                  selectedRingId={tc.selectedRingId}
                  selectedRingResult={tc.selectedRingResult}
                  onFocusRing={tc.handleFocusRing}
                  onOpenRingTrace={tc.handleOpenRingTrace}
                  resetCameraNonce={tc.resetCameraNonce}
                  onResetCamera={tc.triggerResetCamera}
                  focusRingNonce={tc.focusRingNonce}
                  fullscreen3D={tc.fullscreen3D}
                  onToggleFullscreen3D={tc.setFullscreen3D}
                  webglUnavailable={tc.webglUnavailable}
                  onWebglUnavailable={() => tc.setWebglUnavailable(true)}
                  showVisionWorkspace={showVisionWorkspace}
                  onSetShowVisionWorkspace={setShowVisionWorkspace}
                  onConfirmPhotoDecision={tc.handleConfirmPhotoDecision}
                  onStartReplay={(speed) => {
                    if (tc.activeRunId) tc.handleStartReplay(tc.activeRunId, speed);
                  }}
                  onOpenDiff={() => tc.setDiffModalOpen(true)}
                  onNewDiagnosis={() => {
                    clearStagedActionRef.current?.();
                    setStagedPhotoCount(0);
                    setShowVisionWorkspace(false);
                    tc.handleNewDiagnosis();
                  }}
                  onRetryRun={() => {
                    setShowVisionWorkspace(false);
                    void tc.handleRetryCurrentRun();
                  }}
                />
              </div>
            ) : tc.activePage === 'report' ? (
              <div key="page-report" className="tc-page-in">
                <ReportPage
                  activeRunId={tc.activeRunId}
                  datasetName={tc.currentDataset?.name ?? tc.selectedDatasetId}
                  resultBundle={tc.resultBundle}
                  reportMd={tc.reportMd}
                  reportAnchors={tc.reportAnchors}
                  artifacts={tc.artifacts}
                  visionItems={tc.visionItems}
                  verifyConsistentCount={verifyConsistentCount}
                  rounds={activeRounds}
                  traceData={tc.traceData}
                  activeTraceEntry={tc.activeTraceEntry}
                  traceOpenNonce={tc.traceOpenNonce}
                  llmCalls={tc.llmCalls}
                  onSelectTrace={tc.setSelectedTraceId}
                  onJumpToRing={tc.handleJumpToRingFromReport}
                  onJumpToToolsPls={handleJumpToToolsPls}
                  onOpenDiff={() => tc.setDiffModalOpen(true)}
                  onBackWorkbench={() => tc.setActivePage('workbench')}
                />
              </div>
            ) : (
              <div key="page-tools" className="tc-page-in">
                <ToolsPage
                  runs={tc.visibleRuns}
                  datasets={tc.visibleDatasets}
                  selectedDatasetId={tc.selectedDatasetId}
                  activeRunId={tc.activeRunId}
                  rules={tc.rules}
                  providers={tc.providers}
                  compareData={tc.compareData}
                  initialTab={toolsInitialTab}
                  focusSection={toolsFocusSection}
                  focusNonce={toolsFocusNonce}
                  onGoWorkbench={() => tc.setActivePage('workbench')}
                  onOpenRun={(rid) => void tc.handleOpenHistoryRun(rid)}
                  onReplayRun={(rid) => tc.handleStartReplay(rid)}
                  onArchiveToggle={(rid, arch) => void tc.handleArchiveToggle(rid, arch)}
                  onCompareRuns={tc.handleCompareRuns}
                  onRunFaultDrill={(fm, dsId) => {
                    const uploaded = tc.visibleDatasets.filter(
                      (d) => !d.is_builtin && d.dataset_id !== 'photo_only_clean' && d.ring_count > 0
                    );
                    const targetDs =
                      (dsId && uploaded.some((d) => d.dataset_id === dsId) ? dsId : null) ??
                      (uploaded.some((d) => d.dataset_id === tc.selectedDatasetId)
                        ? tc.selectedDatasetId
                        : null) ??
                      uploaded[0]?.dataset_id;
                    if (!targetDs) {
                      tc.setBannerError('请先在「诊断工作台」上传测试集文件夹，再执行多智能体查错打回演练。');
                      tc.setActivePage('workbench');
                      return;
                    }
                    setShowVisionWorkspace(false);
                    tc.setFaultMode(fm);
                    void tc.handleStartRun(fm, [], targetDs);
                  }}
                  onRefreshProviders={tc.refreshProviders}
                  onRefreshRuns={tc.refreshRunsList}
                />
              </div>
            )}
          </div>

          <footer className="mt-8 border-t border-[#E2E8F0] bg-white/70">
            <div className="mx-auto flex w-full max-w-[1360px] flex-wrap items-center justify-between gap-2 px-4 py-3 text-[13px] text-[#526075] sm:px-6">
              <span>TunnelCrew · 依据 T/CECS 788-2020 盾构隧道结构病害检测技术规程</span>
            </div>
          </footer>
        </div>
      )}

      <CodeDiffDialog
        open={tc.diffModalOpen}
        onClose={() => tc.setDiffModalOpen(false)}
        diffData={tc.diffData}
      />

      <ConfirmDialog
        open={confirmCancelRunOpen}
        title={tc.isReplaying ? '停止当前回放' : '终止正在运行的评估'}
        description={
          tc.isReplaying
            ? '确定停止当前协作过程回放吗？你可以随时再次发起回放。'
            : '确定要终止当前正在运行的评估任务吗？终止后本次任务不会生成正式报告。'
        }
        confirmLabel={tc.isReplaying ? '确认停止' : '确认终止'}
        cancelLabel="继续运行"
        danger
        onCancel={() => setConfirmCancelRunOpen(false)}
        onConfirm={() => {
          setConfirmCancelRunOpen(false);
          void tc.handleCancelRun();
        }}
      />
    </div>
  );
};

export default App;
