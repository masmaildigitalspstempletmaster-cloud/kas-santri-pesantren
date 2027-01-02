import React from 'react';
import {Rows3, Type} from 'lucide-react';
import type {DensityMode, TextScaleMode, UiPreferences} from '../lib/uiPreferences';

const TEXT_SCALE_OPTIONS: {id: TextScaleMode; label: string; sample: string}[] = [
  {id: 'compact', label: 'Kecil', sample: 'Aa'},
  {id: 'normal', label: 'Normal', sample: 'Aa'},
  {id: 'large', label: 'Besar', sample: 'Aa'},
];

const DENSITY_OPTIONS: {id: DensityMode; label: string; desc: string}[] = [
  {id: 'comfortable', label: 'Nyaman', desc: 'Jarak lega'},
  {id: 'compact', label: 'Ringkas', desc: 'Baris lebih padat'},
];

export const ComfortPreferencesPicker: React.FC<{
  prefs: UiPreferences;
  onChange: (next: UiPreferences) => void;
  compact?: boolean;
}> = ({prefs, onChange, compact = false}) => {
  return (
    <div className={compact ? 'space-y-2.5' : 'grid grid-cols-1 sm:grid-cols-2 gap-4'}>
      {/* Ukuran Teks */}
      <div className="space-y-1.5">
        <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[var(--text-secondary)]">
          <Type className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
          <span>Ukuran Teks</span>
        </div>
        <div className="grid grid-cols-3 gap-1.5" role="radiogroup" aria-label="Pilih ukuran teks">
          {TEXT_SCALE_OPTIONS.map((opt) => {
            const active = prefs.textScale === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => onChange({...prefs, textScale: opt.id})}
                className={`flex flex-col items-center justify-center rounded-xl border px-2 py-2 cursor-pointer transition-all ${
                  active
                    ? 'border-[var(--accent-primary)] bg-[var(--accent-primary-soft)] text-[var(--accent-primary)] font-bold shadow-sm'
                    : 'border-[var(--border)] bg-[var(--surface-solid)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]'
                }`}
              >
                <span
                  className={
                    opt.id === 'compact'
                      ? 'text-[11px] font-bold leading-none'
                      : opt.id === 'large'
                        ? 'text-[16px] font-bold leading-none'
                        : 'text-[13.5px] font-bold leading-none'
                  }
                >
                  {opt.sample}
                </span>
                <span className="mt-1 text-[10px] leading-none">{opt.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Kepadatan Tampilan */}
      <div className="space-y-1.5">
        <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[var(--text-secondary)]">
          <Rows3 className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
          <span>Kepadatan Baris</span>
        </div>
        <div className="grid grid-cols-2 gap-1.5" role="radiogroup" aria-label="Pilih kepadatan tampilan">
          {DENSITY_OPTIONS.map((opt) => {
            const active = prefs.density === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => onChange({...prefs, density: opt.id})}
                className={`flex flex-col items-center justify-center rounded-xl border px-2 py-2 cursor-pointer transition-all ${
                  active
                    ? 'border-[var(--accent-primary)] bg-[var(--accent-primary-soft)] text-[var(--accent-primary)] font-bold shadow-sm'
                    : 'border-[var(--border)] bg-[var(--surface-solid)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]'
                }`}
              >
                <span className="text-[11.5px] font-semibold leading-tight">{opt.label}</span>
                {!compact && (
                  <span className="mt-0.5 text-[9.5px] text-[var(--text-muted)] leading-none">{opt.desc}</span>
                )}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
