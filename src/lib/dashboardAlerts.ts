import type {BackupRecord} from '../types';

export type StorageAlertLevel = 'ok' | 'warning' | 'critical';

export interface StorageAlertResult {
  level: StorageAlertLevel;
  dbPercent: number;
  bucketPercent: number;
  worstPercent: number;
  message: string;
}

export interface BackupReminderResult {
  overdue: boolean;
  neverBackedUp: boolean;
  daysSinceBackup: number | null;
  latestBackupAt: string | null;
  message: string;
}

export interface DashboardSystemAlert {
  id: string;
  tone: 'warning' | 'danger';
  title: string;
  body: string;
  ctaLabel: string;
  target: 'backup_reset';
}

const DAY_MS = 24 * 60 * 60 * 1000;

export function getLatestBackupIso(backups: readonly Pick<BackupRecord, 'createdAt' | 'verified'>[]): string | null {
  let latestMs = -1;
  let latestIso: string | null = null;
  for (const b of backups) {
    if (!b.verified) continue;
    const ms = Date.parse(b.createdAt);
    if (Number.isFinite(ms) && ms > latestMs) {
      latestMs = ms;
      latestIso = b.createdAt;
    }
  }
  return latestIso;
}

export function evaluateStorageAlert(params: {
  dbUsedBytes: number;
  dbLimitBytes: number;
  bucketUsedBytes: number;
  bucketLimitBytes: number;
  warnPercent?: number;
  criticalPercent?: number;
}): StorageAlertResult {
  const warn = params.warnPercent ?? 80;
  const critical = params.criticalPercent ?? 95;
  const dbPercent =
    params.dbLimitBytes > 0 ? Math.min(100, Math.round((params.dbUsedBytes / params.dbLimitBytes) * 100)) : 0;
  const bucketPercent =
    params.bucketLimitBytes > 0
      ? Math.min(100, Math.round((params.bucketUsedBytes / params.bucketLimitBytes) * 100))
      : 0;
  const worstPercent = Math.max(dbPercent, bucketPercent);

  if (worstPercent >= critical) {
    const area = dbPercent >= bucketPercent ? 'Database' : 'Storage Foto/Bukti';
    return {
      level: 'critical',
      dbPercent,
      bucketPercent,
      worstPercent,
      message: `Kapasitas ${area} sudah mencapai ${worstPercent}%. Segera lakukan backup penuh & pertimbangkan upgrade paket Supabase atau arsip data.`,
    };
  }
  if (worstPercent >= warn) {
    const area = dbPercent >= bucketPercent ? 'Database' : 'Storage Foto/Bukti';
    return {
      level: 'warning',
      dbPercent,
      bucketPercent,
      worstPercent,
      message: `Kapasitas ${area} telah terpakai ${worstPercent}%. Disarankan segera backup data dan siapkan arsip tahun ajaran.`,
    };
  }
  return {
    level: 'ok',
    dbPercent,
    bucketPercent,
    worstPercent,
    message: 'Kapasitas penyimpanan dalam batas aman.',
  };
}

export function evaluateBackupReminder(params: {
  backups: readonly Pick<BackupRecord, 'createdAt' | 'verified'>[];
  hasAnyData: boolean;
  maxDays?: number;
  nowMs?: number;
}): BackupReminderResult {
  const maxDays = params.maxDays ?? 30;
  const nowMs = params.nowMs ?? Date.now();
  const latestBackupAt = getLatestBackupIso(params.backups);

  if (!latestBackupAt) {
    if (!params.hasAnyData) {
      return {
        overdue: false,
        neverBackedUp: false,
        daysSinceBackup: null,
        latestBackupAt: null,
        message: 'Belum ada data transaksi untuk di-backup.',
      };
    }
    return {
      overdue: true,
      neverBackedUp: true,
      daysSinceBackup: null,
      latestBackupAt: null,
      message: 'Belum ada backup JSON terverifikasi. Lakukan backup penuh pertama agar data santri & keuangan selalu aman.',
    };
  }

  const elapsedMs = Math.max(0, nowMs - Date.parse(latestBackupAt));
  const daysSinceBackup = Math.floor(elapsedMs / DAY_MS);

  if (daysSinceBackup >= maxDays) {
    return {
      overdue: true,
      neverBackedUp: false,
      daysSinceBackup,
      latestBackupAt,
      message: `Backup terverifikasi terakhir sudah ${daysSinceBackup} hari lalu (melebihi batas ${maxDays} hari). Segera unduh backup terbaru.`,
    };
  }

  return {
    overdue: false,
    neverBackedUp: false,
    daysSinceBackup,
    latestBackupAt,
    message: `Backup terakhir ${daysSinceBackup} hari lalu.`,
  };
}

export function buildDashboardSystemAlerts(params: {
  storage: StorageAlertResult;
  backup: BackupReminderResult;
}): DashboardSystemAlert[] {
  const alerts: DashboardSystemAlert[] = [];

  if (params.storage.level === 'critical') {
    alerts.push({
      id: 'alert-storage-critical',
      tone: 'danger',
      title: `Penyimpanan Hampir Penuh (${params.storage.worstPercent}%)`,
      body: params.storage.message,
      ctaLabel: 'Cek Penyimpanan',
      target: 'backup_reset',
    });
  } else if (params.storage.level === 'warning') {
    alerts.push({
      id: 'alert-storage-warning',
      tone: 'warning',
      title: `Penyimpanan Melewati ${params.storage.worstPercent}%`,
      body: params.storage.message,
      ctaLabel: 'Cek Penyimpanan',
      target: 'backup_reset',
    });
  }

  if (params.backup.overdue) {
    alerts.push({
      id: params.backup.neverBackedUp ? 'alert-backup-never' : 'alert-backup-overdue',
      tone: 'warning',
      title: params.backup.neverBackedUp
        ? 'Belum Pernah Backup Data'
        : `Pengingat Backup (${params.backup.daysSinceBackup} Hari)`,
      body: params.backup.message,
      ctaLabel: 'Backup Sekarang',
      target: 'backup_reset',
    });
  }

  return alerts;
}
