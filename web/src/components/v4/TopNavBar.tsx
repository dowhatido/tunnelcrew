import React, { useState } from 'react';
import {
  ArrowUpRight,
  CircleDot,
  Image as ImageIcon,
  Menu,
  Play,
  Plus,
  Square,
  X,
} from 'lucide-react';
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
  canStartDiagnosis: boolean;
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
  canStartDiagnosis,
  pendingCount,
  onStartRun,
  onNewDiagnosis,
  onCancelRun,
  onGoVisionReview,
}) => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const navItems: Array<{ id: MainPage; label: string }> = [
    { id: 'workbench', label: '工作台' },
    { id: 'report', label: '评估报告' },
    { id: 'tools', label: '归档与工具' },
  ];

  // 主动作按钮按页面与任务状态保持克制：每屏只保留 1 个高饱和主 CTA；条件未就绪时点击引导回工作台而非禁用
  const renderActionButton = (fullWidth = false) => {
    const widthCls = fullWidth ? 'w-full' : '';
    const btnId = fullWidth ? 'btn-primary-action-mobile' : 'btn-primary-action';
    if (isRunning) {
      return (
        <Button id={btnId} variant="danger" onClick={onCancelRun} className={widthCls}>
          <Square className="h-4 w-4" strokeWidth={2.2} />
          <span>终止运行</span>
        </Button>
      );
    }
    if (isAwaitingVision) {
      return (
        <Button
          id={btnId}
          variant={activePage === 'workbench' ? 'secondary' : 'primary'}
          onClick={() => {
            setMobileMenuOpen(false);
            onGoVisionReview();
          }}
          className={widthCls}
        >
          <ImageIcon className="h-4 w-4" strokeWidth={2} />
          <span className="tabular-nums">去确认照片（{pendingCount || 1}）</span>
        </Button>
      );
    }
    if (hasResultView) {
      // 结果页与报告页正文已有唯一主 CTA，顶栏「新建诊断」采用次级样式避免视觉竞争
      return (
        <Button
          id={btnId}
          variant="secondary"
          onClick={() => {
            setMobileMenuOpen(false);
            onNewDiagnosis();
          }}
          className={widthCls}
        >
          <Plus className="h-4 w-4" strokeWidth={2.2} />
          <span>新建诊断</span>
        </Button>
      );
    }
    // 准备页、工具页与报告空态正文均各自保有唯一主 CTA，顶栏统一采用次级按钮避免双主 CTA 竞争
    const disableOnEmptyPrepare = activePage === 'workbench' && !canStartDiagnosis;
    return (
      <Button
        id={btnId}
        variant="secondary"
        disabled={disableOnEmptyPrepare}
        onClick={() => {
          setMobileMenuOpen(false);
          if (canStartDiagnosis) {
            onStartRun();
          } else {
            onChangePage('workbench');
          }
        }}
        title={canStartDiagnosis ? '启动当前数据的多智能体诊断' : '返回工作台上传现场照片或检测表格'}
        className={widthCls}
      >
        <Play className="h-4 w-4" strokeWidth={2.2} />
        <span>{!canStartDiagnosis && activePage !== 'workbench' ? '返回工作台' : '开始诊断'}</span>
      </Button>
    );
  };

  return (
    <header className="sticky top-0 z-30 w-full border-b border-[#E2E8F0] bg-white">
      <div className="mx-auto flex h-[62px] w-full max-w-[1180px] items-center justify-between gap-3 px-4 sm:px-5">
        {/* 1. 品牌与桌面算例选择 */}
        <div className="flex min-w-0 items-center gap-3 md:gap-4">
          <button
            type="button"
            onClick={() => {
              setMobileMenuOpen(false);
              onChangePage('workbench');
            }}
            className="press-btn inline-flex min-h-[44px] shrink-0 items-center gap-2.5 rounded-[8px] py-1 text-left sm:min-h-[38px]"
          >
            <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] bg-[#2563EB] text-white">
              <CircleDot className="h-[18px] w-[18px]" strokeWidth={2.2} />
            </span>
            <span className="text-[17px] font-bold tracking-tight text-[#0F172A]">TunnelCrew</span>
          </button>

          <div className="hidden h-5 w-px bg-[#E2E8F0] md:block" aria-hidden="true" />

          <div className="hidden items-center md:flex">
            <label htmlFor="global-dataset-select" className="sr-only">
              选择隧道算例
            </label>
            <select
              id="global-dataset-select"
              value={selectedDatasetId}
              disabled={isRunning}
              onChange={(e) => onSelectDataset(e.target.value)}
              className="h-9 max-w-[230px] truncate rounded-[8px] border border-[#CBD5E1] bg-[#F8FAFC] px-3 text-[14px] font-semibold text-[#0F172A] tabular-nums disabled:opacity-60 lg:max-w-[260px]"
            >
              {datasets.map((ds) => (
                <option key={ds.dataset_id} value={ds.dataset_id}>
                  {ds.name}（{ds.ring_count} 环）
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* 2. 桌面三主页面切换 */}
        <nav className="hidden h-full items-center gap-6 md:flex lg:gap-7" aria-label="主导航">
          {navItems.map((item) => {
            const active = activePage === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-current={active ? 'page' : undefined}
                onClick={() => onChangePage(item.id)}
                className={`relative inline-flex h-full items-center whitespace-nowrap px-1 text-[15px] font-semibold transition-colors ${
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

        {/* 3. 右侧动作区 + 产品原理回链 + 移动端抽屉触发 */}
        <div className="flex shrink-0 items-center gap-2.5">
          <a
            href="/landing/"
            className="press-btn hidden min-h-[38px] items-center gap-1 rounded-[8px] px-2.5 text-[14px] font-semibold text-[#475569] hover:bg-[#F8FAFC] hover:text-[#0F172A] lg:inline-flex"
          >
            <span>产品原理</span>
            <ArrowUpRight className="h-3.5 w-3.5" />
          </a>

          <div className="hidden sm:flex">{renderActionButton(false)}</div>

          <button
            type="button"
            aria-label={mobileMenuOpen ? '收起导航菜单' : '展开导航菜单'}
            aria-expanded={mobileMenuOpen}
            onClick={() => setMobileMenuOpen((v) => !v)}
            className="press-btn inline-flex h-11 w-11 items-center justify-center rounded-[8px] border border-[#CBD5E1] bg-white text-[#0F172A] md:hidden"
          >
            {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {/* 移动端折叠导航抽屉（375px / 768px 零重叠、零溢出、触摸目标 ≥44px） */}
      <div
        hidden={!mobileMenuOpen}
        className="border-t border-[#E2E8F0] bg-white px-4 py-4 md:hidden"
      >
        <div className="flex flex-col gap-3">
          <div>
            <label
              htmlFor="mobile-dataset-select"
              className="mb-1.5 block text-[13px] font-semibold text-[#475569]"
            >
              当前隧道算例
            </label>
            <select
              id="mobile-dataset-select"
              value={selectedDatasetId}
              disabled={isRunning}
              onChange={(e) => {
                onSelectDataset(e.target.value);
                setMobileMenuOpen(false);
              }}
              className="min-h-[44px] w-full rounded-[8px] border border-[#CBD5E1] bg-[#F8FAFC] px-3 text-[15px] font-semibold text-[#0F172A] tabular-nums disabled:opacity-60"
            >
              {datasets.map((ds) => (
                <option key={ds.dataset_id} value={ds.dataset_id}>
                  {ds.name}（{ds.ring_count} 环）
                </option>
              ))}
            </select>
          </div>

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
                  className={`press-btn min-h-[44px] rounded-[8px] border px-2 text-[14px] font-semibold ${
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

          <div className="flex flex-col gap-2 pt-1 sm:hidden">
            {renderActionButton(true)}
          </div>

          <a
            href="/landing/"
            className="press-btn inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-[8px] border border-[#E2E8F0] bg-[#F8FAFC] text-[14px] font-semibold text-[#475569]"
          >
            <span>查看产品原理与真值介绍</span>
            <ArrowUpRight className="h-4 w-4" />
          </a>
        </div>
      </div>
    </header>
  );
};
