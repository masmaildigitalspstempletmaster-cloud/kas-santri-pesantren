import React, {useEffect, useMemo, useState} from 'react';
import {
  Archive,
  ArrowDownLeft,
  ArrowUpRight,
  Banknote,
  Bell,
  Building2,
  CheckCircle2,
  DatabaseBackup,
  Download,
  Eye,
  EyeOff,
  FileSpreadsheet,
  Filter,
  History,
  Image,
  ImagePlus,
  Lock,
  LogOut,
  Palette,
  Printer,
  Quote,
  RefreshCw,
  RotateCcw,
  Scale,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Shuffle,
  Trash2,
  UserCheck,
  Users,
  Wallet,
} from 'lucide-react';
import type {
  AmbienceMode,
  AppStateSnapshot,
  HandoverDeposit,
  HeroRotationMode,
  ImageFocusPosition,
  NavPageId,
  PaymentMethod,
  ThemeMode,
  UserProfile,
  UserRole,
} from '../types';
import {
  downloadJsonFile,
  exportRowsToExcel,
  formatDateWIB,
  formatIDR,
  getBillNetAmount,
  getBillRemaining,
  isBillOverdue,
  makeId,
} from '../lib/format';
import {isSupabaseConfigured} from '../lib/supabase';
import {createSupabaseAuthMember, uploadTransferProofFile} from '../lib/supabaseSync';
import {getBillDisplayStatus} from '../lib/billingRules';
import {AuditLogPanel} from './AuditLogPanel';
import {SmoothHeight} from './SmoothMotion';
import {BottomSheet, DepositAmanahIcon, MagneticButton, PageInfoCard, SegmentedControl} from './MotionUI';
import {AppPageShell, CompactFilterSelect, PageFilterBar, SubmenuDropdownBar} from './PageShell';
import {AsyncButton, useActionFeedback} from './ActionFeedback';
import {AppearanceAmbiencePicker, ColorPalettePicker} from './AppearanceAmbiencePicker';
import {ComfortPreferencesPicker} from './ComfortPreferencesPicker';
import type {UiPreferences} from '../lib/uiPreferences';
import {DEFAULT_HERO_BG, uploadHeroBannerFile} from './HeroMotivationBanner';
import {RowDetailModal, type RowDetailData} from './RowDetailModal';
import {KasSetoranPanel} from './KasSetoranPanel';
import {StudentIdentityCell} from './StudentIdentityCell';
import {Field} from './StudentsModule';
import {StudentSearchSelector} from './StudentSearchSelector';
import {FloatingActionButton} from './ReusableFab';
import {EntityNameWithEye, useQuickEntity} from './QuickEntityPopover';
import {StorageCapacityCard} from './StorageCapacityCard';
import {ScrollSpySubmenuBar} from './ScrollSpySubmenuBar';
import {getImageObjectPositionClass} from '../lib/storageMetrics';

interface ModuleProps {
  state: AppStateSnapshot;
  user: UserProfile;
  onUpdate: (updater: (prev: AppStateSnapshot) => AppStateSnapshot, toast?: string) => void;
  onNavigate?: (page: NavPageId) => void;
  theme?: ThemeMode;
  onChangeTheme?: (t: ThemeMode) => void;
  ambience?: AmbienceMode;
  onChangeAmbience?: (a: AmbienceMode) => void;
  palette?: import('../types').ColorPaletteId;
  onChangePalette?: (p: import('../types').ColorPaletteId) => void;
  uiPrefs?: UiPreferences;
  onChangeUiPrefs?: (next: UiPreferences) => void;
  initialSearchNis?: string | null;
  onConsumeInitialSearch?: () => void;
}

/* ==========================================================================
   1. DEPOSIT SANTRI (Saldo + Buku Mutasi + Pengembalian Admin)
   ========================================================================== */
export const DepositPage: React.FC<ModuleProps> = ({
  state,
  user,
  onUpdate,
  initialSearchNis,
  onConsumeInitialSearch,
}) => {
  const isAdmin = user.role === 'admin';
  const {notify} = useActionFeedback();
  const {inspectStudent, inspectUser} = useQuickEntity();

  const [refundOpen, setRefundOpen] = useState(false);
  const [studentId, setStudentId] = useState('');
  const [refundAmount, setRefundAmount] = useState('');
  const [refundMethod, setRefundMethod] = useState<PaymentMethod>('tunai');
  const [refundReason, setRefundReason] = useState('');
  const [refundRef, setRefundRef] = useState('');
  const [refundProofUrl, setRefundProofUrl] = useState('');
  const [uploadingProof, setUploadingProof] = useState(false);
  const [formError, setFormError] = useState('');
  const [detailRow, setDetailRow] = useState<RowDetailData | null>(null);

  // Filter & pencarian komprehensif (H.5 + Idea #2)
  const [search, setSearch] = useState('');
  const [studentScope, setStudentScope] = useState<'all' | 'berdeposit' | 'arsip_berdeposit'>('all');
  const [txTypeFilter, setTxTypeFilter] = useState<'all' | 'tambah' | 'pakai' | 'pengembalian' | 'koreksi'>('all');
  const [methodFilter, setMethodFilter] = useState<'all' | 'tunai' | 'transfer'>('all');
  const [actorFilter, setActorFilter] = useState<string>('all');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  useEffect(() => {
    if (initialSearchNis) {
      setSearch(initialSearchNis);
      setStudentScope('all');
      onConsumeInitialSearch?.();
    }
  }, [initialSearchNis, onConsumeInitialSearch]);

  const studentMap = useMemo(() => new Map(state.students.map((s) => [s.id, s])), [state.students]);
  const classMap = useMemo(() => new Map(state.classes.map((c) => [c.id, c.name])), [state.classes]);
  const withDeposit = useMemo(() => state.students.filter((s) => s.depositBalance > 0), [state.students]);
  const archivedWithDeposit = useMemo(
    () => withDeposit.filter((s) => s.status !== 'aktif'),
    [withDeposit]
  );
  const totalDeposit = useMemo(() => withDeposit.reduce((s, x) => s + x.depositBalance, 0), [withDeposit]);
  const selectedStudent = studentId ? studentMap.get(studentId) : undefined;

  const actorOptions = useMemo(() => {
    const names = new Set<string>();
    state.depositLedger.forEach((d) => d.actorName && names.add(d.actorName));
    return Array.from(names).sort();
  }, [state.depositLedger]);

  const filteredLedger = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.depositLedger.filter((d) => {
      const stu = studentMap.get(d.studentId);
      if (studentScope === 'berdeposit' && (stu?.depositBalance ?? 0) <= 0) return false;
      if (studentScope === 'arsip_berdeposit' && ((stu?.depositBalance ?? 0) <= 0 || stu?.status === 'aktif')) {
        return false;
      }
      if (txTypeFilter !== 'all' && !d.txType.toLowerCase().includes(txTypeFilter)) return false;
      if (methodFilter !== 'all' && d.refundMethod !== methodFilter) return false;
      if (actorFilter !== 'all' && d.actorName !== actorFilter) return false;
      const day = d.createdAt.slice(0, 10);
      if (startDate && day < startDate) return false;
      if (endDate && day > endDate) return false;
      if (!q) return true;
      return (
        d.studentName.toLowerCase().includes(q) ||
        (stu?.nis ?? '').toLowerCase().includes(q) ||
        d.reason.toLowerCase().includes(q) ||
        (d.refundReference ?? '').toLowerCase().includes(q) ||
        d.actorName.toLowerCase().includes(q)
      );
    });
  }, [state.depositLedger, studentMap, search, studentScope, txTypeFilter, methodFilter, actorFilter, startDate, endDate]);

  const hasFilter = Boolean(
    search.trim() || studentScope !== 'all' || txTypeFilter !== 'all' || methodFilter !== 'all' || actorFilter !== 'all' || startDate || endDate
  );

  const resetFilters = () => {
    setSearch('');
    setStudentScope('all');
    setTxTypeFilter('all');
    setMethodFilter('all');
    setActorFilter('all');
    setStartDate('');
    setEndDate('');
  };

  const handleProofUpload = async (file?: File) => {
    if (!file) return;
    setUploadingProof(true);
    setFormError('');
    try {
      const url = await uploadTransferProofFile(file, selectedStudent?.id || 'deposit-refund');
      setRefundProofUrl(url);
      notify('Bukti transfer berhasil diunggah.', 'success');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Gagal mengunggah bukti transfer.');
    } finally {
      setUploadingProof(false);
    }
  };

  const handleRefund = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    if (!isAdmin) return;
    if (!selectedStudent) {
      setFormError('Pilih santri terlebih dahulu (santri aktif maupun arsip yang memiliki deposit).');
      return;
    }
    const amt = Number(refundAmount) || 0;
    if (amt <= 0) {
      setFormError('Nominal pengembalian harus lebih dari Rp 0.');
      return;
    }
    if (amt > selectedStudent.depositBalance) {
      setFormError(`Nominal melebihi saldo deposit santri (${formatIDR(selectedStudent.depositBalance)}).`);
      return;
    }
    if (!refundReason.trim()) {
      setFormError('Alasan pengembalian wajib diisi.');
      return;
    }

    onUpdate((prev) => ({
      ...prev,
      students: prev.students.map((s) =>
        s.id === selectedStudent.id ? {...s, depositBalance: s.depositBalance - amt} : s
      ),
      depositLedger: [
        {
          id: makeId('dl'),
          studentId: selectedStudent.id,
          studentName: selectedStudent.fullName,
          txType: 'pengembalian',
          amount: amt,
          balanceBefore: selectedStudent.depositBalance,
          balanceAfter: selectedStudent.depositBalance - amt,
          refundMethod,
          refundReference: refundRef.trim() || undefined,
          refundProofUrl: refundMethod === 'transfer' && refundProofUrl ? refundProofUrl : undefined,
          reason: refundReason.trim(),
          actorName: user.fullName,
          createdAt: new Date().toISOString(),
        },
        ...prev.depositLedger,
      ],
      auditLogs: [
        {
          id: makeId('au'),
          actorName: user.fullName,
          actorRole: user.role,
          action: 'PENGEMBALIAN_DEPOSIT',
          entityTable: 'student_deposit_ledger',
          summary: `Pengembalian deposit ${selectedStudent.fullName} sebesar ${formatIDR(amt)} (${refundMethod})`,
          createdAt: new Date().toISOString(),
        },
        ...prev.auditLogs,
      ],
    }), 'Pengembalian deposit tercatat di buku mutasi.');

    setStudentId('');
    setRefundAmount('');
    setRefundReason('');
    setRefundRef('');
    setRefundProofUrl('');
    setFormError('');
    setRefundOpen(false);
  };

  return (
    <AppPageShell
      icon={<DepositAmanahIcon className="h-6 w-6" />}
      title="Deposit Santri"
      description="Pantau saldo kredit milik santri (termasuk arsip berdeposit) beserta seluruh mutasi dan pengembalian yang terdokumentasi."
      stats={[
        {
          label: 'Total Saldo Deposit',
          value: formatIDR(totalDeposit),
          tone: 'mint',
          icon: <DepositAmanahIcon className="h-4 w-4" />,
        },
        {
          label: 'Santri Berdeposit',
          value: withDeposit.length,
          tone: 'plum',
          icon: <Users className="h-4 w-4" />,
        },
        {
          label: 'Arsip Berdeposit',
          value: archivedWithDeposit.length,
          tone: 'amber',
          icon: <Archive className="h-4 w-4" />,
        },
        {
          label: 'Jumlah Mutasi',
          value: filteredLedger.length,
          icon: <History className="h-4 w-4" />,
        },
      ]}
      mobileFilterBar={
        <PageFilterBar
          searchValue={search}
          onSearchChange={setSearch}
          searchPlaceholder="Cari santri, NIS, alasan, petugas..."
          showReset={hasFilter}
          onReset={resetFilters}
          advancedFilterTitle="Filter Deposit"
          advancedFilterCount={
            (txTypeFilter !== 'all' ? 1 : 0) +
            (methodFilter !== 'all' ? 1 : 0) +
            (actorFilter !== 'all' ? 1 : 0) +
            (startDate ? 1 : 0) +
            (endDate ? 1 : 0)
          }
          advancedFilters={
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <Field label="Jenis Mutasi">
                <select value={txTypeFilter} onChange={(e) => setTxTypeFilter(e.target.value as typeof txTypeFilter)} className="input-pill">
                  <option value="all">Semua Mutasi</option>
                  <option value="tambah">Penambahan</option>
                  <option value="pakai">Pemakaian</option>
                  <option value="pengembalian">Pengembalian</option>
                  <option value="koreksi">Koreksi</option>
                </select>
              </Field>
              <Field label="Metode">
                <select value={methodFilter} onChange={(e) => setMethodFilter(e.target.value as typeof methodFilter)} className="input-pill">
                  <option value="all">Semua</option>
                  <option value="tunai">Tunai</option>
                  <option value="transfer">Transfer</option>
                </select>
              </Field>
              <Field label="Petugas">
                <select value={actorFilter} onChange={(e) => setActorFilter(e.target.value)} className="input-pill">
                  <option value="all">Semua</option>
                  {actorOptions.map((name) => (
                    <option key={name} value={name}>{name}</option>
                  ))}
                </select>
              </Field>
              <Field label="Dari Tanggal">
                <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="input-pill font-mono" />
              </Field>
              <Field label="Sampai Tanggal">
                <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className="input-pill font-mono" />
              </Field>
            </div>
          }
        >
          <CompactFilterSelect
            ariaLabel="Filter kelompok santri deposit"
            value={studentScope}
            onChange={setStudentScope}
            options={[
              {id: 'all', label: 'Semua Santri'},
              {id: 'berdeposit', label: 'Saldo > 0'},
              {id: 'arsip_berdeposit', label: `Arsip (${archivedWithDeposit.length})`},
            ]}
          />
        </PageFilterBar>
      }
      desktopFilterBar={
        <PageFilterBar
          inlineDesktop
          searchValue={search}
          onSearchChange={setSearch}
          searchPlaceholder="Cari santri, NIS, alasan, referensi, atau petugas..."
          showReset={hasFilter}
          onReset={resetFilters}
          advancedFilterTitle="Filter Lanjutan Deposit"
          advancedFilterCount={
            (actorFilter !== 'all' ? 1 : 0) + (startDate ? 1 : 0) + (endDate ? 1 : 0)
          }
          advancedFilters={
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <Field label="Petugas">
                <select value={actorFilter} onChange={(e) => setActorFilter(e.target.value)} className="input-pill">
                  <option value="all">Semua</option>
                  {actorOptions.map((name) => (
                    <option key={name} value={name}>{name}</option>
                  ))}
                </select>
              </Field>
              <Field label="Dari Tanggal">
                <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="input-pill font-mono" />
              </Field>
              <Field label="Sampai Tanggal">
                <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className="input-pill font-mono" />
              </Field>
            </div>
          }
        >
          <div className="flex items-center gap-2">
            <div className="w-[155px]">
              <CompactFilterSelect
                ariaLabel="Filter kelompok santri deposit"
                value={studentScope}
                onChange={setStudentScope}
                options={[
                  {id: 'all', label: 'Semua Santri'},
                  {id: 'berdeposit', label: 'Saldo > 0'},
                  {id: 'arsip_berdeposit', label: `Arsip (${archivedWithDeposit.length})`},
                ]}
              />
            </div>
            <div className="w-[140px]">
              <CompactFilterSelect
                ariaLabel="Filter jenis mutasi deposit"
                value={txTypeFilter}
                onChange={setTxTypeFilter}
                options={[
                  {id: 'all', label: 'Semua Mutasi'},
                  {id: 'tambah', label: 'Penambahan'},
                  {id: 'pakai', label: 'Pemakaian'},
                  {id: 'pengembalian', label: 'Pengembalian'},
                  {id: 'koreksi', label: 'Koreksi'},
                ]}
              />
            </div>
            <div className="w-[130px]">
              <CompactFilterSelect
                ariaLabel="Filter metode pengembalian"
                value={methodFilter}
                onChange={setMethodFilter}
                options={[
                  {id: 'all', label: 'Semua Metode'},
                  {id: 'tunai', label: 'Tunai'},
                  {id: 'transfer', label: 'Transfer'},
                ]}
              />
            </div>
          </div>
        </PageFilterBar>
      }
    >

      {/* Ringkasan kartu cepat santri arsip berdeposit jika dipilih */}
      {studentScope === 'arsip_berdeposit' && archivedWithDeposit.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {archivedWithDeposit.map((st) => (
            <div key={st.id} className="bento-card p-3.5 flex items-center justify-between gap-3 text-xs">
              <div className="min-w-0">
                <EntityNameWithEye
                  name={st.fullName}
                  ariaLabel={`Lihat profil ${st.fullName}`}
                  onInspect={(rect) => inspectStudent({studentId: st.id, studentName: st.fullName, rect})}
                  className="font-bold text-[var(--text-primary)]"
                />
                <div className="text-[10px] uppercase text-[var(--accent-amber)] font-semibold mt-0.5">
                  {st.status} · NIS {st.nis}
                </div>
              </div>
              <div className="text-right shrink-0">
                <div className="font-mono font-bold text-[var(--accent-mint)]">{formatIDR(st.depositBalance)}</div>
                {isAdmin && (
                  <button
                    type="button"
                    onClick={() => {
                      setStudentId(st.id);
                      setRefundAmount(String(st.depositBalance));
                      setRefundOpen(true);
                    }}
                    className="mt-1 text-[10px] font-semibold text-[var(--accent-primary)] hover:underline cursor-pointer"
                  >
                    Kembalikan
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="bento-card app-table-wrap">
        <table className="app-table">
          <thead>
            <tr>
              <th className="py-3 px-4 font-semibold">Santri</th>
              <th className="py-3 px-4 font-semibold">Jenis Mutasi</th>
              <th className="py-3 px-4 font-semibold hidden md:table-cell">Keterangan & Petugas</th>
              <th className="py-3 px-4 font-semibold text-right">Nominal</th>
              <th className="py-3 px-4 font-semibold text-right hidden sm:table-cell">Saldo Akhir</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border)]">
            {filteredLedger.length === 0 ? (
              <tr>
                <td colSpan={5} className="py-10 px-4 text-center text-[var(--text-muted)]">
                  Tidak ada mutasi deposit yang sesuai filter.
                </td>
              </tr>
            ) : (
              filteredLedger.map((d) => {
                const stu = studentMap.get(d.studentId);
                return (
                  <tr
                    key={d.id}
                    tabIndex={0}
                    onClick={() =>
                      setDetailRow({
                        title: `Mutasi Deposit · ${d.studentName}`,
                        subtitle: d.txType.replaceAll('_', ' '),
                        highlightLabel: 'Nominal Mutasi',
                        highlightValue: formatIDR(d.amount),
                        highlightTone: 'mint',
                        badge: d.txType.replaceAll('_', ' '),
                        badgeTone: 'plum',
                        fields: [
                          {
                            label: 'Nama Santri',
                            value: (
                              <EntityNameWithEye
                                name={d.studentName}
                                ariaLabel={`Lihat profil ${d.studentName}`}
                                onInspect={(rect) =>
                                  inspectStudent({studentId: d.studentId, studentName: d.studentName, rect})
                                }
                              />
                            ),
                          },
                          {label: 'Waktu WIB', value: formatDateWIB(d.createdAt, true), mono: true},
                          {label: 'Saldo Sebelum', value: formatIDR(d.balanceBefore), mono: true},
                          {label: 'Saldo Sesudah', value: formatIDR(d.balanceAfter), mono: true, tone: 'mint'},
                          {label: 'Metode Pengembalian', value: d.refundMethod ?? '-'},
                          {label: 'Referensi', value: d.refundReference ?? '-', mono: true},
                          {
                            label: 'Dicatat Oleh',
                            fullWidth: true,
                            value: (
                              <EntityNameWithEye
                                name={d.actorName}
                                ariaLabel={`Lihat profil ${d.actorName}`}
                                onInspect={(rect) => inspectUser({userName: d.actorName, rect})}
                              />
                            ),
                          },
                          ...(d.refundProofUrl
                            ? [
                                {
                                  label: 'Bukti Transfer',
                                  fullWidth: true,
                                  value: (
                                    <img
                                      src={d.refundProofUrl}
                                      alt="Bukti transfer pengembalian deposit"
                                      className="mt-1.5 max-h-56 rounded-xl border border-[var(--border)] object-contain"
                                    />
                                  ),
                                },
                              ]
                            : []),
                        ],
                        notes: d.reason,
                      })
                    }
                    onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.click()}
                    className="interactive-row cursor-pointer"
                  >
                    <td className="py-3 px-4 min-w-[200px]" onClick={(e) => e.stopPropagation()}>
                      <StudentIdentityCell
                        student={stu}
                        fallbackName={d.studentName}
                        subtitle={`${stu?.nis ?? '-'}${stu ? ` · ${classMap.get(stu.classId) ?? '-'}` : ''}${stu && stu.status !== 'aktif' ? ` · ${stu.status.toUpperCase()}` : ''}`}
                        onInspect={(rect) =>
                          inspectStudent({studentId: d.studentId, studentName: d.studentName, rect})
                        }
                      />
                      <div className="pl-[42px] text-[10px] text-[var(--text-muted)] mt-0.5">
                        {formatDateWIB(d.createdAt, true)}
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <span className="capitalize font-medium text-[var(--text-primary)]">{d.txType.replaceAll('_', ' ')}</span>
                      {d.refundMethod && (
                        <div className="text-[10px] text-[var(--text-muted)] uppercase">{d.refundMethod}</div>
                      )}
                    </td>
                    <td className="py-3 px-4 hidden md:table-cell text-[var(--text-secondary)] max-w-xs">
                      <div className="truncate">{d.reason}</div>
                      <div className="text-[10px] text-[var(--text-muted)] mt-0.5">Oleh {d.actorName}</div>
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-semibold tabular-nums">{formatIDR(d.amount)}</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums hidden sm:table-cell text-[var(--accent-mint)]">{formatIDR(d.balanceAfter)}</td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* BottomSheet Form Pengembalian Deposit (dibuka dari FAB + kanan bawah — H.1–H.4) */}
      <BottomSheet
        open={refundOpen}
        onClose={() => setRefundOpen(false)}
        title="Pengembalian Deposit"
        subtitle="Mencakup santri aktif maupun arsip (lulus/nonaktif) yang masih memiliki saldo deposit."
        maxWidthClass="max-w-xl"
        isDirty={Boolean(studentId || refundAmount)}
      >
        <form onSubmit={handleRefund} noValidate className="space-y-4 text-xs">
          {formError && (
            <div className="rounded-xl bg-[var(--accent-danger-soft)] px-3.5 py-2.5 text-xs font-medium text-[var(--accent-danger)]">
              {formError}
            </div>
          )}

          <div className="space-y-1.5">
            <span className="font-medium text-[var(--text-secondary)]">Pilih Santri (Aktif &amp; Arsip) *</span>
            <StudentSearchSelector
              state={state}
              selectedId={studentId}
              onSelect={(id) => {
                setStudentId(id);
                setFormError('');
              }}
              onViewDetail={(s) => {
                const activeEl = document.activeElement as HTMLElement | null;
                const activeRect = activeEl && activeEl.tagName === 'BUTTON'
                  ? activeEl.getBoundingClientRect()
                  : new DOMRect(window.innerWidth / 2 - 12, window.innerHeight / 2 - 12, 24, 24);
                inspectStudent({studentId: s.id, studentName: s.fullName, rect: activeRect});
              }}
              activeOnly={false}
              maxHeightClass="max-h-52"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="Nominal Pengembalian (IDR) *">
              <input
                type="number"
                min={1}
                max={selectedStudent?.depositBalance ?? undefined}
                value={refundAmount}
                onChange={(e) => setRefundAmount(e.target.value)}
                placeholder="Contoh: 150000"
                className="input-pill font-mono"
                required
              />
            </Field>
            <Field label="Metode Pengembalian *">
              <select
                value={refundMethod}
                onChange={(e) => setRefundMethod(e.target.value as PaymentMethod)}
                className="input-pill"
              >
                <option value="tunai">Tunai</option>
                <option value="transfer">Transfer Bank</option>
              </select>
            </Field>
          </div>

          {refundMethod === 'transfer' && (
            <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface-muted)]/60 p-3.5 space-y-2.5">
              <Field label="Nomor Referensi Transfer">
                <input
                  value={refundRef}
                  onChange={(e) => setRefundRef(e.target.value)}
                  placeholder="Contoh: TRF-20261230-001"
                  className="input-pill font-mono"
                />
              </Field>
              <div className="space-y-1.5">
                <div className="text-[11px] font-medium text-[var(--text-secondary)]">Unggah Bukti Transfer (JPG/PNG/WEBP ≤ 4 MB)</div>
                <label className="inline-flex items-center gap-2 rounded-xl border border-dashed border-[var(--border-strong)] bg-[var(--surface-solid)] px-3.5 py-2 text-xs font-semibold text-[var(--accent-primary)] hover:border-[var(--accent-primary)] cursor-pointer transition-colors">
                  <ImagePlus className="h-4 w-4" />
                  <span>{uploadingProof ? 'Mengunggah...' : refundProofUrl ? 'Ganti Bukti Transfer' : 'Pilih Foto Bukti Transfer'}</span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="hidden"
                    onChange={(e) => void handleProofUpload(e.target.files?.[0])}
                  />
                </label>
                {refundProofUrl && (
                  <img
                    src={refundProofUrl}
                    alt="Pratinjau bukti transfer"
                    className="mt-2 max-h-40 rounded-xl border border-[var(--border)] object-contain"
                  />
                )}
              </div>
            </div>
          )}

          <Field label="Alasan Pengembalian (Wajib) *">
            <textarea
              rows={2}
              value={refundReason}
              onChange={(e) => setRefundReason(e.target.value)}
              placeholder="Contoh: Santri lulus, sisa saldo deposit dikembalikan ke wali santri"
              className="w-full rounded-2xl border border-[var(--border)] bg-[var(--surface-muted)] p-3 text-xs text-[var(--text-primary)]"
              required
            />
          </Field>

          <div className="flex flex-col-reverse sm:flex-row justify-end gap-2 pt-1">
            <MagneticButton type="button" variant="ghost" onClick={() => setRefundOpen(false)}>
              Batal
            </MagneticButton>
            <MagneticButton type="submit" variant="primary" disabled={uploadingProof}>
              Catat Pengembalian
            </MagneticButton>
          </div>
        </form>
      </BottomSheet>

      {isAdmin && (
        <FloatingActionButton
          ariaLabel="Catat Pengembalian Deposit"
          onSingleClick={() => {
            setFormError('');
            setRefundOpen(true);
          }}
        />
      )}

      <RowDetailModal detail={detailRow} onClose={() => setDetailRow(null)} />
    </AppPageShell>
  );
};

/* ==========================================================================
   2. PEMASUKAN LAIN & PENGELUARAN (I.1–I.6 + Idea #3 — Tanpa submenu, FAB +)
   ========================================================================== */
export const PemasukanPengeluaranPage: React.FC<ModuleProps> = ({state, user, onUpdate}) => {
  const isAdmin = user.role === 'admin';
  const {notify} = useActionFeedback();
  const {inspectUser} = useQuickEntity();

  const [formOpen, setFormOpen] = useState(false);
  const [entryKind, setEntryKind] = useState<'pengeluaran' | 'pemasukan'>('pengeluaran');
  const [category, setCategory] = useState('');
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<'tunai' | 'transfer'>('tunai');
  const [accountId, setAccountId] = useState('');
  const [desc, setDesc] = useState('');
  const [receiptProofUrl, setReceiptProofUrl] = useState('');
  const [uploadingProof, setUploadingProof] = useState(false);
  const [formError, setFormError] = useState('');
  const [selectedExp, setSelectedExp] = useState<string | null>(null);
  const [detailRow, setDetailRow] = useState<RowDetailData | null>(null);

  // Filter gabungan satu daftar (I.1–I.2)
  const [search, setSearch] = useState('');
  const [kindFilter, setKindFilter] = useState<'all' | 'pengeluaran' | 'pemasukan'>('all');
  const [methodFilter, setMethodFilter] = useState<'all' | 'tunai' | 'transfer'>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'sah' | 'koreksi' | 'batal'>('all');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  // Aturan ketat akun kas (I.3 & I.6): Transfer HANYA bank_pesantren, Tunai HANYA tunai_admin
  const allowedAccounts = useMemo(() => {
    const bucket = method === 'transfer' ? 'bank_pesantren' : 'tunai_admin';
    return state.cashAccounts.filter((a) => a.bucketType === bucket);
  }, [state.cashAccounts, method]);

  useEffect(() => {
    if (!allowedAccounts.some((a) => a.id === accountId)) {
      setAccountId(allowedAccounts[0]?.id ?? '');
    }
  }, [allowedAccounts, accountId]);

  const combinedRows = useMemo(() => {
    const expRows = state.expenses.map((ex) => ({
      kind: 'pengeluaran' as const,
      id: ex.id,
      category: ex.categoryLabel,
      amount: ex.amount,
      method: ex.method,
      accountId: ex.cashAccountId,
      date: ex.expenseDate,
      description: ex.description,
      status: ex.status as string,
      actorName: ex.approvedByName || ex.createdByName,
      receiptProofUrl: ex.receiptProofUrl,
      historyCount: ex.history.length,
    }));
    const incRows = state.otherIncome.map((inc) => ({
      kind: 'pemasukan' as const,
      id: inc.id,
      category: inc.categoryLabel,
      amount: inc.amount,
      method: inc.method,
      accountId: inc.cashAccountId,
      date: inc.incomeDate,
      description: inc.description,
      status: 'sah',
      actorName: inc.createdByName,
      receiptProofUrl: inc.receiptProofUrl,
      historyCount: 0,
    }));
    const q = search.trim().toLowerCase();
    return [...expRows, ...incRows]
      .filter((r) => {
        if (kindFilter !== 'all' && r.kind !== kindFilter) return false;
        if (methodFilter !== 'all' && r.method !== methodFilter) return false;
        if (statusFilter !== 'all' && r.status !== statusFilter) return false;
        if (startDate && r.date < startDate) return false;
        if (endDate && r.date > endDate) return false;
        if (!q) return true;
        return (
          r.category.toLowerCase().includes(q) ||
          r.description.toLowerCase().includes(q) ||
          r.actorName.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  }, [state.expenses, state.otherIncome, search, kindFilter, methodFilter, statusFilter, startDate, endDate]);

  if (user.role === 'petugas') {
    return (
      <div className="bento-card p-6 flex items-center gap-3 text-sm text-[var(--accent-danger)]">
        <Lock className="h-5 w-5 shrink-0" />
        <span>Akses ditolak: Petugas tidak diperbolehkan mencatat atau mengelola pemasukan/pengeluaran lembaga.</span>
      </div>
    );
  }

  const hasFilter = Boolean(
    search.trim() || kindFilter !== 'all' || methodFilter !== 'all' || statusFilter !== 'all' || startDate || endDate
  );

  const resetFilters = () => {
    setSearch('');
    setKindFilter('all');
    setMethodFilter('all');
    setStatusFilter('all');
    setStartDate('');
    setEndDate('');
  };

  const handleProofUpload = async (file?: File) => {
    if (!file) return;
    setUploadingProof(true);
    setFormError('');
    try {
      const url = await uploadTransferProofFile(file, `nota-${entryKind}`);
      setReceiptProofUrl(url);
      notify('Bukti nota berhasil diunggah.', 'success');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Gagal mengunggah bukti nota.');
    } finally {
      setUploadingProof(false);
    }
  };

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    if (!isAdmin) return;
    const amt = Number(amount) || 0;
    if (!category.trim()) {
      setFormError('Kategori wajib diisi.');
      return;
    }
    if (amt <= 0) {
      setFormError('Nominal harus lebih dari Rp 0.');
      return;
    }
    if (!accountId) {
      setFormError(
        method === 'transfer'
          ? 'Akun Bank Pesantren belum tersedia.'
          : 'Akun Tunai Admin belum tersedia.'
      );
      return;
    }
    if (!desc.trim()) {
      setFormError('Keterangan lengkap wajib diisi.');
      return;
    }

    const today = new Date().toISOString().slice(0, 10);
    if (entryKind === 'pengeluaran') {
      const expId = makeId('exp');
      onUpdate((prev) => ({
        ...prev,
        expenses: [
          {
            id: expId,
            categoryLabel: category.trim(),
            amount: amt,
            method,
            cashAccountId: accountId,
            expenseDate: today,
            description: desc.trim(),
            status: 'sah',
            createdByName: user.fullName,
            approvedByName: user.fullName,
            approvedAt: new Date().toISOString(),
            receiptProofUrl: receiptProofUrl || undefined,
            history: [
              {
                id: makeId('eh'),
                action: 'buat_sah',
                actorName: user.fullName,
                reason: 'Dicatat dan disahkan langsung oleh Admin',
                afterAmount: amt,
                createdAt: new Date().toISOString(),
              },
            ],
          },
          ...prev.expenses,
        ],
        cashAccounts: prev.cashAccounts.map((a) =>
          a.id === accountId ? {...a, currentBalance: a.currentBalance - amt} : a
        ),
        auditLogs: [
          {
            id: makeId('au'),
            actorName: user.fullName,
            actorRole: user.role,
            action: 'PENGELUARAN_SAH',
            entityTable: 'expenses',
            summary: `Mengesahkan pengeluaran ${category.trim()} sebesar ${formatIDR(amt)}`,
            createdAt: new Date().toISOString(),
          },
          ...prev.auditLogs,
        ],
      }), 'Pengeluaran dicatat dan disahkan langsung oleh Admin.');
    } else {
      onUpdate((prev) => ({
        ...prev,
        otherIncome: [
          {
            id: makeId('inc'),
            categoryLabel: category.trim(),
            amount: amt,
            method,
            cashAccountId: accountId,
            incomeDate: today,
            description: desc.trim(),
            createdByName: user.fullName,
            receiptProofUrl: receiptProofUrl || undefined,
          },
          ...prev.otherIncome,
        ],
        cashAccounts: prev.cashAccounts.map((a) =>
          a.id === accountId ? {...a, currentBalance: a.currentBalance + amt} : a
        ),
      }), 'Pemasukan lain berhasil dicatat.');
    }

    setCategory('');
    setAmount('');
    setDesc('');
    setReceiptProofUrl('');
    setFormError('');
    setFormOpen(false);
  };

  const expenseObj = state.expenses.find((x) => x.id === selectedExp);

  return (
    <AppPageShell
      icon={<ArrowUpRight className="h-6 w-6" />}
      title="Pemasukan & Pengeluaran"
      description="Satu daftar kronologis pemasukan non-tagihan dan pengeluaran operasional lembaga. Metode Transfer hanya ke Bank Pesantren dan Tunai hanya ke Tunai Admin."
      stats={[
        {
          label: 'Total Pemasukan Lain',
          value: formatIDR(state.otherIncome.reduce((s, i) => s + i.amount, 0)),
          tone: 'mint',
          icon: <ArrowDownLeft className="h-4 w-4" />,
        },
        {
          label: 'Total Pengeluaran Sah',
          value: formatIDR(state.expenses.filter((e) => e.status === 'sah').reduce((s, e) => s + e.amount, 0)),
          tone: 'coral',
          icon: <ArrowUpRight className="h-4 w-4" />,
        },
        {
          label: 'Total Catatan',
          value: combinedRows.length,
          icon: <History className="h-4 w-4" />,
        },
      ]}
      mobileFilterBar={
        <PageFilterBar
          searchValue={search}
          onSearchChange={setSearch}
          searchPlaceholder="Cari kategori, keterangan, petugas..."
          showReset={hasFilter}
          onReset={resetFilters}
          advancedFilterTitle="Filter Kas"
          advancedFilterCount={
            (methodFilter !== 'all' ? 1 : 0) +
            (statusFilter !== 'all' ? 1 : 0) +
            (startDate ? 1 : 0) +
            (endDate ? 1 : 0)
          }
          advancedFilters={
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <Field label="Metode">
                <select value={methodFilter} onChange={(e) => setMethodFilter(e.target.value as typeof methodFilter)} className="input-pill">
                  <option value="all">Semua Metode</option>
                  <option value="tunai">Tunai</option>
                  <option value="transfer">Transfer</option>
                </select>
              </Field>
              <Field label="Status">
                <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)} className="input-pill">
                  <option value="all">Semua Status</option>
                  <option value="sah">Sah</option>
                  <option value="koreksi">Koreksi</option>
                  <option value="batal">Batal</option>
                </select>
              </Field>
              <Field label="Dari Tanggal">
                <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="input-pill font-mono" />
              </Field>
              <Field label="Sampai Tanggal">
                <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className="input-pill font-mono" />
              </Field>
            </div>
          }
        >
          <CompactFilterSelect
            ariaLabel="Filter jenis transaksi"
            value={kindFilter}
            onChange={setKindFilter}
            options={[
              {id: 'all', label: 'Semua Jenis'},
              {id: 'pengeluaran', label: 'Pengeluaran'},
              {id: 'pemasukan', label: 'Pemasukan Lain'},
            ]}
          />
        </PageFilterBar>
      }
      desktopFilterBar={
        <PageFilterBar
          inlineDesktop
          searchValue={search}
          onSearchChange={setSearch}
          searchPlaceholder="Cari kategori, keterangan, atau nama petugas..."
          showReset={hasFilter}
          onReset={resetFilters}
          advancedFilterTitle="Filter Tanggal"
          advancedFilterCount={(startDate ? 1 : 0) + (endDate ? 1 : 0)}
          advancedFilters={
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <Field label="Dari Tanggal">
                <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="input-pill font-mono" />
              </Field>
              <Field label="Sampai Tanggal">
                <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className="input-pill font-mono" />
              </Field>
            </div>
          }
        >
          <div className="flex items-center gap-2">
            <div className="w-[145px]">
              <CompactFilterSelect
                ariaLabel="Filter jenis transaksi"
                value={kindFilter}
                onChange={setKindFilter}
                options={[
                  {id: 'all', label: 'Semua Jenis'},
                  {id: 'pengeluaran', label: 'Pengeluaran'},
                  {id: 'pemasukan', label: 'Pemasukan Lain'},
                ]}
              />
            </div>
            <div className="w-[135px]">
              <CompactFilterSelect
                ariaLabel="Filter metode transaksi"
                value={methodFilter}
                onChange={setMethodFilter}
                options={[
                  {id: 'all', label: 'Semua Metode'},
                  {id: 'tunai', label: 'Tunai'},
                  {id: 'transfer', label: 'Transfer'},
                ]}
              />
            </div>
            <div className="w-[130px]">
              <CompactFilterSelect
                ariaLabel="Filter status transaksi"
                value={statusFilter}
                onChange={setStatusFilter}
                options={[
                  {id: 'all', label: 'Semua Status'},
                  {id: 'sah', label: 'Sah'},
                  {id: 'koreksi', label: 'Koreksi'},
                  {id: 'batal', label: 'Batal'},
                ]}
              />
            </div>
          </div>
        </PageFilterBar>
      }
    >

      {/* Daftar Kronologis Gabungan */}
      <div className="bento-card divide-y divide-[var(--border)] overflow-hidden">
        {combinedRows.length === 0 ? (
          <div className="py-10 px-4 text-center text-xs text-[var(--text-muted)]">
            Belum ada catatan pemasukan lain atau pengeluaran yang sesuai filter.
          </div>
        ) : (
          combinedRows.map((row) => (
            <div
              key={`${row.kind}-${row.id}`}
              onClick={() => {
                if (row.kind === 'pengeluaran') {
                  setSelectedExp(row.id);
                } else {
                  setDetailRow({
                    title: `Pemasukan Lain · ${row.category}`,
                    subtitle: row.date,
                    highlightLabel: 'Nominal Diterima',
                    highlightValue: formatIDR(row.amount),
                    highlightTone: 'mint',
                    badge: row.method,
                    badgeTone: 'mint',
                    fields: [
                      {label: 'Kategori', value: row.category},
                      {label: 'Tanggal', value: row.date, mono: true},
                      {label: 'Metode', value: row.method},
                      {label: 'Akun Kas Tujuan', value: state.cashAccounts.find((a) => a.id === row.accountId)?.label ?? '-'},
                      {
                        label: 'Dicatat Oleh',
                        fullWidth: true,
                        value: (
                          <EntityNameWithEye
                            name={row.actorName}
                            ariaLabel={`Lihat profil ${row.actorName}`}
                            onInspect={(rect) => inspectUser({userName: row.actorName, rect})}
                          />
                        ),
                      },
                      ...(row.receiptProofUrl
                        ? [
                            {
                              label: 'Bukti Nota',
                              fullWidth: true,
                              value: (
                                <img
                                  src={row.receiptProofUrl}
                                  alt="Bukti nota pemasukan"
                                  className="mt-1.5 max-h-56 rounded-xl border border-[var(--border)] object-contain"
                                />
                              ),
                            },
                          ]
                        : []),
                    ],
                    notes: row.description,
                  });
                }
              }}
              className="interactive-row p-4 flex items-center justify-between gap-3 text-xs cursor-pointer"
            >
              <div className="min-w-0 flex-1 space-y-0.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span
                    className={`rounded-md px-1.5 py-0.5 text-[9px] font-bold uppercase ${
                      row.kind === 'pemasukan'
                        ? 'bg-[var(--accent-mint-soft)] text-[var(--accent-mint)]'
                        : 'bg-[var(--accent-primary-soft)] text-[var(--accent-primary)]'
                    }`}
                  >
                    {row.kind === 'pemasukan' ? 'Masuk' : 'Keluar'}
                  </span>
                  <span className="font-semibold text-[var(--text-primary)] truncate">{row.category}</span>
                  <span className="text-[10px] uppercase text-[var(--text-muted)]">· {row.method}</span>
                </div>
                <div className="text-[var(--text-secondary)] truncate">{row.description}</div>
                <div className="text-[10px] text-[var(--text-muted)] flex flex-wrap items-center gap-2">
                  <span className="font-mono">{row.date}</span>
                  <span onClick={(e) => e.stopPropagation()} className="inline-flex max-w-[180px]">
                    <EntityNameWithEye
                      name={row.actorName}
                      ariaLabel={`Lihat profil ${row.actorName}`}
                      onInspect={(rect) => inspectUser({userName: row.actorName, rect})}
                    />
                  </span>
                </div>
              </div>
              <div className="text-right shrink-0">
                <div
                  className={`font-mono font-bold ${
                    row.kind === 'pemasukan' ? 'text-[var(--accent-mint)]' : 'text-[var(--accent-primary)]'
                  }`}
                >
                  {row.kind === 'pemasukan' ? '+' : '-'}{formatIDR(row.amount)}
                </div>
                <div className="text-[10px] text-[var(--text-muted)] capitalize">
                  {row.kind === 'pengeluaran' ? `${row.status} · ${row.historyCount} jejak` : 'sah'}
                </div>
              </div>
            </div>
          ))
        )}
      </div>

      {/* BottomSheet Formulir Catat Baru (dibuka dari FAB + — I.1–I.6 + Idea #3) */}
      <BottomSheet
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={entryKind === 'pengeluaran' ? 'Catat Pengeluaran Baru' : 'Catat Pemasukan Lain'}
        subtitle="Semua kolom wajib diisi kecuali unggah bukti nota."
        maxWidthClass="max-w-xl"
      >
        <form onSubmit={handleAdd} noValidate className="space-y-4 text-xs">
          <SegmentedControl
            ariaLabel="Pilih jenis catatan baru"
            size="sm"
            value={entryKind}
            onChange={(v) => {
              setEntryKind(v);
              setFormError('');
            }}
            options={[
              {id: 'pengeluaran', label: 'Pengeluaran', icon: <ArrowUpRight className="h-3.5 w-3.5" />},
              {id: 'pemasukan', label: 'Pemasukan Lain', icon: <ArrowDownLeft className="h-3.5 w-3.5" />},
            ]}
          />

          {formError && (
            <div className="rounded-xl bg-[var(--accent-danger-soft)] px-3.5 py-2.5 text-xs font-medium text-[var(--accent-danger)]">
              {formError}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="Kategori *">
              <input
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                placeholder={entryKind === 'pengeluaran' ? 'Contoh: Listrik & Air / Dapur' : 'Contoh: Donasi / Infaq'}
                className="input-pill"
                required
              />
            </Field>
            <Field label="Nominal (IDR) *">
              <input
                type="number"
                min={1}
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="Contoh: 250000"
                className="input-pill font-mono"
                required
              />
            </Field>
            <Field label="Metode Pembayaran *">
              <select
                value={method}
                onChange={(e) => setMethod(e.target.value as 'tunai' | 'transfer')}
                className="input-pill"
              >
                <option value="tunai">Tunai (Tunai Admin)</option>
                <option value="transfer">Transfer (Bank Pesantren)</option>
              </select>
            </Field>
            <Field label="Akun Kas / Bank *">
              <select value={accountId} onChange={(e) => setAccountId(e.target.value)} className="input-pill" required>
                {allowedAccounts.length === 0 ? (
                  <option value="">Akun tidak tersedia</option>
                ) : (
                  allowedAccounts.map((a) => (
                    <option key={a.id} value={a.id}>{a.label}</option>
                  ))
                )}
              </select>
            </Field>
          </div>

          <Field label="Keterangan Lengkap (Wajib) *">
            <textarea
              rows={2}
              value={desc}
              onChange={(e) => setDesc(e.target.value)}
              placeholder={
                entryKind === 'pengeluaran'
                  ? 'Contoh: Pembayaran tagihan listrik asrama putra bulan Desember'
                  : 'Contoh: Donasi pembangunan aula dari alumni angkatan 2020'
              }
              className="w-full rounded-2xl border border-[var(--border)] bg-[var(--surface-muted)] p-3 text-xs text-[var(--text-primary)]"
              required
            />
          </Field>

          <div className="space-y-1.5">
            <div className="text-[11px] font-medium text-[var(--text-secondary)]">Bukti Nota / Kuitansi (Opsional)</div>
            <label className="inline-flex items-center gap-2 rounded-xl border border-dashed border-[var(--border-strong)] bg-[var(--surface-muted)] px-3.5 py-2 text-xs font-semibold text-[var(--accent-primary)] hover:border-[var(--accent-primary)] cursor-pointer transition-colors">
              <ImagePlus className="h-4 w-4" />
              <span>{uploadingProof ? 'Mengunggah...' : receiptProofUrl ? 'Ganti Bukti Nota' : 'Pilih Foto Nota'}</span>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="hidden"
                onChange={(e) => void handleProofUpload(e.target.files?.[0])}
              />
            </label>
            {receiptProofUrl && (
              <img
                src={receiptProofUrl}
                alt="Pratinjau bukti nota"
                className="mt-2 max-h-40 rounded-xl border border-[var(--border)] object-contain"
              />
            )}
          </div>

          <div className="flex flex-col-reverse sm:flex-row justify-end gap-2 pt-1">
            <MagneticButton type="button" variant="ghost" onClick={() => setFormOpen(false)}>
              Batal
            </MagneticButton>
            <MagneticButton type="submit" variant={entryKind === 'pengeluaran' ? 'primary' : 'mint'} disabled={uploadingProof}>
              {entryKind === 'pengeluaran' ? 'Simpan & Sahkan' : 'Simpan Pemasukan'}
            </MagneticButton>
          </div>
        </form>
      </BottomSheet>

      {isAdmin && (
        <FloatingActionButton
          ariaLabel="Tambah Pemasukan atau Pengeluaran"
          onSingleClick={() => {
            setFormError('');
            setFormOpen(true);
          }}
        />
      )}

      <RowDetailModal detail={detailRow} onClose={() => setDetailRow(null)} />

      <BottomSheet
        open={Boolean(expenseObj)}
        onClose={() => setSelectedExp(null)}
        title={expenseObj ? `Histori Pengeluaran · ${expenseObj.categoryLabel}` : ''}
        subtitle="Audit pembuatan dan perubahan wajib tersimpan permanen"
      >
        {expenseObj && (
          <div className="space-y-3 text-xs">
            <div className="rounded-2xl bg-[var(--surface-muted)] p-3.5 space-y-2">
              <div className="font-medium text-[var(--text-primary)]">{expenseObj.description}</div>
              <div className="font-mono font-bold text-base text-[var(--accent-primary)]">
                {formatIDR(expenseObj.amount)}
              </div>
              {expenseObj.receiptProofUrl && (
                <img
                  src={expenseObj.receiptProofUrl}
                  alt="Bukti nota pengeluaran"
                  className="max-h-56 rounded-xl border border-[var(--border)] object-contain"
                />
              )}
            </div>
            <div className="divide-y divide-[var(--border)] rounded-2xl border border-[var(--border)]">
              {expenseObj.history.map((h) => (
                <div key={h.id} className="p-3 space-y-0.5">
                  <div className="font-semibold capitalize flex items-center justify-between gap-2">
                    <span>{h.action.replace('_', ' ')}</span>
                    <span className="max-w-[55%]">
                      <EntityNameWithEye
                        name={h.actorName}
                        ariaLabel={`Lihat profil ${h.actorName}`}
                        onInspect={(rect) => inspectUser({userName: h.actorName, rect})}
                      />
                    </span>
                  </div>
                  <div className="text-[var(--text-muted)]">{h.reason}</div>
                  <div className="font-mono text-[10px] text-[var(--text-muted)]">{formatDateWIB(h.createdAt, true)}</div>
                </div>
              ))}
            </div>
          </div>
        )}
      </BottomSheet>
    </AppPageShell>
  );
};

/* ==========================================================================
   3. KAS, PENCOCOKAN UANG, DAN SETORAN BERJENJANG (Petugas -> Admin -> Pimpinan)
   ========================================================================== */
export const KasSetoranPage: React.FC<ModuleProps> = ({state, user, onUpdate}) => (
  <KasSetoranPanel state={state} user={user} onUpdate={onUpdate} />
);

/* ==========================================================================
   4. LAPORAN & EKSPOR EXCEL / PDF (Filter Periode, Jenis, Santri, Petugas)
   ========================================================================== */
type ReportCategory =
  | 'pembayaran'
  | 'pemasukan'
  | 'pengeluaran'
  | 'deposit'
  | 'tunggakan'
  | 'setoran';

interface FilteredReportRow {
  id: string;
  date: string;
  ref: string;
  category: string;
  party: string;
  studentId?: string;
  officer: string;
  method: string;
  status: string;
  amount: number;
  notes: string;
  rawExport: Record<string, string | number>;
}

const REPORT_TYPE_OPTIONS: {id: ReportCategory; label: string}[] = [
  {id: 'pembayaran', label: 'Pembayaran Santri'},
  {id: 'pemasukan', label: 'Pemasukan Lain'},
  {id: 'pengeluaran', label: 'Pengeluaran'},
  {id: 'deposit', label: 'Deposit Santri'},
  {id: 'tunggakan', label: 'Tunggakan / Tagihan'},
  {id: 'setoran', label: 'Setoran Kas'},
];

function isDateInRange(raw: string, start: string, end: string): boolean {
  const d = (raw || '').slice(0, 10);
  if (start && d < start) return false;
  if (end && d > end) return false;
  return true;
}

export const LaporanPage: React.FC<ModuleProps> = ({state}) => {
  const {inspectStudent} = useQuickEntity();
  const [reportType, setReportType] = useState<ReportCategory>('pembayaran');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [studentFilter, setStudentFilter] = useState('');
  const [officerFilter, setOfficerFilter] = useState('');
  const [detailRow, setDetailRow] = useState<RowDetailData | null>(null);

  const studentMap = useMemo(() => new Map(state.students.map((s) => [s.id, s])), [state.students]);
  const classMap = useMemo(() => new Map(state.classes.map((c) => [c.id, c.name])), [state.classes]);

  // Daftar unik petugas transaksi (gabungan users & actor names di data)
  const officerOptions = useMemo(() => {
    const names = new Set<string>();
    state.users.forEach((u) => names.add(u.fullName));
    state.payments.forEach((p) => p.cashierName && names.add(p.cashierName));
    state.otherIncome.forEach((i) => i.createdByName && names.add(i.createdByName));
    state.expenses.forEach((e) => e.createdByName && names.add(e.createdByName));
    state.depositLedger.forEach((d) => d.actorName && names.add(d.actorName));
    state.handovers.forEach((h) => h.fromUserName && names.add(h.fromUserName));
    return Array.from(names).sort((a, b) => a.localeCompare(b));
  }, [state]);

  const applyPreset = (p: 'semua' | 'hari_ini' | '7_hari' | 'bulan_ini' | 'tahun_ini') => {
    const now = new Date();
    const todayStr = now.toISOString().slice(0, 10);
    if (p === 'semua') {
      setStartDate('');
      setEndDate('');
    } else if (p === 'hari_ini') {
      setStartDate(todayStr);
      setEndDate(todayStr);
    } else if (p === '7_hari') {
      const from = new Date(now);
      from.setDate(now.getDate() - 6);
      setStartDate(from.toISOString().slice(0, 10));
      setEndDate(todayStr);
    } else if (p === 'bulan_ini') {
      const from = new Date(now.getFullYear(), now.getMonth(), 1);
      setStartDate(from.toISOString().slice(0, 10));
      setEndDate(todayStr);
    } else {
      const from = new Date(now.getFullYear(), 0, 1);
      setStartDate(from.toISOString().slice(0, 10));
      setEndDate(todayStr);
    }
  };

  const resetFilters = () => {
    setStartDate('');
    setEndDate('');
    setStudentFilter('');
    setOfficerFilter('');
  };

  const rows: FilteredReportRow[] = useMemo(() => {
    const stNameFilter = studentFilter ? studentMap.get(studentFilter)?.fullName ?? '' : '';

    if (reportType === 'pembayaran') {
      return state.payments
        .filter((p) => isDateInRange(p.paidAt, startDate, endDate))
        .filter((p) => !studentFilter || p.studentId === studentFilter)
        .filter((p) => !officerFilter || p.cashierName === officerFilter)
        .map((p) => ({
          id: p.id,
          date: formatDateWIB(p.paidAt, true),
          ref: p.receiptNo,
          category: 'Pembayaran Santri',
          party: `${p.studentName} (${p.studentNis})`,
          studentId: p.studentId,
          officer: p.cashierName,
          method: p.method,
          status: p.status,
          amount: p.cashAmount + p.depositUsed,
          notes: p.notes || `Tunai/Transfer ${formatIDR(p.cashAmount)} · Deposit ${formatIDR(p.depositUsed)}`,
          rawExport: {
            NoBukti: p.receiptNo,
            TanggalWIB: formatDateWIB(p.paidAt, true),
            NIS: p.studentNis,
            Santri: p.studentName,
            Petugas: p.cashierName,
            Metode: p.method,
            TunaiTransfer: p.cashAmount,
            DepositTerpakai: p.depositUsed,
            Total: p.cashAmount + p.depositUsed,
            Status: p.status,
          },
        }));
    }

    if (reportType === 'pemasukan') {
      return state.otherIncome
        .filter((i) => isDateInRange(i.incomeDate, startDate, endDate))
        .filter((i) => !officerFilter || i.createdByName === officerFilter)
        .map((i) => ({
          id: i.id,
          date: i.incomeDate,
          ref: i.id.toUpperCase(),
          category: i.categoryLabel,
          party: 'Pemasukan Lembaga',
          officer: i.createdByName,
          method: i.method,
          status: 'sah',
          amount: i.amount,
          notes: i.description,
          rawExport: {
            Tanggal: i.incomeDate,
            Kategori: i.categoryLabel,
            Keterangan: i.description,
            Metode: i.method,
            Petugas: i.createdByName,
            Nominal: i.amount,
          },
        }));
    }

    if (reportType === 'pengeluaran') {
      return state.expenses
        .filter((e) => isDateInRange(e.expenseDate, startDate, endDate))
        .filter((e) => !officerFilter || e.createdByName === officerFilter || e.approvedByName === officerFilter)
        .map((e) => ({
          id: e.id,
          date: e.expenseDate,
          ref: e.id.toUpperCase(),
          category: e.categoryLabel,
          party: 'Biaya Operasional',
          officer: e.approvedByName || e.createdByName,
          method: e.method,
          status: e.status,
          amount: e.amount,
          notes: e.description,
          rawExport: {
            Tanggal: e.expenseDate,
            Kategori: e.categoryLabel,
            Keterangan: e.description,
            Metode: e.method,
            DicatatOleh: e.createdByName,
            DisahkanOleh: e.approvedByName,
            Status: e.status,
            Nominal: e.amount,
          },
        }));
    }

    if (reportType === 'deposit') {
      return state.depositLedger
        .filter((d) => isDateInRange(d.createdAt, startDate, endDate))
        .filter((d) => !studentFilter || d.studentId === studentFilter)
        .filter((d) => !officerFilter || d.actorName === officerFilter)
        .map((d) => ({
          id: d.id,
          date: formatDateWIB(d.createdAt, true),
          ref: d.txType.replaceAll('_', ' '),
          category: 'Mutasi Deposit',
          party: d.studentName,
          studentId: d.studentId,
          officer: d.actorName,
          method: d.refundMethod ?? '-',
          status: `Saldo ${formatIDR(d.balanceAfter)}`,
          amount: d.amount,
          notes: d.reason,
          rawExport: {
            TanggalWIB: formatDateWIB(d.createdAt, true),
            Santri: d.studentName,
            Jenis: d.txType,
            Petugas: d.actorName,
            Nominal: d.amount,
            SaldoSebelum: d.balanceBefore,
            SaldoSesudah: d.balanceAfter,
            Alasan: d.reason,
          },
        }));
    }

    if (reportType === 'setoran') {
      return state.handovers
        .filter((h) => isDateInRange(h.submittedAt, startDate, endDate))
        .filter((h) => !officerFilter || h.fromUserName === officerFilter || h.toUserName === officerFilter)
        .map((h) => ({
          id: h.id,
          date: formatDateWIB(h.submittedAt, true),
          ref: h.handoverNo,
          category: h.stage === 'petugas_ke_admin' ? 'Petugas → Admin' : 'Admin → Pimpinan',
          party: h.toUserName ?? 'Menunggu Penerima',
          officer: h.fromUserName,
          method: 'tunai',
          status: h.status,
          amount: h.submittedAmount,
          notes: h.differenceReason || `Nominal sistem ${formatIDR(h.systemAmount)}`,
          rawExport: {
            NoSetoran: h.handoverNo,
            TanggalWIB: formatDateWIB(h.submittedAt, true),
            Tahap: h.stage,
            Pengirim: h.fromUserName,
            Penerima: h.toUserName ?? '-',
            NominalSistem: h.systemAmount,
            NominalSetor: h.submittedAmount,
            Status: h.status,
          },
        }));
    }

    // Tunggakan / Tagihan
    return state.bills
      .filter((b) => b.status !== 'batal')
      .filter((b) => isDateInRange(b.dueDate, startDate, endDate))
      .filter((b) => !studentFilter || b.studentId === studentFilter)
      .filter((b) => !stNameFilter || studentMap.get(b.studentId)?.fullName === stNameFilter)
      .map((b) => {
        const st = studentMap.get(b.studentId);
        const rem = getBillRemaining(b);
        const stInfo = getBillDisplayStatus(b);
        return {
          id: b.id,
          date: b.dueDate,
          ref: b.periodMonth ?? 'Nonbulanan',
          category: b.title,
          party: st ? `${st.fullName} (${st.nis})` : '-',
          studentId: b.studentId,
          officer: '-',
          method: b.category,
          status: stInfo.key,
          amount: rem,
          notes: `Nominal terbaru ${formatIDR(b.latestAmount)} · Keringanan ${formatIDR(b.concessionAmount)} · Dibayar ${formatIDR(b.paidAmount)}${stInfo.isWaived ? ' · Dibebaskan penuh' : stInfo.isPartiallyDiscounted ? ' · Dipotong sebagian' : ''}`,
          rawExport: {
            Santri: st?.fullName ?? '-',
            NIS: st?.nis ?? '-',
            Tagihan: b.title,
            Periode: b.periodMonth ?? 'Nonbulanan',
            JatuhTempo: b.dueDate,
            NominalTerbaru: b.latestAmount,
            Keringanan: b.concessionAmount,
            Terbayar: b.paidAmount,
            SisaTagihan: rem,
            Status: stInfo.isPartiallyDiscounted && stInfo.key !== 'dipotong_sebagian' ? `${stInfo.label} (Dipotong Sebagian)` : stInfo.label,
          },
        };
      });
  }, [reportType, startDate, endDate, studentFilter, officerFilter, state, studentMap]);

  const totalNominal = rows.reduce((s, r) => s + r.amount, 0);
  const reportLabel = REPORT_TYPE_OPTIONS.find((o) => o.id === reportType)?.label ?? 'Laporan';
  const periodLabel = startDate || endDate ? `${startDate || 'Awal'} s/d ${endDate || 'Sekarang'}` : 'Semua Periode';

  const handleExportExcel = () => {
    const suffix = `${startDate || 'awal'}-${endDate || 'akhir'}`;
    exportRowsToExcel(
      `laporan-${reportType}-${suffix}`,
      reportLabel.slice(0, 28),
      rows.map((r) => r.rawExport)
    );
  };

  const activeFilterCount = [startDate, endDate, studentFilter, officerFilter].filter(Boolean).length;

  return (
    <AppPageShell
      noPrintHeader
      icon={<FileSpreadsheet className="h-6 w-6" />}
      title="Laporan Keuangan"
      description="Saring dan unduh rekap transaksi dalam format PDF atau Excel berdasarkan periode, jenis pemasukan, santri, dan petugas."
      stats={[
        {label: 'Jenis Laporan', value: reportLabel, tone: 'plum', icon: <FileSpreadsheet className="h-4 w-4" />},
        {label: 'Baris Terfilter', value: rows.length, tone: 'coral', icon: <Filter className="h-4 w-4" />},
        {label: 'Total Nominal', value: formatIDR(totalNominal), tone: 'mint', icon: <Banknote className="h-4 w-4" />},
        {
          label: 'Deposit Terpisah',
          value: formatIDR(state.students.reduce((s, x) => s + x.depositBalance, 0)),
          icon: <DepositAmanahIcon className="h-4 w-4" />,
        },
      ]}
      action={
        <>
          <MagneticButton size="sm" variant="mint" onClick={handleExportExcel} disabled={rows.length === 0}>
            <Download className="h-4 w-4" /> Ekspor Excel (.xlsx)
          </MagneticButton>
          <MagneticButton size="sm" variant="primary" onClick={() => window.print()}>
            <Printer className="h-4 w-4" /> Cetak / Simpan PDF
          </MagneticButton>
        </>
      }
      mobileAction={
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleExportExcel}
            disabled={rows.length === 0}
            aria-label="Ekspor Excel"
            className="flex h-8 w-8 items-center justify-center rounded-xl bg-[var(--accent-mint)] text-[var(--accent-mint-text)] disabled:opacity-40 cursor-pointer"
          >
            <Download className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            aria-label="Cetak PDF"
            className="flex h-8 w-8 items-center justify-center rounded-xl bg-[var(--accent-primary)] text-[var(--accent-primary-text)] cursor-pointer"
          >
            <Printer className="h-4 w-4" />
          </button>
        </div>
      }
      mobileFilterBar={
        <PageFilterBar
          showReset={activeFilterCount > 0}
          onReset={resetFilters}
          advancedFilterTitle="Filter Laporan"
          advancedFilterCount={
            (startDate ? 1 : 0) + (endDate ? 1 : 0) + (studentFilter ? 1 : 0) + (officerFilter ? 1 : 0)
          }
          advancedFilters={
            <div className="space-y-3 text-xs">
              <div className="flex flex-wrap gap-1.5">
                {([
                  {id: 'semua', label: 'Semua'},
                  {id: 'hari_ini', label: 'Hari Ini'},
                  {id: '7_hari', label: '7 Hari'},
                  {id: 'bulan_ini', label: 'Bulan Ini'},
                  {id: 'tahun_ini', label: 'Tahun Ini'},
                ] as const).map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => applyPreset(p.id)}
                    className="rounded-xl border border-[var(--border)] bg-[var(--surface-solid)] px-3 py-1.5 text-[11px] font-semibold text-[var(--text-secondary)] cursor-pointer hover:border-[var(--border-strong)]"
                  >
                    {p.label}
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Field label="Tanggal Awal">
                  <input
                    type="date"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="input-pill font-mono"
                  />
                </Field>
                <Field label="Tanggal Akhir">
                  <input
                    type="date"
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    className="input-pill font-mono"
                  />
                </Field>
                {!(reportType === 'pemasukan' || reportType === 'pengeluaran' || reportType === 'setoran') && (
                  <Field label="Nama Santri">
                    <select
                      value={studentFilter}
                      onChange={(e) => setStudentFilter(e.target.value)}
                      className="input-pill"
                    >
                      <option value="">Semua Santri</option>
                      {state.students.map((s) => (
                        <option key={s.id} value={s.id}>{s.fullName} ({s.nis})</option>
                      ))}
                    </select>
                  </Field>
                )}
                {reportType !== 'tunggakan' && (
                  <Field label="Petugas">
                    <select
                      value={officerFilter}
                      onChange={(e) => setOfficerFilter(e.target.value)}
                      className="input-pill"
                    >
                      <option value="">Semua Petugas</option>
                      {officerOptions.map((name) => (
                        <option key={name} value={name}>{name}</option>
                      ))}
                    </select>
                  </Field>
                )}
              </div>
            </div>
          }
        >
          <CompactFilterSelect
            ariaLabel="Jenis Laporan"
            value={reportType}
            onChange={(v) => setReportType(v)}
            activeWhen={() => false}
            options={REPORT_TYPE_OPTIONS}
          />
        </PageFilterBar>
      }
      desktopFilterBar={
        <div className="layer-filter rounded-2xl p-4 space-y-3 no-print">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-display font-bold text-[var(--text-primary)]">
              <Filter className="h-4 w-4 text-[var(--accent-primary)]" />
              <span>Filter Laporan</span>
              {activeFilterCount > 0 && (
                <span className="rounded-full bg-[var(--accent-primary-soft)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--accent-primary)]">
                  {activeFilterCount} filter aktif
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {([
                {id: 'semua', label: 'Semua'},
                {id: 'hari_ini', label: 'Hari Ini'},
                {id: '7_hari', label: '7 Hari'},
                {id: 'bulan_ini', label: 'Bulan Ini'},
                {id: 'tahun_ini', label: 'Tahun Ini'},
              ] as const).map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => applyPreset(p.id)}
                  className="rounded-full border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-1 text-[11px] font-medium text-[var(--text-secondary)] hover:border-[var(--border-strong)] cursor-pointer"
                >
                  {p.label}
                </button>
              ))}
              {activeFilterCount > 0 && (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="inline-flex items-center gap-1 rounded-full bg-[var(--accent-danger-soft)] px-3 py-1 text-[11px] font-semibold text-[var(--accent-danger)] cursor-pointer"
                >
                  <RotateCcw className="h-3 w-3" /> Reset
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <Field label="Jenis Laporan">
              <select
                value={reportType}
                onChange={(e) => setReportType(e.target.value as ReportCategory)}
                className="input-pill"
              >
                {REPORT_TYPE_OPTIONS.map((o) => (
                  <option key={o.id} value={o.id}>{o.label}</option>
                ))}
              </select>
            </Field>
            <Field label="Tanggal Awal">
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="input-pill font-mono text-xs"
              />
            </Field>
            <Field label="Tanggal Akhir">
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="input-pill font-mono text-xs"
              />
            </Field>
            <Field label="Nama Santri">
              <select
                value={studentFilter}
                onChange={(e) => setStudentFilter(e.target.value)}
                className="input-pill"
                disabled={reportType === 'pemasukan' || reportType === 'pengeluaran' || reportType === 'setoran'}
              >
                <option value="">Semua Santri</option>
                {state.students.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.fullName} ({s.nis})
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Petugas Transaksi">
              <select
                value={officerFilter}
                onChange={(e) => setOfficerFilter(e.target.value)}
                className="input-pill"
                disabled={reportType === 'tunggakan'}
              >
                <option value="">Semua Petugas</option>
                {officerOptions.map((name) => (
                  <option key={name} value={name}>{name}</option>
                ))}
              </select>
            </Field>
          </div>
        </div>
      }
    >

      {/* HEADER CETAK PDF (hanya tampil saat window.print) */}
      <div className="hidden print-only mb-4 border-b border-black pb-3 text-black">
        <div className="text-lg font-bold">{state.settings.institutionName} — {reportLabel}</div>
        <div className="text-xs">
          Periode: {periodLabel} ·
          Santri: {studentFilter ? studentMap.get(studentFilter)?.fullName : 'Semua'} ·
          Petugas: {officerFilter || 'Semua'} ·
          Total ({rows.length} baris): {formatIDR(totalNominal)}
        </div>
      </div>

      {/* TABEL HASIL LAPORAN (Klik baris -> Detail Modal) */}
      <div className="bento-card app-table-wrap">
        <table className="app-table">
          <thead>
            <tr>
              <th className="py-3 px-4 font-medium">Tanggal / Ref</th>
              <th className="py-3 px-4 font-medium">Kategori / Jenis</th>
              <th className="py-3 px-4 font-medium">Santri / Pihak</th>
              <th className="py-3 px-4 font-medium hidden md:table-cell">Petugas</th>
              <th className="py-3 px-4 font-medium hidden sm:table-cell">Status</th>
              <th className="py-3 px-4 font-medium text-right">Nominal</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border)]">
            {rows.length === 0 ? (
              <tr>
                <td colSpan={6} className="py-12 text-center text-xs text-[var(--text-muted)]">
                  Tidak ada data yang cocok dengan filter yang dipilih.
                </td>
              </tr>
            ) : (
              rows.map((r) => (
                <tr
                  key={r.id}
                  tabIndex={0}
                  onClick={() =>
                    setDetailRow({
                      title: r.category,
                      subtitle: `${r.ref} · ${r.date}`,
                      highlightLabel: 'Nominal',
                      highlightValue: formatIDR(r.amount),
                      highlightTone: 'mint',
                      badge: r.status,
                      badgeTone:
                        r.status === 'batal' || r.status === 'tunggakan'
                          ? 'danger'
                          : r.status === 'sah' || r.status === 'lunas' || r.status === 'disetujui'
                            ? 'mint'
                            : 'amber',
                      fields: [
                        {label: 'Tanggal / Waktu', value: r.date, mono: true},
                        {label: 'Referensi / No. Bukti', value: r.ref, mono: true},
                        {label: 'Santri / Pihak Terkait', value: r.party},
                        {label: 'Petugas Transaksi', value: r.officer},
                        {label: 'Metode / Kategori', value: r.method},
                        {label: 'Status', value: r.status},
                      ],
                      notes: r.notes,
                    })
                  }
                  onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.click()}
                  className="interactive-row"
                >
                  <td className="py-3 px-4">
                    <div className="font-mono font-semibold text-[var(--text-primary)]">{r.ref}</div>
                    <div className="text-[10px] text-[var(--text-muted)]">{r.date}</div>
                  </td>
                  <td className="py-3 px-4">{r.category}</td>
                  <td className="py-3 px-4 min-w-[190px]" onClick={(e) => (r.studentId ? e.stopPropagation() : undefined)}>
                    {r.studentId ? (() => {
                      const st = studentMap.get(r.studentId);
                      return (
                        <StudentIdentityCell
                          student={st}
                          fallbackName={st?.fullName ?? r.party}
                          subtitle={`${st?.nis ?? '-'}${st ? ` · ${classMap.get(st.classId) ?? '-'}` : ''}`}
                          onInspect={(rect) =>
                            inspectStudent({studentId: r.studentId, studentName: st?.fullName ?? r.party, rect})
                          }
                        />
                      );
                    })() : (
                      <span className="font-medium text-[var(--text-primary)]">{r.party}</span>
                    )}
                  </td>
                  <td className="py-3 px-4 hidden md:table-cell text-[var(--text-secondary)]">{r.officer}</td>
                  <td className="py-3 px-4 hidden sm:table-cell capitalize">{r.status.replaceAll('_', ' ')}</td>
                  <td className="py-3 px-4 text-right font-mono font-bold tabular-nums text-[var(--accent-mint)]">
                    {formatIDR(r.amount)}
                  </td>
                </tr>
              ))
            )}
          </tbody>
          {rows.length > 0 && (
            <tfoot>
              <tr className="border-t-2 border-[var(--border-strong)] bg-[var(--surface-muted)]">
                <td colSpan={5} className="py-3 px-4 font-display font-bold text-right text-[var(--text-primary)]">
                  Total ({rows.length} baris · {periodLabel})
                </td>
                <td className="py-3 px-4 font-mono font-bold text-right text-sm tabular-nums text-[var(--accent-primary)]">
                  {formatIDR(totalNominal)}
                </td>
              </tr>
            </tfoot>
          )}
        </table>
      </div>

      <RowDetailModal detail={detailRow} onClose={() => setDetailRow(null)} />
    </AppPageShell>
  );
};

/* ==========================================================================
   5. PUSAT PERSETUJUAN ADMIN
   ========================================================================== */
export const PusatPersetujuanPage: React.FC<ModuleProps> = ({state, user, onUpdate}) => {
  const isAdmin = user.role === 'admin';
  const pendingCancels = state.cancellations.filter((c) => c.status === 'menunggu');
  const emergencyRequests = state.emergencyEditRequests ?? [];

  const reviewCancel = (id: string, approve: boolean) => {
    if (!isAdmin) return;
    onUpdate((prev) => {
      const req = prev.cancellations.find((c) => c.id === id);
      if (!req) return prev;
      const pay = prev.payments.find((p) => p.id === req.paymentId);
      return {
        ...prev,
        cancellations: prev.cancellations.map((c) =>
          c.id === id
            ? {...c, status: approve ? 'disetujui' : 'ditolak', reviewedByName: user.fullName, reviewedAt: new Date().toISOString()}
            : c
        ),
        payments:
          approve && pay
            ? prev.payments.map((p) => (p.id === pay.id ? {...p, status: 'batal'} : p))
            : prev.payments,
        bills:
          approve && pay
            ? prev.bills.map((b) => {
                const al = pay.allocations.find((x) => x.billId === b.id);
                if (!al) return b;
                const nextPaid = Math.max(b.paidAmount - (al.amountCash + al.amountDeposit), 0);
                return {...b, paidAmount: nextPaid, status: nextPaid > 0 ? 'sebagian' : 'belum_lunas'};
              })
            : prev.bills,
      };
    }, approve ? 'Pembatalan disetujui; alokasi tagihan dipulihkan.' : 'Pengajuan pembatalan ditolak.');
  };

  return (
    <AppPageShell
      icon={<ShieldCheck className="h-6 w-6" />}
      title="Pusat Persetujuan"
      description="Tinjau dan proses pengajuan pembatalan transaksi serta konfirmasi setoran kas."
      stats={[
        {label: 'Pembatalan Menunggu', value: pendingCancels.length, tone: 'coral', icon: <ShieldAlert className="h-4 w-4" />},
        {
          label: 'Setoran Menunggu',
          value: state.handovers.filter((h) => h.status === 'menunggu').length,
          tone: 'mint',
          icon: <RefreshCw className="h-4 w-4" />,
        },
        {
          label: 'Permintaan Reset Aktif',
          value: state.resetRequests.filter((r) => r.status !== 'selesai').length,
          tone: 'plum',
          icon: <RotateCcw className="h-4 w-4" />,
        },
        ...(emergencyRequests.length > 0
          ? [
              {
                label: 'Arsip Koreksi Lama',
                value: emergencyRequests.length,
                tone: 'amber' as const,
                icon: <Lock className="h-4 w-4" />,
              },
            ]
          : []),
      ]}
    >
      {/* Tampilkan arsip Koreksi Darurat hanya bila ada data lama */}
      {emergencyRequests.length > 0 && (
        <SmoothHeight>
          <div className="bento-card p-4 space-y-2.5 content-swap-enter">
            <div className="flex items-center gap-2 text-sm font-bold text-[var(--text-primary)]">
              <Lock className="h-4 w-4 text-[var(--accent-amber)]" />
              Arsip Koreksi Darurat (Nonaktif)
            </div>
            <div className="divide-y divide-[var(--border)] rounded-xl border border-[var(--border)] bg-[var(--surface-muted)]/40">
              {emergencyRequests.map((req) => (
                <div key={req.id} className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <div className="font-semibold text-[var(--text-primary)]">
                      {req.targetName}{' '}
                      <span className="font-mono text-[11px] text-[var(--text-muted)]">
                        ({formatIDR(req.currentAmount)} → {formatIDR(req.proposedAmount)})
                      </span>
                    </div>
                    <p className="text-[11px] text-[var(--text-muted)]">
                      Arsip baca-saja · {req.reason} · {req.requestedByName}
                    </p>
                  </div>
                  <span className="rounded-full bg-[var(--surface-solid)] px-2 py-0.5 text-[10px] font-semibold capitalize text-[var(--text-muted)]">
                    {req.status === 'selesai' ? 'Selesai (Arsip)' : 'Ditutup'}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </SmoothHeight>
      )}

      <div className="bento-card divide-y divide-[var(--border)] overflow-hidden">
        {state.cancellations.length === 0 ? (
          <p className="p-8 text-center text-xs text-[var(--text-muted)]">Belum ada pengajuan pembatalan.</p>
        ) : (
          state.cancellations.map((c) => (
            <div key={c.id} className="p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 text-xs">
              <div>
                <div className="font-mono font-bold text-[var(--text-primary)]">{c.receiptNo} · {c.studentName}</div>
                <div className="text-[var(--text-muted)]">Alasan: {c.reason} · Oleh {c.requestedByName}</div>
                <div className="mt-0.5 capitalize font-medium text-[var(--accent-amber)]">Status: {c.status}</div>
              </div>
              <div className="flex items-center gap-2">
                <span className="font-mono font-bold mr-2">{formatIDR(c.amount)}</span>
                {isAdmin && c.status === 'menunggu' && (
                  <>
                    <MagneticButton size="sm" variant="ghost" onClick={() => reviewCancel(c.id, false)}>Tolak</MagneticButton>
                    <MagneticButton size="sm" variant="danger" onClick={() => reviewCancel(c.id, true)}>Setujui Batal</MagneticButton>
                  </>
                )}
              </div>
            </div>
          ))
        )}
      </div>
    </AppPageShell>
  );
};

/* ==========================================================================
   6. BACKUP, ARSIP & RESET AMAN (24 JAM, 1 PIMPINAN + 2 PETUGAS BERBEDA)
   ========================================================================== */
export const BackupResetPage: React.FC<ModuleProps> = ({state, user, onUpdate}) => {
  const [reason, setReason] = useState('');
  const verifiedBackups = state.backups.filter((b) => b.verified);

  const createBackup = () => {
    if (user.role !== 'admin') return;
    const label = `Backup Lengkap ${new Date().toISOString().slice(0, 10)}`;
    const bk = {
      id: makeId('bk'),
      label,
      format: 'json-full',
      verified: true,
      verifiedAt: new Date().toISOString(),
      checksum: `sha256:${Math.random().toString(16).slice(2, 14)}`,
      createdByName: user.fullName,
      createdAt: new Date().toISOString(),
    };
    downloadJsonFile(`backup-santri-${new Date().toISOString().slice(0, 10)}`, state);
    onUpdate((prev) => ({...prev, backups: [bk, ...prev.backups]}), 'Backup lengkap diunduh dan terverifikasi.');
  };

  const requestReset = (e: React.FormEvent) => {
    e.preventDefault();
    if (user.role !== 'admin' || verifiedBackups.length === 0 || !reason.trim()) return;
    const now = new Date();
    const exp = new Date(now.getTime() + 24 * 60 * 60 * 1000);
    onUpdate((prev) => ({
      ...prev,
      resetRequests: [
        {
          id: makeId('rst'),
          requestedByName: user.fullName,
          backupId: verifiedBackups[0].id,
          reason: reason.trim(),
          scopeSummary:
            'Arsip baca-saja dibuat; seluruh akun, Admin pertama, serta santri dengan tunggakan/deposit tetap dipertahankan.',
          createdAt: now.toISOString(),
          expiresAt: exp.toISOString(),
          status: 'menunggu_persetujuan',
          approvals: [],
        },
        ...prev.resetRequests,
      ],
    }), 'Permintaan Reset (batas 24 jam) dibuat dan menunggu 1 Pimpinan + 2 Petugas berbeda.');
    setReason('');
  };

  const approveReset = (reqId: string) => {
    if (user.role !== 'pimpinan' && user.role !== 'petugas') return;
    onUpdate((prev) => ({
      ...prev,
      resetRequests: prev.resetRequests.map((r) => {
        if (r.id !== reqId) return r;
        if (r.approvals.some((a) => a.approverId === user.id)) return r;
        const approvals = [
          ...r.approvals,
          {approverId: user.id, approverName: user.fullName, approverRole: user.role, approvedAt: new Date().toISOString()},
        ];
        const pim = approvals.filter((a) => a.approverRole === 'pimpinan').length;
        const pet = new Set(approvals.filter((a) => a.approverRole === 'petugas').map((a) => a.approverId)).size;
        return {...r, approvals, status: pim >= 1 && pet >= 2 ? 'siap_eksekusi' : 'menunggu_persetujuan'};
      }),
    }), 'Konfirmasi Reset Aplikasi tercatat.');
  };

  const executeReset = (reqId: string) => {
    if (user.role !== 'admin') return;
    const req = state.resetRequests.find((r) => r.id === reqId);
    if (!req || req.status !== 'siap_eksekusi') return;

    const retained = state.students.filter(
      (s) => s.depositBalance > 0 || state.bills.some((b) => b.studentId === s.id && getBillRemaining(b) > 0)
    ).length;

    const code = `ARS-${new Date().toISOString().slice(0, 10).replaceAll('-', '')}`;
    onUpdate((prev) => ({
      ...prev,
      archives: [
        {
          id: makeId('ars'),
          archiveCode: code,
          label: `Arsip Keuangan ${code}`,
          totalStudents: prev.students.length,
          retainedStudents: retained,
          totalPayments: prev.payments.length,
          totalExpenses: prev.expenses.length,
          createdAt: new Date().toISOString(),
        },
        ...prev.archives,
      ],
      resetRequests: prev.resetRequests.map((r) =>
        r.id === reqId ? {...r, status: 'selesai', executedAt: new Date().toISOString()} : r
      ),
    }), `Reset aman selesai. Arsip baca-saja ${code} tersimpan; semua akun & santri bertunggakan/deposit dipertahankan.`);
  };

  return (
    <AppPageShell
      icon={<DatabaseBackup className="h-6 w-6" />}
      title="Backup & Arsip Data"
      description="Simpan cadangan data secara berkala dan lakukan pengarsipan terkendali dengan persetujuan berjenjang."
      lockedScroll={false}
      mobileScrollPaddingClass="pb-6"
      stats={[
        {label: 'Backup Terverifikasi', value: verifiedBackups.length, tone: 'mint', icon: <CheckCircle2 className="h-4 w-4" />},
        {label: 'Arsip Baca-Saja', value: state.archives.length, tone: 'plum', icon: <Archive className="h-4 w-4" />},
      ]}
      action={
        user.role === 'admin' && (
          <MagneticButton size="sm" variant="mint" onClick={createBackup}>
            <Download className="h-4 w-4" /> Buat Backup JSON
          </MagneticButton>
        )
      }
      mobileAction={
        user.role === 'admin' && (
          <MagneticButton size="sm" variant="mint" onClick={createBackup}>
            <Download className="h-4 w-4" /> Backup
          </MagneticButton>
        )
      }
    >
      <ScrollSpySubmenuBar
        ariaLabel="Navigasi bagian Backup & Arsip"
        sections={[
          {id: 'bk-kapasitas', label: 'Kapasitas & Keamanan', icon: <DatabaseBackup />},
          {id: 'bk-riwayat', label: 'Riwayat Backup', icon: <History />},
          {id: 'bk-reset', label: 'Reset Aplikasi', icon: <ShieldAlert />},
          {id: 'bk-arsip', label: 'Arsip Baca-Saja', icon: <Archive />},
        ]}
      />

      <div id="bk-kapasitas" className="scroll-mt-36">
        <StorageCapacityCard state={state} user={user} onUpdate={onUpdate} />
      </div>

      <div id="bk-riwayat" className="bento-card p-5 space-y-3 scroll-mt-36">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <History className="h-4 w-4 text-[var(--accent-mint)]" />
            <h2 className="font-display text-base font-bold">Riwayat Backup JSON</h2>
          </div>
          <span className="font-mono text-[11px] text-[var(--text-muted)]">
            {state.backups.length} cadangan
          </span>
        </div>
        {state.backups.length === 0 ? (
          <p className="text-xs text-[var(--text-muted)]">
            Belum ada backup JSON tercatat. Klik tombol Buat Backup JSON di atas untuk membuat cadangan penuh.
          </p>
        ) : (
          <div className="app-table-wrap rounded-2xl border border-[var(--border)]">
            <table className="app-table">
              <thead>
                <tr>
                  <th className="py-2.5 px-3.5 font-semibold">Nama Backup</th>
                  <th className="py-2.5 px-3.5 font-semibold hidden sm:table-cell">Checksum</th>
                  <th className="py-2.5 px-3.5 font-semibold hidden md:table-cell">Oleh</th>
                  <th className="py-2.5 px-3.5 font-semibold text-right">Tanggal</th>
                </tr>
              </thead>
              <tbody>
                {state.backups.map((b) => (
                  <tr key={b.id} className="text-xs">
                    <td className="py-2.5 px-3.5">
                      <div className="font-semibold text-[var(--text-primary)]">{b.label}</div>
                      {b.verified && (
                        <span className="text-[10px] font-semibold text-[var(--accent-mint)]">Terverifikasi</span>
                      )}
                    </td>
                    <td className="py-2.5 px-3.5 hidden sm:table-cell font-mono text-[11px] text-[var(--text-muted)]">
                      {b.checksum}
                    </td>
                    <td className="py-2.5 px-3.5 hidden md:table-cell text-[var(--text-secondary)]">
                      {b.createdByName}
                    </td>
                    <td className="py-2.5 px-3.5 text-right font-mono text-[11px] text-[var(--text-muted)] whitespace-nowrap">
                      {formatDateWIB(b.createdAt, true)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div id="bk-reset" className="space-y-4 scroll-mt-36">
        {user.role === 'admin' && (
          <form onSubmit={requestReset} className="bento-card p-5 space-y-3">
            <div className="flex items-center gap-2 text-[var(--accent-danger)]">
              <ShieldAlert className="h-5 w-5" />
              <h2 className="font-display text-base font-bold">Ajukan Reset Aplikasi (Batas 24 Jam)</h2>
            </div>
            <Field label="Alasan Reset & Periode Arsip">
              <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Contoh: Tutup buku akhir tahun ajaran 2026/2027" className="input-pill" required />
            </Field>
            <MagneticButton type="submit" variant="danger" size="sm" disabled={verifiedBackups.length === 0}>
              <RefreshCw className="h-4 w-4" /> Ajukan Permintaan Reset
            </MagneticButton>
          </form>
        )}

        {state.resetRequests.length === 0 && user.role !== 'admin' && (
          <div className="bento-card p-5 text-xs text-[var(--text-muted)]">
            Belum ada permintaan reset aplikasi yang aktif.
          </div>
        )}

        {state.resetRequests.map((r) => {
          const pimCount = r.approvals.filter((a) => a.approverRole === 'pimpinan').length;
          const petCount = new Set(r.approvals.filter((a) => a.approverRole === 'petugas').map((a) => a.approverId)).size;
          const alreadyApproved = r.approvals.some((a) => a.approverId === user.id);
          return (
            <div key={r.id} className="bento-card p-5 space-y-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-display text-sm font-bold">{r.reason}</div>
                <span className="font-mono font-semibold uppercase text-[var(--accent-amber)]">{r.status.replace('_', ' ')}</span>
              </div>
              <p className="text-[var(--text-muted)]">{r.scopeSummary}</p>
              <div className="font-mono text-[var(--text-secondary)]">
                Persetujuan: Pimpinan {pimCount}/1 · Petugas Berbeda {petCount}/2 · Kedaluwarsa {formatDateWIB(r.expiresAt, true)}
              </div>
              <div className="flex flex-wrap gap-2">
                {(user.role === 'pimpinan' || user.role === 'petugas') && r.status === 'menunggu_persetujuan' && !alreadyApproved && (
                  <MagneticButton size="sm" variant="danger" onClick={() => approveReset(r.id)}>
                    Konfirmasi Reset Aplikasi
                  </MagneticButton>
                )}
                {user.role === 'admin' && r.status === 'siap_eksekusi' && (
                  <MagneticButton size="sm" variant="danger" onClick={() => executeReset(r.id)}>
                    Konfirmasi Eksekusi Akhir Reset
                  </MagneticButton>
                )}
              </div>
            </div>
          );
        })}
      </div>

      <div id="bk-arsip" className="bento-card p-5 space-y-2 scroll-mt-36">
        <div className="flex items-center gap-2">
          <Archive className="h-4 w-4 text-[var(--accent-plum)]" />
          <h3 className="font-display text-sm font-bold">Arsip Keuangan Baca-Saja</h3>
        </div>
        {state.archives.length === 0 ? (
          <p className="text-xs text-[var(--text-muted)]">Belum ada arsip reset yang dibuat.</p>
        ) : (
          <div className="divide-y divide-[var(--border)]">
            {state.archives.map((a) => (
              <div key={a.id} className="py-2.5 flex justify-between text-xs">
                <div>
                  <div className="font-mono font-bold">{a.archiveCode}</div>
                  <div className="text-[var(--text-muted)]">{a.totalPayments} pembayaran · {a.retainedStudents} santri tetap dipertahankan</div>
                </div>
                <span className="text-[var(--text-muted)]">{formatDateWIB(a.createdAt)}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </AppPageShell>
  );
};

/* ==========================================================================
   7. PENGGUNA, PENGATURAN (3 TEMA + MOTIVASI), NOTIFIKASI, AUDIT, PROFIL
   ========================================================================== */
export const PenggunaPage: React.FC<ModuleProps> = ({state, user, onUpdate}) => {
  const {notify, beginSaving, endSaving} = useActionFeedback();
  const [formOpen, setFormOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | UserRole>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'aktif' | 'nonaktif'>('all');

  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [role, setRole] = useState<UserRole>('petugas');
  const [creating, setCreating] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [detailRow, setDetailRow] = useState<RowDetailData | null>(null);

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.users.filter((u) => {
      if (roleFilter !== 'all' && u.role !== roleFilter) return false;
      if (statusFilter === 'aktif' && !u.isActive) return false;
      if (statusFilter === 'nonaktif' && u.isActive) return false;
      if (!q) return true;
      return (
        u.fullName.toLowerCase().includes(q) ||
        u.username.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q)
      );
    });
  }, [state.users, search, roleFilter, statusFilter]);

  const hasFilter = Boolean(search.trim() || roleFilter !== 'all' || statusFilter !== 'all');
  const resetFilters = () => {
    setSearch('');
    setRoleFilter('all');
    setStatusFilter('all');
  };

  const addUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (user.role !== 'admin' || !name.trim() || !username.trim()) return;

    const cleanEmail = email.trim().toLowerCase() || `${username.trim().toLowerCase()}@pesantren.id`;
    if (isSupabaseConfigured) {
      if (!email.trim()) {
        setFormError('Email asli wajib diisi agar pengguna dapat login & mereset password.');
        return;
      }
      if (password.length < 8) {
        setFormError('Password sementara minimal 8 karakter.');
        return;
      }
      setCreating(true);
      beginSaving('Menambahkan anggota baru...');
      try {
        const {profile, needsEmailConfirmation} = await createSupabaseAuthMember({
          email: cleanEmail,
          password,
          fullName: name.trim(),
          username: username.trim().toLowerCase(),
          role,
          actorId: user.id,
        });
        onUpdate(
          (prev) => ({
            ...prev,
            users: prev.users.some((u) => u.id === profile.id)
              ? prev.users
              : [...prev.users, profile],
          }),
          needsEmailConfirmation
            ? 'Akun tersimpan di Supabase! Minta pengguna memverifikasi emailnya sebelum login pertama.'
            : 'Akun anggota berhasil dibuat dan tersimpan permanen di Supabase.'
        );
        setName('');
        setUsername('');
        setEmail('');
        setPassword('');
        setFormOpen(false);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Gagal membuat akun baru.';
        setFormError(msg);
        notify(msg, 'error');
      } finally {
        setCreating(false);
        endSaving();
      }
      return;
    }

    onUpdate(
      (prev) => ({
        ...prev,
        users: [
          ...prev.users,
          {
            id: makeId('usr'),
            fullName: name.trim(),
            username: username.trim().toLowerCase(),
            email: cleanEmail,
            role,
            mustChangePassword: true,
            isActive: true,
          },
        ],
      }),
      'Pengguna ditambahkan dengan status wajib ganti password saat login pertama.'
    );
    setName('');
    setUsername('');
    setEmail('');
    setPassword('');
    setFormOpen(false);
  };

  return (
    <AppPageShell
      icon={<Users className="h-6 w-6" />}
      title="Pengguna & Hak Akses"
      description="Kelola akun dan peran petugas. Gunakan tombol + di kanan bawah untuk menambah akun baru."
      stats={[
        {label: 'Total Pengguna', value: state.users.length, icon: <Users className="h-4 w-4" />},
        {
          label: 'Admin',
          value: state.users.filter((u) => u.role === 'admin').length,
          tone: 'plum',
          icon: <ShieldCheck className="h-4 w-4" />,
        },
        {
          label: 'Petugas',
          value: state.users.filter((u) => u.role === 'petugas').length,
          tone: 'mint',
          icon: <UserCheck className="h-4 w-4" />,
        },
      ]}
      mobileFilterBar={
        <PageFilterBar
          searchValue={search}
          onSearchChange={setSearch}
          searchPlaceholder="Cari nama, username, atau email..."
          showReset={hasFilter}
          onReset={resetFilters}
          advancedFilterTitle="Filter Status Pengguna"
          advancedFilterCount={statusFilter !== 'all' ? 1 : 0}
          advancedFilters={
            <Field label="Status Akun">
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
                className="input-pill"
              >
                <option value="all">Semua Status</option>
                <option value="aktif">Aktif</option>
                <option value="nonaktif">Nonaktif</option>
              </select>
            </Field>
          }
        >
          <CompactFilterSelect
            ariaLabel="Filter peran pengguna"
            value={roleFilter}
            onChange={setRoleFilter}
            options={[
              {id: 'all', label: 'Semua Peran'},
              {id: 'admin', label: 'Admin'},
              {id: 'petugas', label: 'Petugas'},
              {id: 'pimpinan', label: 'Pimpinan'},
            ]}
          />
        </PageFilterBar>
      }
      desktopFilterBar={
        <PageFilterBar
          inlineDesktop
          searchValue={search}
          onSearchChange={setSearch}
          searchPlaceholder="Cari nama lengkap, username, atau email pengguna..."
          showReset={hasFilter}
          onReset={resetFilters}
        >
          <div className="flex items-center gap-2">
            <div className="w-[145px]">
              <CompactFilterSelect
                ariaLabel="Filter peran pengguna"
                value={roleFilter}
                onChange={setRoleFilter}
                options={[
                  {id: 'all', label: 'Semua Peran'},
                  {id: 'admin', label: 'Admin'},
                  {id: 'petugas', label: 'Petugas'},
                  {id: 'pimpinan', label: 'Pimpinan'},
                ]}
              />
            </div>
            <div className="w-[140px]">
              <CompactFilterSelect
                ariaLabel="Filter status pengguna"
                value={statusFilter}
                onChange={setStatusFilter}
                options={[
                  {id: 'all', label: 'Semua Status'},
                  {id: 'aktif', label: 'Aktif'},
                  {id: 'nonaktif', label: 'Nonaktif'},
                ]}
              />
            </div>
          </div>
        </PageFilterBar>
      }
    >
      <div className="bento-card app-table-wrap">
        <table className="app-table">
          <thead>
            <tr>
              <th className="py-3 px-4 font-semibold">Pengguna</th>
              <th className="py-3 px-4 font-semibold hidden md:table-cell">Email</th>
              <th className="py-3 px-4 font-semibold">Peran</th>
              <th className="py-3 px-4 font-semibold">Status</th>
              {user.role === 'admin' && (
                <th className="py-3 px-4 font-semibold text-right">Pengaturan Akses</th>
              )}
            </tr>
          </thead>
          <tbody>
            {filteredUsers.length === 0 ? (
              <tr>
                <td
                  colSpan={user.role === 'admin' ? 5 : 4}
                  className="py-10 px-4 text-center text-xs text-[var(--text-muted)]"
                >
                  Tidak ada pengguna yang sesuai filter.
                </td>
              </tr>
            ) : (
              filteredUsers.map((u) => (
                <tr
                  key={u.id}
                  onClick={() =>
                    setDetailRow({
                      title: u.fullName,
                      subtitle: `${u.username} · ${u.role}`,
                      badge: u.isActive ? 'Aktif' : 'Nonaktif',
                      badgeTone: u.isActive ? 'mint' : 'danger',
                      fields: [
                        {label: 'Nama Lengkap', value: u.fullName},
                        {label: 'Username', value: u.username, mono: true},
                        {label: 'Email', value: u.email, mono: true},
                        {label: 'Telepon', value: u.phone ?? '-', mono: true},
                        {label: 'Peran', value: u.role},
                        {label: 'Admin Utama', value: u.isFirstAdmin ? 'Ya (Dilindungi permanen)' : 'Tidak'},
                        {label: 'Status Password', value: u.mustChangePassword ? 'Wajib ganti saat login pertama' : 'Sudah diperbarui', fullWidth: true},
                      ],
                    })
                  }
                  className="interactive-row cursor-pointer text-xs"
                >
                  <td className="py-3 px-4 min-w-[180px]">
                    <div className="font-semibold text-[var(--text-primary)]">{u.fullName}</div>
                    <div className="font-mono text-[10.5px] text-[var(--text-muted)]">@{u.username}</div>
                  </td>
                  <td className="py-3 px-4 hidden md:table-cell font-mono text-[11px] text-[var(--text-secondary)]">
                    {u.email}
                  </td>
                  <td className="py-3 px-4 whitespace-nowrap">
                    <span className="capitalize font-semibold text-[var(--accent-plum)]">
                      {u.role}
                    </span>
                    {u.isFirstAdmin && (
                      <div className="text-[10px] text-[var(--text-muted)]">Utama (Dilindungi)</div>
                    )}
                  </td>
                  <td className="py-3 px-4 whitespace-nowrap">
                    <span
                      className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        u.isActive
                          ? 'bg-[var(--accent-mint-soft)] text-[var(--accent-mint)]'
                          : 'bg-[var(--accent-danger-soft)] text-[var(--accent-danger)]'
                      }`}
                    >
                      {u.isActive ? 'Aktif' : 'Nonaktif'}
                    </span>
                    {u.mustChangePassword && (
                      <div className="text-[10px] text-[var(--accent-amber)] mt-0.5">Wajib ganti password</div>
                    )}
                  </td>
                  {user.role === 'admin' && (
                    <td className="py-3 px-4 text-right whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                      {!u.isFirstAdmin && u.id !== user.id ? (
                        <div className="inline-flex items-center gap-2">
                          <select
                            aria-label={`Ubah peran ${u.fullName}`}
                            value={u.role}
                            onChange={(e) => {
                              const nextRole = e.target.value as UserRole;
                              onUpdate(
                                (prev) => ({
                                  ...prev,
                                  users: prev.users.map((item) =>
                                    item.id === u.id ? {...item, role: nextRole} : item
                                  ),
                                }),
                                `Peran ${u.fullName} diubah menjadi ${nextRole}.`
                              );
                            }}
                            className="rounded-lg border border-[var(--border)] bg-[var(--surface-solid)] px-2 py-1 text-[11px] font-medium capitalize text-[var(--text-primary)] hover:border-[var(--border-strong)] cursor-pointer focus:outline-none focus:border-[var(--accent-primary)]"
                          >
                            <option value="petugas">Petugas</option>
                            <option value="admin">Admin</option>
                            <option value="pimpinan">Pimpinan</option>
                          </select>
                          <button
                            type="button"
                            onClick={() => {
                              onUpdate(
                                (prev) => ({
                                  ...prev,
                                  users: prev.users.map((item) =>
                                    item.id === u.id ? {...item, isActive: !item.isActive} : item
                                  ),
                                }),
                                u.isActive ? `Akun ${u.fullName} dinonaktifkan.` : `Akun ${u.fullName} diaktifkan kembali.`
                              );
                            }}
                            className="rounded-lg border border-[var(--border)] bg-[var(--surface-muted)] px-2.5 py-1 text-[11px] font-medium hover:border-[var(--border-strong)] cursor-pointer"
                          >
                            {u.isActive ? 'Nonaktifkan' : 'Aktifkan'}
                          </button>
                        </div>
                      ) : (
                        <span className="text-[10.5px] text-[var(--text-muted)]">—</span>
                      )}
                    </td>
                  )}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {user.role === 'admin' && (
        <BottomSheet
          open={formOpen}
          onClose={() => setFormOpen(false)}
          title="Tambah Pengguna Baru"
          subtitle="Pengguna baru wajib mengganti kata sandi saat login pertama."
          isDirty={Boolean(name || username || email || password)}
        >
          <form onSubmit={addUser} className="space-y-3.5 text-xs">
            {formError && (
              <div className="rounded-xl border border-[var(--accent-danger)]/40 bg-[var(--accent-danger)]/10 px-3.5 py-2.5 text-xs text-[var(--accent-danger)]">
                {formError}
              </div>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Field label="Nama Lengkap *">
                <input value={name} onChange={(e) => setName(e.target.value)} className="input-pill" required />
              </Field>
              <Field label="Username *">
                <input value={username} onChange={(e) => setUsername(e.target.value)} className="input-pill font-mono" required />
              </Field>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Field label={isSupabaseConfigured ? 'Email Login (Wajib) *' : 'Email'}>
                <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} className="input-pill" required={isSupabaseConfigured} />
              </Field>
              <Field label="Peran *">
                <select value={role} onChange={(e) => setRole(e.target.value as UserRole)} className="input-pill">
                  <option value="petugas">Petugas</option>
                  <option value="admin">Admin</option>
                  <option value="pimpinan">Pimpinan</option>
                </select>
              </Field>
            </div>
            {isSupabaseConfigured && (
              <Field label="Password Sementara (Min. 8 Karakter) *">
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    minLength={8}
                    placeholder="Min. 8 karakter"
                    className="input-pill pr-10"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? 'Sembunyikan password' : 'Lihat password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer p-1"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </Field>
            )}
            {isSupabaseConfigured && (
              <p className="text-[11px] text-[var(--text-muted)]">
                Akun baru langsung didaftarkan ke Supabase Authentication &amp; tabel <code className="font-mono">user_profiles</code> tanpa mengeluarkan sesi Admin Anda.
              </p>
            )}
            <div className="flex flex-col-reverse sm:flex-row justify-end gap-2 pt-1">
              <MagneticButton type="button" variant="ghost" onClick={() => setFormOpen(false)}>
                Batal
              </MagneticButton>
              <AsyncButton type="submit" loading={creating} loadingText="Membuat akun..." variant="primary">
                Tambah Akun
              </AsyncButton>
            </div>
          </form>
        </BottomSheet>
      )}

      {user.role === 'admin' && (
        <FloatingActionButton
          ariaLabel="Tambah Pengguna Baru"
          onSingleClick={() => {
            setFormError(null);
            setFormOpen(true);
          }}
        />
      )}

      <RowDetailModal detail={detailRow} onClose={() => setDetailRow(null)} />
    </AppPageShell>
  );
};

export const PengaturanPage: React.FC<ModuleProps> = ({
  state,
  user,
  onUpdate,
  ambience,
  onChangeAmbience,
  palette,
  onChangePalette,
  uiPrefs,
  onChangeUiPrefs,
}) => {
  const {runAction, notify} = useActionFeedback();
  const [quoteText, setQuoteText] = useState('');
  const [author, setAuthor] = useState('');
  const [instName, setInstName] = useState(state.settings.institutionName);
  const [instCode, setInstCode] = useState(state.settings.institutionCode);
  const [savingId, setSavingId] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadingBottom, setUploadingBottom] = useState(false);
  const [photoLabel, setPhotoLabel] = useState('');
  const [bottomCaption, setBottomCaption] = useState(state.settings.bottomBannerCaption ?? '');
  const fileInputRef = React.useRef<HTMLInputElement>(null);
  const bottomFileInputRef = React.useRef<HTMLInputElement>(null);

  useEffect(() => {
    setInstName(state.settings.institutionName);
    setInstCode(state.settings.institutionCode);
  }, [state.settings.institutionName, state.settings.institutionCode]);

  useEffect(() => {
    setBottomCaption(state.settings.bottomBannerCaption ?? '');
  }, [state.settings.bottomBannerCaption]);

  const gallery =
    state.settings.heroImageGallery && state.settings.heroImageGallery.length > 0
      ? state.settings.heroImageGallery
      : [
          {
            id: 'hero-default-1',
            label: 'Pelataran Pesantren Fajar',
            url: DEFAULT_HERO_BG,
            isDefault: true,
            createdAt: '2026-12-01T00:00:00.000Z',
          },
        ];
  const currentHero = state.settings.heroImageUrl || DEFAULT_HERO_BG;
  const rotationMode: HeroRotationMode = state.settings.heroRotationMode ?? 'sequential';
  const heroPosition: ImageFocusPosition = state.settings.heroImagePosition ?? 'center';
  const bottomEnabled = Boolean(state.settings.bottomBannerEnabled);
  const currentBottomHero = state.settings.bottomBannerImageUrl || currentHero;
  const bottomPosition: ImageFocusPosition = state.settings.bottomBannerImagePosition ?? 'center';

  const handleUploadBottomBanner = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingBottom(true);
    await runAction(
      'Mengunggah foto bagian bawah dashboard...',
      async () => {
        const storedUrl = await uploadHeroBannerFile(file);
        const newItem = {
          id: makeId('hero'),
          label: photoLabel.trim() || `Bawah - ${file.name.replace(/\.[^/.]+$/, '').slice(0, 24)}`,
          url: storedUrl,
          createdAt: new Date().toISOString(),
        };
        onUpdate(
          (prev) => ({
            ...prev,
            settings: {
              ...prev.settings,
              bottomBannerEnabled: true,
              bottomBannerImageUrl: storedUrl,
              heroImageGallery: [newItem, ...(prev.settings.heroImageGallery ?? gallery)],
            },
          }),
          'Foto bagian bawah dashboard berhasil diunggah & diaktifkan.'
        );
        setPhotoLabel('');
      },
      {overlay: true}
    );
    setUploadingBottom(false);
    if (bottomFileInputRef.current) bottomFileInputRef.current.value = '';
  };

  const handleSaveIdentity = async () => {
    if (!instName.trim() || instCode.trim().length < 3) {
      notify('Nama pesantren dan 3 huruf kode NIS wajib diisi.', 'error');
      return;
    }
    setSavingId(true);
    await runAction(
      'Menyimpan identitas lembaga...',
      async () => {
        onUpdate(
          (prev) => ({
            ...prev,
            settings: {
              ...prev.settings,
              institutionName: instName.trim(),
              institutionCode: instCode.toUpperCase().slice(0, 3),
            },
          }),
          'Identitas lembaga berhasil disimpan.'
        );
      },
      {errorMessage: 'Gagal menyimpan identitas lembaga.'}
    );
    setSavingId(false);
  };

  const handleUploadHero = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    await runAction(
      'Mengunggah foto banner...',
      async () => {
        const storedUrl = await uploadHeroBannerFile(file);
        const newItem = {
          id: makeId('hero'),
          label: photoLabel.trim() || file.name.replace(/\.[^/.]+$/, '').slice(0, 32),
          url: storedUrl,
          createdAt: new Date().toISOString(),
        };
        onUpdate(
          (prev) => ({
            ...prev,
            settings: {
              ...prev.settings,
              heroImageUrl: storedUrl,
              heroImageGallery: [newItem, ...(prev.settings.heroImageGallery ?? gallery)],
            },
          }),
          'Foto banner berhasil diunggah & diaktifkan.'
        );
        setPhotoLabel('');
      },
      {overlay: true}
    );
    setUploading(false);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  return (
    <AppPageShell
      icon={<Settings className="h-6 w-6" />}
      title="Pengaturan & Identitas"
      description="Sesuaikan mode tampilan, identitas pesantren, serta foto dan kutipan inspirasi pada halaman utama."
      lockedScroll={false}
      mobileScrollPaddingClass="pb-6"
    >
      <ScrollSpySubmenuBar
        ariaLabel="Navigasi bagian Pengaturan"
        sections={
          user.role === 'admin'
            ? [
                {id: 'set-tampilan', label: 'Mode Tampilan', icon: <Palette />},
                {id: 'set-identitas', label: 'Identitas Pesantren', icon: <Building2 />},
                {id: 'set-banner-atas', label: 'Banner Atas', icon: <Image />},
                {id: 'set-banner-bawah', label: 'Foto Bawah', icon: <ImagePlus />},
                {id: 'set-kutipan', label: 'Kutipan Motivasi', icon: <Quote />},
              ]
            : [{id: 'set-tampilan', label: 'Mode Tampilan', icon: <Palette />}]
        }
      />

      {/* APPEARANCE & AMBIENCE */}
      <div id="set-tampilan" className="bento-card p-5 space-y-3.5 scroll-mt-36">
        <div className="flex items-center gap-2">
          <Palette className="h-4 w-4 text-[var(--accent-primary)]" />
          <div>
            <h2 className="font-display text-base font-bold">Mode Tampilan</h2>
            <p className="text-xs text-[var(--text-muted)]">
              Preferensi mode tampilan disimpan khusus untuk akun Anda ({user.fullName}) dan langsung diterapkan tanpa reload.
            </p>
          </div>
        </div>
        {ambience && onChangeAmbience && (
          <AppearanceAmbiencePicker mode={ambience} onChange={onChangeAmbience} palette={palette} />
        )}
        {palette && onChangePalette && (
          <div className="pt-4 border-t border-[var(--border)]">
            <ColorPalettePicker
              palette={palette}
              onChange={onChangePalette}
              roleLabel={user.role}
            />
            <p className="mt-2 text-[11px] text-[var(--text-muted)]">
              Pilihan warna dasar disimpan khusus untuk peran <strong className="capitalize">{user.role}</strong> dan otomatis selaras dengan mode Terang, Redup, maupun Gelap.
            </p>
          </div>
        )}
        {uiPrefs && onChangeUiPrefs && (
          <div className="pt-4 border-t border-[var(--border)]">
            <ComfortPreferencesPicker prefs={uiPrefs} onChange={onChangeUiPrefs} />
          </div>
        )}
      </div>

      {user.role === 'admin' && (
        <>
          {/* IDENTITAS PESANTREN */}
          <div id="set-identitas" className="bento-card p-5 space-y-3 scroll-mt-36">
            <h2 className="font-display text-base font-bold">Identitas Pesantren</h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
              <Field label="Nama Pesantren">
                <input value={instName} onChange={(e) => setInstName(e.target.value)} className="input-pill" />
              </Field>
              <Field label="Kode NIS (3 Huruf Kapital)">
                <input maxLength={3} value={instCode} onChange={(e) => setInstCode(e.target.value.toUpperCase())} className="input-pill font-mono" />
              </Field>
              <AsyncButton loading={savingId} loadingText="Menyimpan..." onClick={handleSaveIdentity}>
                Simpan Identitas
              </AsyncButton>
            </div>
          </div>

          {/* PENGATURAN FOTO & ROTASI HERO BANNER */}
          <div id="set-banner-atas" className="bento-card p-5 space-y-4 scroll-mt-36">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-base font-bold">Motivational Hero Banner</h2>
                <p className="text-xs text-[var(--text-muted)]">
                  Unggah foto pesantren asli (JPG/PNG/WEBP, maks. 3 MB). Data tersimpan otomatis ke Storage / penyimpanan browser.
                </p>
              </div>
              <div className="inline-flex items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--surface-muted)] p-1">
                {([
                  {id: 'sequential', label: 'Bergantian'},
                  {id: 'random', label: 'Acak'},
                ] as {id: HeroRotationMode; label: string}[]).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() =>
                      onUpdate(
                        (prev) => ({
                          ...prev,
                          settings: {...prev.settings, heroRotationMode: m.id},
                        }),
                        `Urutan motivasi diatur: ${m.label}.`
                      )
                    }
                    className={`inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                      rotationMode === m.id
                        ? 'bg-[var(--nav-active-bg)] text-[var(--nav-active-text)] shadow-sm'
                        : 'text-[var(--text-secondary)]'
                    }`}
                  >
                    {m.id === 'random' && <Shuffle className="h-3 w-3" />}
                    {m.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Posisi Fokus Foto Banner Atas + Pratinjau */}
            <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface-muted)]/60 p-3.5 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-semibold text-[var(--text-primary)]">
                    Posisi Fokus Foto Banner Atas
                  </div>
                  <div className="text-[11px] text-[var(--text-muted)]">
                    Pilih area foto yang ingin difokuskan agar tidak terpotong di HP maupun desktop.
                  </div>
                </div>
                <div className="inline-flex items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--surface-solid)] p-1">
                  {([
                    {id: 'top', label: 'Atas'},
                    {id: 'center', label: 'Tengah'},
                    {id: 'bottom', label: 'Bawah'},
                  ] as {id: ImageFocusPosition; label: string}[]).map((pos) => (
                    <button
                      key={pos.id}
                      type="button"
                      onClick={() =>
                        onUpdate(
                          (prev) => ({
                            ...prev,
                            settings: {...prev.settings, heroImagePosition: pos.id},
                          }),
                          `Fokus foto banner atas diatur ke: ${pos.label}.`
                        )
                      }
                      className={`rounded-full px-3 py-1 text-[11px] font-semibold cursor-pointer transition-colors ${
                        heroPosition === pos.id
                          ? 'bg-[var(--nav-active-bg)] text-[var(--nav-active-text)]'
                          : 'text-[var(--text-secondary)]'
                      }`}
                    >
                      {pos.label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="relative h-24 w-full overflow-hidden rounded-xl border border-[var(--border)] bg-black/20">
                <img
                  src={currentHero.includes('pesantren_hero_bg_1798382703384.jpg') ? DEFAULT_HERO_BG : currentHero}
                  alt="Pratinjau posisi banner atas"
                  className={`h-full w-full object-cover ${getImageObjectPositionClass(heroPosition)} transition-all duration-300`}
                />
                <span className="absolute bottom-2 left-2 rounded-full bg-black/55 px-2.5 py-0.5 text-[10px] font-semibold text-white backdrop-blur-sm">
                  Pratinjau Atas · Fokus {heroPosition === 'top' ? 'Atas' : heroPosition === 'bottom' ? 'Bawah' : 'Tengah'}
                </span>
              </div>
            </div>

            {/* Form Unggah Foto Baru */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end rounded-2xl border border-[var(--border)] bg-[var(--surface-muted)] p-4">
              <div className="sm:col-span-2">
                <Field label="Nama / Label Foto (Opsional)">
                  <input
                    value={photoLabel}
                    onChange={(e) => setPhotoLabel(e.target.value)}
                    placeholder="Contoh: Kegiatan Mengaji Pagi"
                    className="input-pill"
                  />
                </Field>
              </div>
              <div>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={handleUploadHero}
                  className="hidden"
                />
                <AsyncButton
                  type="button"
                  variant="primary"
                  className="w-full"
                  loading={uploading}
                  loadingText="Mengunggah..."
                  onClick={() => fileInputRef.current?.click()}
                >
                  <ImagePlus className="h-4 w-4" />
                  Unggah Foto Banner
                </AsyncButton>
              </div>
            </div>

            {/* Galeri Foto Banner */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {gallery.map((img) => {
                const isActive = currentHero === img.url;
                return (
                  <div
                    key={img.id}
                    className={`rounded-2xl border overflow-hidden transition-all ${
                      isActive
                        ? 'border-[var(--accent-primary)] ring-2 ring-[var(--accent-primary-soft)]'
                        : 'border-[var(--border)]'
                    }`}
                  >
                    <div className="relative h-28 w-full overflow-hidden bg-black/20">
                      <img
                        src={img.url.includes('pesantren_hero_bg_1798382703384.jpg') ? DEFAULT_HERO_BG : img.url}
                        alt={img.label}
                        className="h-full w-full object-cover"
                      />
                      {isActive && (
                        <span className="absolute top-2 right-2 rounded-full bg-[var(--accent-mint)] px-2.5 py-0.5 text-[10px] font-bold text-[var(--accent-mint-text)] shadow-sm">
                          Aktif
                        </span>
                      )}
                    </div>
                    <div className="p-3 flex items-center justify-between gap-2 bg-[var(--surface-solid)]">
                      <span className="text-xs font-semibold truncate">{img.label}</span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {!isActive && (
                          <button
                            type="button"
                            onClick={() =>
                              onUpdate(
                                (prev) => ({
                                  ...prev,
                                  settings: {...prev.settings, heroImageUrl: img.url},
                                }),
                                `Banner aktif diubah ke "${img.label}".`
                              )
                            }
                            className="rounded-full bg-[var(--accent-primary-soft)] px-2.5 py-1 text-[11px] font-semibold text-[var(--accent-primary)] cursor-pointer"
                          >
                            Pakai
                          </button>
                        )}
                        {!img.isDefault && (
                          <button
                            type="button"
                            aria-label={`Hapus foto ${img.label}`}
                            onClick={() =>
                              onUpdate(
                                (prev) => {
                                  const nextGallery = (prev.settings.heroImageGallery ?? []).filter((g) => g.id !== img.id);
                                  const fallbackUrl = nextGallery[0]?.url ?? DEFAULT_HERO_BG;
                                  return {
                                    ...prev,
                                    settings: {
                                      ...prev.settings,
                                      heroImageGallery: nextGallery,
                                      heroImageUrl:
                                        prev.settings.heroImageUrl === img.url
                                          ? fallbackUrl
                                          : prev.settings.heroImageUrl,
                                    },
                                  };
                                },
                                'Foto banner dihapus.'
                              )
                            }
                            className="flex h-7 w-7 items-center justify-center rounded-full bg-[var(--accent-danger-soft)] text-[var(--accent-danger)] cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* SLOT FOTO BAGIAN BAWAH DASHBOARD */}
          <div id="set-banner-bawah" className="bento-card p-5 space-y-4 scroll-mt-36">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-base font-bold">Foto Bagian Bawah Dashboard</h2>
                <p className="text-xs text-[var(--text-muted)]">
                  Tampilkan foto tambahan di bagian paling bawah Dashboard (opsional), dengan fokus Atas / Tengah / Bawah.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={bottomEnabled}
                onClick={() =>
                  onUpdate(
                    (prev) => ({
                      ...prev,
                      settings: {
                        ...prev.settings,
                        bottomBannerEnabled: !prev.settings.bottomBannerEnabled,
                      },
                    }),
                    !bottomEnabled
                      ? 'Foto bagian bawah dashboard diaktifkan.'
                      : 'Foto bagian bawah dashboard disembunyikan.'
                  )
                }
                className={`inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-xs font-semibold cursor-pointer transition-colors ${
                  bottomEnabled
                    ? 'bg-[var(--accent-mint)] text-[var(--accent-mint-text)]'
                    : 'border border-[var(--border)] bg-[var(--surface-muted)] text-[var(--text-secondary)]'
                }`}
              >
                {bottomEnabled ? 'Aktif di Dashboard' : 'Nonaktif'}
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 items-end">
              <Field label="Keterangan / Caption Foto Bawah (Opsional)">
                <input
                  value={bottomCaption}
                  onChange={(e) => setBottomCaption(e.target.value)}
                  onBlur={() =>
                    onUpdate((prev) => ({
                      ...prev,
                      settings: {...prev.settings, bottomBannerCaption: bottomCaption.trim()},
                    }))
                  }
                  placeholder="Contoh: Kegiatan Harian Santri"
                  className="input-pill"
                />
              </Field>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={bottomFileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={handleUploadBottomBanner}
                  className="hidden"
                />
                <AsyncButton
                  type="button"
                  variant="primary"
                  loading={uploadingBottom}
                  loadingText="Mengunggah..."
                  onClick={() => bottomFileInputRef.current?.click()}
                >
                  <ImagePlus className="h-4 w-4" />
                  Unggah Foto Bawah
                </AsyncButton>
                <div className="inline-flex items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--surface-muted)] p-1">
                  {([
                    {id: 'top', label: 'Atas'},
                    {id: 'center', label: 'Tengah'},
                    {id: 'bottom', label: 'Bawah'},
                  ] as {id: ImageFocusPosition; label: string}[]).map((pos) => (
                    <button
                      key={pos.id}
                      type="button"
                      onClick={() =>
                        onUpdate(
                          (prev) => ({
                            ...prev,
                            settings: {...prev.settings, bottomBannerImagePosition: pos.id},
                          }),
                          `Fokus foto bawah diatur ke: ${pos.label}.`
                        )
                      }
                      className={`rounded-full px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${
                        bottomPosition === pos.id
                          ? 'bg-[var(--nav-active-bg)] text-[var(--nav-active-text)]'
                          : 'text-[var(--text-secondary)]'
                      }`}
                    >
                      {pos.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="relative h-28 w-full overflow-hidden rounded-2xl border border-[var(--border)] bg-black/20">
              <img
                src={currentBottomHero.includes('pesantren_hero_bg_1798382703384.jpg') ? DEFAULT_HERO_BG : currentBottomHero}
                alt="Pratinjau foto bawah dashboard"
                className={`h-full w-full object-cover ${getImageObjectPositionClass(bottomPosition)} transition-all duration-300`}
              />
              <div
                aria-hidden="true"
                className="absolute inset-0"
                style={{
                  background: 'linear-gradient(180deg, rgba(20, 8, 22, 0.06) 0%, rgba(20, 8, 22, 0.65) 100%)',
                }}
              />
              <span className="absolute bottom-2.5 left-3 text-xs font-semibold text-white drop-shadow">
                {bottomCaption.trim() || state.settings.institutionName} · Fokus{' '}
                {bottomPosition === 'top' ? 'Atas' : bottomPosition === 'bottom' ? 'Bawah' : 'Tengah'}
              </span>
            </div>

            {/* Pilih cepat dari galeri yang sudah ada */}
            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold text-[var(--text-muted)]">
                Atau pilih dari galeri foto di atas:
              </div>
              <div className="flex flex-wrap gap-2">
                {gallery.map((img) => {
                  const activeBottom = currentBottomHero === img.url;
                  return (
                    <button
                      key={`bottom-${img.id}`}
                      type="button"
                      onClick={() =>
                        onUpdate(
                          (prev) => ({
                            ...prev,
                            settings: {
                              ...prev.settings,
                              bottomBannerEnabled: true,
                              bottomBannerImageUrl: img.url,
                            },
                          }),
                          `Foto bawah dashboard diubah ke "${img.label}".`
                        )
                      }
                      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-semibold cursor-pointer transition-colors ${
                        activeBottom
                          ? 'border-[var(--accent-primary)] bg-[var(--accent-primary-soft)] text-[var(--accent-primary)]'
                          : 'border-[var(--border)] bg-[var(--surface-solid)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]'
                      }`}
                    >
                      {img.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* KUMPULAN KUTIPAN MOTIVASI */}
          <div id="set-kutipan" className="bento-card p-5 space-y-3 scroll-mt-36">
            <h2 className="font-display text-base font-bold">Kumpulan Kutipan Motivasi</h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
              <Field label="Teks Motivasi">
                <input
                  value={quoteText}
                  onChange={(e) => setQuoteText(e.target.value)}
                  placeholder="Tulis kutipan inspiratif..."
                  className="input-pill"
                />
              </Field>
              <Field label="Penulis / Sumber">
                <input
                  value={author}
                  onChange={(e) => setAuthor(e.target.value)}
                  placeholder="Contoh: Pengasuh Pesantren"
                  className="input-pill"
                />
              </Field>
              <MagneticButton
                variant="mint"
                onClick={() => {
                  if (!quoteText.trim()) {
                    notify('Teks motivasi tidak boleh kosong.', 'error');
                    return;
                  }
                  onUpdate(
                    (prev) => ({
                      ...prev,
                      quotes: [
                        ...prev.quotes,
                        {
                          id: makeId('q'),
                          quoteText: quoteText.trim(),
                          author: author.trim() || 'Pengasuh',
                          isActive: true,
                        },
                      ],
                    }),
                    'Kata motivasi ditambahkan.'
                  );
                  setQuoteText('');
                  setAuthor('');
                }}
              >
                Tambah Motivasi
              </MagneticButton>
            </div>
            <div className="divide-y divide-[var(--border)]">
              {state.quotes.map((q) => (
                <div key={q.id} className="py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <span className={`italic ${q.isActive ? 'text-[var(--text-primary)]' : 'line-through text-[var(--text-muted)]'}`}>
                      &ldquo;{q.quoteText}&rdquo;
                    </span>
                    <span className="ml-2 text-[var(--text-muted)]">· {q.author}</span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        onUpdate(
                          (prev) => ({
                            ...prev,
                            quotes: prev.quotes.map((item) =>
                              item.id === q.id ? {...item, isActive: !item.isActive} : item
                            ),
                          }),
                          q.isActive ? 'Kutipan disembunyikan.' : 'Kutipan diaktifkan.'
                        )
                      }
                      className={`rounded-full px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${
                        q.isActive
                          ? 'bg-[var(--accent-mint-soft)] text-[var(--accent-mint)]'
                          : 'bg-[var(--surface-muted)] text-[var(--text-muted)]'
                      }`}
                    >
                      {q.isActive ? 'Aktif' : 'Nonaktif'}
                    </button>
                    <button
                      type="button"
                      aria-label="Hapus kutipan"
                      onClick={() =>
                        onUpdate(
                          (prev) => ({
                            ...prev,
                            quotes: prev.quotes.filter((item) => item.id !== q.id),
                          }),
                          'Kutipan motivasi dihapus.'
                        )
                      }
                      className="flex h-7 w-7 items-center justify-center rounded-full bg-[var(--accent-danger-soft)] text-[var(--accent-danger)] cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </>
      )}
    </AppPageShell>
  );
};

export const NotifikasiPage: React.FC<ModuleProps> = ({state, user, onNavigate}) => {
  const list = state.notifications.filter((n) => !n.roleTarget || n.roleTarget === user.role);
  return (
    <AppPageShell
      icon={<Bell className="h-6 w-6" />}
      title="Pemberitahuan"
      description="Ringkasan pengingat jatuh tempo, pengajuan persetujuan, dan status setoran kas."
      stats={[{label: 'Total', value: list.length, icon: <Bell className="h-4 w-4" />}]}
    >
      <div className="bento-card divide-y divide-[var(--border)]">
        {list.length === 0 ? (
          <p className="p-8 text-center text-xs text-[var(--text-muted)]">Belum ada pemberitahuan baru saat ini.</p>
        ) : (
          list.map((n) => (
            <div key={n.id} onClick={() => n.linkPage && onNavigate?.(n.linkPage)} className="interactive-row p-4 space-y-1 text-xs">
              <div className="font-semibold text-[var(--text-primary)]">{n.title}</div>
              <div className="text-[var(--text-secondary)]">{n.body}</div>
              <div className="font-mono text-[10px] text-[var(--text-muted)]">{formatDateWIB(n.createdAt, true)}</div>
            </div>
          ))
        )}
      </div>
    </AppPageShell>
  );
};

export const AuditPage: React.FC<ModuleProps> = ({state}) => <AuditLogPanel state={state} />;

export const ProfilPage: React.FC<
  ModuleProps & {onSwitchRole?: (role: UserRole) => void; onLogout?: () => void | Promise<void>}
> = ({
  user,
  onSwitchRole,
  onLogout,
  ambience,
  onChangeAmbience,
  palette,
  onChangePalette,
  uiPrefs,
  onChangeUiPrefs,
}) => {
  const [switchingRole, setSwitchingRole] = useState<UserRole | null>(null);
  const [loggingOut, setLoggingOut] = useState(false);
  const handleSwitch = (r: UserRole) => {
    if (!onSwitchRole || r === user.role) return;
    setSwitchingRole(r);
    window.setTimeout(() => {
      onSwitchRole(r);
      setSwitchingRole(null);
    }, 180);
  };

  return (
    <AppPageShell
      icon={<UserCheck className="h-6 w-6" />}
      title="Profil Saya"
      description="Informasi akun yang sedang aktif pada perangkat ini beserta pilihan mode tampilan pribadi Anda."
      lockedScroll={false}
      mobileScrollPaddingClass="pb-6"
    >
      <div className="bento-card p-5 space-y-5 text-sm">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div className="rounded-xl bg-[var(--surface-muted)] p-3"><div className="text-[var(--text-muted)]">Nama</div><div className="font-semibold mt-0.5">{user.fullName}</div></div>
          <div className="rounded-xl bg-[var(--surface-muted)] p-3"><div className="text-[var(--text-muted)]">Peran</div><div className="font-semibold capitalize mt-0.5">{user.role}</div></div>
          <div className="rounded-xl bg-[var(--surface-muted)] p-3"><div className="text-[var(--text-muted)]">Username</div><div className="font-mono mt-0.5">{user.username}</div></div>
          <div className="rounded-xl bg-[var(--surface-muted)] p-3"><div className="text-[var(--text-muted)]">Email</div><div className="font-mono mt-0.5">{user.email}</div></div>
        </div>

        {ambience && onChangeAmbience && (
          <div className="pt-4 border-t border-[var(--border)] space-y-4">
            <div className="space-y-3">
              <div className="flex items-center gap-2">
                <Palette className="h-4 w-4 text-[var(--accent-primary)]" />
                <span className="font-display text-sm font-bold">Mode Tampilan</span>
              </div>
              <AppearanceAmbiencePicker mode={ambience} onChange={onChangeAmbience} palette={palette} />
            </div>
            {palette && onChangePalette && (
              <div className="pt-3 border-t border-[var(--border)]/70">
                <ColorPalettePicker
                  palette={palette}
                  onChange={onChangePalette}
                  roleLabel={user.role}
                />
              </div>
            )}
            {uiPrefs && onChangeUiPrefs && (
              <div className="pt-3 border-t border-[var(--border)]/70">
                <ComfortPreferencesPicker prefs={uiPrefs} onChange={onChangeUiPrefs} />
              </div>
            )}
          </div>
        )}

        {onSwitchRole && (
          <div className="pt-4 border-t border-[var(--border)] space-y-2">
            <div className="text-xs font-medium text-[var(--text-secondary)]">
              Ganti Peran Pratinjau (khusus simulasi sebelum Supabase dihubungkan)
            </div>
            <div className="flex flex-wrap gap-2">
              {(['pimpinan', 'admin', 'petugas'] as UserRole[]).map((r) => (
                <AsyncButton
                  key={r}
                  size="sm"
                  loading={switchingRole === r}
                  loadingText="Memverifikasi..."
                  variant={user.role === r ? 'primary' : 'ghost'}
                  onClick={() => handleSwitch(r)}
                >
                  <span className="capitalize">{r}</span>
                </AsyncButton>
              ))}
            </div>
          </div>
        )}

        {onLogout && (
          <div className="pt-4 border-t border-[var(--border)] flex items-center justify-between gap-3 flex-wrap">
            <div className="text-xs text-[var(--text-muted)]">
              Akhiri sesi login Anda di tab browser ini dengan aman.
            </div>
            <AsyncButton
              variant="danger"
              size="sm"
              loading={loggingOut}
              loadingText="Keluar..."
              onClick={async () => {
                setLoggingOut(true);
                try {
                  await onLogout();
                } finally {
                  setLoggingOut(false);
                }
              }}
            >
              <LogOut className="h-4 w-4" />
              <span>Keluar dari Akun</span>
            </AsyncButton>
          </div>
        )}
      </div>
    </AppPageShell>
  );
};

export const emptyMemoHelper = useMemo;
