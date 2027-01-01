import type {AppStateSnapshot, ImageFocusPosition, InstitutionSettings, StoragePlanMode} from '../types';

export interface StoragePlanPreset {
  id: StoragePlanMode;
  label: string;
  subtitle: string;
  dbLimitMB: number;
  bucketLimitMB: number;
}

export const STORAGE_PLAN_PRESETS: Record<StoragePlanMode, StoragePlanPreset> = {
  free: {
    id: 'free',
    label: 'Supabase Free',
    subtitle: '500 MB DB · 1 GB File Storage',
    dbLimitMB: 500,
    bucketLimitMB: 1024,
  },
  pro: {
    id: 'pro',
    label: 'Supabase Pro',
    subtitle: '8 GB DB · 100 GB File Storage',
    dbLimitMB: 8192,
    bucketLimitMB: 102400,
  },
  custom: {
    id: 'custom',
    label: 'Kustom',
    subtitle: 'Atur batas DB & Storage sendiri',
    dbLimitMB: 500,
    bucketLimitMB: 1024,
  },
};

export interface StorageLimits {
  plan: StoragePlanMode;
  dbLimitBytes: number;
  bucketLimitBytes: number;
  dbLimitMB: number;
  bucketLimitMB: number;
}

export function resolveStorageLimits(
  settings: Pick<InstitutionSettings, 'storagePlan' | 'storageDbLimitMB' | 'storageBucketLimitMB'>
): StorageLimits {
  const plan: StoragePlanMode =
    settings.storagePlan === 'pro' || settings.storagePlan === 'custom' ? settings.storagePlan : 'free';
  const preset = STORAGE_PLAN_PRESETS[plan];
  const dbLimitMB =
    plan === 'custom' && typeof settings.storageDbLimitMB === 'number' && Number.isFinite(settings.storageDbLimitMB)
      ? Math.max(10, Math.round(settings.storageDbLimitMB))
      : preset.dbLimitMB;
  const bucketLimitMB =
    plan === 'custom' &&
    typeof settings.storageBucketLimitMB === 'number' &&
    Number.isFinite(settings.storageBucketLimitMB)
      ? Math.max(10, Math.round(settings.storageBucketLimitMB))
      : preset.bucketLimitMB;

  return {
    plan,
    dbLimitMB,
    bucketLimitMB,
    dbLimitBytes: dbLimitMB * 1024 * 1024,
    bucketLimitBytes: bucketLimitMB * 1024 * 1024,
  };
}

export type StorageUsageLevel = 'aman' | 'waspada' | 'penuh';

export function computeUsagePercent(usedBytes: number, limitBytes: number): number {
  if (!Number.isFinite(usedBytes) || usedBytes <= 0) return 0;
  if (!Number.isFinite(limitBytes) || limitBytes <= 0) return 100;
  return Math.min(100, (usedBytes / limitBytes) * 100);
}

export function computeUsageLevel(percent: number): StorageUsageLevel {
  if (percent >= 85) return 'penuh';
  if (percent >= 70) return 'waspada';
  return 'aman';
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let val = bytes;
  let unitIdx = 0;
  while (val >= 1024 && unitIdx < units.length - 1) {
    val /= 1024;
    unitIdx += 1;
  }
  const decimals = unitIdx === 0 ? 0 : val >= 100 ? 0 : val >= 10 ? 1 : 2;
  return `${val.toFixed(decimals)} ${units[unitIdx]}`;
}

export interface StorageBreakdownItem {
  id: string;
  label: string;
  bytes: number;
  countLabel: string;
}

function approxJsonBytes(value: unknown): number {
  try {
    const json = JSON.stringify(value);
    if (!json) return 0;
    return typeof TextEncoder !== 'undefined' ? new TextEncoder().encode(json).length : json.length;
  } catch {
    return 0;
  }
}

export function estimateSnapshotBreakdown(state: AppStateSnapshot): {
  totalBytes: number;
  items: StorageBreakdownItem[];
} {
  const items: StorageBreakdownItem[] = [
    {
      id: 'santri',
      label: 'Santri, Kelas, Kamar & Tahun Ajaran',
      bytes:
        approxJsonBytes(state.students) +
        approxJsonBytes(state.classes) +
        approxJsonBytes(state.rooms) +
        approxJsonBytes(state.academicYears),
      countLabel: `${state.students.length} santri · ${state.classes.length} kelas · ${state.rooms.length} kamar`,
    },
    {
      id: 'tagihan',
      label: 'Tagihan, Aturan & Keringanan',
      bytes:
        approxJsonBytes(state.bills) +
        approxJsonBytes(state.monthlyRules) +
        approxJsonBytes(state.catalog) +
        approxJsonBytes(state.nominalChanges) +
        approxJsonBytes(state.concessions),
      countLabel: `${state.bills.length} tagihan · ${state.concessions.length} keringanan`,
    },
    {
      id: 'pembayaran',
      label: 'Pembayaran, Deposit & Kas',
      bytes:
        approxJsonBytes(state.payments) +
        approxJsonBytes(state.cancellations) +
        approxJsonBytes(state.depositLedger) +
        approxJsonBytes(state.cashAccounts) +
        approxJsonBytes(state.otherIncome) +
        approxJsonBytes(state.expenses) +
        approxJsonBytes(state.reconciliations) +
        approxJsonBytes(state.handovers),
      countLabel: `${state.payments.length} pembayaran · ${state.expenses.length} pengeluaran`,
    },
    {
      id: 'audit',
      label: 'Riwayat Audit & Notifikasi',
      bytes: approxJsonBytes(state.auditLogs) + approxJsonBytes(state.notifications),
      countLabel: `${state.auditLogs.length} log audit · ${state.notifications.length} notif`,
    },
    {
      id: 'arsip',
      label: 'Backup, Arsip & Pengaturan',
      bytes:
        approxJsonBytes(state.backups) +
        approxJsonBytes(state.resetRequests) +
        approxJsonBytes(state.archives) +
        approxJsonBytes(state.settings) +
        approxJsonBytes(state.quotes),
      countLabel: `${state.backups.length} backup · ${state.archives.length} arsip`,
    },
  ];
  const totalBytes = items.reduce((sum, item) => sum + item.bytes, 0);
  return {totalBytes, items};
}

export function getImageObjectPositionClass(position?: ImageFocusPosition): string {
  if (position === 'top') return 'object-top';
  if (position === 'bottom') return 'object-bottom';
  return 'object-center';
}

export function getImageObjectPositionLabel(position?: ImageFocusPosition): string {
  if (position === 'top') return 'Atas';
  if (position === 'bottom') return 'Bawah';
  return 'Tengah';
}
