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

    const checkVisibleNow = () => {
      const rect = node.getBoundingClientRect();
      if (rect.top <= window.innerHeight + 260) {
        setRevealed(true);
        return true;
      }
      return false;
    };

    if (checkVisibleNow()) return;

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting || entry.boundingClientRect.top <= window.innerHeight + 260) {
            setRevealed(true);
            observer.disconnect();
            break;
          }
        }
      },
      { rootMargin: '260px 0px 260px 0px', threshold: 0 }
    );

    observer.observe(node);
    const onScroll = () => {
      if (checkVisibleNow()) {
        observer.disconnect();
        window.removeEventListener('scroll', onScroll);
      }
    };
    window.addEventListener('scroll', onScroll, { passive: true });

    // Safety net: never leave any section permanently hidden after navigation/resize
    const safetyTimer = window.setTimeout(() => {
      checkVisibleNow();
    }, 800);

    return () => {
      window.clearTimeout(safetyTimer);
      observer.disconnect();
      window.removeEventListener('scroll', onScroll);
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
