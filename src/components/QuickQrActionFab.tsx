import React, {useState} from 'react';
import {
  CreditCard,
  FileSpreadsheet,
  IdCard,
  Percent,
  QrCode,
  UserRound,
} from 'lucide-react';
import type {AppStateSnapshot, Student, UserProfile} from '../types';
import {formatIDR, getBillRemaining} from '../lib/format';
import {BottomSheet, DepositAmanahIcon} from './MotionUI';
import {useQrScanner} from './QrScannerModal';

export interface QuickQrActionFabProps {
  state: AppStateSnapshot;
  user: UserProfile;
  onPayStudent: (studentId: string) => void;
  onOpenBills: (student: Student) => void;
  onOpenDeposit: (student: Student) => void;
  onOpenDetail: (student: Student) => void;
  onAddConcession?: (studentId: string) => void;
  onPrintCard?: (studentId: string) => void;
}

/**
 * Tombol mengambang "Scan QR Cepat" khusus HP pada halaman Dashboard.
 * Setelah kartu/stiker santri dipindai, langsung menampilkan panel aksi cepat sesuai peran.
 */
export const QuickQrActionFab: React.FC<QuickQrActionFabProps> = ({
  state,
  user,
  onPayStudent,
  onOpenBills,
  onOpenDeposit,
  onOpenDetail,
  onAddConcession,
  onPrintCard,
}) => {
  const {openScanner} = useQrScanner();
  const [scannedStudent, setScannedStudent] = useState<Student | null>(null);

  const classMap = new Map(state.classes.map((c) => [c.id, c.name]));
  const roomMap = new Map(state.rooms.map((r) => [r.id, r.name]));

  const handleOpenQuickScan = () => {
    openScanner({
      title: 'Scan QR Cepat',
      subtitle: 'Pindai kartu atau stiker santri untuk memilih aksi langsung.',
      onDetected: (student) => {
        setScannedStudent(student);
      },
    });
  };

  const unpaidBills = scannedStudent
    ? state.bills.filter((b) => b.studentId === scannedStudent.id && b.status !== 'batal' && getBillRemaining(b) > 0)
    : [];
  const totalUnpaid = unpaidBills.reduce((sum, b) => sum + getBillRemaining(b), 0);

  const canPay = user.role === 'admin' || user.role === 'petugas';
  const isAdmin = user.role === 'admin';

  const closeAndRun = (fn: () => void) => {
    setScannedStudent(null);
    fn();
  };

  return (
    <>
      <button
        type="button"
        onClick={handleOpenQuickScan}
        aria-label="Scan QR Cepat Santri"
        title="Scan QR Cepat"
        style={{
          bottom: 'calc(5rem + env(safe-area-inset-bottom, 0px))',
        }}
        className="fixed right-4 z-30 md:hidden inline-flex h-13 items-center gap-2 rounded-full bg-[var(--accent-primary)] pl-4 pr-4.5 text-[var(--accent-primary-text)] shadow-[0_10px_28px_-6px_rgba(0,0,0,0.45)] ring-2 ring-white/20 active:scale-95 transition-transform cursor-pointer no-print"
      >
        <QrCode className="h-5 w-5" />
        <span className="text-xs font-bold tracking-tight whitespace-nowrap">Scan QR</span>
      </button>

      <BottomSheet
        open={Boolean(scannedStudent)}
        onClose={() => setScannedStudent(null)}
        title={scannedStudent?.fullName ?? 'Santri Ditemukan'}
        subtitle={
          scannedStudent
            ? `${scannedStudent.nis} · ${classMap.get(scannedStudent.classId) ?? '-'} · ${roomMap.get(scannedStudent.roomId) ?? '-'}`
            : ''
        }
        maxWidthClass="max-w-md"
      >
        {scannedStudent && (
          <div className="space-y-4">
            {/* Ringkasan Singkat Santri */}
            <div className="flex items-center gap-3 rounded-2xl border border-[var(--border)] bg-[var(--surface-muted)] p-3.5">
              {scannedStudent.photoUrl ? (
                <img
                  src={scannedStudent.photoUrl}
                  alt={scannedStudent.fullName}
                  className="h-14 w-14 shrink-0 rounded-2xl object-cover border border-[var(--border)]"
                />
              ) : (
                <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-[var(--accent-plum-soft)] font-display text-lg font-bold text-[var(--accent-plum)]">
                  {scannedStudent.fullName
                    .split(' ')
                    .slice(0, 2)
                    .map((w) => w[0])
                    .join('')}
                </div>
              )}
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex items-center gap-1.5">
                  <span className="text-sm font-bold text-[var(--text-primary)] truncate">
                    {scannedStudent.fullName}
                  </span>
                  {scannedStudent.status !== 'aktif' && (
                    <span className="shrink-0 rounded-md bg-[var(--accent-amber-soft)] px-1.5 py-0.5 text-[9px] font-bold uppercase text-[var(--accent-amber)]">
                      {scannedStudent.status}
                    </span>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-2 pt-0.5">
                  <div className="rounded-lg bg-[var(--surface-solid)] px-2.5 py-1.5 border border-[var(--border)]">
                    <div className="text-[9.5px] uppercase text-[var(--text-muted)]">Belum Lunas</div>
                    <div className="font-mono text-[11px] font-bold text-[var(--accent-primary)]">
                      {unpaidBills.length > 0 ? `${unpaidBills.length} · ${formatIDR(totalUnpaid)}` : 'Lunas'}
                    </div>
                  </div>
                  <div className="rounded-lg bg-[var(--surface-solid)] px-2.5 py-1.5 border border-[var(--border)]">
                    <div className="text-[9.5px] uppercase text-[var(--text-muted)]">Deposit</div>
                    <div className="font-mono text-[11px] font-bold text-[var(--accent-mint)]">
                      {formatIDR(scannedStudent.depositBalance)}
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Grid Aksi Cepat */}
            <div className="grid grid-cols-2 gap-2.5">
              {canPay && (
                <button
                  type="button"
                  onClick={() => closeAndRun(() => onPayStudent(scannedStudent.id))}
                  className="flex items-center gap-2.5 rounded-2xl bg-[var(--accent-primary)] p-3.5 text-left text-[var(--accent-primary-text)] shadow-sm active:scale-[0.98] cursor-pointer"
                >
                  <CreditCard className="h-5 w-5 shrink-0" />
                  <div className="min-w-0">
                    <div className="text-xs font-bold leading-tight">Bayar</div>
                    <div className="text-[10px] opacity-85 truncate">Input pembayaran</div>
                  </div>
                </button>
              )}

              <button
                type="button"
                onClick={() => closeAndRun(() => onOpenBills(scannedStudent))}
                className="flex items-center gap-2.5 rounded-2xl border border-[var(--border-strong)] bg-[var(--surface-muted)] p-3.5 text-left text-[var(--text-primary)] hover:border-[var(--accent-primary)] active:scale-[0.98] cursor-pointer"
              >
                <FileSpreadsheet className="h-5 w-5 shrink-0 text-[var(--accent-amber)]" />
                <div className="min-w-0">
                  <div className="text-xs font-bold leading-tight">Lihat Tagihan</div>
                  <div className="text-[10px] text-[var(--text-muted)] truncate">Semua tagihan santri</div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => closeAndRun(() => onOpenDeposit(scannedStudent))}
                className="flex items-center gap-2.5 rounded-2xl border border-[var(--border-strong)] bg-[var(--surface-muted)] p-3.5 text-left text-[var(--text-primary)] hover:border-[var(--accent-primary)] active:scale-[0.98] cursor-pointer"
              >
                <DepositAmanahIcon className="h-5 w-5 shrink-0 text-[var(--accent-mint)]" />
                <div className="min-w-0">
                  <div className="text-xs font-bold leading-tight">Deposit</div>
                  <div className="text-[10px] text-[var(--text-muted)] truncate">Saldo &amp; mutasi</div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => closeAndRun(() => onOpenDetail(scannedStudent))}
                className="flex items-center gap-2.5 rounded-2xl border border-[var(--border-strong)] bg-[var(--surface-muted)] p-3.5 text-left text-[var(--text-primary)] hover:border-[var(--accent-primary)] active:scale-[0.98] cursor-pointer"
              >
                <UserRound className="h-5 w-5 shrink-0 text-[var(--accent-plum)]" />
                <div className="min-w-0">
                  <div className="text-xs font-bold leading-tight">Detail Santri</div>
                  <div className="text-[10px] text-[var(--text-muted)] truncate">Profil &amp; riwayat</div>
                </div>
              </button>

              {isAdmin && onAddConcession && (
                <button
                  type="button"
                  onClick={() => closeAndRun(() => onAddConcession(scannedStudent.id))}
                  className="flex items-center gap-2.5 rounded-2xl border border-[var(--border)] bg-[var(--surface-muted)] p-3 text-left text-[var(--text-primary)] hover:border-[var(--border-strong)] active:scale-[0.98] cursor-pointer"
                >
                  <Percent className="h-4 w-4 shrink-0 text-[var(--accent-primary)]" />
                  <span className="text-xs font-semibold truncate">Keringanan</span>
                </button>
              )}

              {isAdmin && onPrintCard && (
                <button
                  type="button"
                  onClick={() => closeAndRun(() => onPrintCard(scannedStudent.id))}
                  className="flex items-center gap-2.5 rounded-2xl border border-[var(--border)] bg-[var(--surface-muted)] p-3 text-left text-[var(--text-primary)] hover:border-[var(--border-strong)] active:scale-[0.98] cursor-pointer"
                >
                  <IdCard className="h-4 w-4 shrink-0 text-[var(--accent-mint)]" />
                  <span className="text-xs font-semibold truncate">Cetak Kartu</span>
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={handleOpenQuickScan}
              className="w-full inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-dashed border-[var(--border-strong)] text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--accent-primary)] hover:border-[var(--accent-primary)] cursor-pointer"
            >
              <QrCode className="h-4 w-4" /> Scan Santri Lain
            </button>
          </div>
        )}
      </BottomSheet>
    </>
  );
};
