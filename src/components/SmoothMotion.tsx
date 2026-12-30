import React, {useLayoutEffect, useRef, useState} from 'react';

interface SmoothHeightProps {
  children: React.ReactNode;
  className?: string;
  innerClassName?: string;
}

/**
 * Kontainer tinggi dinamis yang mulus menggunakan ResizeObserver.
 * Tidak menggunakan tinggi tetap atau setTimeout sinkronisasi sehingga
 * perubahan isi daftar, filter, tab, maupun panel detail selalu mengalir halus.
 */
export const SmoothHeight: React.FC<SmoothHeightProps> = ({
  children,
  className = '',
  innerClassName = '',
}) => {
  const innerRef = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState<number | 'auto'>('auto');
  const [clipping, setClipping] = useState(false);

  useLayoutEffect(() => {
    const el = innerRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;

    let raf = 0;
    const measure = () => {
      const nextHeight = Math.ceil(el.getBoundingClientRect().height);
      setHeight((prev) => {
        if (prev === 'auto' || prev === nextHeight) return nextHeight;
        setClipping(true);
        return nextHeight;
      });
    };

    measure();
    const ro = new ResizeObserver(() => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(measure);
    });
    ro.observe(el);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, []);

  const handleTransitionEnd = (e: React.TransitionEvent<HTMLDivElement>) => {
    if (e.propertyName === 'height') {
      setClipping(false);
    }
  };

  return (
    <div
      className={`smooth-height-shell ${clipping ? 'overflow-hidden' : ''} ${className}`}
      style={height === 'auto' ? undefined : {height}}
      onTransitionEnd={handleTransitionEnd}
    >
      <div ref={innerRef} className={innerClassName}>
        {children}
      </div>
    </div>
  );
};
