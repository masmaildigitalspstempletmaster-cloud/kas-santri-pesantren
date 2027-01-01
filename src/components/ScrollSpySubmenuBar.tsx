import React, {useCallback, useEffect, useRef, useState} from 'react';

export interface ScrollSpySection {
  id: string;
  label: string;
  icon?: React.ReactNode;
}

interface ScrollSpySubmenuBarProps {
  sections: readonly ScrollSpySection[];
  ariaLabel: string;
  /** Offset dari atas viewport (mis. tinggi topbar + sticky bar) */
  scrollOffsetPx?: number;
}

/**
 * Submenu horizontal sticky dengan scroll-spy:
 * - Saat halaman di-scroll, tab aktif otomatis berpindah & terpusat
 * - Saat tab diklik, halaman scroll halus ke kartu tujuan
 * - Scroll mouse di atas bar tab: bawah -> geser kanan, atas -> geser kiri
 * - Efek pudar (gradient mask) di sisi kiri & kanan saat masih ada tab di luar layar
 */
export const ScrollSpySubmenuBar: React.FC<ScrollSpySubmenuBarProps> = ({
  sections,
  ariaLabel,
  scrollOffsetPx = 152,
}) => {
  const [activeId, setActiveId] = useState<string>(sections[0]?.id ?? '');
  const [atStart, setAtStart] = useState(true);
  const [atEnd, setAtEnd] = useState(true);
  const scrollerRef = useRef<HTMLDivElement>(null);
  const btnRefs = useRef<Map<string, HTMLButtonElement>>(new Map());
  const lockClickRef = useRef<number>(0);

  const updateEdgeFade = useCallback(() => {
    const el = scrollerRef.current;
    if (!el) return;
    setAtStart(el.scrollLeft <= 4);
    setAtEnd(el.scrollLeft + el.clientWidth >= el.scrollWidth - 4);
  }, []);

  useEffect(() => {
    updateEdgeFade();
    window.addEventListener('resize', updateEdgeFade);
    return () => window.removeEventListener('resize', updateEdgeFade);
  }, [sections, updateEdgeFade]);

  // Center active tab smoothly inside the horizontal scroller
  useEffect(() => {
    const el = scrollerRef.current;
    const btn = btnRefs.current.get(activeId);
    if (!el || !btn) return;
    const targetLeft = btn.offsetLeft - el.clientWidth / 2 + btn.clientWidth / 2;
    el.scrollTo({left: Math.max(0, targetLeft), behavior: 'smooth'});
    const t = window.setTimeout(updateEdgeFade, 260);
    return () => window.clearTimeout(t);
  }, [activeId, updateEdgeFade]);

  // Scroll-spy watching section tops across window & any mobile nested scroll container
  useEffect(() => {
    const computeActive = () => {
      if (Date.now() < lockClickRef.current) return;
      let current = sections[0]?.id ?? '';
      let bestTop = -Infinity;

      for (const s of sections) {
        const node = document.getElementById(s.id);
        if (!node) continue;
        const rect = node.getBoundingClientRect();
        if (rect.top <= scrollOffsetPx + 40 && rect.top > bestTop) {
          bestTop = rect.top;
          current = s.id;
        }
      }

      if (current) setActiveId(current);
    };

    const nestedParents = Array.from(document.querySelectorAll('.page-nested-scroll'));
    computeActive();
    window.addEventListener('scroll', computeActive, {passive: true});
    nestedParents.forEach((p) => p.addEventListener('scroll', computeActive, {passive: true}));
    return () => {
      window.removeEventListener('scroll', computeActive);
      nestedParents.forEach((p) => p.removeEventListener('scroll', computeActive));
    };
  }, [sections, scrollOffsetPx]);

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    const el = scrollerRef.current;
    if (!el || el.scrollWidth <= el.clientWidth) return;
    if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
      e.preventDefault();
      el.scrollLeft += e.deltaY;
      updateEdgeFade();
    }
  };

  const handleClick = (id: string) => {
    setActiveId(id);
    lockClickRef.current = Date.now() + 650;
    const node = document.getElementById(id);
    if (!node) return;
    node.scrollIntoView({behavior: 'smooth', block: 'start'});
  };

  const fadeClass = `scrollspy-tabs-fade${atStart ? ' at-start' : ''}${atEnd ? ' at-end' : ''}`;

  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className="sticky top-0 md:top-[68px] z-20 layer-submenu rounded-2xl px-2 py-1.5"
    >
      <div
        ref={scrollerRef}
        onScroll={updateEdgeFade}
        onWheel={handleWheel}
        className={`flex items-center gap-1.5 overflow-x-auto no-scrollbar scroll-smooth px-1 ${fadeClass}`}
      >
        {sections.map((s) => {
          const active = s.id === activeId;
          return (
            <button
              key={s.id}
              ref={(node) => {
                if (node) btnRefs.current.set(s.id, node);
                else btnRefs.current.delete(s.id);
              }}
              role="tab"
              type="button"
              aria-selected={active}
              onClick={() => handleClick(s.id)}
              className={`shrink-0 inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold whitespace-nowrap transition-all cursor-pointer ${
                active
                  ? 'submenu-option-active text-white'
                  : 'text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]'
              }`}
            >
              {s.icon && (
                <span className="[&>svg]:h-3.5 [&>svg]:w-3.5 flex items-center justify-center shrink-0">
                  {s.icon}
                </span>
              )}
              <span>{s.label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
};
