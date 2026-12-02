import React from 'react';
import { GitCompare } from 'lucide-react';
import type { DiffResponse } from '../../types';
import { Badge, Button, EmptyState, NativeDialog } from '../ui/Primitives';

export interface CodeDiffDialogProps {
  open: boolean;
  onClose: () => void;
  diffData: DiffResponse | null;
}

export const CodeDiffDialog: React.FC<CodeDiffDialogProps> = ({ open, onClose, diffData }) => {
  const revisions = diffData?.revisions ?? [];
  const reviews = diffData?.reviews ?? [];
  const latestDiff = revisions.find((r) => r.diff_from_prev && r.diff_from_prev.trim())?.diff_from_prev ?? '';

  return (
    <NativeDialog
      open={open}
      onClose={onClose}
      title="多智能体查错与程序修改对比"
      subtitle="查看审查智能体发现的问题，以及编程智能体改写前后的代码差异"
      icon={<GitCompare className="h-5 w-5 text-[#2563EB]" />}
      maxWidthClass="max-w-[960px]"
      footer={
        <Button variant="primary" onClick={onClose}>
          我知道了
        </Button>
      }
    >
      {revisions.length === 0 ? (
        <EmptyState
          title="暂无可对比的程序版本"
          description="启动一次评估或运行「取整算错自动打回演练」后，这里会展示每一轮修改前后的完整差异。"
        />
      ) : (
        <div className="space-y-5">
          {reviews.length > 0 && (
            <div className="space-y-2.5">
              <h3 className="text-[15px] font-bold text-[#0F172A]">审查智能体的打回意见</h3>
              {reviews.map((rev, i) => (
                <div
                  key={i}
                  className="rounded-[10px] border border-[#FCD34D] bg-[#FFFBEB] p-4 text-[14px] text-[#78350F]"
                >
                  <div className="flex flex-wrap items-center gap-2 font-bold text-[#92400E]">
                    <span>第 {rev.round} 轮核对查出偏差</span>
                    <Badge tone="amber">已打回重写</Badge>
                  </div>
                  <p className="mt-1.5">原因：{rev.root_cause}</p>
                  <p className="mt-1">修改要求：{rev.fix_instructions}</p>
                </div>
              ))}
            </div>
          )}

          <div>
            <div className="mb-2 flex items-center justify-between">
              <h3 className="text-[15px] font-bold text-[#0F172A]">
                {latestDiff ? '第 1 轮 → 第 2 轮修改前后差异' : '本次最终通过的计算程序'}
              </h3>
              <span className="mono text-[13.5px] text-[#475569]">
                共 {revisions.length} 个版本 · 最终版 {revisions[revisions.length - 1]?.line_count ?? 0} 行
              </span>
            </div>

            <div className="scroller max-h-[420px] overflow-auto rounded-[10px] border border-[#E2E8F0] bg-[#131B29] p-4 font-mono text-[13px] leading-relaxed text-[#E2E8F0]">
              {(latestDiff || revisions[revisions.length - 1]?.code_text || '')
                .split('\n')
                .map((line, idx) => {
                  const isAdd = latestDiff && line.startsWith('+') && !line.startsWith('+++');
                  const isDel = latestDiff && line.startsWith('-') && !line.startsWith('---');
                  const rowCls = isAdd
                    ? 'bg-emerald-500/20 text-emerald-200'
                    : isDel
                      ? 'bg-red-500/20 text-red-200'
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
