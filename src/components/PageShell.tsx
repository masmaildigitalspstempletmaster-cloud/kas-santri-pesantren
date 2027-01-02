import React, {useEffect, useRef, useState} from 'react';
import {Check, ChevronDown, LayoutGrid, RotateCcw, Search, SlidersHorizontal, X} from 'lucide-react';
import {BottomSheet, PageInfoCard, type PageStat} from './MotionUI';
import {QrScanIconButton, useQrScanner} from './QrScannerModal';
import {registerBackOverlay} from '../lib/backNavigation';
import type {Student} from '../types';

/* --------------------------------------------------------------------------
   Helpers — Format nilai nominal ringkas khusus kartu KPI 1-baris di HP
   -------------------------------------------------------------------------- */
function formatCompactMobileValue(val: React.ReactNode): React.ReactNode {
  if (typeof val !== 'string') return val;
  const match = val.trim().match(/^(-?)Rp\s*([\d.]+)(?:,\d+)?$/);
  if (!match) return val;
  const sign = match[1] ? '-' : '';
  const num = Number(match[2].replace(/\./g, ''));
  if (!Number.isFinite(num)) return val;
  if (num >= 1_000_000_000) {
    const short = (num / 1_000_000_000).toFixed(1).replace(/\.0$/, '').replace('.', ',');
    return `${sign}Rp ${short} M`;
  }
  if (num >= 1_000_000) {
    const short = (num / 1_000_000).toFixed(1).replace(/\.0$/, '').replace('.', ',');
    return `${sign}Rp ${short} jt`;
  }
  if (num >= 10_000) {
    const short = Math.round(num / 1_000);
    return `${sign}Rp ${short} rb`;
  }
  return val;
}

function extractCompactSublabel(sublabel?: string): string | null {
  if (!sublabel) return null;
  const pct = sublabel.match(/(\d+(?:[.,]\d+)?%)/);
  if (pct) return pct[1];
  return null;
}

/* --------------------------------------------------------------------------
   1. SubmenuDropdownBar — Navigasi submenu 1 baris modern (sesuai sketsa)
      - Kiri: Kotak ikon submenu aktif + nama submenu (animasi geser vertikal bersamaan)
      - Kanan: Tombol ikon modern (LayoutGrid ↔ X dengan morph halus saat dibuka/tutup)
      - Dropdown: Fade-in + Slide-down halus, opsi aktif beraksen gradien jelas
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

  // State for synchronized Vertical Slide Transition (icon tile + label move together)
  const [displayOpt, setDisplayOpt] = useState<SubmenuOption<T>>(activeOpt);
  const [exitingOpt, setExitingOpt] = useState<SubmenuOption<T> | null>(null);
  const [slideKey, setSlideKey] = useState(0);
  const prevValueRef = useRef<T>(value);

  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (prevValueRef.current === value) {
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
        className={`flex items-center justify-between gap-2.5 rounded-2xl px-2.5 h-[50px] transition-all duration-200 layer-submenu ${
          open ? 'ring-1 ring-[var(--border-strong)] shadow-lg' : ''
        }`}
      >
        {/* Left: Active submenu icon tile + label moving together */}
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          aria-haspopup="menu"
          className="flex-1 min-w-0 h-full flex items-center text-left cursor-pointer focus-visible:outline-none submenu-trigger-reset"
        >
          <div className="relative flex-1 min-w-0 h-9 overflow-hidden">
            {exitingOpt && (
              <div
                key={`exit-${slideKey}`}
                aria-hidden="true"
                className="submenu-text-exit absolute inset-0 flex items-center gap-2.5 min-w-0"
              >
                {exitingOpt.icon && (
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-plum-soft)] text-[var(--accent-plum)] border border-[var(--glass-tile-border)]">
                    <span className="[&>svg]:h-4 [&>svg]:w-4 flex items-center justify-center">
                      {exitingOpt.icon}
                    </span>
                  </span>
                )}
                <span className="font-display text-[13.5px] font-bold text-[var(--text-primary)] truncate">
                  {exitingOpt.label}
                </span>
              </div>
            )}
            <div
              key={`enter-${slideKey}`}
              className={`${
                exitingOpt ? 'submenu-text-enter' : ''
              } absolute inset-0 flex items-center gap-2.5 min-w-0`}
            >
              {displayOpt.icon && (
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-plum-soft)] text-[var(--accent-plum)] border border-[var(--glass-tile-border)]">
                  <span className="[&>svg]:h-4 [&>svg]:w-4 flex items-center justify-center">
                    {displayOpt.icon}
                  </span>
                </span>
              )}
              <span className="font-display text-[13.5px] font-bold text-[var(--text-primary)] truncate">
                {displayOpt.label}
              </span>
              {displayOpt.badge !== undefined && (
                <span className="ml-auto mr-1 rounded-full bg-[var(--surface-muted)] px-2 py-0.5 font-mono text-[10px] font-semibold text-[var(--text-secondary)] tabular-nums shrink-0">
                  {displayOpt.badge}
                </span>
              )}
            </div>
          </div>
        </button>

        {/* Right: Morphing LayoutGrid ↔ X button */}
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          aria-haspopup="menu"
          aria-label={open ? 'Tutup daftar submenu' : `Pilih submenu (${ariaLabel})`}
          title={open ? 'Tutup submenu' : 'Pilih submenu'}
          className={`submenu-icon-btn relative shrink-0 flex h-8 w-8 items-center justify-center rounded-xl border cursor-pointer transition-all duration-200 ${
            open
              ? 'border-[var(--border-strong)] bg-[var(--accent-primary-soft)] text-[var(--accent-primary)]'
              : 'border-[var(--glass-tile-border)] bg-[var(--accent-plum-soft)] text-[var(--accent-plum)]'
          }`}
        >
          <LayoutGrid
            className={`absolute h-4 w-4 transition-all duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] ${
              open ? 'opacity-0 scale-50 rotate-90' : 'opacity-100 scale-100 rotate-0'
            }`}
          />
          <X
            className={`absolute h-4 w-4 transition-all duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] ${
              open ? 'opacity-100 scale-100 rotate-0' : 'opacity-0 scale-50 -rotate-90'
            }`}
          />
        </button>
      </div>

      {/* Dropdown Submenu Panel (fade-in + slide-down + gradient active highlight) */}
      {renderedOpen && (
        <div
          role="menu"
          aria-label={ariaLabel}
          className={`absolute left-0 right-0 top-[calc(100%+0.45rem)] z-40 rounded-2xl border border-[var(--border-strong)] bg-[var(--sheet-bg)]/98 p-2 shadow-2xl backdrop-blur-2xl origin-top ${
            closing ? 'submenu-panel-out' : 'submenu-panel-in'
          }`}
        >
          <div className="divide-y divide-[var(--border)]/60">
            {options.map((opt) => {
              const active = opt.id === value;
              return (
                <div key={opt.id} className="py-1 first:pt-0 last:pb-0">
                  <button
                    role="menuitem"
                    type="button"
                    onClick={() => handleSelect(opt.id)}
                    className={`submenu-option-btn w-full flex items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left cursor-pointer transition-all duration-150 ${
                      active
                        ? 'submenu-option-active text-white font-semibold'
                        : 'text-[var(--text-primary)] hover:bg-[var(--surface-muted)]'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      {opt.icon && (
                        <span
                          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl transition-colors ${
                            active
                              ? 'bg-white/20 text-white'
                              : 'bg-[var(--surface-muted)] text-[var(--text-secondary)]'
                          }`}
                        >
                          <span className="[&>svg]:h-4 [&>svg]:w-4 flex items-center justify-center">
                            {opt.icon}
                          </span>
                        </span>
                      )}
                      <span className="text-[13.5px] font-semibold truncate">{opt.label}</span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {opt.badge !== undefined && (
                        <span
                          className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-semibold tabular-nums ${
                            active
                              ? 'bg-white/20 text-white'
                              : 'bg-[var(--surface-muted)] text-[var(--text-muted)]'
                          }`}
                        >
                          {opt.badge}
                        </span>
                      )}
                      {active && <Check className="h-4 w-4 text-white" aria-hidden="true" />}
                    </div>
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

/* --------------------------------------------------------------------------
   2. MobileCompactKpiRow — 1 baris KPI ringkas (hingga 4 kolom sejajar)
      seperti sketsa (Total Tagihan · Terbayar · Tunggakan · Aturan)
   -------------------------------------------------------------------------- */
const MobileCompactKpiRow: React.FC<{stats: PageStat[]}> = ({stats}) => {
  if (!stats.length) return null;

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

  const colsClass =
    stats.length === 1
      ? 'grid-cols-1'
      : stats.length === 2
      ? 'grid-cols-2'
      : stats.length === 3
      ? 'grid-cols-3'
      : 'grid-cols-4';

  const shortLabel = (label: string) =>
    label
      .replace(/^Sudah\s+/i, '')
      .replace(/^Aturan\s+Bulanan$/i, 'Aturan')
      .replace(/^Arsip\s*\/\s*Lulus$/i, 'Arsip')
      .replace(/^Total\s+Transaksi\s+Sah$/i, 'Transaksi')
      .replace(/^Total\s+Pemasukan\s+Lain$/i, 'Pemasukan')
      .replace(/^Total\s+Pengeluaran\s+Sah$/i, 'Pengeluaran')
      .replace(/^Total\s+Deposit$/i, 'Deposit');

  return (
    <div className={`grid ${colsClass} gap-1.5`}>
      {stats.slice(0, 4).map((st, idx) => {
        const compactVal = formatCompactMobileValue(st.value);
        const pct = extractCompactSublabel(st.sublabel);
        const fullTitle =
          typeof st.value === 'string'
            ? `${st.label}: ${st.value}${st.sublabel ? ` (${st.sublabel})` : ''}`
            : st.label;

        return (
          <div
            key={idx}
            title={fullTitle}
            className="rounded-xl border border-[var(--glass-hero-border)] bg-[var(--surface)]/85 px-1.5 py-2 flex flex-col items-center justify-center text-center min-w-0 backdrop-blur-md"
          >
            {st.icon && (
              <span
                className={`mb-1 flex h-6 w-6 shrink-0 items-center justify-center rounded-full ${
                  toneSoftBg[st.tone ?? 'default']
                } ${toneColor[st.tone ?? 'default']}`}
                aria-hidden="true"
              >
                <span className="[&>svg]:h-3.5 [&>svg]:w-3.5 flex items-center justify-center">
                  {st.icon}
                </span>
              </span>
            )}
            <span className="w-full truncate text-[9.5px] font-medium leading-tight text-[var(--text-muted)]">
              {shortLabel(st.label)}
            </span>
            <span
              className={`mt-0.5 w-full truncate font-mono text-[11px] font-bold leading-tight tabular-nums ${
                toneColor[st.tone ?? 'default']
              }`}
            >
              {compactVal}
            </span>
            {pct && (
              <span className="mt-0.5 font-mono text-[9px] font-semibold leading-none text-[var(--accent-mint)] tabular-nums">
                {pct}
              </span>
            )}
          </div>
        );
      })}
    </div>
  );
};

/* --------------------------------------------------------------------------
   2B. PageStatsStrip — Baris statistik sekunder di puncak area scroll
       (Hanya dipakai untuk secondaryStats agar tidak ada info yang hilang)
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

  return (
    <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)]/85 p-2.5 space-y-2">
      {secondaryLabel && (
        <div className="text-[10px] font-semibold text-[var(--text-muted)] truncate">
          {secondaryLabel}
        </div>
      )}
      {secondaryStats.length > 0 && (
        <div className="grid grid-cols-2 gap-1.5">
          {secondaryStats.map((st, idx) => (
            <div
              key={idx}
              className="glass-stat-tile px-2.5 py-1.5 flex items-center justify-between gap-2 min-w-0"
            >
              <div className="flex items-center gap-1.5 min-w-0">
                {st.icon && (
                  <span className={`shrink-0 [&>svg]:h-3.5 [&>svg]:w-3.5 ${toneColor[st.tone ?? 'default']}`}>
                    {st.icon}
                  </span>
                )}
                <span className="text-[10.5px] font-medium text-[var(--text-secondary)] truncate">
                  {st.label}
                </span>
              </div>
              <span
                className={`font-mono text-xs font-bold tabular-nums shrink-0 ${
                  toneColor[st.tone ?? 'default']
                }`}
              >
                {st.value}
              </span>
            </div>
          ))}
        </div>
      )}
      {stats.length > 0 && secondaryStats.length === 0 && (
        <MobileCompactKpiRow stats={stats} />
      )}
    </div>
  );
};

/* --------------------------------------------------------------------------
   3. PageFilterBar & CompactFilterSelect — Pencarian & Filter tanpa box ganda
      (Pencarian full-width di atas, dropdown equal-width sejajar di bawah)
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
  /** Filter tambahan (tanggal, petugas, metode, dll) dibuka via BottomSheet / Panel tanpa menambah baris */
  advancedFilters?: React.ReactNode;
  advancedFilterCount?: number;
  advancedFilterTitle?: string;
  /** Mode 1 baris penuh untuk Desktop (Search + filters sejajar) */
  inlineDesktop?: boolean;
  /** Tampilkan tombol Scan QR di dalam kolom pencarian (otomatis aktif jika placeholder menyebut santri/NIS) */
  enableQrSearch?: boolean;
  /** Field santri yang diisikan ke pencarian setelah scan QR */
  qrMatchField?: 'nis' | 'fullName';
  /** Callback tambahan saat QR berhasil dikenali */
  onQrDetected?: (student: Student) => void;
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
  advancedFilters,
  advancedFilterCount = 0,
  advancedFilterTitle = 'Filter Lanjutan',
  inlineDesktop = false,
  enableQrSearch,
  qrMatchField = 'nis',
  onQrDetected,
}) => {
  const hasSearch = onSearchChange !== undefined;
  const showQrButton =
    hasSearch && (enableQrSearch ?? /\bsantri\b|\bnis\b/i.test(searchPlaceholder));
  const [advOpen, setAdvOpen] = useState(false);
  const {openScanner} = useQrScanner();

  const advTrigger = advancedFilters ? (
    <button
      type="button"
      onClick={() => setAdvOpen(true)}
      aria-label={advancedFilterTitle}
      title={advancedFilterTitle}
      className={`submenu-icon-btn shrink-0 inline-flex h-9 items-center gap-1.5 rounded-xl border px-2.5 text-[11.5px] font-semibold cursor-pointer transition-colors ${
        advancedFilterCount > 0
          ? 'border-[var(--accent-primary)]/50 bg-[var(--accent-primary-soft)] text-[var(--accent-primary)]'
          : 'border-[var(--border)] bg-[var(--surface-solid)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
      }`}
    >
      <SlidersHorizontal className="h-3.5 w-3.5" />
      <span className="hidden sm:inline">Filter</span>
      {advancedFilterCount > 0 && (
        <span className="inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[var(--accent-primary)] px-1 font-mono text-[9.5px] font-bold text-white">
          {advancedFilterCount}
        </span>
      )}
    </button>
  ) : null;

  return (
    <>
      <div
        className={`layer-filter rounded-2xl p-2 ${
          inlineDesktop
            ? 'flex flex-col gap-2 md:flex-row md:items-center'
            : 'space-y-2'
        }`}
      >
        {/* Baris Atas (atau kiri di inlineDesktop): Kolom Pencarian */}
        {hasSearch && (
          <div className={`flex items-center gap-2 ${inlineDesktop ? 'md:flex-1 md:min-w-[220px]' : ''}`}>
            <div className="relative flex-1 min-w-0">
              <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--text-muted)]" />
              <input
                value={searchValue ?? ''}
                onChange={(e) => onSearchChange(e.target.value)}
                placeholder={searchPlaceholder}
                className={`w-full h-9 rounded-xl border border-[var(--border)] bg-[var(--surface-solid)] pl-9 text-[12.5px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-primary)] transition-colors ${
                  showQrButton ? (searchValue ? 'pr-16' : 'pr-10') : 'pr-8'
                }`}
              />
              {searchValue && (
                <button
                  type="button"
                  onClick={() => onSearchChange('')}
                  aria-label="Hapus pencarian"
                  className={`submenu-icon-btn absolute top-1/2 -translate-y-1/2 flex h-6 w-6 items-center justify-center rounded-full text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-hover)] cursor-pointer ${
                    showQrButton ? 'right-9' : 'right-1.5'
                  }`}
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
              {showQrButton && (
                <QrScanIconButton
                  title="Scan QR Kartu Santri"
                  onClick={() =>
                    openScanner({
                      title: 'Scan QR Kartu Santri',
                      subtitle: 'Scan kartu/stiker untuk langsung menampilkan data santri terkait.',
                      onDetected: (student) => {
                        onSearchChange(qrMatchField === 'fullName' ? student.fullName : student.nis);
                        onQrDetected?.(student);
                      },
                    })
                  }
                  className="absolute right-1.5 top-1/2 -translate-y-1/2"
                />
              )}
            </div>
            {rightSlot && <div className="shrink-0">{rightSlot}</div>}
          </div>
        )}

        {/* Baris Filter 1 baris rapi (tanpa bertumpuk & tanpa geser kanan-kiri di HP) */}
        {(children || advancedFilters || showReset || meta) && (
          <div className={`flex items-center gap-1.5 min-w-0 ${inlineDesktop ? 'md:shrink-0' : ''}`}>
            <div className={`flex items-center gap-1.5 flex-1 min-w-0 ${inlineDesktop ? 'md:flex-none' : ''}`}>
              {children}
            </div>
            {advTrigger}
            {showReset && onReset ? (
              <button
                type="button"
                onClick={onReset}
                aria-label="Reset filter"
                title="Reset filter"
                className="submenu-icon-btn shrink-0 flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--border-strong)] bg-[var(--accent-primary-soft)] text-[var(--accent-primary)] cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </button>
            ) : (
              meta && (
                <span className="shrink-0 rounded-xl border border-[var(--border)] bg-[var(--surface-solid)]/80 px-2.5 h-9 inline-flex items-center text-[10.5px] text-[var(--text-muted)] whitespace-nowrap">
                  {meta}
                </span>
              )
            )}
          </div>
        )}
      </div>

      {advancedFilters && (
        <BottomSheet
          open={advOpen}
          onClose={() => setAdvOpen(false)}
          title={advancedFilterTitle}
          subtitle="Saring data lebih rinci tanpa memenuhi layar utama."
        >
          <div className="space-y-4">
            {advancedFilters}
            <div className="flex items-center justify-between gap-2 pt-2 border-t border-[var(--border)]">
              {showReset && onReset ? (
                <button
                  type="button"
                  onClick={() => {
                    onReset();
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold text-[var(--accent-danger)] hover:bg-[var(--accent-danger-soft)] cursor-pointer"
                >
                  <RotateCcw className="h-3.5 w-3.5" /> Reset Semua
                </button>
              ) : (
                <span />
              )}
              <button
                type="button"
                onClick={() => setAdvOpen(false)}
                className="rounded-xl bg-[var(--accent-primary)] px-4 py-2 text-xs font-bold text-white cursor-pointer hover:opacity-95"
              >
                Terapkan Filter
              </button>
            </div>
          </div>
        </BottomSheet>
      )}
    </>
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
    <div className="relative flex-1 min-w-0 inline-flex items-center">
      {prefix && (
        <span className="pointer-events-none absolute left-2.5 text-[11px] text-[var(--text-muted)]">
          {prefix}
        </span>
      )}
      <select
        aria-label={ariaLabel}
        value={value}
        onChange={(e) => onChange(e.target.value as T)}
        className={`w-full h-9 appearance-none rounded-xl border text-[12px] font-medium pr-7 cursor-pointer truncate transition-colors focus:outline-none focus:border-[var(--accent-primary)] ${
          prefix ? 'pl-11' : 'pl-3'
        } ${
          isActive
            ? 'border-[var(--accent-primary)]/50 bg-[var(--accent-primary-soft)] text-[var(--accent-primary)]'
            : 'border-[var(--border)] bg-[var(--surface)]/95 text-[var(--text-primary)] hover:border-[var(--border-strong)]'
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
        className={`pointer-events-none absolute right-2.5 h-3.5 w-3.5 ${
          isActive ? 'text-[var(--accent-primary)]' : 'text-[var(--text-muted)]'
        }`}
      />
    </div>
  );
}

/* --------------------------------------------------------------------------
   4. AppPageShell — Kerangka Terpadu MOBILE-ONLY (< 768px)
      - HP (< 768px):
          * Header Bar gradien plum-accent (klik/chevron untuk lipat/buka KPI)
          * 1-baris KPI stats ringkas (hingga 4 kolom sejajar)
          * Submenu 1 baris (ikon + nama aktif | LayoutGrid ↔ X)
          * Pencarian & Filter ringkas tanpa box ganda
          * Independent Nested Scroll Container untuk daftar/konten
      - Tablet & Desktop (≥ 768px): 100% mempertahankan tampilan asli!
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
  /** Kunci judul/submenu/filter di desktop seperti di HP (default true untuk halaman tabel/daftar; set false untuk Pengaturan/Backup/Form panjang) */
  lockedScroll?: boolean;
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
  mobileScrollPaddingClass = 'pb-20',
  lockedScroll = true,
  children,
}) => {
  const hasPrimaryStats = Boolean(stats && stats.length > 0);
  const hasSecondaryStats = Boolean(secondaryStats && secondaryStats.length > 0);
  const [kpiOpen, setKpiOpen] = useState(true);

  return (
    <div
      className={`page-shell flex flex-col flex-1 min-h-0 h-full ${
        lockedScroll
          ? 'md:gap-3'
          : 'md:block md:h-auto md:space-y-4 lg:space-y-5'
      }`}
    >
      {/* ================================================================
          MOBILE STICKY ZONE (< 768px ONLY)
          Header Bar + 1-Row KPI Strip + Submenu 1 baris + Search & Filter
          ================================================================ */}
      <div className="md:hidden page-sticky-zone shrink-0 space-y-2 pb-2 z-20 no-print">
        {/* Header Bar Gradien (bisa lipat/buka KPI dengan chevron) */}
        <div className="page-mobile-header rounded-2xl px-2.5 py-2 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => hasPrimaryStats && setKpiOpen((v) => !v)}
            aria-expanded={hasPrimaryStats ? kpiOpen : undefined}
            className={`flex items-center gap-2.5 min-w-0 flex-1 text-left submenu-trigger-reset ${
              hasPrimaryStats ? 'cursor-pointer' : 'cursor-default'
            }`}
          >
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-white/18 text-[var(--text-on-hero)] border border-white/20">
              <span className="[&>svg]:h-[17px] [&>svg]:w-[17px] flex items-center justify-center">
                {icon}
              </span>
            </div>
            <h1 className="font-display text-[14.5px] font-bold tracking-tight text-[var(--text-on-hero)] truncate leading-tight">
              {title}
            </h1>
          </button>

          <div className="flex shrink-0 items-center gap-1.5">
            {(mobileAction ?? action) && (
              <div className="flex items-center gap-1.5">{mobileAction ?? action}</div>
            )}
            {hasPrimaryStats && (
              <button
                type="button"
                onClick={() => setKpiOpen((v) => !v)}
                aria-expanded={kpiOpen}
                aria-label={kpiOpen ? 'Sembunyikan ringkasan angka' : 'Tampilkan ringkasan angka'}
                title={kpiOpen ? 'Sembunyikan ringkasan' : 'Tampilkan ringkasan'}
                className="submenu-icon-btn flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-white/14 text-[var(--text-on-hero)] border border-white/18 cursor-pointer"
              >
                <ChevronDown
                  className={`h-4 w-4 transition-transform duration-250 ease-[cubic-bezier(0.16,1,0.3,1)] ${
                    kpiOpen ? 'rotate-0' : '-rotate-90'
                  }`}
                />
              </button>
            )}
          </div>
        </div>

        {/* 1-Baris KPI Stats Strip (dapat dilipat halus untuk ruang data lebih lega) */}
        {hasPrimaryStats && stats && (
          <div className="detail-collapse" data-open={kpiOpen}>
            <div className="detail-collapse-inner">
              <MobileCompactKpiRow stats={stats} />
            </div>
          </div>
        )}

        {mobileSubmenu}

        {mobileFilterBar}
      </div>

      {/* ================================================================
          TABLET & DESKTOP HEADER (≥ 768px) — Layer 1 (Hero), Layer 2 (Submenu), Layer 3 (Filter)
          ================================================================ */}
      <div className={`hidden md:block shrink-0 ${noPrintHeader ? 'no-print' : ''}`}>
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

      {desktopSubmenu && (
        <div className="hidden md:block shrink-0">
          {desktopSubmenu}
        </div>
      )}

      {desktopFilterBar && (
        <div className="hidden md:block shrink-0">
          {desktopFilterBar}
        </div>
      )}

      {/* ================================================================
          LAYER 4 — RECESSED SCROLL WELL (area konten yang bisa di-scroll)
          - Mobile (< 768px): Independent Nested Scroll Container
          - Desktop lockedScroll: Independent Nested Scroll Container (header/submenu/filter diam!)
          - Desktop scroll-spy (Pengaturan/Backup/Pembayaran): Normal flow
          ================================================================ */}
      <div
        className={`page-nested-scroll flex-1 min-h-0 overflow-y-auto overscroll-contain layer-scroll-well ${
          lockedScroll
            ? `md:pb-4 ${mobileScrollPaddingClass}`
            : `md:flex-none md:overflow-visible md:bg-transparent md:border-0 md:shadow-none md:p-0 md:pb-0 ${mobileScrollPaddingClass}`
        }`}
      >
        {hasSecondaryStats && (
          <div className="md:hidden mb-3">
            <PageStatsStrip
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
