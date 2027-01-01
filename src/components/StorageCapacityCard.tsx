import React, {useCallback, useEffect, useMemo, useState} from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Database,
  HardDrive,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import type {AppStateSnapshot, StoragePlanMode, UserProfile} from '../types';
import {isSupabaseConfigured, supabase} from '../lib/supabase';
import {
  STORAGE_PLAN_PRESETS,
  computeUsageLevel,
  computeUsagePercent,
  estimateSnapshotBreakdown,
  formatBytes,
  resolveStorageLimits,
  type StorageUsageLevel,
} from '../lib/storageMetrics';
import {MagneticButton} from './MotionUI';

interface LiveStorageMetrics {
  dbSizeBytes: number;
  bucketSizeBytes: number;
  bucketFileCount: number;
  measuredAt: string;
}

interface StorageCapacityCardProps {
  state: AppStateSnapshot;
  user: UserProfile;
  onUpdate: (updater: (prev: AppStateSnapshot) => AppStateSnapshot, toast?: string) => void;
}

function levelStyles(level: StorageUsageLevel) {
  if (level === 'penuh') {
    return {
      bar: 'bg-[var(--accent-danger)]',
      badge: 'bg-[var(--accent-danger-soft)] text-[var(--accent-danger)]',
      label: 'Disarankan Backup & Reset',
      note: 'Pemakaian sudah tinggi. Segera buat backup terverifikasi lalu ajukan arsip/reset.',
    };
  }
  if (level === 'waspada') {
    return {
      bar: 'bg-[var(--accent-amber)]',
      badge: 'bg-[var(--accent-amber-soft)] text-[var(--accent-amber)]',
      label: 'Waktunya Backup Berkala',
      note: 'Mendekati batas aman. Disarankan rutin mengunduh backup lengkap.',
    };
  }
  return {
    bar: 'bg-[var(--accent-mint)]',
    badge: 'bg-[var(--accent-mint-soft)] text-[var(--accent-mint)]',
    label: 'Kapasitas Aman',
    note: 'Ruang penyimpanan masih sangat lega untuk operasional harian.',
  };
}

export const StorageCapacityCard: React.FC<StorageCapacityCardProps> = ({
  state,
  user,
  onUpdate,
}) => {
  const isAdmin = user.role === 'admin';
  const [live, setLive] = useState<LiveStorageMetrics | null>(null);
  const [loadingLive, setLoadingLive] = useState(false);
  const [rpcMissing, setRpcMissing] = useState(false);
  const [showPlanConfig, setShowPlanConfig] = useState(false);

  const limits = useMemo(() => resolveStorageLimits(state.settings), [state.settings]);
  const [customDbMB, setCustomDbMB] = useState(String(limits.dbLimitMB));
  const [customBucketMB, setCustomBucketMB] = useState(String(limits.bucketLimitMB));

  useEffect(() => {
    setCustomDbMB(String(limits.dbLimitMB));
    setCustomBucketMB(String(limits.bucketLimitMB));
  }, [limits.dbLimitMB, limits.bucketLimitMB]);

  const breakdown = useMemo(() => estimateSnapshotBreakdown(state), [state]);

  const fetchLiveMetrics = useCallback(async () => {
    if (!isSupabaseConfigured || !supabase || !isAdmin) return;
    setLoadingLive(true);
    setRpcMissing(false);
    try {
      const {data, error} = await supabase.rpc('get_app_storage_metrics');
      if (error || !data) {
        setRpcMissing(true);
        return;
      }
      const row = data as Record<string, unknown>;
      setLive({
        dbSizeBytes: Number(row.db_size_bytes) || 0,
        bucketSizeBytes: Number(row.bucket_size_bytes) || 0,
        bucketFileCount: Number(row.bucket_file_count) || 0,
        measuredAt: String(row.measured_at || new Date().toISOString()),
      });
    } catch {
      setRpcMissing(true);
    } finally {
      setLoadingLive(false);
    }
  }, [isAdmin]);

  useEffect(() => {
    if (isAdmin && isSupabaseConfigured) {
      void fetchLiveMetrics();
    }
  }, [isAdmin, fetchLiveMetrics]);

  const dbUsedBytes = live ? live.dbSizeBytes : breakdown.totalBytes;
  const bucketUsedBytes = live ? live.bucketSizeBytes : 0;

  const dbPercent = computeUsagePercent(dbUsedBytes, limits.dbLimitBytes);
  const bucketPercent = computeUsagePercent(bucketUsedBytes, limits.bucketLimitBytes);
  const worstLevel = computeUsageLevel(Math.max(dbPercent, bucketPercent));
  const dbStyle = levelStyles(computeUsageLevel(dbPercent));
  const bucketStyle = levelStyles(computeUsageLevel(bucketPercent));
  const overallStyle = levelStyles(worstLevel);

  const applyPlan = (plan: StoragePlanMode) => {
    if (!isAdmin) return;
    const preset = STORAGE_PLAN_PRESETS[plan];
    onUpdate(
      (prev) => ({
        ...prev,
        settings: {
          ...prev.settings,
          storagePlan: plan,
          storageDbLimitMB: plan === 'custom' ? Math.max(10, Number(customDbMB) || 500) : preset.dbLimitMB,
          storageBucketLimitMB:
            plan === 'custom' ? Math.max(10, Number(customBucketMB) || 1024) : preset.bucketLimitMB,
        },
      }),
      `Paket kapasitas penyimpanan diubah ke ${preset.label}.`
    );
  };

  return (
    <div className="space-y-4">
      <div className="bento-card p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-plum-soft)] text-[var(--accent-plum)]">
              <HardDrive className="h-5 w-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-display text-base font-bold text-[var(--text-primary)]">
                  Kapasitas Penyimpanan Aplikasi
                </h2>
                <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[10px] font-bold ${overallStyle.badge}`}>
                  {overallStyle.label}
                </span>
              </div>
              <p className="text-xs text-[var(--text-muted)] mt-0.5">
                Paket aktif: <strong className="text-[var(--text-primary)]">{STORAGE_PLAN_PRESETS[limits.plan].label}</strong>
                {' · '}
                {live
                  ? `Pengukuran nyata database & bucket privat.`
                  : 'Estimasi dari data aktif aplikasi saat ini.'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {isAdmin && isSupabaseConfigured && (
              <MagneticButton
                type="button"
                size="sm"
                variant="ghost"
                disabled={loadingLive}
                onClick={() => void fetchLiveMetrics()}
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loadingLive ? 'animate-spin' : ''}`} />
                Ukur Ulang
              </MagneticButton>
            )}
            {isAdmin && (
              <MagneticButton
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => setShowPlanConfig((v) => !v)}
              >
                {showPlanConfig ? 'Tutup Paket' : 'Atur Paket'}
              </MagneticButton>
            )}
          </div>
        </div>

        {/* Dua meter utama: Database & File Storage */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {/* Database Meter */}
          <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface-muted)]/70 p-4 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-[var(--text-primary)]">
                <Database className="h-4 w-4 text-[var(--accent-primary)]" />
                Database PostgreSQL
              </div>
              <span className="font-mono text-xs font-bold tabular-nums text-[var(--text-primary)]">
                {dbPercent.toFixed(1)}%
              </span>
            </div>
            <div className="h-2.5 w-full overflow-hidden rounded-full bg-[var(--surface-solid)] border border-[var(--border)]">
              <div
                className={`h-full rounded-full transition-all duration-500 ${dbStyle.bar}`}
                style={{width: `${Math.max(dbUsedBytes > 0 ? 1.5 : 0, dbPercent)}%`}}
              />
            </div>
            <div className="flex items-center justify-between text-[11px] font-mono text-[var(--text-muted)]">
              <span>Terpakai: {formatBytes(dbUsedBytes)}</span>
              <span>Batas: {formatBytes(limits.dbLimitBytes)}</span>
            </div>
          </div>

          {/* File Storage Meter */}
          <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface-muted)]/70 p-4 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-[var(--text-primary)]">
                <HardDrive className="h-4 w-4 text-[var(--accent-mint)]" />
                File Storage Privat
              </div>
              <span className="font-mono text-xs font-bold tabular-nums text-[var(--text-primary)]">
                {live ? `${bucketPercent.toFixed(1)}%` : '—'}
              </span>
            </div>
            <div className="h-2.5 w-full overflow-hidden rounded-full bg-[var(--surface-solid)] border border-[var(--border)]">
              <div
                className={`h-full rounded-full transition-all duration-500 ${bucketStyle.bar}`}
                style={{width: `${live ? Math.max(bucketUsedBytes > 0 ? 1.5 : 0, bucketPercent) : 0}%`}}
              />
            </div>
            <div className="flex items-center justify-between text-[11px] font-mono text-[var(--text-muted)]">
              <span>
                {live
                  ? `Terpakai: ${formatBytes(bucketUsedBytes)} (${live.bucketFileCount} file)`
                  : 'Menunggu migrasi metrik Supabase'}
              </span>
              <span>Batas: {formatBytes(limits.bucketLimitBytes)}</span>
            </div>
          </div>
        </div>

        {/* Pengaturan Paket Supabase (agar batas otomatis bertambah saat upgrade) */}
        {isAdmin && showPlanConfig && (
          <div className="rounded-2xl border border-[var(--border-strong)] bg-[var(--surface-solid)] p-4 space-y-3 animate-fade-rise">
            <div className="text-xs font-semibold text-[var(--text-primary)]">
              Pilih Paket Supabase (Batas Otomatis Menyesuaikan)
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {(['free', 'pro', 'custom'] as StoragePlanMode[]).map((planId) => {
                const p = STORAGE_PLAN_PRESETS[planId];
                const active = limits.plan === planId;
                return (
                  <button
                    key={planId}
                    type="button"
                    onClick={() => applyPlan(planId)}
                    className={`rounded-xl border p-3 text-left transition-all cursor-pointer ${
                      active
                        ? 'border-[var(--accent-primary)] bg-[var(--accent-primary-soft)]'
                        : 'border-[var(--border)] bg-[var(--surface-muted)] hover:border-[var(--border-strong)]'
                    }`}
                  >
                    <div className="text-xs font-bold text-[var(--text-primary)]">{p.label}</div>
                    <div className="text-[11px] text-[var(--text-muted)] mt-0.5">{p.subtitle}</div>
                  </button>
                );
              })}
            </div>
            {limits.plan === 'custom' && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end pt-1">
                <label className="block space-y-1 text-xs">
                  <span className="font-medium text-[var(--text-secondary)]">Batas DB (MB)</span>
                  <input
                    type="number"
                    min={10}
                    value={customDbMB}
                    onChange={(e) => setCustomDbMB(e.target.value)}
                    className="input-pill font-mono"
                  />
                </label>
                <label className="block space-y-1 text-xs">
                  <span className="font-medium text-[var(--text-secondary)]">Batas Storage (MB)</span>
                  <input
                    type="number"
                    min={10}
                    value={customBucketMB}
                    onChange={(e) => setCustomBucketMB(e.target.value)}
                    className="input-pill font-mono"
                  />
                </label>
                <MagneticButton type="button" size="sm" variant="primary" onClick={() => applyPlan('custom')}>
                  Simpan Batas Kustom
                </MagneticButton>
              </div>
            )}
          </div>
        )}

        {/* Rincian per kelompok data */}
        <div className="space-y-2">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
            Rincian Estimasi Data Aktif
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2">
            {breakdown.items.map((item) => (
              <div
                key={item.id}
                className="rounded-xl border border-[var(--border)] bg-[var(--surface-muted)]/60 p-3"
              >
                <div className="text-[10.5px] font-semibold text-[var(--text-primary)] line-clamp-1">
                  {item.label}
                </div>
                <div className="mt-1 font-mono text-sm font-bold text-[var(--accent-primary)] tabular-nums">
                  {formatBytes(item.bytes)}
                </div>
                <div className="mt-0.5 text-[10px] text-[var(--text-muted)] truncate">
                  {item.countLabel}
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="flex items-start gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)]/50 px-3 py-2 text-[11px] text-[var(--text-muted)]">
          {worstLevel === 'aman' ? (
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0 mt-0.5 text-[var(--accent-mint)]" />
          ) : (
            <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5 text-[var(--accent-amber)]" />
          )}
          <span>
            {overallStyle.note}
            {rpcMissing && isSupabaseConfigured && (
              <> Jalankan file <code className="font-mono">supabase/migration_security_and_storage.sql</code> di SQL Editor Supabase agar angka DB &amp; bucket tampil nyata secara otomatis.</>
            )}
          </span>
        </div>
      </div>

      {/* Checklist Keamanan Database Ringkas (Khusus Admin) */}
      {isAdmin && (
        <div className="bento-card p-5 space-y-3">
          <div className="flex items-center gap-2 text-[var(--accent-mint)]">
            <ShieldCheck className="h-5 w-5 shrink-0" />
            <h3 className="font-display text-sm font-bold text-[var(--text-primary)]">
              Checklist Keamanan Database
            </h3>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 text-xs">
            <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-muted)]/60 p-3 space-y-1">
              <div className="font-semibold text-[var(--text-primary)]">1. Matikan Pendaftaran Publik</div>
              <p className="text-[11px] text-[var(--text-muted)] leading-relaxed">
                Di Supabase Dashboard &rarr; Authentication &rarr; Sign In / Providers, pastikan pendaftaran bebas dimatikan agar hanya Admin yang membuat akun.
              </p>
            </div>
            <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-muted)]/60 p-3 space-y-1">
              <div className="font-semibold text-[var(--text-primary)]">2. Jaga Kunci Rahasia</div>
              <p className="text-[11px] text-[var(--text-muted)] leading-relaxed">
                Jangan pernah menaruh <code className="font-mono">service_role</code> key di GitHub atau frontend. Hanya <code className="font-mono">anon</code> key yang aman dipasang.
              </p>
            </div>
            <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-muted)]/60 p-3 space-y-1">
              <div className="font-semibold text-[var(--text-primary)]">3. Jalankan Migrasi Keamanan</div>
              <p className="text-[11px] text-[var(--text-muted)] leading-relaxed">
                Jalankan <code className="font-mono">migration_security_and_storage.sql</code> untuk mengunci RLS profil, log audit, dan bucket privat.
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
