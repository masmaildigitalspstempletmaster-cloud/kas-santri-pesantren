import React from 'react';
import {BottomSheet} from './MotionUI';

export interface DetailField {
  label: string;
  value: React.ReactNode;
  mono?: boolean;
  fullWidth?: boolean;
  tone?: 'default' | 'mint' | 'coral' | 'plum' | 'amber' | 'danger';
}

export interface RowDetailData {
  title: string;
  subtitle?: string;
  badge?: string;
  badgeTone?: 'default' | 'mint' | 'coral' | 'plum' | 'amber' | 'danger';
  highlightLabel?: string;
  highlightValue?: string;
  highlightTone?: 'default' | 'mint' | 'coral' | 'plum' | 'amber' | 'danger';
  fields: DetailField[];
  notes?: string;
  footer?: React.ReactNode;
}

const toneText: Record<string, string> = {
  default: 'text-[var(--text-primary)]',
  mint: 'text-[var(--accent-mint)]',
  coral: 'text-[var(--accent-primary)]',
  plum: 'text-[var(--accent-plum)]',
  amber: 'text-[var(--accent-amber)]',
  danger: 'text-[var(--accent-danger)]',
};

const toneBadge: Record<string, string> = {
  default: 'bg-[var(--surface-muted)] text-[var(--text-primary)]',
  mint: 'bg-[var(--accent-mint-soft)] text-[var(--accent-mint)]',
  coral: 'bg-[var(--accent-primary-soft)] text-[var(--accent-primary)]',
  plum: 'bg-[var(--accent-plum-soft)] text-[var(--accent-plum)]',
  amber: 'bg-[var(--accent-amber-soft)] text-[var(--accent-amber)]',
  danger: 'bg-[var(--accent-danger-soft)] text-[var(--accent-danger)]',
};

export const RowDetailModal: React.FC<{
  detail: RowDetailData | null;
  onClose: () => void;
}> = ({detail, onClose}) => (
  <BottomSheet
    open={Boolean(detail)}
    onClose={onClose}
    title={detail?.title ?? ''}
    subtitle={detail?.subtitle}
    maxWidthClass="max-w-xl"
  >
    {detail && (
      <div className="space-y-4 animate-fade-rise">
        {(detail.highlightValue || detail.badge) && (
          <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface-muted)] p-4 flex items-center justify-between gap-3">
            <div className="min-w-0">
              {detail.highlightLabel && (
                <div className="text-[11px] font-medium uppercase tracking-wide text-[var(--text-muted)]">
                  {detail.highlightLabel}
                </div>
              )}
              {detail.highlightValue && (
                <div
                  className={`mt-0.5 font-mono text-xl font-bold tabular-nums ${
                    toneText[detail.highlightTone ?? 'default']
                  }`}
                >
                  {detail.highlightValue}
                </div>
              )}
            </div>
            {detail.badge && (
              <span
                className={`rounded-full px-3 py-1 text-xs font-semibold capitalize shrink-0 ${
                  toneBadge[detail.badgeTone ?? 'default']
                }`}
              >
                {detail.badge}
              </span>
            )}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
          {detail.fields.map((f, idx) => (
            <div
              key={idx}
              className={`rounded-xl border border-[var(--border)] bg-[var(--surface-solid)] px-3.5 py-2.5 ${
                f.fullWidth ? 'sm:col-span-2' : ''
              }`}
            >
              <div className="text-[11px] text-[var(--text-muted)]">{f.label}</div>
              <div
                className={`mt-0.5 font-semibold break-words ${
                  f.mono ? 'font-mono tabular-nums' : ''
                } ${toneText[f.tone ?? 'default']}`}
              >
                {f.value || '-'}
              </div>
            </div>
          ))}
        </div>

        {detail.notes && (
          <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] p-3.5 text-xs">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
              Catatan / Keterangan
            </div>
            <p className="mt-1 text-[var(--text-secondary)] leading-relaxed">{detail.notes}</p>
          </div>
        )}

        {detail.footer && <div className="pt-2 flex flex-wrap justify-end gap-2">{detail.footer}</div>}
      </div>
    )}
  </BottomSheet>
);
