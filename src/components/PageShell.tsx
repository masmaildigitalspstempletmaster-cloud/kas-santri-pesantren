import React, {useEffect, useRef, useState} from 'react';
import {Check, ChevronDown, LayoutGrid, Search, X} from 'lucide-react';
import {PageInfoCard, type PageStat} from './MotionUI';
import {registerBackOverlay} from '../lib/backNavigation';

/* --------------------------------------------------------------------------
   1. SubmenuDropdownBar — Navigasi submenu 1 baris modern
      - Kiri: Hanya nama submenu yang sedang aktif (Vertical Text Slide Transition)
      - Kanan: Ikon menu modern (LayoutGrid, BUKAN hamburger 3 garis)
      - Dropdown: Fade-in + Slide-down perlahan & elegan, hanya submenu nyata
   -------------------------------------------------------------------------- */
export interface SubmenuOption<T extends string> {
  id: T;
  label: string;
  description?: string;
  icon?: React.ReactNode;
  badge?: string | number;
}

interface SubmenuDropdownBarProps<T extends string> {
  options: readonly SubmenuOption<T>[];
  value: T;
  onChange: (value: T) => void;
  ariaLabel: string;
}

export function SubmenuDropdownBar<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
}: SubmenuDropdownBarProps<T>) {
  const [open, setOpen] = useState(false);
  const [renderedOpen, setRenderedOpen] = useState(false);
  const [closing, setClosing] = useState(false);

  const activeOpt = options.find((o) => o.id === value) ?? options[0];

  // State for synchronized Vertical Text Slide Transition (no layout shift)
  const [displayOpt, setDisplayOpt] = useState<SubmenuOption<T>>(activeOpt);
  const [exitingOpt, setExitingOpt] = useState<SubmenuOption<T> | null>(null);
  const [slideKey, setSlideKey] = useState(0);
  const prevValueRef = useRef<T>(value);

  const containerRef = useRef<HTMLDivElement>(null);

  // Sync label transition when `value` changes (from dropdown OR external programmatic switch)
  useEffect(() => {
    if (prevValueRef.current === value) {
      // Keep badge/text up to date even when staying on the same tab
      if (activeOpt) setDisplayOpt(activeOpt);
      return;
    }
    const previous = options.find((o) => o.id === prevValueRef.current) ?? displayOpt;
    prevValueRef.current = value;
    setExitingOpt(previous);
    if (activeOpt) setDisplayOpt(activeOpt);
    setSlideKey((k) => k + 1);

    const timer = window.setTimeout(() => {
      setExitingOpt(null);
    }, 300);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, activeOpt?.badge, activeOpt?.label]);

  // Smooth mount / unmount animation for dropdown panel
  useEffect(() => {
    if (open) {
      setRenderedOpen(true);
      setClosing(false);
      return;
    }
    if (!renderedOpen) return;
    setClosing(true);
    const timer = window.setTimeout(() => {
      setRenderedOpen(false);
      setClosing(false);
    }, 200);
    return () => window.clearTimeout(timer);
  }, [open, renderedOpen]);

  // Click outside & Escape key
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent | TouchEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('touchstart', onPointerDown, {passive: true});
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('touchstart', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  // Mobile hardware back closes submenu dropdown first
  useEffect(() => {
    if (!open) return;
    return registerBackOverlay(() => setOpen(false));
  }, [open]);

  if (!options.length || !activeOpt) return null;

  const handleSelect = (id: T) => {
    setOpen(false);
    if (id !== value) {
      onChange(id);
    }
  };

  return (
    <div ref={containerRef} className="relative z-30">
      <div
        role="region"
        aria-label={ariaLabel}
        className={`flex items-center justify-between gap-3 rounded-2xl border bg-[var(--surface)]/95 px-3.5 sm:px-4 h-12 backdrop-blur-xl transition-colors duration-200 ${
          open ? 'border-[var(--border-strong)] shadow-sm' : 'border-[var(--border)]'
        }`}
      >
        {/* Left: Active submenu name with Vertical Text Slide Transition */}
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          aria-haspopup="menu"
          className="flex-1 min-w-0 h-full flex items-center gap-2.5 text-left cursor-pointer focus-visible:outline-none submenu-trigger-reset"
        >
          <div className="relative flex-1 min-w-0 h-6 overflow-hidden">
            {exitingOpt && (
              <div
                key={`exit-${slideKey}`}
                aria-hidden="true"
                className="submenu-text-exit absolute inset-0 flex items-center gap-2 min-w-0"
              >
                {exitingOpt.icon && (
                  <span className="shrink-0 text-[var(--accent-primary)] flex items-center">
                    {exitingOpt.icon}
                  </span>
                )}
                <span className="font-display text-sm font-bold text-[var(--text-primary)] truncate">
                  {exitingOpt.label}
                </span>
                {exitingOpt.badge !== undefined && (
                  <span className="font-mono text-xs font-medium text-[var(--text-muted)] tabular-nums shrink-0">
                    · {exitingOpt.badge}
                  </span>
                )}
              </div>
            )}
            <div
              key={`enter-${slideKey}`}
              className={`${
                exitingOpt ? 'submenu-text-enter' : ''
              } absolute inset-0 flex items-center gap-2 min-w-0`}
            >
              {displayOpt.icon && (
                <span className="shrink-0 text-[var(--accent-primary)] flex items-center">
                  {displayOpt.icon}
                </span>
              )}
              <span className="font-display text-sm font-bold text-[var(--text-primary)] truncate">
                {displayOpt.label}
              </span>
              {displayOpt.badge !== undefined && (
                <span className="font-mono text-xs font-medium text-[var(--text-muted)] tabular-nums shrink-0">
                  · {displayOpt.badge}
                </span>
              )}
            </div>
          </div>
        </button>

        {/* Right: Modern menu icon button (NOT hamburger) */}
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          aria-haspopup="menu"
          aria-label={open ? 'Tutup daftar submenu' : `Pilih submenu (${ariaLabel})`}
          title={open ? 'Tutup submenu' : 'Pilih submenu'}
          className={`submenu-icon-btn shrink-0 flex h-8 w-8 items-center justify-center rounded-xl border cursor-pointer transition-all duration-200 ${
            open
              ? 'border-[var(--accent-primary)]/50 bg-[var(--accent-primary-soft)] text-[var(--accent-primary)]'
              : 'border-[var(--border)] bg-[var(--surface-muted)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
          }`}
        >
          <LayoutGrid
            className={`h-4 w-4 transition-transform duration-250 ease-[cubic-bezier(0.16,1,0.3,1)] ${
              open ? 'rotate-45 scale-95' : 'rotate-0 scale-100'
            }`}
          />
        </button>
      </div>

      {/* Dropdown Submenu Panel (fade-in + slide-down) */}
      {renderedOpen && (
        <div
          role="menu"
          aria-label={ariaLabel}
          className={`absolute left-0 right-0 top-[calc(100%+0.4rem)] z-40 rounded-2xl border border-[var(--border-strong)] bg-[var(--sheet-bg)]/98 p-1.5 shadow-2xl backdrop-blur-2xl origin-top ${
            closing ? 'submenu-panel-out' : 'submenu-panel-in'
          }`}
        >
          <div className="grid grid-cols-1 gap-1">
            {options.map((opt) => {
              const active = opt.id === value;
              return (
                <button
                  key={opt.id}
                  role="menuitem"
                  type="button"
                  onClick={() => handleSelect(opt.id)}
                  className={`submenu-option-btn w-full flex items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left cursor-pointer transition-colors duration-150 ${
                    active
                      ? 'bg-[var(--accent-primary-soft)] text-[var(--accent-primary)] font-semibold'
                      : 'text-[var(--text-primary)] hover:bg-[var(--surface-muted)]'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    {opt.icon && (
                      <span
                        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition-colors ${
                          active
                            ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-text)]'
                            : 'bg-[var(--surface-muted)] text-[var(--text-secondary)]'
                        }`}
                      >
                        {opt.icon}
                      </span>
                    )}
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 text-xs sm:text-[13px] truncate">
                        <span className="truncate">{opt.label}</span>
                        {opt.badge !== undefined && (
                          <span
                            className={`font-mono text-[11px] tabular-nums shrink-0 ${
                              active ? 'text-[var(--accent-primary)]/90' : 'text-[var(--text-muted)]'
                            }`}
                          >
                            {opt.badge}
                          </span>
                        )}
                      </div>
                      {opt.description && (
                        <div className="text-[11px] font-normal text-[var(--text-muted)] truncate">
                          {opt.description}
                        </div>
                      )}
                    </div>
                  </div>
                  {active && (
                    <Check className="h-4 w-4 shrink-0 text-[var(--accent-primary)]" aria-hidden="true" />
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

/* --------------------------------------------------------------------------
   2. PageStatsStrip — Kartu ringkasan statistik di puncak area scroll
      (Tetap utuh & informatif saat halaman dibuka, lalu menggulir rapi ke atas
      ketika pengguna menelusuri daftar agar ruang data maksimal!)
   -------------------------------------------------------------------------- */
export const PageStatsStrip: React.FC<{
  stats?: PageStat[];
  secondaryLabel?: string;
  secondaryStats?: PageStat[];
}> = ({stats = [], secondaryLabel, secondaryStats = []}) => {
  if (stats.length === 0 && secondaryStats.length === 0) return null;

  const toneColor: Record<string, string> = {
    default: 'text-[var(--text-primary)]',
    mint: 'text-[var(--accent-mint)]',
    coral: 'text-[var(--accent-primary)]',
    plum: 'text-[var(--accent-plum)]',
    amber: 'text-[var(--accent-amber)]',
    danger: 'text-[var(--accent-danger)]',
  };

  const toneSoftBg: Record<string, string> = {
    default: 'bg-[var(--surface-muted)]',
    mint: 'bg-[var(--accent-mint-soft)]',
    coral: 'bg-[var(--accent-primary-soft)]',
    plum: 'bg-[var(--accent-plum-soft)]',
    amber: 'bg-[var(--accent-amber-soft)]',
    danger: 'bg-[var(--accent-danger-soft)]',
  };

  return (
    <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)]/85 p-3 sm:p-3.5 space-y-2.5">
      {stats.length > 0 && (
        <div
          className={`grid grid-cols-2 ${
            stats.length === 2
              ? 'sm:grid-cols-2'
              : stats.length === 3
              ? 'lg:grid-cols-3'
              : 'lg:grid-cols-4'
          } gap-2 sm:gap-2.5`}
        >
          {stats.map((st, idx) => {
            const spanOddLast =
              stats.length % 2 === 1 && idx === stats.length - 1 ? 'col-span-2 lg:col-span-1' : '';
            return (
              <div
                key={idx}
                className={`glass-stat-tile px-3 py-2 sm:px-3.5 sm:py-2.5 min-w-0 flex items-center justify-between gap-2 ${spanOddLast}`}
              >
                <div className="min-w-0 flex-1">
                  <div className="text-[11px] text-[var(--text-muted)] truncate">{st.label}</div>
                  <div
                    className={`mt-0.5 font-mono text-sm sm:text-base lg:text-lg font-bold tabular-nums tracking-tight whitespace-nowrap truncate ${
                      toneColor[st.tone ?? 'default']
                    }`}
                  >
                    {st.value}
                  </div>
                  {st.sublabel && (
                    <div className="text-[10px] text-[var(--text-muted)] truncate">{st.sublabel}</div>
                  )}
                </div>
                {st.icon && (
                  <span
                    className={`flex h-7 w-7 sm:h-8 sm:w-8 shrink-0 items-center justify-center rounded-xl border border-[var(--glass-tile-border)] ${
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
        <div className={stats.length > 0 ? 'pt-2.5 border-t border-[var(--border)]/70' : ''}>
          {secondaryLabel && (
            <div className="mb-1.5 text-[10px] font-semibold text-[var(--text-muted)] truncate">
              {secondaryLabel}
            </div>
          )}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
            {secondaryStats.map((st, idx) => (
              <div
                key={idx}
                className="glass-stat-tile px-2.5 py-1.5 sm:px-3 flex items-center justify-between gap-2 min-w-0"
              >
                <div className="flex items-center gap-1.5 min-w-0">
                  {st.icon && (
                    <span className={`shrink-0 ${toneColor[st.tone ?? 'default']}`}>{st.icon}</span>
                  )}
                  <div className="min-w-0">
                    <div className="text-[11px] font-medium text-[var(--text-secondary)] truncate">
                      {st.label}
                    </div>
                  </div>
                </div>
                <div
                  className={`font-mono text-sm sm:text-base font-bold tabular-nums shrink-0 ${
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
    </div>
  );
};

/* --------------------------------------------------------------------------
   3. PageFilterBar & CompactFilterSelect — Pencarian di atas, Filter ringkas di bawah
   -------------------------------------------------------------------------- */
interface PageFilterBarProps {
  searchValue?: string;
  onSearchChange?: (value: string) => void;
  searchPlaceholder?: string;
  rightSlot?: React.ReactNode;
  children?: React.ReactNode;
  meta?: React.ReactNode;
  onReset?: () => void;
  showReset?: boolean;
}

export const PageFilterBar: React.FC<PageFilterBarProps> = ({
  searchValue,
  onSearchChange,
  searchPlaceholder = 'Cari data...',
  rightSlot,
  children,
  meta,
  onReset,
  showReset = false,
}) => {
  const hasSearch = onSearchChange !== undefined;

  return (
    <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)]/95 p-2.5 sm:p-3 backdrop-blur-xl space-y-2">
      {/* Baris Atas: Kolom Pencarian (+ aksi/meta opsional di kanan pada desktop) */}
      {hasSearch && (
        <div className="flex items-center gap-2">
          <div className="relative flex-1 min-w-0">
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--text-muted)]" />
            <input
              value={searchValue ?? ''}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder={searchPlaceholder}
              className="w-full h-9 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] pl-9 pr-8 text-xs sm:text-[13px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-primary)] focus:bg-[var(--surface-solid)] transition-colors"
            />
            {searchValue && (
              <button
                type="button"
                onClick={() => onSearchChange('')}
                aria-label="Hapus pencarian"
                className="submenu-icon-btn absolute right-2 top-1/2 -translate-y-1/2 flex h-5 w-5 items-center justify-center rounded-full text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-hover)] cursor-pointer"
              >
                <X className="h-3 w-3" />
              </button>
            )}
          </div>
          {rightSlot && <div className="shrink-0">{rightSlot}</div>}
        </div>
      )}

      {/* Baris Bawah: Kontrol Filter horizontal ringkas tepat di bawah pencarian */}
      {(children || meta || showReset) && (
        <div className="flex items-center justify-between gap-2 flex-wrap sm:flex-nowrap">
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar max-w-full min-w-0 flex-1 py-0.5">
            {children}
          </div>
          {(meta || showReset) && (
            <div className="flex items-center gap-2.5 shrink-0 text-[11px] text-[var(--text-muted)] whitespace-nowrap">
              {meta && <span>{meta}</span>}
              {showReset && onReset && (
                <button
                  type="button"
                  onClick={onReset}
                  className="submenu-trigger-reset font-semibold text-[var(--accent-primary)] hover:underline cursor-pointer"
                >
                  Reset
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

interface CompactFilterSelectProps<T extends string> {
  ariaLabel: string;
  value: T;
  onChange: (value: T) => void;
  options: readonly {id: T; label: string}[];
  activeWhen?: (value: T) => boolean;
  prefix?: string;
}

export function CompactFilterSelect<T extends string>({
  ariaLabel,
  value,
  onChange,
  options,
  activeWhen = (v) => v !== 'all',
  prefix,
}: CompactFilterSelectProps<T>) {
  const isActive = activeWhen(value);
  return (
    <div className="relative shrink-0 inline-flex items-center">
      {prefix && (
        <span className="pointer-events-none absolute left-2.5 text-[11px] text-[var(--text-muted)]">
          {prefix}
        </span>
      )}
      <select
        aria-label={ariaLabel}
        value={value}
        onChange={(e) => onChange(e.target.value as T)}
        className={`h-8 appearance-none rounded-xl border text-xs font-medium pr-7 cursor-pointer transition-colors focus:outline-none focus:border-[var(--accent-primary)] ${
          prefix ? 'pl-11' : 'pl-2.5'
        } ${
          isActive
            ? 'border-[var(--accent-primary)]/45 bg-[var(--accent-primary-soft)] text-[var(--accent-primary)]'
            : 'border-[var(--border)] bg-[var(--surface-muted)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--border-strong)]'
        }`}
      >
        {options.map((opt) => (
          <option key={opt.id} value={opt.id}>
            {opt.label}
          </option>
        ))}
      </select>
      <ChevronDown
        aria-hidden="true"
        className={`pointer-events-none absolute right-2 h-3.5 w-3.5 ${
          isActive ? 'text-[var(--accent-primary)]' : 'text-[var(--text-muted)]'
        }`}
      />
    </div>
  );
}

/* --------------------------------------------------------------------------
   4. AppPageShell — Kerangka Terpadu MOBILE-ONLY (< 768px)
      - HP (< 768px): Sticky Header ringkas + Submenu 1 baris + Filter ringkas
        + Independent Nested Scroll Container (ruang data maksimal).
      - Tablet & Desktop (≥ 768px): 100% mempertahankan tampilan, jarak,
        navigasi, filter, dan scroll asli tanpa perubahan sedikit pun.
   -------------------------------------------------------------------------- */

interface AppPageShellProps {
  icon: React.ReactNode;
  title: string;
  description?: string;
  action?: React.ReactNode;
  mobileAction?: React.ReactNode;
  stats?: PageStat[];
  secondaryLabel?: string;
  secondaryStats?: PageStat[];
  noPrintHeader?: boolean;
  /** Submenu 1 baris khusus HP (< 768px) */
  mobileSubmenu?: React.ReactNode;
  /** Submenu asli khusus Tablet & Desktop (≥ 768px) */
  desktopSubmenu?: React.ReactNode;
  /** Bar pencarian & filter ringkas khusus HP (< 768px) */
  mobileFilterBar?: React.ReactNode;
  /** Bar pencarian & filter asli khusus Tablet & Desktop (≥ 768px) */
  desktopFilterBar?: React.ReactNode;
  contentKey?: string;
  mobileScrollPaddingClass?: string;
  children: React.ReactNode;
}

export const AppPageShell: React.FC<AppPageShellProps> = ({
  icon,
  title,
  description,
  action,
  mobileAction,
  stats,
  secondaryLabel,
  secondaryStats,
  noPrintHeader = false,
  mobileSubmenu,
  desktopSubmenu,
  mobileFilterBar,
  desktopFilterBar,
  contentKey,
  mobileScrollPaddingClass = 'pb-24',
  children,
}) => {
  const hasStats = Boolean((stats && stats.length > 0) || (secondaryStats && secondaryStats.length > 0));

  return (
    <div className="page-shell flex flex-col flex-1 min-h-0 h-full md:block md:h-auto md:space-y-4 lg:space-y-5">
      {/* ================================================================
          MOBILE STICKY ZONE (< 768px ONLY)
          Header + Submenu 1 baris + Pencarian & Filter ringkas
          ================================================================ */}
      <div className="md:hidden page-sticky-zone shrink-0 space-y-2 pb-2.5 z-20 no-print">
        <div className="page-glass-hero !rounded-2xl px-3.5 py-2.5 flex items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-plum-soft)] text-[var(--accent-plum)] border border-[var(--glass-tile-border)]">
              <span className="[&>svg]:h-[18px] [&>svg]:w-[18px] flex items-center justify-center">
                {icon}
              </span>
            </div>
            <div className="min-w-0">
              <h1 className="font-display text-[15px] font-bold tracking-tight text-[var(--text-primary)] truncate leading-snug">
                {title}
              </h1>
            </div>
          </div>
          {(mobileAction ?? action) && (
            <div className="flex shrink-0 items-center gap-1.5">{mobileAction ?? action}</div>
          )}
        </div>

        {mobileSubmenu}

        {mobileFilterBar}
      </div>

      {/* ================================================================
          TABLET & DESKTOP ORIGINAL HEADER (≥ 768px ONLY — 100% UTUH!)
          ================================================================ */}
      <div className={`hidden md:block ${noPrintHeader ? 'no-print' : ''}`}>
        <PageInfoCard
          icon={icon}
          title={title}
          description={description ?? ''}
          stats={stats}
          secondaryLabel={secondaryLabel}
          secondaryStats={secondaryStats}
          action={action}
        />
      </div>

      {desktopSubmenu && <div className="hidden md:block">{desktopSubmenu}</div>}

      {desktopFilterBar && <div className="hidden md:block">{desktopFilterBar}</div>}

      {/* ================================================================
          SINGLE CONTENT SLOT (tidak ada duplikasi DOM!)
          - Mobile (< 768px): Independent Nested Scroll Container
          - Tablet & Desktop (≥ 768px): Normal flow (100% seperti semula)
          ================================================================ */}
      <div
        className={`page-nested-scroll flex-1 min-h-0 overflow-y-auto overscroll-contain pt-0.5 pr-0.5 md:flex-none md:overflow-visible md:pt-0 md:pr-0 md:pb-0 ${mobileScrollPaddingClass}`}
      >
        {hasStats && (
          <div className="md:hidden mb-3.5">
            <PageStatsStrip
              stats={stats}
              secondaryLabel={secondaryLabel}
              secondaryStats={secondaryStats}
            />
          </div>
        )}

        <div
          key={contentKey}
          className={`${contentKey ? 'submenu-content-swap' : ''} space-y-4 lg:space-y-5`}
        >
          {children}
        </div>
      </div>
    </div>
  );
};
