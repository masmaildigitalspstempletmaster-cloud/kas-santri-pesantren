import React, {useMemo} from 'react';
import {
  AlertTriangle,
  CalendarClock,
  Check,
  CheckCircle2,
  Sparkles,
} from 'lucide-react';
import type {
  AppStateSnapshot,
  Bill,
  MonthlyBillingRule,
  Student,
} from '../types';
import {formatIDR, getBillRemaining, matchesStudentTarget} from '../lib/format';
import {
  buildUpcomingMonthlyPeriods,
  computeMonthlyConcessionDiscount,
  formatIndonesianMonth,
  getEffectiveMonthlyAmountForMonth,
  isPeriodCoveredByAutoPublish,
} from '../lib/automationHelpers';
import {PRA_TERBIT_DISCLAIMER} from '../lib/paymentHelpers';

export interface MultiMonthEntry {
  key: string; // `${ruleId}__${ym}`
  rule: MonthlyBillingRule;
  periodMonth: string;
  existingBill?: Bill;
  baseAmount: number;
  discountAmount: number;
  payableAmount: number;
  status: 'lunas' | 'terbit' | 'otomatis' | 'estimasi';
}

interface MultiMonthPaymentPanelProps {
  state: AppStateSnapshot;
  student: Student | undefined;
  startMonth: string;
  selectedKeys: Record<string, boolean>;
  onChangeKeys: (next: Record<string, boolean>) => void;
  onClearWarning: () => void;
}

export function buildMultiMonthEntries(params: {
  state: AppStateSnapshot;
  student: Student | undefined;
  startMonth: string;
  monthsCount?: number;
}): {rule: MonthlyBillingRule; entries: MultiMonthEntry[]}[] {
  const {state, student, startMonth, monthsCount = 12} = params;
  if (!student || student.status !== 'aktif') return [];
  const periods = buildUpcomingMonthlyPeriods(startMonth, monthsCount);
  const activeRules = state.monthlyRules.filter(
    (r) => r.isActive && matchesStudentTarget(r.targetAll, r.targetClassIds, r.targetRoomIds, student)
  );

  return activeRules.map((rule) => {
    const entries: MultiMonthEntry[] = periods.map((ym) => {
      const existingBill = state.bills.find(
        (b) =>
          b.studentId === student.id &&
          b.category === 'bulanan' &&
          b.monthlyRuleId === rule.id &&
          b.periodMonth === ym &&
          b.status !== 'batal'
      );

      if (existingBill) {
        const remaining = getBillRemaining(existingBill);
        const net = Math.max(existingBill.latestAmount - existingBill.concessionAmount, 0);
        return {
          key: `${rule.id}__${ym}`,
          rule,
          periodMonth: ym,
          existingBill,
          baseAmount: existingBill.latestAmount,
          discountAmount: existingBill.concessionAmount,
          payableAmount: remaining,
          status: remaining <= 0 && net >= 0 ? 'lunas' : 'terbit',
        };
      }

      const baseAmount = getEffectiveMonthlyAmountForMonth(rule, ym);
      const discountAmount = computeMonthlyConcessionDiscount({
        concessions: state.concessions,
        monthlyRuleId: rule.id,
        studentId: student.id,
        baseAmount,
        periodMonth: ym,
      });
      const payableAmount = Math.max(baseAmount - discountAmount, 0);
      const coveredByAuto = isPeriodCoveredByAutoPublish(rule, ym);

      return {
        key: `${rule.id}__${ym}`,
        rule,
        periodMonth: ym,
        baseAmount,
        discountAmount,
        payableAmount,
        status: coveredByAuto ? 'otomatis' : 'estimasi',
      };
    });
    return {rule, entries};
  });
}

export const MultiMonthPaymentPanel: React.FC<MultiMonthPaymentPanelProps> = ({
  state,
  student,
  startMonth,
  selectedKeys,
  onChangeKeys,
  onClearWarning,
}) => {
  const groups = useMemo(
    () => buildMultiMonthEntries({state, student, startMonth, monthsCount: 12}),
    [state, student, startMonth]
  );

  const selectedEntries = useMemo(() => {
    const list: MultiMonthEntry[] = [];
    for (const g of groups) {
      for (const e of g.entries) {
        if (selectedKeys[e.key] && e.status !== 'lunas' && e.payableAmount > 0) {
          list.push(e);
        }
      }
    }
    return list;
  }, [groups, selectedKeys]);

  const hasSelectedEstimate = selectedEntries.some((e) => e.status === 'estimasi');

  const toggleOne = (entry: MultiMonthEntry) => {
    if (entry.status === 'lunas' || entry.payableAmount <= 0) return;
    onClearWarning();
    onChangeKeys({
      ...selectedKeys,
      [entry.key]: !selectedKeys[entry.key],
    });
  };

  const applyQuickRangeForRule = (entries: MultiMonthEntry[], count: number) => {
    onClearWarning();
    const next = {...selectedKeys};
    for (const e of entries) delete next[e.key];
    let picked = 0;
    for (const e of entries) {
      if (e.status === 'lunas' || e.payableAmount <= 0) continue;
      if (picked < count) {
        next[e.key] = true;
        picked += 1;
      }
    }
    onChangeKeys(next);
  };

  const clearRule = (entries: MultiMonthEntry[]) => {
    const next = {...selectedKeys};
    for (const e of entries) delete next[e.key];
    onChangeKeys(next);
  };

  if (!student) {
    return (
      <p className="py-6 text-center text-xs text-[var(--text-muted)]">
        Pilih santri terlebih dahulu untuk mencatat pembayaran bulanan banyak.
      </p>
    );
  }

  if (student.status !== 'aktif') {
    return (
      <div className="rounded-2xl border border-[var(--accent-amber)]/35 bg-[var(--accent-amber-soft)] p-4 text-xs text-[var(--text-primary)]">
        Santri berstatus <strong className="uppercase">{student.status}</strong>. Gunakan tab <strong>Pembayaran Satuan</strong> untuk melunasi sisa tunggakan lama.
      </div>
    );
  }

  if (groups.length === 0) {
    return (
      <p className="py-6 text-center text-xs text-[var(--text-muted)]">
        Belum ada aturan tagihan bulanan aktif yang menyasar santri ini.
      </p>
    );
  }

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-muted)]/70 p-3 text-[11px] text-[var(--text-secondary)] flex flex-wrap items-center gap-x-4 gap-y-1.5">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-[var(--accent-primary)]" />
          <strong>Sudah Terbit</strong> (Resmi)
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-[var(--accent-mint)]" />
          <strong>Terjadwal Otomatis</strong> (Terkunci / Sah)
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-[var(--accent-amber)]" />
          <strong>Estimasi</strong> (Di luar otomatisasi)
        </span>
      </div>

      {hasSelectedEstimate && (
        <div className="rounded-xl border border-[var(--accent-amber)]/35 bg-[var(--accent-amber-soft)] p-3 text-[11px] leading-relaxed text-[var(--text-primary)] flex items-start gap-2">
          <AlertTriangle className="h-4 w-4 shrink-0 text-[var(--accent-amber)] mt-0.5" />
          <span>{PRA_TERBIT_DISCLAIMER}</span>
        </div>
      )}

      {groups.map(({rule, entries}) => {
        const pickedCount = entries.filter((e) => selectedKeys[e.key] && e.status !== 'lunas').length;
        const pickedSubtotal = entries.reduce(
          (sum, e) => (selectedKeys[e.key] && e.status !== 'lunas' ? sum + e.payableAmount : sum),
          0
        );

        return (
          <div
            key={rule.id}
            className="rounded-2xl border border-[var(--border)] bg-[var(--surface-muted)]/40 p-3.5 sm:p-4 space-y-3"
          >
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <div className="min-w-0">
                <div className="text-sm font-bold text-[var(--text-primary)] flex flex-wrap items-center gap-2">
                  <span>{rule.name}</span>
                  <span className="font-mono text-xs text-[var(--accent-primary)]">
                    {formatIDR(rule.amount)}/bln
                  </span>
                </div>
                {pickedCount > 0 && (
                  <p className="text-[11px] text-[var(--accent-mint)] font-medium mt-0.5">
                    {pickedCount} bulan dipilih · Subtotal {formatIDR(pickedSubtotal)}
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {[3, 6, 12].map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => applyQuickRangeForRule(entries, n)}
                    className="rounded-full border border-[var(--border-strong)] bg-[var(--surface)] px-2.5 py-1 text-[11px] font-semibold text-[var(--text-secondary)] hover:border-[var(--accent-primary)] hover:text-[var(--accent-primary)] cursor-pointer transition-colors"
                  >
                    {n} Bln
                  </button>
                ))}
                {pickedCount > 0 && (
                  <button
                    type="button"
                    onClick={() => clearRule(entries)}
                    className="rounded-full px-2.5 py-1 text-[11px] font-medium text-[var(--accent-danger)] hover:bg-[var(--accent-danger-soft)] cursor-pointer transition-colors"
                  >
                    Reset
                  </button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
              {entries.map((e) => {
                const isSelected = Boolean(selectedKeys[e.key]) && e.status !== 'lunas';
                const isPaid = e.status === 'lunas';
                const monthLabel = formatIndonesianMonth(e.periodMonth).replace(/^(\w+)\s+(\d{4})$/, (_, m: string, y: string) => `${m.slice(0, 3)} ${y}`);

                return (
                  <button
                    key={e.key}
                    type="button"
                    disabled={isPaid}
                    onClick={() => toggleOne(e)}
                    aria-pressed={isSelected}
                    className={`rounded-xl border p-2.5 text-left transition-all flex flex-col justify-between gap-1.5 ${
                      isPaid
                        ? 'border-[var(--border)] bg-[var(--surface)]/50 opacity-60 cursor-not-allowed'
                        : isSelected
                        ? 'border-[var(--accent-primary)] bg-[var(--accent-primary-soft)] shadow-sm cursor-pointer ring-1 ring-[var(--accent-primary)]/40'
                        : e.status === 'estimasi'
                        ? 'border-dashed border-[var(--accent-amber)]/50 bg-[var(--surface)] hover:border-[var(--accent-amber)] cursor-pointer'
                        : e.status === 'otomatis'
                        ? 'border-[var(--accent-mint)]/40 bg-[var(--surface)] hover:border-[var(--accent-mint)] cursor-pointer'
                        : 'border-[var(--border)] bg-[var(--surface)] hover:border-[var(--accent-primary)] cursor-pointer'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-[11px] font-bold text-[var(--text-primary)]">{monthLabel}</span>
                      {isPaid ? (
                        <CheckCircle2 className="h-3.5 w-3.5 text-[var(--accent-mint)] shrink-0" />
                      ) : isSelected ? (
                        <span className="flex h-4 w-4 items-center justify-center rounded-full bg-[var(--accent-primary)] text-white shrink-0">
                          <Check className="h-2.5 w-2.5" />
                        </span>
                      ) : null}
                    </div>

                    <div className="font-mono text-[11px] font-semibold text-[var(--text-primary)] tabular-nums">
                      {isPaid ? 'Lunas' : formatIDR(e.payableAmount)}
                    </div>

                    <div className="flex items-center gap-1 flex-wrap">
                      {isPaid ? (
                        <span className="text-[9px] font-semibold text-[var(--accent-mint)]">Sudah Lunas</span>
                      ) : e.status === 'terbit' ? (
                        <span className="text-[9px] font-bold text-[var(--accent-primary)]">Sudah Terbit</span>
                      ) : e.status === 'otomatis' ? (
                        <span className="inline-flex items-center gap-0.5 text-[9px] font-bold text-[var(--accent-mint)]">
                          <CalendarClock className="h-2.5 w-2.5" /> Otomatis (Sah)
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-0.5 text-[9px] font-bold text-[var(--accent-amber)]">
                          <Sparkles className="h-2.5 w-2.5" /> Estimasi
                        </span>
                      )}
                      {!isPaid && e.discountAmount > 0 && (
                        <span className="text-[9px] font-mono text-[var(--accent-mint)]">
                          -{formatIDR(e.discountAmount)}
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
};
