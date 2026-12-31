import React, {useEffect, useMemo, useState} from 'react';
import {AlertTriangle, Lock} from 'lucide-react';
import type {AppStateSnapshot, BillCatalogItem, MonthlyBillingRule} from '../types';
import {formatIDR} from '../lib/format';
import {
  formatIndonesianMonth,
  getCatalogNominalChangePolicy,
  getMonthlyNominalChangePolicy,
} from '../lib/automationHelpers';
import {validateNominalChangeForm} from '../lib/billingRules';
import {BottomSheet, MagneticButton, SegmentedControl} from './MotionUI';
import {Field} from './StudentsModule';

export interface MonthlyNominalSubmitPayload {
  rule: MonthlyBillingRule;
  newAmount: number;
  changeDate: string;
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
  changeDate: string;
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
}

export const NominalChangeModal: React.FC<NominalChangeModalProps> = ({
  open,
  onClose,
  state,
  todayISO,
  onSubmitMonthly,
  onSubmitCatalog,
}) => {
  const [kind, setKind] = useState<'bulanan' | 'nonbulanan'>('bulanan');
  const activeMonthlyRules = useMemo(
    () => state.monthlyRules.filter((r) => r.isActive),
    [state.monthlyRules]
  );
  const activeCatalogItems = useMemo(
    () => state.catalog.filter((c) => c.isActive),
    [state.catalog]
  );

  const [ruleId, setRuleId] = useState(activeMonthlyRules[0]?.id ?? '');
  const [catId, setCatId] = useState(activeCatalogItems[0]?.id ?? '');
  const [changeDate, setChangeDate] = useState(todayISO);
  const [newAmt, setNewAmt] = useState('');
  const [notes, setNotes] = useState('');
  const [confirmChecked, setConfirmChecked] = useState(false);
  const [formError, setFormError] = useState('');
  const [warnField, setWarnField] = useState<'' | 'target' | 'changeDate' | 'newAmount' | 'notes' | 'confirmed'>('');

  const selectedRule = useMemo(
    () => activeMonthlyRules.find((r) => r.id === ruleId) ?? activeMonthlyRules[0] ?? null,
    [activeMonthlyRules, ruleId]
  );

  const selectedCatalog = useMemo(
    () => activeCatalogItems.find((c) => c.id === catId) ?? activeCatalogItems[0] ?? null,
    [activeCatalogItems, catId]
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
    setWarnField('');
    setConfirmChecked(false);
    setNotes('');
    setChangeDate(todayISO);
    if (kind === 'bulanan') {
      const nextRule = activeMonthlyRules.find((r) => r.id === ruleId) ?? activeMonthlyRules[0] ?? null;
      setRuleId(nextRule?.id ?? '');
      setNewAmt(nextRule ? String(nextRule.pendingAmount ?? nextRule.amount) : '');
    } else {
      const nextCat = activeCatalogItems.find((c) => c.id === catId) ?? activeCatalogItems[0] ?? null;
      setCatId(nextCat?.id ?? '');
      setNewAmt(nextCat ? String(nextCat.defaultAmount) : '');
    }
  }, [open, kind, todayISO]);

  const numericNewAmt = Number(newAmt) || 0;
  const oldAmt = kind === 'bulanan' ? selectedRule?.amount ?? 0 : selectedCatalog?.defaultAmount ?? 0;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    setWarnField('');

    if (kind === 'bulanan') {
      const check = validateNominalChangeForm({
        selectedId: selectedRule?.id ?? '',
        changeDate,
        todayISO,
        currentAmount: selectedRule?.amount ?? 0,
        newAmountRaw: newAmt,
        notes,
        confirmed: confirmChecked,
        label: 'aturan tagihan bulanan',
      });
      if (!check.valid) {
        setFormError(check.message ?? 'Lengkapi seluruh kolom yang wajib diisi.');
        setWarnField(check.field ?? '');
        return;
      }
      if (!selectedRule || !monthlyPolicy) return;
      const effFrom = monthlyPolicy.minEffectiveMonth;
      const ok = onSubmitMonthly({
        rule: selectedRule,
        newAmount: numericNewAmt,
        changeDate,
        effectiveFromMonth: effFrom,
        notes: notes.trim(),
        scheduleAsPending: monthlyPolicy.isAutoLockedNow,
        affectedBillCount: 0,
        excessToDeposit: 0,
        shortfallAdded: 0,
        effectiveReferenceLabel: `Perubahan ${changeDate} · ${monthlyPolicy.effectiveReferenceLabel}`,
      });
      if (ok) onClose();
      return;
    }

    if (catalogPolicy?.blockedByAutoSchedule) {
      setFormError(catalogPolicy.blockReason || 'Nominal katalog terkunci hingga jadwal otomatis selesai.');
      return;
    }
    const check = validateNominalChangeForm({
      selectedId: selectedCatalog?.id ?? '',
      changeDate,
      todayISO,
      currentAmount: selectedCatalog?.defaultAmount ?? 0,
      newAmountRaw: newAmt,
      notes,
      confirmed: confirmChecked,
      label: 'katalog tagihan nonbulanan',
    });
    if (!check.valid) {
      setFormError(check.message ?? 'Lengkapi seluruh kolom yang wajib diisi.');
      setWarnField(check.field ?? '');
      return;
    }
    if (!selectedCatalog || !catalogPolicy) return;
    const ok = onSubmitCatalog({
      catalog: selectedCatalog,
      newAmount: numericNewAmt,
      changeDate,
      notes: notes.trim(),
      effectiveReferenceLabel: `Perubahan ${changeDate} · ${catalogPolicy.effectiveReferenceLabel}`,
    });
    if (ok) onClose();
  };

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title="Penyesuaian Tarif Tagihan"
      subtitle="Perubahan nominal hanya berlaku untuk tagihan yang belum diterbitkan atau diotomatisasikan. Seluruh tagihan terbit, tunggakan, dan transaksi sah sebelumnya tidak berubah."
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
            setWarnField('');
            setConfirmChecked(false);
          }}
          options={[
            {id: 'bulanan', label: 'Tagihan Bulanan'},
            {id: 'nonbulanan', label: 'Katalog Nonbulanan'},
          ]}
        />

        <div className="min-h-[430px] sm:min-h-[400px] flex flex-col justify-between gap-4">
          <div className="space-y-4">
            {formError && (
              <div
                role="alert"
                className="rounded-xl bg-[var(--accent-danger-soft)] px-3.5 py-2.5 text-xs font-medium text-[var(--accent-danger)] flex items-start gap-2"
              >
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{formError}</span>
              </div>
            )}

            {kind === 'bulanan' ? (
              activeMonthlyRules.length === 0 ? (
                <p className="py-10 text-center text-[var(--text-muted)]">
                  Belum ada aturan tagihan bulanan yang berstatus aktif.
                </p>
              ) : selectedRule && monthlyPolicy ? (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <Field label="Aturan Tagihan Bulanan *">
                      <select
                        value={ruleId}
                        onChange={(e) => {
                          const nextId = e.target.value;
                          setRuleId(nextId);
                          const nextRule = activeMonthlyRules.find((r) => r.id === nextId);
                          if (nextRule) {
                            setNewAmt(String(nextRule.pendingAmount ?? nextRule.amount));
                          }
                          setConfirmChecked(false);
                          setFormError('');
                          setWarnField('');
                        }}
                        className={`input-pill ${warnField === 'target' ? 'warning-highlight' : ''}`}
                      >
                        {activeMonthlyRules.map((r) => (
                          <option key={r.id} value={r.id}>
                            {r.name} ({formatIDR(r.amount)})
                          </option>
                        ))}
                      </select>
                    </Field>
                    <Field label="Tanggal Perubahan Nominal (Hari Ini) *">
                      <input
                        type="date"
                        min={todayISO}
                        max={todayISO}
                        value={changeDate}
                        onChange={(e) => {
                          setChangeDate(e.target.value);
                          if (warnField === 'changeDate') setWarnField('');
                        }}
                        className={`input-pill font-mono ${warnField === 'changeDate' ? 'warning-highlight' : ''}`}
                      />
                    </Field>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <Field label="Nominal Saat Ini (Terkunci) *">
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
                        onChange={(e) => {
                          setNewAmt(e.target.value);
                          if (warnField === 'newAmount') setWarnField('');
                        }}
                        placeholder="Masukkan nominal baru"
                        className={`input-pill font-mono ${warnField === 'newAmount' ? 'warning-highlight' : ''}`}
                      />
                    </Field>
                  </div>

                  {monthlyPolicy.isAutoLockedNow && (
                    <div className="rounded-2xl border border-[var(--accent-primary)]/35 bg-[var(--accent-primary-soft)]/50 p-3.5 flex items-start gap-2 text-[var(--text-primary)] leading-relaxed">
                      <Lock className="h-4 w-4 shrink-0 text-[var(--accent-primary)] mt-0.5" />
                      <span>
                        Aturan ini sedang terkunci otomatisasi hingga akhir <strong>{formatIndonesianMonth(selectedRule.autoPublishUntilMonth ?? todayISO.slice(0, 7))}</strong>. Nominal selama masa otomatisasi tidak dapat diubah (koreksi khusus gunakan menu <strong>Keringanan</strong>). Nominal baru ini dijadwalkan untuk penerbitan mulai <strong>{formatIndonesianMonth(monthlyPolicy.minEffectiveMonth)}</strong>.
                      </span>
                    </div>
                  )}

                  <Field label="Catatan Alasan Perubahan *">
                    <textarea
                      rows={3}
                      value={notes}
                      onChange={(e) => {
                        setNotes(e.target.value);
                        if (warnField === 'notes') setWarnField('');
                      }}
                      placeholder="Contoh: Penyesuaian tarif mulai semester baru berdasarkan keputusan rapat yayasan..."
                      className={`w-full rounded-2xl border border-[var(--border)] bg-[var(--surface-muted)] p-3 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-primary)] ${
                        warnField === 'notes' ? 'warning-highlight' : ''
                      }`}
                    />
                  </Field>

                  <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface-muted)] p-3.5 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="text-[11px] text-[var(--text-muted)]">Perubahan Tarif Mendatang</div>
                      <div className="mt-0.5 font-mono font-bold text-[var(--text-primary)]">
                        {formatIDR(oldAmt)} → {formatIDR(numericNewAmt)}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-[11px] text-[var(--text-muted)]">Berlaku Mulai</div>
                      <div className="mt-0.5 font-semibold text-[var(--accent-mint)]">
                        {monthlyPolicy.isAutoLockedNow
                          ? formatIndonesianMonth(monthlyPolicy.minEffectiveMonth)
                          : `Penerbitan ≥ ${changeDate}`}
                      </div>
                    </div>
                  </div>

                  <div className="rounded-xl border border-[var(--accent-amber)]/40 bg-[var(--accent-amber)]/10 p-3 text-[11px] leading-relaxed text-[var(--text-primary)]">
                    {monthlyPolicy.confirmationSummary}
                  </div>

                  <label
                    className={`flex items-start gap-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface-solid)]/60 p-3 cursor-pointer ${
                      warnField === 'confirmed' ? 'warning-highlight' : ''
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={confirmChecked}
                      onChange={(e) => {
                        setConfirmChecked(e.target.checked);
                        if (warnField === 'confirmed') setWarnField('');
                      }}
                      className="mt-0.5"
                    />
                    <span className="font-medium text-[var(--text-primary)] leading-snug">
                      Saya memahami bahwa perubahan ini tidak mengubah tagihan, tunggakan, otomatisasi yang sudah berjalan, maupun transaksi sah sebelumnya.
                    </span>
                  </label>
                </>
              ) : null
            ) : activeCatalogItems.length === 0 ? (
              <p className="py-10 text-center text-[var(--text-muted)]">
                Belum ada katalog tagihan nonbulanan yang berstatus aktif.
              </p>
            ) : selectedCatalog && catalogPolicy ? (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <Field label="Katalog Nonbulanan *">
                    <select
                      value={catId}
                      onChange={(e) => {
                        const nextId = e.target.value;
                        setCatId(nextId);
                        const nextCat = activeCatalogItems.find((c) => c.id === nextId);
                        if (nextCat) setNewAmt(String(nextCat.defaultAmount));
                        setConfirmChecked(false);
                        setFormError('');
                        setWarnField('');
                      }}
                      className={`input-pill ${warnField === 'target' ? 'warning-highlight' : ''}`}
                    >
                      {activeCatalogItems.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name} ({formatIDR(c.defaultAmount)})
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Tanggal Perubahan Nominal (Hari Ini) *">
                    <input
                      type="date"
                      min={todayISO}
                      max={todayISO}
                      value={changeDate}
                      onChange={(e) => {
                        setChangeDate(e.target.value);
                        if (warnField === 'changeDate') setWarnField('');
                      }}
                      className={`input-pill font-mono ${warnField === 'changeDate' ? 'warning-highlight' : ''}`}
                    />
                  </Field>
                </div>

                {catalogPolicy.blockedByAutoSchedule ? (
                  <div className="rounded-2xl border border-[var(--accent-danger)]/40 bg-[var(--accent-danger-soft)] p-4 flex items-start gap-2.5 text-[var(--accent-danger)] leading-relaxed">
                    <Lock className="h-4 w-4 shrink-0 mt-0.5" />
                    <span>
                      {catalogPolicy.blockReason} Jika diperlukan penyesuaian nominal untuk tagihan yang sudah terjadwal, gunakan menu <strong>Keringanan Satuan / Massal</strong>.
                    </span>
                  </div>
                ) : (
                  <>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <Field label="Nominal Saat Ini (Terkunci) *">
                        <input
                          type="text"
                          readOnly
                          value={formatIDR(selectedCatalog.defaultAmount)}
                          className="input-pill font-mono opacity-75 cursor-not-allowed"
                        />
                      </Field>
                      <Field label="Nominal Baru (IDR) *">
                        <input
                          type="number"
                          min={1}
                          value={newAmt}
                          onChange={(e) => {
                            setNewAmt(e.target.value);
                            if (warnField === 'newAmount') setWarnField('');
                          }}
                          placeholder="Masukkan nominal baru"
                          className={`input-pill font-mono ${warnField === 'newAmount' ? 'warning-highlight' : ''}`}
                        />
                      </Field>
                    </div>

                    <Field label="Catatan Alasan Perubahan *">
                      <textarea
                        rows={3}
                        value={notes}
                        onChange={(e) => {
                          setNotes(e.target.value);
                          if (warnField === 'notes') setWarnField('');
                        }}
                        placeholder="Contoh: Pembaruan harga cetak kitab & seragam untuk angkatan berikutnya..."
                        className={`w-full rounded-2xl border border-[var(--border)] bg-[var(--surface-muted)] p-3 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-primary)] ${
                          warnField === 'notes' ? 'warning-highlight' : ''
                        }`}
                      />
                    </Field>

                    <div className="rounded-xl border border-[var(--accent-amber)]/40 bg-[var(--accent-amber)]/10 p-3 text-[11px] leading-relaxed text-[var(--text-primary)]">
                      {catalogPolicy.confirmationSummary}
                    </div>

                    <label
                      className={`flex items-start gap-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface-solid)]/60 p-3 cursor-pointer ${
                        warnField === 'confirmed' ? 'warning-highlight' : ''
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={confirmChecked}
                        onChange={(e) => {
                          setConfirmChecked(e.target.checked);
                          if (warnField === 'confirmed') setWarnField('');
                        }}
                        className="mt-0.5"
                      />
                      <span className="font-medium text-[var(--text-primary)] leading-snug">
                        Saya memahami bahwa perubahan ini langsung memperbarui tarif katalog hanya untuk penerbitan selanjutnya (tagihan yang sudah terbit tidak berubah).
                      </span>
                    </label>
                  </>
                )}
              </>
            ) : null}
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
