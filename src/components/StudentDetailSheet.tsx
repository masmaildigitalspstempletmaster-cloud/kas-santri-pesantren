import React, {useEffect, useState} from 'react';
import {
  ChevronDown,
  CreditCard,
  IdCard,
  Pencil,
  Percent,
  Printer,
  Receipt,
  Sparkles,
  UserRound,
} from 'lucide-react';
import type {AppStateSnapshot, Student, UserProfile} from '../types';
import {
  formatDateWIB,
  formatIDR,
  getBillNetAmount,
  getBillRemaining,
  isBillOverdue,
} from '../lib/format';
import {formatDisplayBillTitle, isBillEstimateStatus} from '../lib/automationHelpers';
import {getBillDisplayStatus} from '../lib/billingRules';
import {BillStatusBadge} from './BillStatusBadge';
import {StudentIdCardBack, StudentIdCardFront} from './StudentIdCard';
import {
  CARD_DESIGN_STORAGE_KEY,
  CARD_DESIGN_UPDATED_EVENT,
  loadSavedCardDesign,
  resolveCardPaletteFromDesign,
} from '../lib/cardDesignPrefs';
import {
  BottomSheet,
  DepositAmanahIcon,
  MagneticButton,
  SegmentedControl,
} from './MotionUI';

interface StudentDetailSheetProps {
  student: Student | null;
  state: AppStateSnapshot;
  user: UserProfile;
  onClose: () => void;
  onPayStudent?: (studentId: string) => void;
  onAddConcession?: (studentId: string) => void;
  onEditProfile?: (student: Student) => void;
  onPrintCard?: (studentId: string) => void;
  hidePayButton?: boolean;
}

const InfoRow: React.FC<{label: string; value: string; mono?: boolean}> = ({
  label,
  value,
  mono,
}) => (
  <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-2.5 min-w-0">
    <div className="text-[10px] font-medium uppercase tracking-wide text-[var(--text-muted)]">
      {label}
    </div>
    <div
      className={`mt-0.5 text-xs font-semibold text-[var(--text-primary)] break-words ${
        mono ? 'font-mono' : ''
      }`}
    >
      {value}
    </div>
  </div>
);

/**
 * Panel Detail Santri terpadu (4 tab: Profil, Transaksi, Keringanan, Deposit).
 * - Tinggi panel luar TETAP sama di semua tab (tidak berubah/melompat saat tab kosong).
 * - Header (nama + info + tombol tutup) dan navigasi tab terkunci di atas (`shrink-0`).
 * - Hanya area konten tab yang dapat digulir (`flex-1 min-h-0 overflow-y-auto`).
 * - Tab Profil menampilkan foto lebar di atas (rasio asli terjaga), data di tengah,
 *   dan QR persegi proporsional di bawah yang mudah di-scan.
 */
export const StudentDetailSheet: React.FC<StudentDetailSheetProps> = ({
  student,
  state,
  user,
  onClose,
  onPayStudent,
  onAddConcession,
  onEditProfile,
  onPrintCard,
  hidePayButton = false,
}) => {
  const [detailTab, setDetailTab] = useState<'profil' | 'transaksi' | 'keringanan' | 'deposit'>('profil');
  const [frontCardOpen, setFrontCardOpen] = useState(false);
  const [cardPalette, setCardPalette] = useState(() =>
    resolveCardPaletteFromDesign(loadSavedCardDesign())
  );

  useEffect(() => {
    const syncPalette = () => setCardPalette(resolveCardPaletteFromDesign(loadSavedCardDesign()));
    window.addEventListener(CARD_DESIGN_UPDATED_EVENT, syncPalette);
    const onStorage = (e: StorageEvent) => {
      if (e.key === CARD_DESIGN_STORAGE_KEY) syncPalette();
    };
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(CARD_DESIGN_UPDATED_EVENT, syncPalette);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  useEffect(() => {
    if (student) {
      setDetailTab('profil');
      setFrontCardOpen(false);
      setCardPalette(resolveCardPaletteFromDesign(loadSavedCardDesign()));
    }
  }, [student?.id]);

  const classMap = new Map(state.classes.map((c) => [c.id, c.name]));
  const roomMap = new Map(state.rooms.map((r) => [r.id, r.name]));

  const selectedBills = student ? state.bills.filter((b) => b.studentId === student.id) : [];
  const unpaidCount = selectedBills.filter((b) => getBillRemaining(b) > 0).length;
  const selectedPayments = student ? state.payments.filter((p) => p.studentId === student.id) : [];
  const selectedConcessions = student
    ? state.concessions.filter((c) => c.studentId === student.id)
    : [];
  const selectedLedger = student
    ? state.depositLedger.filter((d) => d.studentId === student.id)
    : [];

  const canPay = !hidePayButton && (user.role === 'petugas' || user.role === 'admin') && Boolean(onPayStudent);
  const showPayButton = Boolean(student && canPay && (student.status === 'aktif' || unpaidCount > 0));
  const showAddConcessionButton = Boolean(student && user.role === 'admin' && onAddConcession);

  return (
    <BottomSheet
      open={Boolean(student)}
      onClose={onClose}
      title={student?.fullName ?? ''}
      subtitle={
        student
          ? `${student.nis} · ${classMap.get(student.classId) ?? '-'} · ${roomMap.get(student.roomId) ?? '-'}`
          : ''
      }
      fixedHeightClass="h-[82dvh] lg:h-[78vh] max-h-[760px]"
      bodyClassName="flex-1 min-h-0 flex flex-col overflow-hidden"
    >
      {student && (
        <>
          {/* Navigasi Tab selalu diam / tidak ikut tergulir */}
          <div className="shrink-0 px-5 pt-3 pb-3 lg:px-6 border-b border-[var(--border)]/70 bg-[var(--sheet-bg)]">
            <SegmentedControl
              ariaLabel="Tab detail santri"
              size="sm"
              value={detailTab}
              onChange={setDetailTab}
              fullWidthOnMobile
              options={[
                {id: 'profil', label: 'Profil', icon: <UserRound className="h-3.5 w-3.5" />},
                {id: 'transaksi', label: 'Transaksi', icon: <Receipt className="h-3.5 w-3.5" />},
                {id: 'keringanan', label: 'Keringanan', icon: <Percent className="h-3.5 w-3.5" />},
                {id: 'deposit', label: 'Deposit', icon: <DepositAmanahIcon className="h-3.5 w-3.5" />},
              ]}
            />
          </div>

          {/* Hanya area konten tab ini yang di-scroll */}
          <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-5 py-4 lg:px-6 lg:py-5 pb-safe">
            {detailTab === 'profil' && (
              <div className="space-y-4 animate-fade-rise">
                {/* Foto Santri Lebar di Atas (Rasio Asli Terjaga Tanpa Gepeng) */}
                <div className="relative overflow-hidden rounded-2xl border border-[var(--border-strong)] bg-gradient-to-br from-[var(--accent-plum-soft)] via-[var(--surface-muted)] to-[var(--accent-primary-soft)]">
                  {student.photoUrl ? (
                    <div className="flex items-center justify-center w-full p-2 sm:p-3">
                      <img
                        src={student.photoUrl}
                        alt={student.fullName}
                        className="w-full max-h-60 sm:max-h-64 rounded-xl object-contain bg-black/15"
                      />
                    </div>
                  ) : (
                    <div className="flex flex-col items-center justify-center py-8 sm:py-10 px-4 text-center">
                      <div className="flex h-20 w-20 items-center justify-center rounded-full bg-[var(--accent-plum-soft)] border border-[var(--border-strong)] font-display text-2xl font-bold text-[var(--accent-plum)] shadow-sm">
                        {student.fullName
                          .split(' ')
                          .slice(0, 2)
                          .map((w) => w[0])
                          .join('')}
                      </div>
                      <span className="mt-2.5 text-[11px] font-medium text-[var(--text-muted)]">
                        Foto profil belum diunggah
                      </span>
                    </div>
                  )}
                  <div className="absolute top-3 right-3">
                    <span
                      className={`inline-flex items-center rounded-full px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide border backdrop-blur-sm ${
                        student.status === 'aktif'
                          ? 'bg-[var(--accent-mint-soft)] border-[var(--accent-mint)]/35 text-[var(--accent-mint)]'
                          : 'bg-[var(--accent-amber-soft)] border-[var(--accent-amber)]/35 text-[var(--accent-amber)]'
                      }`}
                    >
                      {student.status}
                    </span>
                  </div>
                </div>

                {/* Informasi Lengkap di Tengah */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                  <InfoRow label="Nama Lengkap" value={student.fullName} />
                  <InfoRow label="NIS" value={student.nis} mono />
                  <InfoRow label="NIK" value={student.nik} mono />
                  <InfoRow
                    label="Jenis Kelamin"
                    value={student.gender === 'L' ? 'Laki-laki (Putra)' : 'Perempuan (Putri)'}
                  />
                  <InfoRow label="Kelas" value={classMap.get(student.classId) ?? '-'} />
                  <InfoRow label="Kamar" value={roomMap.get(student.roomId) ?? '-'} />
                  <InfoRow label="Tahun Masuk" value={String(student.entryYear)} mono />
                  <InfoRow label="Saldo Deposit" value={formatIDR(student.depositBalance)} mono />
                  <InfoRow label="Wali Santri" value={student.guardianName || '-'} />
                  <InfoRow label="Telepon Wali" value={student.guardianPhone || '-'} mono />
                  <div className="sm:col-span-2">
                    <InfoRow label="Alamat Lengkap" value={student.address || '-'} />
                  </div>
                </div>

                {user.role === 'admin' && onEditProfile && (
                  <MagneticButton
                    variant="primary"
                    className="w-full"
                    onClick={() => {
                      const target = student;
                      onClose();
                      onEditProfile(target);
                    }}
                  >
                    <Pencil className="h-4 w-4" />
                    Edit Profil
                  </MagneticButton>
                )}

                {/* Kartu Identitas Santri: Belakang tampil utama, Depan dapat dibuka dengan tanda panah di kanan */}
                <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface-muted)] p-3.5 sm:p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)]">
                      <IdCard className="h-4 w-4 text-[var(--accent-primary)]" />
                      <span>Kartu Identitas Santri</span>
                    </div>
                    {user.role === 'admin' && onPrintCard && (
                      <button
                        type="button"
                        onClick={() => {
                          const targetId = student.id;
                          onClose();
                          onPrintCard(targetId);
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-strong)] bg-[var(--accent-primary-soft)] px-2.5 py-1 text-[10px] font-bold text-[var(--accent-primary)] hover:brightness-95 cursor-pointer"
                      >
                        <Printer className="h-3 w-3" />
                        <span>Cetak Kartu</span>
                      </button>
                    )}
                  </div>

                  {/* Sisi Belakang / Dalam — Langsung tampil utama dengan QR asli */}
                  <div className="mx-auto w-full max-w-[390px]">
                    <StudentIdCardBack student={student} palette={cardPalette} />
                  </div>

                  {/* Toggle Buka/Tutup Sisi Depan di Bawah (tanda panah di kanan) */}
                  <button
                    type="button"
                    onClick={() => setFrontCardOpen((v) => !v)}
                    aria-expanded={frontCardOpen}
                    className="flex w-full items-center justify-between gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface-solid)] px-3.5 py-2.5 text-left text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--border-strong)] cursor-pointer"
                  >
                    <span className="truncate">
                      {frontCardOpen ? 'Sembunyikan Bagian Depan Kartu' : 'Lihat Bagian Depan Kartu'}
                    </span>
                    <ChevronDown
                      className={`h-4 w-4 shrink-0 text-[var(--text-secondary)] transition-transform duration-200 ${
                        frontCardOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </button>

                  <div className="detail-collapse" data-open={frontCardOpen ? 'true' : 'false'}>
                    <div className="detail-collapse-inner">
                      <div className="pt-1 mx-auto w-full max-w-[390px]">
                        <StudentIdCardFront settings={state.settings} palette={cardPalette} />
                      </div>
                    </div>
                  </div>

                  <p className="text-center text-[11px] text-[var(--text-muted)] leading-relaxed">
                    QR aman untuk pemindaian cepat — hanya memuat token identitas santri tanpa nominal tagihan sensitif.
                  </p>
                </div>
              </div>
            )}

            {detailTab === 'transaksi' && (
              <div className="space-y-4 animate-fade-rise">
                <div>
                  <h3 className="text-xs font-semibold text-[var(--text-secondary)] mb-2">
                    Daftar Tagihan ({selectedBills.length})
                  </h3>
                  <div className="divide-y divide-[var(--border)] rounded-2xl border border-[var(--border)] bg-[var(--surface-muted)]/40">
                    {selectedBills.length === 0 ? (
                      <p className="p-6 text-xs text-[var(--text-muted)] text-center">
                        Belum ada tagihan untuk santri ini.
                      </p>
                    ) : (
                      selectedBills.map((b) => {
                        const rem = getBillRemaining(b);
                        const stInfo = getBillDisplayStatus(b);
                        const stillEst = isBillEstimateStatus(b, state.monthlyRules);
                        const displayTitle = formatDisplayBillTitle(b.title, stillEst);
                        return (
                          <div key={b.id} className="p-3.5 flex items-center justify-between gap-3 text-xs">
                            <div className="min-w-0">
                              <div className="font-medium text-[var(--text-primary)] flex items-center gap-1.5 flex-wrap">
                                <span className="truncate">{displayTitle} {b.periodMonth ? `· ${b.periodMonth}` : ''}</span>
                                {stillEst && (
                                  <span className="inline-flex items-center gap-0.5 rounded-md bg-[var(--accent-amber-soft)] px-1.5 py-0.5 text-[9px] font-bold uppercase text-[var(--accent-amber)] shrink-0">
                                    <Sparkles className="h-2.5 w-2.5" /> Estimasi
                                  </span>
                                )}
                              </div>
                              <div className="text-[var(--text-muted)] mt-0.5 flex flex-wrap items-center gap-1.5">
                                <span>Jatuh tempo {b.dueDate}</span>
                                <BillStatusBadge bill={b} compact />
                              </div>
                            </div>
                            <div className="text-right font-mono tabular-nums shrink-0">
                              <div className="font-semibold text-[var(--text-primary)]">
                                {formatIDR(getBillNetAmount(b))}
                              </div>
                              <div
                                className={
                                  stInfo.isWaived
                                    ? 'text-[var(--accent-plum)] font-semibold'
                                    : rem > 0
                                    ? 'text-[var(--accent-primary)]'
                                    : 'text-[var(--accent-mint)]'
                                }
                              >
                                {stInfo.isWaived ? 'Dibebaskan' : rem > 0 ? `Sisa ${formatIDR(rem)}` : 'Lunas'}
                              </div>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
                {showPayButton && onPayStudent && (
                  <MagneticButton
                    variant="mint"
                    className="w-full"
                    onClick={() => {
                      const targetId = student.id;
                      onClose();
                      onPayStudent(targetId);
                    }}
                  >
                    <CreditCard className="h-4 w-4" />
                    Lanjut ke Pembayaran Santri
                    {student.status !== 'aktif' && unpaidCount > 0 ? ` (${unpaidCount} Tagihan)` : ''}
                  </MagneticButton>
                )}
                <div>
                  <h3 className="text-xs font-semibold text-[var(--text-secondary)] mb-2">
                    Riwayat Pembayaran ({selectedPayments.length})
                  </h3>
                  <div className="divide-y divide-[var(--border)] rounded-2xl border border-[var(--border)] bg-[var(--surface-muted)]/40">
                    {selectedPayments.length === 0 ? (
                      <p className="p-6 text-xs text-[var(--text-muted)] text-center">
                        Belum ada riwayat pembayaran.
                      </p>
                    ) : (
                      selectedPayments.map((p) => (
                        <div key={p.id} className="p-3.5 flex items-center justify-between gap-3 text-xs">
                          <div className="min-w-0">
                            <div className="font-mono font-semibold text-[var(--text-primary)] truncate">
                              {p.receiptNo}
                            </div>
                            <div className="text-[var(--text-muted)] mt-0.5">
                              {formatDateWIB(p.paidAt, true)} · {p.method} · {p.status}
                            </div>
                          </div>
                          <div className="font-mono font-bold tabular-nums text-[var(--text-primary)] shrink-0">
                            {formatIDR(p.cashAmount + p.depositUsed)}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>
            )}

            {detailTab === 'keringanan' && (
              <div className="space-y-3 animate-fade-rise min-h-full">
                {showAddConcessionButton && onAddConcession && (
                  <MagneticButton
                    variant="primary"
                    className="w-full"
                    onClick={() => {
                      const targetId = student.id;
                      onClose();
                      onAddConcession(targetId);
                    }}
                  >
                    <Percent className="h-4 w-4" />
                    Tambahkan Keringanan
                  </MagneticButton>
                )}
                <div className="divide-y divide-[var(--border)] rounded-2xl border border-[var(--border)] bg-[var(--surface-muted)]/40">
                  {selectedConcessions.length === 0 ? (
                    <div className="p-10 text-center space-y-2">
                      <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--surface-muted)] text-[var(--text-muted)]">
                        <Percent className="h-5 w-5" />
                      </span>
                      <div className="text-xs font-semibold text-[var(--text-primary)]">
                        Belum Ada Keringanan Aktif
                      </div>
                      <p className="text-[11px] text-[var(--text-muted)] max-w-xs mx-auto leading-relaxed">
                        Santri ini saat ini tidak memiliki aturan potongan biaya atau keringanan aktif.
                      </p>
                    </div>
                  ) : (
                    selectedConcessions.map((c) => (
                      <div key={c.id} className="p-4 text-xs space-y-1">
                        <div className="flex items-center justify-between gap-3">
                          <span className="font-semibold text-[var(--text-primary)]">{c.billName}</span>
                          <span
                            className={`font-mono font-bold shrink-0 ${
                              c.isActive ? 'text-[var(--accent-mint)]' : 'text-[var(--text-muted)] line-through'
                            }`}
                          >
                            {c.concessionType === 'persentase'
                              ? `${c.value}% (dari nominal terbaru)`
                              : formatIDR(c.value)}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-2 text-[11px] text-[var(--text-muted)]">
                          <span>
                            Berlaku: {c.startDate} s.d. {c.endDate ?? 'Seterusnya'}
                          </span>
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                              c.isActive
                                ? 'bg-[var(--accent-mint-soft)] text-[var(--accent-mint)]'
                                : 'bg-[var(--surface-muted)] text-[var(--text-muted)]'
                            }`}
                          >
                            {c.isActive ? 'Aktif' : 'Nonaktif'}
                          </span>
                        </div>
                        <p className="text-[var(--text-muted)] leading-relaxed">{c.notes || 'Tidak ada keterangan tambahan.'}</p>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}

            {detailTab === 'deposit' && (
              <div className="space-y-3.5 animate-fade-rise">
                <div className="rounded-2xl border border-[var(--accent-mint)]/25 bg-[var(--accent-mint-soft)] p-4 flex items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-medium text-[var(--text-secondary)]">
                      Saldo Deposit Tersedia
                    </div>
                    <div className="mt-0.5 font-mono text-2xl font-bold tabular-nums text-[var(--accent-mint)]">
                      {formatIDR(student.depositBalance)}
                    </div>
                  </div>
                  <DepositAmanahIcon className="h-9 w-9 text-[var(--accent-mint)] shrink-0" />
                </div>
                <div className="divide-y divide-[var(--border)] rounded-2xl border border-[var(--border)] bg-[var(--surface-muted)]/40">
                  {selectedLedger.length === 0 ? (
                    <div className="p-8 text-center space-y-1.5">
                      <div className="text-xs font-semibold text-[var(--text-primary)]">
                        Belum Ada Mutasi Deposit
                      </div>
                      <p className="text-[11px] text-[var(--text-muted)]">
                        Deposit terbentuk otomatis dari kelebihan bayar saat nominal tagihan turun.
                      </p>
                    </div>
                  ) : (
                    selectedLedger.map((d) => (
                      <div key={d.id} className="p-3.5 text-xs space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold capitalize text-[var(--text-primary)]">
                            {d.txType.replaceAll('_', ' ')}
                          </span>
                          <span className="font-mono font-bold tabular-nums text-[var(--accent-mint)] shrink-0">
                            {formatIDR(d.amount)}
                          </span>
                        </div>
                        <div className="text-[var(--text-muted)] leading-relaxed">{d.reason}</div>
                        <div className="font-mono text-[11px] text-[var(--text-muted)]">
                          Saldo: {formatIDR(d.balanceBefore)} → {formatIDR(d.balanceAfter)}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>
        </>
      )}
    </BottomSheet>
  );
};
