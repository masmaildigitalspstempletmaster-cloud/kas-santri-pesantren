export type UserRole = 'pimpinan' | 'admin' | 'petugas';
export type ThemeMode = 'dark-plum' | 'soft-lavender' | 'cream-peach';
export type AmbienceMode = 'light' | 'dim' | 'dark';
export type ColorPaletteId =
  | 'coral-plum'
  | 'emerald-gold'
  | 'sapphire-teal'
  | 'indigo-violet'
  | 'amber-bronze'
  | 'rose-berry';
export type HeroRotationMode = 'sequential' | 'random';
export type ImageFocusPosition = 'top' | 'center' | 'bottom';
export type StoragePlanMode = 'free' | 'pro' | 'custom';

export interface HeroBannerImage {
  id: string;
  label: string;
  url: string;
  isDefault?: boolean;
  createdAt: string;
}
export type GenderType = 'L' | 'P';
export type StudentStatus = 'aktif' | 'lulus' | 'keluar' | 'arsip';
export type BillCategory = 'bulanan' | 'nonbulanan';
export type BillStatus = 'belum_lunas' | 'sebagian' | 'lunas' | 'batal';
export type PaymentMethod = 'tunai' | 'transfer' | 'deposit';
export type ConcessionType = 'nominal' | 'persentase';
export type DepositTxType =
  | 'bentuk_penurunan_nominal'
  | 'pakai_tagihan'
  | 'balik_pembatalan'
  | 'pengembalian'
  | 'koreksi';
export type ApprovalStatus = 'menunggu' | 'disetujui' | 'ditolak';
export type CashBucketType = 'tunai_petugas' | 'tunai_admin' | 'tunai_pimpinan' | 'bank_pesantren';
export type HandoverStage = 'petugas_ke_admin' | 'admin_ke_pimpinan';

export type NavPageId =
  | 'dashboard'
  | 'santri'
  | 'cetak_kartu'
  | 'kelas_kamar'
  | 'tahun_ajaran'
  | 'tagihan'
  | 'keringanan'
  | 'pembayaran'
  | 'riwayat_transaksi'
  | 'pembatalan'
  | 'deposit'
  | 'pemasukan'
  | 'pengeluaran'
  | 'kas_setoran'
  | 'pencocokan_kas'
  | 'laporan'
  | 'pusat_persetujuan'
  | 'pemberitahuan'
  | 'pengguna'
  | 'pengaturan'
  | 'backup_reset'
  | 'audit'
  | 'profil';

export interface InstitutionSettings {
  appName: string;
  institutionName: string;
  institutionCode: string; // 3 uppercase letters
  address: string;
  phone: string;
  bankName: string;
  bankAccountNumber: string;
  bankAccountHolder: string;
  receiptFooter: string;
  defaultTheme: ThemeMode;
  primaryColor: string;
  secondaryColor: string;
  heroImageUrl?: string;
  heroImageGallery?: HeroBannerImage[];
  heroRotationMode?: HeroRotationMode;
  heroImagePosition?: ImageFocusPosition;
  bottomBannerEnabled?: boolean;
  bottomBannerImageUrl?: string;
  bottomBannerImagePosition?: ImageFocusPosition;
  bottomBannerCaption?: string;
  storagePlan?: StoragePlanMode;
  storageDbLimitMB?: number;
  storageBucketLimitMB?: number;
}

export interface UserProfile {
  id: string;
  username: string;
  fullName: string;
  email: string;
  phone?: string;
  role: UserRole;
  isFirstAdmin?: boolean;
  mustChangePassword: boolean;
  isActive: boolean;
}

export interface AcademicYear {
  id: string;
  name: string;
  startDate: string;
  endDate: string;
  isActive: boolean;
}

export interface GroupItem {
  id: string;
  name: string;
  code: string;
  isActive: boolean;
}

export interface Student {
  id: string;
  nik: string;
  nis: string;
  fullName: string;
  gender: GenderType;
  photoUrl?: string;
  qrToken: string;
  address: string;
  classId: string;
  roomId: string;
  entryYear: number;
  guardianName: string;
  guardianPhone: string;
  status: StudentStatus;
  archiveReason?: string;
  depositBalance: number;
}

export interface MonthlyBillingRule {
  id: string;
  code: string;
  name: string;
  dueDay: number;
  startDate: string;
  createdDate?: string; // YYYY-MM-DD
  deactivatedAt?: string;
  amount: number;
  pendingAmount?: number;
  pendingEffectiveFromMonth?: string; // YYYY-MM
  targetAll: boolean;
  targetClassIds: string[];
  targetRoomIds: string[];
  notes: string;
  isActive: boolean;
  autoPublish?: boolean;
  autoPublishDay?: number;
  autoPublishUntilMonth?: string; // YYYY-MM
}

export interface BillCatalogItem {
  id: string;
  code: string;
  name: string;
  defaultAmount: number;
  createdDate?: string; // YYYY-MM-DD
  isActive: boolean;
  notes: string;
  autoPublish?: boolean;
  autoPublishDate?: string; // YYYY-MM-DD
  dueDate?: string; // YYYY-MM-DD
  targetAll?: boolean;
  targetClassIds?: string[];
  targetRoomIds?: string[];
}

export interface EmergencyEditApproval {
  approverId: string;
  approverName: string;
  approverRole: UserRole;
  approvedAt: string;
}

export interface EmergencyEditRequest {
  id: string;
  targetType: 'monthly_rule' | 'bill_catalog';
  targetId: string;
  targetName: string;
  currentAmount: number;
  proposedAmount: number;
  reason: string;
  status: 'menunggu_persetujuan' | 'siap_eksekusi' | 'selesai' | 'dibatalkan';
  requestedById?: string;
  requestedByName: string;
  approvals: EmergencyEditApproval[];
  executedAt?: string;
  createdAt: string;
}

export interface Bill {
  id: string;
  studentId: string;
  academicYearId: string;
  category: BillCategory;
  monthlyRuleId?: string;
  catalogId?: string;
  title: string;
  periodMonth?: string; // YYYY-MM
  baseAmount: number;
  latestAmount: number;
  concessionAmount: number;
  paidAmount: number;
  createdDate?: string; // YYYY-MM-DD
  dueDate: string;
  notes?: string;
  status: BillStatus;
  isEstimate?: boolean;
}

export interface BillNominalChange {
  id: string;
  billCategory?: BillCategory;
  monthlyRuleId: string;
  catalogId?: string;
  ruleName: string;
  oldAmount: number;
  newAmount: number;
  effectiveFromMonth: string;
  effectiveToMonth?: string;
  effectiveReferenceLabel?: string;
  affectedBillCount: number;
  totalDepositGenerated: number;
  notes: string;
  changedByName: string;
  createdAt: string;
}

export type ConcessionInactiveReason = 'manual' | 'masa_berakhir' | 'lunas_otomatis';

export interface ConcessionRule {
  id: string;
  billCategory: BillCategory;
  monthlyRuleId?: string;
  catalogId?: string;
  targetBillId?: string;
  billName: string;
  studentId?: string;
  targetLabel: string;
  concessionType: ConcessionType;
  value: number;
  startDate: string;
  endDate?: string;
  isActive: boolean;
  inactiveReason?: ConcessionInactiveReason;
  lockedPermanent?: boolean;
  isWaiver?: boolean;
  notes: string;
  sourceType?: 'satuan' | 'massal';
  concessionBatchId?: string;
}

export interface PaymentAllocation {
  billId: string;
  billTitle: string;
  periodMonth?: string;
  amountCash: number;
  amountDeposit: number;
}

export interface Payment {
  id: string;
  receiptNo: string;
  studentId: string;
  studentName: string;
  studentNis: string;
  cashierId: string;
  cashierName: string;
  method: PaymentMethod;
  cashAmount: number;
  depositUsed: number;
  transferConfirmed: boolean;
  transferReference?: string;
  transferProofUrl?: string;
  hasEstimatedMonthly?: boolean;
  idempotencyKey: string;
  status: 'sah' | 'batal';
  notes?: string;
  paidAt: string;
  allocations: PaymentAllocation[];
}

export interface CancellationRequest {
  id: string;
  paymentId: string;
  receiptNo: string;
  studentName: string;
  amount: number;
  requestedById: string;
  requestedByName: string;
  reason: string;
  status: ApprovalStatus;
  reviewedByName?: string;
  reviewNotes?: string;
  createdAt: string;
  reviewedAt?: string;
}

export interface DepositLedgerEntry {
  id: string;
  studentId: string;
  studentName: string;
  txType: DepositTxType;
  amount: number;
  balanceBefore: number;
  balanceAfter: number;
  refundMethod?: PaymentMethod;
  refundReference?: string;
  refundProofUrl?: string;
  reason: string;
  actorName: string;
  createdAt: string;
}

export interface CashAccount {
  id: string;
  bucketType: CashBucketType;
  ownerUserId?: string;
  ownerName?: string;
  label: string;
  bankName?: string;
  accountNumber?: string;
  openingBalance: number;
  currentBalance: number;
}

export interface OtherIncome {
  id: string;
  categoryLabel: string;
  amount: number;
  method: 'tunai' | 'transfer';
  cashAccountId: string;
  incomeDate: string;
  description: string;
  receiptProofUrl?: string;
  createdByName: string;
}

export interface ExpenseAuditEntry {
  id: string;
  action: 'buat_sah' | 'ubah' | 'batalkan';
  actorName: string;
  reason: string;
  beforeAmount?: number;
  afterAmount?: number;
  createdAt: string;
}

export interface Expense {
  id: string;
  categoryLabel: string;
  amount: number;
  method: 'tunai' | 'transfer';
  cashAccountId: string;
  expenseDate: string;
  description: string;
  receiptProofUrl?: string;
  status: 'sah' | 'koreksi' | 'batal';
  createdByName: string;
  approvedByName: string;
  approvedAt: string;
  history: ExpenseAuditEntry[];
}

export interface CashReconciliation {
  id: string;
  cashAccountId: string;
  accountLabel: string;
  userName: string;
  systemBalance: number;
  actualBalance: number;
  difference: number;
  reason: string;
  reconciledAt: string;
}

export interface HandoverDeposit {
  id: string;
  handoverNo: string;
  stage: HandoverStage;
  fromUserId: string;
  fromUserName: string;
  toUserName?: string;
  fromAccountId: string;
  toAccountId?: string;
  method?: 'tunai' | 'transfer';
  proofUrl?: string;
  transferReference?: string;
  gpsLat?: number;
  gpsLng?: number;
  locationLabel?: string;
  notes?: string;
  balanceMovedAtSubmit?: boolean;
  rejectedReason?: string;
  systemAmount: number;
  submittedAmount: number;
  receivedAmount?: number;
  difference?: number;
  differenceReason?: string;
  status: ApprovalStatus;
  submittedAt: string;
  confirmedAt?: string;
}

export interface MotivationQuote {
  id: string;
  quoteText: string;
  author: string;
  isActive: boolean;
}

export interface AppNotification {
  id: string;
  roleTarget?: UserRole;
  title: string;
  body: string;
  linkPage?: NavPageId;
  isRead: boolean;
  createdAt: string;
}

export interface AuditLog {
  id: string;
  actorName: string;
  actorRole: UserRole;
  action: string;
  entityTable: string;
  summary: string;
  createdAt: string;
}

export interface BackupRecord {
  id: string;
  label: string;
  format: string;
  verified: boolean;
  verifiedAt?: string;
  checksum: string;
  createdByName: string;
  createdAt: string;
}

export interface ResetApproval {
  approverId: string;
  approverName: string;
  approverRole: UserRole;
  approvedAt: string;
}

export interface ResetRequest {
  id: string;
  requestedByName: string;
  backupId: string;
  reason: string;
  scopeSummary: string;
  createdAt: string;
  expiresAt: string; // +24 jam
  status: 'menunggu_persetujuan' | 'siap_eksekusi' | 'selesai' | 'kedaluwarsa' | 'dibatalkan';
  approvals: ResetApproval[];
  executedAt?: string;
}

export interface HistoricalArchive {
  id: string;
  archiveCode: string;
  label: string;
  totalStudents: number;
  retainedStudents: number;
  totalPayments: number;
  totalExpenses: number;
  createdAt: string;
}

export interface AppStateSnapshot {
  settings: InstitutionSettings;
  users: UserProfile[];
  quotes: MotivationQuote[];
  academicYears: AcademicYear[];
  activeYearId: string;
  classes: GroupItem[];
  rooms: GroupItem[];
  students: Student[];
  monthlyRules: MonthlyBillingRule[];
  catalog: BillCatalogItem[];
  bills: Bill[];
  nominalChanges: BillNominalChange[];
  concessions: ConcessionRule[];
  payments: Payment[];
  cancellations: CancellationRequest[];
  depositLedger: DepositLedgerEntry[];
  cashAccounts: CashAccount[];
  otherIncome: OtherIncome[];
  expenses: Expense[];
  reconciliations: CashReconciliation[];
  handovers: HandoverDeposit[];
  notifications: AppNotification[];
  auditLogs: AuditLog[];
  backups: BackupRecord[];
  resetRequests: ResetRequest[];
  emergencyEditRequests?: EmergencyEditRequest[];
  archives: HistoricalArchive[];
}
