import React, {useMemo, useState} from 'react';
import {AlertTriangle, CheckCircle2, HandHeart, ShieldCheck} from 'lucide-react';
import type {AppStateSnapshot, ConcessionType, Student, UserProfile} from '../types';
import {formatIDR, getBillRemaining, makeId} from '../lib/format';
import {
  computeWaiverFromRemainingObligation,
  getBillDisplayStatus,
  isBillOverdueForWaiver,
  validateArrearsWaiverForm,
} from '../lib/billingRules';
import {getLocalTodayISO} from '../lib/paymentHelpers';
import {BottomSheet, MagneticButton} from './MotionUI';
import {Field} from './StudentsModule';
import {StudentSearchSelector} from './StudentSearchSelector';
import {useActionFeedback} from './ActionFeedback';
import {BillStatusBadge, CompactInfoNote} from './BillStatusBadge';

const WAIVER_QUICK_REASONS = [
  'Kurang Mampu / Pembebasan Tunggakan',
  'Yatim / Dhuafa',
  'Kebijakan Pengasuh / Yayasan',
  'Kesalahan Input / Pembuatan Tagihan',
];

interface TunggakanPembebasanPanelProps {
  state: AppStateSnapshot;
  user: UserProfile;
  onUpdate: (updater: (prev: AppStateSnapshot) => AppStateSnapshot, successMsg?: string) => void;
  onInspectStudent: (student: Student) => void;
  onDone: () => void;
}

export const TunggakanPembebasanPanel: React.FC<TunggakanPembebasanPanelProps> = ({
  state,
  user,
  onUpdate,
  onInspectStudent,
  onDone,
}) => {
  const {notify} = useActionFeedback();
  const todayISO = useMemo(() => getLocalTodayISO(), []);

  const [studentId, setStudentId] = useState('');
  const [selectedBillIds, setSelectedBillIds] = useState<string[]>([]);
  const [mode, setMode] = useState<'bebaskan' | 'potong_sebagian'>('bebaskan');
  const [discountType, setDiscountType] = useState<ConcessionType>('persentase');
  const [valueRaw, setValueRaw] = useState('');
  const [notes, setNotes] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [confirmOpen, setConfirmOpen] = useState(false);

  const selectedStudent = useMemo(
    () => state.students.find((s) => s.id === studentId) ?? null,
    [state.students, studentId]
  );

  // Khusus tagihan yang SUDAH MENUNGGAK (melewati jatuh tempo) & masih memiliki sisa kewajiban
  const eligibleBills = useMemo(() => {
    if (!studentId) return [];
    return state.bills
      .filter((b) => b.studentId === studentId && isBillOverdueForWaiver(b, todayISO))
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  }, [state.bills, studentId, todayISO]);

  const toggleBill = (id: string) => {
    setSelectedBillIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
    setErrorMsg('');
  };

  const toggleSelectAll = () => {
    if (selectedBillIds.length === eligibleBills.length) {
      setSelectedBillIds([]);
    } else {
      setSelectedBillIds(eligibleBills.map((b) => b.id));
    }
    setErrorMsg('');
  };

  const previewRows = useMemo(() => {
    const picked = new Set(selectedBillIds);
    const numVal = Number(valueRaw) || 0;
    return eligibleBills
      .filter((b) => picked.has(b.id))
      .map((b) => {
        const calc = computeWaiverFromRemainingObligation(b, mode, discountType, numVal);
        return {
          bill: b,
          calc,
          beforeRem: calc.remainingBefore,
          afterRem: calc.remainingAfter,
          deltaDiscount: calc.deltaDiscount,
        };
      });
  }, [eligibleBills, selectedBillIds, mode, discountType, valueRaw]);

  const totalBefore = previewRows.reduce((s, r) => s + r.beforeRem, 0);
  const totalDiscount = previewRows.reduce((s, r) => s + r.deltaDiscount, 0);
  const totalAfter = previewRows.reduce((s, r) => s + r.afterRem, 0);

  const handleRequestSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const check = validateArrearsWaiverForm({
      studentId,
      selectedBillCount: selectedBillIds.length,
      mode,
      discountType,
      valueRaw,
      notes,
    });
    if (!check.valid) {
      setErrorMsg(check.message ?? 'Lengkapi data terlebih dahulu.');
      notify(check.message ?? 'Lengkapi data terlebih dahulu.', 'error');
      return;
    }
    setErrorMsg('');
    setConfirmOpen(true);
  };

  const handleConfirmExecute = () => {
    if (!selectedStudent || previewRows.length === 0) return;
    const nowIso = new Date().toISOString();
    const batchId = makeId('wbat');
    const numVal = Number(valueRaw) || 0;
    const reasonClean = notes.trim();
    const targetMap = new Map(previewRows.map((r) => [r.bill.id, r]));

    onUpdate((prev) => {
      const createdConcessions = previewRows.map(({bill, deltaDiscount}) => ({
        id: makeId('con'),
        billCategory: bill.category,
        monthlyRuleId: bill.monthlyRuleId,
        catalogId: bill.catalogId,
        targetBillId: bill.id,
        billName: bill.title,
        studentId: selectedStudent.id,
        targetLabel: `${selectedStudent.fullName} (${selectedStudent.nis})`,
        concessionType: mode === 'bebaskan' ? ('persentase' as const) : discountType,
        value:
          mode === 'bebaskan'
            ? 100
            : discountType === 'persentase'
            ? Math.min(numVal, 100)
            : deltaDiscount,
        startDate: bill.dueDate,
        endDate: bill.dueDate,
        isActive: true,
        isWaiver: true,
        lockedPermanent: true,
        notes: `${mode === 'bebaskan' ? '[PEMBEBASAN]' : '[POTONG SEBAGIAN]'} ${reasonClean}`,
        sourceType: 'satuan' as const,
        concessionBatchId: batchId,
      }));

      // Keringanan satuan sebelumnya hanya otomatis selesai apabila tunggakan ini menjadi lunas penuh
      const nextExistingConcessions = prev.concessions.map((c) => {
        if (!c.isActive || c.studentId !== selectedStudent.id || !c.targetBillId) return c;
        const hit = targetMap.get(c.targetBillId);
        if (hit && hit.afterRem === 0 && !c.isWaiver) {
          return {
            ...c,
            isActive: false,
            inactiveReason: 'lunas_otomatis' as const,
            lockedPermanent: true,
          };
        }
        return c;
      });

      const nextBills = prev.bills.map((b) => {
        const hit = targetMap.get(b.id);
        if (!hit) return b;
        return {
          ...b,
          concessionAmount: hit.calc.concessionAmount,
          status: hit.calc.nextStatus,
        };
      });

      const billNamesSummary = previewRows
        .map((r) => `${r.bill.title}${r.bill.periodMonth ? ` (${r.bill.periodMonth})` : ''}`)
        .join(', ');

      const auditEntry = {
        id: makeId('au'),
        actorName: user.fullName,
        actorRole: user.role,
        action: mode === 'bebaskan' ? 'PEMBEBASAN_TUNGGAKAN' : 'POTONG_SEBAGIAN_TUNGGAKAN',
        entityTable: 'concession_rules',
        summary: `${mode === 'bebaskan' ? 'Membebaskan permanen' : 'Memotong permanen sebagian'} ${previewRows.length} tunggakan ${selectedStudent.fullName} (${selectedStudent.nis}): ${billNamesSummary} — Total sisa ${formatIDR(totalBefore)} → ${formatIDR(totalAfter)} (potongan ${formatIDR(totalDiscount)}). Alasan: ${reasonClean}`,
        createdAt: nowIso,
      };

      return {
        ...prev,
        concessions: [...createdConcessions, ...nextExistingConcessions],
        bills: nextBills,
        auditLogs: [auditEntry, ...prev.auditLogs],
      };
    }, `${mode === 'bebaskan' ? 'Pembebasan permanen' : 'Potongan sebagian permanen'} berhasil diterapkan ke ${previewRows.length} tunggakan dan dicatat di Riwayat Audit.`);

    setConfirmOpen(false);
    setStudentId('');
    setSelectedBillIds([]);
    setValueRaw('');
    setNotes('');
    setErrorMsg('');
    onDone();
  };

  return (
    <>
      <form onSubmit={handleRequestSubmit} className="bento-card p-5 space-y-4 animate-fade-rise" noValidate>
        <div>
          <h2 className="font-display text-base font-bold flex items-center gap-2">
            <HandHeart className="h-4 w-4 text-[var(--accent-plum)]" />
            Pembebasan Tunggakan (Permanen)
          </h2>
          <p className="text-[11px] text-[var(--text-muted)]">
            Khusus tagihan yang sudah melewati jatuh tempo (menunggak). Jika sudah punya keringanan sebelumnya, potongan dihitung dari sisa kewajiban wajib setelah keringanan.
          </p>
        </div>

        <CompactInfoNote
          summary="Pembebasan bersifat permanen dan tidak dapat dinonaktifkan kembali. Untuk tagihan yang belum jatuh tempo, gunakan menu Keringanan."
          detail="Sistem hanya menampilkan tagihan dengan tanggal jatuh tempo sebelum hari ini dan masih bersisa. Setiap pembebasan penuh atau potong sebagian otomatis tercatat di Riwayat Audit dan dihitung dari sisa kewajiban setelah keringanan & pembayaran sebelumnya."
        />

        {errorMsg && (
          <div
            role="alert"
            className="rounded-xl bg-[var(--accent-danger-soft)] px-3.5 py-2.5 text-xs font-medium text-[var(--accent-danger)] flex items-start gap-2"
          >
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}

        <div className="space-y-2">
          <span className="text-xs font-medium text-[var(--text-secondary)]">Pilih Santri (Aktif &amp; Arsip) *</span>
          <StudentSearchSelector
            state={state}
            selectedId={studentId}
            onSelect={(id) => {
              setStudentId(id);
              setSelectedBillIds([]);
              setErrorMsg('');
            }}
            onViewDetail={(s) => onInspectStudent(s)}
            activeOnly={false}
            maxHeightClass="max-h-56"
          />
        </div>

        {/* Daftar Tagihan yang sudah menunggak (lewat jatuh tempo) */}
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[var(--text-primary)]">
              Pilih Tunggakan ({selectedBillIds.length}/{eligibleBills.length}) *
            </span>
            {eligibleBills.length > 1 && (
              <button
                type="button"
                onClick={toggleSelectAll}
                className="text-[11px] font-semibold text-[var(--accent-primary)] hover:underline cursor-pointer"
              >
                {selectedBillIds.length === eligibleBills.length ? 'Batalkan semua' : 'Pilih semua'}
              </button>
            )}
          </div>

          {!studentId ? (
            <div className="rounded-2xl border border-dashed border-[var(--border-strong)] p-5 text-center text-xs text-[var(--text-muted)]">
              Pilih santri terlebih dahulu untuk menampilkan tagihan yang sudah melewati jatuh tempo (menunggak).
            </div>
          ) : eligibleBills.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[var(--border-strong)] p-5 text-center text-xs text-[var(--text-muted)]">
              Santri ini tidak memiliki tunggakan (tagihan lewat jatuh tempo yang bersisa). Untuk tagihan belum jatuh tempo, gunakan menu Keringanan.
            </div>
          ) : (
            <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
              {eligibleBills.map((b) => {
                const checked = selectedBillIds.includes(b.id);
                const rem = getBillRemaining(b);
                const stInfo = getBillDisplayStatus(b, todayISO);
                return (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => toggleBill(b.id)}
                    className={`w-full text-left rounded-2xl border px-3.5 py-2.5 flex items-center gap-3 transition-all cursor-pointer ${
                      checked
                        ? 'border-[var(--accent-plum)] bg-[var(--accent-plum-soft)]/50'
                        : 'border-[var(--border)] bg-[var(--surface-solid)] hover:border-[var(--border-strong)]'
                    }`}
                  >
                    <input type="checkbox" readOnly checked={checked} className="shrink-0" />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-[var(--text-primary)] truncate">
                          {b.title}
                          {b.periodMonth ? ` · ${b.periodMonth}` : ''}
                        </span>
                        <BillStatusBadge bill={b} todayISO={todayISO} compact />
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center justify-between gap-2 text-[10.5px] text-[var(--text-muted)] font-mono">
                        <span>Jatuh tempo {b.dueDate}</span>
                        <span>
                          {b.concessionAmount > 0 && `Pot. ${formatIDR(b.concessionAmount)} · `}
                          <strong className={stInfo.key === 'tunggakan' ? 'text-[var(--accent-danger)]' : 'text-[var(--text-primary)]'}>
                            Sisa {formatIDR(rem)}
                          </strong>
                        </span>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Mode tindakan: Pembebasan Penuh vs Potong Sebagian */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => {
              setMode('bebaskan');
              setErrorMsg('');
            }}
            className={`rounded-2xl border p-3.5 text-left transition-all cursor-pointer ${
              mode === 'bebaskan'
                ? 'border-[var(--accent-plum)] bg-[var(--accent-plum-soft)]/60'
                : 'border-[var(--border)] bg-[var(--surface-solid)]'
            }`}
          >
            <div className="text-xs font-bold text-[var(--text-primary)]">Pembebasan Penuh (100%)</div>
            <div className="text-[10.5px] text-[var(--text-muted)] mt-0.5">
              Status berubah menjadi <strong>Dibebaskan</strong> (sisa Rp 0).
            </div>
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('potong_sebagian');
              setErrorMsg('');
            }}
            className={`rounded-2xl border p-3.5 text-left transition-all cursor-pointer ${
              mode === 'potong_sebagian'
                ? 'border-[var(--accent-primary)] bg-[var(--accent-primary-soft)]/60'
                : 'border-[var(--border)] bg-[var(--surface-solid)]'
            }`}
          >
            <div className="text-xs font-bold text-[var(--text-primary)]">Potong Sebagian</div>
            <div className="text-[10.5px] text-[var(--text-muted)] mt-0.5">
              Status menampilkan <strong>Dipotong Sebagian</strong> &amp; sisa berkurang.
            </div>
          </button>
        </div>

        {mode === 'potong_sebagian' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="Jenis Potongan *">
              <select
                value={discountType}
                onChange={(e) => setDiscountType(e.target.value as ConcessionType)}
                className="input-pill"
              >
                <option value="persentase">Persentase (%)</option>
                <option value="nominal">Nominal Tetap (IDR)</option>
              </select>
            </Field>
            <Field label={discountType === 'persentase' ? 'Nilai Potongan (%) *' : 'Nilai Potongan per Tagihan (IDR) *'}>
              <input
                type="number"
                min={1}
                max={discountType === 'persentase' ? 99 : undefined}
                value={valueRaw}
                onChange={(e) => {
                  setValueRaw(e.target.value);
                  setErrorMsg('');
                }}
                placeholder={discountType === 'persentase' ? 'Contoh: 50' : 'Contoh: 100000'}
                className="input-pill font-mono"
              />
            </Field>
          </div>
        )}

        {previewRows.length > 0 && (
          <div className="rounded-2xl border border-[var(--accent-mint)]/35 bg-[var(--accent-mint-soft)]/45 p-3.5 grid grid-cols-3 gap-2 text-center text-xs">
            <div>
              <div className="text-[10px] text-[var(--text-muted)]">Total Sisa Awal</div>
              <div className="font-mono font-bold text-[var(--text-primary)]">{formatIDR(totalBefore)}</div>
            </div>
            <div>
              <div className="text-[10px] text-[var(--text-muted)]">Total Potongan</div>
              <div className="font-mono font-bold text-[var(--accent-plum)]">-{formatIDR(totalDiscount)}</div>
            </div>
            <div>
              <div className="text-[10px] text-[var(--text-muted)]">Sisa Akhir</div>
              <div className="font-mono font-bold text-[var(--accent-mint)]">{formatIDR(totalAfter)}</div>
            </div>
          </div>
        )}

        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[10px] font-semibold uppercase tracking-wide text-[var(--text-muted)] mr-1">Alasan cepat:</span>
            {WAIVER_QUICK_REASONS.map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => {
                  setNotes(r);
                  setErrorMsg('');
                }}
                className="rounded-lg border border-[var(--border)] bg-[var(--surface-solid)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-secondary)] hover:border-[var(--accent-primary)] hover:text-[var(--accent-primary)] cursor-pointer transition-colors"
              >
                {r}
              </button>
            ))}
          </div>
          <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-end">
            <div className="flex-1">
              <Field label="Alasan / Keterangan *">
                <input
                  value={notes}
                  onChange={(e) => {
                    setNotes(e.target.value);
                    setErrorMsg('');
                  }}
                  placeholder="Contoh: Wali santri mengalami kendala ekonomi..."
                  className="input-pill"
                />
              </Field>
            </div>
            <MagneticButton type="submit" variant="primary">
              <ShieldCheck className="h-4 w-4" />
              {mode === 'bebaskan' ? 'Proses Pembebasan' : 'Terapkan Potongan'}
            </MagneticButton>
          </div>
        </div>
      </form>

      {/* Konfirmasi akhir wajib sebelum mengeksekusi pembebasan / pemotongan */}
      <BottomSheet
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        title={mode === 'bebaskan' ? 'Konfirmasi Pembebasan Penuh' : 'Konfirmasi Potongan Sebagian'}
        subtitle={selectedStudent ? `${selectedStudent.fullName} (${selectedStudent.nis})` : ''}
      >
        <div className="space-y-4 text-xs">
          <div className="rounded-2xl border border-[var(--accent-amber)]/35 bg-[var(--accent-amber-soft)]/45 p-3.5 text-[var(--text-primary)] leading-relaxed">
            Anda akan {mode === 'bebaskan' ? 'membebaskan penuh' : 'memotong sebagian'}{' '}
            <strong>{previewRows.length} tagihan</strong> dengan total potongan{' '}
            <strong className="font-mono">{formatIDR(totalDiscount)}</strong>. Tindakan ini dicatat permanen atas nama{' '}
            <strong>{user.fullName}</strong> di <strong>Riwayat Audit</strong>.
          </div>

          <div className="max-h-48 overflow-y-auto divide-y divide-[var(--border)] rounded-xl border border-[var(--border)] bg-[var(--surface-solid)]">
            {previewRows.map(({bill, beforeRem, afterRem, calc}) => (
              <div key={bill.id} className="px-3 py-2 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-semibold text-[var(--text-primary)] truncate">
                    {bill.title}
                    {bill.periodMonth ? ` · ${bill.periodMonth}` : ''}
                  </div>
                  <div className="text-[10px] text-[var(--text-muted)]">
                    Status baru: <strong>{calc.isFullWaiver ? 'Dibebaskan' : afterRem === 0 ? 'Lunas (Dipotong Sebagian)' : 'Dipotong Sebagian'}</strong>
                  </div>
                </div>
                <div className="text-right font-mono shrink-0">
                  <div className="text-[10px] line-through text-[var(--text-muted)]">{formatIDR(beforeRem)}</div>
                  <div className="font-bold text-[var(--accent-mint)]">{formatIDR(afterRem)}</div>
                </div>
              </div>
            ))}
          </div>

          <div className="text-[11px] text-[var(--text-secondary)]">
            Alasan: <strong>{notes.trim()}</strong>
          </div>

          <div className="flex justify-end gap-2 pt-1">
            <MagneticButton type="button" variant="ghost" onClick={() => setConfirmOpen(false)}>
              Batal
            </MagneticButton>
            <MagneticButton type="button" variant="primary" onClick={handleConfirmExecute}>
              <CheckCircle2 className="h-4 w-4" />
              Ya, Simpan &amp; Catat Audit
            </MagneticButton>
          </div>
        </div>
      </BottomSheet>
    </>
  );
};
