import React, {useEffect, useMemo, useState} from 'react';
import {AlertTriangle, Lock, ShieldAlert} from 'lucide-react';
import type {AppStateSnapshot, BillCatalogItem, MonthlyBillingRule} from '../types';
import {formatIDR} from '../lib/format';
import {
  computeMonthlyConcessionDiscount,
  formatIndonesianMonth,
  getCatalogNominalChangePolicy,
  getMonthlyNominalChangePolicy,
  isBillEstimateStatus,
} from '../lib/automationHelpers';
import {BottomSheet, MagneticButton, SegmentedControl} from './MotionUI';
import {Field} from './StudentsModule';

export interface MonthlyNominalSubmitPayload {
  rule: MonthlyBillingRule;
  newAmount: number;
  effectiveFromMonth: string;
  notes: string;
  scheduleAsPending: boolean;
  affectedBillCount: number;
  excessToDeposit: number;
  shortfallAdded: number;
  effectiveReferenceLabel: string;
}

export interface CatalogNominalSubmitPayload {
  catalog: BillCatalogItem;
  newAmount: number;
  notes: string;
  effectiveReferenceLabel: string;
}

interface NominalChangeModalProps {
  open: boolean;
  onClose: () => void;
  state: AppStateSnapshot;
  todayISO: string;
  onSubmitMonthly: (payload: MonthlyNominalSubmitPayload) => boolean;
  onSubmitCatalog: (payload: CatalogNominalSubmitPayload) => boolean;
  onOpenEmergency: (target: {
    type: 'monthly_rule' | 'bill_catalog';
    id: string;
    name: string;
    currentAmount: number;
  }) => void;
}

export const NominalChangeModal: React.FC<NominalChangeModalProps> = ({
  open,
  onClose,
  state,
  todayISO,
  onSubmitMonthly,
  onSubmitCatalog,
  onOpenEmergency,
}) => {
  const [kind, setKind] = useState<'bulanan' | 'nonbulanan'>('bulanan');
  const [ruleId, setRuleId] = useState(state.monthlyRules[0]?.id ?? '');
  const [catId, setCatId] = useState(state.catalog.find((c) => c.isActive)?.id ?? state.catalog[0]?.id ?? '');
  const [newAmt, setNewAmt] = useState('');
  const [effFrom, setEffFrom] = useState(todayISO.slice(0, 7));
  const [notes, setNotes] = useState('');
  const [confirmChecked, setConfirmChecked] = useState(false);
  const [formError, setFormError] = useState('');

  const selectedRule = useMemo(
    () => state.monthlyRules.find((r) => r.id === ruleId) ?? state.monthlyRules[0] ?? null,
    [state.monthlyRules, ruleId]
  );

  const selectedCatalog = useMemo(
    () => state.catalog.find((c) => c.id === catId) ?? state.catalog[0] ?? null,
    [state.catalog, catId]
  );

  const monthlyPolicy = useMemo(
    () =>
      selectedRule
        ? getMonthlyNominalChangePolicy({rule: selectedRule, bills: state.bills, todayISO})
        : null,
    [selectedRule, state.bills, todayISO]
  );

  const catalogPolicy = useMemo(
    () =>
      selectedCatalog
        ? getCatalogNominalChangePolicy({catalog: selectedCatalog, bills: state.bills, todayISO})
        : null,
    [selectedCatalog, state.bills, todayISO]
  );

  useEffect(() => {
    if (!open) return;
    setFormError('');
    setConfirmChecked(false);
    setNotes('');
    if (kind === 'bulanan' && selectedRule && monthlyPolicy) {
      setRuleId(selectedRule.id);
      setEffFrom(monthlyPolicy.minEffectiveMonth);
      setNewAmt(String(selectedRule.pendingAmount ?? selectedRule.amount));
    } else if (kind === 'nonbulanan' && selectedCatalog) {
      setCatId(selectedCatalog.id);
      setNewAmt(String(selectedCatalog.defaultAmount));
    }
  }, [open, kind, selectedRule?.id, selectedCatalog?.id]);

  // Sinkronkan bulan efektif minimum saat ganti aturan bulanan
  useEffect(() => {
    if (open && kind === 'bulanan' && monthlyPolicy && effFrom < monthlyPolicy.minEffectiveMonth) {
      setEffFrom(monthlyPolicy.minEffectiveMonth);
    }
  }, [open, kind, monthlyPolicy, effFrom]);

  const numericNewAmt = Number(newAmt) || 0;
  const oldAmt = kind === 'bulanan' ? selectedRule?.amount ?? 0 : selectedCatalog?.defaultAmount ?? 0;

  // Pratinjau dampak tagihan bulanan: HANYA tagihan estimasi atau >= effFrom yang belum terbit resmi
  const monthlyPreview = useMemo(() => {
    if (kind !== 'bulanan' || !selectedRule) {
      return {count: 0, excessToDeposit: 0, shortfallAdded: 0};
    }
    const affected = state.bills.filter((b) => {
      if (b.category !== 'bulanan' || b.monthlyRuleId !== selectedRule.id || b.status === 'batal') return false;
      const period = b.periodMonth ?? '';
      if (period < effFrom) return false;
      const isEst = isBillEstimateStatus(b, state.monthlyRules);
      // Tagihan yang masih estimasi atau belum resmi pada periode efektif ke depan ikut disesuaikan
      return isEst || period >= (monthlyPolicy?.minEffectiveMonth ?? effFrom);
    });
    let excess = 0;
    let shortfall = 0;
    for (const b of affected) {
      const period = b.periodMonth ?? effFrom;
      const disc = computeMonthlyConcessionDiscount({
        concessions: state.concessions,
        monthlyRuleId: selectedRule.id,
        studentId: b.studentId,
        baseAmount: numericNewAmt,
        periodMonth: period,
      });
      const newNet = Math.max(numericNewAmt - disc, 0);
      if (b.paidAmount > newNet) {
        excess += b.paidAmount - newNet;
      } else if (numericNewAmt > b.latestAmount) {
        shortfall += newNet - Math.max(b.latestAmount - b.concessionAmount, 0);
      }
    }
    return {count: affected.length, excessToDeposit: excess, shortfallAdded: shortfall};
  }, [kind, selectedRule, state.bills, state.concessions, state.monthlyRules, effFrom, numericNewAmt, monthlyPolicy]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');

    if (kind === 'bulanan') {
      if (!selectedRule || !monthlyPolicy) {
        setFormError('Pilih aturan tagihan bulanan terlebih dahulu.');
        return;
      }
      if (numericNewAmt <= 0) {
        setFormError('Nominal baru harus lebih dari Rp 0.');
        return;
      }
      if (numericNewAmt === selectedRule.amount && !selectedRule.pendingAmount) {
        setFormError('Nominal baru harus lebih tinggi atau lebih rendah dari nominal lama.');
        return;
      }
      if (effFrom < monthlyPolicy.minEffectiveMonth) {
        setFormError(
          `Bulan efektif minimal ${formatIndonesianMonth(monthlyPolicy.minEffectiveMonth)} (tidak boleh mengubah tagihan yang sudah resmi diterbitkan / terkunci otomatisasi).`
        );
        return;
      }
      if (!notes.trim()) {
        setFormError('Kolom Catatan Perubahan wajib diisi dengan alasan yang jelas.');
        return;
      }
      if (!confirmChecked) {
        setFormError('Centang konfirmasi batas berlaku perubahan nominal terlebih dahulu.');
        return;
      }
      const ok = onSubmitMonthly({
        rule: selectedRule,
        newAmount: numericNewAmt,
        effectiveFromMonth: effFrom,
        notes: notes.trim(),
        scheduleAsPending: monthlyPolicy.isAutoLockedNow,
        affectedBillCount: monthlyPreview.count,
        excessToDeposit: monthlyPreview.excessToDeposit,
        shortfallAdded: monthlyPreview.shortfallAdded,
        effectiveReferenceLabel: monthlyPolicy.effectiveReferenceLabel,
      });
      if (ok) onClose();
      return;
    }

    // Nonbulanan (A.5 + Konfirmasi #5)
    if (!selectedCatalog || !catalogPolicy) {
      setFormError('Pilih katalog tagihan nonbulanan terlebih dahulu.');
      return;
    }
    if (catalogPolicy.blockedByAutoSchedule) {
      setFormError(catalogPolicy.blockReason || 'Nominal katalog terkunci hingga jadwal otomatis selesai.');
      return;
    }
    if (numericNewAmt <= 0) {
      setFormError('Nominal baru harus lebih dari Rp 0.');
      return;
    }
    if (numericNewAmt === selectedCatalog.defaultAmount) {
      setFormError('Nominal baru harus lebih tinggi atau lebih rendah dari nominal lama.');
      return;
    }
    if (!notes.trim()) {
      setFormError('Kolom Catatan Perubahan wajib diisi dengan alasan yang jelas.');
      return;
    }
    if (!confirmChecked) {
      setFormError('Centang konfirmasi batas berlaku perubahan nominal terlebih dahulu.');
      return;
    }
    const ok = onSubmitCatalog({
      catalog: selectedCatalog,
      newAmount: numericNewAmt,
      notes: notes.trim(),
      effectiveReferenceLabel: catalogPolicy.effectiveReferenceLabel,
    });
    if (ok) onClose();
  };

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title="Ubah Nominal Tagihan"
      subtitle="Hanya berlaku untuk tagihan yang belum terbit resmi dan transaksi estimasi sementara"
      maxWidthClass="max-w-2xl"
    >
      <form onSubmit={handleSubmit} noValidate className="space-y-4 text-xs">
        <SegmentedControl
          ariaLabel="Pilih jenis tagihan yang diubah nominalnya"
          size="sm"
          value={kind}
          onChange={(v) => {
            setKind(v);
            setFormError('');
            setConfirmChecked(false);
          }}
          options={[
            {id: 'bulanan', label: 'Tagihan Bulanan'},
            {id: 'nonbulanan', label: 'Katalog Nonbulanan'},
          ]}
        />

        <div className="min-h-[410px] sm:min-h-[380px] flex flex-col justify-between gap-4">
        <div className="space-y-4">
        {formError && (
          <div className="rounded-xl bg-[var(--accent-danger-soft)] px-3.5 py-2.5 text-xs font-medium text-[var(--accent-danger)] flex items-start gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{formError}</span>
          </div>
        )}

        {kind === 'bulanan' ? (
          selectedRule && monthlyPolicy ? (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Field label="Aturan Tagihan Bulanan *">
                  <select
                    value={ruleId}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      setRuleId(nextId);
                      const nextRule = state.monthlyRules.find((r) => r.id === nextId);
                      if (nextRule) {
                        setNewAmt(String(nextRule.pendingAmount ?? nextRule.amount));
                      }
                      setConfirmChecked(false);
                      setFormError('');
                    }}
                    className="input-pill"
                  >
                    {state.monthlyRules.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name} ({formatIDR(r.amount)})
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Berlaku Mulai Bulan *">
                  <input
                    type="month"
                    min={monthlyPolicy.minEffectiveMonth}
                    value={effFrom}
                    onChange={(e) => setEffFrom(e.target.value)}
                    className="input-pill font-mono"
                    required
                  />
                </Field>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Field label="Nominal Saat Ini (Terkunci)">
                  <input
                    type="text"
                    readOnly
                    value={formatIDR(selectedRule.amount)}
                    className="input-pill font-mono opacity-75 cursor-not-allowed"
                  />
                </Field>
                <Field label="Nominal Baru (IDR) *">
                  <input
                    type="number"
                    min={1}
                    value={newAmt}
                    onChange={(e) => setNewAmt(e.target.value)}
                    placeholder="Berbeda dari nominal lama"
                    className="input-pill font-mono"
                    required
                  />
                </Field>
              </div>

              {monthlyPolicy.isAutoLockedNow && (
                <div className="rounded-2xl border border-[var(--accent-primary)]/35 bg-[var(--accent-primary-soft)]/50 p-3.5 space-y-2.5">
                  <div className="flex items-start gap-2 text-[var(--text-primary)] leading-relaxed">
                    <Lock className="h-4 w-4 shrink-0 text-[var(--accent-primary)] mt-0.5" />
                    <span>
                      Aturan ini sedang terkunci otomatisasi hingga <strong>{formatIndonesianMonth(selectedRule.autoPublishUntilMonth ?? todayISO.slice(0, 7))}</strong>. Sesuai aturan baru, Anda dapat langsung menjadwalkan nominal baru untuk <strong>mulai {formatIndonesianMonth(monthlyPolicy.minEffectiveMonth)}</strong> tanpa persetujuan tambahan — tagihan selama masa otomatisasi tetap memakai nominal lama ({formatIDR(selectedRule.amount)}).
                    </span>
                  </div>
                  <div className="flex justify-end">
                    <MagneticButton
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        onClose();
                        onOpenEmergency({
                          type: 'monthly_rule',
                          id: selectedRule.id,
                          name: selectedRule.name,
                          currentAmount: selectedRule.amount,
                        });
                      }}
                    >
                      <ShieldAlert className="h-3.5 w-3.5" /> Koreksi Darurat Dalam Masa Otomatisasi
                    </MagneticButton>
                  </div>
                </div>
              )}

              <Field label="Catatan Perubahan (Wajib Diisi) *">
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Tuliskan alasan perubahan nominal secara jelas..."
                  className="w-full rounded-2xl border border-[var(--border)] bg-[var(--surface-muted)] p-3 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-primary)]"
                  required
                />
              </Field>

              <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface-muted)] p-3.5 grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <div className="text-[var(--text-muted)]">Perubahan Tarif</div>
                  <div className="mt-0.5 font-mono font-bold text-[var(--text-primary)]">
                    {formatIDR(oldAmt)} → {formatIDR(numericNewAmt)}
                  </div>
                </div>
                <div>
                  <div className="text-[var(--text-muted)]">Estimasi/Tagihan Terdampak</div>
                  <div className="mt-0.5 font-mono font-bold text-[var(--text-primary)]">
                    {monthlyPreview.count} baris
                  </div>
                </div>
                <div>
                  <div className="text-[var(--text-muted)]">
                    {numericNewAmt < oldAmt ? 'Kelebihan → Deposit' : 'Selisih Naik'}
                  </div>
                  <div
                    className={`mt-0.5 font-mono font-bold ${
                      numericNewAmt < oldAmt ? 'text-[var(--accent-mint)]' : 'text-[var(--accent-amber)]'
                    }`}
                  >
                    {numericNewAmt < oldAmt
                      ? `+${formatIDR(monthlyPreview.excessToDeposit)}`
                      : formatIDR(monthlyPreview.shortfallAdded)}
                  </div>
                </div>
              </div>

              <div className="rounded-xl border border-[var(--accent-amber)]/40 bg-[var(--accent-amber)]/10 p-3 text-[11px] leading-relaxed text-[var(--text-primary)]">
                {monthlyPolicy.confirmationSummary}
              </div>

              <label className="flex items-start gap-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface-solid)]/60 p-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={confirmChecked}
                  onChange={(e) => setConfirmChecked(e.target.checked)}
                  className="mt-0.5"
                />
                <span className="font-medium text-[var(--text-primary)] leading-snug">
                  Saya memahami bahwa perubahan ini hanya berlaku untuk transaksi/tagihan setelah batas penerbitan terakhir tersebut (kelebihan bayar estimasi menjadi deposit, kekurangan menjadi sisa tagihan).
                </span>
              </label>
            </>
          ) : (
            <p className="py-6 text-center text-[var(--text-muted)]">Belum ada aturan tagihan bulanan.</p>
          )
        ) : selectedCatalog && catalogPolicy ? (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Field label="Katalog Nonbulanan *">
                <select
                  value={catId}
                  onChange={(e) => {
                    const nextId = e.target.value;
                    setCatId(nextId);
                    const nextCat = state.catalog.find((c) => c.id === nextId);
                    if (nextCat) setNewAmt(String(nextCat.defaultAmount));
                    setConfirmChecked(false);
                    setFormError('');
                  }}
                  className="input-pill"
                >
                  {state.catalog.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({formatIDR(c.defaultAmount)})
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Nominal Saat Ini">
                <input
                  type="text"
                  readOnly
                  value={formatIDR(selectedCatalog.defaultAmount)}
                  className="input-pill font-mono opacity-75 cursor-not-allowed"
                />
              </Field>
            </div>

            {catalogPolicy.blockedByAutoSchedule ? (
              <div className="rounded-2xl border border-[var(--accent-danger)]/40 bg-[var(--accent-danger-soft)] p-4 flex items-start gap-2.5 text-[var(--accent-danger)] leading-relaxed">
                <Lock className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{catalogPolicy.blockReason}</span>
              </div>
            ) : (
              <>
                <Field label="Nominal Baru (IDR) *">
                  <input
                    type="number"
                    min={1}
                    value={newAmt}
                    onChange={(e) => setNewAmt(e.target.value)}
                    placeholder="Berbeda dari nominal lama"
                    className="input-pill font-mono"
                    required
                  />
                </Field>

                <Field label="Catatan Perubahan (Wajib Diisi) *">
                  <textarea
                    rows={2}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Tuliskan alasan perubahan nominal katalog..."
                    className="w-full rounded-2xl border border-[var(--border)] bg-[var(--surface-muted)] p-3 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-primary)]"
                    required
                  />
                </Field>

                <div className="rounded-xl border border-[var(--accent-amber)]/40 bg-[var(--accent-amber)]/10 p-3 text-[11px] leading-relaxed text-[var(--text-primary)]">
                  {catalogPolicy.confirmationSummary}
                </div>

                <label className="flex items-start gap-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface-solid)]/60 p-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={confirmChecked}
                    onChange={(e) => setConfirmChecked(e.target.checked)}
                    className="mt-0.5"
                  />
                  <span className="font-medium text-[var(--text-primary)] leading-snug">
                    Saya memahami bahwa perubahan nominal ini hanya berlaku untuk penerbitan yang akan datang (setelah penerbitan terakhir tersebut).
                  </span>
                </label>
              </>
            )}
          </>
        ) : (
          <p className="py-6 text-center text-[var(--text-muted)]">Belum ada katalog tagihan nonbulanan.</p>
        )}

        </div>
        <div className="pt-2 flex justify-end gap-2">
          <MagneticButton type="button" variant="ghost" onClick={onClose}>
            Batal
          </MagneticButton>
          <MagneticButton
            type="submit"
            variant="primary"
            disabled={
              kind === 'nonbulanan'
                ? !selectedCatalog || Boolean(catalogPolicy?.blockedByAutoSchedule)
                : !selectedRule
            }
          >
            Simpan Perubahan Nominal
          </MagneticButton>
        </div>
        </div>
      </form>
    </BottomSheet>
  );
};
