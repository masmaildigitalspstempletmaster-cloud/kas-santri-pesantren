import React, {useState} from 'react';
import {Info} from 'lucide-react';
import type {Bill} from '../types';
import {getBillDisplayStatus} from '../lib/billingRules';

interface BillStatusBadgeProps {
  bill: Pick<Bill, 'latestAmount' | 'concessionAmount' | 'paidAmount' | 'status' | 'dueDate'>;
  todayISO?: string;
  compact?: boolean;
}

const TONE_CLASS: Record<string, string> = {
  mint: 'bg-[var(--accent-mint-soft)] text-[var(--accent-mint)]',
  amber: 'bg-[var(--accent-amber-soft)] text-[var(--accent-amber)]',
  danger: 'bg-[var(--accent-danger-soft)] text-[var(--accent-danger)]',
  plum: 'bg-[var(--accent-plum-soft)] text-[var(--accent-plum)]',
  default: 'bg-[var(--surface-muted)] text-[var(--text-muted)]',
};

/**
 * Badge status tagihan yang konsisten di seluruh halaman:
 * - "Dibebaskan" dibedakan jelas dari "Lunas" (kas masuk)
 * - "Dipotong Sebagian" muncul otomatis bila ada potongan parsial
 */
export const BillStatusBadge: React.FC<BillStatusBadgeProps> = ({bill, todayISO, compact = false}) => {
  const info = getBillDisplayStatus(bill, todayISO);
  const padClass = compact ? 'px-1.5 py-0.5 text-[9.5px]' : 'px-2 py-0.5 text-[10px]';
  return (
    <span className="inline-flex flex-wrap items-center justify-end gap-1">
      <span className={`shrink-0 rounded-full font-bold leading-none whitespace-nowrap ${padClass} ${TONE_CLASS[info.tone]}`}>
        {info.label}
      </span>
      {info.isPartiallyDiscounted && info.key !== 'dipotong_sebagian' && (
        <span className={`shrink-0 rounded-full font-bold leading-none whitespace-nowrap ${padClass} ${TONE_CLASS.plum}`}>
          Dipotong Sebagian
        </span>
      )}
    </span>
  );
};

interface CompactInfoNoteProps {
  summary: string;
  detail: string;
  className?: string;
}

/**
 * Ringkasan 1 baris dengan ikon info (i) yang dapat dibuka saat dibutuhkan,
 * agar formulir tidak penuh teks panjang terutama di layar HP.
 */
export const CompactInfoNote: React.FC<CompactInfoNoteProps> = ({summary, detail, className = ''}) => {
  const [open, setOpen] = useState(false);
  return (
    <div className={`rounded-xl border border-[var(--border)] bg-[var(--surface-muted)]/55 px-3 py-2 text-[11px] text-[var(--text-secondary)] ${className}`}>
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-start gap-2 min-w-0 leading-snug">
          <Info className="h-3.5 w-3.5 text-[var(--accent-plum)] shrink-0 mt-0.5" />
          <span>{summary}</span>
        </div>
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="shrink-0 text-[10.5px] font-semibold text-[var(--accent-primary)] hover:underline cursor-pointer"
          aria-expanded={open}
        >
          {open ? 'Tutup' : 'Detail'}
        </button>
      </div>
      {open && (
        <p className="mt-1.5 pl-5 text-[10.5px] text-[var(--text-muted)] leading-relaxed border-t border-[var(--border)]/60 pt-1.5">
          {detail}
        </p>
      )}
    </div>
  );
};
