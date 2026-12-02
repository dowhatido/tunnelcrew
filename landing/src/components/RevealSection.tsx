import React, { useEffect, useRef, useState } from 'react';

interface RevealSectionProps {
  id?: string;
  className?: string;
  children: React.ReactNode;
}

export const RevealSection: React.FC<RevealSectionProps> = ({ id, className = '', children }) => {
  const ref = useRef<HTMLElement | null>(null);
  const [revealed, setRevealed] = useState<boolean>(() => {
    if (typeof window === 'undefined') return true;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  });

  useEffect(() => {
    if (revealed) return;
    const node = ref.current;
    if (!node || typeof IntersectionObserver === 'undefined') {
      setRevealed(true);
      return;
    }

    // 仅依赖 IntersectionObserver，避免每个实例挂载全局 window scroll 导致强制同步布局
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting || entry.boundingClientRect.top <= window.innerHeight + 220) {
            setRevealed(true);
            observer.disconnect();
            break;
          }
        }
      },
      { rootMargin: '220px 0px 220px 0px', threshold: 0 }
    );

    observer.observe(node);
    return () => {
      observer.disconnect();
    };
  }, [revealed]);

  return (
    <section
      id={id}
      ref={ref}
      data-revealed={revealed ? 'true' : 'false'}
      className={`reveal-block scroll-mt-20 ${className}`}
    >
      {children}
    </section>
  );
};
