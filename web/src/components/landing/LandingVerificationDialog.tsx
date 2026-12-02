import React, { useEffect, useRef } from 'react';
import { CheckCircle2, FileArchive, ShieldCheck, X } from 'lucide-react';

interface LandingVerificationDialogProps {
  open: boolean;
  onClose: () => void;
  onEnterWorkbench: () => void;
}

export const LandingVerificationDialog: React.FC<LandingVerificationDialogProps> = ({
  open,
  onClose,
  onEnterWorkbench,
}) => {
  const dialogRef = useRef<HTMLDialogElement | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  const handleBackdropClick = (e: React.MouseEvent<HTMLDialogElement>) => {
    if (e.target === dialogRef.current) {
      onClose();
    }
  };

  return (
    <dialog
      ref={dialogRef}
      id="landing-verification-dialog"
      className="tc-dialog max-w-[640px]"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={handleBackdropClick}
      aria-labelledby="landing-verification-dialog-title"
    >
      <div className="p-6 sm:p-7">
        <div className="flex items-start justify-between gap-4 border-b border-[#E2E8F0] pb-4">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="h-5 w-5 shrink-0 text-[#2563EB]" aria-hidden="true" />
            <h2
              id="landing-verification-dialog-title"
              className="text-[20px] font-bold text-[#0F172A]"
            >
              脱机复算与工程签核清单
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭脱机验证清单"
            className="landing-btn inline-flex h-10 w-10 items-center justify-center rounded-[8px] border border-[#E2E8F0] bg-white text-[#475569] hover:bg-[#F8FAFC] hover:text-[#0F172A]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <p className="mt-4 text-[15px] leading-relaxed text-[#475569]">
          每一次通过独立验算的诊断任务，工作台都会生成一份脱离平台即可独立复算的归档包，供地铁运维审核与科研评审现场核验。
        </p>

        <ul className="mt-5 space-y-3">
          {[
            {
              title: '零外部依赖离线复算',
              desc: '归档包内含本次生成的计算脚本、规则文件、原始输入数据与校验摘要，在断网电脑执行单条 Python 命令即可复现完全一致的全区间定级结果。',
            },
            {
              title: '国标与论文勘误白纸黑字可查',
              desc: '脚本内嵌条款编号注释，明确标注式 5.0.4 数学四舍五入、表 B.0.9 极值勘误、表 4.3.1 线漏阈值及第 5.0.12 条强制红线锁定。',
            },
            {
              title: '人机边界与历史归档不可篡改',
              desc: '低把握度或无标尺照片的工程师人工确认记录、模型调用耗时与轮次改码对比全部落盘保存，支持断网秒级切换历史回放。',
            },
          ].map((item) => (
            <li
              key={item.title}
              className="flex items-start gap-3 rounded-[12px] border border-[#E2E8F0] bg-[#F5F7FA] p-3.5"
            >
              <CheckCircle2
                className="mt-0.5 h-5 w-5 shrink-0 text-[#047857]"
                aria-hidden="true"
              />
              <div>
                <p className="text-[15px] font-semibold text-[#0F172A]">{item.title}</p>
                <p className="mt-1 text-[13px] leading-relaxed text-[#475569]">{item.desc}</p>
              </div>
            </li>
          ))}
        </ul>

        <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-[#E2E8F0] pt-4">
          <div className="flex items-center gap-2 text-[13px] text-[#526075]">
            <FileArchive className="h-4 w-4 shrink-0 text-[#2563EB]" aria-hidden="true" />
            <span>上传测试集文件夹完成诊断后，可在报告页一键导出脱机包</span>
          </div>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="landing-btn min-h-[42px] rounded-[8px] border border-[#CBD5E1] bg-white px-4 py-2 text-[14px] font-medium text-[#0F172A] hover:bg-[#F8FAFC]"
            >
              关闭窗口
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                onEnterWorkbench();
              }}
              className="landing-btn inline-flex min-h-[42px] items-center justify-center rounded-[8px] bg-[#2563EB] px-4 py-2 text-[14px] font-semibold text-white hover:bg-[#1D4ED8]"
            >
              进入工作台上传文件夹
            </button>
          </div>
        </div>
      </div>
    </dialog>
  );
};
