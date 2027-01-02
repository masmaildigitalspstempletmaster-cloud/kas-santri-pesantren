import React from 'react';
import {Check, Contrast, Moon, Palette, Sun} from 'lucide-react';
import type {AmbienceMode, ColorPaletteId, UserRole} from '../types';

export interface PaletteOptionDef {
  id: ColorPaletteId;
  label: string;
  desc: string;
  swatchPrimary: string;
  swatchSecondary: string;
  swatchHero: string;
  previewBg: Record<AmbienceMode, string>;
  previewCard: Record<AmbienceMode, string>;
  previewAccent: Record<AmbienceMode, string>;
  previewText: Record<AmbienceMode, string>;
}

export const COLOR_PALETTE_OPTIONS: PaletteOptionDef[] = [
  {
    id: 'coral-plum',
    label: 'Plum Coral',
    desc: 'Bawaan hangat elegan',
    swatchPrimary: '#E86F5A',
    swatchSecondary: '#2CB876',
    swatchHero: '#592350',
    previewBg: {light: '#FAF3EE', dim: '#221E26', dark: '#150914'},
    previewCard: {light: '#FFFFFF', dim: '#2E2834', dark: '#281125'},
    previewAccent: {light: '#E86F5A', dim: '#F28570', dark: '#F27B66'},
    previewText: {light: '#2B1329', dim: '#F2ECF5', dark: '#FDF4F9'},
  },
  {
    id: 'emerald-gold',
    label: 'Emerald Al-Huda',
    desc: 'Hijau Islami & emas',
    swatchPrimary: '#0A6A3E',
    swatchSecondary: '#D4A238',
    swatchHero: '#064E2E',
    previewBg: {light: '#F3F8F5', dim: '#16211C', dark: '#07140E'},
    previewCard: {light: '#FFFFFF', dim: '#1E2C26', dark: '#0F241A'},
    previewAccent: {light: '#0A6A3E', dim: '#39C982', dark: '#42DB91'},
    previewText: {light: '#0D2B1D', dim: '#ECF7F0', dark: '#F0FAF4'},
  },
  {
    id: 'sapphire-teal',
    label: 'Samudra Sapphire',
    desc: 'Biru tegas & toska',
    swatchPrimary: '#1B6EC2',
    swatchSecondary: '#0F9D8A',
    swatchHero: '#0F4074',
    previewBg: {light: '#F2F7FB', dim: '#161F2A', dark: '#06101B'},
    previewCard: {light: '#FFFFFF', dim: '#1D2938', dark: '#0E1F33'},
    previewAccent: {light: '#1B6EC2', dim: '#57B0FA', dark: '#5AB4FF'},
    previewText: {light: '#0E233A', dim: '#ECF4FC', dark: '#F0F7FF'},
  },
  {
    id: 'indigo-violet',
    label: 'Indigo Malam',
    desc: 'Modern nila & violet',
    swatchPrimary: '#5B4BD6',
    swatchSecondary: '#1FA87B',
    swatchHero: '#312E81',
    previewBg: {light: '#F5F4FB', dim: '#1D1B2A', dark: '#0D0B1D'},
    previewCard: {light: '#FFFFFF', dim: '#262338', dark: '#1A1636'},
    previewAccent: {light: '#5B4BD6', dim: '#9788FA', dark: '#9E8FFF'},
    previewText: {light: '#1F1940', dim: '#F2F0FC', dark: '#F5F3FF'},
  },
  {
    id: 'amber-bronze',
    label: 'Amber Perunggu',
    desc: 'Krem klasik & perunggu',
    swatchPrimary: '#B86F14',
    swatchSecondary: '#1F9668',
    swatchHero: '#6B3D0E',
    previewBg: {light: '#FAF6F0', dim: '#221D18', dark: '#140E08'},
    previewCard: {light: '#FFFFFF', dim: '#2C251E', dark: '#261B10'},
    previewAccent: {light: '#B86F14', dim: '#EDAF52', dark: '#F5B54C'},
    previewText: {light: '#2D1E10', dim: '#F7F1E8', dark: '#FBF4EA'},
  },
  {
    id: 'rose-berry',
    label: 'Mawar Berry',
    desc: 'Ruby lembut & segar',
    swatchPrimary: '#C82E62',
    swatchSecondary: '#1FA876',
    swatchHero: '#6B1436',
    previewBg: {light: '#FCF3F5', dim: '#251B20', dark: '#17080F'},
    previewCard: {light: '#FFFFFF', dim: '#30232A', dark: '#2C101E'},
    previewAccent: {light: '#C82E62', dim: '#F4769E', dark: '#FF78A4'},
    previewText: {light: '#33101E', dim: '#FAF0F4', dark: '#FFF4F8'},
  },
];

export const PALETTE_META_COLOR: Record<ColorPaletteId, Record<AmbienceMode, string>> = {
  'coral-plum': {light: '#FAF3EE', dim: '#221E26', dark: '#150914'},
  'emerald-gold': {light: '#F3F8F5', dim: '#16211C', dark: '#07140E'},
  'sapphire-teal': {light: '#F2F7FB', dim: '#161F2A', dark: '#06101B'},
  'indigo-violet': {light: '#F5F4FB', dim: '#1D1B2A', dark: '#0D0B1D'},
  'amber-bronze': {light: '#FAF6F0', dim: '#221D18', dark: '#140E08'},
  'rose-berry': {light: '#FCF3F5', dim: '#251B20', dark: '#17080F'},
};

interface OptionDef {
  id: AmbienceMode;
  label: string;
  desc: string;
  icon: React.ReactNode;
}

const AMBIENCE_OPTIONS: OptionDef[] = [
  {
    id: 'light',
    label: 'Mode Terang',
    desc: 'Cerah dan bersih untuk ruang terang',
    icon: <Sun className="h-4 w-4" />,
  },
  {
    id: 'dim',
    label: 'Mode Redup',
    desc: 'Lembut di mata untuk pemakaian lama',
    icon: <Contrast className="h-4 w-4" />,
  },
  {
    id: 'dark',
    label: 'Mode Gelap',
    desc: 'Kontras tajam di ruangan redup',
    icon: <Moon className="h-4 w-4" />,
  },
];

export const AppearanceAmbiencePicker: React.FC<{
  mode: AmbienceMode;
  onChange: (mode: AmbienceMode) => void;
  palette?: ColorPaletteId;
  compact?: boolean;
}> = ({mode, onChange, palette = 'coral-plum', compact = false}) => {
  const paletteDef =
    COLOR_PALETTE_OPTIONS.find((p) => p.id === palette) ?? COLOR_PALETTE_OPTIONS[0];

  if (compact) {
    return (
      <div
        role="group"
        aria-label="Pilih mode tampilan"
        className="inline-flex items-center gap-0.5 rounded-full border border-[var(--border)] bg-[var(--surface-muted)] p-1"
      >
        {AMBIENCE_OPTIONS.map((opt) => {
          const active = mode === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              onClick={() => onChange(opt.id)}
              title={opt.label}
              aria-label={`Pilih ${opt.label}`}
              aria-pressed={active}
              className={`flex h-7 w-7 items-center justify-center rounded-full cursor-pointer ${
                active
                  ? 'bg-[var(--nav-active-bg)] text-[var(--nav-active-text)] shadow-sm'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {opt.icon}
            </button>
          );
        })}
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3" role="radiogroup" aria-label="Pilih mode tampilan">
      {AMBIENCE_OPTIONS.map((opt) => {
        const active = mode === opt.id;
        const previewBg = paletteDef.previewBg[opt.id];
        const previewCard = paletteDef.previewCard[opt.id];
        const previewAccent = paletteDef.previewAccent[opt.id];
        const previewText = paletteDef.previewText[opt.id];
        return (
          <button
            key={opt.id}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(opt.id)}
            className={`group rounded-2xl border p-3 text-left cursor-pointer ${
              active
                ? 'border-[var(--accent-primary)] bg-[var(--accent-primary-soft)] shadow-md'
                : 'border-[var(--border)] bg-[var(--surface-muted)] hover:border-[var(--border-strong)]'
            }`}
          >
            {/* Miniature UI Preview */}
            <div
              className="mb-3 h-20 w-full rounded-xl border border-black/10 p-2 flex gap-1.5 overflow-hidden"
              style={{background: previewBg}}
            >
              <div
                className="w-6 rounded-md p-1 flex flex-col gap-1 shrink-0"
                style={{background: previewCard}}
              >
                <span className="h-1.5 w-full rounded-full" style={{background: previewAccent}} />
                <span className="h-1 w-3/4 rounded-full opacity-40" style={{background: previewText}} />
                <span className="h-1 w-3/4 rounded-full opacity-30" style={{background: previewText}} />
                <span className="h-1 w-3/4 rounded-full opacity-30" style={{background: previewText}} />
              </div>
              <div className="flex-1 flex flex-col gap-1.5">
                <div
                  className="h-5 rounded-md px-1.5 flex items-center justify-between"
                  style={{background: previewCard}}
                >
                  <span className="h-1.5 w-10 rounded-full opacity-65" style={{background: previewText}} />
                  <span className="h-2.5 w-2.5 rounded-full" style={{background: previewAccent}} />
                </div>
                <div className="flex-1 grid grid-cols-2 gap-1.5">
                  <div className="rounded-md" style={{background: previewCard}} />
                  <div className="rounded-md flex items-end p-1 gap-0.5" style={{background: previewCard}}>
                    <span className="h-2 flex-1 rounded-sm opacity-45" style={{background: previewAccent}} />
                    <span className="h-3.5 flex-1 rounded-sm opacity-75" style={{background: previewAccent}} />
                    <span className="h-5 flex-1 rounded-sm" style={{background: paletteDef.swatchSecondary}} />
                  </div>
                </div>
              </div>
            </div>

            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-xs font-bold text-[var(--text-primary)]">
                  <span className={active ? 'text-[var(--accent-primary)]' : 'text-[var(--text-secondary)]'}>
                    {opt.icon}
                  </span>
                  <span>{opt.label}</span>
                </div>
                <div className="mt-0.5 text-[11px] text-[var(--text-muted)]">{opt.desc}</div>
              </div>
              <span
                className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border ${
                  active
                    ? 'border-transparent bg-[var(--accent-primary)] text-[var(--accent-primary-text)]'
                    : 'border-[var(--border-strong)] bg-transparent text-transparent'
                }`}
              >
                <Check className="h-3 w-3" />
              </span>
            </div>
          </button>
        );
      })}
    </div>
  );
};

export const ColorPalettePicker: React.FC<{
  palette: ColorPaletteId;
  onChange: (palette: ColorPaletteId) => void;
  roleLabel?: UserRole;
  compact?: boolean;
}> = ({palette, onChange, roleLabel, compact = false}) => {
  return (
    <div className="space-y-2.5">
      {roleLabel && !compact && (
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-secondary)]">
            <Palette className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
            <span>Warna Dasar Aplikasi</span>
          </div>
          <span className="rounded-md border border-[var(--border-strong)] bg-[var(--accent-primary-soft)] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-[var(--accent-primary)]">
            Khusus Peran {roleLabel}
          </span>
        </div>
      )}

      <div
        role="radiogroup"
        aria-label="Pilih warna dasar aplikasi"
        className={compact ? 'grid grid-cols-2 sm:grid-cols-3 gap-2' : 'grid grid-cols-2 sm:grid-cols-3 gap-2.5'}
      >
        {COLOR_PALETTE_OPTIONS.map((opt) => {
          const active = palette === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => onChange(opt.id)}
              className={`group flex items-center gap-2 rounded-2xl border p-2 text-left cursor-pointer transition-all ${
                active
                  ? 'border-[var(--accent-primary)] bg-[var(--accent-primary-soft)] shadow-sm'
                  : 'border-[var(--border)] bg-[var(--surface-muted)] hover:border-[var(--border-strong)]'
              }`}
            >
              {/* Tri-color swatch badge */}
              <span className={`relative flex shrink-0 overflow-hidden rounded-xl border border-black/15 shadow-inner ${compact ? 'h-7 w-7' : 'h-9 w-9'}`}>
                <span className="h-full w-1/2" style={{background: opt.swatchHero}} />
                <span className="flex h-full w-1/2 flex-col">
                  <span className="h-1/2 w-full" style={{background: opt.swatchPrimary}} />
                  <span className="h-1/2 w-full" style={{background: opt.swatchSecondary}} />
                </span>
                {active && (
                  <span className="absolute inset-0 flex items-center justify-center bg-black/28 text-white">
                    <Check className="h-4 w-4 drop-shadow" />
                  </span>
                )}
              </span>

              <div className="min-w-0 flex-1">
                <div className="text-xs font-bold text-[var(--text-primary)] truncate">
                  {opt.label}
                </div>
                {!compact && (
                  <div className="text-[10px] text-[var(--text-muted)] truncate">{opt.desc}</div>
                )}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
};
