import React, { useEffect, useState } from 'react';
import { GitCompare } from 'lucide-react';
import type { DiffResponse } from '../../types';
import { Badge, Button, EmptyState, NativeDialog } from '../ui/Primitives';

export interface CodeDiffDialogProps {
  open: boolean;
  onClose: () => void;
  diffData: DiffResponse | null;
}

function cleanReviewText(raw: string): string {
  return raw
    .replace(/E-401|E-201|E-301|E-104|E-001/g, '')
    .replace(/自愈/g, '自动查错重算')
    .replace(/沙箱/g, '隔离环境')
    .replace(/对拍/g, '核对')
    .trim();
}

export const CodeDiffDialog: React.FC<CodeDiffDialogProps> = ({ open, onClose, diffData }) => {
  const revisions = diffData?.revisions ?? [];
  const reviews = diffData?.reviews ?? [];

  // 支持多轮全部修改对比切换 + 查看最终完整源码
  const diffRevisions = revisions.filter((r) => Boolean(r.diff_from_prev && r.diff_from_prev.trim()));
  const [selectedIdx, setSelectedIdx] = useState<number>(0);

  useEffect(() => {
    if (diffRevisions.length > 0) {
      setSelectedIdx(diffRevisions.length - 1);
    } else {
      setSelectedIdx(-1);
    }
  }, [diffData, diffRevisions.length]);

  const activeDiffRev = selectedIdx >= 0 ? diffRevisions[selectedIdx] : null;
  const displayText = activeDiffRev?.diff_from_prev || revisions[revisions.length - 1]?.code_text || '';
  const isDiffView = Boolean(activeDiffRev?.diff_from_prev);

  return (
    <NativeDialog
      open={open}
      onClose={onClose}
      title="多智能体查错与程序修改对比"
      subtitle="查看审查智能体发现的问题，以及编程智能体各轮改写前后的代码差异"
      icon={<GitCompare className="h-5 w-5 text-[#2563EB]" />}
      maxWidthClass="max-w-[960px]"
      footer={
        <Button variant="primary" onClick={onClose}>
          关闭对比窗口
        </Button>
      }
    >
      {revisions.length === 0 ? (
        <EmptyState
          title="暂无可对比的程序版本"
          description="启动一次评估或运行查错演练后，这里会展示每一轮修改前后的完整差异。"
        />
      ) : (
        <div className="space-y-5">
          {reviews.length > 0 && (
            <div className="space-y-2.5">
              <h3 className="text-[15px] font-bold text-[#0F172A]">审查智能体的打回意见</h3>
              {reviews.map((rev, i) => (
                <div
                  key={i}
                  className="rounded-[12px] border border-[#FCD34D] bg-[#FFFBEB] p-4 text-[14px] text-[#78350F]"
                >
                  <div className="flex flex-wrap items-center gap-2 font-bold text-[#92400E]">
                    <span>第 {rev.round} 轮核对查出偏差</span>
                    <Badge tone="amber">已打回重写</Badge>
                  </div>
                  <p className="mt-1.5">原因：{cleanReviewText(rev.root_cause)}</p>
                  <p className="mt-1">修改要求：{cleanReviewText(rev.fix_instructions)}</p>
                </div>
              ))}
            </div>
          )}

          <div>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                {diffRevisions.map((rev, idx) => (
                  <button
                    key={rev.round}
                    type="button"
                    onClick={() => setSelectedIdx(idx)}
                    className={`press-btn min-h-[34px] rounded-[8px] border px-3 text-[13.5px] font-semibold ${
                      selectedIdx === idx
                        ? 'border-[#2563EB] bg-[#EFF6FF] text-[#1D4ED8]'
                        : 'border-[#E2E8F0] bg-[#F8FAFC] text-[#475569] hover:text-[#0F172A]'
                    }`}
                  >
                    第 {Math.max(1, rev.round - 1)} 轮 → 第 {rev.round} 轮差异
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => setSelectedIdx(-1)}
                  className={`press-btn min-h-[34px] rounded-[8px] border px-3 text-[13.5px] font-semibold ${
                    selectedIdx === -1
                      ? 'border-[#2563EB] bg-[#EFF6FF] text-[#1D4ED8]'
                      : 'border-[#E2E8F0] bg-[#F8FAFC] text-[#475569] hover:text-[#0F172A]'
                  }`}
                >
                  最终通过完整源码
                </button>
              </div>
              <span className="mono text-[13.5px] text-[#475569]">
                共 {revisions.length} 个版本 · 最终版 {revisions[revisions.length - 1]?.line_count ?? 0} 行
              </span>
            </div>

            <div className="scroller max-h-[420px] overflow-auto rounded-[12px] border border-[#E2E8F0] bg-[#131B29] p-4 font-mono text-[13px] leading-relaxed text-[#E2E8F0]">
              {displayText.split('\n').map((line, idx) => {
                const isAdd = isDiffView && line.startsWith('+') && !line.startsWith('+++');
                const isDel = isDiffView && line.startsWith('-') && !line.startsWith('---');
                const rowCls = isAdd
                  ? 'bg-[#047857]/25 text-[#A7F3D0]'
                  : isDel
                    ? 'bg-[#DC2626]/25 text-[#FECACA]'
                    : 'text-[#CBD5E1]';
                return (
                  <div key={idx} className={`whitespace-pre px-2 py-0.5 ${rowCls}`}>
                    {line || ' '}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </NativeDialog>
  );
};
