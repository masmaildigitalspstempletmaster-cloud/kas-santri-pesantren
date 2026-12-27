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

  const {error: profileError} = await supabase.from('user_profiles').insert({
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
  });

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
          appName: String(sRow.app_name || 'Sistem Pembayaran Santri'),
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
  const activeYearId = academicYears.find((y) => y.isActive)?.id ?? academicYears[0]?.id ?? '';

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
    deactivatedAt: m.deactivated_at ? String(m.deactivated_at) : undefined,
    amount: Number(m.amount ?? 0),
    targetAll: Boolean(m.target_all),
    targetClassIds: Array.isArray(m.target_class_ids) ? m.target_class_ids.map(String) : [],
    targetRoomIds: Array.isArray(m.target_room_ids) ? m.target_room_ids.map(String) : [],
    notes: String(m.notes || ''),
    isActive: Boolean(m.is_active),
  }));
  const ruleById = new Map<string, MonthlyBillingRule>();
  for (const r of monthlyRules) ruleById.set(r.id, r);

  const catalog: BillCatalogItem[] = catalogRows.map((c) => ({
    id: String(c.id),
    code: String(c.code || ''),
    name: String(c.name || ''),
    defaultAmount: Number(c.default_amount ?? 0),
    isActive: Boolean(c.is_active),
    notes: String(c.notes || ''),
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
    dueDate: String(b.due_date || ''),
    status: (b.status as Bill['status']) || 'belum_lunas',
  }));
  const billById = new Map<string, Bill>();
  for (const b of bills) billById.set(b.id, b);

  const nominalChanges: BillNominalChange[] = nominalChangeRows.map((n) => ({
    id: String(n.id),
    monthlyRuleId: String(n.monthly_rule_id || ''),
    ruleName: ruleById.get(String(n.monthly_rule_id))?.name ?? 'Tagihan Bulanan',
    oldAmount: Number(n.old_amount ?? 0),
    newAmount: Number(n.new_amount ?? 0),
    effectiveFromMonth: String(n.effective_from_month || ''),
    effectiveToMonth: n.effective_to_month ? String(n.effective_to_month) : undefined,
    affectedBillCount: Number(n.affected_bill_count ?? 0),
    totalDepositGenerated: Number(n.total_deposit_generated ?? 0),
    notes: String(n.notes || ''),
    changedByName: userNameById.get(String(n.changed_by)) ?? 'Admin',
    createdAt: String(n.created_at || ''),
  }));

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
      value: Number(c.value ?? 0
