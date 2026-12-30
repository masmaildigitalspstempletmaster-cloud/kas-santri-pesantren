import React from 'react';
import {Check, Contrast, Moon, Sun} from 'lucide-react';
import type {AmbienceMode} from '../types';

interface OptionDef {
  id: AmbienceMode;
  label: string;
  desc: string;
  icon: React.ReactNode;
  previewBg: string;
  previewSidebar: string;
  previewCard: string;
  previewAccent: string;
  previewText: string;
}

const AMBIENCE_OPTIONS: OptionDef[] = [
  {
    id: 'light',
    label: 'Mode Terang',
    desc: 'Cerah dan bersih untuk ruang terang',
    icon: <Sun className="h-4 w-4" />,
    previewBg: '#FAF3EE',
    previewSidebar: '#FFFFFF',
    previewCard: '#FFFFFF',
    previewAccent: '#E86F5A',
    previewText: '#2B1329',
  },
  {
    id: 'dim',
    label: 'Mode Redup',
    desc: 'Lembut di mata untuk pemakaian lama',
    icon: <Contrast className="h-4 w-4" />,
    previewBg: '#221E26',
    previewSidebar: '#1E1A23',
    previewCard: '#2E2834',
    previewAccent: '#F28570',
    previewText: '#F2ECF5',
  },
  {
    id: 'dark',
    label: 'Mode Gelap',
    desc: 'Kontras tajam di ruangan redup',
    icon: <Moon className="h-4 w-4" />,
    previewBg: '#150914',
    previewSidebar: '#1A0B18',
    previewCard: '#281125',
    previewAccent: '#F27B66',
    previewText: '#FDF4F9',
  },
];

export const AppearanceAmbiencePicker: React.FC<{
  mode: AmbienceMode;
  onChange: (mode: AmbienceMode) => void;
  compact?: boolean;
}> = ({mode, onChange, compact = false}) => {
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
              style={{background: opt.previewBg}}
            >
              <div
                className="w-6 rounded-md p-1 flex flex-col gap-1 shrink-0"
                style={{background: opt.previewSidebar}}
              >
                <span className="h-1.5 w-full rounded-full" style={{background: opt.previewAccent}} />
                <span className="h-1 w-3/4 rounded-full opacity-40" style={{background: opt.previewText}} />
                <span className="h-1 w-3/4 rounded-full opacity-30" style={{background: opt.previewText}} />
                <span className="h-1 w-3/4 rounded-full opacity-30" style={{background: opt.previewText}} />
              </div>
              <div className="flex-1 flex flex-col gap-1.5">
                <div
                  className="h-5 rounded-md px-1.5 flex items-center justify-between"
                  style={{background: opt.previewCard}}
                >
                  <span className="h-1.5 w-10 rounded-full opacity-65" style={{background: opt.previewText}} />
                  <span className="h-2.5 w-2.5 rounded-full" style={{background: opt.previewAccent}} />
                </div>
                <div className="flex-1 grid grid-cols-2 gap-1.5">
                  <div className="rounded-md" style={{background: opt.previewCard}} />
                  <div className="rounded-md flex items-end p-1 gap-0.5" style={{background: opt.previewCard}}>
                    <span className="h-2 flex-1 rounded-sm opacity-45" style={{background: opt.previewAccent}} />
                    <span className="h-3.5 flex-1 rounded-sm opacity-75" style={{background: opt.previewAccent}} />
                    <span className="h-5 flex-1 rounded-sm" style={{background: '#46DF8B'}} />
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
