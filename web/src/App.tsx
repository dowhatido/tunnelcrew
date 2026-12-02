import React, { useEffect, useState } from 'react';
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
  const [dismissedBanner, setDismissedBanner] = useState<string | null>(null);

  // 当后端挂起等待人工复核照片时，自动切换到宽画幅照片复核区；完成后自动切回三维结果
  useEffect(() => {
    if (tc.runStatus === 'AWAITING_VISION_CONFIRM' && tc.pendingVisionItems.length > 0) {
      setShowVisionWorkspace(true);
    } else if (tc.runStatus === 'DELIVERED' || tc.runStatus === 'IDLE') {
      setShowVisionWorkspace(false);
    }
  }, [tc.pendingVisionItems.length, tc.runStatus]);

  const verifyConsistentCount =
    Number(
      (tc.runDetail?.verify_result as { consistent_count?: number } | null)?.consistent_count ?? 0
    ) || 0;

  const activeRounds = tc.runDetail?.run?.rounds ?? (tc.diffData?.revisions?.length || 1);
  const isPrepareScreen = !tc.activeRunId && !tc.resultBundle && !tc.isRunning;

  const visibleInfo = tc.bannerInfo && tc.bannerInfo !== dismissedBanner ? tc.bannerInfo : null;

  return (
    <div className="min-h-screen bg-[#F5F7FA] text-[#0F172A]">
      <TopNavBar
        activePage={tc.activePage}
        onChangePage={(p) => {
          tc.setActivePage(p);
          if (p !== 'workbench') setShowVisionWorkspace(false);
        }}
        datasets={tc.datasets}
        selectedDatasetId={tc.selectedDatasetId}
        onSelectDataset={(dsId) => {
          setShowVisionWorkspace(false);
          tc.handleSelectDataset(dsId);
        }}
        isRunning={tc.isRunning}
        isAwaitingVision={tc.isAwaitingVision}
        hasResultView={!isPrepareScreen}
        pendingCount={tc.pendingVisionItems.length}
        onStartRun={() => {
          setShowVisionWorkspace(false);
          void tc.handleStartRun('none');
        }}
        onNewDiagnosis={() => {
          setShowVisionWorkspace(false);
          tc.handleNewDiagnosis();
        }}
        onCancelRun={() => void tc.handleCancelRun()}
        onGoVisionReview={() => {
          tc.setActivePage('workbench');
          setShowVisionWorkspace(true);
        }}
      />

      {/* 全局轻量状态提示条 */}
      {(tc.bannerError || visibleInfo) && (
        <div className="mx-auto mt-4 w-full max-w-[1180px] px-5">
          {tc.bannerError && (
            <div
              role="alert"
              className="flex items-center justify-between gap-3 rounded-[10px] border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-[14px] font-semibold text-[#B91C1C]"
            >
              <div className="flex items-center gap-2">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{tc.bannerError}</span>
              </div>
              <button
                type="button"
                aria-label="关闭错误提示"
                onClick={() => tc.setBannerError(null)}
                className="inline-flex h-7 w-7 items-center justify-center rounded-[6px] hover:bg-red-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )}

          {!tc.bannerError && visibleInfo && (
            <div
              role="status"
              className="flex items-center justify-between gap-3 rounded-[10px] border border-[#BFDBFE] bg-[#EFF6FF] px-4 py-3 text-[14px] font-semibold text-[#1D4ED8]"
            >
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>{visibleInfo}</span>
              </div>
              <button
                type="button"
                aria-label="关闭提示"
                onClick={() => setDismissedBanner(visibleInfo)}
                className="inline-flex h-7 w-7 items-center justify-center rounded-[6px] hover:bg-blue-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )}
        </div>
      )}

      {tc.loadingInit ? (
        <main className="mx-auto flex max-w-[1180px] items-center justify-center px-5 py-24">
          <p className="text-[15px] font-semibold text-[#475569]">正在加载隧道数据与归档记录...</p>
        </main>
      ) : tc.activePage === 'workbench' && isPrepareScreen ? (
        <PrepareRunView
          currentDataset={tc.currentDataset}
          availablePreset={tc.availablePresetForDataset}
          visionItems={tc.visionItems}
          uploadingDataset={tc.uploadingDataset}
          analyzingPhoto={tc.analyzingPhoto}
          onUploadDataset={(f) => tc.handleUploadDataset(f)}
          onUploadPhoto={(f, r, b, s) => tc.handleUploadPhoto(f, r, b, s)}
          onRemovePhoto={tc.handleRemovePhoto}
          onClearPhotos={tc.handleClearPhotos}
          onStartRun={() => {
            setShowVisionWorkspace(false);
            void tc.handleStartRun('none');
          }}
          onRunBenchmark={(dsId) => {
            setShowVisionWorkspace(false);
            void tc.handleStartRun('none', [], dsId);
          }}
          onLoadPresetRun={(rid) => void tc.handleOpenHistoryRun(rid)}
        />
      ) : tc.activePage === 'workbench' ? (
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
      ) : tc.activePage === 'report' ? (
        <ReportPage
          activeRunId={tc.activeRunId}
          datasetId={tc.selectedDatasetId}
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
      ) : (
        <ToolsPage
          runs={tc.runs}
          datasets={tc.datasets}
          selectedDatasetId={tc.selectedDatasetId}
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
            void tc.handleStartRun(fm);
          }}
          onRefreshProviders={tc.refreshProviders}
          onRefreshRuns={tc.refreshRunsList}
        />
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
