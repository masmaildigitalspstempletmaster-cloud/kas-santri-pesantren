import {createClient} from '@supabase/supabase-js';
import type {
  AcademicYear,
  AppNotification,
  AppStateSnapshot,
  AuditLog,
  BackupRecord,
  Bill,
  BillCatalogItem,
  BillNominalChange,
  CancellationRequest,
  CashAccount,
  CashReconciliation,
  ConcessionRule,
  DepositLedgerEntry,
  EmergencyEditRequest,
  Expense,
  ExpenseAuditEntry,
  GroupItem,
  HandoverDeposit,
  HistoricalArchive,
  InstitutionSettings,
  MonthlyBillingRule,
  MotivationQuote,
  OtherIncome,
  Payment,
  PaymentAllocation,
  ResetRequest,
  Student,
  UserProfile,
  UserRole,
} from '../types';
import {isSupabaseConfigured, supabase} from './supabase';
import {EMPTY_PRODUCTION_STATE} from '../data/initialState';
import {
  buildRpcPaymentPayload,
  canSyncAdminTableDirectly,
  resolveAppBrandName,
  selectTargetCashAccountId,
  type RpcEstimatedBillInput,
} from './paymentHelpers';

const PROOF_MAX_BYTES = 4 * 1024 * 1024;
const PROOF_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

/**
 * Unggah foto bukti pembayaran transfer:
 * - Validasi JPG/PNG/WEBP ≤ 4 MB.
 * - Jika Supabase terhubung: simpan ke bucket `santri-private/receipts/...`
 *   dengan fallback aman ke data URL terkompresi apabila bucket belum siap.
 */
export async function uploadTransferProofFile(file: File, studentId: string): Promise<string> {
  if (!PROOF_TYPES.includes(file.type)) {
    throw new Error('Format bukti transfer harus JPG, PNG, atau WEBP.');
  }
  if (file.size > PROOF_MAX_BYTES) {
    throw new Error('Ukuran file bukti transfer maksimal 4 MB.');
  }

  const compressToDataUrl = () =>
    new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Gagal membaca berkas bukti transfer.'));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error('Berkas bukan gambar yang valid.'));
        img.onload = () => {
          const maxSide = 960;
          const scale = Math.max(img.width, img.height) > maxSide ? maxSide / Math.max(img.width, img.height) : 1;
          const canvas = document.createElement('canvas');
          canvas.width = Math.max(1, Math.round(img.width * scale));
          canvas.height = Math.max(1, Math.round(img.height * scale));
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            reject(new Error('Gagal memproses gambar di browser.'));
            return;
          }
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          resolve(canvas.toDataURL('image/jpeg', 0.82));
        };
        img.src = String(reader.result);
      };
      reader.readAsDataURL(file);
    });

  if (isSupabaseConfigured && supabase) {
    const safeStudent = studentId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32) || 'santri';
    const ext = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg';
    const path = `receipts/${safeStudent}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}.${ext}`;
    const {error} = await supabase.storage.from('santri-private').upload(path, file, {
      upsert: true,
      contentType: file.type,
    });
    if (!error) {
      const {data} = await supabase.storage.from('santri-private').createSignedUrl(path, 60 * 60 * 24 * 365);
      if (data?.signedUrl) {
        return data.signedUrl;
      }
    }
    return compressToDataUrl();
  }

  return compressToDataUrl();
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value?: string | null): value is string {
  return Boolean(value && UUID_REGEX.test(value));
}

function genUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

/**
 * Mengonversi ID sementara (mis. "cls-1234", "std-999") menjadi UUID valid secara konsisten
 * lintas batch sinkronisasi sehingga foreign key antar entitas baru tetap utuh meski disimpan cepat berturut-turut.
 */
const persistentIdMap = new Map<string, string>();

function createIdMapper() {
  const toUuid = (id?: string | null): string | null => {
    if (!id) return null;
    if (isUuid(id)) return id;
    const cached = persistentIdMap.get(id);
    if (cached) return cached;
    const created = genUuid();
    persistentIdMap.set(id, created);
    return created;
  };
  return {map: persistentIdMap, toUuid};
}

/**
 * Memastikan nilai tanggal valid untuk kolom SQL `date` (YYYY-MM-DD).
 */
function toSqlDate(value?: string | null): string {
  if (!value) return new Date().toISOString().slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}/.test(value)) return value.slice(0, 10);
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? new Date().toISOString().slice(0, 10) : d.toISOString().slice(0, 10);
}

/**
 * Memastikan nilai timestamp valid untuk kolom SQL `timestamptz`.
 */
function toSqlTimestamp(value?: string | null): string {
  if (!value) return new Date().toISOString();
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? new Date().toISOString() : d.toISOString();
}

function stableJson(obj: unknown): string {
  try {
    return JSON.stringify(obj);
  } catch {
    return '';
  }
}

/**
 * Membuat akun Auth baru (Supabase Authentication) dari dashboard Admin
 * TANPA mengeluarkan/menimpa sesi login Admin yang sedang aktif.
 */
export async function createSupabaseAuthMember(params: {
  email: string;
  password: string;
  fullName: string;
  username: string;
  phone?: string;
  role: UserRole;
  actorId: string;
}): Promise<{profile: UserProfile; needsEmailConfirmation: boolean}> {
  if (!isSupabaseConfigured || !supabase) {
    throw new Error('Supabase belum dikonfigurasi.');
  }
  const url = (import.meta.env.VITE_SUPABASE_URL ?? '').trim();
  const anonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY ?? '').trim();
  if (!url || !anonKey) {
    throw new Error('VITE_SUPABASE_URL atau VITE_SUPABASE_ANON_KEY tidak ditemukan.');
  }

  // Gunakan klien sementara tanpa persistensi agar sesi Admin saat ini tetap aman
  const tempClient = createClient(url, anonKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });

  const cleanEmail = params.email.trim().toLowerCase();
  const cleanUsername = params.username.trim().toLowerCase();

  const {data: signUpData, error: signUpError} = await tempClient.auth.signUp({
    email: cleanEmail,
    password: params.password,
    options: {
      data: {
        full_name: params.fullName.trim(),
        username: cleanUsername,
        role: params.role,
      },
    },
  });

  if (signUpError) {
    throw new Error(`Gagal membuat akun autentikasi: ${signUpError.message}`);
  }

  const createdUser = signUpData.user;
  if (!createdUser) {
    throw new Error('Supabase tidak mengembalikan data akun baru.');
  }
  // Pada Supabase, jika email sudah terdaftar, identities bisa kosong
  if (Array.isArray(createdUser.identities) && createdUser.identities.length === 0) {
    throw new Error('Email tersebut sudah terdaftar di Supabase Authentication.');
  }

  const {error: profileError} = await supabase.from('user_profiles').upsert(
    {
      id: createdUser.id,
      username: cleanUsername,
      full_name: params.fullName.trim(),
      email: cleanEmail,
      phone: params.phone?.trim() || null,
      role: params.role,
      is_first_admin: false,
      must_change_password: true,
      is_active: true,
      created_by: isUuid(params.actorId) ? params.actorId : null,
    },
    {onConflict: 'id'}
  );

  if (profileError) {
    throw new Error(`Akun Auth dibuat, tetapi gagal menyimpan profil: ${profileError.message}`);
  }

  return {
    profile: {
      id: createdUser.id,
      username: cleanUsername,
      fullName: params.fullName.trim(),
      email: cleanEmail,
      phone: params.phone?.trim() || undefined,
      role: params.role,
      isFirstAdmin: false,
      mustChangePassword: true,
      isActive: true,
    },
    needsEmailConfirmation: !createdUser.email_confirmed_at,
  };
}

let cachedSettingsRowId: string | null = null;

/**
 * Mencatat pembayaran secara atomik di PostgreSQL melalui RPC `rpc_record_payment`.
 * Aman untuk Admin maupun Petugas karena dijalankan dalam 1 transaksi database SECURITY DEFINER,
 * sehingga tidak mungkin terjadi kasus `payments` tersimpan sementara `bills` gagal RLS.
 */
export async function recordPaymentViaRpc(params: {
  studentId: string;
  studentName: string;
  studentNis: string;
  cashier: UserProfile;
  method: Payment['method'];
  allocations: PaymentAllocation[];
  cashDue: number;
  depositApplied: number;
  idempotencyKey: string;
  transferConfirmed: boolean;
  transferReference?: string;
  transferProofUrl?: string;
  estimatedBills?: RpcEstimatedBillInput[];
  notes?: string;
  cashAccounts: CashAccount[];
}): Promise<Payment> {
  if (!supabase || !isSupabaseConfigured) {
    throw new Error('Supabase belum dikonfigurasi.');
  }

  const cashAccountId = selectTargetCashAccountId(
    params.cashAccounts,
    params.method,
    params.cashDue,
    params.cashier.id
  );

  const payload = buildRpcPaymentPayload({
    studentId: params.studentId,
    method: params.method,
    allocations: params.allocations,
    cashDue: params.cashDue,
    idempotencyKey: params.idempotencyKey,
    transferConfirmed: params.transferConfirmed,
    transferReference: params.transferReference,
    transferProofUrl: params.transferProofUrl,
    estimatedBills: params.estimatedBills,
    cashAccountId,
    notes: params.notes,
  });

  const {data, error} = await supabase.rpc('rpc_record_payment', payload);
  if (error) {
    throw new Error(error.message || 'Gagal mencatat pembayaran di Supabase.');
  }
  const row = (Array.isArray(data) ? data[0] : data) as Record<string, unknown> | null;
  if (!row || !row.id) {
    throw new Error('Server tidak mengembalikan bukti transaksi pembayaran.');
  }

  const notesStr = row.notes ? String(row.notes) : undefined;
  return {
    id: String(row.id),
    receiptNo: String(row.receipt_no || ''),
    studentId: String(row.student_id || params.studentId),
    studentName: params.studentName,
    studentNis: params.studentNis,
    cashierId: String(row.cashier_id || params.cashier.id),
    cashierName: params.cashier.fullName,
    method: (row.method as Payment['method']) || payload.p_method,
    cashAmount: Number(row.cash_amount ?? params.cashDue),
    depositUsed: Number(row.deposit_used ?? params.depositApplied),
    transferConfirmed: Boolean(row.transfer_confirmed),
    transferReference: row.transfer_reference ? String(row.transfer_reference) : undefined,
    transferProofUrl: row.transfer_proof_url
      ? String(row.transfer_proof_url)
      : params.transferProofUrl || undefined,
    hasEstimatedMonthly:
      Boolean(params.estimatedBills && params.estimatedBills.length > 0) ||
      Boolean(notesStr && notesStr.includes('[ESTIMASI]')),
    idempotencyKey: String(row.idempotency_key || params.idempotencyKey),
    status: (row.status as Payment['status']) || 'sah',
    notes: notesStr,
    paidAt: String(row.paid_at || row.created_at || new Date().toISOString()),
    allocations: params.allocations,
  };
}

/**
 * Memuat seluruh data nyata aplikasi dari Supabase PostgreSQL.
 * Jika suatu tabel belum boleh dibaca oleh peran tertentu (mis. Petugas pada expenses),
 * kueri tersebut dilewati dengan aman tanpa menggagalkan pemuatan dashboard.
 */
export async function loadStateFromSupabase(
  activeUser: UserProfile,
  localHeroOverrides?: Partial<{
    heroImageUrl: string;
    heroImageGallery: InstitutionSettings['heroImageGallery'];
    heroRotationMode: InstitutionSettings['heroRotationMode'];
    heroImagePosition: InstitutionSettings['heroImagePosition'];
    bottomBannerEnabled: boolean;
    bottomBannerImageUrl: string;
    bottomBannerImagePosition: InstitutionSettings['bottomBannerImagePosition'];
    bottomBannerCaption: string;
    storagePlan: InstitutionSettings['storagePlan'];
    storageDbLimitMB: number;
    storageBucketLimitMB: number;
    quotes: MotivationQuote[];
  }>
): Promise<AppStateSnapshot> {
  if (!supabase) return EMPTY_PRODUCTION_STATE;
  const db = supabase;

  const safeSelect = async <T,>(label: string, fn: () => PromiseLike<{data: T[] | null; error: {message: string} | null}>): Promise<T[]> => {
    try {
      const {data, error} = await fn();
      if (error) {
        // Jangan crash jika RLS membatasi tabel tertentu sesuai peran pengguna
        console.warn(`[Supabase load] ${label}: ${error.message}`);
        return [];
      }
      return data ?? [];
    } catch (err) {
      console.warn(`[Supabase load] ${label}:`, err);
      return [];
    }
  };

  const [
    settingsRows,
    profileRows,
    quoteRows,
    yearRows,
    classRows,
    roomRows,
    studentRows,
    depositAcctRows,
    monthlyRuleRows,
    catalogRows,
    billRows,
    nominalChangeRows,
    concessionRows,
    paymentRows,
    allocationRows,
    cancellationRows,
    depositLedgerRows,
    cashAccountRows,
    otherIncomeRows,
    expenseRows,
    expenseHistoryRows,
    reconciliationRows,
    handoverRows,
    notificationRows,
    auditRows,
    backupRows,
    resetReqRows,
    resetAppRows,
    emergencyReqRows,
    emergencyAppRows,
    archiveRows,
  ] = await Promise.all([
    safeSelect<Record<string, unknown>>('institution_settings', () => db.from('institution_settings').select('*').limit(1)),
    safeSelect<Record<string, unknown>>('user_profiles', () =>
      db.from('user_profiles').select('id, username, full_name, email, phone, role, is_first_admin, must_change_password, is_active').order('created_at', {ascending: true})
    ),
    safeSelect<Record<string, unknown>>('motivation_quotes', () =>
      db.from('motivation_quotes').select('*').order('sort_order', {ascending: true}).order('created_at', {ascending: true})
    ),
    safeSelect<Record<string, unknown>>('academic_years', () =>
      db.from('academic_years').select('*').order('start_date', {ascending: false})
    ),
    safeSelect<Record<string, unknown>>('classes', () =>
      db.from('classes').select('*').order('sort_order', {ascending: true}).order('name', {ascending: true})
    ),
    safeSelect<Record<string, unknown>>('rooms', () =>
      db.from('rooms').select('*').order('sort_order', {ascending: true}).order('name', {ascending: true})
    ),
    safeSelect<Record<string, unknown>>('students', () =>
      db.from('students').select('*').order('created_at', {ascending: false})
    ),
    safeSelect<Record<string, unknown>>('student_deposit_accounts', () =>
      db.from('student_deposit_accounts').select('*')
    ),
    safeSelect<Record<string, unknown>>('monthly_billing_rules', () =>
      db.from('monthly_billing_rules').select('*').order('created_at', {ascending: false})
    ),
    safeSelect<Record<string, unknown>>('bill_catalog', () =>
      db.from('bill_catalog').select('*').order('created_at', {ascending: false})
    ),
    safeSelect<Record<string, unknown>>('bills', () =>
      db.from('bills').select('*').order('due_date', {ascending: false})
    ),
    safeSelect<Record<string, unknown>>('bill_nominal_changes', () =>
      db.from('bill_nominal_changes').select('*').order('created_at', {ascending: false})
    ),
    safeSelect<Record<string, unknown>>('concession_rules', () =>
      db.from('concession_rules').select('*').order('created_at', {ascending: false})
    ),
    safeSelect<Record<string, unknown>>('payments', () =>
      db.from('payments').select('*').order('paid_at', {ascending: false})
    ),
    safeSelect<Record<string, unknown>>('payment_allocations', () =>
      db.from('payment_allocations').select('*')
    ),
    safeSelect<Record<string, unknown>>('payment_cancellation_requests', () =>
      db.from('payment_cancellation_requests').select('*').order('created_at', {ascending: false})
    ),
    safeSelect<Record<string, unknown>>('student_deposit_ledger', () =>
      db.from('student_deposit_ledger').select('*').order('created_at', {ascending: false})
    ),
    safeSelect<Record<string, unknown>>('cash_accounts', () =>
      db.from('cash_accounts').select('*').order('created_at', {ascending: true})
    ),
    safeSelect<Record<string, unknown>>('other_income', () =>
      db.from('other_income').select('*').order('income_date', {ascending: false})
    ),
    safeSelect<Record<string, unknown>>('expenses', () =>
      db.from('expenses').select('*').order('expense_date', {ascending: false})
    ),
    safeSelect<Record<string, unknown>>('expense_audit_history', () =>
      db.from('expense_audit_history').select('*').order('created_at', {ascending: false})
    ),
    safeSelect<Record<string, unknown>>('cash_reconciliations', () =>
      db.from('cash_reconciliations').select('*').order('reconciled_at', {ascending: false})
    ),
    safeSelect<Record<string, unknown>>('handover_deposits', () =>
      db.from('handover_deposits').select('*').order('submitted_at', {ascending: false})
    ),
    safeSelect<Record<string, unknown>>('notifications', () =>
      db.from('notifications').select('*').order('created_at', {ascending: false}).limit(100)
    ),
    safeSelect<Record<string, unknown>>('audit_logs', () =>
      db.from('audit_logs').select('*').order('created_at', {ascending: false}).limit(250)
    ),
    safeSelect<Record<string, unknown>>('backups', () =>
      db.from('backups').select('*').order('created_at', {ascending: false})
    ),
    safeSelect<Record<string, unknown>>('reset_requests', () =>
      db.from('reset_requests').select('*').order('created_at', {ascending: false})
    ),
    safeSelect<Record<string, unknown>>('reset_approvals', () =>
      db.from('reset_approvals').select('*')
    ),
    safeSelect<Record<string, unknown>>('automation_emergency_requests', () =>
      db.from('automation_emergency_requests').select('*').order('created_at', {ascending: false})
    ),
    safeSelect<Record<string, unknown>>('automation_emergency_approvals', () =>
      db.from('automation_emergency_approvals').select('*')
    ),
    safeSelect<Record<string, unknown>>('historical_archives', () =>
      db.from('historical_archives').select('*').order('created_at', {ascending: false})
    ),
  ]);

  const sRow = settingsRows[0];
  if (sRow && typeof sRow.id === 'string') cachedSettingsRowId = sRow.id;

  const settings: InstitutionSettings = {
    ...EMPTY_PRODUCTION_STATE.settings,
    ...(sRow
      ? {
          appName: resolveAppBrandName(sRow.app_name ? String(sRow.app_name) : null),
          institutionName: String(sRow.institution_name || 'Nama Pesantren Anda'),
          institutionCode: String(sRow.institution_code || 'PPS').trim().toUpperCase(),
          address: String(sRow.address || ''),
          phone: String(sRow.phone || ''),
          bankName: String(sRow.bank_name || ''),
          bankAccountNumber: String(sRow.bank_account_number || ''),
          bankAccountHolder: String(sRow.bank_account_holder || ''),
          receiptFooter: String(sRow.receipt_footer || EMPTY_PRODUCTION_STATE.settings.receiptFooter),
          defaultTheme: (sRow.default_theme as InstitutionSettings['defaultTheme']) || 'dark-plum',
          primaryColor: String(sRow.primary_color || '#FF8A7A'),
          secondaryColor: String(sRow.secondary_color || '#3DD68C'),
          heroImageUrl:
            localHeroOverrides?.heroImageUrl ||
            (typeof sRow.logo_path === 'string' && sRow.logo_path ? sRow.logo_path : undefined),
        }
      : {}),
    ...(localHeroOverrides?.heroImageGallery ? {heroImageGallery: localHeroOverrides.heroImageGallery} : {}),
    ...(localHeroOverrides?.heroRotationMode ? {heroRotationMode: localHeroOverrides.heroRotationMode} : {}),
    ...(localHeroOverrides?.heroImagePosition ? {heroImagePosition: localHeroOverrides.heroImagePosition} : {}),
    ...(typeof localHeroOverrides?.bottomBannerEnabled === 'boolean'
      ? {bottomBannerEnabled: localHeroOverrides.bottomBannerEnabled}
      : {}),
    ...(localHeroOverrides?.bottomBannerImageUrl ? {bottomBannerImageUrl: localHeroOverrides.bottomBannerImageUrl} : {}),
    ...(localHeroOverrides?.bottomBannerImagePosition
      ? {bottomBannerImagePosition: localHeroOverrides.bottomBannerImagePosition}
      : {}),
    ...(typeof localHeroOverrides?.bottomBannerCaption === 'string'
      ? {bottomBannerCaption: localHeroOverrides.bottomBannerCaption}
      : {}),
    ...(localHeroOverrides?.storagePlan ? {storagePlan: localHeroOverrides.storagePlan} : {}),
    ...(typeof localHeroOverrides?.storageDbLimitMB === 'number'
      ? {storageDbLimitMB: localHeroOverrides.storageDbLimitMB}
      : {}),
    ...(typeof localHeroOverrides?.storageBucketLimitMB === 'number'
      ? {storageBucketLimitMB: localHeroOverrides.storageBucketLimitMB}
      : {}),
  };

  // Pastikan pengguna aktif selalu ada dalam daftar users
  const mappedUsers: UserProfile[] = profileRows.map((u) => ({
    id: String(u.id),
    username: String(u.username || ''),
    fullName: String(u.full_name || ''),
    email: String(u.email || ''),
    phone: u.phone ? String(u.phone) : undefined,
    role: u.role as UserRole,
    isFirstAdmin: Boolean(u.is_first_admin),
    mustChangePassword: Boolean(u.must_change_password),
    isActive: Boolean(u.is_active),
  }));
  const users = mappedUsers.some((u) => u.id === activeUser.id)
    ? mappedUsers
    : [activeUser, ...mappedUsers];

  const userNameById = new Map<string, string>();
  for (const u of users) userNameById.set(u.id, u.fullName);
  const userRoleById = new Map<string, UserRole>();
  for (const u of users) userRoleById.set(u.id, u.role);

  const quotes: MotivationQuote[] =
    quoteRows.length > 0
      ? quoteRows.map((q) => ({
          id: String(q.id),
          quoteText: String(q.quote_text || ''),
          author: String(q.author || ''),
          isActive: Boolean(q.is_active),
        }))
      : localHeroOverrides?.quotes && localHeroOverrides.quotes.length > 0
        ? localHeroOverrides.quotes
        : EMPTY_PRODUCTION_STATE.quotes;

  const academicYears: AcademicYear[] = yearRows.map((y) => ({
    id: String(y.id),
    name: String(y.name || ''),
    startDate: String(y.start_date || ''),
    endDate: String(y.end_date || ''),
    isActive: Boolean(y.is_active),
  }));
  const activeYearId = academicYears.find((y) => y.isActive)?.id ?? '';

  const classes: GroupItem[] = classRows.map((c) => ({
    id: String(c.id),
    name: String(c.name || ''),
    code: String(c.code || ''),
    isActive: Boolean(c.is_active),
  }));

  const rooms: GroupItem[] = roomRows.map((r) => ({
    id: String(r.id),
    name: String(r.name || ''),
    code: String(r.code || ''),
    isActive: Boolean(r.is_active),
  }));

  const depositMap = new Map<string, number>();
  for (const d of depositAcctRows) {
    depositMap.set(String(d.student_id), Number(d.balance ?? 0));
  }

  const students: Student[] = studentRows.map((st) => ({
    id: String(st.id),
    nik: String(st.nik || ''),
    nis: String(st.nis || ''),
    fullName: String(st.full_name || ''),
    gender: (st.gender as Student['gender']) || 'L',
    photoUrl: st.photo_path ? String(st.photo_path) : undefined,
    qrToken: String(st.qr_token || ''),
    address: String(st.address || ''),
    classId: String(st.class_id || ''),
    roomId: String(st.room_id || ''),
    entryYear: Number(st.entry_year ?? new Date().getFullYear()),
    guardianName: String(st.guardian_name || ''),
    guardianPhone: String(st.guardian_phone || ''),
    status: (st.status as Student['status']) || 'aktif',
    archiveReason: st.archive_reason ? String(st.archive_reason) : undefined,
    depositBalance: depositMap.get(String(st.id)) ?? 0,
  }));
  const studentById = new Map<string, Student>();
  for (const s of students) studentById.set(s.id, s);

  const monthlyRules: MonthlyBillingRule[] = monthlyRuleRows.map((m) => ({
    id: String(m.id),
    code: String(m.code || ''),
    name: String(m.name || ''),
    dueDay: Number(m.due_day ?? 10),
    startDate: String(m.start_date || ''),
    createdDate: m.created_date
      ? String(m.created_date)
      : m.created_at
      ? String(m.created_at).slice(0, 10)
      : undefined,
    deactivatedAt: m.deactivated_at ? String(m.deactivated_at) : undefined,
    amount: Number(m.amount ?? 0),
    targetAll: Boolean(m.target_all),
    targetClassIds: Array.isArray(m.target_class_ids) ? m.target_class_ids.map(String) : [],
    targetRoomIds: Array.isArray(m.target_room_ids) ? m.target_room_ids.map(String) : [],
    notes: String(m.notes || ''),
    isActive: Boolean(m.is_active),
    autoPublish: Boolean(m.auto_publish),
    autoPublishDay: m.auto_publish_day ? Number(m.auto_publish_day) : undefined,
    autoPublishUntilMonth: m.auto_publish_until_month ? String(m.auto_publish_until_month) : undefined,
    pendingAmount: m.pending_amount !== undefined && m.pending_amount !== null ? Number(m.pending_amount) : undefined,
    pendingEffectiveFromMonth: m.pending_effective_from_month ? String(m.pending_effective_from_month) : undefined,
  }));
  const ruleById = new Map<string, MonthlyBillingRule>();
  for (const r of monthlyRules) ruleById.set(r.id, r);

  const catalog: BillCatalogItem[] = catalogRows.map((c) => ({
    id: String(c.id),
    code: String(c.code || ''),
    name: String(c.name || ''),
    defaultAmount: Number(c.default_amount ?? 0),
    createdDate: c.created_date
      ? String(c.created_date)
      : c.created_at
      ? String(c.created_at).slice(0, 10)
      : undefined,
    isActive: Boolean(c.is_active),
    notes: String(c.notes || ''),
    autoPublish: Boolean(c.auto_publish),
    autoPublishDate: c.auto_publish_date ? String(c.auto_publish_date) : undefined,
    dueDate: c.due_date ? String(c.due_date) : undefined,
    targetAll: c.target_all === undefined || c.target_all === null ? true : Boolean(c.target_all),
    targetClassIds: Array.isArray(c.target_class_ids) ? c.target_class_ids.map(String) : [],
    targetRoomIds: Array.isArray(c.target_room_ids) ? c.target_room_ids.map(String) : [],
  }));
  const catalogById = new Map<string, BillCatalogItem>();
  for (const c of catalog) catalogById.set(c.id, c);

  const bills: Bill[] = billRows.map((b) => ({
    id: String(b.id),
    studentId: String(b.student_id || ''),
    academicYearId: String(b.academic_year_id || activeYearId),
    category: b.category as Bill['category'],
    monthlyRuleId: b.monthly_rule_id ? String(b.monthly_rule_id) : undefined,
    catalogId: b.catalog_id ? String(b.catalog_id) : undefined,
    title: String(b.title || ''),
    periodMonth: b.period_month ? String(b.period_month) : undefined,
    baseAmount: Number(b.base_amount ?? 0),
    latestAmount: Number(b.latest_amount ?? 0),
    concessionAmount: Number(b.concession_amount ?? 0),
    paidAmount: Number(b.paid_amount ?? 0),
    createdDate: b.created_date
      ? String(b.created_date)
      : b.created_at
      ? String(b.created_at).slice(0, 10)
      : undefined,
    dueDate: String(b.due_date || ''),
    notes: b.notes ? String(b.notes) : undefined,
    status: (b.status as Bill['status']) || 'belum_lunas',
    isEstimate: Boolean(b.is_estimate) || String(b.title || '').toLowerCase().includes('(estimasi)'),
  }));
  const billById = new Map<string, Bill>();
  for (const b of bills) billById.set(b.id, b);

  const nominalChanges: BillNominalChange[] = nominalChangeRows.map((n) => {
    const catId = n.catalog_id ? String(n.catalog_id) : undefined;
    const isNonMonthly = n.bill_category === 'nonbulanan' || Boolean(catId);
    const resolvedName = isNonMonthly
      ? catalogById.get(catId ?? '')?.name ?? 'Tagihan Nonbulanan'
      : ruleById.get(String(n.monthly_rule_id))?.name ?? 'Tagihan Bulanan';
    return {
      id: String(n.id),
      billCategory: isNonMonthly ? 'nonbulanan' : 'bulanan',
      monthlyRuleId: String(n.monthly_rule_id || ''),
      catalogId: catId,
      ruleName: resolvedName,
      oldAmount: Number(n.old_amount ?? 0),
      newAmount: Number(n.new_amount ?? 0),
      effectiveFromMonth: String(n.effective_from_month || ''),
      effectiveToMonth: n.effective_to_month ? String(n.effective_to_month) : undefined,
      effectiveReferenceLabel: n.effective_reference_label ? String(n.effective_reference_label) : undefined,
      affectedBillCount: Number(n.affected_bill_count ?? 0),
      totalDepositGenerated: Number(n.total_deposit_generated ?? 0),
      notes: String(n.notes || ''),
      changedByName: userNameById.get(String(n.changed_by)) ?? 'Admin',
      createdAt: String(n.created_at || ''),
    };
  });

  const concessions: ConcessionRule[] = concessionRows.map((c) => {
    const stuId = c.student_id ? String(c.student_id) : undefined;
    const ruleId = c.monthly_rule_id ? String(c.monthly_rule_id) : undefined;
    const catId = c.catalog_id ? String(c.catalog_id) : undefined;
    return {
      id: String(c.id),
      billCategory: c.bill_category as ConcessionRule['billCategory'],
      monthlyRuleId: ruleId,
      catalogId: catId,
      billName: ruleId
        ? ruleById.get(ruleId)?.name ?? 'Tagihan Bulanan'
        : catId
          ? catalogById.get(catId)?.name ?? 'Tagihan Nonbulanan'
          : 'Tagihan',
      studentId: stuId,
      targetLabel: stuId ? studentById.get(stuId)?.fullName ?? 'Santri' : 'Kelompok Kelas/Kamar',
      concessionType: c.concession_type as ConcessionRule['concessionType'],
      value: Number(c.value ?? 0),
      startDate: String(c.start_date || ''),
      endDate: c.end_date ? String(c.end_date) : undefined,
      isActive: Boolean(c.is_active),
      notes: String(c.notes || ''),
      sourceType: c.source_type === 'massal' ? 'massal' : 'satuan',
      concessionBatchId: c.concession_batch_id ? String(c.concession_batch_id) : undefined,
    };
  });

  const allocsByPayment = new Map<string, PaymentAllocation[]>();
  for (const a of allocationRows) {
    const pid = String(a.payment_id);
    const bid = String(a.bill_id);
    const bill = billById.get(bid);
    const entry: PaymentAllocation = {
      billId: bid,
      billTitle: bill?.title ?? 'Tagihan',
      periodMonth: bill?.periodMonth,
      amountCash: Number(a.amount_cash ?? 0),
      amountDeposit: Number(a.amount_deposit ?? 0),
    };
    allocsByPayment.set(pid, [...(allocsByPayment.get(pid) ?? []), entry]);
  }

  const payments: Payment[] = paymentRows.map((p) => {
    const stu = studentById.get(String(p.student_id));
    return {
      id: String(p.id),
      receiptNo: String(p.receipt_no || ''),
      studentId: String(p.student_id || ''),
      studentName: stu?.fullName ?? 'Santri',
      studentNis: stu?.nis ?? '',
      cashierId: String(p.cashier_id || ''),
      cashierName: userNameById.get(String(p.cashier_id)) ?? 'Petugas',
      method: p.method as Payment['method'],
      cashAmount: Number(p.cash_amount ?? 0),
      depositUsed: Number(p.deposit_used ?? 0),
      transferConfirmed: Boolean(p.transfer_confirmed),
      transferReference: p.transfer_reference ? String(p.transfer_reference) : undefined,
      transferProofUrl: p.transfer_proof_url ? String(p.transfer_proof_url) : undefined,
      hasEstimatedMonthly: Boolean(p.notes && String(p.notes).includes('[ESTIMASI]')),
      idempotencyKey: String(p.idempotency_key || p.id),
      status: (p.status as Payment['status']) || 'sah',
      notes: p.notes ? String(p.notes) : undefined,
      paidAt: String(p.paid_at || p.created_at || ''),
      allocations: allocsByPayment.get(String(p.id)) ?? [],
    };
  });
  const paymentById = new Map<string, Payment>();
  for (const p of payments) paymentById.set(p.id, p);

  const cancellations: CancellationRequest[] = cancellationRows.map((c) => {
    const pay = paymentById.get(String(c.payment_id));
    return {
      id: String(c.id),
      paymentId: String(c.payment_id || ''),
      receiptNo: pay?.receiptNo ?? '-',
      studentName: pay?.studentName ?? 'Santri',
      amount: pay ? pay.cashAmount + pay.depositUsed : 0,
      requestedById: String(c.requested_by || ''),
      requestedByName: userNameById.get(String(c.requested_by)) ?? 'Petugas',
      reason: String(c.reason || ''),
      status: (c.status as CancellationRequest['status']) || 'menunggu',
      reviewedByName: c.reviewed_by ? userNameById.get(String(c.reviewed_by)) ?? 'Admin' : undefined,
      reviewNotes: c.review_notes ? String(c.review_notes) : undefined,
      createdAt: String(c.created_at || ''),
      reviewedAt: c.reviewed_at ? String(c.reviewed_at) : undefined,
    };
  });

  const depositLedger: DepositLedgerEntry[] = depositLedgerRows.map((d) => ({
    id: String(d.id),
    studentId: String(d.student_id || ''),
    studentName: studentById.get(String(d.student_id))?.fullName ?? 'Santri',
    txType: d.tx_type as DepositLedgerEntry['txType'],
    amount: Number(d.amount ?? 0),
    balanceBefore: Number(d.balance_before ?? 0),
    balanceAfter: Number(d.balance_after ?? 0),
    refundMethod: d.refund_method ? (d.refund_method as DepositLedgerEntry['refundMethod']) : undefined,
    refundReference: d.refund_reference ? String(d.refund_reference) : undefined,
    refundProofUrl: d.refund_proof_url ? String(d.refund_proof_url) : undefined,
    reason: String(d.reason || ''),
    actorName: userNameById.get(String(d.actor_id)) ?? 'Admin',
    createdAt: String(d.created_at || ''),
  }));

  const cashAccounts: CashAccount[] = cashAccountRows.map((c) => ({
    id: String(c.id),
    bucketType: c.bucket_type as CashAccount['bucketType'],
    ownerUserId: c.owner_user_id ? String(c.owner_user_id) : undefined,
    ownerName: c.owner_user_id ? userNameById.get(String(c.owner_user_id)) : undefined,
    label: String(c.label || ''),
    bankName: c.bank_name ? String(c.bank_name) : undefined,
    accountNumber: c.account_number ? String(c.account_number) : undefined,
    openingBalance: Number(c.opening_balance ?? 0),
    currentBalance: Number(c.current_balance ?? 0),
  }));
  const cashAccountById = new Map<string, CashAccount>();
  for (const c of cashAccounts) cashAccountById.set(c.id, c);

  const otherIncome: OtherIncome[] = otherIncomeRows.map((o) => ({
    id: String(o.id),
    categoryLabel: String(o.category_label || ''),
    amount: Number(o.amount ?? 0),
    method: o.method as OtherIncome['method'],
    cashAccountId: String(o.cash_account_id || ''),
    incomeDate: String(o.income_date || ''),
    description: String(o.description || ''),
    createdByName: userNameById.get(String(o.created_by)) ?? 'Admin',
    receiptProofUrl: o.receipt_proof_url ? String(o.receipt_proof_url) : undefined,
  }));

  const histByExpense = new Map<string, ExpenseAuditEntry[]>();
  for (const h of expenseHistoryRows) {
    const eid = String(h.expense_id);
    const beforeObj = h.before_data as Record<string, unknown> | null;
    const afterObj = h.after_data as Record<string, unknown> | null;
    const entry: ExpenseAuditEntry = {
      id: String(h.id),
      action: h.action as ExpenseAuditEntry['action'],
      actorName: userNameById.get(String(h.actor_id)) ?? 'Admin',
      reason: String(h.reason || ''),
      beforeAmount: beforeObj?.amount !== undefined ? Number(beforeObj.amount) : undefined,
      afterAmount: afterObj?.amount !== undefined ? Number(afterObj.amount) : undefined,
      createdAt: String(h.created_at || ''),
    };
    histByExpense.set(eid, [...(histByExpense.get(eid) ?? []), entry]);
  }

  const expenses: Expense[] = expenseRows.map((e) => ({
    id: String(e.id),
    categoryLabel: String(e.category_label || ''),
    amount: Number(e.amount ?? 0),
    method: e.method as Expense['method'],
    cashAccountId: String(e.cash_account_id || ''),
    expenseDate: String(e.expense_date || ''),
    description: String(e.description || ''),
    status: (e.status as Expense['status']) || 'sah',
    createdByName: userNameById.get(String(e.created_by)) ?? 'Admin',
    approvedByName: userNameById.get(String(e.approved_by)) ?? 'Admin',
    approvedAt: String(e.approved_at || e.created_at || ''),
    receiptProofUrl: e.receipt_proof_url ? String(e.receipt_proof_url) : undefined,
    history: histByExpense.get(String(e.id)) ?? [],
  }));

  const reconciliations: CashReconciliation[] = reconciliationRows.map((r) => ({
    id: String(r.id),
    cashAccountId: String(r.cash_account_id || ''),
    accountLabel: cashAccountById.get(String(r.cash_account_id))?.label ?? 'Kas',
    userName: userNameById.get(String(r.user_id)) ?? 'Petugas',
    systemBalance: Number(r.system_balance ?? 0),
    actualBalance: Number(r.actual_balance ?? 0),
    difference: Number(r.difference ?? 0),
    reason: String(r.reason || ''),
    reconciledAt: String(r.reconciled_at || ''),
  }));

  const handovers: HandoverDeposit[] = handoverRows.map((h) => ({
    id: String(h.id),
    handoverNo: String(h.handover_no || ''),
    stage: h.stage as HandoverDeposit['stage'],
    fromUserId: String(h.from_user_id || ''),
    fromUserName: userNameById.get(String(h.from_user_id)) ?? 'Petugas',
    toUserName: h.to_user_id ? userNameById.get(String(h.to_user_id)) : undefined,
    fromAccountId: String(h.from_account_id || ''),
    toAccountId: h.to_account_id ? String(h.to_account_id) : undefined,
    systemAmount: Number(h.system_amount ?? 0),
    submittedAmount: Number(h.submitted_amount ?? 0),
    receivedAmount: h.received_amount !== null && h.received_amount !== undefined ? Number(h.received_amount) : undefined,
    difference: h.difference !== null && h.difference !== undefined ? Number(h.difference) : undefined,
    differenceReason: h.difference_reason ? String(h.difference_reason) : undefined,
    status: (h.status as HandoverDeposit['status']) || 'menunggu',
    submittedAt: String(h.submitted_at || ''),
    confirmedAt: h.confirmed_at ? String(h.confirmed_at) : undefined,
  }));

  const notifications: AppNotification[] = notificationRows.map((n) => ({
    id: String(n.id),
    roleTarget: n.role_target ? (n.role_target as UserRole) : undefined,
    title: String(n.title || ''),
    body: String(n.body || ''),
    linkPage: n.link_page ? (n.link_page as AppNotification['linkPage']) : undefined,
    isRead: Boolean(n.is_read),
    createdAt: String(n.created_at || ''),
  }));

  const auditLogs: AuditLog[] = auditRows.map((a) => ({
    id: String(a.id),
    actorName: a.actor_id ? userNameById.get(String(a.actor_id)) ?? 'Pengguna' : 'Sistem',
    actorRole: (a.actor_role as UserRole) || userRoleById.get(String(a.actor_id)) || 'admin',
    action: String(a.action || ''),
    entityTable: String(a.entity_table || ''),
    summary: String(a.summary || ''),
    createdAt: String(a.created_at || ''),
  }));

  const backups: BackupRecord[] = backupRows.map((b) => ({
    id: String(b.id),
    label: String(b.label || ''),
    format: String(b.format || 'json-full'),
    verified: Boolean(b.verified),
    verifiedAt: b.verified_at ? String(b.verified_at) : undefined,
    checksum: String(b.checksum_sha256 || ''),
    createdByName: userNameById.get(String(b.created_by)) ?? 'Admin',
    createdAt: String(b.created_at || ''),
  }));

  const approvalsByReq = new Map<string, ResetRequest['approvals']>();
  for (const ap of resetAppRows) {
    const rid = String(ap.reset_request_id);
    approvalsByReq.set(rid, [
      ...(approvalsByReq.get(rid) ?? []),
      {
        approverId: String(ap.approver_id),
        approverName: userNameById.get(String(ap.approver_id)) ?? 'Pengguna',
        approverRole: ap.approver_role as UserRole,
        approvedAt: String(ap.approved_at || ''),
      },
    ]);
  }

  const resetRequests: ResetRequest[] = resetReqRows.map((r) => ({
    id: String(r.id),
    requestedByName: userNameById.get(String(r.requested_by)) ?? 'Admin',
    backupId: String(r.backup_id || ''),
    reason: String(r.reason || ''),
    scopeSummary: String(r.scope_summary || ''),
    createdAt: String(r.created_at || ''),
    expiresAt: String(r.expires_at || ''),
    status: r.status as ResetRequest['status'],
    approvals: approvalsByReq.get(String(r.id)) ?? [],
    executedAt: r.executed_at ? String(r.executed_at) : undefined,
  }));

  const emergencyApprovalsByReq = new Map<string, EmergencyEditRequest['approvals']>();
  for (const ap of emergencyAppRows) {
    const rid = String(ap.request_id);
    emergencyApprovalsByReq.set(rid, [
      ...(emergencyApprovalsByReq.get(rid) ?? []),
      {
        approverId: String(ap.approver_id),
        approverName: String(ap.approver_name || userNameById.get(String(ap.approver_id)) || 'Pengguna'),
        approverRole: ap.approver_role as UserRole,
        approvedAt: String(ap.approved_at || ''),
      },
    ]);
  }

  const emergencyEditRequests: EmergencyEditRequest[] = emergencyReqRows.map((r) => ({
    id: String(r.id),
    targetType: (r.target_type as EmergencyEditRequest['targetType']) || 'monthly_rule',
    targetId: String(r.target_id || ''),
    targetName: String(r.target_name || ''),
    currentAmount: Number(r.current_amount ?? 0),
    proposedAmount: Number(r.proposed_amount ?? 0),
    reason: String(r.reason || ''),
    status: (r.status as EmergencyEditRequest['status']) || 'menunggu_persetujuan',
    requestedById: r.requested_by ? String(r.requested_by) : undefined,
    requestedByName: String(r.requested_by_name || userNameById.get(String(r.requested_by)) || 'Admin'),
    approvals: emergencyApprovalsByReq.get(String(r.id)) ?? [],
    executedAt: r.executed_at ? String(r.executed_at) : undefined,
    createdAt: String(r.created_at || ''),
  }));

  const archives: HistoricalArchive[] = archiveRows.map((ar) => {
    const summary = (ar.summary as Record<string, unknown> | null) ?? {};
    return {
      id: String(ar.id),
      archiveCode: String(ar.archive_code || ''),
      label: String(ar.label || ''),
      totalStudents: Number(summary.totalStudents ?? 0),
      retainedStudents: Number(summary.retainedStudents ?? 0),
      totalPayments: Number(summary.totalPayments ?? 0),
      totalExpenses: Number(summary.totalExpenses ?? 0),
      createdAt: String(ar.created_at || ''),
    };
  });

  // Pastikan minimal akun kas default tersedia agar transaksi tunai/transfer bisa langsung disimpan
  let finalCashAccounts = cashAccounts;
  if (finalCashAccounts.length === 0 && activeUser.role === 'admin') {
    try {
      const {data: inserted} = await db
        .from('cash_accounts')
        .insert([
          {
            bucket_type: 'tunai_admin',
            owner_user_id: activeUser.id,
            label: 'Kas Tunai Admin',
            opening_balance: 0,
            current_balance: 0,
          },
          {
            bucket_type: 'bank_pesantren',
            label: settings.bankName || 'Rekening Bank Pesantren',
            bank_name: settings.bankName || null,
            account_number: settings.bankAccountNumber || null,
            opening_balance: 0,
            current_balance: 0,
          },
        ])
        .select('*');
      if (inserted && inserted.length > 0) {
        finalCashAccounts = inserted.map((c: Record<string, unknown>) => ({
          id: String(c.id),
          bucketType: c.bucket_type as CashAccount['bucketType'],
          ownerUserId: c.owner_user_id ? String(c.owner_user_id) : undefined,
          ownerName: c.owner_user_id ? userNameById.get(String(c.owner_user_id)) : undefined,
          label: String(c.label || ''),
          bankName: c.bank_name ? String(c.bank_name) : undefined,
          accountNumber: c.account_number ? String(c.account_number) : undefined,
          openingBalance: Number(c.opening_balance ?? 0),
          currentBalance: Number(c.current_balance ?? 0),
        }));
      }
    } catch {
      // ignore if user doesn't have permission yet
    }
  }

  return {
    settings,
    users,
    quotes,
    academicYears,
    activeYearId,
    classes,
    rooms,
    students,
    monthlyRules,
    catalog,
    bills,
    nominalChanges,
    concessions,
    payments,
    cancellations,
    depositLedger,
    cashAccounts: finalCashAccounts,
    otherIncome,
    expenses,
    reconciliations,
    handovers,
    notifications,
    auditLogs,
    backups,
    resetRequests,
    emergencyEditRequests,
    archives,
  };
}

function diffById<T extends {id: string}>(prevList: T[], nextList: T[]) {
  const prevMap = new Map(prevList.map((item) => [item.id, item]));
  const nextMap = new Map(nextList.map((item) => [item.id, item]));
  const added: T[] = [];
  const updated: T[] = [];
  const removed: T[] = [];

  for (const item of nextList) {
    const old = prevMap.get(item.id);
    if (!old) {
      added.push(item);
    } else if (stableJson(old) !== stableJson(item)) {
      updated.push(item);
    }
  }
  for (const old of prevList) {
    if (!nextMap.has(old.id)) {
      removed.push(old);
    }
  }
  return {added, updated, removed};
}

/**
 * Menyinkronkan perubahan (diff) antara `prev` dan `next` langsung ke Supabase PostgreSQL.
 * Mengembalikan daftar error (jika ada) dan versi state yang seluruh ID barunya sudah berupa UUID valid.
 */
export async function syncStateDiffToSupabase(
  prev: AppStateSnapshot,
  next: AppStateSnapshot,
  activeUser: UserProfile
): Promise<{errors: string[]; syncedCount: number; normalizedNext: AppStateSnapshot}> {
  if (!supabase || !isSupabaseConfigured) {
    return {errors: [], syncedCount: 0, normalizedNext: next};
  }
  const db = supabase;
  const errors: string[] = [];
  let syncedCount = 0;
  const {toUuid} = createIdMapper();

  const resolveUserUuid = (userIdOrName?: string): string => {
    if (!userIdOrName) return isUuid(activeUser.id) ? activeUser.id : '';
    if (isUuid(userIdOrName)) return userIdOrName;
    const needle = String(userIdOrName).toLowerCase();
    const byName = next.users.find(
      (u) => u.fullName.toLowerCase() === needle || u.id === userIdOrName
    );
    if (byName && isUuid(byName.id)) return byName.id;
    return isUuid(activeUser.id) ? activeUser.id : '';
  };

  const run = async (label: string, fn: () => PromiseLike<{error: {message: string} | null}>) => {
    try {
      const {error} = await fn();
      if (error) {
        errors.push(`${label}: ${error.message}`);
      } else {
        syncedCount += 1;
      }
    } catch (err) {
      errors.push(`${label}: ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  // Pre-assign UUID untuk seluruh ID sementara baru di seluruh koleksi
  for (const y of next.academicYears) toUuid(y.id);
  for (const c of next.classes) toUuid(c.id);
  for (const r of next.rooms) toUuid(r.id);
  for (const q of next.quotes) toUuid(q.id);
  for (const s of next.students) {
    toUuid(s.id);
    if (s.qrToken) toUuid(s.qrToken);
  }
  for (const m of next.monthlyRules) toUuid(m.id);
  for (const cat of next.catalog) toUuid(cat.id);
  for (const b of next.bills) toUuid(b.id);
  for (const nc of next.nominalChanges) toUuid(nc.id);
  for (const cn of next.concessions) toUuid(cn.id);
  for (const p of next.payments) toUuid(p.id);
  for (const cxl of next.cancellations) toUuid(cxl.id);
  for (const dl of next.depositLedger) toUuid(dl.id);
  for (const ca of next.cashAccounts) toUuid(ca.id);
  for (const oi of next.otherIncome) toUuid(oi.id);
  for (const ex of next.expenses) toUuid(ex.id);
  for (const rc of next.reconciliations) toUuid(rc.id);
  for (const ho of next.handovers) toUuid(ho.id);
  for (const nt of next.notifications) toUuid(nt.id);
  for (const al of next.auditLogs) toUuid(al.id);
  for (const bk of next.backups) toUuid(bk.id);
  for (const rr of next.resetRequests) toUuid(rr.id);
  for (const em of next.emergencyEditRequests ?? []) {
    toUuid(em.id);
    toUuid(em.targetId);
  }
  for (const ar of next.archives) toUuid(ar.id);

  const isAdminActor = canSyncAdminTableDirectly(activeUser.role);

  // 1. Institution settings (hanya Admin)
  if (isAdminActor && stableJson(prev.settings) !== stableJson(next.settings)) {
    const payload: Record<string, unknown> = {
      app_name: next.settings.appName,
      institution_name: next.settings.institutionName,
      institution_code: (next.settings.institutionCode || 'PPS').toUpperCase().slice(0, 3),
      address: next.settings.address || null,
      phone: next.settings.phone || null,
      bank_name: next.settings.bankName || null,
      bank_account_number: next.settings.bankAccountNumber || null,
      bank_account_holder: next.settings.bankAccountHolder || null,
      receipt_footer: next.settings.receiptFooter || null,
      default_theme: next.settings.defaultTheme || 'cream-peach',
      primary_color: next.settings.primaryColor || '#F27B66',
      secondary_color: next.settings.secondaryColor || '#38C992',
      updated_by: isUuid(activeUser.id) ? activeUser.id : null,
      updated_at: new Date().toISOString(),
    };
    if (next.settings.heroImageUrl && next.settings.heroImageUrl.startsWith('http')) {
      payload.logo_path = next.settings.heroImageUrl;
    }
    if (cachedSettingsRowId) {
      await run('Pengaturan Lembaga', () => db.from('institution_settings').update(payload).eq('id', cachedSettingsRowId!));
    } else {
      const {data: existing} = await db.from('institution_settings').select('id').limit(1);
      const id = existing?.[0]?.id;
      if (id) {
        cachedSettingsRowId = String(id);
        await run('Pengaturan Lembaga', () => db.from('institution_settings').update(payload).eq('id', cachedSettingsRowId!));
      } else {
        await run('Pengaturan Lembaga', () => db.from('institution_settings').insert(payload));
      }
    }
  }

  // 2. Quotes (hanya Admin)
  if (isAdminActor) {
    const qDiff = diffById(prev.quotes, next.quotes);
    for (const q of [...qDiff.added, ...qDiff.updated]) {
      const id = toUuid(q.id)!;
      await run('Kutipan Motivasi', () =>
        db.from('motivation_quotes').upsert({
          id,
          quote_text: q.quoteText,
          author: q.author || null,
          is_active: q.isActive,
          created_by: isUuid(activeUser.id) ? activeUser.id : null,
        })
      );
    }
    for (const q of qDiff.removed) {
      if (isUuid(q.id)) {
        await run('Hapus Kutipan', () => db.from('motivation_quotes').delete().eq('id', q.id));
      }
    }
  }

  // 3. Academic Years (hanya Admin; matikan is_active dulu bila berpindah agar tidak melanggar unique index)
  if (isAdminActor) {
    const yDiff = diffById(prev.academicYears, next.academicYears);
    const deactivatingYears = yDiff.updated.filter((y) => !y.isActive);
    const activatingYears = [...yDiff.added, ...yDiff.updated].filter((y) => y.isActive);
    const otherYears = [...yDiff.added, ...yDiff.updated].filter((y) => !y.isActive && !deactivatingYears.includes(y));
    for (const y of [...deactivatingYears, ...otherYears, ...activatingYears]) {
      const id = toUuid(y.id)!;
      await run(`Tahun Ajaran (${y.name})`, () =>
        db.from('academic_years').upsert({
          id,
          name: y.name,
          start_date: toSqlDate(y.startDate),
          end_date: toSqlDate(y.endDate),
          is_active: y.isActive,
        })
      );
    }
    for (const y of yDiff.removed) {
      if (isUuid(y.id)) {
        await run('Hapus Tahun Ajaran', () => db.from('academic_years').delete().eq('id', y.id));
      }
    }
  }

  // 4. Classes & Rooms (hanya Admin)
  if (isAdminActor) {
    const cDiff = diffById(prev.classes, next.classes);
    for (const c of [...cDiff.added, ...cDiff.updated]) {
      const id = toUuid(c.id)!;
      await run(`Kelas (${c.name})`, () =>
        db.from('classes').upsert({
          id,
          name: c.name,
          code: c.code || null,
          is_active: c.isActive,
        })
      );
    }
    for (const c of cDiff.removed) {
      if (isUuid(c.id)) await run('Hapus Kelas', () => db.from('classes').delete().eq('id', c.id));
    }

    const rDiff = diffById(prev.rooms, next.rooms);
    for (const r of [...rDiff.added, ...rDiff.updated]) {
      const id = toUuid(r.id)!;
      await run(`Kamar (${r.name})`, () =>
        db.from('rooms').upsert({
          id,
          name: r.name,
          code: r.code || null,
          is_active: r.isActive,
        })
      );
    }
    for (const r of rDiff.removed) {
      if (isUuid(r.id)) await run('Hapus Kamar', () => db.from('rooms').delete().eq('id', r.id));
    }
  }

  // 5. User Profiles (hanya Admin; user baru ditangani oleh createSupabaseAuthMember)
  if (isAdminActor) {
    const uDiff = diffById(prev.users, next.users);
    for (const u of uDiff.updated) {
      if (isUuid(u.id)) {
        await run(`Pengguna (${u.fullName})`, () =>
          db
            .from('user_profiles')
            .update({
              username: u.username,
              full_name: u.fullName,
              email: u.email,
              phone: u.phone || null,
              role: u.role,
              must_change_password: u.mustChangePassword,
              is_active: u.isActive,
              updated_at: new Date().toISOString(),
            })
            .eq('id', u.id)
        );
      }
    }
  }

  // 6. Students & Student Deposit Accounts (Petugas read-only pada data santri)
  if (isAdminActor) {
    const sDiff = diffById(prev.students, next.students);
    const prevStudentById = new Map(prev.students.map((st) => [st.id, st]));
    for (const s of [...sDiff.added, ...sDiff.updated]) {
      const id = toUuid(s.id)!;
      const qrToken = isUuid(s.qrToken) ? s.qrToken : genUuid();
      const prevStudent = prevStudentById.get(s.id);
      const isNew = !prevStudent;
      const studentBasePayload = {
        nik: s.nik,
        nis: s.nis,
        full_name: s.fullName,
        gender: s.gender,
        photo_path: s.photoUrl || '',
        qr_token: qrToken,
        address: s.address || null,
        class_id: toUuid(s.classId),
        room_id: toUuid(s.roomId),
        entry_year: s.entryYear || new Date().getFullYear(),
        guardian_name: s.guardianName || null,
        guardian_phone: s.guardianPhone || null,
        status: s.status,
        archive_reason: s.archiveReason || null,
        updated_at: new Date().toISOString(),
      };
      await run(`Santri (${s.fullName})`, () =>
        isNew
          ? db.from('students').insert({
              id,
              ...studentBasePayload,
              created_by: isUuid(activeUser.id) ? activeUser.id : null,
            })
          : db.from('students').update(studentBasePayload).eq('id', id)
      );
      if (isNew || prevStudent.depositBalance !== s.depositBalance) {
        await run(`Deposit Santri (${s.fullName})`, () =>
          db.from('student_deposit_accounts').upsert({
            student_id: id,
            balance: Math.max(0, Number(s.depositBalance || 0)),
            updated_at: new Date().toISOString(),
          })
        );
      }
    }
  }

  // 7. Monthly Rules & Bill Catalog (hanya Admin)
  if (isAdminActor) {
    const mrDiff = diffById(prev.monthlyRules, next.monthlyRules);
    for (const m of [...mrDiff.added, ...mrDiff.updated]) {
      const id = toUuid(m.id)!;
      const basePayload = {
        id,
        code: m.code,
        name: m.name,
        due_day: Math.min(28, Math.max(1, Number(m.dueDay || 10))),
        start_date: toSqlDate(m.startDate),
        deactivated_at: m.deactivatedAt ? toSqlDate(m.deactivatedAt) : null,
        amount: Math.max(0, Number(m.amount || 0)),
        target_all: Boolean(m.targetAll),
        target_class_ids: (m.targetClassIds || []).map((cid) => toUuid(cid)).filter(Boolean),
        target_room_ids: (m.targetRoomIds || []).map((rid) => toUuid(rid)).filter(Boolean),
        notes: m.notes || null,
        is_active: Boolean(m.isActive),
        created_by: isUuid(activeUser.id) ? activeUser.id : null,
        updated_at: new Date().toISOString(),
      };
      await run(`Aturan Bulanan (${m.name})`, async () => {
        const res = await db.from('monthly_billing_rules').upsert({
          ...basePayload,
          auto_publish: Boolean(m.autoPublish),
          auto_publish_day: m.autoPublish && m.autoPublishDay ? Number(m.autoPublishDay) : null,
          auto_publish_until_month: m.autoPublish && m.autoPublishUntilMonth ? m.autoPublishUntilMonth : null,
          pending_amount:
            m.pendingAmount !== undefined && m.pendingAmount !== null ? Math.max(0, Number(m.pendingAmount)) : null,
          pending_effective_from_month: m.pendingEffectiveFromMonth || null,
        });
        if (res.error && /column|schema cache/i.test(res.error.message)) {
          const autoOnly = await db.from('monthly_billing_rules').upsert({
            ...basePayload,
            auto_publish: Boolean(m.autoPublish),
            auto_publish_day: m.autoPublish && m.autoPublishDay ? Number(m.autoPublishDay) : null,
            auto_publish_until_month: m.autoPublish && m.autoPublishUntilMonth ? m.autoPublishUntilMonth : null,
          });
          if (autoOnly.error && /column|schema cache/i.test(autoOnly.error.message)) {
            return db.from('monthly_billing_rules').upsert(basePayload);
          }
          return autoOnly;
        }
        return res;
      });
    }

    const catDiff = diffById(prev.catalog, next.catalog);
    for (const cat of [...catDiff.added, ...catDiff.updated]) {
      const id = toUuid(cat.id)!;
      const baseCatPayload = {
        id,
        code: cat.code,
        name: cat.name,
        default_amount: Math.max(0, Number(cat.defaultAmount || 0)),
        is_active: Boolean(cat.isActive),
        notes: cat.notes || null,
        created_by: isUuid(activeUser.id) ? activeUser.id : null,
      };
      await run(`Katalog Tagihan (${cat.name})`, async () => {
        const res = await db.from('bill_catalog').upsert({
          ...baseCatPayload,
          created_date: cat.createdDate ? toSqlDate(cat.createdDate) : null,
          auto_publish: Boolean(cat.autoPublish),
          auto_publish_date: cat.autoPublish && cat.autoPublishDate ? toSqlDate(cat.autoPublishDate) : null,
          due_date: cat.dueDate ? toSqlDate(cat.dueDate) : null,
          target_all: cat.targetAll ?? true,
          target_class_ids: (cat.targetClassIds || []).map((cid) => toUuid(cid)).filter(Boolean),
          target_room_ids: (cat.targetRoomIds || []).map((rid) => toUuid(rid)).filter(Boolean),
        });
        if (res.error && /column|schema cache/i.test(res.error.message)) {
          const fallbackNoCreated = await db.from('bill_catalog').upsert({
            ...baseCatPayload,
            auto_publish: Boolean(cat.autoPublish),
            auto_publish_date: cat.autoPublish && cat.autoPublishDate ? toSqlDate(cat.autoPublishDate) : null,
            due_date: cat.dueDate ? toSqlDate(cat.dueDate) : null,
            target_all: cat.targetAll ?? true,
            target_class_ids: (cat.targetClassIds || []).map((cid) => toUuid(cid)).filter(Boolean),
            target_room_ids: (cat.targetRoomIds || []).map((rid) => toUuid(rid)).filter(Boolean),
          });
          if (fallbackNoCreated.error && /column|schema cache/i.test(fallbackNoCreated.error.message)) {
            return db.from('bill_catalog').upsert(baseCatPayload);
          }
          return fallbackNoCreated;
        }
        return res;
      });
    }
  }

  // 8. Concessions (hanya Admin)
  if (isAdminActor) {
    const cnDiff = diffById(prev.concessions, next.concessions);
    for (const cn of [...cnDiff.added, ...cnDiff.updated]) {
      const id = toUuid(cn.id)!;
      const baseConcession = {
        id,
        bill_category: cn.billCategory,
        monthly_rule_id: toUuid(cn.monthlyRuleId),
        catalog_id: toUuid(cn.catalogId),
        student_id: toUuid(cn.studentId),
        concession_type: cn.concessionType,
        value: Math.max(0.01, Number(cn.value || 0)),
        start_date: toSqlDate(cn.startDate),
        end_date: cn.endDate ? toSqlDate(cn.endDate) : null,
        is_active: Boolean(cn.isActive),
        notes: cn.notes || null,
        created_by: isUuid(activeUser.id) ? activeUser.id : null,
        updated_at: new Date().toISOString(),
      };
      await run('Keringanan', async () => {
        const res = await db.from('concession_rules').upsert({
          ...baseConcession,
          target_bill_id: toUuid(cn.targetBillId),
          source_type: cn.sourceType ?? 'satuan',
          concession_batch_id: cn.concessionBatchId || null,
        });
        if (res.error && /column|schema cache/i.test(res.error.message)) {
          const fallbackNoTargetBill = await db.from('concession_rules').upsert({
            ...baseConcession,
            source_type: cn.sourceType ?? 'satuan',
            concession_batch_id: cn.concessionBatchId || null,
          });
          if (fallbackNoTargetBill.error && /column|schema cache/i.test(fallbackNoTargetBill.error.message)) {
            return db.from('concession_rules').upsert(baseConcession);
          }
          return fallbackNoTargetBill;
        }
        return res;
      });
    }
  }

  // 9. Bills (jangan kirim net_amount karena GENERATED ALWAYS)
  // Gunakan UPDATE untuk tagihan existing agar tidak menuntut kebijakan INSERT RLS di Postgres.
  // Pembayaran rutin dicatat via RPC atomik `recordPaymentViaRpc` sehingga Petugas tidak menulis tabel bills langsung.
  if (isAdminActor) {
    const bDiff = diffById(prev.bills, next.bills);
    for (const b of bDiff.added) {
      const id = toUuid(b.id)!;
      const baseBillInsert = {
        id,
        student_id: toUuid(b.studentId),
        academic_year_id: toUuid(b.academicYearId),
        category: b.category,
        monthly_rule_id: toUuid(b.monthlyRuleId),
        catalog_id: toUuid(b.catalogId),
        title: b.title,
        period_month: b.periodMonth || null,
        base_amount: Math.max(0, Number(b.baseAmount || 0)),
        latest_amount: Math.max(0, Number(b.latestAmount || 0)),
        concession_amount: Math.max(0, Number(b.concessionAmount || 0)),
        paid_amount: Math.max(0, Number(b.paidAmount || 0)),
        due_date: toSqlDate(b.dueDate),
        status: b.status,
        updated_at: new Date().toISOString(),
      };
      await run(`Tagihan (${b.title})`, async () => {
        const res = await db.from('bills').insert({
          ...baseBillInsert,
          is_estimate: Boolean(b.isEstimate),
          created_date: b.createdDate ? toSqlDate(b.createdDate) : null,
          notes: b.notes || null,
        });
        if (res.error && /column|schema cache/i.test(res.error.message)) {
          const estOnly = await db.from('bills').insert({...baseBillInsert, is_estimate: Boolean(b.isEstimate)});
          if (estOnly.error && /column|schema cache/i.test(estOnly.error.message)) {
            return db.from('bills').insert(baseBillInsert);
          }
          return estOnly;
        }
        return res;
      });
    }
    for (const b of bDiff.updated) {
      const id = toUuid(b.id)!;
      const baseBillUpdate = {
        student_id: toUuid(b.studentId),
        academic_year_id: toUuid(b.academicYearId),
        category: b.category,
        monthly_rule_id: toUuid(b.monthlyRuleId),
        catalog_id: toUuid(b.catalogId),
        title: b.title,
        period_month: b.periodMonth || null,
        base_amount: Math.max(0, Number(b.baseAmount || 0)),
        latest_amount: Math.max(0, Number(b.latestAmount || 0)),
        concession_amount: Math.max(0, Number(b.concessionAmount || 0)),
        paid_amount: Math.max(0, Number(b.paidAmount || 0)),
        due_date: toSqlDate(b.dueDate),
        status: b.status,
        updated_at: new Date().toISOString(),
      };
      await run(`Tagihan (${b.title})`, async () => {
        const res = await db
          .from('bills')
          .update({
            ...baseBillUpdate,
            is_estimate: Boolean(b.isEstimate),
            created_date: b.createdDate ? toSqlDate(b.createdDate) : null,
            notes: b.notes || null,
          })
          .eq('id', id);
        if (res.error && /column|schema cache/i.test(res.error.message)) {
          const estOnly = await db.from('bills').update({...baseBillUpdate, is_estimate: Boolean(b.isEstimate)}).eq('id', id);
          if (estOnly.error && /column|schema cache/i.test(estOnly.error.message)) {
            return db.from('bills').update(baseBillUpdate).eq('id', id);
          }
          return estOnly;
        }
        return res;
      });
    }
  }

  // 10. Bill Nominal Changes
  const ncDiff = diffById(prev.nominalChanges, next.nominalChanges);
  for (const nc of ncDiff.added) {
    const id = toUuid(nc.id)!;
    const baseNcPayload = {
      id,
      monthly_rule_id: nc.billCategory === 'nonbulanan' ? null : toUuid(nc.monthlyRuleId),
      old_amount: Number(nc.oldAmount || 0),
      new_amount: Number(nc.newAmount || 0),
      effective_from_month: nc.effectiveFromMonth,
      effective_to_month: nc.effectiveToMonth || null,
      affected_bill_count: nc.affectedBillCount || 0,
      total_deposit_generated: nc.totalDepositGenerated || 0,
      notes: nc.notes || null,
      changed_by: resolveUserUuid(activeUser.id),
      created_at: toSqlTimestamp(nc.createdAt),
    };
    await run('Riwayat Perubahan Nominal', async () => {
      const res = await db.from('bill_nominal_changes').upsert({
        ...baseNcPayload,
        bill_category: nc.billCategory ?? 'bulanan',
        catalog_id: toUuid(nc.catalogId),
        effective_reference_label: nc.effectiveReferenceLabel || null,
      });
      if (res.error && /column|schema cache/i.test(res.error.message)) {
        if (nc.billCategory === 'nonbulanan') {
          return {data: null, error: null};
        }
        return db.from('bill_nominal_changes').upsert(baseNcPayload);
      }
      return res;
    });
  }

  // 11. Payments & Allocations (jangan kirim total_applied/total_allocated)
  // Gunakan UPDATE untuk pembatalan existing agar tidak terbentur kebijakan INSERT RLS.
  const pDiff = diffById(prev.payments, next.payments);
  for (const p of pDiff.added) {
    const id = toUuid(p.id)!;
    await run(`Pembayaran (${p.receiptNo})`, () =>
      db.from('payments').insert({
        id,
        receipt_no: p.receiptNo,
        student_id: toUuid(p.studentId),
        cashier_id: resolveUserUuid(p.cashierId),
        method: p.method,
        cash_amount: Math.max(0, Number(p.cashAmount || 0)),
        deposit_used: Math.max(0, Number(p.depositUsed || 0)),
        transfer_confirmed: Boolean(p.transferConfirmed),
        transfer_reference: p.transferReference || null,
        idempotency_key: p.idempotencyKey || id,
        status: p.status,
        notes: p.notes || null,
        paid_at: toSqlTimestamp(p.paidAt),
        cancelled_at: p.status === 'batal' ? new Date().toISOString() : null,
      })
    );
  }
  for (const p of pDiff.updated) {
    if (!isAdminActor) continue;
    const id = toUuid(p.id)!;
    await run(`Pembayaran (${p.receiptNo})`, () =>
      db
        .from('payments')
        .update({
          status: p.status,
          notes: p.notes || null,
          cancelled_at: p.status === 'batal' ? new Date().toISOString() : null,
        })
        .eq('id', id)
    );
  }
  for (const p of pDiff.added) {
    const pid = toUuid(p.id)!;
    if (p.allocations && p.allocations.length > 0) {
      await run(`Alokasi Pembayaran (${p.receiptNo})`, () =>
        db.from('payment_allocations').insert(
          p.allocations.map((a) => ({
            payment_id: pid,
            bill_id: toUuid(a.billId),
            amount_cash: Math.max(0, Number(a.amountCash || 0)),
            amount_deposit: Math.max(0, Number(a.amountDeposit || 0)),
          }))
        )
      );
    }
  }

  // 12. Payment Cancellations (pisahkan INSERT & UPDATE agar Admin review tidak terbentur policy INSERT Petugas)
  const cxlDiff = diffById(prev.cancellations, next.cancellations);
  for (const cxl of cxlDiff.added) {
    const id = toUuid(cxl.id)!;
    await run('Pengajuan Pembatalan', () =>
      db.from('payment_cancellation_requests').insert({
        id,
        payment_id: toUuid(cxl.paymentId),
        requested_by: resolveUserUuid(cxl.requestedById),
        reason: cxl.reason,
        status: cxl.status,
        created_at: toSqlTimestamp(cxl.createdAt),
      })
    );
  }
  for (const cxl of cxlDiff.updated) {
    if (!isAdminActor) continue;
    const id = toUuid(cxl.id)!;
    await run('Tinjauan Pembatalan', () =>
      db
        .from('payment_cancellation_requests')
        .update({
          status: cxl.status,
          reviewed_by: cxl.status !== 'menunggu' ? resolveUserUuid(activeUser.id) : null,
          review_notes: cxl.reviewNotes || null,
          reviewed_at: cxl.reviewedAt ? toSqlTimestamp(cxl.reviewedAt) : new Date().toISOString(),
        })
        .eq('id', id)
    );
  }

  // 13. Student Deposit Ledger
  const dlDiff = diffById(prev.depositLedger, next.depositLedger);
  for (const dl of dlDiff.added) {
    const id = toUuid(dl.id)!;
    const baseDl = {
      id,
      student_id: toUuid(dl.studentId),
      tx_type: dl.txType,
      amount: Math.max(0.01, Number(dl.amount || 0)),
      balance_before: Math.max(0, Number(dl.balanceBefore || 0)),
      balance_after: Math.max(0, Number(dl.balanceAfter || 0)),
      refund_method: dl.refundMethod || null,
      refund_reference: dl.refundReference || null,
      reason: dl.reason || '-',
      actor_id: resolveUserUuid(activeUser.id),
      created_at: toSqlTimestamp(dl.createdAt),
    };
    await run('Mutasi Deposit Santri', async () => {
      const res = await db.from('student_deposit_ledger').upsert({
        ...baseDl,
        refund_proof_url: dl.refundProofUrl || null,
      });
      if (res.error && /column|schema cache/i.test(res.error.message)) {
        return db.from('student_deposit_ledger').upsert(baseDl);
      }
      return res;
    });
  }

  // 14. Cash Accounts (hanya Admin yang boleh ubah saldo akun kas langsung)
  if (isAdminActor) {
    const caDiff = diffById(prev.cashAccounts, next.cashAccounts);
    for (const ca of caDiff.added) {
      const id = toUuid(ca.id)!;
      await run(`Akun Kas (${ca.label})`, () =>
        db.from('cash_accounts').insert({
          id,
          bucket_type: ca.bucketType,
          owner_user_id: toUuid(ca.ownerUserId),
          label: ca.label,
          bank_name: ca.bankName || null,
          account_number: ca.accountNumber || null,
          opening_balance: Number(ca.openingBalance || 0),
          current_balance: Number(ca.currentBalance || 0),
        })
      );
    }
    for (const ca of caDiff.updated) {
      const id = toUuid(ca.id)!;
      await run(`Akun Kas (${ca.label})`, () =>
        db
          .from('cash_accounts')
          .update({
            label: ca.label,
            bank_name: ca.bankName || null,
            account_number: ca.accountNumber || null,
            opening_balance: Number(ca.openingBalance || 0),
            current_balance: Number(ca.currentBalance || 0),
          })
          .eq('id', id)
      );
    }
  }

  const defaultCashId = toUuid(next.cashAccounts[0]?.id);

  // 15. Other Income (hanya Admin)
  if (isAdminActor) {
    const oiDiff = diffById(prev.otherIncome, next.otherIncome);
    for (const oi of oiDiff.added) {
      const id = toUuid(oi.id)!;
      const cashId = toUuid(oi.cashAccountId) || defaultCashId;
      if (!cashId) {
        errors.push('Pemasukan Lain: belum ada akun kas di database.');
        continue;
      }
      const baseOi = {
        id,
        category_label: oi.categoryLabel,
        amount: Math.max(0.01, Number(oi.amount || 0)),
        method: oi.method,
        cash_account_id: cashId,
        income_date: toSqlDate(oi.incomeDate),
        description: oi.description || oi.categoryLabel,
        created_by: resolveUserUuid(activeUser.id),
      };
      await run('Pemasukan Lain', async () => {
        const res = await db.from('other_income').insert({
          ...baseOi,
          receipt_proof_url: oi.receiptProofUrl || null,
        });
        if (res.error && /column|schema cache/i.test(res.error.message)) {
          return db.from('other_income').insert(baseOi);
        }
        return res;
      });
    }
  }

  // 16. Expenses + Expense Audit History (hanya Admin; pisahkan INSERT vs UPDATE)
  if (isAdminActor) {
    const exDiff = diffById(prev.expenses, next.expenses);
    for (const ex of exDiff.added) {
      const id = toUuid(ex.id)!;
      const cashId = toUuid(ex.cashAccountId) || defaultCashId;
      if (!cashId) {
        errors.push('Pengeluaran: belum ada akun kas di database.');
        continue;
      }
      const baseEx = {
        id,
        category_label: ex.categoryLabel,
        amount: Math.max(0.01, Number(ex.amount || 0)),
        method: ex.method,
        cash_account_id: cashId,
        expense_date: toSqlDate(ex.expenseDate),
        description: ex.description || ex.categoryLabel,
        status: ex.status,
        created_by: resolveUserUuid(ex.createdByName),
        approved_by: resolveUserUuid(ex.approvedByName),
        approved_at: toSqlTimestamp(ex.approvedAt),
        updated_at: new Date().toISOString(),
      };
      await run('Pengeluaran', async () => {
        const res = await db.from('expenses').insert({
          ...baseEx,
          receipt_proof_url: ex.receiptProofUrl || null,
        });
        if (res.error && /column|schema cache/i.test(res.error.message)) {
          return db.from('expenses').insert(baseEx);
        }
        return res;
      });
    }
    for (const ex of exDiff.updated) {
      const id = toUuid(ex.id)!;
      const cashId = toUuid(ex.cashAccountId) || defaultCashId;
      if (!cashId) {
        errors.push('Pengeluaran: belum ada akun kas di database.');
        continue;
      }
      await run('Perubahan Pengeluaran', () =>
        db
          .from('expenses')
          .update({
            category_label: ex.categoryLabel,
            amount: Math.max(0.01, Number(ex.amount || 0)),
            method: ex.method,
            cash_account_id: cashId,
            expense_date: toSqlDate(ex.expenseDate),
            description: ex.description || ex.categoryLabel,
            status: ex.status,
            updated_at: new Date().toISOString(),
          })
          .eq('id', id)
      );
    }
    for (const ex of [...exDiff.added, ...exDiff.updated]) {
      const prevEx = prev.expenses.find((x) => x.id === ex.id);
      const prevHistIds = new Set((prevEx?.history ?? []).map((h) => h.id));
      const newHist = (ex.history ?? []).filter((h) => !prevHistIds.has(h.id));
      if (newHist.length > 0) {
        const eid = toUuid(ex.id)!;
        await run('Histori Pengeluaran', () =>
          db.from('expense_audit_history').insert(
            newHist.map((h) => ({
              id: toUuid(h.id)!,
              expense_id: eid,
              action: h.action,
              actor_id: resolveUserUuid(h.actorName),
              reason: h.reason || '-',
              before_data: h.beforeAmount !== undefined ? {amount: h.beforeAmount} : null,
              after_data: h.afterAmount !== undefined ? {amount: h.afterAmount} : null,
              created_at: toSqlTimestamp(h.createdAt),
            }))
          )
        );
      }
    }
  }

  // 17. Cash Reconciliations (jangan kirim difference karena GENERATED ALWAYS)
  const rcDiff = diffById(prev.reconciliations, next.reconciliations);
  for (const rc of rcDiff.added) {
    const id = toUuid(rc.id)!;
    const cashId = toUuid(rc.cashAccountId) || defaultCashId;
    if (!cashId) continue;
    await run('Pencocokan Kas', () =>
      db.from('cash_reconciliations').upsert({
        id,
        cash_account_id: cashId,
        user_id: resolveUserUuid(rc.userName),
        system_balance: Number(rc.systemBalance || 0),
        actual_balance: Math.max(0, Number(rc.actualBalance || 0)),
        reason: rc.reason || null,
        reconciled_at: toSqlTimestamp(rc.reconciledAt),
      })
    );
  }

  // 18. Handovers (pisahkan INSERT & UPDATE agar Admin/Pimpinan dapat mengonfirmasi setoran tanpa bentrok policy INSERT)
  const hoDiff = diffById(prev.handovers, next.handovers);
  for (const ho of hoDiff.added) {
    const id = toUuid(ho.id)!;
    const fromAccId = toUuid(ho.fromAccountId) || defaultCashId;
    if (!fromAccId) continue;
    await run(`Setoran Kas (${ho.handoverNo})`, () =>
      db.from('handover_deposits').insert({
        id,
        handover_no: ho.handoverNo,
        stage: ho.stage,
        from_user_id: resolveUserUuid(ho.fromUserId),
        to_user_id: null,
        from_account_id: fromAccId,
        to_account_id: toUuid(ho.toAccountId),
        system_amount: Number(ho.systemAmount || 0),
        submitted_amount: Math.max(0.01, Number(ho.submittedAmount || 0)),
        status: ho.status,
        submitted_at: toSqlTimestamp(ho.submittedAt),
      })
    );
  }
  for (const ho of hoDiff.updated) {
    const id = toUuid(ho.id)!;
    await run(`Konfirmasi Setoran (${ho.handoverNo})`, () =>
      db
        .from('handover_deposits')
        .update({
          to_user_id: ho.status !== 'menunggu' ? resolveUserUuid(activeUser.id) : null,
          to_account_id: toUuid(ho.toAccountId),
          received_amount: ho.receivedAmount ?? null,
          difference: ho.difference ?? null,
          difference_reason: ho.differenceReason || null,
          status: ho.status,
          confirmed_at: ho.confirmedAt ? toSqlTimestamp(ho.confirmedAt) : new Date().toISOString(),
        })
        .eq('id', id)
    );
  }

  // 19. Notifications (pisahkan INSERT & UPDATE)
  const ntDiff = diffById(prev.notifications, next.notifications);
  for (const nt of ntDiff.added) {
    const id = toUuid(nt.id)!;
    await run('Notifikasi', () =>
      db.from('notifications').insert({
        id,
        role_target: nt.roleTarget || null,
        title: nt.title,
        body: nt.body,
        link_page: nt.linkPage || null,
        is_read: nt.isRead,
        created_at: toSqlTimestamp(nt.createdAt),
      })
    );
  }
  for (const nt of ntDiff.updated) {
    const id = toUuid(nt.id)!;
    await run('Update Notifikasi', () =>
      db.from('notifications').update({is_read: nt.isRead}).eq('id', id)
    );
  }

  // 20. Audit Logs
  const alDiff = diffById(prev.auditLogs, next.auditLogs);
  for (const al of alDiff.added) {
    const id = toUuid(al.id)!;
    await run('Audit Log', () =>
      db.from('audit_logs').insert({
        id,
        actor_id: resolveUserUuid(activeUser.id),
        actor_role: al.actorRole || activeUser.role,
        action: al.action,
        entity_table: al.entityTable || 'app',
        summary: al.summary,
        created_at: toSqlTimestamp(al.createdAt),
      })
    );
  }

  // 21. Backups (hanya Admin)
  if (isAdminActor) {
    const bkDiff = diffById(prev.backups, next.backups);
    for (const bk of [...bkDiff.added, ...bkDiff.updated]) {
      const id = toUuid(bk.id)!;
      await run('Backup', () =>
        db.from('backups').upsert({
          id,
          label: bk.label,
          format: bk.format || 'json-full',
          checksum_sha256: bk.checksum || null,
          verified: Boolean(bk.verified),
          verified_at: bk.verifiedAt ? toSqlTimestamp(bk.verifiedAt) : null,
          created_by: resolveUserUuid(activeUser.id),
          created_at: toSqlTimestamp(bk.createdAt),
        })
      );
    }
  }

  // 22. Reset Requests & Approvals (pisahkan INSERT & UPDATE agar Pimpinan/Petugas bisa menyetujui tanpa bentrok policy Admin)
  const rrDiff = diffById(prev.resetRequests, next.resetRequests);
  if (isAdminActor) {
    for (const rr of rrDiff.added) {
      const id = toUuid(rr.id)!;
      await run('Pengajuan Reset', () =>
        db.from('reset_requests').insert({
          id,
          requested_by: resolveUserUuid(rr.requestedByName),
          backup_id: toUuid(rr.backupId),
          reason: rr.reason,
          scope_summary: rr.scopeSummary,
          expires_at: toSqlTimestamp(rr.expiresAt),
          status: rr.status,
          created_at: toSqlTimestamp(rr.createdAt),
        })
      );
    }
    for (const rr of rrDiff.updated) {
      const id = toUuid(rr.id)!;
      await run('Status Reset', () =>
        db
          .from('reset_requests')
          .update({
            status: rr.status,
            executed_at: rr.executedAt ? toSqlTimestamp(rr.executedAt) : null,
          })
          .eq('id', id)
      );
    }
  }
  for (const rr of [...rrDiff.added, ...rrDiff.updated]) {
    const id = toUuid(rr.id)!;
    const prevReq = prev.resetRequests.find((x) => x.id === rr.id);
    const prevApprovers = new Set((prevReq?.approvals ?? []).map((a) => a.approverId));
    for (const ap of rr.approvals ?? []) {
      if (!prevApprovers.has(ap.approverId)) {
        await run('Persetujuan Reset', () =>
          db.from('reset_approvals').insert({
            reset_request_id: id,
            approver_id: resolveUserUuid(ap.approverId),
            approver_role: ap.approverRole,
            approved_at: toSqlTimestamp(ap.approvedAt),
          })
        );
      }
    }
  }

  // 23. Historical Archives
  const arDiff = diffById(prev.archives, next.archives);
  for (const ar of arDiff.added) {
    const id = toUuid(ar.id)!;
    await run('Arsip Historis', () =>
      db.from('historical_archives').upsert({
        id,
        archive_code: ar.archiveCode,
        label: ar.label,
        summary: {
          totalStudents: ar.totalStudents,
          retainedStudents: ar.retainedStudents,
          totalPayments: ar.totalPayments,
          totalExpenses: ar.totalExpenses,
        },
        payload: {
          archiveCode: ar.archiveCode,
          label: ar.label,
          createdAt: ar.createdAt,
        },
        created_by: resolveUserUuid(activeUser.id),
        created_at: toSqlTimestamp(ar.createdAt),
      })
    );
  }

  // 22. Pengajuan Koreksi Darurat Otomatisasi & Persetujuannya
  const prevEm = prev.emergencyEditRequests ?? [];
  const nextEm = next.emergencyEditRequests ?? [];
  const emDiff = diffById(prevEm, nextEm);
  if (isAdminActor) {
    for (const em of emDiff.added) {
      await run(`Koreksi Darurat (${em.targetName})`, () =>
        db.from('automation_emergency_requests').insert({
          id: toUuid(em.id)!,
          target_type: em.targetType,
          target_id: toUuid(em.targetId)!,
          target_name: em.targetName,
          current_amount: Math.max(0, Number(em.currentAmount || 0)),
          proposed_amount: Math.max(0, Number(em.proposedAmount || 0)),
          reason: em.reason,
          status: em.status,
          requested_by: resolveUserUuid(em.requestedById || activeUser.id),
          requested_by_name: em.requestedByName,
          created_at: toSqlTimestamp(em.createdAt),
        })
      );
    }
    for (const em of emDiff.updated) {
      await run(`Status Koreksi Darurat (${em.targetName})`, () =>
        db
          .from('automation_emergency_requests')
          .update({
            status: em.status,
            executed_by: em.executedAt ? resolveUserUuid(activeUser.id) : null,
            executed_at: em.executedAt ? toSqlTimestamp(em.executedAt) : null,
          })
          .eq('id', toUuid(em.id)!)
      );
    }
  }
  for (const em of [...emDiff.added, ...emDiff.updated]) {
    const oldEm = prevEm.find((x) => x.id === em.id);
    const oldApprovers = new Set((oldEm?.approvals ?? []).map((a) => a.approverId));
    const newApprovals = em.approvals.filter((a) => !oldApprovers.has(a.approverId));
    for (const ap of newApprovals) {
      await run('Persetujuan Koreksi Darurat', () =>
        db.from('automation_emergency_approvals').insert({
          request_id: toUuid(em.id)!,
          approver_id: resolveUserUuid(ap.approverId),
          approver_name: ap.approverName,
          approver_role: ap.approverRole,
          approved_at: toSqlTimestamp(ap.approvedAt),
        })
      );
    }
  }

  // Normalisasi seluruh ID baru di state lokal menjadi UUID asli agar update berikutnya konsisten
  const mapStr = (v: string) => toUuid(v) ?? v;
  const mapOpt = (v?: string) => (v ? toUuid(v) ?? v : undefined);

  const normalizedNext: AppStateSnapshot = {
    ...next,
    activeYearId: next.activeYearId ? mapStr(next.activeYearId) : '',
    quotes: next.quotes.map((q) => ({...q, id: mapStr(q.id)})),
    academicYears: next.academicYears.map((y) => ({...y, id: mapStr(y.id)})),
    classes: next.classes.map((c) => ({...c, id: mapStr(c.id)})),
    rooms: next.rooms.map((r) => ({...r, id: mapStr(r.id)})),
    students: next.students.map((s) => ({
      ...s,
      id: mapStr(s.id),
      qrToken: s.qrToken ? mapStr(s.qrToken) : genUuid(),
      classId: s.classId ? mapStr(s.classId) : '',
      roomId: s.roomId ? mapStr(s.roomId) : '',
    })),
    monthlyRules: next.monthlyRules.map((m) => ({
      ...m,
      id: mapStr(m.id),
      targetClassIds: (m.targetClassIds || []).map(mapStr),
      targetRoomIds: (m.targetRoomIds || []).map(mapStr),
    })),
    catalog: next.catalog.map((cat) => ({...cat, id: mapStr(cat.id)})),
    bills: next.bills.map((b) => ({
      ...b,
      id: mapStr(b.id),
      studentId: mapStr(b.studentId),
      academicYearId: b.academicYearId ? mapStr(b.academicYearId) : '',
      monthlyRuleId: mapOpt(b.monthlyRuleId),
      catalogId: mapOpt(b.catalogId),
    })),
    nominalChanges: next.nominalChanges.map((nc) => ({
      ...nc,
      id: mapStr(nc.id),
      monthlyRuleId: nc.monthlyRuleId ? mapStr(nc.monthlyRuleId) : '',
      catalogId: mapOpt(nc.catalogId),
    })),
    concessions: next.concessions.map((cn) => ({
      ...cn,
      id: mapStr(cn.id),
      monthlyRuleId: mapOpt(cn.monthlyRuleId),
      catalogId: mapOpt(cn.catalogId),
      studentId: mapOpt(cn.studentId),
    })),
    payments: next.payments.map((p) => ({
      ...p,
      id: mapStr(p.id),
      studentId: mapStr(p.studentId),
      allocations: (p.allocations || []).map((a) => ({...a, billId: mapStr(a.billId)})),
    })),
    cancellations: next.cancellations.map((cxl) => ({
      ...cxl,
      id: mapStr(cxl.id),
      paymentId: mapStr(cxl.paymentId),
    })),
    depositLedger: next.depositLedger.map((dl) => ({
      ...dl,
      id: mapStr(dl.id),
      studentId: mapStr(dl.studentId),
    })),
    cashAccounts: next.cashAccounts.map((ca) => ({...ca, id: mapStr(ca.id)})),
    otherIncome: next.otherIncome.map((oi) => ({
      ...oi,
      id: mapStr(oi.id),
      cashAccountId: oi.cashAccountId ? mapStr(oi.cashAccountId) : '',
    })),
    expenses: next.expenses.map((ex) => ({
      ...ex,
      id: mapStr(ex.id),
      cashAccountId: ex.cashAccountId ? mapStr(ex.cashAccountId) : '',
      history: (ex.history || []).map((h) => ({...h, id: mapStr(h.id)})),
    })),
    reconciliations: next.reconciliations.map((rc) => ({
      ...rc,
      id: mapStr(rc.id),
      cashAccountId: rc.cashAccountId ? mapStr(rc.cashAccountId) : '',
    })),
    handovers: next.handovers.map((ho) => ({
      ...ho,
      id: mapStr(ho.id),
      fromAccountId: ho.fromAccountId ? mapStr(ho.fromAccountId) : '',
      toAccountId: mapOpt(ho.toAccountId),
    })),
    notifications: next.notifications.map((nt) => ({...nt, id: mapStr(nt.id)})),
    auditLogs: next.auditLogs.map((al) => ({...al, id: mapStr(al.id)})),
    backups: next.backups.map((bk) => ({...bk, id: mapStr(bk.id)})),
    resetRequests: next.resetRequests.map((rr) => ({
      ...rr,
      id: mapStr(rr.id),
      backupId: mapStr(rr.backupId),
    })),
    emergencyEditRequests: (next.emergencyEditRequests ?? []).map((em) => ({
      ...em,
      id: mapStr(em.id),
      targetId: mapStr(em.targetId),
    })),
    archives: next.archives.map((ar) => ({...ar, id: mapStr(ar.id)})),
  };

  return {errors, syncedCount, normalizedNext};
}
