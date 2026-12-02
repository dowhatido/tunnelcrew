import React, { useCallback, useEffect, useId, useRef } from 'react';
import { X } from 'lucide-react';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger' | 'amber';
  size?: 'sm' | 'md' | 'lg';
}

export const Button: React.FC<ButtonProps> = ({
  variant = 'secondary',
  size = 'md',
  className = '',
  type = 'button',
  ...rest
}) => {
  // 桌面 ≥34px（严守 DESIGN.md ≥32px），移动端统一 ≥44px 触摸目标
  const sizeCls =
    size === 'sm'
      ? 'min-h-[44px] sm:min-h-[34px] px-3 text-[13.5px] gap-1.5'
      : size === 'lg'
        ? 'min-h-[44px] px-5 text-[15px] gap-2'
        : 'min-h-[44px] sm:min-h-[40px] px-4 text-[14.5px] gap-2';

  const variantCls =
    variant === 'primary'
      ? 'bg-[#2563EB] text-white border border-[#2563EB] hover:bg-[#1D4ED8] hover:border-[#1D4ED8]'
      : variant === 'danger'
        ? 'bg-[#DC2626] text-white border border-[#DC2626] hover:bg-[#B91C1C]'
        : variant === 'amber'
          ? 'bg-[#FFFBEB] text-[#92400E] border border-[#FCD34D] hover:bg-[#FEF3C7]'
          : variant === 'ghost'
            ? 'bg-transparent text-[#475569] border border-transparent hover:bg-[#F1F5F9] hover:text-[#0F172A]'
            : 'bg-white text-[#0F172A] border border-[#CBD5E1] hover:bg-[#F8FAFC] hover:border-[#94A3B8]';

  return (
    <button
      type={type}
      className={`press-btn inline-flex items-center justify-center rounded-[8px] font-semibold whitespace-nowrap disabled:cursor-not-allowed disabled:opacity-50 ${sizeCls} ${variantCls} ${className}`}
      {...rest}
    />
  );
};

export interface BadgeProps {
  tone?: 'neutral' | 'accent' | 'green' | 'amber' | 'orange' | 'red';
  children: React.ReactNode;
  className?: string;
}

export const Badge: React.FC<BadgeProps> = ({ tone = 'neutral', children, className = '' }) => {
  const toneCls =
    tone === 'accent'
      ? 'bg-[#EFF6FF] text-[#1D4ED8] border-[#BFDBFE]'
      : tone === 'green'
        ? 'bg-[#ECFDF5] text-[#047857] border-[#A7F3D0]'
        : tone === 'amber'
          ? 'bg-[#FFFBEB] text-[#92400E] border-[#FCD34D]'
          : tone === 'orange'
            ? 'bg-[#FFF7ED] text-[#C2410C] border-[#FDBA74]'
            : tone === 'red'
              ? 'bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA]'
              : 'bg-[#F1F5F9] text-[#475569] border-[#E2E8F0]';

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[13px] font-semibold leading-snug whitespace-nowrap ${toneCls} ${className}`}
    >
      {children}
    </span>
  );
};

export interface NativeDialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  icon?: React.ReactNode;
  maxWidthClass?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
}

export const NativeDialog: React.FC<NativeDialogProps> = ({
  open,
  onClose,
  title,
  subtitle,
  icon,
  maxWidthClass = 'max-w-[920px]',
  children,
  footer,
}) => {
  const dlgRef = useRef<HTMLDialogElement | null>(null);
  const titleId = useId();
  const closingRef = useRef(false);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const requestClose = useCallback(() => {
    const el = dlgRef.current;
    if (!el || !el.open || closingRef.current) {
      onCloseRef.current();
      return;
    }
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced) {
      el.close();
      onCloseRef.current();
      return;
    }
    closingRef.current = true;
    el.classList.add('closing');
    window.setTimeout(() => {
      el.classList.remove('closing');
      if (el.open) el.close();
      closingRef.current = false;
      onCloseRef.current();
    }, 170);
  }, []);

  useEffect(() => {
    const el = dlgRef.current;
    if (!el) return;
    if (open && !el.open) {
      el.classList.remove('closing');
      el.showModal();
    } else if (!open && el.open) {
      el.classList.remove('closing');
      el.close();
    }
  }, [open]);

  useEffect(() => {
    const el = dlgRef.current;
    if (!el) return;
    const onCancel = (e: Event) => {
      e.preventDefault();
      requestClose();
    };
    const onClickBackdrop = (e: MouseEvent) => {
      if (e.target === el) requestClose();
    };
    el.addEventListener('cancel', onCancel);
    el.addEventListener('click', onClickBackdrop);
    return () => {
      el.removeEventListener('cancel', onCancel);
      el.removeEventListener('click', onClickBackdrop);
    };
  }, [requestClose]);

  return (
    <dialog
      ref={dlgRef}
      aria-labelledby={titleId}
      className={`tc-dialog ${maxWidthClass}`}
    >
      <div className="flex items-start justify-between gap-4 border-b border-[#E2E8F0] bg-[#FFFFFF] px-6 py-4">
        <div className="min-w-0">
          <h2 id={titleId} className="flex items-center gap-2 text-[18px] font-bold text-[#0F172A]">
            {icon}
            <span>{title}</span>
          </h2>
          {subtitle && <p className="mt-1 text-[14px] text-[#475569]">{subtitle}</p>}
        </div>
        <button
          type="button"
          aria-label="关闭窗口"
          onClick={requestClose}
          className="press-btn inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-[8px] border border-[#E2E8F0] bg-white text-[#475569] hover:bg-[#F8FAFC] hover:text-[#0F172A]"
        >
          <X className="h-4 w-4" strokeWidth={2} />
        </button>
      </div>
      <div className="scroller min-h-0 flex-1 overflow-y-auto px-6 py-5">{children}</div>
      {footer && (
        <div className="flex items-center justify-end gap-3 border-t border-[#E2E8F0] bg-[#F8FAFC] px-6 py-3.5">
          {footer}
        </div>
      )}
    </dialog>
  );
};

export const EmptyState: React.FC<{
  icon?: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
}> = ({ icon, title, description, action }) => (
  <div className="flex flex-col items-center justify-center rounded-[12px] border border-dashed border-[#CBD5E1] bg-[#F8FAFC] px-6 py-10 text-center">
    {icon && <div className="mb-3 text-[#526075]">{icon}</div>}
    <p className="text-[16px] font-bold text-[#0F172A]">{title}</p>
    <p className="mt-1.5 max-w-[460px] text-[14px] text-[#475569]">{description}</p>
    {action && <div className="mt-4">{action}</div>}
  </div>
);
