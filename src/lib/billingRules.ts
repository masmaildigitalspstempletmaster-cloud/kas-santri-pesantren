import type {Bill, BillCatalogItem, MonthlyBillingRule} from '../types';

export interface SimpleValidationResult<F extends string = string> {
  valid: boolean;
  field?: F;
  message?: string;
}

/**
 * Validasi formulir Tambah Tagihan Satuan:
 * - Semua kolom wajib diisi kecuali catatan (opsional).
 * - Tanggal jatuh tempo HARUS setelah tanggal pembuatan (strictly greater).
 */
export function validateManualBillForm(params: {
  studentId: string;
  title: string;
  amount: string;
  createdDate: string;
  dueDate: string;
}): SimpleValidationResult<'student' | 'title' | 'amount' | 'createdDate' | 'dueDate'> {
  if (!params.studentId.trim()) {
    return {valid: false, field: 'student', message: 'Pilih santri aktif terlebih dahulu.'};
  }
  if (!params.title.trim()) {
    return {valid: false, field: 'title', message: 'Nama tagihan satuan wajib diisi.'};
  }
  const amt = Number(params.amount);
  if (!params.amount.trim() || !Number.isFinite(amt) || amt <= 0) {
    return {valid: false, field: 'amount', message: 'Nominal tagihan satuan wajib diisi lebih dari Rp 0.'};
  }
  if (!params.createdDate.trim()) {
    return {valid: false, field: 'createdDate', message: 'Tanggal pembuatan tagihan satuan wajib diisi.'};
  }
  if (!params.dueDate.trim()) {
    return {valid: false, field: 'dueDate', message: 'Tanggal jatuh tempo wajib diisi.'};
  }
  if (params.dueDate <= params.createdDate) {
    return {
      valid: false,
      field: 'dueDate',
      message: 'Tanggal jatuh tempo harus setelah tanggal pembuatan tagihan satuan.',
    };
  }
  return {valid: true};
}

/**
 * Validasi tanggal jatuh tempo saat menerbitkan Tagihan Nonbulanan:
 * Jatuh tempo harus sama atau setelah tanggal dibuatnya katalog Nonbulanan.
 */
export function validateNonMonthlyPublishDueDate(params: {
  dueDate: string;
  catalogCreatedDate?: string;
}): SimpleValidationResult<'dueDate'> {
  const due = params.dueDate.trim();
  if (!due) {
    return {valid: false, field: 'dueDate', message: 'Tanggal jatuh tempo wajib diisi.'};
  }
  const created = (params.catalogCreatedDate ?? '').trim();
  if (created && due < created) {
    return {
      valid: false,
      field: 'dueDate',
      message: `Tanggal jatuh tempo (${due}) harus sama atau setelah tanggal dibuat katalog (${created}).`,
    };
  }
  return {valid: true};
}

/**
 * Validasi formulir aktivasi otomatisasi aturan tagihan bulanan dari tombol ON/OFF.
 */
export function validateMonthlyAutoSetupForm(params: {
  autoCreatedDate: string;
  ruleCreatedDate?: string;
  ruleStartDate: string;
  dueDay: number;
  autoPublishDay: string;
  autoPublishUntilMonth: string;
  confirmed: boolean;
}): SimpleValidationResult<'autoCreatedDate' | 'autoPublishDay' | 'autoPublishUntilMonth' | 'confirmed'> {
  const baseMinDate = (params.ruleCreatedDate || params.ruleStartDate || '').trim();
  if (!params.autoCreatedDate.trim()) {
    return {valid: false, field: 'autoCreatedDate', message: 'Tanggal dibuat otomatisasi wajib diisi.'};
  }
  if (baseMinDate && params.autoCreatedDate < baseMinDate) {
    return {
      valid: false,
      field: 'autoCreatedDate',
      message: `Tanggal dibuat otomatisasi harus sama atau setelah tanggal aturan dibuat (${baseMinDate}).`,
    };
  }
  const dayNum = Number(params.autoPublishDay);
  if (!params.autoPublishDay.trim() || !Number.isInteger(dayNum) || dayNum < 1 || dayNum > 28) {
    return {valid: false, field: 'autoPublishDay', message: 'Tanggal terbit otomatis harus antara 1 sampai 28.'};
  }
  if (dayNum >= params.dueDay) {
    return {
      valid: false,
      field: 'autoPublishDay',
      message: `Tanggal terbit otomatis (${dayNum}) harus sebelum tanggal jatuh tempo (${params.dueDay}).`,
    };
  }
  if (!params.autoPublishUntilMonth.trim()) {
    return {valid: false, field: 'autoPublishUntilMonth', message: 'Bulan berakhir otomatisasi wajib diisi.'};
  }
  if (!params.confirmed) {
    return {
      valid: false,
      field: 'confirmed',
      message: 'Centang konfirmasi bahwa Anda telah membaca dan memahami ketentuan otomatisasi.',
    };
  }
  return {valid: true};
}

/**
 * Validasi formulir aktivasi otomatisasi katalog Nonbulanan dari tombol ON/OFF.
 */
export function validateCatalogAutoSetupForm(params: {
  autoCreatedDate: string;
  catalogCreatedDate?: string;
  autoPublishDate: string;
  dueDate: string;
  targetAll: boolean;
  classCount: number;
  roomCount: number;
  confirmed: boolean;
}): SimpleValidationResult<'autoCreatedDate' | 'autoPublishDate' | 'dueDate' | 'target' | 'confirmed'> {
  const baseCreated = (params.catalogCreatedDate ?? '').trim();
  if (!params.autoCreatedDate.trim()) {
    return {valid: false, field: 'autoCreatedDate', message: 'Tanggal dibuat otomatisasi wajib diisi.'};
  }
  if (baseCreated && params.autoCreatedDate < baseCreated) {
    return {
      valid: false,
      field: 'autoCreatedDate',
      message: `Tanggal dibuat otomatisasi harus sama atau setelah tanggal dibuat katalog (${baseCreated}).`,
    };
  }
  if (!params.autoPublishDate.trim()) {
    return {valid: false, field: 'autoPublishDate', message: 'Tanggal terbit otomatis wajib diisi.'};
  }
  if (baseCreated && params.autoPublishDate < baseCreated) {
    return {
      valid: false,
      field: 'autoPublishDate',
      message: `Tanggal terbit otomatis harus sama atau setelah tanggal dibuat katalog (${baseCreated}).`,
    };
  }
  if (params.autoPublishDate < params.autoCreatedDate) {
    return {
      valid: false,
      field: 'autoPublishDate',
      message: 'Tanggal terbit otomatis harus sama atau setelah tanggal dibuat otomatisasi.',
    };
  }
  if (!params.dueDate.trim()) {
    return {valid: false, field: 'dueDate', message: 'Tanggal jatuh tempo wajib diisi.'};
  }
  if (baseCreated && params.dueDate < baseCreated) {
    return {
      valid: false,
      field: 'dueDate',
      message: `Tanggal jatuh tempo harus sama atau setelah tanggal dibuat katalog (${baseCreated}).`,
    };
  }
  if (params.dueDate < params.autoPublishDate) {
    return {
      valid: false,
      field: 'dueDate',
      message: 'Tanggal jatuh tempo harus sama atau setelah tanggal terbit otomatis.',
    };
  }
  if (!params.targetAll && params.classCount === 0 && params.roomCount === 0) {
    return {
      valid: false,
      field: 'target',
      message: 'Pilih minimal satu Kelas atau Kamar, atau centang Targetkan seluruh santri aktif.',
    };
  }
  if (!params.confirmed) {
    return {
      valid: false,
      field: 'confirmed',
      message: 'Centang konfirmasi ketentuan otomatisasi terlebih dahulu.',
    };
  }
  return {valid: true};
}

/**
 * Validasi formulir Ubah Nominal (Bulanan & Nonbulanan):
 * - Tanggal perubahan nominal WAJIB hari ini.
 * - Nominal baru > 0 dan harus berbeda dari nominal saat ini.
 * - Catatan wajib diisi.
 * - Wajib centang konfirmasi.
 */
export function validateNominalChangeForm(params: {
  selectedId: string;
  changeDate: string;
  todayISO: string;
  currentAmount: number;
  newAmountRaw: string;
  notes: string;
  confirmed: boolean;
  label: string;
}): SimpleValidationResult<'target' | 'changeDate' | 'newAmount' | 'notes' | 'confirmed'> {
  if (!params.selectedId.trim()) {
    return {valid: false, field: 'target', message: `Pilih ${params.label} yang aktif terlebih dahulu.`};
  }
  if (!params.changeDate.trim()) {
    return {valid: false, field: 'changeDate', message: 'Tanggal perubahan nominal wajib diisi.'};
  }
  if (params.changeDate !== params.todayISO) {
    return {
      valid: false,
      field: 'changeDate',
      message: `Tanggal perubahan nominal harus hari ini (${params.todayISO}).`,
    };
  }
  const num = Number(params.newAmountRaw);
  if (!params.newAmountRaw.trim() || !Number.isFinite(num) || num <= 0) {
    return {valid: false, field: 'newAmount', message: 'Nominal baru wajib diisi lebih dari Rp 0.'};
  }
  if (num === params.currentAmount) {
    return {
      valid: false,
      field: 'newAmount',
      message: 'Nominal baru harus lebih tinggi atau lebih rendah dari nominal saat ini.',
    };
  }
  if (!params.notes.trim()) {
    return {valid: false, field: 'notes', message: 'Kolom Catatan alasan perubahan wajib diisi.'};
  }
  if (!params.confirmed) {
    return {
      valid: false,
      field: 'confirmed',
      message: 'Centang konfirmasi ketentuan perubahan nominal terlebih dahulu.',
    };
  }
  return {valid: true};
}

/**
 * Aturan Halaman Keringanan (B):
 * Hanya tagihan yang SUDAH diterbitkan (memiliki baris bill non-batal) ATAU
 * SUDAH diaktifkan otomatisasinya yang berhak muncul sebagai pilihan keringanan.
 */
export function isMonthlyRulePublishedOrAutomated(
  rule: Pick<MonthlyBillingRule, 'id' | 'autoPublish'>,
  bills: Array<Pick<Bill, 'category' | 'monthlyRuleId' | 'status' | 'studentId'>>,
  studentId?: string
): boolean {
  if (rule.autoPublish) return true;
  return bills.some(
    (b) =>
      b.category === 'bulanan' &&
      b.monthlyRuleId === rule.id &&
      b.status !== 'batal' &&
      (!studentId || b.studentId === studentId)
  );
}

export function isCatalogPublishedOrAutomated(
  catalog: Pick<BillCatalogItem, 'id' | 'autoPublish'>,
  bills: Array<Pick<Bill, 'category' | 'catalogId' | 'status' | 'studentId'>>,
  studentId?: string
): boolean {
  if (catalog.autoPublish) return true;
  return bills.some(
    (b) =>
      b.category === 'nonbulanan' &&
      b.catalogId === catalog.id &&
      b.status !== 'batal' &&
      (!studentId || b.studentId === studentId)
  );
}
