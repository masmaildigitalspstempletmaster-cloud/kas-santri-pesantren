import React, {useMemo, useState} from 'react';
import {
  AlertTriangle,
  Banknote,
  Camera,
  CheckCircle2,
  ExternalLink,
  History,
  ImagePlus,
  MapPin,
  RefreshCw,
  Scale,
  ShieldCheck,
  Wallet,
  XCircle,
} from 'lucide-react';
import type {AppStateSnapshot, HandoverDeposit, UserProfile} from '../types';
import {formatDateWIB, formatIDR, makeId} from '../lib/format';
import {validateHandoverSubmission} from '../lib/billingRules';
import {uploadTransferProofFile} from '../lib/supabaseSync';
import {BottomSheet, MagneticButton, SegmentedControl} from './MotionUI';
import {AppPageShell, CompactFilterSelect, PageFilterBar, SubmenuDropdownBar} from './PageShell';
import {SmoothHeight} from './SmoothMotion';
import {Field} from './StudentsModule';
import {RowDetailModal, type RowDetailData} from './RowDetailModal';
import {useActionFeedback} from './ActionFeedback';
import {EntityNameWithEye, useQuickEntity} from './QuickEntityPopover';
import {FloatingActionButton} from './ReusableFab';

interface KasSetoranPanelProps {
  state: AppStateSnapshot;
  user: UserProfile;
  onUpdate: (updater: (prev: AppStateSnapshot) => AppStateSnapshot, successMsg?: string) => void;
}

type KasSubTab = 'riwayat' | 'pencocokan' | 'saldo';
type StatusFilter = 'all' | 'menunggu' | 'disetujui' | 'ditolak';
type MethodFilter = 'all' | 'tunai' | 'transfer';

function buildSafeMapUrl(lat?: number, lng?: number): string | null {
  if (typeof lat !== 'number' || typeof lng !== 'number') return null;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;
  return `https://www.google.com/maps?q=${encodeURIComponent(`${lat},${lng}`)}`;
}

export const KasSetoranPanel: React.FC<KasSetoranPanelProps> = ({state, user, onUpdate}) => {
  const {notify} = useActionFeedback();
  const {inspectUser} = useQuickEntity();

  const [tab, setTab] = useState<KasSubTab>('riwayat');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [methodFilter, setMethodFilter] = useState<MethodFilter>('all');

  const [handoverOpen, setHandoverOpen] = useState(false);
  const [reconcileOpen, setReconcileOpen] = useState(false);

  const [actualAmt, setActualAmt] = useState('');
  const [recReason, setRecReason] = useState('');

  const [method, setMethod] = useState<'tunai' | 'transfer'>('tunai');
  const [submitAmt, setSubmitAmt] = useState('');
  const [toAccountId, setToAccountId] = useState('');
  const [transferRef, setTransferRef] = useState('');
  const [notes, setNotes] = useState('');
  const [proofUrl, setProofUrl] = useState('');
  const [uploadingProof, setUploadingProof] = useState(false);
  const [gpsLat, setGpsLat] = useState<number | undefined>(undefined);
  const [gpsLng, setGpsLng] = useState<number | undefined>(undefined);
  const [locationLabel, setLocationLabel] = useState('');
  const [locLoading, setLocLoading] = useState(false);
  const [formError, setFormError] = useState('');

  const [detailRow, setDetailRow] = useState<RowDetailData | null>(null);
  const [disputeTarget, setDisputeTarget] = useState<HandoverDeposit | null>(null);
  const [disputeMode, setDisputeMode] = useState<'tolak' | 'selisih'>('tolak');
  const [actualReceivedRaw, setActualReceivedRaw] = useState('');
  const [disputeReason, setDisputeReason] = useState('');

  const myAccount =
    state.cashAccounts.find((a) => a.ownerUserId === user.id) ??
    state.cashAccounts.find((a) => a.bucketType === (user.role === 'admin' ? 'tunai_admin' : 'tunai_pimpinan'));

  const visibleAccounts =
    user.role === 'petugas'
      ? state.cashAccounts.filter((a) => a.ownerUserId === user.id)
      : state.cashAccounts;

  const destinationOptions = useMemo(() => {
    if (!myAccount) return [];
    const others = state.cashAccounts.filter((a) => a.id !== myAccount.id);
    if (user.role === 'petugas') {
      const preferred =
        method === 'transfer'
          ? others.filter((a) => a.bucketType === 'bank_pesantren' || a.bucketType === 'tunai_admin')
          : others.filter((a) => a.bucketType === 'tunai_admin' || a.bucketType === 'bank_pesantren');
      return preferred.length > 0 ? preferred : others;
    }
    if (user.role === 'admin') {
      const preferred =
        method === 'transfer'
          ? others.filter((a) => a.bucketType === 'bank_pesantren' || a.bucketType === 'tunai_pimpinan')
          : others.filter((a) => a.bucketType === 'tunai_pimpinan' || a.bucketType === 'bank_pesantren');
      return preferred.length > 0 ? preferred : others;
    }
    return others;
  }, [state.cashAccounts, myAccount, user.role, method]);

  const effectiveToAccountId = useMemo(() => {
    if (toAccountId && destinationOptions.some((a) => a.id === toAccountId)) return toAccountId;
    return destinationOptions[0]?.id ?? '';
  }, [toAccountId, destinationOptions]);

  const accountLabelMap = useMemo(
    () => new Map(state.cashAccounts.map((a) => [a.id, a.label])),
    [state.cashAccounts]
  );

  const filteredHandovers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.handovers.filter((h) => {
      if (statusFilter !== 'all' && h.status !== statusFilter) return false;
      if (methodFilter !== 'all' && h.method !== methodFilter) return false;
      if (!q) return true;
      const destLabel = h.toAccountId ? accountLabelMap.get(h.toAccountId) ?? '' : '';
      return (
        h.handoverNo.toLowerCase().includes(q) ||
        h.fromUserName.toLowerCase().includes(q) ||
        (h.toUserName ?? '').toLowerCase().includes(q) ||
        destLabel.toLowerCase().includes(q) ||
        (h.transferReference ?? '').toLowerCase().includes(q) ||
        (h.notes ?? '').toLowerCase().includes(q)
      );
    });
  }, [state.handovers, search, statusFilter, methodFilter, accountLabelMap]);

  const filteredReconciliations = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return state.reconciliations;
    return state.reconciliations.filter(
      (r) =>
        r.accountLabel.toLowerCase().includes(q) ||
        r.userName.toLowerCase().includes(q) ||
        r.reason.toLowerCase().includes(q)
    );
  }, [state.reconciliations, search]);

  const pendingCount = state.handovers.filter((h) => h.status === 'menunggu').length;
  const hasFilter = Boolean(search.trim() || statusFilter !== 'all' || methodFilter !== 'all');
  const resetFilters = () => {
    setSearch('');
    setStatusFilter('all');
    setMethodFilter('all');
  };

  const tabOptions = [
    {
      id: 'riwayat' as const,
      label: 'Riwayat Setoran',
      icon: <History className="h-4 w-4" />,
      badge: state.handovers.length,
    },
    {
      id: 'pencocokan' as const,
      label: 'Pencocokan Kas',
      icon: <Scale className="h-4 w-4" />,
      badge: state.reconciliations.length,
    },
    {
      id: 'saldo' as const,
      label: 'Saldo Akun',
      icon: <Wallet className="h-4 w-4" />,
      badge: visibleAccounts.length,
    },
  ];

  const submitReconcile = (e: React.FormEvent) => {
    e.preventDefault();
    if (!myAccount) return;
    const actual = Number(actualAmt) || 0;
    onUpdate(
      (prev) => ({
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
      }),
      'Pencocokan kas tercatat tanpa mengubah transaksi asli.'
    );
    setActualAmt('');
    setRecReason('');
    setReconcileOpen(false);
    setTab('pencocokan');
  };

  const handleUploadProof = async (file: File | null) => {
    if (!file) return;
    setUploadingProof(true);
    setFormError('');
    try {
      const uploadedUrl = await uploadTransferProofFile(file, 'bukti-setoran');
      setProofUrl(uploadedUrl);
      notify(
        uploadedUrl.startsWith('data:')
          ? 'Bukti penyerahan tersimpan lokal untuk pratinjau.'
          : 'Bukti penyerahan berhasil diunggah ke penyimpanan aman.',
        'success'
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal mengunggah bukti setoran.';
      setFormError(msg);
      notify(msg, 'error');
    } finally {
      setUploadingProof(false);
    }
  };

  const handleCaptureLocation = () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      notify('Perangkat tidak mendukung fitur lokasi GPS.', 'error');
      return;
    }
    setLocLoading(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(6));
        const lng = Number(pos.coords.longitude.toFixed(6));
        setGpsLat(lat);
        setGpsLng(lng);
        setLocationLabel(`${lat}, ${lng} (±${Math.round(pos.coords.accuracy)}m)`);
        setLocLoading(false);
        notify('Lokasi penyerahan berhasil dicatat.', 'success');
      },
      () => {
        setLocLoading(false);
        notify('Izin lokasi ditolak atau GPS belum aktif.', 'error');
      },
      {enableHighAccuracy: true, timeout: 10000}
    );
  };

  const submitHandover = (e: React.FormEvent) => {
    e.preventDefault();
    if (!myAccount || user.role === 'pimpinan') return;
    setFormError('');

    const check = validateHandoverSubmission({
      method,
      amountRaw: submitAmt,
      availableBalance: myAccount.currentBalance,
      proofUrl,
      transferReference: transferRef,
      toAccountId: effectiveToAccountId,
    });
    if (!check.valid) {
      setFormError(check.message ?? 'Lengkapi data setoran terlebih dahulu.');
      notify(check.message ?? 'Lengkapi data setoran terlebih dahulu.', 'error');
      return;
    }

    const amt = Math.round(Number(submitAmt));
    const destAccount = state.cashAccounts.find((a) => a.id === effectiveToAccountId);
    const nowIso = new Date().toISOString();
    const ho: HandoverDeposit = {
      id: makeId('ho'),
      handoverNo: `STR-${nowIso.slice(2, 10).replaceAll('-', '')}-${Math.floor(Math.random() * 90 + 10)}`,
      stage: user.role === 'petugas' ? 'petugas_ke_admin' : 'admin_ke_pimpinan',
      fromUserId: user.id,
      fromUserName: user.fullName,
      fromAccountId: myAccount.id,
      toAccountId: effectiveToAccountId,
      systemAmount: myAccount.currentBalance,
      submittedAmount: amt,
      status: 'menunggu',
      method,
      proofUrl,
      transferReference: method === 'transfer' ? transferRef.trim() : undefined,
      gpsLat,
      gpsLng,
      locationLabel: locationLabel || undefined,
      notes: notes.trim() || undefined,
      balanceMovedAtSubmit: true,
      submittedAt: nowIso,
    };

    onUpdate(
      (prev) => ({
        ...prev,
        cashAccounts: prev.cashAccounts.map((acc) => {
          if (acc.id === myAccount.id) {
            return {...acc, currentBalance: Math.max(acc.currentBalance - amt, 0)};
          }
          if (acc.id === effectiveToAccountId) {
            return {...acc, currentBalance: acc.currentBalance + amt};
          }
          return acc;
        }),
        handovers: [ho, ...prev.handovers],
        auditLogs: [
          {
            id: makeId('au'),
            actorName: user.fullName,
            actorRole: user.role,
            action: 'SETORAN_DISERAHKAN',
            entityTable: 'handover_deposits',
            summary: `Menyerahkan setoran ${ho.handoverNo} (${method.toUpperCase()}) sebesar ${formatIDR(amt)} dari ${myAccount.label} ke ${destAccount?.label ?? '-'}${method === 'transfer' && ho.transferReference ? ` · Ref: ${ho.transferReference}` : ''}${ho.locationLabel ? ` · Lokasi: ${ho.locationLabel}` : ''}. Saldo langsung dipindahkan (menunggu konfirmasi penerima).`,
            createdAt: nowIso,
          },
          ...prev.auditLogs,
        ],
      }),
      `Setoran ${ho.handoverNo} diserahkan & saldo langsung diperbarui (menunggu konfirmasi penerima).`
    );

    setSubmitAmt('');
    setTransferRef('');
    setNotes('');
    setProofUrl('');
    setGpsLat(undefined);
    setGpsLng(undefined);
    setLocationLabel('');
    setFormError('');
    setHandoverOpen(false);
    setTab('riwayat');
  };

  const confirmHandover = (h: HandoverDeposit) => {
    const nowIso = new Date().toISOString();
    onUpdate(
      (prev) => {
        const nextAccounts =
          !h.balanceMovedAtSubmit && h.toAccountId
            ? prev.cashAccounts.map((acc) => {
                if (acc.id === h.fromAccountId) {
                  return {...acc, currentBalance: Math.max(acc.currentBalance - h.submittedAmount, 0)};
                }
                if (acc.id === h.toAccountId) {
                  return {...acc, currentBalance: acc.currentBalance + h.submittedAmount};
                }
                return acc;
              })
            : prev.cashAccounts;

        return {
          ...prev,
          cashAccounts: nextAccounts,
          handovers: prev.handovers.map((item) =>
            item.id === h.id
              ? {
                  ...item,
                  status: 'disetujui',
                  toUserName: user.fullName,
                  receivedAmount: h.submittedAmount,
                  difference: 0,
                  confirmedAt: nowIso,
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
              summary: `Mengonfirmasi penerimaan setoran ${h.handoverNo} sebesar ${formatIDR(h.submittedAmount)} dari ${h.fromUserName}.`,
              createdAt: nowIso,
            },
            ...prev.auditLogs,
          ],
        };
      },
      `Penerimaan setoran ${h.handoverNo} telah dikonfirmasi.`
    );
  };

  const openDisputeSheet = (h: HandoverDeposit) => {
    setDisputeTarget(h);
    setDisputeMode('tolak');
    setActualReceivedRaw(String(h.submittedAmount));
    setDisputeReason('');
  };

  const submitDispute = (e: React.FormEvent) => {
    e.preventDefault();
    if (!disputeTarget) return;
    const reasonClean = disputeReason.trim();
    if (!reasonClean) {
      notify('Alasan penolakan / selisih wajib diisi.', 'error');
      return;
    }

    const h = disputeTarget;
    const nowIso = new Date().toISOString();

    if (disputeMode === 'tolak') {
      onUpdate(
        (prev) => ({
          ...prev,
          cashAccounts: h.balanceMovedAtSubmit
            ? prev.cashAccounts.map((acc) => {
                if (acc.id === h.fromAccountId) {
                  return {...acc, currentBalance: acc.currentBalance + h.submittedAmount};
                }
                if (h.toAccountId && acc.id === h.toAccountId) {
                  return {...acc, currentBalance: Math.max(acc.currentBalance - h.submittedAmount, 0)};
                }
                return acc;
              })
            : prev.cashAccounts,
          handovers: prev.handovers.map((item) =>
            item.id === h.id
              ? {
                  ...item,
                  status: 'ditolak',
                  toUserName: user.fullName,
                  rejectedReason: reasonClean,
                  differenceReason: reasonClean,
                  confirmedAt: nowIso,
                }
              : item
          ),
          auditLogs: [
            {
              id: makeId('au'),
              actorName: user.fullName,
              actorRole: user.role,
              action: 'TOLAK_SETORAN',
              entityTable: 'handover_deposits',
              summary: `Menolak setoran ${h.handoverNo} (${formatIDR(h.submittedAmount)}) dari ${h.fromUserName} dan mengembalikan saldo ke pengirim. Alasan: ${reasonClean}`,
              createdAt: nowIso,
            },
            ...prev.auditLogs,
          ],
        }),
        `Setoran ${h.handoverNo} ditolak & saldo dikembalikan ke pengirim.`
      );
    } else {
      const actual = Math.max(0, Math.round(Number(actualReceivedRaw) || 0));
      if (actual <= 0 || actual >= h.submittedAmount) {
        notify('Untuk selisih, nominal diterima harus lebih dari Rp 0 dan kurang dari nominal diserahkan.', 'error');
        return;
      }
      const deltaReturn = h.submittedAmount - actual;
      onUpdate(
        (prev) => ({
          ...prev,
          cashAccounts: h.balanceMovedAtSubmit
            ? prev.cashAccounts.map((acc) => {
                if (acc.id === h.fromAccountId) {
                  return {...acc, currentBalance: acc.currentBalance + deltaReturn};
                }
                if (h.toAccountId && acc.id === h.toAccountId) {
                  return {...acc, currentBalance: Math.max(acc.currentBalance - deltaReturn, 0)};
                }
                return acc;
              })
            : h.toAccountId
              ? prev.cashAccounts.map((acc) => {
                  if (acc.id === h.fromAccountId) {
                    return {...acc, currentBalance: Math.max(acc.currentBalance - actual, 0)};
                  }
                  if (acc.id === h.toAccountId) {
                    return {...acc, currentBalance: acc.currentBalance + actual};
                  }
                  return acc;
                })
              : prev.cashAccounts,
          handovers: prev.handovers.map((item) =>
            item.id === h.id
              ? {
                  ...item,
                  status: 'disetujui',
                  toUserName: user.fullName,
                  receivedAmount: actual,
                  difference: actual - h.submittedAmount,
                  differenceReason: reasonClean,
                  confirmedAt: nowIso,
                }
              : item
          ),
          auditLogs: [
            {
              id: makeId('au'),
              actorName: user.fullName,
              actorRole: user.role,
              action: 'SELISIH_SETORAN',
              entityTable: 'handover_deposits',
              summary: `Mengonfirmasi setoran ${h.handoverNo} dengan selisih: diserahkan ${formatIDR(h.submittedAmount)}, diterima ${formatIDR(actual)} (dikembalikan ${formatIDR(deltaReturn)}). Alasan: ${reasonClean}`,
              createdAt: nowIso,
            },
            ...prev.auditLogs,
          ],
        }),
        `Setoran ${h.handoverNo} dikonfirmasi dengan penyesuaian selisih ${formatIDR(deltaReturn)}.`
      );
    }

    setDisputeTarget(null);
    setDisputeReason('');
  };

  const canSubmit = Boolean(myAccount && user.role !== 'pimpinan');

  const mobileFilter =
    tab === 'riwayat' ? (
      <PageFilterBar
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Cari no. setoran, pengirim, ref..."
        showReset={hasFilter}
        onReset={resetFilters}
        advancedFilterTitle="Filter Setoran"
        advancedFilterCount={methodFilter !== 'all' ? 1 : 0}
        advancedFilters={
          <Field label="Metode Setoran">
            <select
              value={methodFilter}
              onChange={(e) => setMethodFilter(e.target.value as MethodFilter)}
              className="input-pill"
            >
              <option value="all">Semua Metode</option>
              <option value="tunai">Tunai</option>
              <option value="transfer">Transfer</option>
            </select>
          </Field>
        }
      >
        <CompactFilterSelect
          ariaLabel="Filter status setoran"
          value={statusFilter}
          onChange={setStatusFilter}
          options={[
            {id: 'all', label: 'Semua Status'},
            {id: 'menunggu', label: 'Menunggu'},
            {id: 'disetujui', label: 'Diterima'},
            {id: 'ditolak', label: 'Ditolak'},
          ]}
        />
      </PageFilterBar>
    ) : tab === 'pencocokan' ? (
      <PageFilterBar
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Cari akun, petugas, atau catatan..."
        showReset={Boolean(search.trim())}
        onReset={() => setSearch('')}
      />
    ) : undefined;

  const desktopFilter =
    tab === 'riwayat' ? (
      <PageFilterBar
        inlineDesktop
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Cari no. setoran, pengirim, penerima, referensi..."
        showReset={hasFilter}
        onReset={resetFilters}
      >
        <div className="flex items-center gap-2">
          <div className="w-[155px]">
            <CompactFilterSelect
              ariaLabel="Filter status setoran"
              value={statusFilter}
              onChange={setStatusFilter}
              options={[
                {id: 'all', label: 'Semua Status'},
                {id: 'menunggu', label: 'Menunggu'},
                {id: 'disetujui', label: 'Diterima'},
                {id: 'ditolak', label: 'Ditolak'},
              ]}
            />
          </div>
          <div className="w-[145px]">
            <CompactFilterSelect
              ariaLabel="Filter metode setoran"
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
    ) : tab === 'pencocokan' ? (
      <PageFilterBar
        inlineDesktop
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Cari akun kas, petugas, atau alasan pencocokan..."
        showReset={Boolean(search.trim())}
        onReset={() => setSearch('')}
        meta={`${filteredReconciliations.length} catatan`}
      />
    ) : undefined;

  return (
    <AppPageShell
      icon={<Banknote className="h-6 w-6" />}
      title="Kas & Setoran Berjenjang"
      description="Saldo langsung berpindah saat setoran diserahkan lengkap dengan bukti foto/transfer & lokasi. Gunakan tombol + di kanan bawah untuk mencatat setoran atau pencocokan kas."
      contentKey={tab}
      stats={[
        {
          label: 'Total Saldo Kas',
          value: formatIDR(visibleAccounts.reduce((s, a) => s + a.currentBalance, 0)),
          tone: 'mint',
          icon: <Wallet className="h-4 w-4" />,
        },
        {
          label: 'Menunggu Konfirmasi',
          value: pendingCount,
          tone: 'amber',
          icon: <RefreshCw className="h-4 w-4" />,
        },
        {
          label: 'Pencocokan Tercatat',
          value: state.reconciliations.length,
          icon: <Scale className="h-4 w-4" />,
        },
      ]}
      mobileSubmenu={
        <SubmenuDropdownBar
          ariaLabel="Submenu Kas & Setoran"
          value={tab}
          onChange={setTab}
          options={tabOptions}
        />
      }
      desktopSubmenu={
        <div className="layer-submenu rounded-2xl p-2 flex flex-wrap items-center justify-between gap-2">
          <SegmentedControl
            ariaLabel="Submenu Kas & Setoran"
            size="sm"
            value={tab}
            onChange={setTab}
            options={tabOptions.map((o) => ({id: o.id, label: o.label, badge: o.badge}))}
          />
          {canSubmit && (
            <div className="flex items-center gap-2">
              <MagneticButton
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => setReconcileOpen(true)}
              >
                <Scale className="h-3.5 w-3.5" /> Pencocokan Kas
              </MagneticButton>
              <MagneticButton
                type="button"
                size="sm"
                variant="mint"
                onClick={() => {
                  setFormError('');
                  setHandoverOpen(true);
                }}
              >
                <ShieldCheck className="h-3.5 w-3.5" /> Serahkan Setoran
              </MagneticButton>
            </div>
          )}
        </div>
      }
      mobileFilterBar={mobileFilter}
      desktopFilterBar={desktopFilter}
    >
      {tab === 'saldo' && (
        <SmoothHeight>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 content-swap-enter">
            {visibleAccounts.map((a) => (
              <div key={a.id} className="bento-card p-5 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs text-[var(--text-muted)] capitalize">
                    {a.bucketType.replace('_', ' ')}
                  </span>
                  <Wallet className="h-4 w-4 text-[var(--accent-plum)]" />
                </div>
                <div className="font-display font-bold text-[var(--text-primary)]">{a.label}</div>
                <div className="font-mono text-xl font-bold tabular-nums text-[var(--accent-mint)]">
                  {formatIDR(a.currentBalance)}
                </div>
                {a.accountNumber && (
                  <div className="font-mono text-[11px] text-[var(--text-muted)]">
                    {a.bankName} · {a.accountNumber}
                  </div>
                )}
              </div>
            ))}
          </div>
        </SmoothHeight>
      )}

      {tab === 'pencocokan' && (
        <div className="bento-card app-table-wrap">
          <table className="app-table">
            <thead>
              <tr>
                <th className="py-3 px-4 font-semibold">Akun Kas</th>
                <th className="py-3 px-4 font-semibold hidden md:table-cell">Petugas</th>
                <th className="py-3 px-4 font-semibold text-right">Saldo Sistem</th>
                <th className="py-3 px-4 font-semibold text-right">Uang Fisik</th>
                <th className="py-3 px-4 font-semibold text-right">Selisih</th>
                <th className="py-3 px-4 font-semibold hidden lg:table-cell">Catatan</th>
              </tr>
            </thead>
            <tbody>
              {filteredReconciliations.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 px-4 text-center text-xs text-[var(--text-muted)]">
                    Belum ada catatan pencocokan kas fisik yang sesuai filter.
                  </td>
                </tr>
              ) : (
                filteredReconciliations.map((r) => (
                  <tr
                    key={r.id}
                    onClick={() =>
                      setDetailRow({
                        title: `Pencocokan Kas · ${r.accountLabel}`,
                        subtitle: formatDateWIB(r.reconciledAt, true),
                        highlightLabel: 'Selisih',
                        highlightValue: formatIDR(r.difference),
                        highlightTone: r.difference === 0 ? 'mint' : 'amber',
                        badge: r.difference === 0 ? 'Cocok' : 'Ada Selisih',
                        badgeTone: r.difference === 0 ? 'mint' : 'amber',
                        fields: [
                          {label: 'Akun Kas', value: r.accountLabel},
                          {
                            label: 'Dicatat Oleh',
                            value: (
                              <EntityNameWithEye
                                name={r.userName}
                                ariaLabel={`Lihat profil ${r.userName}`}
                                onInspect={(rect) => inspectUser({userName: r.userName, rect})}
                              />
                            ),
                          },
                          {label: 'Saldo Sistem', value: formatIDR(r.systemBalance), mono: true},
                          {label: 'Uang Fisik Aktual', value: formatIDR(r.actualBalance), mono: true},
                          {label: 'Selisih', value: formatIDR(r.difference), mono: true},
                          {label: 'Waktu (WIB)', value: formatDateWIB(r.reconciledAt, true), mono: true},
                        ],
                        notes: r.reason,
                      })
                    }
                    className="interactive-row cursor-pointer text-xs"
                  >
                    <td className="py-3 px-4 min-w-[170px]">
                      <div className="font-semibold text-[var(--text-primary)]">{r.accountLabel}</div>
                      <div className="text-[10.5px] font-mono text-[var(--text-muted)]">
                        {formatDateWIB(r.reconciledAt, true)}
                      </div>
                    </td>
                    <td className="py-3 px-4 hidden md:table-cell" onClick={(e) => e.stopPropagation()}>
                      <EntityNameWithEye
                        name={r.userName}
                        ariaLabel={`Lihat profil ${r.userName}`}
                        onInspect={(rect) => inspectUser({userName: r.userName, rect})}
                      />
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                      {formatIDR(r.systemBalance)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                      {formatIDR(r.actualBalance)}
                    </td>
                    <td
                      className={`py-3 px-4 text-right font-mono font-bold tabular-nums whitespace-nowrap ${
                        r.difference === 0 ? 'text-[var(--accent-mint)]' : 'text-[var(--accent-amber)]'
                      }`}
                    >
                      {formatIDR(r.difference)}
                    </td>
                    <td className="py-3 px-4 hidden lg:table-cell text-[var(--text-secondary)] max-w-xs truncate">
                      {r.reason}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'riwayat' && (
        <div className="bento-card app-table-wrap">
          <table className="app-table">
            <thead>
              <tr>
                <th className="py-3 px-4 font-semibold">Setoran &amp; Bukti</th>
                <th className="py-3 px-4 font-semibold hidden md:table-cell">Pengirim → Tujuan</th>
                <th className="py-3 px-4 font-semibold hidden sm:table-cell">Metode</th>
                <th className="py-3 px-4 font-semibold">Status</th>
                <th className="py-3 px-4 font-semibold text-right">Nominal</th>
                <th className="py-3 px-4 font-semibold text-right">Aksi</th>
              </tr>
            </thead>
            <tbody>
              {filteredHandovers.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 px-4 text-center text-xs text-[var(--text-muted)]">
                    Belum ada riwayat setoran berjenjang yang sesuai filter.
                  </td>
                </tr>
              ) : (
                filteredHandovers.map((h) => {
                  const canConfirm =
                    h.status === 'menunggu' &&
                    ((h.stage === 'petugas_ke_admin' && user.role === 'admin') ||
                      (h.stage === 'admin_ke_pimpinan' && user.role === 'pimpinan'));
                  const safeMapUrl = buildSafeMapUrl(h.gpsLat, h.gpsLng);
                  const statusText =
                    h.status === 'menunggu'
                      ? 'Menunggu Konfirmasi'
                      : h.status === 'disetujui'
                        ? h.difference
                          ? 'Diterima (Selisih)'
                          : 'Dikonfirmasi'
                        : 'Ditolak';
                  const fullStatusText =
                    h.status === 'menunggu'
                      ? 'Diserahkan · Menunggu Konfirmasi'
                      : h.status === 'disetujui'
                        ? h.difference
                          ? 'Diterima (Ada Selisih)'
                          : 'Dikonfirmasi Diterima'
                        : 'Ditolak (Saldo Dikembalikan)';
                  const destLabel = h.toAccountId ? accountLabelMap.get(h.toAccountId) ?? '-' : '-';

                  return (
                    <tr
                      key={h.id}
                      onClick={() =>
                        setDetailRow({
                          title: `Setoran · ${h.handoverNo}`,
                          subtitle: h.stage === 'petugas_ke_admin' ? 'Petugas → Admin' : 'Admin → Pimpinan',
                          highlightLabel: 'Nominal Diserahkan',
                          highlightValue: formatIDR(h.submittedAmount),
                          highlightTone: h.status === 'disetujui' ? 'mint' : h.status === 'ditolak' ? 'danger' : 'amber',
                          badge: fullStatusText,
                          badgeTone: h.status === 'disetujui' ? 'mint' : h.status === 'ditolak' ? 'danger' : 'amber',
                          fields: [
                            {label: 'Nomor Setoran', value: h.handoverNo, mono: true},
                            {label: 'Metode', value: h.method === 'transfer' ? 'Transfer Bank' : 'Tunai'},
                            {
                              label: 'Dari',
                              value: (
                                <EntityNameWithEye
                                  name={h.fromUserName}
                                  ariaLabel={`Lihat profil ${h.fromUserName}`}
                                  onInspect={(rect) => inspectUser({userId: h.fromUserId, userName: h.fromUserName, rect})}
                                />
                              ),
                            },
                            {label: 'Akun Tujuan', value: destLabel},
                            {label: 'Penerima', value: h.toUserName ?? 'Menunggu konfirmasi'},
                            {label: 'Nominal Sistem Awal', value: formatIDR(h.systemAmount), mono: true},
                            {
                              label: 'Nominal Diterima',
                              value: h.receivedAmount != null ? formatIDR(h.receivedAmount) : '-',
                              mono: true,
                              tone: 'mint',
                            },
                            {
                              label: 'Selisih',
                              value: h.difference != null ? formatIDR(h.difference) : '-',
                              mono: true,
                              tone: h.difference ? 'amber' : 'default',
                            },
                            ...(h.transferReference
                              ? [{label: 'Referensi Transfer', value: h.transferReference, mono: true}]
                              : []),
                            {label: 'Waktu Serah (WIB)', value: formatDateWIB(h.submittedAt, true), mono: true},
                            {
                              label: 'Waktu Konfirmasi',
                              value: h.confirmedAt ? formatDateWIB(h.confirmedAt, true) : '-',
                              mono: true,
                            },
                            ...(safeMapUrl
                              ? [
                                  {
                                    label: 'Lokasi Penyerahan (GPS)',
                                    fullWidth: true,
                                    value: (
                                      <a
                                        href={safeMapUrl}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="inline-flex items-center gap-1.5 text-[var(--accent-primary)] font-semibold hover:underline"
                                      >
                                        <MapPin className="h-3.5 w-3.5" />
                                        <span>{h.locationLabel ?? `${h.gpsLat}, ${h.gpsLng}`}</span>
                                        <ExternalLink className="h-3 w-3" />
                                      </a>
                                    ),
                                  },
                                ]
                              : []),
                            ...(h.proofUrl
                              ? [
                                  {
                                    label: h.method === 'transfer' ? 'Bukti Transfer' : 'Foto Penyerahan Tunai',
                                    fullWidth: true,
                                    value: (
                                      <img
                                        src={h.proofUrl}
                                        alt="Bukti setoran"
                                        className="mt-1.5 max-h-60 rounded-xl border border-[var(--border)] object-contain"
                                      />
                                    ),
                                  },
                                ]
                              : []),
                          ],
                          notes: h.rejectedReason || h.differenceReason || h.notes || undefined,
                        })
                      }
                      className="interactive-row cursor-pointer text-xs"
                    >
                      <td className="py-3 px-4 min-w-[205px]">
                        <div className="flex items-center gap-2.5">
                          {h.proofUrl ? (
                            <img
                              src={h.proofUrl}
                              alt="Bukti"
                              className="h-9 w-9 shrink-0 rounded-xl border border-[var(--border)] object-cover"
                            />
                          ) : (
                            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--surface-muted)] text-[var(--text-muted)]">
                              <Banknote className="h-4 w-4" />
                            </div>
                          )}
                          <div className="min-w-0">
                            <div className="font-mono font-bold text-[var(--text-primary)] truncate">
                              {h.handoverNo}
                            </div>
                            <div className="text-[10.5px] text-[var(--text-muted)] flex items-center gap-1.5 truncate">
                              <span>{formatDateWIB(h.submittedAt, true)}</span>
                              {safeMapUrl && (
                                <span className="inline-flex items-center gap-0.5 text-[var(--accent-primary)] font-semibold">
                                  <MapPin className="h-3 w-3" /> GPS
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-4 hidden md:table-cell min-w-[180px]" onClick={(e) => e.stopPropagation()}>
                        <div className="font-medium text-[var(--text-primary)]">
                          <EntityNameWithEye
                            name={h.fromUserName}
                            ariaLabel={`Lihat profil ${h.fromUserName}`}
                            onInspect={(rect) => inspectUser({userId: h.fromUserId, userName: h.fromUserName, rect})}
                          />
                        </div>
                        <div className="text-[10.5px] text-[var(--text-muted)] truncate">
                          → {destLabel}
                        </div>
                      </td>
                      <td className="py-3 px-4 hidden sm:table-cell whitespace-nowrap">
                        <span className="font-semibold capitalize">{h.method === 'transfer' ? 'Transfer' : 'Tunai'}</span>
                        {h.transferReference && (
                          <div className="font-mono text-[10px] text-[var(--text-muted)] truncate max-w-[130px]">
                            {h.transferReference}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span
                          className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-bold ${
                            h.status === 'disetujui'
                              ? 'bg-[var(--accent-mint-soft)] text-[var(--accent-mint)]'
                              : h.status === 'ditolak'
                                ? 'bg-[var(--accent-danger-soft)] text-[var(--accent-danger)]'
                                : 'bg-[var(--accent-amber-soft)] text-[var(--accent-amber)]'
                          }`}
                        >
                          {statusText}
                        </span>
                        {h.balanceMovedAtSubmit && h.status === 'menunggu' && (
                          <div className="text-[9.5px] text-[var(--text-muted)] mt-0.5">Saldo berpindah</div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-bold tabular-nums whitespace-nowrap">
                        {formatIDR(h.submittedAmount)}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                        {canConfirm ? (
                          <div className="inline-flex items-center gap-1.5">
                            <MagneticButton size="sm" variant="mint" onClick={() => confirmHandover(h)}>
                              <CheckCircle2 className="h-3.5 w-3.5" /> Terima
                            </MagneticButton>
                            <MagneticButton size="sm" variant="ghost" onClick={() => openDisputeSheet(h)}>
                              <XCircle className="h-3.5 w-3.5 text-[var(--accent-danger)]" /> Tolak
                            </MagneticButton>
                          </div>
                        ) : (
                          <span className="text-[10.5px] text-[var(--text-muted)]">Detail</span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* BottomSheet: Serahkan Setoran Baru (dibuka via FAB + atau tombol desktop) */}
      <BottomSheet
        open={handoverOpen}
        onClose={() => setHandoverOpen(false)}
        title={user.role === 'petugas' ? 'Serahkan Setoran ke Admin' : 'Serahkan Setoran ke Pimpinan'}
        subtitle="Saldo langsung dipindahkan saat disimpan. Penerima tetap dapat mengonfirmasi, mencatat selisih, atau menolak."
        maxWidthClass="max-w-xl"
        isDirty={Boolean(submitAmt || transferRef || proofUrl || notes)}
      >
        {myAccount && (
          <form onSubmit={submitHandover} className="space-y-4 text-xs" noValidate>
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-[var(--surface-muted)] px-3.5 py-2.5">
              <div>
                <div className="text-[10.5px] text-[var(--text-muted)]">Sumber Dana ({myAccount.label})</div>
                <div className="font-mono text-sm font-bold text-[var(--accent-mint)]">
                  {formatIDR(myAccount.currentBalance)}
                </div>
              </div>
              <div className="inline-flex rounded-xl border border-[var(--border)] bg-[var(--surface-solid)] p-0.5 text-xs font-semibold">
                <button
                  type="button"
                  onClick={() => {
                    setMethod('tunai');
                    setFormError('');
                  }}
                  className={`rounded-lg px-3 py-1.5 cursor-pointer transition-colors ${
                    method === 'tunai'
                      ? 'bg-[var(--accent-primary)] text-white shadow-xs'
                      : 'text-[var(--text-muted)]'
                  }`}
                >
                  Tunai
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMethod('transfer');
                    setFormError('');
                  }}
                  className={`rounded-lg px-3 py-1.5 cursor-pointer transition-colors ${
                    method === 'transfer'
                      ? 'bg-[var(--accent-primary)] text-white shadow-xs'
                      : 'text-[var(--text-muted)]'
                  }`}
                >
                  Transfer
                </button>
              </div>
            </div>

            {formError && (
              <div
                role="alert"
                className="rounded-xl bg-[var(--accent-danger-soft)] px-3.5 py-2.5 text-xs font-medium text-[var(--accent-danger)] flex items-start gap-2"
              >
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{formError}</span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Field label={`Nominal Diserahkan (maks. ${formatIDR(myAccount.currentBalance)}) *`}>
                <input
                  type="number"
                  min={1}
                  max={myAccount.currentBalance || undefined}
                  value={submitAmt}
                  onChange={(e) => {
                    setSubmitAmt(e.target.value);
                    setFormError('');
                  }}
                  placeholder="Contoh: 500000"
                  className="input-pill font-mono"
                />
              </Field>
              <Field label="Akun Kas / Rekening Tujuan *">
                <select
                  value={effectiveToAccountId}
                  onChange={(e) => setToAccountId(e.target.value)}
                  className="input-pill"
                >
                  {destinationOptions.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.label} ({formatIDR(a.currentBalance)})
                    </option>
                  ))}
                </select>
              </Field>
            </div>

            {method === 'transfer' && (
              <Field label="No. Referensi Transfer / Rekening Tujuan *">
                <input
                  value={transferRef}
                  onChange={(e) => {
                    setTransferRef(e.target.value);
                    setFormError('');
                  }}
                  placeholder="Contoh: TRF-BSI-20260615 / a.n. Yayasan"
                  className="input-pill font-mono"
                />
              </Field>
            )}

            <div className="rounded-2xl border border-dashed border-[var(--border-strong)] bg-[var(--surface-muted)]/60 p-3.5 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-semibold text-[var(--text-primary)] flex items-center gap-1.5">
                  {method === 'transfer' ? (
                    <ImagePlus className="h-4 w-4 text-[var(--accent-primary)]" />
                  ) : (
                    <Camera className="h-4 w-4 text-[var(--accent-mint)]" />
                  )}
                  {method === 'transfer' ? 'Unggah Bukti Transfer *' : 'Foto Penyerahan Uang Tunai *'}
                </div>
                <label className="inline-flex items-center gap-1.5 rounded-full bg-[var(--surface-solid)] border border-[var(--border)] px-3 py-1.5 text-[11px] font-semibold text-[var(--text-primary)] cursor-pointer hover:border-[var(--accent-primary)]">
                  <span>{uploadingProof ? 'Mengunggah...' : proofUrl ? 'Ganti Foto' : 'Pilih / Ambil Foto'}</span>
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    disabled={uploadingProof}
                    onChange={(e) => {
                      const f = e.target.files?.[0] ?? null;
                      void handleUploadProof(f);
                      e.target.value = '';
                    }}
                  />
                </label>
              </div>
              {proofUrl ? (
                <div className="flex items-center gap-3">
                  <img
                    src={proofUrl}
                    alt="Pratinjau bukti setoran"
                    className="h-16 w-20 rounded-xl border border-[var(--border)] object-cover"
                  />
                  <div className="text-[11px] text-[var(--accent-mint)] font-medium">
                    Bukti siap dilampirkan bersama waktu serah terima WIB.
                  </div>
                </div>
              ) : (
                <p className="text-[11px] text-[var(--text-muted)]">
                  {method === 'transfer'
                    ? 'Wajib melampirkan tangkapan layar/struk transfer berhasil sebagai bukti kuat.'
                    : 'Wajib memfoto serah terima uang tunai / amplop setoran agar bukti tetap tercatat jelas.'}
                </p>
              )}
            </div>

            {method === 'tunai' && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--border)] bg-[var(--surface-solid)]/60 px-3.5 py-2.5">
                <div className="flex items-center gap-2 text-xs min-w-0">
                  <MapPin className="h-4 w-4 shrink-0 text-[var(--accent-plum)]" />
                  <span className="truncate text-[var(--text-secondary)]">
                    {locationLabel ? `Lokasi tercatat: ${locationLabel}` : 'Lokasi GPS penyerahan (opsional, disarankan)'}
                  </span>
                </div>
                <MagneticButton
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={handleCaptureLocation}
                  disabled={locLoading}
                >
                  {locLoading ? 'Mengambil GPS...' : 'Ambil Lokasi GPS'}
                </MagneticButton>
              </div>
            )}

            <Field label="Catatan Penyerahan (Opsional)">
              <input
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Contoh: Diserahkan langsung di ruang bendahara..."
                className="input-pill"
              />
            </Field>

            <div className="flex flex-col-reverse sm:flex-row justify-end gap-2 pt-1">
              <MagneticButton type="button" variant="ghost" onClick={() => setHandoverOpen(false)}>
                Batal
              </MagneticButton>
              <MagneticButton type="submit" variant="mint" disabled={uploadingProof}>
                <CheckCircle2 className="h-4 w-4" /> Serahkan &amp; Pindahkan Saldo
              </MagneticButton>
            </div>
          </form>
        )}
      </BottomSheet>

      {/* BottomSheet: Catat Pencocokan Kas Fisik */}
      <BottomSheet
        open={reconcileOpen}
        onClose={() => setReconcileOpen(false)}
        title="Pencocokan Kas Fisik"
        subtitle={myAccount ? `${myAccount.label} · Sistem: ${formatIDR(myAccount.currentBalance)}` : ''}
        isDirty={Boolean(actualAmt || recReason)}
      >
        {myAccount && (
          <form onSubmit={submitReconcile} className="space-y-4 text-xs">
            <div className="rounded-2xl bg-[var(--surface-muted)] px-3.5 py-2.5 flex items-center justify-between">
              <span className="text-[var(--text-muted)]">Saldo Catatan Sistem</span>
              <strong className="font-mono text-sm text-[var(--text-primary)]">
                {formatIDR(myAccount.currentBalance)}
              </strong>
            </div>
            <Field label="Uang Fisik Aktual (IDR) *">
              <input
                type="number"
                value={actualAmt}
                onChange={(e) => setActualAmt(e.target.value)}
                placeholder="Masukkan jumlah uang fisik di kas"
                className="input-pill font-mono"
                required
              />
            </Field>
            <Field label="Catatan / Alasan Selisih">
              <input
                value={recReason}
                onChange={(e) => setRecReason(e.target.value)}
                placeholder="Contoh: Cocok sesuai amplop kas"
                className="input-pill"
              />
            </Field>
            <div className="flex flex-col-reverse sm:flex-row justify-end gap-2 pt-1">
              <MagneticButton type="button" variant="ghost" onClick={() => setReconcileOpen(false)}>
                Batal
              </MagneticButton>
              <MagneticButton type="submit" variant="primary">
                Simpan Pencocokan
              </MagneticButton>
            </div>
          </form>
        )}
      </BottomSheet>

      {/* BottomSheet: Tolak / Catat Selisih */}
      <BottomSheet
        open={Boolean(disputeTarget)}
        onClose={() => setDisputeTarget(null)}
        title="Tolak / Catat Selisih Setoran"
        subtitle={disputeTarget ? `${disputeTarget.handoverNo} · ${formatIDR(disputeTarget.submittedAmount)}` : ''}
        isDirty={Boolean(disputeReason.trim())}
      >
        {disputeTarget && (
          <form onSubmit={submitDispute} className="space-y-4 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setDisputeMode('tolak')}
                className={`rounded-2xl border p-3 text-left cursor-pointer ${
                  disputeMode === 'tolak'
                    ? 'border-[var(--accent-danger)] bg-[var(--accent-danger-soft)]/60'
                    : 'border-[var(--border)] bg-[var(--surface-solid)]'
                }`}
              >
                <div className="font-bold text-[var(--text-primary)]">Tolak Penuh</div>
                <div className="text-[10.5px] text-[var(--text-muted)] mt-0.5">
                  Saldo dikembalikan utuh ke pengirim.
                </div>
              </button>
              <button
                type="button"
                onClick={() => setDisputeMode('selisih')}
                className={`rounded-2xl border p-3 text-left cursor-pointer ${
                  disputeMode === 'selisih'
                    ? 'border-[var(--accent-amber)] bg-[var(--accent-amber-soft)]/60'
                    : 'border-[var(--border)] bg-[var(--surface-solid)]'
                }`}
              >
                <div className="font-bold text-[var(--text-primary)]">Catat Selisih Nominal</div>
                <div className="text-[10.5px] text-[var(--text-muted)] mt-0.5">
                  Selisih dikembalikan otomatis ke pengirim.
                </div>
              </button>
            </div>

            {disputeMode === 'selisih' && (
              <Field label={`Nominal Aktual Diterima (maks. ${formatIDR(disputeTarget.submittedAmount - 1)}) *`}>
                <input
                  type="number"
                  min={1}
                  max={disputeTarget.submittedAmount - 1}
                  value={actualReceivedRaw}
                  onChange={(e) => setActualReceivedRaw(e.target.value)}
                  className="input-pill font-mono"
                  required
                />
              </Field>
            )}

            <Field label="Alasan / Keterangan (Wajib) *">
              <textarea
                rows={3}
                value={disputeReason}
                onChange={(e) => setDisputeReason(e.target.value)}
                placeholder="Jelaskan alasan penolakan atau selisih nominal..."
                className="w-full rounded-2xl border border-[var(--border)] bg-[var(--surface-muted)] p-3 text-xs"
                required
              />
            </Field>

            <div className="flex justify-end gap-2">
              <MagneticButton type="button" variant="ghost" onClick={() => setDisputeTarget(null)}>
                Batal
              </MagneticButton>
              <MagneticButton type="submit" variant={disputeMode === 'tolak' ? 'danger' : 'primary'}>
                {disputeMode === 'tolak' ? 'Tolak & Kembalikan Saldo' : 'Simpan Penyesuaian Selisih'}
              </MagneticButton>
            </div>
          </form>
        )}
      </BottomSheet>

      {canSubmit && (
        <FloatingActionButton
          ariaLabel={tab === 'pencocokan' ? 'Catat Pencocokan Kas' : 'Serahkan Setoran Baru'}
          onSingleClick={() => {
            setFormError('');
            if (tab === 'pencocokan') setReconcileOpen(true);
            else setHandoverOpen(true);
          }}
        />
      )}

      <RowDetailModal detail={detailRow} onClose={() => setDetailRow(null)} />
    </AppPageShell>
  );
};
