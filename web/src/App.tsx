import React, { useEffect, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, X } from 'lucide-react';
import { useTunnelCrew } from './hooks/useTunnelCrew';
import { CodeDiffDialog } from './components/v4/CodeDiffDialog';
import { PrepareRunView } from './components/v4/PrepareRunView';
import { ReportPage } from './components/v4/ReportPage';
import { ToolsPage } from './components/v4/ToolsPage';
import { TopNavBar } from './components/v4/TopNavBar';
import { WorkbenchPage } from './components/v4/WorkbenchPage';

export const App: React.FC = () => {
  const tc = useTunnelCrew();
  const [showVisionWorkspace, setShowVisionWorkspace] = useState<boolean>(false);
  const [stagedPhotoCount, setStagedPhotoCount] = useState<number>(0);
  const prepareStartActionRef = useRef<(() => Promise<void>) | null>(null);
  const clearStagedActionRef = useRef<(() => void) | null>(null);

  // 视觉确认门禁自动切换的一次性回落守卫：
  // autoOpenedVisionRef 记录本次挂起是否由系统自动切入视觉确认工作区，
  // 用户手动导航时清除，确认完成后仅自动切回工作台一次，避免循环切换。
  const autoOpenedVisionRef = useRef<boolean>(false);
  const prevRunStatusRef = useRef<string>(tc.runStatus);

  // 当后端挂起等待人工复核照片时，自动切换到工作台并展开宽画幅照片复核区；确认完成后自动切回三维结果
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
  const isPhotoOnlyMode = !tc.currentDataset || tc.currentDataset.dataset_id === 'photo_only_clean';
  const canStartDiagnosis =
    !tc.uploadingDataset &&
    !tc.analyzingPhoto &&
    Boolean(tc.currentDataset) &&
    (!isPhotoOnlyMode || tc.visionItems.length > 0 || stagedPhotoCount > 0);

  return (
    <div className="min-h-dvh bg-[#F5F7FA] text-[#0F172A]">
      <TopNavBar
        activePage={tc.activePage}
        onChangePage={(p) => {
          // 用户手动导航后不再自动切页，避免打断手动浏览
          autoOpenedVisionRef.current = false;
          tc.setActivePage(p);
          if (p !== 'workbench') setShowVisionWorkspace(false);
        }}
        datasets={tc.datasets}
        selectedDatasetId={tc.selectedDatasetId}
        onSelectDataset={(dsId) => {
          if (
            (tc.visionItems.length > 0 || stagedPhotoCount > 0) &&
            dsId !== tc.selectedDatasetId &&
            !window.confirm('切换算例将清空当前已选或已上传的现场照片，确定继续吗？')
          ) {
            return;
          }
          clearStagedActionRef.current?.();
          setStagedPhotoCount(0);
          setShowVisionWorkspace(false);
          tc.handleSelectDataset(dsId);
        }}
        isRunning={tc.isRunning}
        isAwaitingVision={tc.isAwaitingVision}
        hasResultView={!isPrepareScreen}
        canStartDiagnosis={canStartDiagnosis}
        pendingCount={tc.pendingVisionItems.length}
        onStartRun={() => {
          if (isPrepareScreen && prepareStartActionRef.current) {
            void prepareStartActionRef.current();
            return;
          }
          setShowVisionWorkspace(false);
          void tc.handleStartRun('none');
        }}
        onNewDiagnosis={() => {
          setShowVisionWorkspace(false);
          tc.handleNewDiagnosis();
        }}
        onCancelRun={() => {
          if (window.confirm('确定要终止当前正在运行的评估任务吗？')) {
            void tc.handleCancelRun();
          }
        }}
        onGoVisionReview={() => {
          // 手动进入视觉复核不算系统自动切换，完成后不强制切页
          autoOpenedVisionRef.current = false;
          tc.setActivePage('workbench');
          setShowVisionWorkspace(true);
        }}
      />

      {/* 全局轻量状态提示条 */}
      {(tc.bannerError || tc.bannerInfo) && (
        <div className="mx-auto mt-4 w-full max-w-[1180px] px-5">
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

      {tc.loadingInit ? (
        <main className="mx-auto flex max-w-[1180px] flex-col items-center justify-center gap-2 px-5 py-24 text-center">
          <h1 className="text-[22px] font-bold text-[#0F172A]">TunnelCrew 盾构隧道健康诊断工作台</h1>
          <p className="text-[15px] font-medium text-[#475569]">正在加载隧道数据与归档记录...</p>
        </main>
      ) : tc.activePage === 'workbench' && isPrepareScreen ? (
        <div key="page-prepare" className="tc-page-in">
          <PrepareRunView
            currentDataset={tc.currentDataset}
            availablePreset={tc.availablePresetForDataset}
            presetRun81={tc.presetRun81}
            presetRun582={tc.presetRun582}
            visionItems={tc.visionItems}
            uploadingDataset={tc.uploadingDataset}
            analyzingPhoto={tc.analyzingPhoto}
            onUploadDataset={(f) => tc.handleUploadDataset(f)}
            onUploadPhoto={(f, r, b, s) => tc.handleUploadPhoto(f, r, b, s)}
            onRemovePhoto={tc.handleRemovePhoto}
            onClearPhotos={tc.handleClearPhotos}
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
            onRunBenchmark={(dsId) => {
              setShowVisionWorkspace(false);
              void tc.handleStartRun('none', [], dsId);
            }}
            onLoadPresetRun={(rid) => void tc.handleOpenHistoryRun(rid)}
          />
        </div>
      ) : tc.activePage === 'workbench' ? (
        <div key="page-workbench" className="tc-page-in">
          <WorkbenchPage
            dataset={tc.currentDataset}
            availablePreset={tc.availablePresetForDataset}
            activeRunId={tc.activeRunId}
            runStatus={tc.runStatus}
            isRunning={tc.isRunning}
            isArchivedPreview={tc.isArchivedPreview}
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
            onLoadPresetRun={(rid) => void tc.handleOpenHistoryRun(rid)}
            onStartReplay={() => {
              if (tc.activeRunId) tc.handleStartReplay(tc.activeRunId);
            }}
            onOpenDiff={() => tc.setDiffModalOpen(true)}
            onGoReport={() => tc.setActivePage('report')}
            onNewDiagnosis={() => {
              setShowVisionWorkspace(false);
              tc.handleNewDiagnosis();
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
            traceData={tc.traceData}
            activeTraceEntry={tc.activeTraceEntry}
            llmCalls={tc.llmCalls}
            onSelectTrace={tc.setSelectedTraceId}
            onJumpToRing={tc.handleJumpToRingFromReport}
            onOpenDiff={() => tc.setDiffModalOpen(true)}
            onBackWorkbench={() => tc.setActivePage('workbench')}
          />
        </div>
      ) : (
        <div key="page-tools" className="tc-page-in">
          <ToolsPage
            runs={tc.runs}
            datasets={tc.datasets}
            selectedDatasetId={tc.selectedDatasetId}
            activeRunId={tc.activeRunId}
            rules={tc.rules}
            providers={tc.providers}
            compareData={tc.compareData}
            onOpenRun={(rid) => void tc.handleOpenHistoryRun(rid)}
            onReplayRun={(rid) => tc.handleStartReplay(rid)}
            onArchiveToggle={(rid, arch) => void tc.handleArchiveToggle(rid, arch)}
            onCompareRuns={tc.handleCompareRuns}
            onRunFaultDrill={(fm) => {
              setShowVisionWorkspace(false);
              tc.setFaultMode(fm);
              // 若当前停留在空白实拍模板，自动切换至 81 环权威基准执行查错演练，避免开箱报错
              const drillDs =
                tc.selectedDatasetId === 'photo_only_clean' ? 'case1_cecs81' : tc.selectedDatasetId;
              void tc.handleStartRun(fm, [], drillDs);
            }}
            onRefreshProviders={tc.refreshProviders}
            onRefreshRuns={tc.refreshRunsList}
          />
        </div>
      )}

      <CodeDiffDialog
        open={tc.diffModalOpen}
        onClose={() => tc.setDiffModalOpen(false)}
        diffData={tc.diffData}
      />
    </div>
  );
};

export default App;
