import React, {useMemo, useState} from 'react';
import {
  AlertTriangle,
  Banknote,
  Camera,
  CheckCircle2,
  ExternalLink,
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
import {BottomSheet, MagneticButton} from './MotionUI';
import {AppPageShell} from './PageShell';
import {SmoothHeight} from './SmoothMotion';
import {Field} from './StudentsModule';
import {RowDetailModal, type RowDetailData} from './RowDetailModal';
import {useActionFeedback} from './ActionFeedback';
import {EntityNameWithEye, useQuickEntity} from './QuickEntityPopover';

interface KasSetoranPanelProps {
  state: AppStateSnapshot;
  user: UserProfile;
  onUpdate: (updater: (prev: AppStateSnapshot) => AppStateSnapshot, successMsg?: string) => void;
}

function buildSafeMapUrl(lat?: number, lng?: number): string | null {
  if (typeof lat !== 'number' || typeof lng !== 'number') return null;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;
  return `https://www.google.com/maps?q=${encodeURIComponent(`${lat},${lng}`)}`;
}

export const KasSetoranPanel: React.FC<KasSetoranPanelProps> = ({state, user, onUpdate}) => {
  const {notify} = useActionFeedback();
  const {inspectUser} = useQuickEntity();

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
        // Mutasi saldo terjadi LANGSUNG saat diserahkan agar saldo pengirim tidak menumpuk saat menunggu konfirmasi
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
  };

  const confirmHandover = (h: HandoverDeposit) => {
    const nowIso = new Date().toISOString();
    onUpdate(
      (prev) => {
        // Hanya pindahkan saldo bila setoran lama belum memindahkan saldo saat submit (anti double-deduct)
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
          // Kembalikan saldo ke pengirim bila sebelumnya sudah langsung dipindahkan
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

  return (
    <AppPageShell
      icon={<Banknote className="h-6 w-6" />}
      title="Kas & Setoran Berjenjang"
      description="Saldo langsung berpindah saat setoran diserahkan lengkap dengan bukti foto/transfer & lokasi, sehingga kas pengirim selalu akurat meski penerima belum menekan konfirmasi."
      stats={[
        {
          label: 'Total Saldo Kas',
          value: formatIDR(visibleAccounts.reduce((s, a) => s + a.currentBalance, 0)),
          tone: 'mint',
          icon: <Wallet className="h-4 w-4" />,
        },
        {
          label: 'Menunggu Konfirmasi',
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
              {a.accountNumber && (
                <div className="font-mono text-[11px] text-[var(--text-muted)]">
                  {a.bankName} · {a.accountNumber}
                </div>
              )}
            </div>
          ))}
        </div>
      </SmoothHeight>

      {myAccount && user.role !== 'pimpinan' && (
        <div className="grid grid-cols-1 lg:grid-cols-5 gap-4">
          <form onSubmit={submitReconcile} className="bento-card p-5 space-y-3 lg:col-span-2 h-fit">
            <div className="flex items-center gap-2">
              <Scale className="h-4 w-4 text-[var(--accent-plum)]" />
              <h2 className="font-display text-sm font-bold">Pencocokan Kas ({myAccount.label})</h2>
            </div>
            <div className="text-xs text-[var(--text-muted)]">
              Catatan sistem:{' '}
              <strong className="font-mono text-[var(--text-primary)]">{formatIDR(myAccount.currentBalance)}</strong>
            </div>
            <Field label="Uang Fisik Aktual (IDR)">
              <input
                type="number"
                value={actualAmt}
                onChange={(e) => setActualAmt(e.target.value)}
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
            <MagneticButton type="submit" size="sm" variant="ghost">
              Simpan Pencocokan
            </MagneticButton>
          </form>

          <form onSubmit={submitHandover} className="bento-card p-5 space-y-4 lg:col-span-3" noValidate>
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h2 className="font-display text-sm font-bold flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 text-[var(--accent-mint)]" />
                  {user.role === 'petugas' ? 'Serahkan Setoran ke Admin' : 'Serahkan Setoran ke Pimpinan'}
                </h2>
                <p className="text-[11px] text-[var(--text-muted)] mt-0.5">
                  Saldo langsung dipindahkan saat disimpan. Penerima tetap bisa mengonfirmasi, mencatat selisih, atau menolak dengan alasan.
                </p>
              </div>
              <div className="inline-flex rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] p-0.5 text-xs font-semibold">
                <button
                  type="button"
                  onClick={() => {
                    setMethod('tunai');
                    setFormError('');
                  }}
                  className={`rounded-lg px-3 py-1.5 cursor-pointer transition-colors ${
                    method === 'tunai'
                      ? 'bg-[var(--surface-solid)] text-[var(--text-primary)] shadow-xs'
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
                      ? 'bg-[var(--surface-solid)] text-[var(--text-primary)] shadow-xs'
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

            {/* Unggah Bukti Wajib (Foto Penyerahan Tunai atau Bukti Transfer) */}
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

            <div className="flex flex-col sm:flex-row gap-3 sm:items-end">
              <div className="flex-1">
                <Field label="Catatan Penyerahan (Opsional)">
                  <input
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Contoh: Diserahkan langsung di ruang bendahara..."
                    className="input-pill"
                  />
                </Field>
              </div>
              <MagneticButton type="submit" variant="mint" disabled={uploadingProof}>
                <CheckCircle2 className="h-4 w-4" /> Serahkan &amp; Pindahkan Saldo
              </MagneticButton>
            </div>
          </form>
        </div>
      )}

      <div className="bento-card divide-y divide-[var(--border)] overflow-hidden">
        {state.handovers.length === 0 ? (
          <div className="p-8 text-center text-xs text-[var(--text-muted)]">Belum ada riwayat setoran berjenjang.</div>
        ) : (
          state.handovers.map((h) => {
            const canConfirm =
              h.status === 'menunggu' &&
              ((h.stage === 'petugas_ke_admin' && user.role === 'admin') ||
                (h.stage === 'admin_ke_pimpinan' && user.role === 'pimpinan'));
            const safeMapUrl = buildSafeMapUrl(h.gpsLat, h.gpsLng);
            const statusText =
              h.status === 'menunggu'
                ? 'Diserahkan · Menunggu Konfirmasi'
                : h.status === 'disetujui'
                  ? h.difference
                    ? 'Diterima (Ada Selisih)'
                    : 'Dikonfirmasi Diterima'
                  : 'Ditolak (Saldo Dikembalikan)';
            const destLabel = h.toAccountId ? accountLabelMap.get(h.toAccountId) ?? '-' : '-';

            return (
              <div
                key={h.id}
                onClick={() =>
                  setDetailRow({
                    title: `Setoran · ${h.handoverNo}`,
                    subtitle: h.stage === 'petugas_ke_admin' ? 'Petugas → Admin' : 'Admin → Pimpinan',
                    highlightLabel: 'Nominal Diserahkan',
                    highlightValue: formatIDR(h.submittedAmount),
                    highlightTone: h.status === 'disetujui' ? 'mint' : h.status === 'ditolak' ? 'danger' : 'amber',
                    badge: statusText,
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
                className="interactive-row p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 text-xs cursor-pointer"
              >
                <div className="flex items-start gap-3 min-w-0">
                  {h.proofUrl ? (
                    <img
                      src={h.proofUrl}
                      alt="Bukti setoran"
                      className="h-11 w-11 shrink-0 rounded-xl border border-[var(--border)] object-cover"
                    />
                  ) : (
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[var(--surface-muted)] text-[var(--text-muted)]">
                      <Banknote className="h-5 w-5" />
                    </div>
                  )}
                  <div className="min-w-0 space-y-0.5">
                    <div className="font-mono font-bold text-[var(--text-primary)] truncate">
                      {h.handoverNo} · {h.stage === 'petugas_ke_admin' ? 'Petugas → Admin' : 'Admin → Pimpinan'}
                    </div>
                    <div className="text-[var(--text-muted)] flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <span>Dari {h.fromUserName}</span>
                      <span>· {h.method === 'transfer' ? 'Transfer' : 'Tunai'}</span>
                      <span>· {formatDateWIB(h.submittedAt, true)}</span>
                      {safeMapUrl && (
                        <span className="inline-flex items-center gap-0.5 text-[var(--accent-primary)] font-medium">
                          <MapPin className="h-3 w-3" /> GPS
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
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
                        <span className="text-[10px] text-[var(--text-muted)]">Saldo sudah berpindah</span>
                      )}
                    </div>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0" onClick={(e) => e.stopPropagation()}>
                  <span className="font-mono font-bold text-sm mr-1">{formatIDR(h.submittedAmount)}</span>
                  {canConfirm && (
                    <>
                      <MagneticButton size="sm" variant="mint" onClick={() => confirmHandover(h)}>
                        <CheckCircle2 className="h-3.5 w-3.5" /> Konfirmasi Terima
                      </MagneticButton>
                      <MagneticButton size="sm" variant="ghost" onClick={() => openDisputeSheet(h)}>
                        <XCircle className="h-3.5 w-3.5 text-[var(--accent-danger)]" /> Tolak / Selisih
                      </MagneticButton>
                    </>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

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

      <RowDetailModal detail={detailRow} onClose={() => setDetailRow(null)} />
    </AppPageShell>
  );
};
