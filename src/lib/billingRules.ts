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

export type BillDisplayStatusKey =
  | 'belum_lunas'
  | 'sebagian'
  | 'dipotong_sebagian'
  | 'tunggakan'
  | 'dibebaskan'
  | 'lunas'
  | 'batal';

export interface BillDisplayStatusInfo {
  key: BillDisplayStatusKey;
  label: string;
  isWaived: boolean;
  isPartiallyDiscounted: boolean;
  tone: 'mint' | 'amber' | 'danger' | 'plum' | 'default';
}

/**
 * Menentukan status tampilan konsisten untuk setiap tagihan:
 * - Jika concessionAmount >= latestAmount dan belum ada kas masuk -> "Dibebaskan"
 * - Jika ada potongan sebagian (> 0 namun < latestAmount) -> menandai isPartiallyDiscounted = true
 *   dan bila belum lunas/sebagian/tunggakan -> menampilkan "Dipotong Sebagian".
 */
export function getBillDisplayStatus(
  bill: Pick<Bill, 'latestAmount' | 'concessionAmount' | 'paidAmount' | 'status' | 'dueDate'>,
  todayISO?: string
): BillDisplayStatusInfo {
  if (bill.status === 'batal') {
    return {key: 'batal', label: 'Dibatalkan', isWaived: false, isPartiallyDiscounted: false, tone: 'default'};
  }
  const latest = Math.max(bill.latestAmount || 0, 0);
  const concession = Math.max(bill.concessionAmount || 0, 0);
  const paid = Math.max(bill.paidAmount || 0, 0);
  const net = Math.max(latest - concession, 0);
  const remaining = Math.max(net - paid, 0);
  const isWaived = latest > 0 && concession >= latest && paid === 0;
  const isPartiallyDiscounted = concession > 0 && !isWaived;

  if (isWaived) {
    return {key: 'dibebaskan', label: 'Dibebaskan', isWaived: true, isPartiallyDiscounted: false, tone: 'plum'};
  }
  if (remaining === 0 || bill.status === 'lunas') {
    return {key: 'lunas', label: 'Lunas', isWaived: false, isPartiallyDiscounted, tone: 'mint'};
  }
  const today = todayISO ?? new Date().toISOString().slice(0, 10);
  if (bill.dueDate < today) {
    return {key: 'tunggakan', label: 'Tunggakan', isWaived: false, isPartiallyDiscounted, tone: 'danger'};
  }
  if (bill.status === 'sebagian' || paid > 0) {
    return {key: 'sebagian', label: 'Sebagian', isWaived: false, isPartiallyDiscounted, tone: 'amber'};
  }
  if (isPartiallyDiscounted) {
    return {
      key: 'dipotong_sebagian',
      label: 'Dipotong Sebagian',
      isWaived: false,
      isPartiallyDiscounted: true,
      tone: 'plum',
    };
  }
  return {key: 'belum_lunas', label: 'Belum Lunas', isWaived: false, isPartiallyDiscounted: false, tone: 'amber'};
}

/**
 * Menghitung potongan, nominal bersih, dan status tersimpan pada baris bill
 * agar kompatibel penuh dengan constraint status DB (`belum_lunas`/`sebagian`/`lunas`).
 */
export function computeBillConcessionUpdate(
  bill: Pick<Bill, 'latestAmount' | 'paidAmount' | 'status'>,
  mode: 'bebaskan' | 'potong_sebagian',
  discountType: 'persentase' | 'nominal',
  value: number
): {concessionAmount: number; netAmount: number; nextStatus: Bill['status']; isFullWaiver: boolean} {
  const latest = Math.max(bill.latestAmount || 0, 0);
  const paid = Math.max(bill.paidAmount || 0, 0);
  if (bill.status === 'batal') {
    return {concessionAmount: 0, netAmount: 0, nextStatus: 'batal', isFullWaiver: false};
  }
  const maxAllowed = Math.max(latest - paid, 0);
  let concessionAmount = 0;
  if (mode === 'bebaskan') {
    concessionAmount = paid === 0 ? latest : maxAllowed;
  } else {
    const raw =
      discountType === 'persentase'
        ? Math.round(latest * (Math.min(Math.max(value, 0), 100) / 100))
        : Math.max(Math.round(value), 0);
    concessionAmount = Math.min(raw, maxAllowed);
  }
  const netAmount = Math.max(latest - concessionAmount, 0);
  const remaining = Math.max(netAmount - paid, 0);
  const isFullWaiver = latest > 0 && concessionAmount >= latest && paid === 0;
  const nextStatus: Bill['status'] =
    remaining === 0 ? 'lunas' : paid > 0 ? 'sebagian' : 'belum_lunas';
  return {concessionAmount, netAmount, nextStatus, isFullWaiver};
}

export function validateArrearsWaiverForm(params: {
  studentId: string;
  selectedBillCount: number;
  mode: 'bebaskan' | 'potong_sebagian';
  discountType: 'persentase' | 'nominal';
  valueRaw: string;
  notes: string;
}): SimpleValidationResult<'student' | 'bills' | 'value' | 'notes'> {
  if (!params.studentId.trim()) {
    return {valid: false, field: 'student', message: 'Pilih santri terlebih dahulu.'};
  }
  if (params.selectedBillCount <= 0) {
    return {valid: false, field: 'bills', message: 'Centang minimal satu tagihan atau tunggakan yang akan diproses.'};
  }
  if (params.mode === 'potong_sebagian') {
    const num = Number(params.valueRaw);
    if (!params.valueRaw.trim() || !Number.isFinite(num) || num <= 0) {
      return {valid: false, field: 'value', message: 'Nilai potongan wajib diisi lebih dari 0.'};
    }
    if (params.discountType === 'persentase' && num > 100) {
      return {valid: false, field: 'value', message: 'Persentase potongan maksimal 100%.'};
    }
  }
  if (!params.notes.trim()) {
    return {valid: false, field: 'notes', message: 'Alasan keringanan / pembebasan wajib diisi.'};
  }
  return {valid: true};
}

/**
 * Mengecek apakah sebuah tagihan sudah menunggak & memiliki sisa (syarat wajib Pembebasan).
 */
export function isBillOverdueForWaiver(
  bill: Pick<Bill, 'latestAmount' | 'concessionAmount' | 'paidAmount' | 'status' | 'dueDate'>,
  todayISO: string
): boolean {
  if (bill.status === 'batal' || bill.status === 'lunas') return false;
  const remaining = Math.max((bill.latestAmount || 0) - (bill.concessionAmount || 0) - (bill.paidAmount || 0), 0);
  return remaining > 0 && bill.dueDate < todayISO;
}

/**
 * Mengecek apakah sebuah tagihan berhak diberi Keringanan (bukan Pembebasan):
 * harus belum dibayar (paidAmount === 0), belum lunas/batal, dan belum menunggak (dueDate >= todayISO).
 */
export function isBillEligibleForConcession(
  bill: Pick<Bill, 'paidAmount' | 'status' | 'dueDate' | 'latestAmount' | 'concessionAmount'>,
  todayISO: string
): boolean {
  if (bill.status === 'batal' || bill.status === 'lunas') return false;
  if ((bill.paidAmount || 0) > 0) return false;
  if (bill.dueDate < todayISO) return false;
  const remaining = Math.max((bill.latestAmount || 0) - (bill.concessionAmount || 0), 0);
  return remaining > 0;
}

/**
 * Menentukan apakah sebuah aturan keringanan adalah Pembebasan tunggakan (permanen).
 */
export function isConcessionRuleWaiver(
  rule: Pick<import('../types').ConcessionRule, 'isWaiver' | 'notes'>
): boolean {
  if (rule.isWaiver) return true;
  const n = (rule.notes || '').toUpperCase();
  return n.includes('[PEMBEBASAN]') || n.includes('[POTONG SEBAGIAN]');
}

/**
 * Aturan penonaktifan Keringanan (satu arah):
 * - Pembebasan TIDAK pernah bisa dinonaktifkan.
 * - Yang sudah nonaktif TIDAK bisa diaktifkan kembali.
 * - Keringanan TIDAK bisa dinonaktifkan bila ada tagihan terkait yang sudah dibayarkan (paidAmount > 0).
 */
export function canDeactivateConcession(
  rule: Pick<import('../types').ConcessionRule, 'isActive' | 'isWaiver' | 'lockedPermanent' | 'notes'>,
  relatedBills: Array<Pick<Bill, 'paidAmount' | 'status'>>
): {allowed: boolean; reason?: string} {
  if (!rule.isActive || rule.lockedPermanent) {
    return {allowed: false, reason: 'Keringanan sudah nonaktif permanen dan tidak bisa diaktifkan kembali.'};
  }
  if (isConcessionRuleWaiver(rule)) {
    return {allowed: false, reason: 'Pembebasan tunggakan bersifat permanen dan tidak dapat dinonaktifkan.'};
  }
  const hasPaidBill = relatedBills.some((b) => b.status !== 'batal' && (b.paidAmount || 0) > 0);
  if (hasPaidBill) {
    return {
      allowed: false,
      reason: 'Tidak dapat dinonaktifkan karena sudah ada tagihan terkait yang dibayarkan.',
    };
  }
  return {allowed: true};
}

/**
 * Mengevaluasi status nonaktif otomatis untuk keringanan:
 * - Bulanan: tetap aktif bila masih ada tagihan dalam periode keringanan yang belum lunas (termasuk menunggak),
 *   menjadi 'lunas_otomatis' bila seluruh tagihan yang ditagih sudah lunas dan melewati batas akhir,
 *   atau 'masa_berakhir' bila melewati endDate tanpa tunggakan tersisa.
 * - Nonbulanan / Satuan: menjadi 'lunas_otomatis' segera setelah tagihan terkait dibayar/lunas.
 */
export function evaluateConcessionAutoDeactivation(
  rule: Pick<
    import('../types').ConcessionRule,
    'isActive' | 'isWaiver' | 'notes' | 'billCategory' | 'endDate' | 'inactiveReason'
  >,
  relatedBills: Array<Pick<Bill, 'status' | 'paidAmount' | 'latestAmount' | 'concessionAmount'>>,
  todayISO: string
): import('../types').ConcessionInactiveReason | null {
  if (!rule.isActive) return rule.inactiveReason ?? 'manual';
  if (isConcessionRuleWaiver(rule)) return null;

  const activeBills = relatedBills.filter((b) => b.status !== 'batal');
  const hasUnpaid = activeBills.some((b) => {
    const rem = Math.max((b.latestAmount || 0) - (b.concessionAmount || 0) - (b.paidAmount || 0), 0);
    return b.status !== 'lunas' && rem > 0;
  });

  if (rule.billCategory !== 'bulanan') {
    if (activeBills.length > 0 && !hasUnpaid) return 'lunas_otomatis';
    return null;
  }

  // Tagihan bulanan: selama masih ada tagihan dalam periode keringanan yang belum lunas/menunggak, tetap aktif
  if (hasUnpaid) return null;

  if (rule.endDate && todayISO > rule.endDate) {
    return activeBills.length > 0 ? 'lunas_otomatis' : 'masa_berakhir';
  }
  if (activeBills.length > 0 && rule.endDate && todayISO >= rule.endDate) {
    return 'lunas_otomatis';
  }
  return null;
}

export function getConcessionInactiveLabel(
  reason?: import('../types').ConcessionInactiveReason
): string {
  if (reason === 'masa_berakhir') return 'Masa Berakhir';
  if (reason === 'lunas_otomatis') return 'Lunas Otomatis';
  return 'Dinonaktifkan Admin';
}

/**
 * Menghitung Pembebasan / Potong Sebagian untuk tagihan menunggak berdasarkan
 * kewajiban wajib yang tersisa SETELAH keringanan & pembayaran sebelumnya.
 */
export function computeWaiverFromRemainingObligation(
  bill: Pick<Bill, 'latestAmount' | 'concessionAmount' | 'paidAmount' | 'status'>,
  mode: 'bebaskan' | 'potong_sebagian',
  discountType: 'persentase' | 'nominal',
  value: number
): {
  previousConcession: number;
  remainingBefore: number;
  deltaDiscount: number;
  concessionAmount: number;
  netAmount: number;
  remainingAfter: number;
  nextStatus: Bill['status'];
  isFullWaiver: boolean;
} {
  const latest = Math.max(bill.latestAmount || 0, 0);
  const prevCon = Math.max(bill.concessionAmount || 0, 0);
  const paid = Math.max(bill.paidAmount || 0, 0);
  if (bill.status === 'batal') {
    return {
      previousConcession: prevCon,
      remainingBefore: 0,
      deltaDiscount: 0,
      concessionAmount: prevCon,
      netAmount: 0,
      remainingAfter: 0,
      nextStatus: 'batal',
      isFullWaiver: false,
    };
  }
  const remainingBefore = Math.max(latest - prevCon - paid, 0);
  let deltaDiscount = 0;
  if (mode === 'bebaskan') {
    deltaDiscount = remainingBefore;
  } else {
    const raw =
      discountType === 'persentase'
        ? Math.round(remainingBefore * (Math.min(Math.max(value, 0), 100) / 100))
        : Math.max(Math.round(value), 0);
    deltaDiscount = Math.min(raw, remainingBefore);
  }
  const concessionAmount = Math.min(prevCon + deltaDiscount, latest - paid);
  const netAmount = Math.max(latest - concessionAmount, 0);
  const remainingAfter = Math.max(netAmount - paid, 0);
  const isFullWaiver = latest > 0 && concessionAmount >= latest && paid === 0;
  const nextStatus: Bill['status'] =
    remainingAfter === 0 ? 'lunas' : paid > 0 ? 'sebagian' : 'belum_lunas';
  return {
    previousConcession: prevCon,
    remainingBefore,
    deltaDiscount,
    concessionAmount,
    netAmount,
    remainingAfter,
    nextStatus,
    isFullWaiver,
  };
}

/**
 * Validasi pengajuan setoran berjenjang (Tunai wajib foto penyerahan; Transfer wajib bukti & referensi).
 */
export function validateHandoverSubmission(params: {
  method: 'tunai' | 'transfer';
  amountRaw: string;
  availableBalance: number;
  proofUrl: string;
  transferReference: string;
  toAccountId: string;
}): SimpleValidationResult<'amount' | 'proof' | 'reference' | 'toAccount'> {
  const amt = Number(params.amountRaw);
  if (!params.amountRaw.trim() || !Number.isFinite(amt) || amt <= 0) {
    return {valid: false, field: 'amount', message: 'Nominal setoran wajib diisi lebih dari Rp 0.'};
  }
  if (amt > params.availableBalance) {
    return {
      valid: false,
      field: 'amount',
      message: 'Nominal setoran melebihi saldo kas pengirim yang tersedia.',
    };
  }
  if (!params.toAccountId.trim()) {
    return {valid: false, field: 'toAccount', message: 'Pilih akun kas/rekening tujuan setoran.'};
  }
  if (!params.proofUrl.trim()) {
    return {
      valid: false,
      field: 'proof',
      message:
        params.method === 'transfer'
          ? 'Bukti transfer wajib diunggah sebelum mengirim setoran.'
          : 'Foto penyerahan uang tunai wajib diunggah sebagai bukti setoran.',
    };
  }
  if (params.method === 'transfer' && !params.transferReference.trim()) {
    return {
      valid: false,
      field: 'reference',
      message: 'Nomor referensi transfer / rekening tujuan wajib diisi.',
    };
  }
  return {valid: true};
}


