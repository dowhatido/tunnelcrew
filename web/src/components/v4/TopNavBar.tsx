import React from 'react';
import { CircleDot, Image as ImageIcon, Play, Plus, Square } from 'lucide-react';
import type { DatasetSummary } from '../../types';
import type { MainPage } from '../../hooks/useTunnelCrew';
import { Button } from '../ui/Primitives';

export interface TopNavBarProps {
  activePage: MainPage;
  onChangePage: (page: MainPage) => void;
  datasets: DatasetSummary[];
  selectedDatasetId: string;
  onSelectDataset: (id: string) => void;
  isRunning: boolean;
  isAwaitingVision: boolean;
  hasResultView: boolean;
  pendingCount: number;
  onStartRun: () => void;
  onNewDiagnosis: () => void;
  onCancelRun: () => void;
  onGoVisionReview: () => void;
}

export const TopNavBar: React.FC<TopNavBarProps> = ({
  activePage,
  onChangePage,
  datasets,
  selectedDatasetId,
  onSelectDataset,
  isRunning,
  isAwaitingVision,
  hasResultView,
  pendingCount,
  onStartRun,
  onNewDiagnosis,
  onCancelRun,
  onGoVisionReview,
}) => {
  const navItems: Array<{ id: MainPage; label: string }> = [
    { id: 'workbench', label: '工作台' },
    { id: 'report', label: '评估报告' },
    { id: 'tools', label: '归档与工具' },
  ];

  return (
    <header className="sticky top-0 z-30 h-[62px] w-full border-b border-[#E2E8F0] bg-white">
      <div className="mx-auto flex h-full w-full max-w-[1180px] items-center justify-between gap-4 px-5">
        {/* 1. 品牌与算例选择 */}
        <div className="flex min-w-0 items-center gap-4">
          <button
            type="button"
            onClick={() => onChangePage('workbench')}
            className="press-btn inline-flex items-center gap-2.5 rounded-[8px] py-1 text-left"
          >
            <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] bg-[#2563EB] text-white">
              <CircleDot className="h-[18px] w-[18px]" strokeWidth={2.2} />
            </span>
            <span className="text-[17px] font-bold tracking-tight text-[#0F172A]">TunnelCrew</span>
          </button>

          <div className="h-5 w-px bg-[#E2E8F0]" aria-hidden="true" />

          <div className="flex items-center">
            <label htmlFor="global-dataset-select" className="sr-only">
              选择隧道算例
            </label>
            <select
              id="global-dataset-select"
              value={selectedDatasetId}
              disabled={isRunning}
              onChange={(e) => onSelectDataset(e.target.value)}
              className="h-9 max-w-[260px] truncate rounded-[8px] border border-[#CBD5E1] bg-[#F8FAFC] px-3 text-[14px] font-semibold text-[#0F172A] disabled:opacity-60"
            >
              {datasets.map((ds) => (
                <option key={ds.dataset_id} value={ds.dataset_id}>
                  {ds.name}（{ds.ring_count} 环）
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* 2. 三主页面清晰切换 */}
        <nav className="flex h-full items-center gap-7" aria-label="主导航">
          {navItems.map((item) => {
            const active = activePage === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-current={active ? 'page' : undefined}
                onClick={() => onChangePage(item.id)}
                className={`relative inline-flex h-full items-center px-1 text-[15px] font-semibold transition-colors ${
                  active ? 'text-[#2563EB]' : 'text-[#475569] hover:text-[#0F172A]'
                }`}
              >
                {item.label}
                {active && (
                  <span
                    className="absolute bottom-0 left-0 right-0 h-[2.5px] rounded-t-full bg-[#2563EB]"
                    aria-hidden="true"
                  />
                )}
              </button>
            );
          })}
        </nav>

        {/* 3. 随任务状态自动切换的唯一主动作按钮 */}
        <div className="flex shrink-0 items-center">
          {isRunning ? (
            <Button id="btn-primary-action" variant="danger" onClick={onCancelRun}>
              <Square className="h-4 w-4" strokeWidth={2.2} />
              <span>终止运行</span>
            </Button>
          ) : isAwaitingVision ? (
            <Button id="btn-primary-action" variant="primary" onClick={onGoVisionReview}>
              <ImageIcon className="h-4 w-4" strokeWidth={2} />
              <span>去确认照片（{pendingCount || 1}）</span>
            </Button>
          ) : hasResultView ? (
            <Button id="btn-primary-action" variant="primary" onClick={onNewDiagnosis}>
              <Plus className="h-4 w-4" strokeWidth={2.2} />
              <span>新建诊断</span>
            </Button>
          ) : (
            <Button id="btn-primary-action" variant="primary" onClick={onStartRun}>
              <Play className="h-4 w-4" strokeWidth={2.2} />
              <span>开始诊断</span>
            </Button>
          )}
        </div>
      </div>
    </header>
  );
};
