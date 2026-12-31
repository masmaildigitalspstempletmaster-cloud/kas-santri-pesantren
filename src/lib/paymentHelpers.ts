import type {BillStatus, CashAccount, PaymentAllocation, PaymentMethod, UserProfile, UserRole} from '../types';

export interface RpcPaymentAllocationInput {
  bill_id: string;
  amount_cash: number;
  amount_deposit: number;
}

export const DEFAULT_APP_BRAND = 'PembayaranSantriDigital';

export interface RpcEstimatedBillInput {
  temp_id: string;
  monthly_rule_id: string;
  title: string;
  period_month: string;
  amount: number;
  due_date: string;
  is_estimate?: boolean;
  concession_amount?: number;
}

export interface RpcPaymentPayload {
  p_student_id: string;
  p_method: PaymentMethod;
  p_allocations: RpcPaymentAllocationInput[];
  p_idempotency_key: string;
  p_transfer_confirmed: boolean;
  p_transfer_reference: string | null;
  p_cash_account_id: string | null;
  p_notes: string | null;
  p_transfer_proof_url: string | null;
  p_estimated_bills: RpcEstimatedBillInput[];
}

/**
 * Menormalkan nama brand aplikasi agar judul putih di header/sidebar selalu seragam
 * (`PembayaranSantriDigital`) meskipun database lama masih menyimpan "KasSantri".
 */
export function resolveAppBrandName(raw?: string | null): string {
  const val = (raw ?? '').trim();
  if (!val) return DEFAULT_APP_BRAND;
  const lower = val.toLowerCase();
  if (lower === 'kassantri' || lower === 'sistem pembayaran santri' || lower === 'pembayaran santri digital') {
    return DEFAULT_APP_BRAND;
  }
  return val;
}

/**
 * Memilih akun kas tujuan untuk pembayaran sesuai aturan:
 * - Deposit penuh (cashDue === 0): tidak menyentuh akun kas (`null`).
 * - Transfer: wajib ke `bank_pesantren` (tidak pernah ke kas tunai petugas/admin).
 * - Tunai: utamakan kas tunai milik pengguna aktif (`ownerUserId === userId`),
 *   lalu fallback ke `tunai_admin` jika tersedia.
 */
export function selectTargetCashAccountId(
  cashAccounts: CashAccount[],
  method: PaymentMethod,
  cashDue: number,
  userId: string
): string | null {
  if (cashDue <= 0 || method === 'deposit') return null;
  if (method === 'transfer') {
    const bank = cashAccounts.find((a) => a.bucketType === 'bank_pesantren');
    return bank?.id ?? null;
  }
  const ownCash = cashAccounts.find(
    (a) => a.ownerUserId === userId && (a.bucketType === 'tunai_petugas' || a.bucketType === 'tunai_admin')
  );
  if (ownCash) return ownCash.id;
  const adminCash = cashAccounts.find((a) => a.bucketType === 'tunai_admin');
  return adminCash?.id ?? null;
}

/**
 * Membangun payload parameter RPC `public.rpc_record_payment` secara konsisten.
 */
export function buildRpcPaymentPayload(params: {
  studentId: string;
  method: PaymentMethod;
  allocations: PaymentAllocation[];
  cashDue: number;
  idempotencyKey: string;
  transferConfirmed: boolean;
  transferReference?: string;
  transferProofUrl?: string | null;
  estimatedBills?: RpcEstimatedBillInput[];
  cashAccountId: string | null;
  notes?: string;
}): RpcPaymentPayload {
  const resolvedMethod: PaymentMethod = params.cashDue <= 0 ? 'deposit' : params.method;
  const validAllocations: RpcPaymentAllocationInput[] = params.allocations
    .filter((a) => a.amountCash + a.amountDeposit > 0)
    .map((a) => ({
      bill_id: a.billId,
      amount_cash: Math.max(0, Number(a.amountCash || 0)),
      amount_deposit: Math.max(0, Number(a.amountDeposit || 0)),
    }));

  return {
    p_student_id: params.studentId,
    p_method: resolvedMethod,
    p_allocations: validAllocations,
    p_idempotency_key: params.idempotencyKey,
    p_transfer_confirmed: resolvedMethod === 'transfer' ? Boolean(params.transferConfirmed) : false,
    p_transfer_reference: resolvedMethod === 'transfer' ? params.transferReference?.trim() || null : null,
    p_cash_account_id: resolvedMethod === 'deposit' ? null : params.cashAccountId,
    p_notes: params.notes?.trim() || null,
    p_transfer_proof_url: resolvedMethod === 'transfer' ? params.transferProofUrl?.trim() || null : null,
    p_estimated_bills: params.estimatedBills ?? [],
  };
}

export interface PaymentValidationResult {
  valid: boolean;
  field?: 'student' | 'allocation' | 'transfer_confirm';
  message?: string;
}

/**
 * Memvalidasi kesiapan transaksi sebelum dikirim saat tombol Simpan & Terbitkan Bukti ditekan.
 */
export function validatePaymentSubmission(params: {
  hasStudent: boolean;
  totalAllocated: number;
  method: PaymentMethod;
  cashDue: number;
  transferConfirmed: boolean;
}): PaymentValidationResult {
  if (!params.hasStudent) {
    return {
      valid: false,
      field: 'student',
      message: 'Pilih santri terlebih dahulu sebelum mencatat pembayaran.',
    };
  }
  if (params.totalAllocated <= 0) {
    return {
      valid: false,
      field: 'allocation',
      message: 'Isi minimal satu kolom alokasi tagihan terlebih dahulu sebelum menyimpan pembayaran.',
    };
  }
  if (params.method === 'transfer' && params.cashDue > 0 && !params.transferConfirmed) {
    return {
      valid: false,
      field: 'transfer_confirm',
      message: 'Centang konfirmasi dana transfer sudah masuk ke rekening sebelum menerbitkan bukti.',
    };
  }
  return {valid: true};
}

export const PRA_TERBIT_DISCLAIMER =
  'Catatan Penting (Tagihan Belum Diterbitkan Admin): Nominal ini bersifat estimasi sementara berdasarkan tarif aturan bulanan saat ini. Apabila Admin menetapkan nominal berbeda saat penerbitan resmi, nominal dapat berubah naik atau turun. Kelebihan bayar akan otomatis masuk ke saldo Deposit santri, sedangkan kekurangan bayar akan tercatat sebagai sisa kewajiban.';

/**
 * Menghitung status tagihan setelah pembayaran.
 */
export function computeBillStatusAfterPayment(netAmount: number, nextPaidAmount: number, currentStatus: BillStatus): BillStatus {
  if (currentStatus === 'batal') return 'batal';
  if (nextPaidAmount >= netAmount && netAmount >= 0) return 'lunas';
  if (nextPaidAmount > 0) return 'sebagian';
  return 'belum_lunas';
}

/**
 * Mencegah race condition / refresh token background menghapus profil aktif di layar.
 * Saat pengguna SUDAH masuk dengan UID yang sama, respons kosong/error sementara tidak
 * boleh langsung menjatuhkan layar ke "Profil Akun Belum Terdaftar".
 */
export function shouldKeepExistingProfileOnBackgroundError(
  existingProfile: UserProfile | null,
  requestedUid: string,
  isBackgroundRefresh: boolean
): boolean {
  return Boolean(isBackgroundRefresh && existingProfile && existingProfile.id === requestedUid);
}

/**
 * Menentukan apakah peran tertentu boleh melakukan upsert langsung ke tabel administratif.
 * Petugas hanya boleh menulis lewat RPC atomik (`rpc_record_payment`) atau tabel miliknya
 * (`payment_cancellation_requests`, `cash_reconciliations`, `handover_deposits`, dll).
 */
export function canSyncAdminTableDirectly(role: UserRole): boolean {
  return role === 'admin';
}

/**
 * Membuat cuplikan SQL aman untuk mendaftarkan UID Auth yang belum punya baris di `public.user_profiles`.
 */
export function buildRegisterProfileSql(userId: string, email: string, role: UserRole = 'petugas'): string {
  const safeUid = userId.replace(/'/g, "''").trim();
  const safeEmail = email.replace(/'/g, "''").trim().toLowerCase();
  const rawUser = safeEmail.split('@')[0] || 'pengguna';
  const safeUsername = rawUser.replace(/[^a-z0-9._-]/g, '') || 'pengguna';
  const safeName = safeUsername
    .split(/[._-]+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ') || 'Pengguna';

  return `INSERT INTO public.user_profiles (
  id, username, full_name, email, role, is_first_admin, must_change_password, is_active
) VALUES (
  '${safeUid}',
  '${safeUsername}',
  '${safeName}',
  '${safeEmail}',
  '${role}',
  false,
  false,
  true
)
ON CONFLICT (id) DO UPDATE SET
  is_active = true,
  email = EXCLUDED.email;`;
}

export const TAB_PROFILE_CACHE_KEY = 'kassantri_tab_profile_cache';

export interface SimpleStorageLike {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
  removeItem: (key: string) => void;
}

/**
 * Membaca profil terverifikasi terakhir untuk UID tertentu pada tab ini (sessionStorage).
 * Otorisasi sesungguhnya tetap ditegakkan oleh RLS & JWT di PostgreSQL; cache ini
 * hanya mencegah layar "Profil Akun Belum Terdaftar" berkedip saat berpindah tab di Chrome HP.
 */
export function readCachedTabProfile(storage: SimpleStorageLike | null, expectedUid: string): UserProfile | null {
  if (!storage || !expectedUid) return null;
  try {
    const raw = storage.getItem(TAB_PROFILE_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<UserProfile> | null;
    if (
      parsed &&
      parsed.id === expectedUid &&
      parsed.isActive === true &&
      (parsed.role === 'admin' || parsed.role === 'pimpinan' || parsed.role === 'petugas')
    ) {
      const restored: UserProfile = {
        id: parsed.id,
        username: String(parsed.username || ''),
        fullName: String(parsed.fullName || ''),
        email: String(parsed.email || ''),
        role: parsed.role,
        mustChangePassword: Boolean(parsed.mustChangePassword),
        isActive: true,
      };
      if (parsed.phone) {
        restored.phone = String(parsed.phone);
      }
      if (typeof parsed.isFirstAdmin === 'boolean') {
        restored.isFirstAdmin = parsed.isFirstAdmin;
      }
      return restored;
    }
    return null;
  } catch {
    return null;
  }
}

export function writeCachedTabProfile(storage: SimpleStorageLike | null, profile: UserProfile | null): void {
  if (!storage) return;
  try {
    if (!profile) {
      storage.removeItem(TAB_PROFILE_CACHE_KEY);
    } else {
      storage.setItem(TAB_PROFILE_CACHE_KEY, JSON.stringify(profile));
    }
  } catch {
    // ignore storage errors
  }
}

/**
 * Memeriksa apakah token JWT sesi hampir kedaluwarsa (default buffer 60 detik).
 * Jika ya, aplikasi wajib memanggil `refreshSession()` sebelum membaca `user_profiles`
 * agar PostgreSQL tidak mengevaluasi `auth.uid()` sebagai NULL.
 */
export function isSessionNearExpiry(expiresAtSec?: number | null, nowMs = Date.now(), bufferSec = 60): boolean {
  if (!expiresAtSec || !Number.isFinite(expiresAtSec)) return false;
  return expiresAtSec * 1000 <= nowMs + bufferSec * 1000;
}

/**
 * Mencegah panggilan `loadUserProfile` duplikat untuk UID yang sedang diproses bersamaan
 * (mis. bentrok antara `initSession` dan `onAuthStateChange`).
 */
export function shouldSkipDuplicateProfileFetch(inFlightUid: string | null, requestedUid: string, force: boolean): boolean {
  return !force && Boolean(inFlightUid && inFlightUid === requestedUid);
}

/* ==========================================================================
   TAHUN AJARAN OPSIONAL, JENIS TAGIHAN & KERINGANAN HELPERS
   ========================================================================== */

export function getLocalTodayISO(now = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function canActivateAcademicYear(endDate: string, todayISO = getLocalTodayISO()): boolean {
  if (!endDate) return false;
  return endDate >= todayISO;
}

export function isAcademicYearExpired(
  year: {isActive: boolean; endDate: string},
  todayISO = getLocalTodayISO()
): boolean {
  return Boolean(year.isActive && year.endDate && year.endDate < todayISO);
}

export interface AcademicYearValidationResult {
  valid: boolean;
  field?: 'name' | 'startDate' | 'endDate';
  message?: string;
}

/**
 * Memvalidasi pembuatan periode Tahun Ajaran baru:
 * - Nama, tanggal mulai, dan tanggal selesai wajib diisi.
 * - Tanggal selesai harus lebih besar dari tanggal mulai.
 * - Nama periode tidak boleh duplikat (case-insensitive); tanggal yang sama/dobel DIPERBOLEHKAN.
 */
export function validateNewAcademicYear(params: {
  name: string;
  startDate: string;
  endDate: string;
  existingNames: string[];
}): AcademicYearValidationResult {
  const trimmedName = params.name.trim();
  if (!trimmedName) {
    return {valid: false, field: 'name', message: 'Nama periode wajib diisi terlebih dahulu.'};
  }
  if (!params.startDate) {
    return {valid: false, field: 'startDate', message: 'Tanggal mulai periode wajib diisi.'};
  }
  if (!params.endDate) {
    return {valid: false, field: 'endDate', message: 'Tanggal selesai periode wajib diisi.'};
  }
  if (params.endDate <= params.startDate) {
    return {valid: false, field: 'endDate', message: 'Tanggal selesai harus setelah tanggal mulai periode.'};
  }
  const normalized = trimmedName.toLowerCase();
  if (params.existingNames.some((n) => n.trim().toLowerCase() === normalized)) {
    return {
      valid: false,
      field: 'name',
      message: `Nama periode "${trimmedName}" sudah ada. Gunakan nama periode yang berbeda.`,
    };
  }
  return {valid: true};
}

export type BillKindFilter = 'all' | 'bulanan' | 'nonbulanan' | 'satuan';

/**
 * Klasifikasi jenis tagihan yang aman tanpa mengubah enum database `bill_category`:
 * - `bulanan`: tagihan rutin bulanan (`category === 'bulanan'`)
 * - `satuan`: tagihan satuan manual per santri (`category === 'nonbulanan'` tanpa `catalogId`)
 * - `nonbulanan`: tagihan nonbulanan dari katalog/penugasan (`category === 'nonbulanan'` dengan `catalogId`)
 */
export function classifyBillKind(bill: {category: 'bulanan' | 'nonbulanan'; catalogId?: string}): Exclude<BillKindFilter, 'all'> {
  if (bill.category === 'bulanan') return 'bulanan';
  return bill.catalogId ? 'nonbulanan' : 'satuan';
}

export interface ConcessionValidationResult {
  valid: boolean;
  field?: 'student' | 'target' | 'type' | 'value' | 'startDate' | 'endDate' | 'notes';
  message?: string;
}

export function validateConcessionForm(params: {
  studentId: string;
  targetKey: string;
  concessionType: '' | 'nominal' | 'persentase';
  value: string;
  startDate: string;
  endDate: string;
  notes: string;
  todayISO?: string;
}): ConcessionValidationResult {
  const today = params.todayISO ?? getLocalTodayISO();
  if (!params.studentId) {
    return {valid: false, field: 'student', message: 'Pilih santri terlebih dahulu.'};
  }
  if (!params.targetKey) {
    return {valid: false, field: 'target', message: 'Pilih jenis tagihan yang mendapat keringanan.'};
  }
  if (!params.concessionType) {
    return {valid: false, field: 'type', message: 'Pilih jenis potongan (Persentase atau Nominal Tetap).'};
  }
  const numVal = Number(params.value);
  if (!params.value.trim() || !Number.isFinite(numVal) || numVal <= 0) {
    return {valid: false, field: 'value', message: 'Isi nilai potongan lebih dari 0.'};
  }
  if (params.concessionType === 'persentase' && numVal > 100) {
    return {valid: false, field: 'value', message: 'Nilai persentase tidak boleh melebihi 100%.'};
  }
  if (!params.startDate) {
    return {valid: false, field: 'startDate', message: 'Tanggal mulai berlaku keringanan wajib diisi.'};
  }
  if (params.startDate < today) {
    return {
      valid: false,
      field: 'startDate',
      message: 'Tanggal mulai keringanan harus hari ini atau tanggal di masa yang akan datang.',
    };
  }
  if (params.endDate && params.endDate < params.startDate) {
    return {
      valid: false,
      field: 'endDate',
      message: 'Batas akhir keringanan tidak boleh sebelum tanggal mulai berlaku.',
    };
  }
  if (!params.notes.trim()) {
    return {valid: false, field: 'notes', message: 'Kolom keterangan wajib diisi.'};
  }
  return {valid: true};
}

/**
 * Mengecek apakah sebuah keringanan berlaku untuk suatu tagihan:
 * - Untuk tagihan bulanan: berlaku mulai bulan pertama dari `startDate` (`YYYY-MM`)
 *   walaupun belum lengkap 1 bulan, hingga bulan dari `endDate` (jika diisi).
 */
export function doesConcessionApplyToPeriod(params: {
  startDate: string;
  endDate?: string;
  periodMonth?: string;
}): boolean {
  if (!params.periodMonth) return true;
  const startMonth = params.startDate.slice(0, 7);
  if (params.periodMonth < startMonth) return false;
  if (params.endDate) {
    const endMonth = params.endDate.slice(0, 7);
    if (params.periodMonth > endMonth) return false;
  }
  return true;
}

export interface MonthlyPublishCheckResult {
  allowed: boolean;
  message?: string;
}

/**
 * Aturan penerbitan tagihan bulanan (A.2):
 * Hanya boleh diterbitkan bila tanggal "Berlaku Mulai" adalah hari ini atau sebelumnya.
 */
export function canPublishMonthlyRule(params: {
  ruleName: string;
  startDate: string;
  isActive: boolean;
  todayISO?: string;
}): MonthlyPublishCheckResult {
  const today = params.todayISO ?? getLocalTodayISO();
  if (!params.isActive) {
    return {
      allowed: false,
      message: `Aturan "${params.ruleName}" sedang nonaktif (diarsipkan). Aktifkan kembali terlebih dahulu jika ingin menerbitkan tagihan.`,
    };
  }
  if (!params.startDate) {
    return {
      allowed: false,
      message: `Tanggal "Berlaku Mulai" pada aturan "${params.ruleName}" belum diisi. Silakan periksa kembali aturan ini.`,
    };
  }
  if (params.startDate > today) {
    return {
      allowed: false,
      message: `Tagihan "${params.ruleName}" belum bisa diterbitkan karena tanggal "Berlaku Mulai" (${params.startDate}) masih di masa depan. Tunggu hingga tanggal tersebut tiba atau sesuaikan tanggal mulainya.`,
    };
  }
  return {allowed: true};
}

export interface CatalogValidationResult {
  valid: boolean;
  field?: 'name' | 'code' | 'defaultAmount' | 'createdDate';
  message?: string;
}

/**
 * Validasi formulir Tambah Katalog Tagihan Nonbulanan:
 * Semua kolom wajib diisi kecuali Catatan Katalog.
 */
export function validateNonMonthlyCatalogForm(params: {
  name: string;
  code: string;
  defaultAmount: string;
  createdDate?: string;
}): CatalogValidationResult {
  if (!params.name.trim()) {
    return {valid: false, field: 'name', message: 'Nama item katalog wajib diisi terlebih dahulu.'};
  }
  if (!params.code.trim()) {
    return {valid: false, field: 'code', message: 'Kode katalog wajib diisi agar mudah dikenali di daftar dan laporan.'};
  }
  const amt = Number(params.defaultAmount);
  if (!params.defaultAmount.trim() || !Number.isFinite(amt) || amt <= 0) {
    return {valid: false, field: 'defaultAmount', message: 'Nominal default wajib diisi lebih dari Rp 0.'};
  }
  if (params.createdDate !== undefined && !params.createdDate.trim()) {
    return {valid: false, field: 'createdDate', message: 'Tanggal dibuat katalog wajib diisi.'};
  }
  return {valid: true};
}
