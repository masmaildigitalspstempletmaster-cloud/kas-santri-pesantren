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
      <div className="space-y-5 animate-fade-rise">
        {(detail.highlightValue || detail.badge) && (
          <div className="rounded-2xl bg-[var(--surface-muted)] p-4 flex items-center justify-between gap-3">
            <div className="min-w-0">
              {detail.highlightLabel && (
                <div className="text-[11px] font-medium text-[var(--text-muted)]">
                  {detail.highlightLabel}
                </div>
              )}
              {detail.highlightValue && (
                <div
                  className={`mt-0.5 font-mono text-xl font-bold tabular-nums tracking-tight ${
                    toneText[detail.highlightTone ?? 'default']
                  }`}
                >
                  {detail.highlightValue}
                </div>
              )}
            </div>
            {detail.badge && (
              <span
                className={`rounded-lg px-2.5 py-1 text-xs font-semibold capitalize shrink-0 ${
                  toneBadge[detail.badgeTone ?? 'default']
                }`}
              >
                {detail.badge}
              </span>
            )}
          </div>
        )}

        <dl className="grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 border-y border-[var(--border)] text-xs">
          {detail.fields.map((f, idx) => (
            <div
              key={idx}
              className={`py-3 sm:px-1 sm:border-b sm:border-[var(--border)] last:border-b-0 ${
                f.fullWidth ? 'sm:col-span-2' : ''
              }`}
            >
              <dt className="text-[11px] text-[var(--text-muted)]">{f.label}</dt>
              <dd
                className={`mt-0.5 font-semibold break-words ${
                  f.mono ? 'font-mono tabular-nums' : ''
                } ${toneText[f.tone ?? 'default']}`}
              >
                {f.value || '—'}
              </dd>
            </div>
          ))}
        </dl>

        {detail.notes && (
          <div className="space-y-1 text-xs">
            <div className="text-[11px] font-semibold text-[var(--text-muted)]">
              Catatan
            </div>
            <p className="text-[var(--text-secondary)] leading-relaxed">{detail.notes}</p>
          </div>
        )}

        {detail.footer && <div className="pt-1 flex flex-wrap justify-end gap-2">{detail.footer}</div>}
      </div>
    )}
  </BottomSheet>
);
