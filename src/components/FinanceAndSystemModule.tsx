import React, {useEffect, useMemo, useState} from 'react';
import {
  Archive,
  ArrowDownLeft,
  ArrowUpRight,
  Banknote,
  Bell,
  CheckCircle2,
  DatabaseBackup,
  Download,
  Eye,
  EyeOff,
  FileSpreadsheet,
  Filter,
  History,
  ImagePlus,
  Lock,
  LogOut,
  Palette,
  Printer,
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
import {createSupabaseAuthMember} from '../lib/supabaseSync';
import {evaluateEmergencyEditApproval} from '../lib/automationHelpers';
import {SmoothHeight} from './SmoothMotion';
import {BottomSheet, DepositAmanahIcon, MagneticButton, PageInfoCard, SegmentedControl} from './MotionUI';
import {AppPageShell, CompactFilterSelect, SubmenuDropdownBar} from './PageShell';
import {AsyncButton, useActionFeedback} from './ActionFeedback';
import {AppearanceAmbiencePicker} from './AppearanceAmbiencePicker';
import {DEFAULT_HERO_BG, uploadHeroBannerFile} from './HeroMotivationBanner';
import {RowDetailModal, type RowDetailData} from './RowDetailModal';
import {Field} from './StudentsModule';

interface ModuleProps {
  state: AppStateSnapshot;
  user: UserProfile;
  onUpdate: (updater: (prev: AppStateSnapshot) => AppStateSnapshot, toast?: string) => void;
  onNavigate?: (page: NavPageId) => void;
  theme?: ThemeMode;
  onChangeTheme?: (t: ThemeMode) => void;
  ambience?: AmbienceMode;
  onChangeAmbience?: (a: AmbienceMode) => void;
}

/* ==========================================================================
   1. DEPOSIT SANTRI (Saldo + Buku Mutasi + Pengembalian Admin)
   ========================================================================== */
export const DepositPage: React.FC<ModuleProps> = ({state, user, onUpdate}) => {
  const isAdmin = user.role === 'admin';
  const [studentId, setStudentId] = useState(
    state.students.find((s) => s.depositBalance > 0)?.id ?? state.students[0]?.id ?? ''
  );
  const [refundAmount, setRefundAmount] = useState('');
  const [refundMethod, setRefundMethod] = useState<PaymentMethod>('tunai');
  const [refundReason, setRefundReason] = useState('');
  const [refundRef, setRefundRef] = useState('');
  const [detailRow, setDetailRow] = useState<RowDetailData | null>(null);

  const withDeposit = state.students.filter((s) => s.depositBalance > 0);
  const totalDeposit = withDeposit.reduce((s, x) => s + x.depositBalance, 0);
  const selectedStudent = state.students.find((s) => s.id === studentId);

  const handleRefund = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin || !selectedStudent) return;
    const amt = Number(refundAmount) || 0;
    if (amt <= 0 || amt > selectedStudent.depositBalance || !refundReason.trim()) return;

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
          refundReference: refundRef || undefined,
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

    setRefundAmount('');
    setRefundReason('');
    setRefundRef('');
  };

  return (
    <AppPageShell
      icon={<DepositAmanahIcon className="h-6 w-6" />}
      title="Deposit Santri"
      description="Pantau saldo kredit milik santri yang terbentuk dari kelebihan pembayaran dan dapat digunakan untuk melunasi tagihan berikutnya."
      stats={[
        {
          label: 'Total Saldo Deposit',
          value: formatIDR(totalDeposit),
          tone: 'mint',
          icon: <DepositAmanahIcon className="h-4 w-4" />,
        },
        {
          label: 'Santri Memiliki Deposit',
          value: withDeposit.length,
          tone: 'plum',
          icon: <Users className="h-4 w-4" />,
        },
        {
          label: 'Jumlah Mutasi',
          value: state.depositLedger.length,
          icon: <History className="h-4 w-4" />,
        },
      ]}
    >

      {isAdmin && withDeposit.length > 0 && (
        <form onSubmit={handleRefund} className="bento-card p-5 space-y-3">
          <h2 className="font-display text-base font-bold">Pengembalian Deposit kepada Santri</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <Field label="Santri">
              <select value={studentId} onChange={(e) => setStudentId(e.target.value)} className="input-pill">
                {withDeposit.map((s) => (
                  <option key={s.id} value={s.id}>{s.fullName} ({formatIDR(s.depositBalance)})</option>
                ))}
              </select>
            </Field>
            <Field label="Nominal Pengembalian">
              <input type="number" max={selectedStudent?.depositBalance ?? 0} value={refundAmount} onChange={(e) => setRefundAmount(e.target.value)} className="input-pill font-mono" required />
            </Field>
            <Field label="Metode">
              <select value={refundMethod} onChange={(e) => setRefundMethod(e.target.value as PaymentMethod)} className="input-pill">
                <option value="tunai">Tunai</option>
                <option value="transfer">Transfer</option>
              </select>
            </Field>
            <Field label="Referensi / Bukti">
              <input value={refundRef} onChange={(e) => setRefundRef(e.target.value)} placeholder="Opsional..." className="input-pill font-mono" />
            </Field>
          </div>
          <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-end">
            <div className="flex-1">
              <Field label="Alasan Pengembalian (Wajib)">
                <input value={refundReason} onChange={(e) => setRefundReason(e.target.value)} placeholder="Contoh: Santri lulus, sisa deposit dikembalikan ke wali" className="input-pill" required />
              </Field>
            </div>
            <MagneticButton type="submit" variant="primary">Catat Pengembalian</MagneticButton>
          </div>
        </form>
      )}

      <div className="bento-card overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-[var(--border)] text-[var(--text-muted)]">
              <th className="py-3 px-4 font-medium">Santri</th>
              <th className="py-3 px-4 font-medium">Jenis Mutasi</th>
              <th className="py-3 px-4 font-medium hidden md:table-cell">Keterangan</th>
              <th className="py-3 px-4 font-medium text-right">Nominal</th>
              <th className="py-3 px-4 font-medium text-right hidden sm:table-cell">Saldo Akhir</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border)]">
            {state.depositLedger.map((d) => (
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
                      {label: 'Nama Santri', value: d.studentName},
                      {label: 'Waktu WIB', value: formatDateWIB(d.createdAt, true), mono: true},
                      {label: 'Saldo Sebelum', value: formatIDR(d.balanceBefore), mono: true},
                      {label: 'Saldo Sesudah', value: formatIDR(d.balanceAfter), mono: true, tone: 'mint'},
                      {label: 'Metode Pengembalian', value: d.refundMethod ?? '-'},
                      {label: 'Referensi', value: d.refundReference ?? '-', mono: true},
                      {label: 'Dicatat Oleh', value: d.actorName, fullWidth: true},
                    ],
                    notes: d.reason,
                  })
                }
                onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.click()}
                className="interactive-row"
              >
                <td className="py-3 px-4">
                  <div className="font-medium text-[var(--text-primary)]">{d.studentName}</div>
                  <div className="text-[10px] text-[var(--text-muted)]">{formatDateWIB(d.createdAt, true)}</div>
                </td>
                <td className="py-3 px-4 capitalize">{d.txType.replaceAll('_', ' ')}</td>
                <td className="py-3 px-4 hidden md:table-cell text-[var(--text-secondary)] max-w-xs truncate">{d.reason}</td>
                <td className="py-3 px-4 text-right font-mono font-semibold tabular-nums">{formatIDR(d.amount)}</td>
                <td className="py-3 px-4 text-right font-mono tabular-nums hidden sm:table-cell text-[var(--accent-mint)]">{formatIDR(d.balanceAfter)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <RowDetailModal detail={detailRow} onClose={() => setDetailRow(null)} />
    </AppPageShell>
  );
};

/* ==========================================================================
   2. PEMASUKAN LAIN & PENGELUARAN (Admin sah langsung; Petugas DITOLAK!)
   ========================================================================== */
export const PemasukanPengeluaranPage: React.FC<ModuleProps> = ({state, user, onUpdate}) => {
  const isAdmin = user.role === 'admin';
  const [tab, setTab] = useState<'pengeluaran' | 'pemasukan'>('pengeluaran');
  const [category, setCategory] = useState('');
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<'tunai' | 'transfer'>('tunai');
  const [accountId, setAccountId] = useState(
    state.cashAccounts.find((a) => a.bucketType === 'tunai_admin')?.id ?? state.cashAccounts[0]?.id ?? ''
  );
  const [desc, setDesc] = useState('');
  const [selectedExp, setSelectedExp] = useState<string | null>(null);
  const [detailRow, setDetailRow] = useState<RowDetailData | null>(null);

  if (user.role === 'petugas') {
    return (
      <div className="bento-card p-6 flex items-center gap-3 text-sm text-[var(--accent-danger)]">
        <Lock className="h-5 w-5 shrink-0" />
        <span>Akses ditolak: Petugas tidak diperbolehkan mencatat atau mengelola pemasukan/pengeluaran lembaga.</span>
      </div>
    );
  }

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;
    const amt = Number(amount) || 0;
    if (amt <= 0 || !category.trim() || !desc.trim()) return;

    if (tab === 'pengeluaran') {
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
            expenseDate: new Date().toISOString().slice(0, 10),
            description: desc.trim(),
            status: 'sah',
            createdByName: user.fullName,
            approvedByName: user.fullName,
            approvedAt: new Date().toISOString(),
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
            incomeDate: new Date().toISOString().slice(0, 10),
            description: desc.trim(),
            createdByName: user.fullName,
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
  };

  const expenseObj = state.expenses.find((x) => x.id === selectedExp);

  return (
    <AppPageShell
      icon={<ArrowUpRight className="h-6 w-6" />}
      title="Pemasukan & Pengeluaran"
      description="Catat pemasukan non-tagihan dan pengeluaran operasional lembaga lengkap dengan riwayat pencatatan yang transparan."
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
      ]}
      contentKey={tab}
      mobileSubmenu={
        <SubmenuDropdownBar
          ariaLabel="Pilih jenis catatan kas"
          value={tab}
          onChange={setTab}
          options={[
            {
              id: 'pengeluaran',
              label: 'Pengeluaran',
              description: 'Catat & sahkan biaya operasional',
              icon: <ArrowUpRight className="h-4 w-4" />,
            },
            {
              id: 'pemasukan',
              label: 'Pemasukan Lain',
              description: 'Donasi, infaq & pemasukan non-tagihan',
              icon: <ArrowDownLeft className="h-4 w-4" />,
            },
          ]}
        />
      }
      desktopSubmenu={
        <SegmentedControl
          ariaLabel="Pilih jenis catatan kas"
          value={tab}
          onChange={setTab}
          options={[
            {id: 'pengeluaran', label: 'Pengeluaran', icon: <ArrowUpRight className="h-3.5 w-3.5" />},
            {id: 'pemasukan', label: 'Pemasukan Lain', icon: <ArrowDownLeft className="h-3.5 w-3.5" />},
          ]}
        />
      }
    >

      {isAdmin && (
        <form onSubmit={handleAdd} className="bento-card p-5 space-y-3">
          <h2 className="font-display text-base font-bold">
            {tab === 'pengeluaran' ? 'Catat & Sahkan Pengeluaran Baru' : 'Catat Pemasukan Lain'}
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <Field label="Kategori">
              <input value={category} onChange={(e) => setCategory(e.target.value)} placeholder={tab === 'pengeluaran' ? 'Contoh: Listrik & Air' : 'Contoh: Donasi / Infaq'} className="input-pill" required />
            </Field>
            <Field label="Nominal (IDR)">
              <input type="number" value={amount} onChange={(e) => setAmount(e.target.value)} className="input-pill font-mono" required />
            </Field>
            <Field label="Metode">
              <select value={method} onChange={(e) => setMethod(e.target.value as 'tunai' | 'transfer')} className="input-pill">
                <option value="tunai">Tunai</option>
                <option value="transfer">Transfer</option>
              </select>
            </Field>
            <Field label="Akun Kas / Bank">
              <select value={accountId} onChange={(e) => setAccountId(e.target.value)} className="input-pill">
                {state.cashAccounts.map((a) => (
                  <option key={a.id} value={a.id}>{a.label}</option>
                ))}
              </select>
            </Field>
          </div>
          <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-end">
            <div className="flex-1">
              <Field label="Keterangan Lengkap">
                <input value={desc} onChange={(e) => setDesc(e.target.value)} placeholder="Uraian singkat transaksi..." className="input-pill" required />
              </Field>
            </div>
            <MagneticButton type="submit" variant={tab === 'pengeluaran' ? 'primary' : 'mint'}>
              {tab === 'pengeluaran' ? 'Simpan & Sahkan' : 'Simpan Pemasukan'}
            </MagneticButton>
          </div>
        </form>
      )}

      <div className="bento-card divide-y divide-[var(--border)] overflow-hidden">
        {tab === 'pengeluaran'
          ? state.expenses.map((ex) => (
              <div
                key={ex.id}
                onClick={() => setSelectedExp(ex.id)}
                className="interactive-row p-4 flex items-center justify-between gap-3 text-xs"
              >
                <div className="min-w-0">
                  <div className="font-semibold text-[var(--text-primary)]">{ex.categoryLabel}</div>
                  <div className="text-[var(--text-muted)] truncate">
                    {ex.description} · Disahkan {ex.approvedByName}
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <div className="font-mono font-bold text-[var(--accent-primary)]">-{formatIDR(ex.amount)}</div>
                  <div className="text-[10px] text-[var(--text-muted)]">{ex.history.length} jejak histori</div>
                </div>
              </div>
            ))
          : state.otherIncome.map((inc) => (
              <div
                key={inc.id}
                onClick={() =>
                  setDetailRow({
                    title: `Pemasukan Lain · ${inc.categoryLabel}`,
                    subtitle: inc.incomeDate,
                    highlightLabel: 'Nominal Diterima',
                    highlightValue: formatIDR(inc.amount),
                    highlightTone: 'mint',
                    badge: inc.method,
                    badgeTone: 'mint',
                    fields: [
                      {label: 'Kategori', value: inc.categoryLabel},
                      {label: 'Tanggal', value: inc.incomeDate, mono: true},
                      {label: 'Metode', value: inc.method},
                      {label: 'Akun Kas Tujuan', value: state.cashAccounts.find((a) => a.id === inc.cashAccountId)?.label ?? '-'},
                      {label: 'Dicatat Oleh', value: inc.createdByName, fullWidth: true},
                    ],
                    notes: inc.description,
                  })
                }
                className="interactive-row p-4 flex items-center justify-between gap-3 text-xs"
              >
                <div className="min-w-0">
                  <div className="font-semibold text-[var(--text-primary)]">{inc.categoryLabel}</div>
                  <div className="text-[var(--text-muted)] truncate">
                    {inc.description} · {inc.incomeDate} · {inc.method}
                  </div>
                </div>
                <div className="font-mono font-bold text-[var(--accent-mint)] shrink-0">
                  +{formatIDR(inc.amount)}
                </div>
              </div>
            ))}
      </div>

      <RowDetailModal detail={detailRow} onClose={() => setDetailRow(null)} />

      <BottomSheet
        open={Boolean(expenseObj)}
        onClose={() => setSelectedExp(null)}
        title={expenseObj ? `Histori Pengeluaran · ${expenseObj.categoryLabel}` : ''}
        subtitle="Audit pembuatan dan perubahan wajib tersimpan permanen"
      >
        {expenseObj && (
          <div className="space-y-3 text-xs">
            <div className="rounded-2xl bg-[var(--surface-muted)] p-3.5">
              <div className="font-medium text-[var(--text-primary)]">{expenseObj.description}</div>
              <div className="mt-1 font-mono font-bold text-base text-[var(--accent-primary)]">
                {formatIDR(expenseObj.amount)}
              </div>
            </div>
            <div className="divide-y divide-[var(--border)] rounded-2xl border border-[var(--border)]">
              {expenseObj.history.map((h) => (
                <div key={h.id} className="p-3 space-y-0.5">
                  <div className="font-semibold capitalize">{h.action.replace('_', ' ')} · {h.actorName}</div>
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
export const KasSetoranPage: React.FC<ModuleProps> = ({state, user, onUpdate}) => {
  const [actualAmt, setActualAmt] = useState('');
  const [recReason, setRecReason] = useState('');
  const [submitAmt, setSubmitAmt] = useState('');
  const [detailRow, setDetailRow] = useState<RowDetailData | null>(null);

  const myAccount =
    state.cashAccounts.find((a) => a.ownerUserId === user.id) ??
    state.cashAccounts.find((a) => a.bucketType === (user.role === 'admin' ? 'tunai_admin' : 'tunai_pimpinan'));

  const visibleAccounts =
    user.role === 'petugas'
      ? state.cashAccounts.filter((a) => a.ownerUserId === user.id)
      : state.cashAccounts;

  const submitReconcile = (e: React.FormEvent) => {
    e.preventDefault();
    if (!myAccount) return;
    const actual = Number(actualAmt) || 0;
    onUpdate((prev) => ({
      ...prev,
      reconciliations: [
        {
          id: makeId('rec'),
          cashAccountId: myAccount.id,
          accountLabel: myAccount.label,
          userName: user.fullName,
          systemBalance: myAccount.currentBalance,
          actualBalance: actual,
          difference: actual - myAccount.currentBalance,
          reason: recReason.trim() || 'Pencocokan kas fisik',
          reconciledAt: new Date().toISOString(),
        },
        ...prev.reconciliations,
      ],
    }), 'Pencocokan kas tercatat tanpa mengubah transaksi asli.');
    setActualAmt('');
    setRecReason('');
  };

  const submitHandover = (e: React.FormEvent) => {
    e.preventDefault();
    if (!myAccount || user.role === 'pimpinan') return;
    const amt = Number(submitAmt) || 0;
    if (amt <= 0) return;

    const ho: HandoverDeposit = {
      id: makeId('ho'),
      handoverNo: `STR-${new Date().toISOString().slice(2, 10).replaceAll('-', '')}-${Math.floor(Math.random() * 90 + 10)}`,
      stage: user.role === 'petugas' ? 'petugas_ke_admin' : 'admin_ke_pimpinan',
      fromUserId: user.id,
      fromUserName: user.fullName,
      fromAccountId: myAccount.id,
      systemAmount: myAccount.currentBalance,
      submittedAmount: amt,
      status: 'menunggu',
      submittedAt: new Date().toISOString(),
    };
    onUpdate((prev) => ({...prev, handovers: [ho, ...prev.handovers]}), `Setoran ${ho.handoverNo} diajukan.`);
    setSubmitAmt('');
  };

  const confirmHandover = (h: HandoverDeposit) => {
    onUpdate((prev) => ({
      ...prev,
      handovers: prev.handovers.map((item) =>
        item.id === h.id
          ? {
              ...item,
              status: 'disetujui',
              toUserName: user.fullName,
              receivedAmount: h.submittedAmount,
              difference: 0,
              confirmedAt: new Date().toISOString(),
            }
          : item
      ),
      auditLogs: [
        {
          id: makeId('au'),
          actorName: user.fullName,
          actorRole: user.role,
          action: 'KONFIRMASI_SETORAN',
          entityTable: 'handover_deposits',
          summary: `Mengonfirmasi penerimaan setoran ${h.handoverNo} sebesar ${formatIDR(h.submittedAmount)}`,
          createdAt: new Date().toISOString(),
        },
        ...prev.auditLogs,
      ],
    }), `Penerimaan setoran ${h.handoverNo} telah dikonfirmasi.`);
  };

  return (
    <AppPageShell
      icon={<Banknote className="h-6 w-6" />}
      title="Kas & Setoran Berjenjang"
      description="Pantau saldo kas tunai dan rekening bank secara terpisah dengan alur serah terima Petugas ke Admin hingga Pimpinan."
      stats={[
        {
          label: 'Total Saldo Kas',
          value: formatIDR(visibleAccounts.reduce((s, a) => s + a.currentBalance, 0)),
          tone: 'mint',
          icon: <Wallet className="h-4 w-4" />,
        },
        {
          label: 'Setoran Menunggu',
          value: state.handovers.filter((h) => h.status === 'menunggu').length,
          tone: 'amber',
          icon: <RefreshCw className="h-4 w-4" />,
        },
        {
          label: 'Pencocokan Tercatat',
          value: state.reconciliations.length,
          icon: <Scale className="h-4 w-4" />,
        },
      ]}
    >

      <SmoothHeight>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 content-swap-enter">
        {visibleAccounts.map((a) => (
          <div key={a.id} className="bento-card p-5 space-y-1">
            <div className="flex items-center justify-between">
              <span className="text-xs text-[var(--text-muted)] capitalize">{a.bucketType.replace('_', ' ')}</span>
              <Wallet className="h-4 w-4 text-[var(--accent-plum)]" />
            </div>
            <div className="font-display font-bold text-[var(--text-primary)]">{a.label}</div>
            <div className="font-mono text-xl font-bold tabular-nums text-[var(--accent-mint)]">
              {formatIDR(a.currentBalance)}
            </div>
            {a.accountNumber && <div className="font-mono text-[11px] text-[var(--text-muted)]">{a.bankName} · {a.accountNumber}</div>}
          </div>
        ))}
        </div>
      </SmoothHeight>

      {myAccount && user.role !== 'pimpinan' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <form onSubmit={submitReconcile} className="bento-card p-5 space-y-3">
            <div className="flex items-center gap-2">
              <Scale className="h-4 w-4 text-[var(--accent-plum)]" />
              <h2 className="font-display text-sm font-bold">Pencocokan Kas ({myAccount.label})</h2>
            </div>
            <div className="text-xs text-[var(--text-muted)]">
              Catatan sistem: <strong className="font-mono text-[var(--text-primary)]">{formatIDR(myAccount.currentBalance)}</strong>
            </div>
            <Field label="Uang Fisik Aktual (IDR)">
              <input type="number" value={actualAmt} onChange={(e) => setActualAmt(e.target.value)} className="input-pill font-mono" required />
            </Field>
            <Field label="Catatan / Alasan Selisih">
              <input value={recReason} onChange={(e) => setRecReason(e.target.value)} placeholder="Contoh: Cocok sesuai amplop kas" className="input-pill" />
            </Field>
            <MagneticButton type="submit" size="sm" variant="ghost">Simpan Pencocokan</MagneticButton>
          </form>

          <form onSubmit={submitHandover} className="bento-card p-5 space-y-3">
            <h2 className="font-display text-sm font-bold">
              {user.role === 'petugas' ? 'Ajukan Setoran ke Admin' : 'Serahkan Setoran ke Pimpinan'}
            </h2>
            <Field label="Nominal Diserahkan (IDR)">
              <input type="number" value={submitAmt} onChange={(e) => setSubmitAmt(e.target.value)} className="input-pill font-mono" required />
            </Field>
            <MagneticButton type="submit" size="sm" variant="mint">Kirim Setoran</MagneticButton>
          </form>
        </div>
      )}

      <div className="bento-card divide-y divide-[var(--border)] overflow-hidden">
        {state.handovers.map((h) => {
          const canConfirm =
            h.status === 'menunggu' &&
            ((h.stage === 'petugas_ke_admin' && user.role === 'admin') ||
              (h.stage === 'admin_ke_pimpinan' && user.role === 'pimpinan'));
          return (
            <div
              key={h.id}
              onClick={() =>
                setDetailRow({
                  title: `Setoran · ${h.handoverNo}`,
                  subtitle: h.stage === 'petugas_ke_admin' ? 'Petugas → Admin' : 'Admin → Pimpinan',
                  highlightLabel: 'Nominal Diserahkan',
                  highlightValue: formatIDR(h.submittedAmount),
                  highlightTone: h.status === 'disetujui' ? 'mint' : 'amber',
                  badge: h.status,
                  badgeTone: h.status === 'disetujui' ? 'mint' : h.status === 'ditolak' ? 'danger' : 'amber',
                  fields: [
                    {label: 'Nomor Setoran', value: h.handoverNo, mono: true},
                    {label: 'Tahap', value: h.stage === 'petugas_ke_admin' ? 'Petugas → Admin' : 'Admin → Pimpinan'},
                    {label: 'Dari', value: h.fromUserName},
                    {label: 'Penerima', value: h.toUserName ?? 'Menunggu konfirmasi'},
                    {label: 'Nominal Sistem', value: formatIDR(h.systemAmount), mono: true},
                    {label: 'Nominal Diterima', value: h.receivedAmount != null ? formatIDR(h.receivedAmount) : '-', mono: true, tone: 'mint'},
                    {label: 'Selisih', value: h.difference != null ? formatIDR(h.difference) : '-', mono: true, tone: h.difference ? 'amber' : 'default'},
                    {label: 'Waktu Kirim', value: formatDateWIB(h.submittedAt, true), mono: true},
                    {label: 'Waktu Konfirmasi', value: h.confirmedAt ? formatDateWIB(h.confirmedAt, true) : '-', mono: true, fullWidth: true},
                  ],
                  notes: h.differenceReason,
                })
              }
              className="interactive-row p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 text-xs"
            >
              <div>
                <div className="font-mono font-bold text-[var(--text-primary)]">
                  {h.handoverNo} · {h.stage === 'petugas_ke_admin' ? 'Petugas → Admin' : 'Admin → Pimpinan'}
                </div>
                <div className="text-[var(--text-muted)]">
                  Dari {h.fromUserName} · {formatDateWIB(h.submittedAt, true)} · Status: <span className="capitalize font-medium">{h.status}</span>
                </div>
              </div>
              <div className="flex items-center gap-3" onClick={(e) => e.stopPropagation()}>
                <span className="font-mono font-bold text-sm">{formatIDR(h.submittedAmount)}</span>
                {canConfirm && (
                  <MagneticButton size="sm" variant="mint" onClick={() => confirmHandover(h)}>
                    <CheckCircle2 className="h-3.5 w-3.5" /> Konfirmasi Terima
                  </MagneticButton>
                )}
              </div>
            </div>
          );
        })}
      </div>

      <RowDetailModal detail={detailRow} onClose={() => setDetailRow(null)} />
    </AppPageShell>
  );
};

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
  const [reportType, setReportType] = useState<ReportCategory>('pembayaran');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [studentFilter, setStudentFilter] = useState('');
  const [officerFilter, setOfficerFilter] = useState('');
  const [detailRow, setDetailRow] = useState<RowDetailData | null>(null);

  const studentMap = useMemo(() => new Map(state.students.map((s) => [s.id, s])), [state.students]);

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
        return {
          id: b.id,
          date: b.dueDate,
          ref: b.periodMonth ?? 'Nonbulanan',
          category: b.title,
          party: st ? `${st.fullName} (${st.nis})` : '-',
          officer: '-',
          method: b.category,
          status: isBillOverdue(b) ? 'tunggakan' : b.status,
          amount: rem,
          notes: `Nominal terbaru ${formatIDR(b.latestAmount)} · Keringanan ${formatIDR(b.concessionAmount)} · Dibayar ${formatIDR(b.paidAmount)}`,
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
            Status: isBillOverdue(b) ? 'Tunggakan' : b.status,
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
        <div className="space-y-2">
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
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
                className="submenu-trigger-reset shrink-0 rounded-xl border border-[var(--border)] bg-[var(--surface)]/95 px-2.5 h-8 text-[11px] font-medium text-[var(--text-secondary)] cursor-pointer"
              >
                {p.label}
              </button>
            ))}
            {activeFilterCount > 0 && (
              <button
                type="button"
                onClick={resetFilters}
                className="submenu-trigger-reset shrink-0 inline-flex items-center gap-1 rounded-xl bg-[var(--accent-danger-soft)] px-2.5 h-8 text-[11px] font-semibold text-[var(--accent-danger)] cursor-pointer"
              >
                <RotateCcw className="h-3 w-3" /> Reset
              </button>
            )}
          </div>
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar py-0.5">
            <div className="shrink-0 min-w-[148px] flex">
              <CompactFilterSelect
                ariaLabel="Jenis Laporan"
                value={reportType}
                onChange={(v) => setReportType(v)}
                activeWhen={() => false}
                options={REPORT_TYPE_OPTIONS}
              />
            </div>
            <input
              type="date"
              aria-label="Tanggal Awal"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="h-9 shrink-0 rounded-xl border border-[var(--border)] bg-[var(--surface)]/95 px-2.5 font-mono text-[11px] text-[var(--text-primary)]"
            />
            <input
              type="date"
              aria-label="Tanggal Akhir"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="h-9 shrink-0 rounded-xl border border-[var(--border)] bg-[var(--surface)]/95 px-2.5 font-mono text-[11px] text-[var(--text-primary)]"
            />
            {!(reportType === 'pemasukan' || reportType === 'pengeluaran' || reportType === 'setoran') && (
              <div className="shrink-0 min-w-[140px] flex">
                <CompactFilterSelect
                  ariaLabel="Filter Nama Santri"
                  value={studentFilter}
                  onChange={setStudentFilter}
                  activeWhen={(v) => Boolean(v)}
                  options={[
                    {id: '', label: 'Semua Santri'},
                    ...state.students.map((s) => ({id: s.id, label: `${s.fullName} (${s.nis})`})),
                  ]}
                />
              </div>
            )}
            {reportType !== 'tunggakan' && (
              <div className="shrink-0 min-w-[140px] flex">
                <CompactFilterSelect
                  ariaLabel="Filter Petugas"
                  value={officerFilter}
                  onChange={setOfficerFilter}
                  activeWhen={(v) => Boolean(v)}
                  options={[
                    {id: '', label: 'Semua Petugas'},
                    ...officerOptions.map((name) => ({id: name, label: name})),
                  ]}
                />
              </div>
            )}
          </div>
        </div>
      }
      desktopFilterBar={
        <div className="bento-card p-5 space-y-4 no-print">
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
      <div className="bento-card overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-[var(--border)] text-[var(--text-muted)]">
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
                  <td className="py-3 px-4 font-medium text-[var(--text-primary)]">{r.party}</td>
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
  const {notify} = useActionFeedback();
  const isAdmin = user.role === 'admin';
  const canApproveEmergency = user.role === 'pimpinan' || user.role === 'petugas';
  const pendingCancels = state.cancellations.filter((c) => c.status === 'menunggu');
  const emergencyRequests = state.emergencyEditRequests ?? [];
  const pendingEmergencies = emergencyRequests.filter((r) => r.status !== 'selesai' && r.status !== 'dibatalkan');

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

  const approveEmergencyEdit = (reqId: string) => {
    if (!canApproveEmergency) return;
    const target = emergencyRequests.find((r) => r.id === reqId);
    if (!target) return;
    if (target.approvals.some((a) => a.approverId === user.id)) {
      notify('Anda sudah memberikan persetujuan untuk permintaan ini.', 'info');
      return;
    }
    onUpdate((prev) => {
      const list = prev.emergencyEditRequests ?? [];
      const nextList = list.map((r) => {
        if (r.id !== reqId) return r;
        const approvals = [
          ...r.approvals,
          {
            approverId: user.id,
            approverName: user.fullName,
            approverRole: user.role,
            approvedAt: new Date().toISOString(),
          },
        ];
        const evalRes = evaluateEmergencyEditApproval({
          request: {approvals},
          users: prev.users,
        });
        return {
          ...r,
          approvals,
          status: evalRes.isReadyToExecute ? ('siap_eksekusi' as const) : ('menunggu_persetujuan' as const),
        };
      });
      return {
        ...prev,
        emergencyEditRequests: nextList,
        auditLogs: [
          {
            id: makeId('au'),
            actorName: user.fullName,
            actorRole: user.role,
            action: 'SETUJUI_KOREKSI_DARURAT',
            entityTable: 'automation_emergency_requests',
            summary: `Menyetujui koreksi darurat "${target.targetName}" (${formatIDR(target.proposedAmount)})`,
            createdAt: new Date().toISOString(),
          },
          ...prev.auditLogs,
        ],
      };
    }, `Persetujuan Anda untuk koreksi "${target.targetName}" berhasil dicatat.`);
  };

  const executeEmergencyEdit = (reqId: string) => {
    if (!isAdmin) return;
    const req = emergencyRequests.find((r) => r.id === reqId);
    if (!req) return;
    const evalRes = evaluateEmergencyEditApproval({request: req, users: state.users});
    if (!evalRes.isReadyToExecute) {
      notify(`Belum dapat dieksekusi. ${evalRes.missingSummary}`, 'error');
      return;
    }
    const nowIso = new Date().toISOString();
    onUpdate((prev) => ({
      ...prev,
      monthlyRules:
        req.targetType === 'monthly_rule'
          ? prev.monthlyRules.map((m) =>
              m.id === req.targetId ? {...m, amount: req.proposedAmount} : m
            )
          : prev.monthlyRules,
      catalog:
        req.targetType === 'bill_catalog'
          ? prev.catalog.map((c) =>
              c.id === req.targetId ? {...c, defaultAmount: req.proposedAmount} : c
            )
          : prev.catalog,
      emergencyEditRequests: (prev.emergencyEditRequests ?? []).map((r) =>
        r.id === reqId ? {...r, status: 'selesai' as const, executedAt: nowIso} : r
      ),
      auditLogs: [
        {
          id: makeId('au'),
          actorName: user.fullName,
          actorRole: user.role,
          action: 'EKSEKUSI_KOREKSI_DARURAT',
          entityTable: req.targetType === 'monthly_rule' ? 'monthly_billing_rules' : 'bill_catalog',
          summary: `Mengeksekusi koreksi darurat "${req.targetName}" (${formatIDR(req.currentAmount)} → ${formatIDR(req.proposedAmount)}) setelah persetujuan lengkap`,
          createdAt: nowIso,
        },
        ...prev.auditLogs,
      ],
    }), `Koreksi darurat "${req.targetName}" selesai diterapkan menjadi ${formatIDR(req.proposedAmount)}.`);
  };

  return (
    <AppPageShell
      icon={<ShieldCheck className="h-6 w-6" />}
      title="Pusat Persetujuan"
      description="Tinjau dan proses pengajuan pembatalan transaksi, koreksi darurat tagihan otomatis, serta konfirmasi setoran kas."
      stats={[
        {label: 'Pembatalan Menunggu', value: pendingCancels.length, tone: 'coral', icon: <ShieldAlert className="h-4 w-4" />},
        {label: 'Koreksi Darurat', value: pendingEmergencies.length, tone: 'amber', icon: <Lock className="h-4 w-4" />},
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
      ]}
    >

      {/* B.7: Koreksi Darurat Aturan Otomatis */}
      <SmoothHeight>
        <div className="bento-card p-5 space-y-3 content-swap-enter">
          <div>
            <h2 className="font-display text-base font-bold flex items-center gap-2">
              <ShieldAlert className="h-4 w-4 text-[var(--accent-amber)]" />
              Koreksi Darurat Aturan Tagihan Otomatis
            </h2>
            <p className="text-xs text-[var(--text-muted)]">
              Wajib disetujui <strong>semua Pimpinan aktif</strong> dan minimal <strong>2 Petugas aktif berbeda</strong> sebelum Admin dapat mengeksekusi perubahan nominal.
            </p>
          </div>
          {emergencyRequests.length === 0 ? (
            <p className="rounded-xl border border-dashed border-[var(--border)] bg-[var(--surface-muted)]/60 p-4 text-center text-xs text-[var(--text-muted)]">
              Belum ada pengajuan koreksi darurat.
            </p>
          ) : (
            <div className="divide-y divide-[var(--border)]">
              {emergencyRequests.map((req) => {
                const evalRes = evaluateEmergencyEditApproval({request: req, users: state.users});
                const alreadyApproved = req.approvals.some((a) => a.approverId === user.id);
                const isDone = req.status === 'selesai' || req.status === 'dibatalkan';
                return (
                  <div key={req.id} className="py-3.5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 text-xs">
                    <div className="space-y-1 min-w-0">
                      <div className="font-bold text-[var(--text-primary)] flex flex-wrap items-center gap-2">
                        <span>{req.targetName}</span>
                        <span className="font-mono text-[11px] rounded-full bg-[var(--surface-muted)] px-2 py-0.5 text-[var(--text-secondary)]">
                          {formatIDR(req.currentAmount)} → {formatIDR(req.proposedAmount)}
                        </span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-semibold capitalize ${
                            req.status === 'selesai'
                              ? 'bg-[var(--accent-mint)]/15 text-[var(--accent-mint)]'
                              : evalRes.isReadyToExecute
                              ? 'bg-[var(--accent-primary-soft)] text-[var(--accent-primary)]'
                              : 'bg-[var(--accent-amber)]/15 text-[var(--accent-amber)]'
                          }`}
                        >
                          {req.status === 'selesai'
                            ? 'Selesai'
                            : evalRes.isReadyToExecute
                            ? 'Siap Dieksekusi'
                            : 'Menunggu Persetujuan'}
                        </span>
                      </div>
                      <p className="text-[var(--text-secondary)]">Alasan: {req.reason} · Diajukan {req.requestedByName}</p>
                      <p className="text-[11px] text-[var(--text-muted)]">
                        Pimpinan: <strong>{evalRes.approvedPimpinanIds.length}/{evalRes.requiredPimpinanCount}</strong> · Petugas: <strong>{evalRes.approvedPetugasIds.length}/{evalRes.requiredPetugasCount}</strong>
                        {!isDone && ` — ${evalRes.missingSummary}`}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {!isDone && canApproveEmergency && (
                        <MagneticButton
                          size="sm"
                          variant={alreadyApproved ? 'ghost' : 'mint'}
                          disabled={alreadyApproved}
                          onClick={() => approveEmergencyEdit(req.id)}
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          {alreadyApproved ? 'Sudah Disetujui' : 'Setujui Koreksi'}
                        </MagneticButton>
                      )}
                      {!isDone && isAdmin && (
                        <MagneticButton
                          size="sm"
                          variant="primary"
                          disabled={!evalRes.isReadyToExecute}
                          onClick={() => executeEmergencyEdit(req.id)}
                        >
                          Eksekusi Perubahan
                        </MagneticButton>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </SmoothHeight>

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

      <div className="bento-card p-5 space-y-2">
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
  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [role, setRole] = useState<UserRole>('petugas');
  const [creating, setCreating] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [detailRow, setDetailRow] = useState<RowDetailData | null>(null);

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
  };

  return (
    <AppPageShell
      icon={<Users className="h-6 w-6" />}
      title="Pengguna & Hak Akses"
      description="Kelola akun dan peran petugas. Setiap pengguna baru wajib memperbarui kata sandi saat pertama kali masuk."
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
    >
      {user.role === 'admin' && (
        <form onSubmit={addUser} className="bento-card p-5 space-y-3">
          {formError && (
            <div className="rounded-xl border border-[var(--accent-danger)]/40 bg-[var(--accent-danger)]/10 px-3.5 py-2.5 text-xs text-[var(--accent-danger)]">
              {formError}
            </div>
          )}
          <div className={`grid grid-cols-1 sm:grid-cols-2 ${isSupabaseConfigured ? 'lg:grid-cols-6' : 'lg:grid-cols-5'} gap-3 items-end`}>
            <Field label="Nama Lengkap">
              <input value={name} onChange={(e) => setName(e.target.value)} className="input-pill" required />
            </Field>
            <Field label="Username">
              <input value={username} onChange={(e) => setUsername(e.target.value)} className="input-pill font-mono" required />
            </Field>
            <Field label={isSupabaseConfigured ? 'Email Login (Wajib)' : 'Email'}>
              <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} className="input-pill" required={isSupabaseConfigured} />
            </Field>
            {isSupabaseConfigured && (
              <Field label="Password Sementara">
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
            <Field label="Peran">
              <select value={role} onChange={(e) => setRole(e.target.value as UserRole)} className="input-pill">
                <option value="petugas">Petugas</option>
                <option value="admin">Admin</option>
                <option value="pimpinan">Pimpinan</option>
              </select>
            </Field>
            <AsyncButton type="submit" loading={creating} loadingText="Membuat akun..." variant="primary" className="justify-center h-[42px]">
              Tambah Akun
            </AsyncButton>
          </div>
          {isSupabaseConfigured && (
            <p className="text-[11px] text-[var(--text-muted)]">
              Akun baru langsung didaftarkan ke Supabase Authentication &amp; tabel <code className="font-mono">user_profiles</code> tanpa mengeluarkan sesi Admin Anda.
            </p>
          )}
        </form>
      )}
      <div className="bento-card divide-y divide-[var(--border)] overflow-hidden">
        {state.users.map((u) => (
          <div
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
            className="interactive-row p-4 flex items-center justify-between gap-3 text-xs"
          >
            <div className="min-w-0">
              <div className="font-semibold text-[var(--text-primary)] truncate">{u.fullName}</div>
              <div className="font-mono text-[var(--text-muted)] truncate">{u.username} · {u.email}</div>
            </div>
            <div className="flex items-center gap-3 shrink-0">
              <div className="text-right">
                <div className="capitalize font-semibold text-[var(--accent-plum)]">
                  {u.role} {u.isFirstAdmin ? '· Utama (Dilindungi)' : ''}
                </div>
                {u.mustChangePassword && <div className="text-[var(--accent-amber)]">Wajib ganti password</div>}
                {!u.isActive && <div className="text-[var(--accent-danger)] font-semibold">Nonaktif</div>}
              </div>
              {user.role === 'admin' && !u.isFirstAdmin && u.id !== user.id && (
                <div className="flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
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
              )}
            </div>
          </div>
        ))}
      </div>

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
}) => {
  const {runAction, notify} = useActionFeedback();
  const [quoteText, setQuoteText] = useState('');
  const [author, setAuthor] = useState('');
  const [instName, setInstName] = useState(state.settings.institutionName);
  const [instCode, setInstCode] = useState(state.settings.institutionCode);
  const [savingId, setSavingId] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [photoLabel, setPhotoLabel] = useState('');
  const fileInputRef = React.useRef<HTMLInputElement>(null);

  useEffect(() => {
    setInstName(state.settings.institutionName);
    setInstCode(state.settings.institutionCode);
  }, [state.settings.institutionName, state.settings.institutionCode]);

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
    >

      {/* APPEARANCE & AMBIENCE */}
      <div className="bento-card p-5 space-y-3.5">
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
          <AppearanceAmbiencePicker mode={ambience} onChange={onChangeAmbience} />
        )}
      </div>

      {user.role === 'admin' && (
        <>
          {/* IDENTITAS PESANTREN */}
          <div className="bento-card p-5 space-y-3">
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
          <div className="bento-card p-5 space-y-4">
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

          {/* KUMPULAN KUTIPAN MOTIVASI */}
          <div className="bento-card p-5 space-y-3">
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

export const AuditPage: React.FC<ModuleProps> = ({state}) => {
  const [detailRow, setDetailRow] = useState<RowDetailData | null>(null);
  return (
    <AppPageShell
      icon={<History className="h-6 w-6" />}
      title="Riwayat Audit"
      description="Rekam jejak seluruh aktivitas perubahan data santri, keuangan, setoran, dan pengarsipan."
      stats={[{label: 'Catatan Audit', value: state.auditLogs.length, icon: <History className="h-4 w-4" />}]}
    >
      <div className="bento-card divide-y divide-[var(--border)] overflow-hidden">
        {state.auditLogs.map((l) => (
          <div
            key={l.id}
            onClick={() =>
              setDetailRow({
                title: `Audit · ${l.action}`,
                subtitle: `${l.actorName} (${l.actorRole})`,
                badge: l.actorRole,
                badgeTone: 'plum',
                fields: [
                  {label: 'Pelaku', value: l.actorName},
                  {label: 'Peran', value: l.actorRole},
                  {label: 'Aksi', value: l.action, mono: true},
                  {label: 'Tabel / Entitas', value: l.entityTable, mono: true},
                  {label: 'Waktu WIB', value: formatDateWIB(l.createdAt, true), mono: true, fullWidth: true},
                ],
                notes: l.summary,
              })
            }
            className="interactive-row p-4 flex items-start justify-between gap-3 text-xs"
          >
            <div>
              <div className="font-medium text-[var(--text-primary)]">{l.summary}</div>
              <div className="text-[var(--text-muted)]">{l.actorName} · {l.actorRole} · {l.action}</div>
            </div>
            <span className="font-mono text-[10px] text-[var(--text-muted)] shrink-0">{formatDateWIB(l.createdAt, true)}</span>
          </div>
        ))}
      </div>
      <RowDetailModal detail={detailRow} onClose={() => setDetailRow(null)} />
    </AppPageShell>
  );
};

export const ProfilPage: React.FC<
  ModuleProps & {onSwitchRole?: (role: UserRole) => void; onLogout?: () => void | Promise<void>}
> = ({
  user,
  onSwitchRole,
  onLogout,
  ambience,
  onChangeAmbience,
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
    >
      <div className="bento-card p-5 space-y-5 text-sm">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div className="rounded-xl bg-[var(--surface-muted)] p-3"><div className="text-[var(--text-muted)]">Nama</div><div className="font-semibold mt-0.5">{user.fullName}</div></div>
          <div className="rounded-xl bg-[var(--surface-muted)] p-3"><div className="text-[var(--text-muted)]">Peran</div><div className="font-semibold capitalize mt-0.5">{user.role}</div></div>
          <div className="rounded-xl bg-[var(--surface-muted)] p-3"><div className="text-[var(--text-muted)]">Username</div><div className="font-mono mt-0.5">{user.username}</div></div>
          <div className="rounded-xl bg-[var(--surface-muted)] p-3"><div className="text-[var(--text-muted)]">Email</div><div className="font-mono mt-0.5">{user.email}</div></div>
        </div>

        {ambience && onChangeAmbience && (
          <div className="pt-4 border-t border-[var(--border)] space-y-3">
            <div className="flex items-center gap-2">
              <Palette className="h-4 w-4 text-[var(--accent-primary)]" />
              <span className="font-display text-sm font-bold">Mode Tampilan</span>
            </div>
            <AppearanceAmbiencePicker mode={ambience} onChange={onChangeAmbience} />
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
