import React, { useState } from 'react';
import {
  ArrowRight,
  CircleDot,
  FolderOpen,
  Image as ImageIcon,
  LogOut,
  Menu,
  Square,
  X,
} from 'lucide-react';
import type { DatasetSummary } from '../../types';
import type { MainPage } from '../../hooks/useTunnelCrew';
import { Button } from '../ui/Primitives';

export interface TopNavBarProps {
  activePage: MainPage;
  onChangePage: (page: MainPage) => void;
  onReturnToLanding: () => void;
  currentDataset: DatasetSummary | null;
  hasUploadedPhotos: boolean;
  isRunning: boolean;
  isReplaying?: boolean;
  isAwaitingVision: boolean;
  hasResultView: boolean;
  runStatus: string;
  ringCount?: number;
  intervalLevel?: number | null;
  pendingCount: number;
  onGoReport: () => void;
  onNewDiagnosis: () => void;
  onCancelRun: () => void;
  onGoVisionReview: () => void;
}

export const TopNavBar: React.FC<TopNavBarProps> = ({
  activePage,
  onChangePage,
  onReturnToLanding,
  currentDataset: _currentDataset,
  hasUploadedPhotos: _hasUploadedPhotos,
  isRunning,
  isReplaying = false,
  isAwaitingVision,
  hasResultView,
  runStatus,
  ringCount: _ringCount = 0,
  intervalLevel: _intervalLevel = null,
  pendingCount,
  onGoReport,
  onNewDiagnosis,
  onCancelRun,
  onGoVisionReview,
}) => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const navItems: Array<{ id: MainPage; label: string }> = [
    { id: 'workbench', label: '诊断工作台' },
    { id: 'report', label: '评估报告' },
    { id: 'tools', label: '归档与工具' },
  ];

  const renderActionButton = (fullWidth = false) => {
    const widthCls = fullWidth ? 'w-full' : '';
    const btnId = fullWidth ? 'btn-primary-action-mobile' : 'btn-primary-action';
    if (isRunning) {
      return (
        <Button id={btnId} size="sm" variant="danger" onClick={onCancelRun} className={widthCls}>
          <Square className="h-3.5 w-3.5" strokeWidth={2.2} />
          <span>{isReplaying ? '停止回放' : '终止运行'}</span>
        </Button>
      );
    }
    if (isAwaitingVision) {
      return (
        <Button
          id={btnId}
          size="sm"
          variant={activePage === 'workbench' ? 'amber' : 'primary'}
          onClick={() => {
            setMobileMenuOpen(false);
            onGoVisionReview();
          }}
          className={widthCls}
        >
          <ImageIcon className="h-3.5 w-3.5" strokeWidth={2} />
          <span className="tabular-nums">去确认照片（{pendingCount || 1}）</span>
        </Button>
      );
    }
    if (
      hasResultView &&
      activePage === 'workbench' &&
      runStatus !== 'FAILED' &&
      runStatus !== 'CANCELLED'
    ) {
      return (
        <Button
          id={btnId}
          size="sm"
          variant="primary"
          onClick={() => {
            setMobileMenuOpen(false);
            onGoReport();
          }}
          className={widthCls}
        >
          <span>打开完整报告</span>
          <ArrowRight className="h-3.5 w-3.5" />
        </Button>
      );
    }
    if (
      activePage === 'workbench' &&
      (runStatus === 'FAILED' || runStatus === 'CANCELLED')
    ) {
      return (
        <Button
          id={btnId}
          size="sm"
          variant="secondary"
          onClick={() => {
            setMobileMenuOpen(false);
            onNewDiagnosis();
          }}
          className={widthCls}
        >
          <LogOut className="h-3.5 w-3.5" strokeWidth={2.2} />
          <span>返回上传页</span>
        </Button>
      );
    }
    if (hasResultView || activePage !== 'workbench') {
      return (
        <Button
          id={btnId}
          size="sm"
          variant="secondary"
          onClick={() => {
            setMobileMenuOpen(false);
            onNewDiagnosis();
          }}
          className={widthCls}
        >
          <FolderOpen className="h-3.5 w-3.5" strokeWidth={2.2} />
          <span>上传新文件夹</span>
        </Button>
      );
    }
    return null;
  };

  const desktopAction = renderActionButton(false);

  return (
    <header className="tc-enter-topbar sticky top-0 z-40 w-full border-b border-[#E2E8F0] bg-white/90 backdrop-blur-md">
      <div className="mx-auto flex h-[56px] w-full max-w-[1360px] items-center justify-between gap-3 px-4 sm:px-6 md:grid md:grid-cols-[1fr_auto_1fr]">
        {/* 左列：品牌标识（点击无刷新返回产品首页 /） */}
        <div className="flex min-w-0 items-center md:justify-self-start">
          <button
            type="button"
            title="返回产品首页"
            onClick={() => {
              setMobileMenuOpen(false);
              onReturnToLanding();
            }}
            className="press-btn inline-flex min-h-[38px] shrink-0 items-center gap-2 rounded-[8px] px-1 py-1 text-left hover:bg-[#F8FAFC]"
          >
            <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-[7px] bg-[#2563EB] text-white">
              <CircleDot className="h-4 w-4" strokeWidth={2.2} />
            </span>
            <span className="text-[16px] font-bold tracking-tight text-[#0F172A]">TunnelCrew</span>
          </button>
        </div>

        {/* 中列：绝对居中分段胶囊导航（诊断工作台 / 评估报告 / 归档与工具） */}
        <nav
          className="hidden items-center rounded-[10px] border border-[#E2E8F0] bg-[#F1F5F9] p-0.5 md:inline-flex md:justify-self-center"
          aria-label="主导航"
        >
          {navItems.map((item) => {
            const active = activePage === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-current={active ? 'page' : undefined}
                onClick={() => onChangePage(item.id)}
                className={`press-btn min-h-[32px] whitespace-nowrap rounded-[8px] px-3.5 text-[13.5px] font-semibold transition-colors ${
                  active
                    ? 'bg-white text-[#0F172A] shadow-[0_1px_3px_rgba(15,23,42,0.08)]'
                    : 'text-[#475569] hover:text-[#0F172A]'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* 右列：按需呈现的主动作按钮（空闲待上传态留白） */}
        <div className="flex shrink-0 items-center justify-end gap-2.5 md:justify-self-end">
          {desktopAction && <div className="hidden sm:flex">{desktopAction}</div>}

          <button
            type="button"
            aria-label={mobileMenuOpen ? '收起导航菜单' : '展开导航菜单'}
            aria-expanded={mobileMenuOpen}
            onClick={() => setMobileMenuOpen((v) => !v)}
            className="press-btn inline-flex h-10 w-10 items-center justify-center rounded-[8px] border border-[#CBD5E1] bg-white text-[#0F172A] md:hidden"
          >
            {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {/* 移动端折叠导航抽屉 */}
      <div
        hidden={!mobileMenuOpen}
        className="border-t border-[#E2E8F0] bg-white px-4 py-4 md:hidden"
      >
        <div className="flex flex-col gap-3">
          <nav className="grid grid-cols-3 gap-2" aria-label="移动端主导航">
            {navItems.map((item) => {
              const active = activePage === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-current={active ? 'page' : undefined}
                  onClick={() => {
                    onChangePage(item.id);
                    setMobileMenuOpen(false);
                  }}
                  className={`press-btn min-h-[44px] rounded-[8px] border px-2 text-[13.5px] font-semibold ${
                    active
                      ? 'border-[#2563EB] bg-[#EFF6FF] text-[#1D4ED8]'
                      : 'border-[#E2E8F0] bg-[#F8FAFC] text-[#475569]'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {renderActionButton(true) && (
            <div className="flex flex-col gap-2 pt-1 sm:hidden">{renderActionButton(true)}</div>
          )}
        </div>
      </div>
    </header>
  );
};
