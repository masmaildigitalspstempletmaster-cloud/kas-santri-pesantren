import React, {useEffect, useMemo, useState} from 'react';
import {createPortal} from 'react-dom';
import {Eye, ShieldCheck, UserRound, X} from 'lucide-react';
import type {AppStateSnapshot, Student, UserProfile} from '../types';
import {formatIDR, getBillRemaining} from '../lib/format';
import {registerBackOverlay} from '../lib/backNavigation';

export type QuickEntityPayload =
  | {
      kind: 'student';
      studentId?: string;
      studentName?: string;
      originRect: {left: number; top: number; width: number; height: number};
    }
  | {
      kind: 'user';
      userId?: string;
      userName?: string;
      originRect: {left: number; top: number; width: number; height: number};
    };

interface QuickEntityPopoverProps {
  payload: QuickEntityPayload | null;
  state: AppStateSnapshot;
  onClose: () => void;
}

/**
 * Kartu detail persegi mengambang (tidak menempel ke sisi layar mana pun) yang
 * muncul membesar dari titik kecil tepat di posisi tombol ikon mata pada nama
 * Santri atau Petugas — tanpa menutup panel detail aktivitas di belakangnya.
 */
export const QuickEntityPopover: React.FC<QuickEntityPopoverProps> = ({
  payload,
  state,
  onClose,
}) => {
  const [phase, setPhase] = useState<'closed' | 'enter' | 'open' | 'exit'>('closed');
  const [renderPayload, setRenderPayload] = useState<QuickEntityPayload | null>(null);

  useEffect(() => {
    if (payload) {
      setRenderPayload(payload);
      setPhase('enter');
      const raf = window.requestAnimationFrame(() => {
        window.requestAnimationFrame(() => {
          setPhase('open');
        });
      });
      return () => window.cancelAnimationFrame(raf);
    }
    if (renderPayload) {
      setPhase('exit');
      const t = window.setTimeout(() => {
        setRenderPayload(null);
        setPhase('closed');
      }, 210);
      return () => window.clearTimeout(t);
    }
  }, [payload]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!payload) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [payload, onClose]);

  useEffect(() => {
    if (!payload) return;
    return registerBackOverlay(onClose);
  }, [payload, onClose]);

  const classMap = useMemo(() => new Map(state.classes.map((c) => [c.id, c.name])), [state.classes]);
  const roomMap = useMemo(() => new Map(state.rooms.map((r) => [r.id, r.name])), [state.rooms]);

  const student: Student | undefined = useMemo(() => {
    if (!renderPayload || renderPayload.kind !== 'student') return undefined;
    if (renderPayload.studentId) {
      const byId = state.students.find((s) => s.id === renderPayload.studentId);
      if (byId) return byId;
    }
    if (renderPayload.studentName) {
      const target = renderPayload.studentName.trim().toLowerCase();
      return state.students.find((s) => s.fullName.trim().toLowerCase() === target);
    }
    return undefined;
  }, [renderPayload, state.students]);

  const officer: UserProfile | undefined = useMemo(() => {
    if (!renderPayload || renderPayload.kind !== 'user') return undefined;
    if (renderPayload.userId) {
      const byId = state.users.find((u) => u.id === renderPayload.userId);
      if (byId) return byId;
    }
    if (renderPayload.userName) {
      const target = renderPayload.userName.trim().toLowerCase();
      return state.users.find((u) => u.fullName.trim().toLowerCase() === target);
    }
    return undefined;
  }, [renderPayload, state.users]);

  const studentUnpaidTotal = useMemo(() => {
    if (!student) return 0;
    return state.bills
      .filter((b) => b.studentId === student.id && b.status !== 'batal')
      .reduce((sum, b) => sum + getBillRemaining(b), 0);
  }, [student, state.bills]);

  if (!renderPayload || phase === 'closed' || typeof document === 'undefined') return null;

  // Hitung offset translasi dari tengah layar menuju titik ikon mata
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const originX = renderPayload.originRect.left + renderPayload.originRect.width / 2;
  const originY = renderPayload.originRect.top + renderPayload.originRect.height / 2;
  const deltaX = originX - vw / 2;
  const deltaY = originY - vh / 2;

  const isVisible = phase === 'open';
  const cardTransform = isVisible
    ? 'translate3d(0px, 0px, 0) scale(1)'
    : `translate3d(${deltaX.toFixed(1)}px, ${deltaY.toFixed(1)}px, 0) scale(0.08)`;

  return createPortal(
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center p-5 sm:p-6 no-print"
      role="dialog"
      aria-modal="true"
      aria-label={renderPayload.kind === 'student' ? 'Detail Santri' : 'Detail Pengguna'}
    >
      {/* Backdrop transparan ringan agar detail aktivitas di belakang tetap terlihat */}
      <div
        onClick={onClose}
        className={`absolute inset-0 bg-black/40 backdrop-blur-[2px] transition-opacity duration-200 ${
          isVisible ? 'opacity-100' : 'opacity-0'
        }`}
      />

      {/* Kotak Persegi Mengambang (tidak menempel ke tepi mana pun) */}
      <div
        style={{
          transform: cardTransform,
          opacity: isVisible ? 1 : 0,
          transition: isVisible
            ? 'transform 280ms cubic-bezier(0.16, 1, 0.3, 1), opacity 220ms ease-out'
            : 'transform 200ms cubic-bezier(0.4, 0, 1, 1), opacity 160ms ease-in',
          transformOrigin: 'center center',
        }}
        className="relative z-10 w-full max-w-[340px] sm:max-w-[390px] aspect-square max-h-[82dvh] rounded-3xl border border-[var(--border-strong)] bg-[var(--sheet-bg)] shadow-2xl flex flex-col overflow-hidden"
      >
        {/* Header ringkas */}
        <div className="shrink-0 px-4 py-3 border-b border-[var(--border)] flex items-center justify-between gap-2 bg-[var(--surface-solid)]/80">
          <div className="flex items-center gap-2 min-w-0">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-plum-soft)] text-[var(--accent-plum)]">
              {renderPayload.kind === 'student' ? (
                <UserRound className="h-4 w-4" />
              ) : (
                <ShieldCheck className="h-4 w-4" />
              )}
            </span>
            <div className="min-w-0">
              <div className="font-display text-sm font-bold text-[var(--text-primary)] truncate">
                {renderPayload.kind === 'student'
                  ? student?.fullName ?? renderPayload.studentName ?? 'Detail Santri'
                  : officer?.fullName ?? renderPayload.userName ?? 'Detail Pengguna'}
              </div>
              <div className="text-[10px] text-[var(--text-muted)] truncate">
                {renderPayload.kind === 'student' ? 'Ringkasan Profil Santri' : 'Ringkasan Akun Pengguna'}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup detail mengambang"
            className="submenu-icon-btn flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--surface-muted)] text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Isi persegi yang dapat di-scroll bila perlu */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 text-xs space-y-3">
          {renderPayload.kind === 'student' ? (
            student ? (
              <>
                <div className="flex items-center gap-3">
                  {student.photoUrl ? (
                    <img
                      src={student.photoUrl}
                      alt={student.fullName}
                      className="h-14 w-14 shrink-0 rounded-2xl object-cover border border-[var(--border)]"
                    />
                  ) : (
                    <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-[var(--accent-plum-soft)] border border-[var(--border-strong)] font-display text-base font-bold text-[var(--accent-plum)]">
                      {student.fullName
                        .split(' ')
                        .slice(0, 2)
                        .map((w) => w[0])
                        .join('')}
                    </div>
                  )}
                  <div className="min-w-0 space-y-0.5">
                    <span
                      className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                        student.status === 'aktif'
                          ? 'bg-[var(--accent-mint-soft)] text-[var(--accent-mint)]'
                          : 'bg-[var(--accent-amber-soft)] text-[var(--accent-amber)]'
                      }`}
                    >
                      {student.status}
                    </span>
                    <div className="font-mono text-[11px] font-semibold text-[var(--text-primary)] truncate">
                      NIS: {student.nis}
                    </div>
                    <div className="font-mono text-[10px] text-[var(--text-muted)] truncate">
                      NIK: {student.nik}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <MiniInfo label="Kelas" value={classMap.get(student.classId) ?? '-'} />
                  <MiniInfo label="Kamar" value={roomMap.get(student.roomId) ?? '-'} />
                  <MiniInfo
                    label="Jenis Kelamin"
                    value={student.gender === 'L' ? 'Laki-laki' : 'Perempuan'}
                  />
                  <MiniInfo label="Tahun Masuk" value={String(student.entryYear)} mono />
                  <MiniInfo
                    label="Saldo Deposit"
                    value={formatIDR(student.depositBalance)}
                    mono
                    tone="mint"
                  />
                  <MiniInfo
                    label="Sisa Tagihan"
                    value={formatIDR(studentUnpaidTotal)}
                    mono
                    tone={studentUnpaidTotal > 0 ? 'coral' : 'mint'}
                  />
                  <MiniInfo label="Wali Santri" value={student.guardianName || '-'} />
                  <MiniInfo label="Telp Wali" value={student.guardianPhone || '-'} mono />
                  <div className="col-span-2">
                    <MiniInfo label="Alamat" value={student.address || '-'} />
                  </div>
                </div>
              </>
            ) : (
              <div className="h-full flex items-center justify-center text-center text-[var(--text-muted)] p-4">
                Data lengkap santri tidak ditemukan di daftar aktif/arsip saat ini.
              </div>
            )
          ) : officer ? (
            <div className="grid grid-cols-2 gap-2">
              <div className="col-span-2 flex items-center justify-between rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-2.5">
                <div>
                  <div className="text-[10px] text-[var(--text-muted)]">Peran</div>
                  <div className="font-display font-bold capitalize text-[var(--accent-plum)]">
                    {officer.role}
                    {officer.isFirstAdmin ? ' · Utama' : ''}
                  </div>
                </div>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                    officer.isActive
                      ? 'bg-[var(--accent-mint-soft)] text-[var(--accent-mint)]'
                      : 'bg-[var(--accent-danger-soft)] text-[var(--accent-danger)]'
                  }`}
                >
                  {officer.isActive ? 'Aktif' : 'Nonaktif'}
                </span>
              </div>
              <div className="col-span-2">
                <MiniInfo label="Nama Lengkap" value={officer.fullName} />
              </div>
              <MiniInfo label="Username" value={officer.username} mono />
              <MiniInfo label="Telepon" value={officer.phone || '-'} mono />
              <div className="col-span-2">
                <MiniInfo label="Email" value={officer.email} mono />
              </div>
              <div className="col-span-2">
                <MiniInfo
                  label="Status Kata Sandi"
                  value={
                    officer.mustChangePassword
                      ? 'Wajib ganti saat login pertama'
                      : 'Sudah diperbarui'
                  }
                />
              </div>
            </div>
          ) : (
            <div className="h-full flex items-center justify-center text-center text-[var(--text-muted)] p-4">
              Data pengguna &ldquo;{renderPayload.userName ?? '-'}&rdquo; tidak ditemukan pada daftar pengguna.
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
};

const MiniInfo: React.FC<{
  label: string;
  value: string;
  mono?: boolean;
  tone?: 'default' | 'mint' | 'coral';
}> = ({label, value, mono, tone = 'default'}) => (
  <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] px-2.5 py-2 min-w-0">
    <div className="text-[10px] text-[var(--text-muted)] truncate">{label}</div>
    <div
      className={`mt-0.5 text-[11px] font-semibold break-words ${mono ? 'font-mono tabular-nums' : ''} ${
        tone === 'mint'
          ? 'text-[var(--accent-mint)]'
          : tone === 'coral'
          ? 'text-[var(--accent-primary)]'
          : 'text-[var(--text-primary)]'
      }`}
    >
      {value}
    </div>
  </div>
);

/**
 * Helper baris nilai dengan ikon mata di sebelah kanan sejajar nama Santri/Petugas.
 */
export const EntityNameWithEye: React.FC<{
  name: string;
  ariaLabel: string;
  onInspect: (rect: DOMRect) => void;
  className?: string;
}> = ({name, ariaLabel, onInspect, className = ''}) => (
  <span className={`inline-flex items-center justify-between gap-2 w-full min-w-0 ${className}`}>
    <span className="truncate">{name}</span>
    <button
      type="button"
      aria-label={ariaLabel}
      title={ariaLabel}
      onClick={(e) => {
        e.stopPropagation();
        onInspect(e.currentTarget.getBoundingClientRect());
      }}
      className="submenu-icon-btn inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-[var(--accent-plum-soft)] text-[var(--accent-plum)] hover:brightness-95 cursor-pointer"
    >
      <Eye className="h-3.5 w-3.5" />
    </button>
  </span>
);

export interface QuickEntityContextValue {
  inspectStudent: (params: {studentId?: string; studentName?: string; rect: DOMRect}) => void;
  inspectUser: (params: {userId?: string; userName?: string; rect: DOMRect}) => void;
  close: () => void;
}

const QuickEntityContext = React.createContext<QuickEntityContextValue>({
  inspectStudent: () => {},
  inspectUser: () => {},
  close: () => {},
});

export const useQuickEntity = () => React.useContext(QuickEntityContext);

export const QuickEntityProvider: React.FC<{
  state: AppStateSnapshot;
  children: React.ReactNode;
}> = ({state, children}) => {
  const [payload, setPayload] = useState<QuickEntityPayload | null>(null);

  const value = useMemo<QuickEntityContextValue>(
    () => ({
      inspectStudent: ({studentId, studentName, rect}) =>
        setPayload({
          kind: 'student',
          studentId,
          studentName,
          originRect: {left: rect.left, top: rect.top, width: rect.width, height: rect.height},
        }),
      inspectUser: ({userId, userName, rect}) =>
        setPayload({
          kind: 'user',
          userId,
          userName,
          originRect: {left: rect.left, top: rect.top, width: rect.width, height: rect.height},
        }),
      close: () => setPayload(null),
    }),
    []
  );

  return (
    <QuickEntityContext.Provider value={value}>
      {children}
      <QuickEntityPopover payload={payload} state={state} onClose={() => setPayload(null)} />
    </QuickEntityContext.Provider>
  );
};

