import React, {useEffect, useLayoutEffect, useRef, useState} from 'react';
import {createPortal} from 'react-dom';
import {Banknote, Download, Moon, Palette, Quote, Sun, WifiOff, X} from 'lucide-react';
import type {ThemeMode} from '../types';
import {registerBackOverlay} from '../lib/backNavigation';

/* --------------------------------------------------------------------------
   1. Hook: prefers-reduced-motion
   -------------------------------------------------------------------------- */
export function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReduced(mq.matches);
    const listener = (e: MediaQueryListEvent) => setReduced(e.matches);
    mq.addEventListener('change', listener);
    return () => mq.removeEventListener('change', listener);
  }, []);
  return reduced;
}

/* --------------------------------------------------------------------------
   1B. AnimatedStatValue — Hitung perlahan dari 0 sampai nilai sebenarnya
   -------------------------------------------------------------------------- */
export const AnimatedStatValue: React.FC<{
  value: number;
  formatter?: (val: number) => string;
  durationMs?: number;
}> = ({value, formatter, durationMs = 780}) => {
  const reduced = usePrefersReducedMotion();
  const [display, setDisplay] = useState<number>(reduced ? value : 0);

  useEffect(() => {
    if (reduced || !Number.isFinite(value)) {
      setDisplay(value);
      return;
    }
    let rafId = 0;
    const start = performance.now();
    const target = Math.max(0, value);
    const tick = (now: number) => {
      const progress = Math.min(1, (now - start) / durationMs);
      // Ease-out cubic for smooth landing
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplay(Math.round(target * eased));
      if (progress < 1) {
        rafId = requestAnimationFrame(tick);
      } else {
        setDisplay(target);
      }
    };
    setDisplay(0);
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [value, durationMs, reduced]);

  return <>{formatter ? formatter(display) : display.toLocaleString('id-ID')}</>;
};

/* --------------------------------------------------------------------------
   2. MagneticButton — Tarikan magnetik halus pada tombol utama (desktop)
      + respons tekan taktil di HP/tablet.
   -------------------------------------------------------------------------- */
interface MagneticButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'mint' | 'hero' | 'ghost' | 'danger';
  size?: 'sm' | 'md' | 'lg';
  strength?: number;
}

export const MagneticButton: React.FC<MagneticButtonProps> = ({
  variant = 'primary',
  size = 'md',
  strength = 0.22,
  className = '',
  children,
  onMouseMove,
  onMouseLeave,
  ...rest
}) => {
  const ref = useRef<HTMLButtonElement>(null);
  const reduced = usePrefersReducedMotion();
  const [offset, setOffset] = useState({x: 0, y: 0});

  const handleMove = (e: React.MouseEvent<HTMLButtonElement>) => {
    if (!reduced && ref.current && window.matchMedia('(pointer: fine)').matches) {
      const rect = ref.current.getBoundingClientRect();
      const dx = e.clientX - (rect.left + rect.width / 2);
      const dy = e.clientY - (rect.top + rect.height / 2);
      setOffset({
        x: Math.max(-10, Math.min(10, dx * strength)),
        y: Math.max(-6, Math.min(6, dy * strength)),
      });
    }
    onMouseMove?.(e);
  };

  const handleLeave = (e: React.MouseEvent<HTMLButtonElement>) => {
    setOffset({x: 0, y: 0});
    onMouseLeave?.(e);
  };

  const variantClasses: Record<string, string> = {
    primary:
      'bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] text-[var(--accent-primary-text)] shadow-sm',
    mint: 'bg-[var(--accent-mint)] hover:brightness-95 text-[var(--accent-mint-text)] font-semibold shadow-sm',
    hero: 'bg-white/15 hover:bg-white/25 text-white border border-white/20 backdrop-blur-sm',
    ghost:
      'bg-[var(--surface-solid)] hover:bg-[var(--surface-hover)] text-[var(--text-primary)] border border-[var(--border)]',
    danger: 'bg-[var(--accent-danger)] hover:brightness-95 text-white shadow-sm',
  };

  const sizeClasses: Record<string, string> = {
    sm: 'px-3.5 py-2 text-xs min-h-[38px] rounded-xl',
    md: 'px-5 py-2.5 text-sm min-h-[44px] rounded-xl',
    lg: 'px-6 py-3 text-sm min-h-[48px] rounded-xl',
  };

  return (
    <button
      ref={ref}
      onMouseMove={handleMove}
      onMouseLeave={handleLeave}
      style={{
        transform: `translate3d(${offset.x.toFixed(2)}px, ${offset.y.toFixed(2)}px, 0)`,
        transition:
          offset.x === 0 && offset.y === 0
            ? 'transform 260ms cubic-bezier(0.16, 1, 0.3, 1), background-color 180ms ease'
            : 'transform 80ms linear, background-color 180ms ease',
      }}
      className={`inline-flex items-center justify-center gap-2 font-medium whitespace-nowrap shrink-0 cursor-pointer active:scale-[0.97] disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] ${variantClasses[variant]} ${sizeClasses[size]} ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
};

/* --------------------------------------------------------------------------
   3. ParallaxSurface — Efek parallax halus berbasis scroll + pointer
      (kompositor GPU transform-only).
   -------------------------------------------------------------------------- */
interface ParallaxSurfaceProps {
  children: React.ReactNode;
  className?: string;
  intensity?: number;
}

export const ParallaxSurface: React.FC<ParallaxSurfaceProps> = ({
  children,
  className = '',
  intensity = 10,
}) => {
  const reduced = usePrefersReducedMotion();
  const [shift, setShift] = useState({x: 0, y: 0});

  const handleMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (reduced || !window.matchMedia('(pointer: fine)').matches) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / rect.width - 0.5;
    const ny = (e.clientY - rect.top) / rect.height - 0.5;
    setShift({x: nx * intensity, y: ny * intensity});
  };

  return (
    <div
      onMouseMove={handleMove}
      onMouseLeave={() => setShift({x: 0, y: 0})}
      className={`relative overflow-hidden ${className}`}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-12 -top-12 h-44 w-44 rounded-full opacity-25 blur-2xl"
        style={{
          background: 'radial-gradient(circle, var(--accent-mint) 0%, transparent 70%)',
          transform: `translate3d(${(-shift.x * 1.6).toFixed(1)}px, ${(-shift.y * 1.6).toFixed(1)}px, 0)`,
          transition: 'transform 380ms cubic-bezier(0.16, 1, 0.3, 1)',
        }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-16 left-8 h-48 w-48 rounded-full opacity-20 blur-2xl"
        style={{
          background: 'radial-gradient(circle, var(--accent-primary) 0%, transparent 70%)',
          transform: `translate3d(${(shift.x * 1.4).toFixed(1)}px, ${(shift.y * 1.4).toFixed(1)}px, 0)`,
          transition: 'transform 380ms cubic-bezier(0.16, 1, 0.3, 1)',
        }}
      />
      <div className="relative z-10">{children}</div>
    </div>
  );
};

/* --------------------------------------------------------------------------
   4. BottomSheet — Menu / detail / formulir dari bawah layar (HP & Tablet)
   -------------------------------------------------------------------------- */
interface BottomSheetProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  maxWidthClass?: string;
  fixedHeightClass?: string;
  bodyClassName?: string;
  disableBackHandler?: boolean;
  isDirty?: boolean;
  headerAction?: React.ReactNode;
}

export const BottomSheet: React.FC<BottomSheetProps> = ({
  open,
  onClose,
  title,
  subtitle,
  children,
  maxWidthClass = 'max-w-2xl',
  fixedHeightClass = '',
  bodyClassName,
  disableBackHandler = false,
  isDirty = false,
  headerAction,
}) => {
  const [mounted, setMounted] = useState(open);
  const [closing, setClosing] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const isDirtyRef = useRef(isDirty);
  isDirtyRef.current = isDirty;
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const requestClose = () => {
    if (isDirtyRef.current) {
      setConfirmDiscard(true);
      return;
    }
    setConfirmDiscard(false);
    onCloseRef.current();
  };

  const requestCloseRef = useRef(requestClose);
  requestCloseRef.current = requestClose;

  const lastContentRef = useRef<{
    title: string;
    subtitle?: string;
    children: React.ReactNode;
    headerAction?: React.ReactNode;
  }>({
    title,
    subtitle,
    children,
    headerAction,
  });

  if (open) {
    lastContentRef.current = {title, subtitle, children, headerAction};
  }

  useEffect(() => {
    if (open) {
      setMounted(true);
      setClosing(false);
      setConfirmDiscard(false);
      return;
    }
    setConfirmDiscard(false);
    if (!mounted) return;
    setClosing(true);
    const timer = window.setTimeout(() => {
      setMounted(false);
      setClosing(false);
    }, 220);
    return () => window.clearTimeout(timer);
  }, [open, mounted]);

  useEffect(() => {
    if (!mounted) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') requestCloseRef.current();
    };
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [mounted]);

  useEffect(() => {
    if (!open || disableBackHandler) return;
    return registerBackOverlay(() => requestCloseRef.current());
  }, [open, disableBackHandler]);

  if (!mounted || typeof document === 'undefined') return null;
  const display = open
    ? {title, subtitle, children, headerAction}
    : lastContentRef.current;

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-end justify-center pt-14 sm:pt-12 lg:items-center lg:p-6 no-print"
      role="dialog"
      aria-modal="true"
      aria-label={display.title}
    >
      <div
        className={`absolute inset-0 bg-black/55 backdrop-blur-sm ${
          closing ? 'animate-backdrop-out' : 'animate-backdrop'
        }`}
        onClick={requestClose}
      />
      <div
        className={`relative z-10 flex w-full ${maxWidthClass} ${
          fixedHeightClass || 'max-h-[82dvh] lg:max-h-[86vh]'
        } flex-col rounded-t-[2rem] lg:rounded-[2rem] border border-[var(--border-strong)] bg-[var(--sheet-bg)] shadow-2xl overflow-hidden ${
          closing ? 'animate-sheet-down' : 'animate-sheet-up'
        }`}
      >
        {/* Drag Handle (HP & Tablet) */}
        <div className="flex justify-center pt-3 pb-1 lg:hidden shrink-0">
          <div className="h-1.5 w-11 rounded-full bg-[var(--border-strong)]" />
        </div>
        <div className="flex items-center justify-between gap-2 border-b border-[var(--border)] px-5 py-3.5 lg:px-6 lg:py-4 shrink-0">
          <div className="min-w-0 flex-1">
            <h2 className="font-display text-lg font-bold text-[var(--text-primary)] truncate">
              {display.title}
            </h2>
            {display.subtitle && (
              <p className="mt-0.5 text-xs text-[var(--text-muted)] line-clamp-2">{display.subtitle}</p>
            )}
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {display.headerAction}
            <button
              type="button"
              onClick={requestClose}
              aria-label="Tutup panel"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--surface-muted)] text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)] cursor-pointer transition-colors"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
        {confirmDiscard && (
          <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 border-b border-[var(--accent-amber)]/35 bg-[var(--accent-amber-soft)] px-5 py-2.5 text-xs text-[var(--text-primary)]">
            <span className="font-medium">
              Ada isian yang belum disimpan. Yakin ingin menutup formulir?
            </span>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setConfirmDiscard(false)}
                className="rounded-full border border-[var(--border-strong)] bg-[var(--surface-solid)] px-3 py-1 text-[11px] font-semibold text-[var(--text-primary)] cursor-pointer"
              >
                Lanjut Isi
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmDiscard(false);
                  onCloseRef.current();
                }}
                className="rounded-full bg-[var(--accent-danger)] px-3 py-1 text-[11px] font-semibold text-white cursor-pointer"
              >
                Tutup
              </button>
            </div>
          </div>
        )}
        <div
          className={
            bodyClassName ??
            'flex-1 min-h-0 overflow-y-auto overscroll-contain px-5 py-4 lg:px-6 lg:py-5 pb-safe'
          }
        >
          {display.children}
        </div>
      </div>
    </div>,
    document.body
  );
};

/* --------------------------------------------------------------------------
   4B. SegmentedControl — Navigasi/filter dengan Sliding Active Indicator
   -------------------------------------------------------------------------- */
export interface SegmentedOption<T extends string> {
  id: T;
  label: string;
  icon?: React.ReactNode;
  badge?: string | number;
}

interface SegmentedControlProps<T extends string> {
  options: readonly SegmentedOption<T>[];
  value: T;
  onChange: (value: T) => void;
  ariaLabel: string;
  size?: 'sm' | 'md';
  fullWidthOnMobile?: boolean;
  responsiveGrid?: boolean;
  mobileCols?: 2 | 3;
  className?: string;
}

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
  size = 'md',
  fullWidthOnMobile = false,
  responsiveGrid = false,
  mobileCols = 2,
  className = '',
}: SegmentedControlProps<T>) {
  const trackRef = useRef<HTMLDivElement>(null);
  const itemRefs = useRef<Map<string, HTMLButtonElement>>(new Map());
  const [indicator, setIndicator] = useState<{left: number; width: number; ready: boolean}>({
    left: 0,
    width: 0,
    ready: false,
  });

  useLayoutEffect(() => {
    const update = () => {
      const btn = itemRefs.current.get(value);
      const track = trackRef.current;
      if (!btn || !track) return;
      setIndicator({
        left: btn.offsetLeft,
        width: btn.offsetWidth,
        ready: true,
      });
    };
    update();

    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(update) : null;
    if (ro && trackRef.current) ro.observe(trackRef.current);
    window.addEventListener('resize', update);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', update);
    };
  }, [value, options]);

  const sizeClass =
    size === 'sm'
      ? fullWidthOnMobile
        ? 'px-1.5 sm:px-3 py-1.5 text-[11px] sm:text-xs min-h-[34px]'
        : 'px-3 py-1.5 text-xs min-h-[34px]'
      : 'px-3.5 sm:px-4 py-2 text-xs sm:text-[13px] min-h-[38px]';

  if (responsiveGrid) {
    const gridClass =
      mobileCols === 3
        ? 'grid grid-cols-3 gap-1.5 sm:hidden rounded-2xl border border-[var(--border)] bg-[var(--surface-muted)] p-1.5'
        : 'grid grid-cols-2 gap-2 md:hidden rounded-2xl border border-[var(--border)] bg-[var(--surface-muted)] p-2';
    const desktopClass =
      mobileCols === 3
        ? 'hidden sm:block overflow-x-auto no-scrollbar max-w-full'
        : 'hidden md:block overflow-x-auto no-scrollbar max-w-full';
    const btnPad =
      mobileCols === 3
        ? 'px-1.5 py-2 text-[11px] min-h-[38px]'
        : 'px-2.5 py-2.5 text-xs min-h-[42px]';
    return (
      <div className={className}>
        <div
          role="tablist"
          aria-label={ariaLabel}
          className={gridClass}
        >
          {options.map((opt) => {
            const active = value === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => onChange(opt.id)}
                className={`inline-flex items-center justify-center gap-1 rounded-xl font-semibold text-center leading-tight cursor-pointer transition-all ${btnPad} ${
                  active
                    ? 'bg-[var(--nav-active-bg)] text-[var(--nav-active-text)] shadow-sm'
                    : 'bg-[var(--surface-solid)]/60 border border-[var(--border)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {opt.icon}
                <span className="break-words">{opt.label}</span>
                {opt.badge !== undefined && (
                  <span
                    className={`font-mono text-[10px] rounded-full px-1.5 py-0.5 tabular-nums shrink-0 ${
                      active ? 'bg-black/15 text-current' : 'bg-[var(--surface)] text-[var(--text-muted)]'
                    }`}
                  >
                    {opt.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <div className={desktopClass}>
          <div
            ref={trackRef}
            role="tablist"
            aria-label={ariaLabel}
            className="seg-control-track min-w-max"
          >
            <div
              aria-hidden="true"
              className="seg-active-indicator"
              style={{
                transform: `translate3d(${indicator.left}px, 0, 0)`,
                width: `${indicator.width}px`,
                opacity: indicator.ready ? 1 : 0,
              }}
            />
            {options.map((opt) => {
              const active = value === opt.id;
              return (
                <button
                  key={opt.id}
                  ref={(el) => {
                    if (el) itemRefs.current.set(opt.id, el);
                    else itemRefs.current.delete(opt.id);
                  }}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => onChange(opt.id)}
                  className={`relative z-10 inline-flex items-center justify-center gap-1.5 rounded-full font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors duration-200 ${sizeClass} ${
                    active
                      ? 'text-[var(--nav-active-text)] font-semibold'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {opt.icon}
                  <span>{opt.label}</span>
                  {opt.badge !== undefined && (
                    <span
                      className={`font-mono text-[10px] rounded-full px-1.5 py-0.5 tabular-nums ${
                        active ? 'bg-black/15 text-current' : 'bg-[var(--surface)] text-[var(--text-muted)]'
                      }`}
                    >
                      {opt.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className={`${
        fullWidthOnMobile ? 'w-full sm:w-auto overflow-hidden sm:overflow-x-auto' : 'overflow-x-auto max-w-full'
      } no-scrollbar ${className}`}
    >
      <div
        ref={trackRef}
        role="tablist"
        aria-label={ariaLabel}
        className={`seg-control-track ${fullWidthOnMobile ? 'flex w-full sm:inline-flex sm:w-auto' : 'min-w-max'}`}
      >
        <div
          aria-hidden="true"
          className="seg-active-indicator"
          style={{
            transform: `translate3d(${indicator.left}px, 0, 0)`,
            width: `${indicator.width}px`,
            opacity: indicator.ready ? 1 : 0,
          }}
        />
        {options.map((opt) => {
          const active = value === opt.id;
          return (
            <button
              key={opt.id}
              ref={(el) => {
                if (el) itemRefs.current.set(opt.id, el);
                else itemRefs.current.delete(opt.id);
              }}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => onChange(opt.id)}
              className={`relative z-10 inline-flex items-center justify-center rounded-full font-medium whitespace-nowrap cursor-pointer transition-colors duration-200 ${
                fullWidthOnMobile ? 'flex-1 sm:flex-none gap-1 sm:gap-1.5 min-w-0' : 'shrink-0 gap-1.5'
              } ${sizeClass} ${
                active
                  ? 'text-[var(--nav-active-text)] font-semibold'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {opt.icon && (
                <span className={fullWidthOnMobile ? 'hidden min-[430px]:inline-flex shrink-0' : 'inline-flex shrink-0'}>
                  {opt.icon}
                </span>
              )}
              <span>{opt.label}</span>
              {opt.badge !== undefined && (
                <span
                  className={`font-mono text-[10px] rounded-full px-1.5 py-0.5 tabular-nums ${
                    active ? 'bg-black/15 text-current' : 'bg-[var(--surface)] text-[var(--text-muted)]'
                  }`}
                >
                  {opt.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/* --------------------------------------------------------------------------
   5. PageInfoCard — Kartu Glassmorphism + Soft Gradient Glow + Layered Stats
   -------------------------------------------------------------------------- */
export interface PageStat {
  label: string;
  value: string | number | React.ReactNode;
  sublabel?: string;
  tone?: 'default' | 'mint' | 'coral' | 'plum' | 'amber' | 'danger';
  icon?: React.ReactNode;
}

interface PageInfoCardProps {
  icon: React.ReactNode;
  title: string;
  description: string;
  stats?: PageStat[];
  secondaryLabel?: string;
  secondaryStats?: PageStat[];
  action?: React.ReactNode;
}

export const PageInfoCard: React.FC<PageInfoCardProps> = ({
  icon,
  title,
  description,
  stats = [],
  secondaryLabel,
  secondaryStats = [],
  action,
}) => {
  const toneColor: Record<string, string> = {
    default: 'text-[var(--text-primary)]',
    mint: 'text-[var(--accent-mint)]',
    coral: 'text-[var(--accent-primary)]',
    plum: 'text-[var(--accent-plum)]',
    amber: 'text-[var(--accent-amber)]',
    danger: 'text-[var(--accent-danger)]',
  };

  const toneDot: Record<string, string> = {
    default: 'bg-[var(--text-muted)]',
    mint: 'bg-[var(--accent-mint)]',
    coral: 'bg-[var(--accent-primary)]',
    plum: 'bg-[var(--accent-plum)]',
    amber: 'bg-[var(--accent-amber)]',
    danger: 'bg-[var(--accent-danger)]',
  };

  return (
    <ParallaxSurface className="page-glass-hero p-4 sm:p-5 lg:p-6 animate-fade-rise">
      <div className="flex flex-col gap-3.5 sm:gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-start gap-3 sm:gap-3.5 min-w-0">
          <div className="flex h-11 w-11 sm:h-12 sm:w-12 shrink-0 items-center justify-center rounded-2xl bg-[var(--accent-plum-soft)] text-[var(--accent-plum)] border border-[var(--glass-tile-border)] shadow-sm">
            {icon}
          </div>
          <div className="min-w-0">
            <h1 className="font-display text-lg sm:text-xl lg:text-2xl font-bold tracking-tight text-[var(--text-primary)] text-balance leading-snug">
              {title}
            </h1>
            <p className="mt-1 text-xs sm:text-[13px] lg:text-sm text-[var(--text-secondary)] max-w-2xl leading-relaxed">
              {description}
            </p>
          </div>
        </div>
        {action && <div className="flex shrink-0 items-center gap-2 flex-wrap">{action}</div>}
      </div>

      {stats.length > 0 && (
        <div
          className={`mt-4 pt-4 border-t border-[var(--border)] grid grid-cols-2 ${
            stats.length === 3 ? 'lg:grid-cols-3' : 'lg:grid-cols-4'
          } gap-2.5 sm:gap-3 lg:gap-3.5`}
        >
          {stats.map((st, idx) => {
            const toneSoftBg: Record<string, string> = {
              default: 'bg-[var(--surface-muted)]',
              mint: 'bg-[var(--accent-mint-soft)]',
              coral: 'bg-[var(--accent-primary-soft)]',
              plum: 'bg-[var(--accent-plum-soft)]',
              amber: 'bg-[var(--accent-amber-soft)]',
              danger: 'bg-[var(--accent-danger-soft)]',
            };
            const spanOddLast =
              stats.length % 2 === 1 && idx === stats.length - 1 ? 'col-span-2 lg:col-span-1' : '';
            return (
              <div
                key={idx}
                className={`glass-stat-tile px-3 py-2.5 sm:px-3.5 sm:py-3 min-w-0 flex items-start justify-between gap-2 ${spanOddLast}`}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 text-[11px] sm:text-xs text-[var(--text-muted)]">
                    <span className={`h-1.5 w-1.5 rounded-full shrink-0 ${toneDot[st.tone ?? 'default']}`} />
                    <span className="leading-tight sm:truncate">{st.label}</span>
                  </div>
                  <div
                    className={`mt-1 font-mono text-sm sm:text-base lg:text-xl font-bold tabular-nums tracking-tight whitespace-nowrap ${
                      toneColor[st.tone ?? 'default']
                    }`}
                  >
                    {st.value}
                  </div>
                  {st.sublabel && (
                    <div className="mt-0.5 text-[10px] sm:text-[11px] text-[var(--text-muted)] truncate">
                      {st.sublabel}
                    </div>
                  )}
                </div>
                {st.icon && (
                  <span
                    className={`flex h-7 w-7 sm:h-9 sm:w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--glass-tile-border)] ${
                      toneSoftBg[st.tone ?? 'default']
                    } ${toneColor[st.tone ?? 'default']}`}
                    aria-hidden="true"
                  >
                    {st.icon}
                  </span>
                )}
              </div>
            );
          })}
        </div>
      )}

      {secondaryStats.length > 0 && (
        <div className="mt-3 pt-3 border-t border-[var(--border)]/70">
          {secondaryLabel && (
            <div className="mb-2 text-[10px] sm:text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              {secondaryLabel}
            </div>
          )}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-2.5">
            {secondaryStats.map((st, idx) => (
              <div
                key={idx}
                className="glass-stat-tile px-2.5 py-2 sm:px-3 flex items-center justify-between gap-2 min-w-0"
              >
                <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
                  {st.icon && (
                    <span className={`shrink-0 ${toneColor[st.tone ?? 'default']}`}>{st.icon}</span>
                  )}
                  <div className="min-w-0">
                    <div className="text-[11px] font-medium text-[var(--text-secondary)] leading-tight sm:truncate">
                      {st.label}
                    </div>
                    {st.sublabel && (
                      <div className="hidden sm:block text-[10px] text-[var(--text-muted)] truncate">
                        {st.sublabel}
                      </div>
                    )}
                  </div>
                </div>
                <div
                  className={`font-mono text-base sm:text-lg font-bold tabular-nums shrink-0 ${
                    toneColor[st.tone ?? 'default']
                  }`}
                >
                  {st.value}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </ParallaxSurface>
  );
};

/* --------------------------------------------------------------------------
   6. ThemeSwitcher — 3 Tema sesuai gambar referensi (Plum / Lavender / Peach)
   -------------------------------------------------------------------------- */
export const ThemeSwitcher: React.FC<{
  theme: ThemeMode;
  onChange: (theme: ThemeMode) => void;
  compact?: boolean;
}> = ({theme, onChange, compact = false}) => {
  const options: {id: ThemeMode; label: string; icon: React.ReactNode}[] = [
    {id: 'dark-plum', label: 'Plum', icon: <Moon className="h-3.5 w-3.5" />},
    {id: 'soft-lavender', label: 'Lavender', icon: <Palette className="h-3.5 w-3.5" />},
    {id: 'cream-peach', label: 'Peach', icon: <Sun className="h-3.5 w-3.5" />},
  ];

  return (
    <div
      className="inline-flex items-center gap-0.5 rounded-full border border-[var(--border)] bg-[var(--surface-muted)] p-1"
      role="group"
      aria-label="Pilih tema tampilan"
    >
      {options.map((opt) => {
        const active = theme === opt.id;
        return (
          <button
            key={opt.id}
            type="button"
            onClick={() => onChange(opt.id)}
            title={`Tema ${opt.label}`}
            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-all ${
              active
                ? 'bg-[var(--nav-active-bg)] text-[var(--nav-active-text)] shadow-sm'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            {opt.icon}
            {!compact && <span>{opt.label}</span>}
          </button>
        );
      })}
    </div>
  );
};

/* --------------------------------------------------------------------------
   7. PWA Install Button & Offline Banner
   -------------------------------------------------------------------------- */
interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{outcome: 'accepted' | 'dismissed'}>;
}

export const PWAInstallButton: React.FC<{compact?: boolean}> = ({compact = false}) => {
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(null);
  const [installed, setInstalled] = useState(false);
  const [showIosGuide, setShowIosGuide] = useState(false);
  const [isIOS, setIsIOS] = useState(false);

  useEffect(() => {
    const standalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as {standalone?: boolean}).standalone === true;
    setInstalled(standalone);
    setIsIOS(/iphone|ipad|ipod/i.test(window.navigator.userAgent));

    const onBefore = (e: Event) => {
      e.preventDefault();
      setDeferred(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setInstalled(true);
      setDeferred(null);
    };
    window.addEventListener('beforeinstallprompt', onBefore);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBefore);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  if (installed) return null;

  if (deferred) {
    return (
      <button
        type="button"
        onClick={async () => {
          await deferred.prompt();
          const res = await deferred.userChoice;
          if (res.outcome === 'accepted') setInstalled(true);
          setDeferred(null);
        }}
        className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)] cursor-pointer whitespace-nowrap shrink-0"
      >
        <Download className="h-3.5 w-3.5 text-[var(--accent-mint)]" />
        {!compact && <span>Pasang Aplikasi</span>}
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIosGuide(true)}
          className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] cursor-pointer whitespace-nowrap shrink-0"
        >
          <Download className="h-3.5 w-3.5 text-[var(--accent-mint)]" />
          {!compact && <span>Pasang iOS</span>}
        </button>
        <BottomSheet open={showIosGuide} onClose={() => setShowIosGuide(false)} title="Pasang di iPhone / iPad">
          <div className="space-y-3 text-sm text-[var(--text-secondary)]">
            <p>1. Tekan ikon <strong>Bagikan (Share)</strong> pada bilah Safari.</p>
            <p>2. Gulir ke bawah lalu pilih <strong>Tambahkan ke Layar Utama</strong>.</p>
            <p>3. Tekan <strong>Tambah</strong> agar aplikasi tampil seperti aplikasi HP.</p>
          </div>
        </BottomSheet>
      </>
    );
  }

  return null;
};

export const OfflineIndicator: React.FC = () => {
  const [online, setOnline] = useState(typeof navigator !== 'undefined' ? navigator.onLine : true);
  useEffect(() => {
    const up = () => setOnline(true);
    const down = () => setOnline(false);
    window.addEventListener('online', up);
    window.addEventListener('offline', down);
    return () => {
      window.removeEventListener('online', up);
      window.removeEventListener('offline', down);
    };
  }, []);

  if (online) return null;
  return (
    <div className="fixed bottom-20 left-4 right-4 z-50 lg:bottom-5 lg:left-auto lg:right-5 flex items-center gap-2 rounded-2xl bg-[var(--accent-amber)] px-4 py-2.5 text-xs font-semibold text-[#2A1700] shadow-lg no-print">
      <WifiOff className="h-4 w-4 shrink-0" />
      <span>Sedang offline — transaksi pembayaran membutuhkan koneksi internet.</span>
    </div>
  );
};

/* --------------------------------------------------------------------------
   8. MotivationBanner — Kata motivasi bergantian yang dikelola Admin
   -------------------------------------------------------------------------- */
export const MotivationBanner: React.FC<{
  quotes: {quoteText: string; author: string}[];
}> = ({quotes}) => {
  const [idx, setIdx] = useState(0);
  useEffect(() => {
    if (quotes.length <= 1) return;
    const t = window.setInterval(() => setIdx((i) => (i + 1) % quotes.length), 7500);
    return () => window.clearInterval(t);
  }, [quotes.length]);

  if (quotes.length === 0) return null;
  const q = quotes[idx % quotes.length];

  return (
    <div className="flex items-center gap-3 rounded-2xl border border-[var(--border)] bg-[var(--surface-muted)] px-4 py-2.5 text-xs text-[var(--text-secondary)]">
      <Quote className="h-4 w-4 shrink-0 text-[var(--accent-primary)]" />
      <p className="min-w-0 truncate">
        <span className="italic">"{q.quoteText}"</span>
        {q.author && <span className="ml-2 text-[var(--text-muted)]">· {q.author}</span>}
      </p>
    </div>
  );
};

/* --------------------------------------------------------------------------
   9. DepositAmanahIcon — Ikon Deposit Islami (kubah/lengkung amanah + bulan sabit)
      Menggantikan ikon celengan babi (PiggyBank) agar sesuai nilai pesantren.
   -------------------------------------------------------------------------- */
export const DepositAmanahIcon: React.FC<{className?: string}> = ({className = 'h-4 w-4'}) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={1.85}
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    aria-hidden="true"
  >
    {/* Kubah / lengkung amanah (Islamic pointed arch silhouette) */}
    <path d="M5 20V12.5C5 8.5 8 5.2 12 3.2C16 5.2 19 8.5 19 12.5V20" />
    {/* Dasar kokoh tabungan */}
    <path d="M3 20h18" />
    {/* Bulan sabit halus di dalam kubah */}
    <path d="M13.8 10.1a3.2 3.2 0 1 0 1.4 5.2 2.55 2.55 0 1 1-1.4-5.2Z" />
    {/* Garis aksen kecil puncak kubah */}
    <path d="M12 2v1.2" />
  </svg>
);

/* --------------------------------------------------------------------------
   10. BrandLoadingScreen — Animasi loading halaman serasi tema plum-coral-mint
   -------------------------------------------------------------------------- */
export const BrandLoadingScreen: React.FC<{
  label?: string;
  brandName?: string;
}> = ({label = 'Memuat sistem keuangan pesantren...', brandName = 'PembayaranSantriDigital'}) => (
  <div
    role="status"
    aria-live="polite"
    className="min-h-screen flex flex-col items-center justify-center px-6 bg-[var(--canvas)] text-[var(--text-primary)] relative overflow-hidden"
  >
    <div
      aria-hidden="true"
      className="pointer-events-none absolute -top-24 -left-24 h-72 w-72 rounded-full opacity-25 blur-3xl"
      style={{background: 'radial-gradient(circle, var(--accent-primary) 0%, transparent 70%)'}}
    />
    <div
      aria-hidden="true"
      className="pointer-events-none absolute -bottom-24 -right-24 h-80 w-80 rounded-full opacity-25 blur-3xl"
      style={{background: 'radial-gradient(circle, var(--accent-mint) 0%, transparent 70%)'}}
    />
    <div className="relative z-10 flex flex-col items-center text-center max-w-xs">
      <div className="relative mb-5 animate-loader-float">
        <div
          aria-hidden="true"
          className="absolute -inset-2 rounded-[1.6rem] opacity-40 blur-md"
          style={{background: 'linear-gradient(135deg, var(--accent-primary), var(--accent-mint))'}}
        />
        <div className="relative flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-[var(--accent-primary)] to-[var(--accent-mint)] text-[var(--accent-primary-text)] shadow-xl">
          <Banknote className="h-8 w-8" />
        </div>
      </div>
      <div className="font-display text-lg sm:text-xl font-bold tracking-tight text-[var(--text-primary)]">
        {brandName}
      </div>
      <p className="mt-1.5 text-xs text-[var(--text-muted)] leading-relaxed">{label}</p>
      <div className="mt-5 h-1.5 w-48 overflow-hidden rounded-full bg-[var(--surface-muted)] border border-[var(--border)]">
        <div
          className="h-full w-1/2 rounded-full animate-loader-shimmer"
          style={{background: 'linear-gradient(90deg, var(--accent-primary), var(--accent-mint))'}}
        />
      </div>
    </div>
  </div>
);


