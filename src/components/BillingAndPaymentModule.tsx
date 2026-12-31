import React, {useEffect, useMemo, useRef, useState} from 'react';
import {
  AlertTriangle,
  Archive,
  ArrowRight,
  Ban,
  Banknote,
  Calendar,
  CalendarClock,
  CalendarPlus,
  CheckCircle2,
  ChevronRight,
  Clock,
  CreditCard,
  Eye,
  FileSpreadsheet,
  HandCoins,
  ImagePlus,
  Info,
  Lock,
  Percent,
  Plus,
  Power,
  Printer,
  Receipt,
  Search,
  ShieldAlert,
  Sparkles,
  Trash2,
  Undo2,
  Users,
  Wallet,
} from 'lucide-react';
import type {
  AppStateSnapshot,
  Bill,
  BillCatalogItem,
  ConcessionType,
  EmergencyEditRequest,
  MonthlyBillingRule,
  Payment,
  PaymentAllocation,
  PaymentMethod,
  Student,
  UserProfile,
} from '../types';
import {
  formatDateWIB,
  formatIDR,
  generateReceiptNo,
  getBillNetAmount,
  getBillRemaining,
  isBillOverdue,
  makeId,
  matchesStudentTarget,
} from '../lib/format';
import {BottomSheet, DepositAmanahIcon, MagneticButton, PageInfoCard, SegmentedControl} from './MotionUI';
import {AppPageShell, CompactFilterSelect, PageFilterBar, SubmenuDropdownBar} from './PageShell';
import {RowDetailModal, type RowDetailData} from './RowDetailModal';
import {Field} from './StudentsModule';
import {StudentDetailSheet} from './StudentDetailSheet';
import {StudentSearchSelector} from './StudentSearchSelector';
import {useActionFeedback} from './ActionFeedback';
import {computeBillSummaryStats} from '../lib/billingStats';
import {
  canPublishMonthlyRule,
  classifyBillKind,
  computeBillStatusAfterPayment,
  doesConcessionApplyToPeriod,
  getLocalTodayISO,
  PRA_TERBIT_DISCLAIMER,
  resolveAppBrandName,
  validateConcessionForm,
  validateNonMonthlyCatalogForm,
  validatePaymentSubmission,
  type BillKindFilter,
  type RpcEstimatedBillInput,
} from '../lib/paymentHelpers';
import {uploadTransferProofFile} from '../lib/supabaseSync';
import {
  addMonthsToYM,
  computeFirstAutoPublishDate,
  computeMonthlyConcessionDiscount,
  computePaymentEstimateState,
  formatDisplayBillTitle,
  formatIndonesianDateShort,
  formatIndonesianMonth,
  getEffectiveMonthlyAmountForMonth,
  getTodayWIBISO,
  isBillEstimateStatus,
  isCatalogAutoLocked,
  isManualPublishBeforeAutoDay,
  isMonthlyRuleAutoLocked,
  isPeriodCoveredByAutoPublish,
  validateCatalogAutoPublishConfig,
  validateMonthlyAutoPublishConfig,
} from '../lib/automationHelpers';
import {SmoothHeight} from './SmoothMotion';
import {TagihanFabMenu, type TagihanFabActionId} from './TagihanFabMenu';
import {
  NominalChangeModal,
  type CatalogNominalSubmitPayload,
  type MonthlyNominalSubmitPayload,
} from './NominalChangeModal';
import {buildMultiMonthEntries, MultiMonthPaymentPanel} from './MultiMonthPaymentPanel';
import {FloatingActionButton} from './ReusableFab';
import {EntityNameWithEye, useQuickEntity} from './QuickEntityPopover';

export interface RecordPaymentInput {
  studentId: string;
  studentName: string;
  studentNis: string;
  method: PaymentMethod;
  allocations: PaymentAllocation[];
  cashDue: number;
  depositApplied: number;
  idempotencyKey: string;
  transferConfirmed: boolean;
  transferReference?: string;
  transferProofUrl?: string;
  estimatedBills?: RpcEstimatedBillInput[];
  notes?: string;
}

interface ModuleProps {
  state: AppStateSnapshot;
  user: UserProfile;
  onUpdate: (updater: (prev: AppStateSnapshot) => AppStateSnapshot, toast?: string) => void;
  onRecordPayment?: (input: RecordPaymentInput) => Promise<Payment>;
  preselectedStudentId?: string | null;
  onConsumePreselectedStudent?: () => void;
  onPayStudent?: (studentId: string) => void;
  preselectedConcessionStudentId?: string | null;
  onConsumePreselectedConcessionStudent?: () => void;
}

/* ==========================================================================
   HALAMAN TAGIHAN (Bulanan, Katalog, Penugasan OR/AND, Perubahan Nominal)
   ========================================================================== */
export const TagihanPage: React.FC<ModuleProps> = ({state, user, onUpdate}) => {
  const {notify} = useActionFeedback();
  const isAdmin = user.role === 'admin';
  const [tab, setTab] = useState<'daftar' | 'bulanan' | 'nonbulanan' | 'ubah_nominal'>('daftar');
  const [detailRow, setDetailRow] = useState<RowDetailData | null>(null);

  const todayISO = useMemo(() => getLocalTodayISO(), []);
  const currentMonth = useMemo(() => todayISO.slice(0, 7), [todayISO]);

  // Filter daftar tagihan
  const [billSearch, setBillSearch] = useState('');
  const [billStatusFilter, setBillStatusFilter] = useState<'all' | 'belum_lunas' | 'sebagian' | 'tunggakan' | 'lunas' | 'terkunci' | 'arsip'>('all');
  const [billKindFilter, setBillKindFilter] = useState<BillKindFilter>('all');

  // Form tagihan satuan manual & semua modal aksi dari tombol + kanan bawah (A.9)
  const [fabOpen, setFabOpen] = useState(false);
  const [manualOpen, setManualOpen] = useState(false);
  const [monthlyFormOpen, setMonthlyFormOpen] = useState(false);
  const [catalogFormOpen, setCatalogFormOpen] = useState(false);
  const [assignFormOpen, setAssignFormOpen] = useState(false);
  const [nominalModalOpen, setNominalModalOpen] = useState(false);
  const [ncSearch, setNcSearch] = useState('');
  const [ncKindFilter, setNcKindFilter] = useState<'all' | 'bulanan' | 'nonbulanan'>('all');
  const [manualStudentId, setManualStudentId] = useState(state.students.find((s) => s.status === 'aktif')?.id ?? '');
  const [manualDetailStudent, setManualDetailStudent] = useState<Student | null>(null);
  const [manualTitle, setManualTitle] = useState('');
  const [manualAmount, setManualAmount] = useState('250000');
  const [manualDue, setManualDue] = useState(todayISO);

  // Form buat aturan bulanan baru
  const [mName, setMName] = useState('');
  const [mCode, setMCode] = useState('');
  const [mAmount, setMAmount] = useState('350000');
  const [mDueDay, setMDueDay] = useState('10');
  const [mStartDate, setMStartDate] = useState(todayISO);
  const [mTargetAll, setMTargetAll] = useState(true);
  const [mSelClasses, setMSelClasses] = useState<string[]>([]);
  const [mSelRooms, setMSelRooms] = useState<string[]>([]);
  const [mNotes, setMNotes] = useState('');
  const [mError, setMError] = useState('');
  const [mWarnField, setMWarnField] = useState<'' | 'name' | 'code' | 'amount' | 'startDate' | 'autoPublishDay' | 'autoPublishUntilMonth'>('');
  const [mAutoPublish, setMAutoPublish] = useState(false);
  const [mAutoPublishDay, setMAutoPublishDay] = useState('1');
  const [mAutoPublishUntilMonth, setMAutoPublishUntilMonth] = useState(() => addMonthsToYM(currentMonth, 6));
  const [pendingMonthlyRule, setPendingMonthlyRule] = useState<MonthlyBillingRule | null>(null);
  const [monthlyConfirmChecked, setMonthlyConfirmChecked] = useState(false);
  const [earlyPublishRule, setEarlyPublishRule] = useState<MonthlyBillingRule | null>(null);
  const [ruleAutoSetupTarget, setRuleAutoSetupTarget] = useState<MonthlyBillingRule | null>(null);
  const [ruleSetupDay, setRuleSetupDay] = useState('1');
  const [ruleSetupUntil, setRuleSetupUntil] = useState(() => addMonthsToYM(currentMonth, 6));
  const [ruleSetupChecked, setRuleSetupChecked] = useState(false);
  const [genMonth, setGenMonth] = useState(currentMonth);

  // Filter data aturan tagihan bulanan (A.3 & A.4)
  const [mListSearch, setMListSearch] = useState('');
  const [mListStatus, setMListStatus] = useState<'all' | 'aktif' | 'terkunci' | 'arsip'>('all');

  // Form tambah katalog tagihan nonbulanan (A.8, A.9, B.12–B.14)
  const [newCatName, setNewCatName] = useState('');
  const [newCatCode, setNewCatCode] = useState('');
  const [newCatAmount, setNewCatAmount] = useState('');
  const [newCatNotes, setNewCatNotes] = useState('');
  const [newCatAutoPublish, setNewCatAutoPublish] = useState(false);
  const [newCatAutoDate, setNewCatAutoDate] = useState(todayISO);
  const [newCatDueDate, setNewCatDueDate] = useState(todayISO);
  const [newCatTargetAll, setNewCatTargetAll] = useState(true);
  const [newCatClasses, setNewCatClasses] = useState<string[]>([]);
  const [newCatRooms, setNewCatRooms] = useState<string[]>([]);
  const [pendingCatalogItem, setPendingCatalogItem] = useState<BillCatalogItem | null>(null);
  const [catalogConfirmChecked, setCatalogConfirmChecked] = useState(false);
  const [catError, setCatError] = useState('');
  const [catWarnField, setCatWarnField] = useState<'' | 'name' | 'code' | 'defaultAmount' | 'autoPublishDate' | 'dueDate'>('');
  const catNameRef = useRef<HTMLInputElement>(null);
  const catCodeRef = useRef<HTMLInputElement>(null);
  const catAmountRef = useRef<HTMLInputElement>(null);

  // Form terbitkan tagihan nonbulanan (B.8, B.9, B.11)
  const [catId, setCatId] = useState(state.catalog.find((c) => c.isActive)?.id ?? state.catalog[0]?.id ?? '');
  const [assignTitle, setAssignTitle] = useState('');
  const [assignAmount, setAssignAmount] = useState('');
  const [assignDue, setAssignDue] = useState(todayISO);
  const [targetAll, setTargetAll] = useState(true);
  const [selClasses, setSelClasses] = useState<string[]>([]);
  const [selRooms, setSelRooms] = useState<string[]>([]);

  // Filter daftar tagihan nonbulanan (A.3 & A.12)
  const [nbListSearch, setNbListSearch] = useState('');
  const [nbListStatus, setNbListStatus] = useState<'all' | 'aktif' | 'terkunci' | 'arsip'>('all');

  // Form perubahan nominal (pratinjau dampak -> deposit & keringanan % terbaru)
  const [ruleId, setRuleId] = useState(state.monthlyRules[0]?.id ?? '');
  const [newAmt, setNewAmt] = useState('300000');
  const [effFrom, setEffFrom] = useState(currentMonth);
  const [changeNotes, setChangeNotes] = useState('');

  // Modal Pengajuan Koreksi Darurat (B.7 — wajib semua Pimpinan + 2 Petugas)
  const [emergencyTarget, setEmergencyTarget] = useState<{
    type: 'monthly_rule' | 'bill_catalog';
    id: string;
    name: string;
    currentAmount: number;
  } | null>(null);
  const [emergencyAmount, setEmergencyAmount] = useState('');
  const [emergencyReason, setEmergencyReason] = useState('');

  // Sinkronisasi state dropdown saat data Supabase selesai dimuat atau katalog diarsipkan
  useEffect(() => {
    const activeItems = state.catalog.filter((c) => c.isActive);
    if (!catId || !activeItems.some((c) => c.id === catId)) {
      const next = activeItems[0];
      setCatId(next?.id ?? '');
      setAssignAmount(next ? String(next.defaultAmount || 0) : '');
    }
  }, [state.catalog, catId]);

  useEffect(() => {
    if ((!ruleId || !state.monthlyRules.some((r) => r.id === ruleId)) && state.monthlyRules[0]) {
      setRuleId(state.monthlyRules[0].id);
      setNewAmt(String(state.monthlyRules[0].amount || 0));
    }
  }, [state.monthlyRules, ruleId]);

  useEffect(() => {
    const firstActive = state.students.find((s) => s.status === 'aktif');
    if ((!manualStudentId || !state.students.some((s) => s.id === manualStudentId)) && firstActive) {
      setManualStudentId(firstActive.id);
    }
  }, [state.students, manualStudentId]);

  const studentMap = useMemo(() => new Map(state.students.map((s) => [s.id, s])), [state.students]);

  const todayWIB = useMemo(() => getTodayWIBISO(), []);
  const lockedMonthlyRuleIds = useMemo(
    () => new Set(state.monthlyRules.filter((r) => isMonthlyRuleAutoLocked(r, todayWIB)).map((r) => r.id)),
    [state.monthlyRules, todayWIB]
  );
  const lockedCatalogIds = useMemo(
    () => new Set(state.catalog.filter((c) => isCatalogAutoLocked(c, todayWIB)).map((c) => c.id)),
    [state.catalog, todayWIB]
  );

  const isBillLocked = (b: Bill) =>
    Boolean((b.monthlyRuleId && lockedMonthlyRuleIds.has(b.monthlyRuleId)) || (b.catalogId && lockedCatalogIds.has(b.catalogId)));

  const filteredBills = useMemo(() => {
    const q = billSearch.trim().toLowerCase();
    return state.bills.filter((b) => {
      if (billStatusFilter === 'arsip') {
        if (b.status !== 'batal') return false;
      } else if (b.status === 'batal') {
        return false;
      }
      if (billKindFilter !== 'all' && classifyBillKind(b) !== billKindFilter) return false;
      if (billStatusFilter === 'tunggakan' && !isBillOverdue(b)) return false;
      if (billStatusFilter === 'belum_lunas' && b.status !== 'belum_lunas') return false;
      if (billStatusFilter === 'sebagian' && b.status !== 'sebagian') return false;
      if (billStatusFilter === 'lunas' && b.status !== 'lunas') return false;
      if (billStatusFilter === 'terkunci' && !isBillLocked(b)) return false;
      if (!q) return true;
      const st = studentMap.get(b.studentId);
      return (
        b.title.toLowerCase().includes(q) ||
        (b.periodMonth ?? '').toLowerCase().includes(q) ||
        (st?.fullName ?? '').toLowerCase().includes(q) ||
        (st?.nis ?? '').toLowerCase().includes(q) ||
        (st?.nik ?? '').toLowerCase().includes(q)
      );
    });
  }, [state.bills, billSearch, billKindFilter, billStatusFilter, studentMap, lockedMonthlyRuleIds, lockedCatalogIds]);

  const classMap = useMemo(() => new Map(state.classes.map((c) => [c.id, c.name])), [state.classes]);
  const roomMap = useMemo(() => new Map(state.rooms.map((r) => [r.id, r.name])), [state.rooms]);

  const filteredMonthlyRules = useMemo(() => {
    const q = mListSearch.trim().toLowerCase();
    return state.monthlyRules.filter((r) => {
      if (mListStatus === 'aktif' && !r.isActive) return false;
      if (mListStatus === 'arsip' && r.isActive) return false;
      if (mListStatus === 'terkunci' && !isMonthlyRuleAutoLocked(r, todayWIB)) return false;
      if (!q) return true;
      return (
        r.name.toLowerCase().includes(q) ||
        r.code.toLowerCase().includes(q) ||
        (r.notes ?? '').toLowerCase().includes(q)
      );
    });
  }, [state.monthlyRules, mListSearch, mListStatus, todayWIB]);

  const filteredCatalogItems = useMemo(() => {
    const q = nbListSearch.trim().toLowerCase();
    return state.catalog.filter((c) => {
      if (nbListStatus === 'aktif' && !c.isActive) return false;
      if (nbListStatus === 'arsip' && c.isActive) return false;
      if (nbListStatus === 'terkunci' && !isCatalogAutoLocked(c, todayWIB)) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.code.toLowerCase().includes(q) ||
        (c.notes ?? '').toLowerCase().includes(q)
      );
    });
  }, [state.catalog, nbListSearch, nbListStatus, todayWIB]);

  const lockedBillCount = useMemo(
    () => state.bills.filter((b) => b.status !== 'batal' && isBillLocked(b)).length,
    [state.bills, lockedMonthlyRuleIds, lockedCatalogIds]
  );
  const lockedRuleCount = lockedMonthlyRuleIds.size;
  const lockedCatalogCount = lockedCatalogIds.size;
  const activeCatalogCount = useMemo(() => state.catalog.filter((c) => c.isActive).length, [state.catalog]);
  const archivedCatalogCount = useMemo(() => state.catalog.filter((c) => !c.isActive).length, [state.catalog]);
  const activeRuleCount = useMemo(() => state.monthlyRules.filter((r) => r.isActive).length, [state.monthlyRules]);
  const archivedRuleCount = useMemo(() => state.monthlyRules.filter((r) => !r.isActive).length, [state.monthlyRules]);
  const archivedBillCount = useMemo(() => state.bills.filter((b) => b.status === 'batal').length, [state.bills]);

  const selectedCatalog = useMemo(
    () => state.catalog.find((c) => c.id === catId && c.isActive) ?? null,
    [state.catalog, catId]
  );

  const selectedNominalRule = useMemo(
    () => state.monthlyRules.find((r) => r.id === ruleId) ?? null,
    [state.monthlyRules, ruleId]
  );

  const selectedNominalRuleLocked = useMemo(
    () => (selectedNominalRule ? isMonthlyRuleAutoLocked(selectedNominalRule, getTodayWIBISO()) : false),
    [selectedNominalRule]
  );

  const monthlyFirstAutoPreview = useMemo(() => {
    if (!mAutoPublish) return null;
    const due = Math.min(28, Math.max(1, Number(mDueDay) || 10));
    const autoDay = Number(mAutoPublishDay) || 0;
    if (!mStartDate || autoDay < 1 || autoDay > 28 || autoDay >= due) return null;
    return computeFirstAutoPublishDate({
      startDate: mStartDate,
      dueDay: due,
      autoPublishDay: autoDay,
    });
  }, [mAutoPublish, mStartDate, mDueDay, mAutoPublishDay]);

  const previewTargetStats = useMemo(() => {
    const matched = state.students.filter((s) =>
      matchesStudentTarget(targetAll, selClasses, selRooms, s)
    );
    const existingSet = new Set(
      catId
        ? state.bills
            .filter((b) => b.catalogId === catId && b.status !== 'batal')
            .map((b) => b.studentId)
        : []
    );
    const toCreate = matched.filter((s) => !existingSet.has(s.id));
    return {
      totalMatched: matched.length,
      toCreateCount: toCreate.length,
      skippedCount: matched.length - toCreate.length,
    };
  }, [state.students, state.bills, catId, targetAll, selClasses, selRooms]);

  const previewTargetCount = previewTargetStats.toCreateCount;

  const mPreviewTargetCount = useMemo(() => {
    return state.students.filter((s) =>
      matchesStudentTarget(mTargetAll, mSelClasses, mSelRooms, s)
    ).length;
  }, [state.students, mTargetAll, mSelClasses, mSelRooms]);

  const nominalPreview = useMemo(() => {
    const val = Number(newAmt) || 0;
    const rule = state.monthlyRules.find((r) => r.id === ruleId);
    if (!rule) return {count: 0, excessToDeposit: 0, oldAmount: 0};
    const affected = state.bills.filter(
      (b) => b.monthlyRuleId === ruleId && b.status !== 'batal' && (b.periodMonth ?? '') >= effFrom
    );
    let excess = 0;
    for (const b of affected) {
      const conRule = state.concessions.find(
        (c) => c.isActive && c.monthlyRuleId === ruleId && c.studentId === b.studentId
      );
      const disc = conRule
        ? conRule.concessionType === 'persentase'
          ? Math.min(Math.round(val * (conRule.value / 100)), val)
          : Math.min(conRule.value, val)
        : b.concessionAmount;
      const newNet = Math.max(val - disc, 0);
      if (b.paidAmount > newNet) excess += b.paidAmount - newNet;
    }
    return {count: affected.length, excessToDeposit: excess, oldAmount: rule.amount};
  }, [state.bills, state.concessions, state.monthlyRules, ruleId, newAmt, effFrom]);

  const toggleArr = (arr: string[], id: string, setter: (v: string[]) => void) => {
    setter(arr.includes(id) ? arr.filter((x) => x !== id) : [...arr, id]);
  };

  const finalizeCreateMonthlyRule = (newRule: MonthlyBillingRule) => {
    onUpdate((prev) => ({
      ...prev,
      monthlyRules: [newRule, ...prev.monthlyRules],
      auditLogs: [
        {
          id: makeId('au'),
          actorName: user.fullName,
          actorRole: user.role,
          action: 'TAMBAH_ATURAN_BULANAN',
          entityTable: 'monthly_bill_rules',
          summary: newRule.autoPublish
            ? `Membuat aturan bulanan otomatis "${newRule.name}" (${formatIDR(newRule.amount)}, tgl ${newRule.autoPublishDay} s.d. ${newRule.autoPublishUntilMonth})`
            : `Membuat aturan tagihan bulanan ${newRule.name} (${formatIDR(newRule.amount)})`,
          createdAt: new Date().toISOString(),
        },
        ...prev.auditLogs,
      ],
    }), newRule.autoPublish
      ? `Aturan otomatis "${newRule.name}" berhasil disimpan dan aktif sesuai jadwal.`
      : `Aturan "${newRule.name}" berhasil ditambahkan.`);

    setRuleId(newRule.id);
    setNewAmt(String(newRule.amount));
    setMName('');
    setMCode('');
    setMNotes('');
    setMSelClasses([]);
    setMSelRooms([]);
    setMAutoPublish(false);
    setPendingMonthlyRule(null);
    setMonthlyConfirmChecked(false);
    setMonthlyFormOpen(false);
  };

  const createMonthlyRule = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;
    if (!mName.trim()) {
      const msg = 'Nama tagihan bulanan wajib diisi terlebih dahulu.';
      setMError(msg);
      setMWarnField('name');
      notify(msg, 'error');
      return;
    }
    const amt = Number(mAmount) || 0;
    if (amt <= 0) {
      const msg = 'Nominal tagihan bulanan harus lebih dari Rp 0.';
      setMError(msg);
      setMWarnField('amount');
      notify(msg, 'error');
      return;
    }
    if (!mStartDate) {
      const msg = 'Tanggal "Berlaku Mulai" wajib diisi.';
      setMError(msg);
      setMWarnField('startDate');
      notify(msg, 'error');
      return;
    }
    const due = Math.min(28, Math.max(1, Number(mDueDay) || 10));
    const codeFinal = (mCode.trim() || mName.trim().replace(/[^a-zA-Z0-9]/g, '').slice(0, 6) + '-BLN').toUpperCase();
    if (state.monthlyRules.some((r) => r.code.toUpperCase() === codeFinal)) {
      const msg = `Kode "${codeFinal}" sudah digunakan. Silakan gunakan kode lain.`;
      setMError(msg);
      setMWarnField('code');
      notify(msg, 'error');
      return;
    }
    if (!mTargetAll && mSelClasses.length === 0 && mSelRooms.length === 0) {
      const msg = 'Pilih minimal satu Kelas atau Kamar, atau centang "Targetkan seluruh santri aktif".';
      setMError(msg);
      notify(msg, 'error');
      return;
    }
    const autoCheck = validateMonthlyAutoPublishConfig({
      startDate: mStartDate,
      dueDay: due,
      autoPublish: mAutoPublish,
      autoPublishDay: Number(mAutoPublishDay),
      autoPublishUntilMonth: mAutoPublishUntilMonth,
    });
    if (!autoCheck.valid) {
      const msg = autoCheck.message ?? 'Pengaturan otomatisasi belum sesuai aturan.';
      setMError(msg);
      if (autoCheck.errors.autoPublishDay) setMWarnField('autoPublishDay');
      else if (autoCheck.errors.autoPublishUntilMonth) setMWarnField('autoPublishUntilMonth');
      notify(msg, 'error');
      return;
    }
    setMError('');
    setMWarnField('');

    const newRule: MonthlyBillingRule = {
      id: makeId('mr'),
      code: codeFinal,
      name: mName.trim(),
      dueDay: due,
      startDate: mStartDate || todayISO,
      amount: amt,
      targetAll: mTargetAll,
      targetClassIds: mTargetAll ? [] : mSelClasses,
      targetRoomIds: mTargetAll ? [] : mSelRooms,
      notes: mNotes.trim(),
      isActive: true,
      autoPublish: mAutoPublish,
      autoPublishDay: mAutoPublish ? Number(mAutoPublishDay) : undefined,
      autoPublishUntilMonth: mAutoPublish ? mAutoPublishUntilMonth : undefined,
    };

    // B.6: Wajib tampilkan ringkasan konfirmasi sebelum menyimpan aturan baru
    setMonthlyConfirmChecked(false);
    setPendingMonthlyRule(newRule);
  };

  const executeGenerateBillsForRule = (rule: MonthlyBillingRule) => {
    const eligible = state.students.filter((s) =>
      matchesStudentTarget(rule.targetAll, rule.targetClassIds, rule.targetRoomIds, s)
    );
    const existingByStudent = new Map<string, Bill>();
    for (const b of state.bills) {
      if (b.monthlyRuleId === rule.id && b.periodMonth === genMonth && b.status !== 'batal') {
        existingByStudent.set(b.studentId, b);
      }
    }
    const toCreate = eligible.filter((s) => !existingByStudent.has(s.id));
    const toUpgradeIds = new Set(
      eligible
        .map((s) => existingByStudent.get(s.id))
        .filter(
          (b): b is Bill =>
            b !== undefined && (b.isEstimate === true || /\(estimasi\)/i.test(b.title))
        )
        .map((b) => b.id)
    );

    if (toCreate.length === 0 && toUpgradeIds.size === 0) {
      notify(
        eligible.length === 0
          ? 'Belum ada santri aktif yang sesuai sasaran aturan ini.'
          : `Semua tagihan "${rule.name}" bulan ${genMonth} sudah pernah diterbitkan.`,
        'info'
      );
      return;
    }

    const paddedDay = String(Math.min(28, Math.max(1, rule.dueDay))).padStart(2, '0');
    const dueDate = `${genMonth}-${paddedDay}`;
    const effAmount = getEffectiveMonthlyAmountForMonth(rule, genMonth);

    onUpdate((prev) => {
      const createdBills: Bill[] = toCreate.map((s) => {
        const conRule = prev.concessions.find(
          (c) => c.isActive && c.monthlyRuleId === rule.id && c.studentId === s.id
        );
        const disc = conRule
          ? conRule.concessionType === 'persentase'
            ? Math.min(Math.round(effAmount * (conRule.value / 100)), effAmount)
            : Math.min(conRule.value, effAmount)
          : 0;
        const net = Math.max(effAmount - disc, 0);
        return {
          id: makeId('bl'),
          studentId: s.id,
          academicYearId: prev.activeYearId,
          category: 'bulanan',
          monthlyRuleId: rule.id,
          title: rule.name,
          periodMonth: genMonth,
          baseAmount: effAmount,
          latestAmount: effAmount,
          concessionAmount: disc,
          paidAmount: 0,
          dueDate,
          status: net === 0 ? 'lunas' : 'belum_lunas',
          isEstimate: false,
        };
      });

      const updatedExistingBills =
        toUpgradeIds.size > 0
          ? prev.bills.map((b) => {
              if (!toUpgradeIds.has(b.id)) return b;
              const cleanTitle = formatDisplayBillTitle(b.title, false);
              const conRule = prev.concessions.find(
                (c) => c.isActive && c.monthlyRuleId === rule.id && c.studentId === b.studentId
              );
              const disc = conRule
                ? conRule.concessionType === 'persentase'
                  ? Math.min(Math.round(effAmount * (conRule.value / 100)), effAmount)
                  : Math.min(conRule.value, effAmount)
                : b.concessionAmount;
              const net = Math.max(effAmount - disc, 0);
              const nextStatus: Bill['status'] =
                b.paidAmount >= net ? 'lunas' : b.paidAmount > 0 ? 'sebagian' : 'belum_lunas';
              return {
                ...b,
                title: cleanTitle,
                baseAmount: effAmount,
                latestAmount: effAmount,
                concessionAmount: disc,
                status: nextStatus,
                isEstimate: false,
              };
            })
          : prev.bills;

      return {
        ...prev,
        bills: [...createdBills, ...updatedExistingBills],
        auditLogs: [
          {
            id: makeId('au'),
            actorName: user.fullName,
            actorRole: user.role,
            action: 'TERBITKAN_TAGIHAN_BULANAN',
            entityTable: 'bills',
            summary: `Menerbitkan ${createdBills.length} tagihan baru dan mengesahkan ${toUpgradeIds.size} estimasi ${rule.name} periode ${genMonth}`,
            createdAt: new Date().toISOString(),
          },
          ...prev.auditLogs,
        ],
      };
    }, `${toCreate.length} tagihan baru diterbitkan${toUpgradeIds.size > 0 ? ` & ${toUpgradeIds.size} estimasi disahkan` : ''} untuk ${rule.name} periode ${genMonth}.`);
    setEarlyPublishRule(null);
  };

  const generateBillsForRule = (rule: MonthlyBillingRule) => {
    if (!isAdmin) return;
    if (!genMonth) {
      notify('Pilih periode bulan penerbitan terlebih dahulu.', 'error');
      return;
    }
    const publishCheck = canPublishMonthlyRule({
      ruleName: rule.name,
      startDate: rule.startDate,
      isActive: rule.isActive,
      todayISO,
    });
    if (!publishCheck.allowed) {
      notify(publishCheck.message ?? 'Tagihan belum bisa diterbitkan saat ini.', 'error');
      return;
    }
    // B.3: Jika otomatisasi aktif & terbit manual sebelum tanggal otomatis -> konfirmasi dampak!
    if (isManualPublishBeforeAutoDay(rule, genMonth, getTodayWIBISO())) {
      setEarlyPublishRule(rule);
      return;
    }
    executeGenerateBillsForRule(rule);
  };

  const toggleRuleActive = (rule: MonthlyBillingRule) => {
    if (!isAdmin) return;
    if (rule.isActive && isMonthlyRuleAutoLocked(rule, getTodayWIBISO())) {
      notify(
        `Aturan "${rule.name}" sedang terkunci karena otomatisasi aktif hingga ${formatIndonesianMonth(rule.autoPublishUntilMonth ?? currentMonth)}. Gunakan Koreksi Darurat jika sangat mendesak.`,
        'info'
      );
      return;
    }
    onUpdate(
      (prev) => ({
        ...prev,
        monthlyRules: prev.monthlyRules.map((r) =>
          r.id === rule.id ? {...r, isActive: !r.isActive} : r
        ),
      }),
      rule.isActive
        ? `Aturan "${rule.name}" dinonaktifkan dan dipindahkan ke Arsip.`
        : `Aturan "${rule.name}" diaktifkan kembali dari Arsip.`
    );
  };

  const saveRuleAutoPublish = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin || !ruleAutoSetupTarget) return;
    const autoCheck = validateMonthlyAutoPublishConfig({
      startDate: ruleAutoSetupTarget.startDate,
      dueDay: ruleAutoSetupTarget.dueDay,
      autoPublish: true,
      autoPublishDay: Number(ruleSetupDay),
      autoPublishUntilMonth: ruleSetupUntil,
    });
    if (!autoCheck.valid) {
      notify(autoCheck.message ?? 'Pengaturan otomatisasi belum sesuai aturan.', 'error');
      return;
    }
    if (!ruleSetupChecked) {
      notify('Centang konfirmasi telah membaca semua ketentuan otomatisasi terlebih dahulu.', 'error');
      return;
    }
    const target = ruleAutoSetupTarget;
    const updatedRule: MonthlyBillingRule = {
      ...target,
      autoPublish: true,
      autoPublishDay: Number(ruleSetupDay),
      autoPublishUntilMonth: ruleSetupUntil,
    };
    onUpdate(
      (prev) => ({
        ...prev,
        monthlyRules: prev.monthlyRules.map((r) => (r.id === target.id ? updatedRule : r)),
        // A.1 & A.6: Bersihkan status estimasi pada tagihan yang kini masuk cakupan otomatisasi terkunci
        bills: prev.bills.map((b) => {
          if (
            b.category === 'bulanan' &&
            b.monthlyRuleId === target.id &&
            b.periodMonth &&
            b.status !== 'batal' &&
            isPeriodCoveredByAutoPublish(updatedRule, b.periodMonth) &&
            (b.isEstimate || /\(estimasi\)/i.test(b.title))
          ) {
            return {
              ...b,
              isEstimate: false,
              title: formatDisplayBillTitle(b.title, false),
            };
          }
          return b;
        }),
        auditLogs: [
          {
            id: makeId('au'),
            actorName: user.fullName,
            actorRole: user.role,
            action: 'AKTIFKAN_OTOMATISASI_BULANAN',
            entityTable: 'monthly_bill_rules',
            summary: `Mengaktifkan terbit otomatis "${target.name}" tiap tanggal ${ruleSetupDay} s.d. ${ruleSetupUntil}`,
            createdAt: new Date().toISOString(),
          },
          ...prev.auditLogs,
        ],
      }),
      `Otomatisasi "${target.name}" aktif setiap tanggal ${ruleSetupDay} s.d. ${formatIndonesianMonth(ruleSetupUntil)}. Status estimasi pada periode terkait otomatis dihapus.`
    );
    setRuleAutoSetupTarget(null);
    setRuleSetupChecked(false);
  };

  const submitEmergencyEditRequest = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin || !emergencyTarget) return;
    const amt = Number(emergencyAmount) || 0;
    if (amt <= 0) {
      notify('Nominal koreksi darurat harus lebih dari Rp 0.', 'error');
      return;
    }
    if (amt === emergencyTarget.currentAmount) {
      notify('Nominal baru sama dengan nominal saat ini. Masukkan nominal berbeda.', 'error');
      return;
    }
    if (emergencyReason.trim().length < 5) {
      notify('Tuliskan alasan koreksi darurat secara jelas (minimal 5 karakter).', 'error');
      return;
    }

    const req: EmergencyEditRequest = {
      id: makeId('emr'),
      targetType: emergencyTarget.type,
      targetId: emergencyTarget.id,
      targetName: emergencyTarget.name,
      currentAmount: emergencyTarget.currentAmount,
      proposedAmount: amt,
      reason: emergencyReason.trim(),
      status: 'menunggu_persetujuan',
      requestedById: user.id,
      requestedByName: user.fullName,
      approvals: [],
      createdAt: new Date().toISOString(),
    };

    onUpdate(
      (prev) => ({
        ...prev,
        emergencyEditRequests: [req, ...(prev.emergencyEditRequests ?? [])],
        notifications: [
          {
            id: makeId('not'),
            roleTarget: 'pimpinan',
            title: 'Persetujuan Koreksi Darurat Tagihan',
            body: `Admin mengajukan koreksi nominal "${req.targetName}" menjadi ${formatIDR(req.proposedAmount)}. Wajib disetujui semua Pimpinan & 2 Petugas.`,
            linkPage: 'pusat_persetujuan',
            isRead: false,
            createdAt: new Date().toISOString(),
          },
          {
            id: makeId('not'),
            roleTarget: 'petugas',
            title: 'Persetujuan Koreksi Darurat Tagihan',
            body: `Admin mengajukan koreksi nominal "${req.targetName}" menjadi ${formatIDR(req.proposedAmount)}. Wajib disetujui semua Pimpinan & 2 Petugas.`,
            linkPage: 'pusat_persetujuan',
            isRead: false,
            createdAt: new Date().toISOString(),
          },
          ...prev.notifications,
        ],
        auditLogs: [
          {
            id: makeId('au'),
            actorName: user.fullName,
            actorRole: user.role,
            action: 'AJUKAN_KOREKSI_DARURAT',
            entityTable: 'automation_emergency_requests',
            summary: `Mengajukan koreksi darurat "${req.targetName}" dari ${formatIDR(req.currentAmount)} ke ${formatIDR(req.proposedAmount)}`,
            createdAt: new Date().toISOString(),
          },
          ...prev.auditLogs,
        ],
      }),
      'Pengajuan koreksi darurat dikirim ke Pimpinan & Petugas untuk persetujuan.'
    );
    setEmergencyTarget(null);
    setEmergencyAmount('');
    setEmergencyReason('');
  };

  const toggleCatalogActive = (cat: BillCatalogItem) => {
    if (!isAdmin) return;
    onUpdate(
      (prev) => ({
        ...prev,
        catalog: prev.catalog.map((c) =>
          c.id === cat.id ? {...c, isActive: !c.isActive} : c
        ),
      }),
      cat.isActive
        ? `Katalog "${cat.name}" dinonaktifkan dan dipindahkan ke Arsip.`
        : `Katalog "${cat.name}" diaktifkan kembali dari Arsip.`
    );
  };

  const finalizeCreateCatalogItem = (newItem: BillCatalogItem) => {
    onUpdate(
      (prev) => ({
        ...prev,
        catalog: [newItem, ...prev.catalog],
        auditLogs: [
          {
            id: makeId('au'),
            actorName: user.fullName,
            actorRole: user.role,
            action: 'TAMBAH_KATALOG_NONBULANAN',
            entityTable: 'bill_catalog',
            summary: newItem.autoPublish
              ? `Menambahkan katalog otomatis "${newItem.name}" (${formatIDR(newItem.defaultAmount)}, terbit ${newItem.autoPublishDate})`
              : `Menambahkan katalog "${newItem.name}" (${formatIDR(newItem.defaultAmount)})`,
            createdAt: new Date().toISOString(),
          },
          ...prev.auditLogs,
        ],
      }),
      newItem.autoPublish
        ? `Katalog otomatis "${newItem.name}" berhasil disimpan dan terjadwal.`
        : `Katalog "${newItem.name}" berhasil ditambahkan.`
    );
    setCatId(newItem.id);
    setAssignAmount(String(newItem.defaultAmount));
    setNewCatName('');
    setNewCatCode('');
    setNewCatAmount('');
    setNewCatNotes('');
    setNewCatAutoPublish(false);
    setNewCatClasses([]);
    setNewCatRooms([]);
    setPendingCatalogItem(null);
    setCatalogConfirmChecked(false);
    setCatalogFormOpen(false);
  };

  const createCatalogItem = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;
    const check = validateNonMonthlyCatalogForm({
      name: newCatName,
      code: newCatCode,
      defaultAmount: newCatAmount,
    });
    if (!check.valid) {
      setCatError(check.message ?? 'Lengkapi seluruh kolom wajib terlebih dahulu.');
      setCatWarnField(check.field ?? '');
      notify(check.message ?? 'Lengkapi seluruh kolom wajib terlebih dahulu.', 'error');
      const targetRef =
        check.field === 'name' ? catNameRef : check.field === 'code' ? catCodeRef : catAmountRef;
      targetRef.current?.scrollIntoView({behavior: 'smooth', block: 'center'});
      targetRef.current?.focus();
      return;
    }
    const cleanCode = newCatCode.trim().toUpperCase();
    if (state.catalog.some((c) => c.code.toUpperCase() === cleanCode)) {
      const msg = `Kode katalog "${cleanCode}" sudah dipakai. Gunakan kode lain.`;
      setCatError(msg);
      setCatWarnField('code');
      notify(msg, 'error');
      catCodeRef.current?.focus();
      return;
    }
    if (newCatAutoPublish && !newCatTargetAll && newCatClasses.length === 0 && newCatRooms.length === 0) {
      const msg = 'Pilih minimal satu Kelas atau Kamar untuk otomatisasi, atau centang "Targetkan seluruh santri aktif".';
      setCatError(msg);
      notify(msg, 'error');
      return;
    }
    const autoCheck = validateCatalogAutoPublishConfig({
      autoPublish: newCatAutoPublish,
      autoPublishDate: newCatAutoDate,
      dueDate: newCatDueDate,
    });
    if (!autoCheck.valid) {
      const msg = autoCheck.message ?? 'Tanggal otomatisasi katalog belum sesuai aturan.';
      setCatError(msg);
      if (autoCheck.errors.autoPublishDate) setCatWarnField('autoPublishDate');
      else if (autoCheck.errors.dueDate) setCatWarnField('dueDate');
      notify(msg, 'error');
      return;
    }
    setCatError('');
    setCatWarnField('');
    const defaultAmt = Math.max(0, Number(newCatAmount) || 0);
    const newItem: BillCatalogItem = {
      id: makeId('cat'),
      code: cleanCode.slice(0, 16),
      name: newCatName.trim(),
      defaultAmount: defaultAmt,
      isActive: true,
      notes: newCatNotes.trim(),
      autoPublish: newCatAutoPublish,
      autoPublishDate: newCatAutoPublish ? newCatAutoDate : undefined,
      dueDate: newCatAutoPublish ? newCatDueDate : undefined,
      targetAll: newCatTargetAll,
      targetClassIds: newCatTargetAll ? [] : newCatClasses,
      targetRoomIds: newCatTargetAll ? [] : newCatRooms,
    };
    if (newCatAutoPublish) {
      setCatalogConfirmChecked(false);
      setPendingCatalogItem(newItem);
      return;
    }
    finalizeCreateCatalogItem(newItem);
  };

  const createManualBill = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;
    if (!manualStudentId) {
      notify('Pilih santri terlebih dahulu sebelum menyimpan tagihan satuan.', 'error');
      return;
    }
    if (!manualTitle.trim()) {
      notify('Nama tagihan satuan wajib diisi.', 'error');
      return;
    }
    const amt = Number(manualAmount) || 0;
    if (amt <= 0) {
      notify('Nominal tagihan satuan harus lebih dari Rp 0.', 'error');
      return;
    }
    const st = studentMap.get(manualStudentId);
    const newBill: Bill = {
      id: makeId('bl'),
      studentId: manualStudentId,
      academicYearId: state.activeYearId,
      category: 'nonbulanan',
      title: manualTitle.trim(),
      baseAmount: amt,
      latestAmount: amt,
      concessionAmount: 0,
      paidAmount: 0,
      dueDate: manualDue || todayISO,
      status: 'belum_lunas',
    };
    onUpdate((prev) => ({
      ...prev,
      bills: [newBill, ...prev.bills],
      auditLogs: [
        {
          id: makeId('au'),
          actorName: user.fullName,
          actorRole: user.role,
          action: 'TAMBAH_TAGIHAN_MANUAL',
          entityTable: 'bills',
          summary: `Membuat tagihan "${newBill.title}" (${formatIDR(amt)}) untuk ${st?.fullName ?? 'santri'}`,
          createdAt: new Date().toISOString(),
        },
        ...prev.auditLogs,
      ],
    }), `Tagihan "${newBill.title}" berhasil dibuat.`);
    setManualTitle('');
    setManualOpen(false);
  };

  const assignNonMonthly = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;
    if (!catId) {
      notify('Pilih katalog tagihan terlebih dahulu.', 'error');
      return;
    }
    const cat = state.catalog.find((c) => c.id === catId);
    if (!cat || !cat.isActive) {
      notify('Katalog yang dipilih sedang nonaktif (diarsipkan). Aktifkan kembali atau pilih katalog lain.', 'error');
      return;
    }
    // B.11: Nominal terkunci mengikuti nominal resmi katalog
    const amt = Math.max(0, cat.defaultAmount);
    if (amt <= 0) {
      notify('Nominal katalog harus lebih dari Rp 0.', 'error');
      return;
    }
    if (!assignDue) {
      notify('Tanggal jatuh tempo wajib diisi.', 'error');
      return;
    }
    const matched = state.students.filter((s) =>
      matchesStudentTarget(targetAll, selClasses, selRooms, s)
    );
    if (matched.length === 0) {
      notify('Belum ada santri aktif yang sesuai sasaran yang dipilih. Periksa pilihan kelas atau kamar.', 'error');
      return;
    }
    // B.8: Otomatis lewati santri yang sudah punya tagihan aktif dari katalog yang sama
    const existingSet = new Set(
      state.bills
        .filter((b) => b.catalogId === catId && b.status !== 'batal')
        .map((b) => b.studentId)
    );
    const targets = matched.filter((s) => !existingSet.has(s.id));
    const skippedCount = matched.length - targets.length;
    if (targets.length === 0) {
      notify(
        `Semua ${matched.length} santri sasaran sudah memiliki tagihan aktif "${cat.name}". Tidak ada tagihan ganda yang dibuat.`,
        'info'
      );
      return;
    }

    const finalTitle = assignTitle.trim() || cat.name;
    onUpdate((prev) => {
      const newBills: Bill[] = targets.map((s) => ({
        id: makeId('bl'),
        studentId: s.id,
        academicYearId: prev.activeYearId,
        category: 'nonbulanan',
        catalogId: catId,
        title: finalTitle,
        baseAmount: amt,
        latestAmount: amt,
        concessionAmount: 0,
        paidAmount: 0,
        dueDate: assignDue,
        status: 'belum_lunas',
      }));
      return {
        ...prev,
        catalog: prev.catalog.map((c) =>
          c.id === catId
            ? {
                ...c,
                dueDate: assignDue,
                targetAll,
                targetClassIds: targetAll ? [] : selClasses,
                targetRoomIds: targetAll ? [] : selRooms,
              }
            : c
        ),
        bills: [...newBills, ...prev.bills],
        auditLogs: [
          {
            id: makeId('au'),
            actorName: user.fullName,
            actorRole: user.role,
            action: 'TERBITKAN_TAGIHAN_NONBULANAN',
            entityTable: 'bills',
            summary:
              skippedCount > 0
                ? `Menerbitkan "${finalTitle}" ke ${newBills.length} santri (${skippedCount} dilewati karena sudah punya tagihan)`
                : `Menerbitkan "${finalTitle}" ke ${newBills.length} santri`,
            createdAt: new Date().toISOString(),
          },
          ...prev.auditLogs,
        ],
      };
    }, skippedCount > 0
      ? `${targets.length} tagihan "${finalTitle}" diterbitkan (${skippedCount} santri dilewati agar tidak ganda).`
      : `${targets.length} tagihan "${finalTitle}" berhasil diterbitkan.`);
    setAssignTitle('');
    setAssignFormOpen(false);
  };

  const handleSubmitMonthlyNominal = (payload: MonthlyNominalSubmitPayload): boolean => {
    if (!isAdmin) return false;
    const {
      rule,
      newAmount,
      effectiveFromMonth,
      notes,
      scheduleAsPending,
      affectedBillCount,
      effectiveReferenceLabel,
    } = payload;

    onUpdate((prev) => {
      let totalDep = 0;
      const newLedger = [...prev.depositLedger];
      const nextStudents = prev.students.map((s) => ({...s}));

      const nextBills = prev.bills.map((b) => {
        if (b.category !== 'bulanan' || b.monthlyRuleId !== rule.id || b.status === 'batal') return b;
        const period = b.periodMonth ?? '';
        if (period < effectiveFromMonth) return b;
        const isEst = isBillEstimateStatus(b, prev.monthlyRules);
        if (!isEst && scheduleAsPending && period < effectiveFromMonth) return b;
        const disc = computeMonthlyConcessionDiscount({
          concessions: prev.concessions,
          monthlyRuleId: rule.id,
          studentId: b.studentId,
          baseAmount: newAmount,
          periodMonth: period,
        });
        const newNet = Math.max(newAmount - disc, 0);

        if (b.paidAmount > newNet) {
          const excess = b.paidAmount - newNet;
          totalDep += excess;
          const st = nextStudents.find((x) => x.id === b.studentId);
          if (st) {
            const before = st.depositBalance;
            st.depositBalance += excess;
            newLedger.unshift({
              id: makeId('dl'),
              studentId: st.id,
              studentName: st.fullName,
              txType: 'bentuk_penurunan_nominal',
              amount: excess,
              balanceBefore: before,
              balanceAfter: st.depositBalance,
              reason: `Penurunan nominal ${rule.name} (${period}) menjadi ${formatIDR(newAmount)}`,
              actorName: user.fullName,
              createdAt: new Date().toISOString(),
            });
          }
          return {...b, latestAmount: newAmount, concessionAmount: disc, paidAmount: newNet, status: 'lunas' as const};
        }
        return {
          ...b,
          latestAmount: newAmount,
          concessionAmount: disc,
          status:
            b.paidAmount >= newNet
              ? ('lunas' as const)
              : b.paidAmount > 0
              ? ('sebagian' as const)
              : ('belum_lunas' as const),
        };
      });

      return {
        ...prev,
        students: nextStudents,
        bills: nextBills,
        depositLedger: newLedger,
        monthlyRules: prev.monthlyRules.map((r) => {
          if (r.id !== rule.id) return r;
          if (scheduleAsPending) {
            return {
              ...r,
              pendingAmount: newAmount,
              pendingEffectiveFromMonth: effectiveFromMonth,
            };
          }
          return {
            ...r,
            amount: newAmount,
            pendingAmount: undefined,
            pendingEffectiveFromMonth: undefined,
          };
        }),
        nominalChanges: [
          {
            id: makeId('nc'),
            billCategory: 'bulanan',
            monthlyRuleId: rule.id,
            ruleName: rule.name,
            oldAmount: rule.amount,
            newAmount,
            effectiveFromMonth,
            effectiveReferenceLabel,
            affectedBillCount,
            totalDepositGenerated: totalDep,
            notes,
            changedByName: user.fullName,
            createdAt: new Date().toISOString(),
          },
          ...prev.nominalChanges,
        ],
        auditLogs: [
          {
            id: makeId('au'),
            actorName: user.fullName,
            actorRole: user.role,
            action: 'UBAH_NOMINAL_TAGIHAN',
            entityTable: 'bill_nominal_changes',
            summary: scheduleAsPending
              ? `Menjadwalkan tarif baru ${rule.name} (${formatIDR(rule.amount)} → ${formatIDR(newAmount)}) mulai ${effectiveFromMonth}`
              : `Mengubah nominal ${rule.name} (${formatIDR(rule.amount)} → ${formatIDR(newAmount)}) mulai ${effectiveFromMonth}, deposit ${formatIDR(totalDep)}`,
            createdAt: new Date().toISOString(),
          },
          ...prev.auditLogs,
        ],
      };
    }, scheduleAsPending
      ? `Tarif baru "${rule.name}" (${formatIDR(newAmount)}) dijadwalkan aktif mulai ${formatIndonesianMonth(effectiveFromMonth)}. Tagihan selama masa otomatisasi tetap aman memakai nominal lama.`
      : `Nominal "${rule.name}" berhasil diperbarui; keringanan % dan deposit otomatis dihitung ulang.`);
    return true;
  };

  const handleSubmitCatalogNominal = (payload: CatalogNominalSubmitPayload): boolean => {
    if (!isAdmin) return false;
    const {catalog, newAmount, notes, effectiveReferenceLabel} = payload;
    onUpdate((prev) => ({
      ...prev,
      catalog: prev.catalog.map((c) =>
        c.id === catalog.id ? {...c, defaultAmount: newAmount} : c
      ),
      nominalChanges: [
        {
          id: makeId('nc'),
          billCategory: 'nonbulanan',
          monthlyRuleId: '',
          catalogId: catalog.id,
          ruleName: catalog.name,
          oldAmount: catalog.defaultAmount,
          newAmount,
          effectiveFromMonth: todayISO.slice(0, 7),
          effectiveReferenceLabel,
          affectedBillCount: 0,
          totalDepositGenerated: 0,
          notes,
          changedByName: user.fullName,
          createdAt: new Date().toISOString(),
        },
        ...prev.nominalChanges,
      ],
      auditLogs: [
        {
          id: makeId('au'),
          actorName: user.fullName,
          actorRole: user.role,
          action: 'UBAH_NOMINAL_NONBULANAN',
          entityTable: 'bill_catalog',
          summary: `Mengubah nominal katalog "${catalog.name}" (${formatIDR(catalog.defaultAmount)} → ${formatIDR(newAmount)}) untuk penerbitan berikutnya`,
          createdAt: new Date().toISOString(),
        },
        ...prev.auditLogs,
      ],
    }), `Nominal katalog "${catalog.name}" diperbarui menjadi ${formatIDR(newAmount)} untuk penerbitan berikutnya.`);
    return true;
  };

  const filteredNominalChanges = useMemo(() => {
    const q = ncSearch.trim().toLowerCase();
    return state.nominalChanges.filter((nc) => {
      const cat = nc.billCategory ?? 'bulanan';
      if (ncKindFilter !== 'all' && cat !== ncKindFilter) return false;
      if (!q) return true;
      return (
        nc.ruleName.toLowerCase().includes(q) ||
        (nc.notes ?? '').toLowerCase().includes(q) ||
        (nc.changedByName ?? '').toLowerCase().includes(q) ||
        (nc.effectiveFromMonth ?? '').toLowerCase().includes(q)
      );
    });
  }, [state.nominalChanges, ncSearch, ncKindFilter]);

  const handleFabAction = (actionId: TagihanFabActionId) => {
    if (actionId === 'manual') setManualOpen(true);
    else if (actionId === 'bulanan') {
      setMError('');
      setMonthlyFormOpen(true);
    } else if (actionId === 'katalog') {
      setCatError('');
      setCatalogFormOpen(true);
    } else if (actionId === 'terbit_nonbulanan') {
      setAssignFormOpen(true);
    } else if (actionId === 'ubah_nominal') {
      setNominalModalOpen(true);
    }
  };

  // Satu sumber data hasil filter untuk seluruh kartu ringkasan dan tabel
  const filteredStats = useMemo(
    () => computeBillSummaryStats(filteredBills, todayISO),
    [filteredBills, todayISO]
  );

  const filterBadgeLabel =
    billStatusFilter === 'all' && billKindFilter === 'all' && !billSearch.trim()
      ? 'Semua cakupan aktif'
      : `Filter aktif: ${filteredStats.billCount} tagihan`;

  return (
    <AppPageShell
      icon={<FileSpreadsheet className="h-6 w-6" />}
      title="Tagihan dan Tunggakan"
      description="Pantau kewajiban santri, kelola jadwal penerbitan otomatis, dan atur perubahan tarif secara tertib dan terdokumentasi."
      stats={[
        {
          label: 'Total Tagihan',
          value: formatIDR(filteredStats.totalNetAmount),
          sublabel: `${filteredStats.billCount} baris tagihan`,
          icon: <FileSpreadsheet className="h-4 w-4" />,
        },
        {
          label: 'Sudah Terbayar',
          value: formatIDR(filteredStats.totalPaidAmount),
          sublabel:
            filteredStats.totalNetAmount > 0
              ? `${Math.round((filteredStats.totalPaidAmount / filteredStats.totalNetAmount) * 100)}% tertagih`
              : '0% tertagih',
          tone: 'mint',
          icon: <CheckCircle2 className="h-4 w-4" />,
        },
        {
          label: 'Tunggakan',
          value: formatIDR(filteredStats.totalOverdueAmount),
          sublabel: `${filteredStats.overdueStudents} santri lewat tempo`,
          tone: filteredStats.totalOverdueAmount > 0 ? 'coral' : 'mint',
          icon: <AlertTriangle className="h-4 w-4" />,
        },
        {
          label: 'Aturan Bulanan',
          value: state.monthlyRules.length,
          sublabel: `${state.monthlyRules.filter((r) => r.isActive).length} aturan aktif`,
          tone: 'plum',
          icon: <CalendarPlus className="h-4 w-4" />,
        },
      ]}
      secondaryLabel={`Ringkasan Santri Unik · ${filterBadgeLabel}`}
      secondaryStats={[
        {
          label: 'Total Santri',
          value: filteredStats.totalUniqueStudents,
          sublabel: 'Santri unik di filter',
          icon: <Users className="h-4 w-4" />,
          tone: 'default',
        },
        {
          label: 'Santri Menunggak',
          value: filteredStats.overdueStudents,
          sublabel: 'Lewat jatuh tempo',
          icon: <AlertTriangle className="h-4 w-4" />,
          tone: 'danger',
        },
        {
          label: 'Belum Lunas',
          value: filteredStats.unpaidStudents,
          sublabel: 'Termasuk belum JT',
          icon: <Clock className="h-4 w-4" />,
          tone: 'amber',
        },
        {
          label: 'Sudah Lunas',
          value: filteredStats.paidStudents,
          sublabel: 'Seluruh tagihan lunas',
          icon: <CheckCircle2 className="h-4 w-4" />,
          tone: 'mint',
        },
      ]}
      mobileScrollPaddingClass="pb-36"
      contentKey={tab}
      mobileSubmenu={
        <SubmenuDropdownBar
          ariaLabel="Navigasi menu tagihan"
          value={tab}
          onChange={setTab}
          options={[
            {
              id: 'daftar',
              label: 'Daftar Tagihan',
              description: 'Pantau semua tagihan & tunggakan santri',
              icon: <FileSpreadsheet className="h-4 w-4" />,
              badge: filteredStats.billCount,
            },
            {
              id: 'bulanan',
              label: 'Aturan Bulanan',
              description: 'Iuran rutin & jadwal terbit otomatis',
              icon: <CalendarPlus className="h-4 w-4" />,
              badge: state.monthlyRules.length,
            },
            {
              id: 'nonbulanan',
              label: 'Tagihan Nonbulanan',
              description: 'Katalog biaya sekali bayar',
              icon: <Archive className="h-4 w-4" />,
              badge: activeCatalogCount,
            },
            {
              id: 'ubah_nominal',
              label: 'Ubah Nominal',
              description: 'Riwayat penyesuaian tarif tagihan',
              icon: <Banknote className="h-4 w-4" />,
            },
          ]}
        />
      }
      desktopSubmenu={
        <SegmentedControl
          ariaLabel="Navigasi menu tagihan"
          value={tab}
          onChange={setTab}
          responsiveGrid
          options={[
            {id: 'daftar', label: 'Daftar Tagihan', badge: filteredStats.billCount},
            {id: 'bulanan', label: 'Aturan Bulanan', badge: state.monthlyRules.length},
            {id: 'nonbulanan', label: 'Tagihan Nonbulanan', badge: activeCatalogCount},
            {id: 'ubah_nominal', label: 'Ubah Nominal'},
          ]}
        />
      }
      mobileFilterBar={
        tab === 'daftar' ? (
          <PageFilterBar
            searchValue={billSearch}
            onSearchChange={setBillSearch}
            searchPlaceholder="Cari santri, NIS, NIK, judul, atau bulan..."
            meta={
              <span>
                <strong className="font-mono text-[var(--text-primary)]">{filteredBills.length}</strong> baris
              </span>
            }
            showReset={Boolean(billSearch.trim() || billStatusFilter !== 'all' || billKindFilter !== 'all')}
            onReset={() => {
              setBillSearch('');
              setBillStatusFilter('all');
              setBillKindFilter('all');
            }}
          >
            <CompactFilterSelect
              ariaLabel="Filter jenis tagihan"
              value={billKindFilter}
              onChange={setBillKindFilter}
              options={[
                {id: 'all', label: 'Semua Jenis'},
                {id: 'bulanan', label: 'Bulanan'},
                {id: 'nonbulanan', label: 'Nonbulanan'},
                {id: 'satuan', label: 'Tagihan Satuan'},
              ]}
            />
            <CompactFilterSelect
              ariaLabel="Filter status tagihan"
              value={billStatusFilter}
              onChange={setBillStatusFilter}
              options={[
                {id: 'all', label: 'Semua Status'},
                {id: 'belum_lunas', label: 'Belum Lunas'},
                {id: 'sebagian', label: 'Sebagian'},
                {id: 'tunggakan', label: 'Tunggakan'},
                {id: 'lunas', label: 'Lunas'},
                {id: 'terkunci', label: `Terkunci Otomatis (${lockedBillCount})`},
                {id: 'arsip', label: `Arsip (${archivedBillCount})`},
              ]}
            />
          </PageFilterBar>
        ) : tab === 'bulanan' ? (
          <PageFilterBar
            searchValue={mListSearch}
            onSearchChange={setMListSearch}
            searchPlaceholder="Cari nama aturan, kode, atau catatan..."
            showReset={Boolean(mListSearch.trim() || mListStatus !== 'all')}
            onReset={() => {
              setMListSearch('');
              setMListStatus('all');
            }}
          >
            <CompactFilterSelect
              ariaLabel="Filter status aturan bulanan"
              value={mListStatus}
              onChange={setMListStatus}
              options={[
                {id: 'all', label: `Semua (${state.monthlyRules.length})`},
                {id: 'aktif', label: `Aktif (${activeRuleCount})`},
                {id: 'terkunci', label: `Terkunci Otomatis (${lockedRuleCount})`},
                {id: 'arsip', label: `Arsip (${archivedRuleCount})`},
              ]}
            />
            {isAdmin && state.monthlyRules.length > 0 && (
              <label
                title={`Periode terbit: ${genMonth}`}
                className="relative shrink-0 flex h-9 items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)]/95 px-2.5 text-[11.5px] font-mono font-medium text-[var(--text-primary)] cursor-pointer hover:border-[var(--border-strong)]"
              >
                <Calendar className="h-3.5 w-3.5 text-[var(--accent-plum)] shrink-0" />
                <span>{genMonth}</span>
                <input
                  type="month"
                  aria-label="Periode terbit"
                  value={genMonth}
                  onChange={(e) => setGenMonth(e.target.value)}
                  className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
                />
              </label>
            )}
          </PageFilterBar>
        ) : tab === 'nonbulanan' ? (
          <PageFilterBar
            searchValue={nbListSearch}
            onSearchChange={setNbListSearch}
            searchPlaceholder="Cari nama katalog, kode, atau catatan..."
            showReset={Boolean(nbListSearch.trim() || nbListStatus !== 'all')}
            onReset={() => {
              setNbListSearch('');
              setNbListStatus('all');
            }}
          >
            <CompactFilterSelect
              ariaLabel="Filter status katalog nonbulanan"
              value={nbListStatus}
              onChange={setNbListStatus}
              options={[
                {id: 'all', label: `Semua (${state.catalog.length})`},
                {id: 'aktif', label: `Aktif (${activeCatalogCount})`},
                {id: 'terkunci', label: `Terkunci Otomatis (${lockedCatalogCount})`},
                {id: 'arsip', label: `Arsip (${archivedCatalogCount})`},
              ]}
            />
          </PageFilterBar>
        ) : (
          <PageFilterBar
            searchValue={ncSearch}
            onSearchChange={setNcSearch}
            searchPlaceholder="Cari nama tagihan, catatan, periode, atau petugas..."
            showReset={Boolean(ncSearch.trim() || ncKindFilter !== 'all')}
            onReset={() => {
              setNcSearch('');
              setNcKindFilter('all');
            }}
          >
            <CompactFilterSelect
              ariaLabel="Filter jenis perubahan nominal"
              value={ncKindFilter}
              onChange={setNcKindFilter}
              options={[
                {id: 'all', label: `Semua (${state.nominalChanges.length})`},
                {id: 'bulanan', label: 'Bulanan'},
                {id: 'nonbulanan', label: 'Nonbulanan'},
              ]}
            />
          </PageFilterBar>
        )
      }
    >
      {tab === 'daftar' && (
        <div key="tab-daftar" className="space-y-4 animate-fade-rise">
          {/* Pencarian, Filter Jenis & Filter Status (Desktop & Tablet — mobile memakai sticky filter bar) */}
          <div className="hidden md:flex bento-card p-3.5 sm:p-4 flex-col gap-3">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <div className="relative flex-1 lg:max-w-md">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--text-muted)]" />
                <input
                  value={billSearch}
                  onChange={(e) => setBillSearch(e.target.value)}
                  placeholder="Cari santri, NIS, NIK, judul tagihan, atau bulan..."
                  className="w-full rounded-full border border-[var(--border)] bg-[var(--surface-muted)] py-2.5 pl-10 pr-4 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-primary)] focus:bg-[var(--surface-solid)] transition-colors"
                />
              </div>
              <SegmentedControl
                ariaLabel="Filter jenis tagihan"
                size="sm"
                value={billKindFilter}
                onChange={setBillKindFilter}
                responsiveGrid
                options={[
                  {id: 'all', label: 'Semua Jenis'},
                  {id: 'bulanan', label: 'Bulanan'},
                  {id: 'nonbulanan', label: 'Nonbulanan'},
                  {id: 'satuan', label: 'Tagihan Satuan'},
                ]}
              />
            </div>
            <div className="w-full pt-1 border-t border-[var(--border)]/60">
              <SegmentedControl
                ariaLabel="Filter status tagihan"
                size="sm"
                value={billStatusFilter}
                onChange={setBillStatusFilter}
                responsiveGrid
                mobileCols={3}
                options={[
                  {id: 'all', label: 'Semua'},
                  {id: 'belum_lunas', label: 'Belum Lunas'},
                  {id: 'sebagian', label: 'Sebagian'},
                  {id: 'tunggakan', label: 'Tunggakan'},
                  {id: 'lunas', label: 'Lunas'},
                  {id: 'terkunci', label: 'Terkunci Otomatis', badge: lockedBillCount},
                  {id: 'arsip', label: 'Arsip', badge: archivedBillCount},
                ]}
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--text-muted)] px-0.5">
              <span>
                Menampilkan <strong className="font-mono text-[var(--text-primary)]">{filteredBills.length}</strong> baris data
                {' · '}
                <strong className="font-mono text-[var(--text-primary)]">{filteredStats.totalUniqueStudents}</strong> santri unik
              </span>
              {(billSearch.trim() || billStatusFilter !== 'all') && (
                <button
                  type="button"
                  onClick={() => {
                    setBillSearch('');
                    setBillStatusFilter('all');
                  }}
                  className="text-[var(--accent-primary)] hover:underline font-medium cursor-pointer"
                >
                  Reset filter
                </button>
              )}
            </div>
          </div>

          <SmoothHeight>
            <div key={`${billStatusFilter}-${billKindFilter}`} className="md:rounded-[1.25rem] md:border md:border-[var(--border)] md:bg-[var(--surface)] md:shadow-[var(--shadow-card)] md:backdrop-blur-[14px] overflow-x-auto content-swap-enter">
            {filteredBills.length === 0 ? (
              <div className="bento-card md:border-0 md:shadow-none md:bg-transparent py-12 px-6 text-center space-y-3">
                <p className="text-sm font-semibold text-[var(--text-primary)]">
                  {state.bills.length === 0 ? 'Belum ada tagihan yang diterbitkan' : 'Tidak ada tagihan yang cocok dengan filter'}
                </p>
                <p className="text-xs text-[var(--text-muted)] max-w-md mx-auto">
                  {state.bills.length === 0
                    ? 'Mulai buat aturan SPP di tab Aturan Bulanan, buat katalog & tugaskan tagihan Nonbulanan, atau klik tombol + di kanan bawah.'
                    : 'Coba ubah kata kunci pencarian atau pilih filter Semua.'}
                </p>
                {isAdmin && state.bills.length === 0 && (
                  <div className="flex flex-wrap justify-center gap-2 pt-1">
                    <MagneticButton size="sm" variant="primary" onClick={() => setTab('bulanan')}>
                      <CalendarPlus className="h-4 w-4" /> Buat Aturan Bulanan
                    </MagneticButton>
                    <MagneticButton size="sm" variant="mint" onClick={() => setTab('nonbulanan')}>
                      <Plus className="h-4 w-4" /> Tagihan Nonbulanan
                    </MagneticButton>
                  </div>
                )}
              </div>
            ) : (
              <>
                {/* MOBILE CARD LIST (< 768px) — sesuai sketsa */}
                <div className="md:hidden space-y-2 py-0.5">
                  {filteredBills.map((b) => {
                    const st = studentMap.get(b.studentId);
                    const rem = getBillRemaining(b);
                    const overdue = isBillOverdue(b);
                    const stillEst = isBillEstimateStatus(b, state.monthlyRules);
                    const displayTitle = formatDisplayBillTitle(b.title, stillEst);
                    const initials = (st?.fullName ?? '?')
                      .split(/\s+/)
                      .slice(0, 2)
                      .map((p) => p[0] ?? '')
                      .join('')
                      .toUpperCase();
                    const statusLabel = overdue
                      ? 'Tunggakan'
                      : b.status === 'lunas'
                        ? 'Lunas'
                        : b.status === 'sebagian'
                          ? 'Sebagian'
                          : 'Belum Lunas';
                    const statusClass =
                      b.status === 'lunas'
                        ? 'bg-[var(--accent-mint-soft)] text-[var(--accent-mint)]'
                        : overdue
                          ? 'bg-[var(--accent-danger-soft)] text-[var(--accent-danger)]'
                          : 'bg-[var(--accent-amber-soft)] text-[var(--accent-amber)]';
                    const avatarClass =
                      b.status === 'lunas'
                        ? 'bg-[var(--accent-mint-soft)] text-[var(--accent-mint)] border-[var(--accent-mint)]/25'
                        : overdue
                          ? 'bg-[var(--accent-danger-soft)] text-[var(--accent-danger)] border-[var(--accent-danger)]/25'
                          : 'bg-[var(--accent-plum-soft)] text-[var(--accent-plum)] border-[var(--accent-plum)]/25';

                    return (
                      <button
                        key={b.id}
                        type="button"
                        onClick={() =>
                          setDetailRow({
                            title: displayTitle,
                            subtitle: `${st?.fullName ?? '-'} (${st?.nis ?? '-'})`,
                            highlightLabel: 'Sisa Tagihan',
                            highlightValue: formatIDR(rem),
                            highlightTone: rem === 0 ? 'mint' : overdue ? 'danger' : 'amber',
                            badge: overdue ? 'Tunggakan' : stillEst ? 'Estimasi' : b.status.replace('_', ' '),
                            badgeTone: b.status === 'lunas' ? 'mint' : overdue ? 'danger' : 'amber',
                            fields: [
                              {label: 'Nama Santri', value: st?.fullName ?? '-'},
                              {label: 'NIS', value: st?.nis ?? '-', mono: true},
                              {label: 'Kategori', value: b.category === 'bulanan' ? 'Bulanan' : 'Nonbulanan'},
                              {label: 'Periode / Bulan', value: b.periodMonth ?? 'Sekali bayar', mono: true},
                              {label: 'Jatuh Tempo', value: b.dueDate, mono: true},
                              {label: 'Nominal Awal', value: formatIDR(b.baseAmount), mono: true},
                              {label: 'Nominal Terbaru', value: formatIDR(b.latestAmount), mono: true, tone: 'plum'},
                              {label: 'Keringanan', value: b.concessionAmount > 0 ? `-${formatIDR(b.concessionAmount)}` : 'Rp 0', mono: true, tone: 'mint'},
                              {label: 'Nominal Bersih', value: formatIDR(getBillNetAmount(b)), mono: true},
                              {label: 'Sudah Dibayar', value: formatIDR(b.paidAmount), mono: true, tone: 'mint'},
                            ],
                          })
                        }
                        className="submenu-trigger-reset w-full text-left rounded-2xl border border-[var(--border)] bg-[var(--surface-solid)]/80 px-3 py-2.5 flex items-center gap-3 active:scale-[0.99] transition-transform cursor-pointer"
                      >
                        <div
                          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full border font-display text-xs font-bold ${avatarClass}`}
                          aria-hidden="true"
                        >
                          {initials}
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[13px] font-bold text-[var(--text-primary)] truncate">
                              {st?.fullName ?? '-'}
                            </span>
                            <span
                              className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold leading-none ${statusClass}`}
                            >
                              {statusLabel}
                            </span>
                          </div>
                          <div className="mt-0.5 flex items-end justify-between gap-2">
                            <div className="min-w-0">
                              <div className="text-[11px] text-[var(--text-secondary)] truncate flex items-center gap-1">
                                <span className="truncate">{displayTitle}</span>
                                {stillEst && (
                                  <Sparkles className="h-2.5 w-2.5 shrink-0 text-[var(--accent-amber)]" />
                                )}
                              </div>
                              <div className="text-[10px] text-[var(--text-muted)] font-mono truncate">
                                NIS: {st?.nis ?? '-'}
                              </div>
                            </div>
                            <div className="text-right shrink-0">
                              <div className="font-mono text-[12px] font-bold text-[var(--text-primary)] tabular-nums leading-tight">
                                {formatIDR(rem > 0 ? rem : b.latestAmount)}
                              </div>
                              <div className="text-[9.5px] font-mono text-[var(--text-muted)] leading-tight mt-0.5">
                                {b.dueDate}
                              </div>
                            </div>
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* DESKTOP & TABLET ORIGINAL TABLE (≥ 768px — 100% UTUH!) */}
                <table className="hidden md:table w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-[var(--border)] text-[var(--text-muted)]">
                      <th className="py-3 px-4 font-medium">Santri</th>
                      <th className="py-3 px-4 font-medium">Tagihan</th>
                      <th className="py-3 px-4 font-medium text-right">Terbaru</th>
                      <th className="py-3 px-4 font-medium text-right hidden sm:table-cell">Keringanan</th>
                      <th className="py-3 px-4 font-medium text-right">Sisa</th>
                      <th className="py-3 px-4 font-medium">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border)]">
                    {filteredBills.map((b) => {
                      const st = studentMap.get(b.studentId);
                      const rem = getBillRemaining(b);
                      const stillEst = isBillEstimateStatus(b, state.monthlyRules);
                      const displayTitle = formatDisplayBillTitle(b.title, stillEst);
                      return (
                        <tr
                          key={b.id}
                          tabIndex={0}
                          onClick={() =>
                            setDetailRow({
                              title: displayTitle,
                              subtitle: `${st?.fullName ?? '-'} (${st?.nis ?? '-'})`,
                              highlightLabel: 'Sisa Tagihan',
                              highlightValue: formatIDR(rem),
                              highlightTone: rem === 0 ? 'mint' : isBillOverdue(b) ? 'danger' : 'amber',
                              badge: isBillOverdue(b) ? 'Tunggakan' : stillEst ? 'Estimasi' : b.status.replace('_', ' '),
                              badgeTone: b.status === 'lunas' ? 'mint' : isBillOverdue(b) ? 'danger' : 'amber',
                              fields: [
                                {label: 'Nama Santri', value: st?.fullName ?? '-'},
                                {label: 'NIS', value: st?.nis ?? '-', mono: true},
                                {label: 'Kategori', value: b.category === 'bulanan' ? 'Bulanan' : 'Nonbulanan'},
                                {label: 'Periode / Bulan', value: b.periodMonth ?? 'Sekali bayar', mono: true},
                                {label: 'Jatuh Tempo', value: b.dueDate, mono: true},
                                {label: 'Nominal Awal', value: formatIDR(b.baseAmount), mono: true},
                                {label: 'Nominal Terbaru', value: formatIDR(b.latestAmount), mono: true, tone: 'plum'},
                                {label: 'Keringanan', value: b.concessionAmount > 0 ? `-${formatIDR(b.concessionAmount)}` : 'Rp 0', mono: true, tone: 'mint'},
                                {label: 'Nominal Bersih', value: formatIDR(getBillNetAmount(b)), mono: true},
                                {label: 'Sudah Dibayar', value: formatIDR(b.paidAmount), mono: true, tone: 'mint'},
                              ],
                            })
                          }
                          onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.click()}
                          className="interactive-row"
                        >
                          <td className="py-3 px-4 font-medium text-[var(--text-primary)]">{st?.fullName ?? '-'}</td>
                          <td className="py-3 px-4">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span>{displayTitle}</span>
                              {stillEst && (
                                <span className="inline-flex items-center gap-0.5 rounded-md bg-[var(--accent-amber-soft)] px-1.5 py-0.5 text-[9px] font-bold uppercase text-[var(--accent-amber)]">
                                  <Sparkles className="h-2.5 w-2.5" /> Estimasi
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-[var(--text-muted)]">
                              {b.periodMonth ?? 'Nonbulanan'} · Jatuh tempo {b.dueDate}
                            </div>
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums">{formatIDR(b.latestAmount)}</td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums hidden sm:table-cell text-[var(--accent-mint)]">
                            {b.concessionAmount > 0 ? `-${formatIDR(b.concessionAmount)}` : '-'}
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold">
                            {formatIDR(rem)}
                          </td>
                          <td className="py-3 px-4 capitalize">
                            <span
                              className={
                                b.status === 'lunas'
                                  ? 'text-[var(--accent-mint)] font-medium'
                                  : isBillOverdue(b)
                                    ? 'text-[var(--accent-danger)] font-medium'
                                    : 'text-[var(--accent-amber)] font-medium'
                              }
                            >
                              {isBillOverdue(b) ? 'Tunggakan' : b.status.replace('_', ' ')}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </>
            )}
            </div>
          </SmoothHeight>
        </div>
      )}

      {tab === 'bulanan' && (
        <div key="tab-bulanan" className="space-y-3 md:space-y-4 animate-fade-rise">
          {/* MOBILE HERO ACTION CARD (< 768px) — sesuai sketsa Frame 3 & 4 */}
          <div className="md:hidden page-mobile-header rounded-2xl p-4 text-[var(--text-on-hero)] space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 space-y-1">
                <h2 className="font-display text-base font-bold leading-snug text-white">
                  Aturan Bulanan
                </h2>
                <p className="text-[11.5px] leading-relaxed text-white/80">
                  Kelola aturan pembayaran bulanan santri dengan mudah dan fleksibel.
                </p>
              </div>
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-white/15 border border-white/20 text-white">
                <CalendarPlus className="h-6 w-6" />
              </div>
            </div>
            {isAdmin && (
              <button
                type="button"
                onClick={() => {
                  setMError('');
                  setMonthlyFormOpen(true);
                }}
                className="submenu-option-active w-full h-10 rounded-full text-xs font-bold text-white inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <span>Buat Aturan Baru</span>
                <ChevronRight className="h-4 w-4" />
              </button>
            )}
          </div>

          {/* A.3, A.4 & A.5: Kartu Data Aturan Tagihan Bulanan lengkap dengan filter, Arsip & Detail */}
          <div className="bento-card p-3.5 md:p-5 space-y-3.5 md:space-y-4">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <div>
                <h2 className="font-display text-sm md:text-base font-bold text-[var(--text-primary)]">
                  <span className="md:hidden">Daftar Aturan Aktif</span>
                  <span className="hidden md:inline">Data Aturan Tagihan Bulanan</span>
                </h2>
                <p className="hidden md:block text-xs text-[var(--text-muted)]">
                  Pantau aturan aktif maupun arsip nonaktif. Tagihan di bulan yang sama otomatis dilewati agar tidak ganda.
                </p>
              </div>
              {isAdmin && state.monthlyRules.length > 0 && (
                <div className="hidden md:flex items-center gap-2 shrink-0">
                  <span className="text-[11px] font-medium text-[var(--text-secondary)] whitespace-nowrap">Periode Terbit:</span>
                  <input
                    type="month"
                    value={genMonth}
                    onChange={(e) => setGenMonth(e.target.value)}
                    className="input-pill font-mono w-40"
                  />
                </div>
              )}
            </div>

            <div className="hidden md:flex flex-col gap-2.5 md:flex-row md:items-center md:justify-between">
              <div className="relative flex-1 md:max-w-sm">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--text-muted)]" />
                <input
                  value={mListSearch}
                  onChange={(e) => setMListSearch(e.target.value)}
                  placeholder="Cari nama aturan, kode, atau catatan..."
                  className="w-full rounded-full border border-[var(--border)] bg-[var(--surface-muted)] py-2 pl-10 pr-4 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-primary)] focus:bg-[var(--surface-solid)]"
                />
              </div>
              <SegmentedControl
                ariaLabel="Filter status aturan bulanan"
                size="sm"
                value={mListStatus}
                onChange={setMListStatus}
                options={[
                  {id: 'all', label: 'Semua', badge: state.monthlyRules.length},
                  {id: 'aktif', label: 'Aktif', badge: activeRuleCount},
                  {id: 'terkunci', label: 'Terkunci Otomatis', badge: lockedRuleCount},
                  {id: 'arsip', label: 'Arsip (Nonaktif)', badge: archivedRuleCount},
                ]}
              />
            </div>

            {mListStatus === 'arsip' && (
              <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] px-3.5 py-2.5 text-[11px] text-[var(--text-secondary)] flex items-center gap-2">
                <Archive className="h-4 w-4 text-[var(--accent-amber)] shrink-0" />
                <span>Arsip hanya menampilkan aturan tagihan bulanan yang sudah <strong>nonaktif</strong>. Anda dapat mengaktifkannya kembali kapan saja.</span>
              </div>
            )}

            {filteredMonthlyRules.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-[var(--border-strong)] bg-[var(--surface-muted)] p-8 text-center text-xs text-[var(--text-muted)]">
                {state.monthlyRules.length === 0
                  ? 'Belum ada aturan tagihan bulanan. Silakan tambahkan aturan pertama menggunakan formulir di atas.'
                  : mListStatus === 'arsip'
                    ? 'Belum ada aturan tagihan bulanan yang masuk ke arsip (nonaktif).'
                    : 'Tidak ada aturan tagihan bulanan yang sesuai dengan filter.'}
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {filteredMonthlyRules.map((r) => {
                  const eligibleCount = state.students.filter((s) =>
                    matchesStudentTarget(r.targetAll, r.targetClassIds, r.targetRoomIds, s)
                  ).length;
                  const alreadyCount = state.bills.filter(
                    (b) => b.monthlyRuleId === r.id && b.periodMonth === genMonth && b.status !== 'batal'
                  ).length;
                  const totalIssued = state.bills.filter(
                    (b) => b.monthlyRuleId === r.id && b.status !== 'batal'
                  ).length;
                  const isFutureStart = r.startDate > todayISO;
                  const targetClassesLabel =
                    r.targetClassIds.length > 0
                      ? r.targetClassIds.map((id) => classMap.get(id) ?? id).join(', ')
                      : 'Semua Kelas';
                  const targetRoomsLabel =
                    r.targetRoomIds.length > 0
                      ? r.targetRoomIds.map((id) => roomMap.get(id) ?? id).join(', ')
                      : 'Semua Kamar';
                  const isAutoLocked = isMonthlyRuleAutoLocked(r, getTodayWIBISO());
                  const openRuleDetail = () =>
                    setDetailRow({
                      title: r.name,
                      subtitle: `${r.code} · Tagihan Bulanan`,
                      badge: r.isActive
                        ? isAutoLocked
                          ? 'Otomatis Aktif · Terkunci'
                          : isFutureStart
                          ? 'Menunggu Tanggal Mulai'
                          : 'Aktif'
                        : 'Arsip · Nonaktif',
                      badgeTone: !r.isActive ? 'amber' : isAutoLocked ? 'mint' : isFutureStart ? 'plum' : 'mint',
                      fields: [
                        {label: 'Kode Aturan', value: r.code, mono: true},
                        {label: 'Nominal per Bulan', value: formatIDR(r.amount), mono: true},
                        {label: 'Jatuh Tempo', value: `Tanggal ${r.dueDay} tiap bulan`},
                        {label: 'Berlaku Mulai', value: r.startDate, mono: true},
                        {
                          label: 'Penerbitan Otomatis',
                          value: r.autoPublish
                            ? `Setiap tgl ${r.autoPublishDay} s.d. ${formatIndonesianMonth(r.autoPublishUntilMonth ?? currentMonth)}`
                            : 'Tidak aktif (terbit manual)',
                          fullWidth: true,
                        },
                        ...(r.pendingAmount && r.pendingEffectiveFromMonth
                          ? [
                              {
                                label: 'Jadwal Tarif Baru',
                                value: `${formatIDR(r.pendingAmount)} mulai ${formatIndonesianMonth(r.pendingEffectiveFromMonth)}`,
                                fullWidth: true,
                                mono: true,
                              },
                            ]
                          : []),
                        {
                          label: 'Sasaran Santri',
                          value: r.targetAll
                            ? `Seluruh santri aktif (${eligibleCount} santri)`
                            : `${eligibleCount} santri aktif terpilih`,
                          fullWidth: true,
                        },
                        ...(!r.targetAll
                          ? [
                              {label: 'Kelas Terpilih', value: targetClassesLabel, fullWidth: true},
                              {label: 'Kamar Terpilih', value: targetRoomsLabel, fullWidth: true},
                            ]
                          : []),
                        {label: 'Total Tagihan Terbit', value: `${totalIssued} tagihan`, mono: true},
                        {label: `Terbit Periode ${genMonth}`, value: `${alreadyCount} santri`, mono: true},
                      ],
                      notes: r.notes || 'Tidak ada catatan tambahan.',
                    });
                  return (
                    <div
                      key={r.id}
                      className={`rounded-2xl border p-4 space-y-3 transition-colors ${
                        r.isActive
                          ? 'border-[var(--border)] bg-[var(--surface-muted)]/70'
                          : 'border-[var(--accent-amber)]/35 bg-[var(--accent-amber)]/5'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-display font-bold text-[var(--text-primary)] flex flex-wrap items-center gap-2">
                            <span className="truncate">{r.name}</span>
                            {!r.isActive ? (
                              <span className="rounded-md bg-[var(--accent-amber)]/15 px-1.5 py-0.5 text-[10px] font-semibold text-[var(--accent-amber)]">
                                Arsip · Nonaktif
                              </span>
                            ) : isAutoLocked ? (
                              <span className="inline-flex items-center gap-1 rounded-md bg-[var(--accent-mint)]/15 px-1.5 py-0.5 text-[10px] font-semibold text-[var(--accent-mint)]">
                                <Lock className="h-2.5 w-2.5" /> Otomatis · Terkunci
                              </span>
                            ) : isFutureStart ? (
                              <span className="rounded-md bg-[var(--accent-primary-soft)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--accent-primary)]">
                                Mulai {r.startDate}
                              </span>
                            ) : null}
                          </div>
                          <div className="font-mono text-xs text-[var(--text-muted)]">{r.code} · Jatuh tempo tgl {r.dueDay}</div>
                        </div>
                        <div className="font-mono text-base font-bold text-[var(--accent-plum)] shrink-0">{formatIDR(r.amount)}</div>
                      </div>
                      {r.notes && <p className="text-xs text-[var(--text-secondary)] line-clamp-2">{r.notes}</p>}
                      <div className="text-[11px] text-[var(--text-muted)]">
                        Sasaran: {r.targetAll ? 'Semua Santri Aktif' : 'Kelas/Kamar terpilih'} ({eligibleCount} santri) · Mulai {r.startDate}
                      </div>
                      {r.pendingAmount && r.pendingEffectiveFromMonth && (
                        <div className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent-primary-soft)] px-2.5 py-1 text-[11px] font-medium text-[var(--accent-primary)]">
                          <CalendarClock className="h-3.5 w-3.5 shrink-0" />
                          <span>
                            Jadwal tarif baru: <strong className="font-mono">{formatIDR(r.pendingAmount)}</strong> mulai {formatIndonesianMonth(r.pendingEffectiveFromMonth)}
                          </span>
                        </div>
                      )}

                      {isAdmin && r.isActive && (
                        <div className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface-solid)]/60 px-3 py-2">
                          <div className="min-w-0 text-[11px]">
                            <span className="font-semibold text-[var(--text-primary)]">
                              Terbit otomatis (01:00 WIB)
                            </span>
                            {r.autoPublish && r.autoPublishDay ? (
                              <p className="text-[var(--accent-mint)] font-medium">
                                Tiap tgl {r.autoPublishDay} s.d. {formatIndonesianMonth(r.autoPublishUntilMonth ?? currentMonth)}
                              </p>
                            ) : (
                              <p className="text-[var(--text-muted)]">Saat ini manual</p>
                            )}
                          </div>
                          <button
                            type="button"
                            role="switch"
                            aria-checked={Boolean(r.autoPublish)}
                            aria-label={`Otomatisasi ${r.name}`}
                            onClick={() => {
                              if (isAutoLocked) {
                                notify(
                                  `Otomatisasi "${r.name}" terkunci hingga akhir ${formatIndonesianMonth(r.autoPublishUntilMonth ?? currentMonth)}. Gunakan Koreksi Darurat jika perlu perubahan nominal.`,
                                  'info'
                                );
                                return;
                              }
                              setRuleAutoSetupTarget(r);
                              setRuleSetupDay(String(Math.min(Math.max(1, r.dueDay - 1), 1)));
                              setRuleSetupUntil(addMonthsToYM(currentMonth, 6));
                              setRuleSetupChecked(false);
                            }}
                            className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors cursor-pointer ${
                              r.autoPublish
                                ? 'border-[var(--accent-mint)] bg-[var(--accent-mint)]'
                                : 'border-[var(--border-strong)] bg-[var(--surface-muted)]'
                            }`}
                          >
                            <span
                              className={`inline-block h-4 w-4 rounded-full bg-white shadow-sm transition-transform ${
                                r.autoPublish ? 'translate-x-5' : 'translate-x-1'
                              }`}
                            />
                          </button>
                        </div>
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--border)]">
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={openRuleDetail}
                            className="inline-flex items-center gap-1 rounded-xl border border-[var(--border)] bg-[var(--surface-solid)] px-3 py-1.5 text-[11px] font-medium text-[var(--text-primary)] hover:border-[var(--border-strong)] cursor-pointer"
                          >
                            <Eye className="h-3.5 w-3.5" /> Detail
                          </button>
                          {isAdmin && isAutoLocked ? (
                            <button
                              type="button"
                              onClick={() => {
                                setEmergencyTarget({
                                  type: 'monthly_rule',
                                  id: r.id,
                                  name: r.name,
                                  currentAmount: r.amount,
                                });
                                setEmergencyAmount(String(r.amount));
                                setEmergencyReason('');
                              }}
                              className="inline-flex items-center gap-1 rounded-xl border border-[var(--accent-amber)]/45 bg-[var(--accent-amber)]/10 px-3 py-1.5 text-[11px] font-semibold text-[var(--accent-amber)] cursor-pointer"
                            >
                              <ShieldAlert className="h-3.5 w-3.5" /> Koreksi Darurat
                            </button>
                          ) : isAdmin ? (
                            <button
                              type="button"
                              onClick={() => toggleRuleActive(r)}
                              className="rounded-xl border border-[var(--border)] bg-[var(--surface-solid)] px-3 py-1.5 text-[11px] font-medium hover:border-[var(--border-strong)] cursor-pointer"
                            >
                              {r.isActive ? 'Nonaktifkan' : 'Aktifkan'}
                            </button>
                          ) : null}
                        </div>
                        {isAdmin && (
                          <MagneticButton
                            size="sm"
                            variant={isFutureStart ? 'ghost' : 'mint'}
                            disabled={!r.isActive || !genMonth}
                            onClick={() => generateBillsForRule(r)}
                          >
                            <CalendarPlus className="h-3.5 w-3.5" />
                            Terbitkan {genMonth} ({Math.max(eligibleCount - alreadyCount, 0)})
                          </MagneticButton>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {tab === 'nonbulanan' && (
        <div key="tab-nonbulanan" className="space-y-4 animate-fade-rise">


          {/* A.12 & A.3: Daftar Tagihan Nonbulanan (Katalog + Arsip Nonaktif + Detail) dengan desain serupa A.4 */}
          <div className="bento-card p-5 space-y-4">
            <div>
              <h2 className="font-display text-base font-bold text-[var(--text-primary)]">Daftar Tagihan Nonbulanan</h2>
              <p className="text-xs text-[var(--text-muted)]">
                Menampilkan seluruh katalog tagihan nonbulanan aktif maupun arsip nonaktif beserta ringkasan tagihan yang sudah diterbitkan.
              </p>
            </div>

            <div className="hidden md:flex flex-col gap-2.5 md:flex-row md:items-center md:justify-between">
              <div className="relative flex-1 md:max-w-sm">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--text-muted)]" />
                <input
                  value={nbListSearch}
                  onChange={(e) => setNbListSearch(e.target.value)}
                  placeholder="Cari nama katalog, kode, atau catatan..."
                  className="w-full rounded-full border border-[var(--border)] bg-[var(--surface-muted)] py-2 pl-10 pr-4 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-primary)] focus:bg-[var(--surface-solid)]"
                />
              </div>
              <SegmentedControl
                ariaLabel="Filter status katalog nonbulanan"
                size="sm"
                value={nbListStatus}
                onChange={setNbListStatus}
                options={[
                  {id: 'all', label: 'Semua', badge: state.catalog.length},
                  {id: 'aktif', label: 'Aktif', badge: activeCatalogCount},
                  {id: 'terkunci', label: 'Terkunci Otomatis', badge: lockedCatalogCount},
                  {id: 'arsip', label: 'Arsip (Nonaktif)', badge: archivedCatalogCount},
                ]}
              />
            </div>

            {nbListStatus === 'arsip' && (
              <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] px-3.5 py-2.5 text-[11px] text-[var(--text-secondary)] flex items-center gap-2">
                <Archive className="h-4 w-4 text-[var(--accent-amber)] shrink-0" />
                <span>Arsip hanya menampilkan katalog tagihan nonbulanan yang sudah <strong>nonaktif</strong>. Anda dapat mengaktifkannya kembali kapan saja.</span>
              </div>
            )}

            {filteredCatalogItems.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-[var(--border-strong)] bg-[var(--surface-muted)] p-8 text-center text-xs text-[var(--text-muted)]">
                {state.catalog.length === 0
                  ? 'Belum ada katalog tagihan nonbulanan. Tambahkan item pertama melalui tombol + di kanan bawah.'
                  : nbListStatus === 'arsip'
                    ? 'Belum ada katalog nonbulanan yang masuk ke arsip (nonaktif).'
                    : 'Tidak ada katalog nonbulanan yang sesuai dengan filter.'}
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {filteredCatalogItems.map((cat) => {
                  const issuedBills = state.bills.filter((b) => b.catalogId === cat.id && b.status !== 'batal');
                  const paidCount = issuedBills.filter((b) => b.status === 'lunas').length;
                  const isCatLocked = isCatalogAutoLocked(cat, getTodayWIBISO());
                  const openCatDetail = () =>
                    setDetailRow({
                      title: cat.name,
                      subtitle: `${cat.code} · Katalog Nonbulanan`,
                      badge: cat.isActive ? (isCatLocked ? 'Otomatis · Terkunci' : 'Aktif') : 'Arsip · Nonaktif',
                      badgeTone: cat.isActive ? 'mint' : 'amber',
                      fields: [
                        {label: 'Kode Katalog', value: cat.code, mono: true},
                        {label: 'Nominal', value: formatIDR(cat.defaultAmount), mono: true},
                        {label: 'Status', value: cat.isActive ? 'Aktif' : 'Nonaktif (Arsip)'},
                        {
                          label: 'Penerbitan Otomatis',
                          value: cat.autoPublish && cat.autoPublishDate
                            ? `Terbit ${formatIndonesianDateShort(cat.autoPublishDate)} · Jatuh tempo ${cat.dueDate ? formatIndonesianDateShort(cat.dueDate) : '—'}`
                            : 'Tidak aktif (manual)',
                          fullWidth: true,
                        },
                        {label: 'Tagihan Terbit', value: `${issuedBills.length} tagihan`, mono: true},
                        {label: 'Sudah Lunas', value: `${paidCount} tagihan`, mono: true},
                        {label: 'Belum Lunas', value: `${Math.max(0, issuedBills.length - paidCount)} tagihan`, mono: true},
                      ],
                      notes: cat.notes || 'Tidak ada catatan katalog.',
                    });
                  return (
                    <div
                      key={cat.id}
                      className={`rounded-2xl border p-4 space-y-3 transition-colors ${
                        cat.isActive
                          ? 'border-[var(--border)] bg-[var(--surface-muted)]/70'
                          : 'border-[var(--accent-amber)]/35 bg-[var(--accent-amber)]/5'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-display font-bold text-[var(--text-primary)] flex flex-wrap items-center gap-2">
                            <span className="truncate">{cat.name}</span>
                            {!cat.isActive ? (
                              <span className="rounded-md bg-[var(--accent-amber)]/15 px-1.5 py-0.5 text-[10px] font-semibold text-[var(--accent-amber)]">
                                Arsip · Nonaktif
                              </span>
                            ) : isCatLocked ? (
                              <span className="inline-flex items-center gap-1 rounded-md bg-[var(--accent-mint)]/15 px-1.5 py-0.5 text-[10px] font-semibold text-[var(--accent-mint)]">
                                <Lock className="h-2.5 w-2.5" /> Terjadwal {cat.autoPublishDate}
                              </span>
                            ) : null}
                          </div>
                          <div className="font-mono text-xs text-[var(--text-muted)]">{cat.code}</div>
                        </div>
                        <div className="font-mono text-base font-bold text-[var(--accent-plum)] shrink-0">
                          {formatIDR(cat.defaultAmount)}
                        </div>
                      </div>
                      {cat.notes && <p className="text-xs text-[var(--text-secondary)] line-clamp-2">{cat.notes}</p>}
                      <div className="text-[11px] text-[var(--text-muted)]">
                        Tagihan terbit: <strong className="font-mono text-[var(--text-primary)]">{issuedBills.length}</strong> · Lunas: <strong className="font-mono text-[var(--accent-mint)]">{paidCount}</strong>
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--border)]">
                        <button
                          type="button"
                          onClick={openCatDetail}
                          className="inline-flex items-center gap-1 rounded-xl border border-[var(--border)] bg-[var(--surface-solid)] px-3 py-1.5 text-[11px] font-medium text-[var(--text-primary)] hover:border-[var(--border-strong)] cursor-pointer"
                        >
                          <Eye className="h-3.5 w-3.5" /> Detail
                        </button>
                        {isAdmin && isCatLocked ? (
                          <button
                            type="button"
                            onClick={() => {
                              setEmergencyTarget({
                                type: 'bill_catalog',
                                id: cat.id,
                                name: cat.name,
                                currentAmount: cat.defaultAmount,
                              });
                              setEmergencyAmount(String(cat.defaultAmount));
                              setEmergencyReason('');
                            }}
                            className="inline-flex items-center gap-1 rounded-xl border border-[var(--accent-amber)]/45 bg-[var(--accent-amber)]/10 px-3 py-1.5 text-[11px] font-semibold text-[var(--accent-amber)] cursor-pointer"
                          >
                            <ShieldAlert className="h-3.5 w-3.5" /> Koreksi Darurat
                          </button>
                        ) : isAdmin ? (
                          <button
                            type="button"
                            onClick={() => toggleCatalogActive(cat)}
                            className="rounded-xl border border-[var(--border)] bg-[var(--surface-solid)] px-3 py-1.5 text-[11px] font-medium hover:border-[var(--border-strong)] cursor-pointer"
                          >
                            {cat.isActive ? 'Nonaktifkan (Arsip)' : 'Aktifkan Kembali'}
                          </button>
                        ) : null}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {tab === 'ubah_nominal' && (
        <div key="tab-ubah-nominal" className="space-y-4 animate-fade-rise">
          <div className="hidden md:flex bento-card p-3.5 sm:p-4 flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <div className="relative flex-1 md:max-w-md">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--text-muted)]" />
              <input
                value={ncSearch}
                onChange={(e) => setNcSearch(e.target.value)}
                placeholder="Cari nama tagihan, catatan, periode, atau petugas..."
                className="w-full rounded-full border border-[var(--border)] bg-[var(--surface-muted)] py-2.5 pl-10 pr-4 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-primary)] focus:bg-[var(--surface-solid)] transition-colors"
              />
            </div>
            <SegmentedControl
              ariaLabel="Filter jenis perubahan nominal"
              size="sm"
              value={ncKindFilter}
              onChange={setNcKindFilter}
              options={[
                {id: "all", label: "Semua", badge: state.nominalChanges.length},
                {id: "bulanan", label: "Bulanan"},
                {id: "nonbulanan", label: "Nonbulanan"},
              ]}
            />
          </div>

          <SmoothHeight>
            <div key={`nc-${ncKindFilter}`} className="bento-card p-5 space-y-3 content-swap-enter">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-display text-base font-bold text-[var(--text-primary)]">Riwayat Perubahan Nominal</h2>
                  <p className="text-xs text-[var(--text-muted)]">
                    Daftar seluruh penyesuaian nominal tagihan bulanan maupun katalog nonbulanan. Untuk mengubah nominal baru, klik tombol <strong>+</strong> di kanan bawah.
                  </p>
                </div>
              </div>

              {filteredNominalChanges.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-[var(--border-strong)] bg-[var(--surface-muted)] p-8 text-center text-xs text-[var(--text-muted)]">
                  {state.nominalChanges.length === 0
                    ? "Belum ada riwayat perubahan nominal."
                    : "Tidak ada riwayat perubahan nominal yang cocok dengan filter."}
                </div>
              ) : (
                <div className="divide-y divide-[var(--border)]">
                  {filteredNominalChanges.map((nc) => {
                    const isNonMonthly = nc.billCategory === "nonbulanan";
                    return (
                      <div
                        key={nc.id}
                        onClick={() =>
                          setDetailRow({
                            title: `Perubahan Nominal · ${nc.ruleName}`,
                            subtitle: nc.effectiveReferenceLabel || `Berlaku mulai ${nc.effectiveFromMonth}`,
                            highlightLabel: isNonMonthly ? "Nominal Katalog Baru" : "Deposit Otomatis Terbentuk",
                            highlightValue: isNonMonthly ? formatIDR(nc.newAmount) : formatIDR(nc.totalDepositGenerated),
                            highlightTone: isNonMonthly ? "plum" : "mint",
                            badge: isNonMonthly ? "Nonbulanan" : `${nc.affectedBillCount} tagihan`,
                            badgeTone: "plum",
                            fields: [
                              {label: "Kategori", value: isNonMonthly ? "Katalog Nonbulanan" : "Tagihan Bulanan"},
                              {label: "Nominal Lama", value: formatIDR(nc.oldAmount), mono: true},
                              {label: "Nominal Baru", value: formatIDR(nc.newAmount), mono: true, tone: "coral"},
                              {label: "Batas Berlaku", value: nc.effectiveReferenceLabel || `Mulai ${nc.effectiveFromMonth}`, fullWidth: true},
                              {label: "Tagihan Terdampak", value: isNonMonthly ? "Penerbitan berikutnya" : `${nc.affectedBillCount} tagihan`, mono: true},
                              {label: "Diubah Oleh", value: nc.changedByName},
                              {label: "Waktu Perubahan", value: formatDateWIB(nc.createdAt, true), mono: true, fullWidth: true},
                            ],
                            notes: nc.notes,
                          })
                        }
                        className="interactive-row px-2 -mx-2 rounded-xl py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="font-medium text-[var(--text-primary)] flex flex-wrap items-center gap-2">
                            <span>{nc.ruleName}</span>
                            <span className="rounded-md bg-[var(--accent-primary-soft)] px-1.5 py-0.5 text-[10px] font-bold uppercase text-[var(--accent-primary)]">
                              {isNonMonthly ? "Nonbulanan" : "Bulanan"}
                            </span>
                          </div>
                          <div className="text-[11px] text-[var(--text-secondary)] mt-0.5">
                            {nc.effectiveReferenceLabel || `Mulai ${nc.effectiveFromMonth}`}
                          </div>
                          <div className="text-[11px] text-[var(--text-muted)] mt-0.5">{nc.notes} · {nc.changedByName}</div>
                        </div>
                        <div className="font-mono text-right shrink-0">
                          <div>{formatIDR(nc.oldAmount)} → {formatIDR(nc.newAmount)}</div>
                          {!isNonMonthly && (
                            <div className="text-[var(--accent-mint)]">Deposit +{formatIDR(nc.totalDepositGenerated)}</div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </SmoothHeight>
        </div>
      )}

      <BottomSheet
        open={manualOpen && isAdmin}
        onClose={() => setManualOpen(false)}
        title="Tambah Tagihan Satuan"
        subtitle="Pilih santri aktif dengan pencarian Nama, NIK, atau NIS"
        maxWidthClass="max-w-2xl"
      >
        <form onSubmit={createManualBill} className="space-y-4 text-sm">
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-[var(--text-secondary)]">Pilih Santri Aktif</span>
              {manualStudentId && studentMap.get(manualStudentId) && (
                <span className="text-[11px] font-semibold text-[var(--accent-mint)] truncate">
                  Terpilih: {studentMap.get(manualStudentId)?.fullName}
                </span>
              )}
            </div>
            <StudentSearchSelector
              state={state}
              selectedId={manualStudentId}
              onSelect={(id) => setManualStudentId(id)}
              onViewDetail={(s) => setManualDetailStudent(s)}
              activeOnly
              maxHeightClass="max-h-56"
              emptyLabel="Tidak ada santri aktif yang sesuai pencarian."
            />
          </div>
          <Field label="Nama Tagihan">
            <input value={manualTitle} onChange={(e) => setManualTitle(e.target.value)} placeholder="Contoh: Seragam / Kitab / Kegiatan" className="input-pill" required />
          </Field>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="Nominal (IDR)">
              <input type="number" min={1} value={manualAmount} onChange={(e) => setManualAmount(e.target.value)} className="input-pill font-mono" required />
            </Field>
            <Field label="Jatuh Tempo">
              <input type="date" value={manualDue} onChange={(e) => setManualDue(e.target.value)} className="input-pill font-mono" required />
            </Field>
          </div>
          <div className="pt-2 flex justify-end gap-2">
            <MagneticButton type="button" variant="ghost" onClick={() => setManualOpen(false)}>Batal</MagneticButton>
            <MagneticButton type="submit" variant="primary" disabled={!manualStudentId}>
              Simpan Tagihan
            </MagneticButton>
          </div>
        </form>
      </BottomSheet>

      <StudentDetailSheet
        student={manualDetailStudent}
        state={state}
        user={user}
        onClose={() => setManualDetailStudent(null)}
        hidePayButton
      />

      <RowDetailModal detail={detailRow} onClose={() => setDetailRow(null)} />

      {/* B.6: Konfirmasi Simpan Aturan Tagihan Bulanan */}
      <BottomSheet
        open={Boolean(pendingMonthlyRule)}
        onClose={() => {
          setPendingMonthlyRule(null);
          setMonthlyConfirmChecked(false);
        }}
        title="Konfirmasi Aturan Tagihan Bulanan"
        subtitle="Periksa kembali seluruh detail sebelum aturan disimpan"
        maxWidthClass="max-w-lg"
      >
        {pendingMonthlyRule && (() => {
          const firstRun = pendingMonthlyRule.autoPublish && pendingMonthlyRule.autoPublishDay
            ? computeFirstAutoPublishDate({
                startDate: pendingMonthlyRule.startDate,
                dueDay: pendingMonthlyRule.dueDay,
                autoPublishDay: pendingMonthlyRule.autoPublishDay,
              })
            : null;
          return (
            <div className="space-y-4 text-xs">
              <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface-muted)] p-4 space-y-2">
                <div className="flex justify-between gap-2"><span className="text-[var(--text-muted)]">Nama Tagihan</span><strong className="text-[var(--text-primary)]">{pendingMonthlyRule.name}</strong></div>
                <div className="flex justify-between gap-2"><span className="text-[var(--text-muted)]">Kode</span><span className="font-mono font-semibold">{pendingMonthlyRule.code}</span></div>
                <div className="flex justify-between gap-2"><span className="text-[var(--text-muted)]">Nominal Resmi</span><strong className="font-mono text-[var(--accent-primary)]">{formatIDR(pendingMonthlyRule.amount)}</strong></div>
                <div className="flex justify-between gap-2"><span className="text-[var(--text-muted)]">Berlaku Mulai</span><span className="font-mono">{formatIndonesianDateShort(pendingMonthlyRule.startDate)}</span></div>
                <div className="flex justify-between gap-2"><span className="text-[var(--text-muted)]">Jatuh Tempo</span><span>Tanggal {pendingMonthlyRule.dueDay} tiap bulan</span></div>
                {pendingMonthlyRule.autoPublish && (
                  <>
                    <div className="flex justify-between gap-2 pt-2 border-t border-[var(--border)]"><span className="text-[var(--text-muted)]">Terbit Otomatis</span><strong>Tanggal {pendingMonthlyRule.autoPublishDay} (01:00 WIB)</strong></div>
                    {firstRun && (
                      <div className="flex justify-between gap-2"><span className="text-[var(--text-muted)]">Terbit Pertama</span><strong className="text-[var(--accent-mint)]">{formatIndonesianDateShort(firstRun.date)}</strong></div>
                    )}
                    <div className="flex justify-between gap-2"><span className="text-[var(--text-muted)]">Aktif Sampai</span><strong>{formatIndonesianMonth(pendingMonthlyRule.autoPublishUntilMonth ?? '')}</strong></div>
                  </>
                )}
              </div>

              {pendingMonthlyRule.autoPublish && (
                <div className="space-y-3">
                  <div className="rounded-xl border border-[var(--accent-amber)]/40 bg-[var(--accent-amber)]/10 p-3 text-[11px] text-[var(--text-primary)] leading-relaxed">
                    <strong>Ketentuan Otomatisasi:</strong> Nominal & aturan <strong>dikunci</strong> hingga akhir bulan otomatisasi terakhir. Tagihan yang terbit adalah <strong>tagihan resmi</strong> (bukan perkiraan). Perubahan darurat hanya bisa dilakukan melalui persetujuan <strong>semua Pimpinan aktif & minimal 2 Petugas aktif</strong>.
                  </div>
                  <label className="flex items-start gap-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface-solid)]/60 p-3 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={monthlyConfirmChecked}
                      onChange={(e) => setMonthlyConfirmChecked(e.target.checked)}
                      className="mt-0.5"
                    />
                    <span className="font-medium text-[var(--text-primary)]">
                      Saya telah membaca dan memahami semua ketentuan otomatisasi penerbitan.
                    </span>
                  </label>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-1">
                <MagneticButton type="button" variant="ghost" onClick={() => setPendingMonthlyRule(null)}>
                  Periksa Lagi
                </MagneticButton>
                <MagneticButton
                  type="button"
                  variant="primary"
                  disabled={Boolean(pendingMonthlyRule.autoPublish && !monthlyConfirmChecked)}
                  onClick={() => finalizeCreateMonthlyRule(pendingMonthlyRule)}
                >
                  Simpan & Aktifkan
                </MagneticButton>
              </div>
            </div>
          );
        })()}
      </BottomSheet>

      {/* B.13: Konfirmasi Simpan Katalog Nonbulanan Otomatis */}
      <BottomSheet
        open={Boolean(pendingCatalogItem)}
        onClose={() => {
          setPendingCatalogItem(null);
          setCatalogConfirmChecked(false);
        }}
        title="Konfirmasi Katalog Otomatis"
        subtitle="Pastikan jadwal penerbitan & nominal katalog sudah benar"
        maxWidthClass="max-w-lg"
      >
        {pendingCatalogItem && (
          <div className="space-y-4 text-xs">
            <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface-muted)] p-4 space-y-2">
              <div className="flex justify-between gap-2"><span className="text-[var(--text-muted)]">Nama Katalog</span><strong>{pendingCatalogItem.name}</strong></div>
              <div className="flex justify-between gap-2"><span className="text-[var(--text-muted)]">Kode</span><span className="font-mono font-semibold">{pendingCatalogItem.code}</span></div>
              <div className="flex justify-between gap-2"><span className="text-[var(--text-muted)]">Nominal Resmi</span><strong className="font-mono text-[var(--accent-primary)]">{formatIDR(pendingCatalogItem.defaultAmount)}</strong></div>
              <div className="flex justify-between gap-2"><span className="text-[var(--text-muted)]">Terbit Otomatis</span><strong>{pendingCatalogItem.autoPublishDate ? formatIndonesianDateShort(pendingCatalogItem.autoPublishDate) : '-'} (01:00 WIB)</strong></div>
              <div className="flex justify-between gap-2"><span className="text-[var(--text-muted)]">Jatuh Tempo</span><strong>{pendingCatalogItem.dueDate ? formatIndonesianDateShort(pendingCatalogItem.dueDate) : '-'}</strong></div>
            </div>
            <div className="rounded-xl border border-[var(--accent-amber)]/40 bg-[var(--accent-amber)]/10 p-3 text-[11px] leading-relaxed">
              Nominal katalog akan terkunci mengikuti jadwal otomatisasi. Tagihan yang diterbitkan bersifat <strong>resmi</strong> dan santri baru setelah tanggal terbit akan otomatis mendapat tagihan ini.
            </div>
            <label className="flex items-start gap-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface-solid)]/60 p-3 cursor-pointer">
              <input
                type="checkbox"
                checked={catalogConfirmChecked}
                onChange={(e) => setCatalogConfirmChecked(e.target.checked)}
                className="mt-0.5"
              />
              <span className="font-medium text-[var(--text-primary)]">
                Saya telah membaca dan memahami semua ketentuan otomatisasi penerbitan.
              </span>
            </label>
            <div className="flex justify-end gap-2">
              <MagneticButton type="button" variant="ghost" onClick={() => setPendingCatalogItem(null)}>
                Batal
              </MagneticButton>
              <MagneticButton
                type="button"
                variant="mint"
                disabled={!catalogConfirmChecked}
                onClick={() => finalizeCreateCatalogItem(pendingCatalogItem)}
              >
                Simpan Katalog Otomatis
              </MagneticButton>
            </div>
          </div>
        )}
      </BottomSheet>

      {/* B.3: Konfirmasi Terbit Manual Sebelum Tanggal Otomatis */}
      <BottomSheet
        open={Boolean(earlyPublishRule)}
        onClose={() => setEarlyPublishRule(null)}
        title="Konfirmasi Terbit Lebih Awal"
        subtitle="Aturan ini sedang memiliki jadwal penerbitan otomatis"
        maxWidthClass="max-w-lg"
      >
        {earlyPublishRule && (
          <div className="space-y-4 text-xs">
            <div className="rounded-xl border border-[var(--accent-amber)]/45 bg-[var(--accent-amber)]/10 p-3.5 text-[11px] leading-relaxed text-[var(--text-primary)]">
              Anda akan menerbitkan <strong>{earlyPublishRule.name}</strong> periode <strong>{genMonth}</strong> sebelum tanggal otomatis (tanggal <strong>{earlyPublishRule.autoPublishDay}</strong>).
            </div>
            <ul className="space-y-1.5 text-[11px] text-[var(--text-secondary)] list-disc pl-4 leading-relaxed">
              <li>Tagihan yang terbit sekarang adalah <strong>tagihan resmi</strong> (bukan perkiraan).</li>
              <li>Saat tanggal otomatis tiba, sistem <strong>tidak akan membuat tagihan ganda</strong> untuk santri yang sudah terbit.</li>
              <li>Santri baru yang mendaftar di bulan ini akan otomatis menerima tagihan ini saat disimpan.</li>
            </ul>
            <div className="flex justify-end gap-2 pt-1">
              <MagneticButton type="button" variant="ghost" onClick={() => setEarlyPublishRule(null)}>
                Batal
              </MagneticButton>
              <MagneticButton type="button" variant="mint" onClick={() => executeGenerateBillsForRule(earlyPublishRule)}>
                Ya, Terbitkan Sekarang
              </MagneticButton>
            </div>
          </div>
        )}
      </BottomSheet>

      {/* B.2: Aktifkan Otomatisasi pada Aturan Bulanan yang Sudah Ada */}
      <BottomSheet
        open={Boolean(ruleAutoSetupTarget)}
        onClose={() => {
          setRuleAutoSetupTarget(null);
          setRuleSetupChecked(false);
        }}
        title="Aktifkan Terbit Otomatis"
        subtitle={ruleAutoSetupTarget?.name}
        maxWidthClass="max-w-lg"
      >
        {ruleAutoSetupTarget && (
          <form onSubmit={saveRuleAutoPublish} className="space-y-4 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Field label={`Tanggal Terbit (1–${Math.max(1, ruleAutoSetupTarget.dueDay - 1)}) *`}>
                <input
                  type="number"
                  min={1}
                  max={Math.max(1, ruleAutoSetupTarget.dueDay - 1)}
                  value={ruleSetupDay}
                  onChange={(e) => setRuleSetupDay(e.target.value)}
                  className="input-pill font-mono"
                  required
                />
              </Field>
              <Field label="Otomatis Sampai Bulan *">
                <input
                  type="month"
                  value={ruleSetupUntil}
                  onChange={(e) => setRuleSetupUntil(e.target.value)}
                  className="input-pill font-mono"
                  required
                />
              </Field>
            </div>
            <div className="rounded-xl border border-[var(--accent-amber)]/40 bg-[var(--accent-amber)]/10 p-3 text-[11px] leading-relaxed">
              Setelah diaktifkan, nominal <strong>{formatIDR(ruleAutoSetupTarget.amount)}</strong> dan status aturan akan <strong>terkunci</strong> hingga akhir bulan otomatisasi terakhir. Perubahan darurat hanya bisa melalui persetujuan semua Pimpinan aktif & minimal 2 Petugas aktif.
            </div>
            <label className="flex items-start gap-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface-solid)]/60 p-3 cursor-pointer">
              <input
                type="checkbox"
                checked={ruleSetupChecked}
                onChange={(e) => setRuleSetupChecked(e.target.checked)}
                className="mt-0.5"
              />
              <span className="font-medium text-[var(--text-primary)]">
                Saya telah membaca dan memahami semua ketentuan otomatisasi penerbitan.
              </span>
            </label>
            <div className="flex justify-end gap-2">
              <MagneticButton type="button" variant="ghost" onClick={() => setRuleAutoSetupTarget(null)}>
                Batal
              </MagneticButton>
              <MagneticButton type="submit" variant="mint" disabled={!ruleSetupChecked}>
                Aktifkan Otomatisasi
              </MagneticButton>
            </div>
          </form>
        )}
      </BottomSheet>

      {/* B.7: Pengajuan Koreksi Darurat */}
      <BottomSheet
        open={Boolean(emergencyTarget)}
        onClose={() => setEmergencyTarget(null)}
        title="Ajukan Koreksi Darurat"
        subtitle="Wajib disetujui semua Pimpinan aktif & minimal 2 Petugas aktif"
        maxWidthClass="max-w-lg"
      >
        {emergencyTarget && (
          <form onSubmit={submitEmergencyEditRequest} className="space-y-4 text-xs">
            <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] p-3.5 space-y-1">
              <p className="font-bold text-[var(--text-primary)]">{emergencyTarget.name}</p>
              <p className="text-[var(--text-muted)]">
                Nominal saat ini: <strong className="font-mono text-[var(--text-primary)]">{formatIDR(emergencyTarget.currentAmount)}</strong>
              </p>
            </div>
            <Field label="Nominal Koreksi Baru (IDR) *">
              <input
                type="number"
                min={1}
                value={emergencyAmount}
                onChange={(e) => setEmergencyAmount(e.target.value)}
                className="input-pill font-mono"
                required
              />
            </Field>
            <Field label="Alasan Koreksi Darurat (Wajib Jelas) *">
              <textarea
                rows={3}
                value={emergencyReason}
                onChange={(e) => setEmergencyReason(e.target.value)}
                placeholder="Jelaskan mengapa nominal aturan otomatis harus dikoreksi..."
                className="input-pill"
                required
              />
            </Field>
            <p className="text-[11px] text-[var(--text-muted)] leading-relaxed">
              Permintaan akan muncul di menu <strong>Pusat Persetujuan</strong>. Setelah semua Pimpinan aktif dan minimal 2 Petugas aktif menyetujui, Admin dapat mengeksekusi perubahan nominal tersebut.
            </p>
            <div className="flex justify-end gap-2">
              <MagneticButton type="button" variant="ghost" onClick={() => setEmergencyTarget(null)}>
                Batal
              </MagneticButton>
              <MagneticButton type="submit" variant="primary">
                Kirim Pengajuan
              </MagneticButton>
            </div>
          </form>
        )}
      </BottomSheet>

      <BottomSheet
        open={monthlyFormOpen && isAdmin}
        onClose={() => setMonthlyFormOpen(false)}
        title="Buat Aturan Tagihan Bulanan"
        subtitle="Atur jadwal rutin bulanan, sasaran santri, dan otomatisasi terbit"
        maxWidthClass="max-w-3xl"
      >
            <form onSubmit={createMonthlyRule} noValidate className="space-y-4 text-xs">
              <div>
                <h2 className="font-display text-base font-bold">Buat Aturan Tagihan Bulanan</h2>
                <p className="text-xs text-[var(--text-muted)]">
                  Contoh: SPP Syahriah Bulanan, Iuran Makan, atau Asrama. Setelah disimpan, tagihan bisa diterbitkan setiap bulan dalam 1 klik.
                </p>
              </div>
              {mError && (
                <div className="rounded-xl bg-[var(--accent-danger-soft)] px-3.5 py-2.5 text-xs font-medium text-[var(--accent-danger)] flex items-start gap-2">
                  <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>{mError}</span>
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                <div className="lg:col-span-2">
                  <Field label="Nama Tagihan *">
                    <input
                      value={mName}
                      onChange={(e) => {
                        setMName(e.target.value);
                        if (mWarnField === 'name') setMWarnField('');
                      }}
                      placeholder="Contoh: SPP Syahriah Bulanan"
                      className={`input-pill ${mWarnField === 'name' ? 'warning-highlight' : ''}`}
                    />
                  </Field>
                </div>
                <Field label="Kode (Opsional)">
                  <input
                    value={mCode}
                    onChange={(e) => {
                      setMCode(e.target.value.toUpperCase());
                      if (mWarnField === 'code') setMWarnField('');
                    }}
                    placeholder="SPP-BLN"
                    className={`input-pill font-mono ${mWarnField === 'code' ? 'warning-highlight' : ''}`}
                  />
                </Field>
                <Field label="Nominal (IDR) *">
                  <input
                    type="number"
                    min={1}
                    value={mAmount}
                    onChange={(e) => {
                      setMAmount(e.target.value);
                      if (mWarnField === 'amount') setMWarnField('');
                    }}
                    className={`input-pill font-mono ${mWarnField === 'amount' ? 'warning-highlight' : ''}`}
                  />
                </Field>
                <Field label="Jatuh Tempo (Tgl 1–28)">
                  <input type="number" min={1} max={28} value={mDueDay} onChange={(e) => setMDueDay(e.target.value)} className="input-pill font-mono" />
                </Field>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <Field label="Berlaku Mulai *">
                    <input
                      type="date"
                      value={mStartDate}
                      onChange={(e) => {
                        setMStartDate(e.target.value);
                        if (mWarnField === 'startDate') setMWarnField('');
                      }}
                      className={`input-pill font-mono ${mWarnField === 'startDate' ? 'warning-highlight' : ''}`}
                    />
                  </Field>
                  {/* A.6: Penjelasan singkat "Berlaku Mulai" */}
                  <p className="text-[11px] text-[var(--text-muted)] leading-snug px-1">
                    Tanggal pertama aturan ini boleh diterbitkan. Jika diisi tanggal masa depan, tagihan baru bisa diterbitkan saat tanggal tersebut tiba.
                  </p>
                </div>
                <div className="sm:col-span-2">
                  <Field label="Catatan (Opsional)">
                    <input value={mNotes} onChange={(e) => setMNotes(e.target.value)} placeholder="Termasuk asrama & makan..." className="input-pill" />
                  </Field>
                </div>
              </div>

              <label className="inline-flex items-center gap-2 text-xs font-medium cursor-pointer">
                <input type="checkbox" checked={mTargetAll} onChange={(e) => setMTargetAll(e.target.checked)} />
                Targetkan seluruh santri aktif
              </label>

              {!mTargetAll && (
                <div className="space-y-3">
                  {/* A.1: Opsi 1 dengan bahasa mudah & saran penutup kekurangan */}
                  <div className="rounded-xl border border-[var(--border)] bg-[var(--accent-primary-soft)]/50 px-3.5 py-2.5 text-[11px] text-[var(--text-secondary)] flex items-start gap-2 leading-relaxed">
                    <Info className="h-4 w-4 text-[var(--accent-primary)] shrink-0 mt-0.5" />
                    <div>
                      Pilih <strong>Kelas saja</strong> untuk menagih semua santri di kelas tersebut, <strong>Kamar saja</strong> untuk semua santri di kamar tersebut, atau pilih <strong>keduanya</strong> untuk menagih santri yang berada di kelas <em>sekaligus</em> kamar terpilih. Jika ada 1–2 santri yang perlu dikecualikan atau berbeda tarif, gunakan menu <strong>Potongan &amp; Keringanan</strong> atau <strong>Tagihan Satuan</strong>.
                    </div>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface-muted)] p-3.5 space-y-2">
                      <div className="text-xs font-semibold">Pilih Kelas (Boleh lebih dari satu)</div>
                      <div className="flex flex-wrap gap-2">
                        {state.classes.filter((c) => c.isActive).map((c) => (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() => toggleArr(mSelClasses, c.id, setMSelClasses)}
                            className={`rounded-full px-3 py-1.5 text-xs cursor-pointer transition-all ${
                              mSelClasses.includes(c.id)
                                ? 'bg-[var(--nav-active-bg)] text-[var(--nav-active-text)]'
                                : 'bg-[var(--surface)] border border-[var(--border)] text-[var(--text-secondary)]'
                            }`}
                          >
                            {c.name}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface-muted)] p-3.5 space-y-2">
                      <div className="text-xs font-semibold">Pilih Kamar (Boleh lebih dari satu)</div>
                      <div className="flex flex-wrap gap-2">
                        {state.rooms.filter((r) => r.isActive).map((r) => (
                          <button
                            key={r.id}
                            type="button"
                            onClick={() => toggleArr(mSelRooms, r.id, setMSelRooms)}
                            className={`rounded-full px-3 py-1.5 text-xs cursor-pointer transition-all ${
                              mSelRooms.includes(r.id)
                                ? 'bg-[var(--accent-mint)] text-[var(--accent-mint-text)] font-semibold'
                                : 'bg-[var(--surface)] border border-[var(--border)] text-[var(--text-secondary)]'
                            }`}
                          >
                            {r.name}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* B.4 & B.5: Otomatisasi Penerbitan Bulanan (tanpa teks ON/OFF) */}
              <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface-muted)]/70 p-4 space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-xs font-bold text-[var(--text-primary)]">
                      <CalendarClock className="h-4 w-4 text-[var(--accent-primary)] shrink-0" />
                      <span>Terbitkan otomatis setiap bulan</span>
                    </div>
                    <p className="text-[11px] text-[var(--text-muted)] mt-0.5 leading-snug">
                      Penerbitan berjalan otomatis jam <strong>01:00 WIB</strong> tanpa perlu login. Selama masa aktif otomatisasi, nominal dan aturan tidak dapat diubah kecuali lewat Koreksi Darurat.
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={mAutoPublish}
                    aria-label="Aktifkan penerbitan otomatis tagihan bulanan"
                    onClick={() => setMAutoPublish((v) => !v)}
                    className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border transition-colors cursor-pointer ${
                      mAutoPublish
                        ? 'border-[var(--accent-mint)] bg-[var(--accent-mint)]'
                        : 'border-[var(--border-strong)] bg-[var(--surface-solid)]'
                    }`}
                  >
                    <span
                      className={`inline-block h-5 w-5 rounded-full bg-white shadow-sm transition-transform ${
                        mAutoPublish ? 'translate-x-6' : 'translate-x-1'
                      }`}
                    />
                  </button>
                </div>

                {mAutoPublish && (
                  <SmoothHeight>
                    <div className="pt-2 border-t border-[var(--border)]/70 space-y-3 content-swap-enter">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <Field label="Tanggal Terbit Otomatis (1–28, sebelum JT) *">
                          <input
                            type="number"
                            min={1}
                            max={28}
                            value={mAutoPublishDay}
                            onChange={(e) => {
                              setMAutoPublishDay(e.target.value);
                              if (mWarnField === 'autoPublishDay') setMWarnField('');
                            }}
                            className={`input-pill font-mono ${mWarnField === 'autoPublishDay' ? 'warning-highlight' : ''}`}
                          />
                        </Field>
                        <Field label="Otomatis Sampai Bulan *">
                          <input
                            type="month"
                            value={mAutoPublishUntilMonth}
                            onChange={(e) => {
                              setMAutoPublishUntilMonth(e.target.value);
                              if (mWarnField === 'autoPublishUntilMonth') setMWarnField('');
                            }}
                            className={`input-pill font-mono ${mWarnField === 'autoPublishUntilMonth' ? 'warning-highlight' : ''}`}
                          />
                        </Field>
                      </div>
                      {monthlyFirstAutoPreview ? (
                        <div className="rounded-xl border border-[var(--accent-mint)]/35 bg-[var(--accent-mint)]/10 px-3.5 py-2.5 text-[11px] text-[var(--text-primary)]">
                          Penerbitan otomatis pertama: <strong>{formatIndonesianDateShort(monthlyFirstAutoPreview.date)}</strong> (jatuh tempo {formatIndonesianDateShort(monthlyFirstAutoPreview.dueDate)}). Aturan otomatis dikunci hingga akhir <strong>{formatIndonesianMonth(mAutoPublishUntilMonth)}</strong>.
                        </div>
                      ) : (
                        <div className="rounded-xl border border-[var(--accent-amber)]/35 bg-[var(--accent-amber)]/10 px-3.5 py-2.5 text-[11px] text-[var(--accent-amber)]">
                          Pastikan tanggal terbit otomatis lebih kecil dari tanggal jatuh tempo ({Number(mDueDay) || 10}).
                        </div>
                      )}
                    </div>
                  </SmoothHeight>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[var(--border)]">
                <div className="text-xs text-[var(--text-secondary)]">
                  Sasaran saat ini: <strong className="font-mono text-[var(--text-primary)]">{mPreviewTargetCount} santri aktif</strong>
                </div>
                <MagneticButton type="submit" variant="primary">
                  <Plus className="h-4 w-4" /> Simpan Aturan Bulanan
                </MagneticButton>
              </div>
            </form>
      </BottomSheet>

      <BottomSheet
        open={catalogFormOpen && isAdmin}
        onClose={() => setCatalogFormOpen(false)}
        title="Tambah Katalog Tagihan Nonbulanan"
        subtitle="Semua kolom wajib diisi kecuali catatan katalog"
        maxWidthClass="max-w-3xl"
      >
            <form onSubmit={createCatalogItem} noValidate className="space-y-3 text-xs">
              <div>
                <h2 className="font-display text-base font-bold">Tambah Katalog Tagihan Nonbulanan</h2>
                <p className="text-xs text-[var(--text-muted)]">
                  Daftar jenis tagihan sekali bayar seperti Uang Ujian, Daftar Ulang, Seragam, Kitab, atau Kegiatan. Semua kolom wajib diisi kecuali catatan katalog.
                </p>
              </div>
              {catError && (
                <div className="rounded-xl bg-[var(--accent-danger-soft)] px-3.5 py-2.5 text-xs font-medium text-[var(--accent-danger)] flex items-start gap-2">
                  <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>{catError}</span>
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="lg:col-span-2">
                  <Field label="Nama Item Katalog *">
                    <input
                      ref={catNameRef}
                      value={newCatName}
                      onChange={(e) => {
                        setNewCatName(e.target.value);
                        if (catWarnField === 'name') setCatWarnField('');
                      }}
                      placeholder="Contoh: Kitab & Seragam"
                      className={`input-pill ${catWarnField === 'name' ? 'warning-highlight' : ''}`}
                    />
                  </Field>
                </div>
                <Field label="Kode *">
                  <input
                    ref={catCodeRef}
                    value={newCatCode}
                    onChange={(e) => {
                      setNewCatCode(e.target.value.toUpperCase());
                      if (catWarnField === 'code') setCatWarnField('');
                    }}
                    placeholder="Contoh: KTB-01"
                    className={`input-pill font-mono ${catWarnField === 'code' ? 'warning-highlight' : ''}`}
                  />
                </Field>
                <Field label="Nominal (IDR) *">
                  <input
                    ref={catAmountRef}
                    type="number"
                    min={1}
                    value={newCatAmount}
                    onChange={(e) => {
                      setNewCatAmount(e.target.value);
                      if (catWarnField === 'defaultAmount') setCatWarnField('');
                    }}
                    placeholder="Contoh: 250000"
                    className={`input-pill font-mono ${catWarnField === 'defaultAmount' ? 'warning-highlight' : ''}`}
                  />
                </Field>
              </div>
              <Field label="Catatan Katalog (Opsional)">
                <input value={newCatNotes} onChange={(e) => setNewCatNotes(e.target.value)} placeholder="Keterangan singkat..." className="input-pill" />
              </Field>

              {/* B.13: Otomatisasi Penerbitan Katalog Nonbulanan (tanpa teks ON/OFF) */}
              <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface-muted)]/70 p-4 space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-xs font-bold text-[var(--text-primary)]">
                      <CalendarClock className="h-4 w-4 text-[var(--accent-primary)] shrink-0" />
                      <span>Terbitkan otomatis sesuai tanggal</span>
                    </div>
                    <p className="text-[11px] text-[var(--text-muted)] mt-0.5">
                      Saat tanggal terbit tiba (01:00 WIB), tagihan otomatis diterbitkan ke santri sasaran tanpa duplikat.
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={newCatAutoPublish}
                    aria-label="Aktifkan penerbitan otomatis katalog nonbulanan"
                    onClick={() => setNewCatAutoPublish((v) => !v)}
                    className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border transition-colors cursor-pointer ${
                      newCatAutoPublish
                        ? 'border-[var(--accent-mint)] bg-[var(--accent-mint)]'
                        : 'border-[var(--border-strong)] bg-[var(--surface-solid)]'
                    }`}
                  >
                    <span
                      className={`inline-block h-5 w-5 rounded-full bg-white shadow-sm transition-transform ${
                        newCatAutoPublish ? 'translate-x-6' : 'translate-x-1'
                      }`}
                    />
                  </button>
                </div>

                {newCatAutoPublish && (
                  <SmoothHeight>
                    <div className="pt-2 border-t border-[var(--border)]/70 space-y-3 content-swap-enter">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <Field label="Tanggal Terbit Otomatis *">
                          <input
                            type="date"
                            value={newCatAutoDate}
                            onChange={(e) => {
                              setNewCatAutoDate(e.target.value);
                              if (catWarnField === 'autoPublishDate') setCatWarnField('');
                            }}
                            className={`input-pill font-mono ${catWarnField === 'autoPublishDate' ? 'warning-highlight' : ''}`}
                          />
                        </Field>
                        <Field label="Tanggal Jatuh Tempo *">
                          <input
                            type="date"
                            value={newCatDueDate}
                            onChange={(e) => {
                              setNewCatDueDate(e.target.value);
                              if (catWarnField === 'dueDate') setCatWarnField('');
                            }}
                            className={`input-pill font-mono ${catWarnField === 'dueDate' ? 'warning-highlight' : ''}`}
                          />
                        </Field>
                      </div>
                      <label className="inline-flex items-center gap-2 text-xs font-medium cursor-pointer">
                        <input
                          type="checkbox"
                          checked={newCatTargetAll}
                          onChange={(e) => setNewCatTargetAll(e.target.checked)}
                        />
                        Targetkan seluruh santri aktif
                      </label>
                      {!newCatTargetAll && (
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                          <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-solid)]/60 p-3 space-y-2">
                            <div className="text-[11px] font-semibold">Pilih Kelas</div>
                            <div className="flex flex-wrap gap-1.5">
                              {state.classes.filter((c) => c.isActive).map((c) => (
                                <button
                                  key={c.id}
                                  type="button"
                                  onClick={() => toggleArr(newCatClasses, c.id, setNewCatClasses)}
                                  className={`rounded-full px-2.5 py-1 text-[11px] cursor-pointer ${
                                    newCatClasses.includes(c.id)
                                      ? 'bg-[var(--nav-active-bg)] text-[var(--nav-active-text)]'
                                      : 'bg-[var(--surface-muted)] border border-[var(--border)] text-[var(--text-secondary)]'
                                  }`}
                                >
                                  {c.name}
                                </button>
                              ))}
                            </div>
                          </div>
                          <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-solid)]/60 p-3 space-y-2">
                            <div className="text-[11px] font-semibold">Pilih Kamar</div>
                            <div className="flex flex-wrap gap-1.5">
                              {state.rooms.filter((r) => r.isActive).map((r) => (
                                <button
                                  key={r.id}
                                  type="button"
                                  onClick={() => toggleArr(newCatRooms, r.id, setNewCatRooms)}
                                  className={`rounded-full px-2.5 py-1 text-[11px] cursor-pointer ${
                                    newCatRooms.includes(r.id)
                                      ? 'bg-[var(--accent-mint)] text-[var(--accent-mint-text)] font-semibold'
                                      : 'bg-[var(--surface-muted)] border border-[var(--border)] text-[var(--text-secondary)]'
                                  }`}
                                >
                                  {r.name}
                                </button>
                              ))}
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  </SmoothHeight>
                )}
              </div>

              <div className="flex justify-end pt-1">
                <MagneticButton type="submit" variant="mint">
                  <Plus className="h-4 w-4" /> Tambah Katalog
                </MagneticButton>
              </div>
            </form>
      </BottomSheet>

      <BottomSheet
        open={assignFormOpen && isAdmin}
        onClose={() => setAssignFormOpen(false)}
        title="Terbitkan Tagihan Nonbulanan"
        subtitle="Pilih katalog aktif dan sasaran kelas/kamar santri"
        maxWidthClass="max-w-3xl"
      >
        <div className="space-y-4 text-xs">
            {/* B.9: Rename -> Terbitkan Tagihan Nonbulanan */}
            <div>
              <h2 className="font-display text-base font-bold">2. Terbitkan Tagihan Nonbulanan</h2>
              <p className="text-xs text-[var(--text-muted)] leading-relaxed">
                Terbitkan tagihan dari katalog ke banyak santri sekaligus (satu kelas, satu kamar, atau seluruh santri aktif). Nominal otomatis terkunci mengikuti harga resmi katalog, dan santri yang sudah memiliki tagihan dari katalog ini otomatis dilewati.
              </p>
            </div>
            {!isAdmin ? (
              <p className="text-xs text-[var(--accent-amber)]">Hanya Admin yang dapat membuat penugasan tagihan baru.</p>
            ) : activeCatalogCount === 0 ? (
              <div className="rounded-2xl border border-dashed border-[var(--border-strong)] bg-[var(--surface-muted)] p-5 text-xs text-[var(--text-secondary)]">
                Belum ada katalog aktif. Tambahkan minimal 1 item katalog melalui tombol <strong>+</strong> di kanan bawah (atau aktifkan kembali katalog dari Arsip).
              </div>
            ) : (
              <form onSubmit={assignNonMonthly} noValidate className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <Field label="Katalog Tagihan *">
                    <select
                      value={catId}
                      onChange={(e) => {
                        const nextId = e.target.value;
                        setCatId(nextId);
                        const item = state.catalog.find((c) => c.id === nextId);
                        if (item) {
                          setAssignAmount(String(item.defaultAmount));
                        }
                      }}
                      className="input-pill"
                    >
                      {state.catalog.filter((c) => c.isActive).map((c) => (
                        <option key={c.id} value={c.id}>{c.name}</option>
                      ))}
                    </select>
                  </Field>
                  {/* A.11: Diubah menjadi Judul Khusus (Opsional) */}
                  <div className="space-y-1">
                    <Field label="Judul Khusus (Opsional)">
                      <input
                        value={assignTitle}
                        onChange={(e) => setAssignTitle(e.target.value)}
                        placeholder="Contoh: Ujian Semester Genap 2026"
                        className="input-pill"
                      />
                    </Field>
                    <p className="text-[11px] text-[var(--text-muted)] px-1 leading-snug">
                      Boleh dikosongkan. Jika kosong, judul tagihan santri otomatis mengikuti nama katalog.
                    </p>
                  </div>
                  <div className="space-y-1">
                    <Field label="Nominal (IDR) · Terkunci">
                      <input
                        type="text"
                        readOnly
                        value={selectedCatalog ? formatIDR(selectedCatalog.defaultAmount) : 'Rp 0'}
                        className="input-pill font-mono bg-[var(--surface-solid)]/60 opacity-85 cursor-not-allowed"
                      />
                    </Field>
                    <p className="text-[11px] text-[var(--text-muted)] px-1 flex items-center gap-1">
                      <Lock className="h-3 w-3 shrink-0" />
                      Mengikuti nominal resmi katalog.
                    </p>
                  </div>
                  <Field label="Jatuh Tempo *">
                    <input type="date" value={assignDue} onChange={(e) => setAssignDue(e.target.value)} className="input-pill font-mono" />
                  </Field>
                </div>

                <label className="inline-flex items-center gap-2 text-xs font-medium cursor-pointer">
                  <input type="checkbox" checked={targetAll} onChange={(e) => setTargetAll(e.target.checked)} />
                  Targetkan seluruh santri aktif
                </label>

                {!targetAll && (
                  <div className="space-y-3">
                    <div className="rounded-xl border border-[var(--border)] bg-[var(--accent-primary-soft)]/50 px-3.5 py-2.5 text-[11px] text-[var(--text-secondary)] flex items-start gap-2 leading-relaxed">
                      <Info className="h-4 w-4 text-[var(--accent-primary)] shrink-0 mt-0.5" />
                      <span>
                        Pilih <strong>Kelas saja</strong> untuk semua santri di kelas tersebut, <strong>Kamar saja</strong> untuk semua santri di kamar tersebut, atau pilih <strong>keduanya</strong> untuk santri yang berada di kelas <em>sekaligus</em> kamar terpilih.
                      </span>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface-muted)] p-3.5 space-y-2">
                        <div className="text-xs font-semibold">Pilih Kelas (Boleh lebih dari satu)</div>
                        <div className="flex flex-wrap gap-2">
                          {state.classes.filter((c) => c.isActive).map((c) => (
                            <button
                              key={c.id}
                              type="button"
                              onClick={() => toggleArr(selClasses, c.id, setSelClasses)}
                              className={`rounded-full px-3 py-1.5 text-xs cursor-pointer transition-all ${
                                selClasses.includes(c.id)
                                  ? 'bg-[var(--nav-active-bg)] text-[var(--nav-active-text)]'
                                  : 'bg-[var(--surface)] border border-[var(--border)] text-[var(--text-secondary)]'
                              }`}
                            >
                              {c.name}
                            </button>
                          ))}
                        </div>
                      </div>
                      <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface-muted)] p-3.5 space-y-2">
                        <div className="text-xs font-semibold">Pilih Kamar (Boleh lebih dari satu)</div>
                        <div className="flex flex-wrap gap-2">
                          {state.rooms.filter((r) => r.isActive).map((r) => (
                            <button
                              key={r.id}
                              type="button"
                              onClick={() => toggleArr(selRooms, r.id, setSelRooms)}
                              className={`rounded-full px-3 py-1.5 text-xs cursor-pointer transition-all ${
                                selRooms.includes(r.id)
                                  ? 'bg-[var(--accent-mint)] text-[var(--accent-mint-text)] font-semibold'
                                  : 'bg-[var(--surface)] border border-[var(--border)] text-[var(--text-secondary)]'
                              }`}
                            >
                              {r.name}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[var(--border)]">
                  <div className="text-xs text-[var(--text-secondary)]">
                    Akan diterbitkan: <strong className="font-mono text-[var(--text-primary)]">{previewTargetStats.toCreateCount} santri baru</strong>
                    {previewTargetStats.skippedCount > 0 && (
                      <span className="text-[var(--text-muted)]">
                        {' '}· {previewTargetStats.skippedCount} santri dilewati (sudah ada)
                      </span>
                    )}
                  </div>
                  <MagneticButton type="submit" disabled={previewTargetStats.toCreateCount === 0}>
                    Terbitkan {previewTargetStats.toCreateCount} Tagihan
                  </MagneticButton>
                </div>
              </form>
            )}
        </div>
      </BottomSheet>

      <NominalChangeModal
        open={nominalModalOpen && isAdmin}
        onClose={() => setNominalModalOpen(false)}
        state={state}
        todayISO={todayISO}
        onSubmitMonthly={handleSubmitMonthlyNominal}
        onSubmitCatalog={handleSubmitCatalogNominal}
        onOpenEmergency={(target) => {
          setEmergencyTarget(target);
          setEmergencyAmount(String(target.currentAmount));
          setEmergencyReason("");
        }}
      />

      {isAdmin && (
        <TagihanFabMenu
          open={fabOpen}
          onToggle={() => setFabOpen((v) => !v)}
          onClose={() => setFabOpen(false)}
          onSelect={handleFabAction}
        />
      )}

    </AppPageShell>
  );
};

/* ==========================================================================
   HALAMAN POTONGAN & KERINGANAN (Bulanan + Nonbulanan Katalog, ON/OFF, Tabel)
   ========================================================================== */
interface ConcessionTargetOption {
  key: string; // "monthly:<ruleId>" | "catalog:<catalogId>"
  billCategory: 'bulanan' | 'nonbulanan';
  monthlyRuleId?: string;
  catalogId?: string;
  label: string;
  amount: number;
}

const QUICK_CONCESSION_REASONS = [
  'Yatim / Dhuafa',
  'Saudara Kandung',
  'Daftar Akhir Bulan',
  'Prestasi',
];

export const KeringananPage: React.FC<ModuleProps> = ({
  state,
  user,
  onUpdate,
  preselectedConcessionStudentId,
  onConsumePreselectedConcessionStudent,
}) => {
  const isAdmin = user.role === 'admin';
  const {notify} = useActionFeedback();
  const {inspectStudent} = useQuickEntity();
  const todayISO = useMemo(() => getLocalTodayISO(), []);

  const [tab, setTab] = useState<'daftar' | 'satuan' | 'massal'>(() =>
    preselectedConcessionStudentId && isAdmin ? 'satuan' : 'daftar'
  );

  // --- Form Keringanan Satuan ---
  const [studentId, setStudentId] = useState(
    () =>
      preselectedConcessionStudentId && state.students.some((s) => s.id === preselectedConcessionStudentId)
        ? preselectedConcessionStudentId
        : ''
  );
  const [targetKey, setTargetKey] = useState('');
  const [conType, setConType] = useState<'' | ConcessionType>('');
  const [val, setVal] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [notes, setNotes] = useState('');
  const [warningField, setWarningField] = useState<
    'student' | 'target' | 'type' | 'value' | 'startDate' | 'endDate' | 'notes' | null
  >(null);

  // --- Form Keringanan Massal (E.1, E.3–E.6, Idea #1) ---
  const [bulkClassIds, setBulkClassIds] = useState<string[]>([]);
  const [bulkRoomIds, setBulkRoomIds] = useState<string[]>([]);
  const [bulkTargetKey, setBulkTargetKey] = useState('');
  const [bulkType, setBulkType] = useState<ConcessionType>('persentase');
  const [bulkVal, setBulkVal] = useState('');
  const [bulkStartDate, setBulkStartDate] = useState(todayISO);
  const [bulkEndDate, setBulkEndDate] = useState('');
  const [bulkNotes, setBulkNotes] = useState('');
  const [bulkExcludedIds, setBulkExcludedIds] = useState<Record<string, boolean>>({});
  const [bulkSkipDuplicates, setBulkSkipDuplicates] = useState(true);
  const [bulkError, setBulkError] = useState('');

  const [detailRow, setDetailRow] = useState<RowDetailData | null>(null);
  const [detailStudent, setDetailStudent] = useState<Student | null>(null);

  // Filter tabel Daftar Keringanan (termasuk filter Sumber: Satuan / Massal — E.2)
  const [tableSearch, setTableSearch] = useState('');
  const [tableStatusFilter, setTableStatusFilter] = useState<'all' | 'aktif' | 'nonaktif'>('all');
  const [tableCategoryFilter, setTableCategoryFilter] = useState<'all' | 'bulanan' | 'nonbulanan'>('all');
  const [tableSourceFilter, setTableSourceFilter] = useState<'all' | 'satuan' | 'massal'>('all');

  const studentCardRef = useRef<HTMLDivElement>(null);
  const fieldsRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (preselectedConcessionStudentId && state.students.some((s) => s.id === preselectedConcessionStudentId)) {
      setStudentId(preselectedConcessionStudentId);
      setTargetKey('');
      setStartDate('');
      setEndDate('');
      setWarningField(null);
      if (isAdmin) setTab('satuan');
      onConsumePreselectedConcessionStudent?.();
    }
  }, [preselectedConcessionStudentId, state.students, isAdmin, onConsumePreselectedConcessionStudent]);

  useEffect(() => {
    if (!warningField) return;
    const t = window.setTimeout(() => setWarningField(null), 4200);
    return () => window.clearTimeout(t);
  }, [warningField]);

  const studentMap = useMemo(() => new Map(state.students.map((s) => [s.id, s])), [state.students]);
  const classMap = useMemo(() => new Map(state.classes.map((c) => [c.id, c.name])), [state.classes]);
  const roomMap = useMemo(() => new Map(state.rooms.map((r) => [r.id, r.name])), [state.rooms]);
  const selectedStudent = studentId ? studentMap.get(studentId) ?? null : null;

  // Pilihan jenis tagihan satuan (mendukung santri aktif maupun arsip)
  const availableTargets = useMemo<ConcessionTargetOption[]>(() => {
    if (!selectedStudent) return [];
    const items: ConcessionTargetOption[] = [];
    const seenMonthly = new Set<string>();
    const seenCatalog = new Set<string>();

    for (const r of state.monthlyRules) {
      if (
        r.isActive &&
        (selectedStudent.status !== 'aktif' ||
          matchesStudentTarget(r.targetAll, r.targetClassIds, r.targetRoomIds, selectedStudent))
      ) {
        if (!seenMonthly.has(r.id)) {
          seenMonthly.add(r.id);
          items.push({
            key: `monthly:${r.id}`,
            billCategory: 'bulanan',
            monthlyRuleId: r.id,
            label: `${r.name} (Bulanan · ${formatIDR(r.amount)})`,
            amount: r.amount,
          });
        }
      }
    }

    for (const b of state.bills) {
      if (b.studentId !== selectedStudent.id || b.status === 'batal') continue;
      if (b.category === 'bulanan' && b.monthlyRuleId && !seenMonthly.has(b.monthlyRuleId)) {
        const rule = state.monthlyRules.find((r) => r.id === b.monthlyRuleId);
        if (rule) {
          seenMonthly.add(rule.id);
          items.push({
            key: `monthly:${rule.id}`,
            billCategory: 'bulanan',
            monthlyRuleId: rule.id,
            label: `${rule.name} (Bulanan · ${formatIDR(rule.amount)})`,
            amount: rule.amount,
          });
        }
      } else if (b.category === 'nonbulanan' && b.catalogId && !seenCatalog.has(b.catalogId)) {
        const cat = state.catalog.find((c) => c.id === b.catalogId);
        seenCatalog.add(b.catalogId);
        items.push({
          key: `catalog:${b.catalogId}`,
          billCategory: 'nonbulanan',
          catalogId: b.catalogId,
          label: `${cat?.name ?? b.title} (Nonbulanan · ${formatIDR(b.latestAmount)})`,
          amount: b.latestAmount,
        });
      }
    }

    return items;
  }, [selectedStudent, state.monthlyRules, state.bills, state.catalog]);

  // Pilihan jenis tagihan massal (seluruh aturan bulanan aktif + katalog nonbulanan aktif)
  const bulkTargetOptions = useMemo<ConcessionTargetOption[]>(() => {
    const items: ConcessionTargetOption[] = [];
    for (const r of state.monthlyRules) {
      if (!r.isActive) continue;
      items.push({
        key: `monthly:${r.id}`,
        billCategory: 'bulanan',
        monthlyRuleId: r.id,
        label: `${r.name} (Bulanan · ${formatIDR(r.amount)})`,
        amount: r.amount,
      });
    }
    for (const c of state.catalog) {
      if (!c.isActive) continue;
      items.push({
        key: `catalog:${c.id}`,
        billCategory: 'nonbulanan',
        catalogId: c.id,
        label: `${c.name} (Nonbulanan · ${formatIDR(c.defaultAmount)})`,
        amount: c.defaultAmount,
      });
    }
    return items;
  }, [state.monthlyRules, state.catalog]);

  const selectedSingleTarget = availableTargets.find((t) => t.key === targetKey) ?? null;
  const selectedBulkTarget = bulkTargetOptions.find((t) => t.key === bulkTargetKey) ?? null;

  // Hitung santri sasaran Keringanan Massal: OR di dalam Kelas, OR di dalam Kamar, AND bila keduanya dipilih (hanya santri aktif)
  const bulkMatchedStudents = useMemo(() => {
    if (bulkClassIds.length === 0 && bulkRoomIds.length === 0) return [];
    return state.students.filter((s) =>
      matchesStudentTarget(false, bulkClassIds, bulkRoomIds, s)
    );
  }, [state.students, bulkClassIds, bulkRoomIds]);

  const duplicateStudentIdSet = useMemo(() => {
    const set = new Set<string>();
    if (!selectedBulkTarget) return set;
    for (const c of state.concessions) {
      if (!c.isActive || !c.studentId) continue;
      const sameMonthly = selectedBulkTarget.monthlyRuleId && c.monthlyRuleId === selectedBulkTarget.monthlyRuleId;
      const sameCatalog = selectedBulkTarget.catalogId && c.catalogId === selectedBulkTarget.catalogId;
      if (sameMonthly || sameCatalog) set.add(c.studentId);
    }
    return set;
  }, [state.concessions, selectedBulkTarget]);

  const bulkFinalStudents = useMemo(() => {
    return bulkMatchedStudents.filter((s) => {
      if (bulkExcludedIds[s.id]) return false;
      if (bulkSkipDuplicates && duplicateStudentIdSet.has(s.id)) return false;
      return true;
    });
  }, [bulkMatchedStudents, bulkExcludedIds, bulkSkipDuplicates, duplicateStudentIdSet]);

  // Reset pilihan bila santri berubah
  useEffect(() => {
    if (targetKey && !availableTargets.some((t) => t.key === targetKey)) {
      setTargetKey('');
      setStartDate('');
      setEndDate('');
    }
  }, [availableTargets, targetKey]);

  const computePreview = (base: number, type: '' | ConcessionType, rawVal: string) => {
    const n = Number(rawVal) || 0;
    if (!base || !type || n <= 0) return null;
    const clamped = type === 'persentase' ? Math.min(n, 100) : Math.min(n, base);
    const discount =
      type === 'persentase' ? Math.min(Math.round(base * (clamped / 100)), base) : Math.min(clamped, base);
    return {original: base, discount, net: Math.max(base - discount, 0)};
  };

  const singlePreview = selectedSingleTarget ? computePreview(selectedSingleTarget.amount, conType, val) : null;
  const bulkPreview = selectedBulkTarget ? computePreview(selectedBulkTarget.amount, bulkType, bulkVal) : null;

  const toggleClassChip = (id: string) => {
    setBulkClassIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
    setBulkError('');
  };

  const toggleRoomChip = (id: string) => {
    setBulkRoomIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
    setBulkError('');
  };

  const addConcession = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;

    const check = validateConcessionForm({
      studentId,
      targetKey,
      concessionType: conType,
      value: val,
      startDate,
      endDate,
      notes,
      todayISO,
    });
    if (!check.valid) {
      setWarningField(check.field ?? null);
      notify(check.message ?? 'Lengkapi seluruh kolom yang wajib diisi.', 'error');
      if (check.field === 'student') {
        studentCardRef.current?.scrollIntoView({behavior: 'smooth', block: 'center'});
      } else {
        fieldsRef.current?.scrollIntoView({behavior: 'smooth', block: 'center'});
      }
      return;
    }

    const chosenTarget = availableTargets.find((t) => t.key === targetKey);
    if (!chosenTarget || !selectedStudent || !conType) return;
    const numVal = Number(val) || 0;
    const clampedVal =
      conType === 'persentase' ? Math.min(numVal, 100) : Math.min(numVal, chosenTarget.amount || numVal);

    onUpdate((prev) => {
      const nextRuleId = makeId('con');
      const billNameClean = chosenTarget.label.replace(/\s*\((Bulanan|Nonbulanan).*$/, '').trim();
      const newRule = {
        id: nextRuleId,
        billCategory: chosenTarget.billCategory,
        monthlyRuleId: chosenTarget.monthlyRuleId,
        catalogId: chosenTarget.catalogId,
        billName: billNameClean,
        studentId: selectedStudent.id,
        targetLabel: `${selectedStudent.fullName} (${selectedStudent.nis})`,
        concessionType: conType,
        value: clampedVal,
        startDate,
        endDate: endDate || undefined,
        isActive: true,
        notes: notes.trim(),
        sourceType: 'satuan' as const,
      };

      const nextConcessions = [
        newRule,
        ...prev.concessions.map((c) => {
          if (c.studentId !== selectedStudent.id || !c.isActive) return c;
          if (chosenTarget.monthlyRuleId && c.monthlyRuleId === chosenTarget.monthlyRuleId) return {...c, isActive: false};
          if (chosenTarget.catalogId && c.catalogId === chosenTarget.catalogId) return {...c, isActive: false};
          return c;
        }),
      ];

      const nextBills = prev.bills.map((b) => {
        if (b.studentId !== selectedStudent.id || b.status === 'lunas' || b.status === 'batal') {
          return b;
        }
        const matchMonthly = chosenTarget.monthlyRuleId && b.monthlyRuleId === chosenTarget.monthlyRuleId;
        const matchCatalog = chosenTarget.catalogId && b.catalogId === chosenTarget.catalogId;
        if (!matchMonthly && !matchCatalog) return b;
        if (
          matchMonthly &&
          !doesConcessionApplyToPeriod({startDate, endDate: endDate || undefined, periodMonth: b.periodMonth})
        ) {
          return b;
        }
        const disc =
          conType === 'persentase'
            ? Math.min(Math.round(b.latestAmount * (clampedVal / 100)), b.latestAmount)
            : Math.min(clampedVal, b.latestAmount);
        return {...b, concessionAmount: disc};
      });

      return {
        ...prev,
        concessions: nextConcessions,
        bills: nextBills,
      };
    }, 'Keringanan satuan berhasil disimpan dan diterapkan sesuai masa berlaku.');

    setStudentId('');
    setTargetKey('');
    setConType('');
    setVal('');
    setStartDate('');
    setEndDate('');
    setNotes('');
    setWarningField(null);
    setTab('daftar');
  };

  const addBulkConcession = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;
    setBulkError('');

    if (bulkClassIds.length === 0 && bulkRoomIds.length === 0) {
      setBulkError('Pilih minimal satu Kelas atau Kamar sasaran.');
      return;
    }
    if (!selectedBulkTarget) {
      setBulkError('Pilih jenis tagihan yang akan diberikan keringanan.');
      return;
    }
    const numVal = Number(bulkVal) || 0;
    if (numVal <= 0) {
      setBulkError('Nilai potongan harus lebih dari 0.');
      return;
    }
    if (bulkType === 'persentase' && numVal > 100) {
      setBulkError('Potongan persentase maksimal 100%.');
      return;
    }
    if (!bulkStartDate) {
      setBulkError('Tanggal mulai berlaku wajib diisi.');
      return;
    }
    if (bulkEndDate && bulkEndDate < bulkStartDate) {
      setBulkError('Batas akhir tidak boleh lebih awal dari tanggal mulai.');
      return;
    }
    if (!bulkNotes.trim()) {
      setBulkError('Alasan / keterangan keringanan massal wajib diisi.');
      return;
    }
    if (bulkFinalStudents.length === 0) {
      setBulkError('Tidak ada santri terpilih yang akan menerima keringanan.');
      return;
    }

    const clampedVal =
      bulkType === 'persentase'
        ? Math.min(numVal, 100)
        : Math.min(numVal, selectedBulkTarget.amount || numVal);
    const batchId = makeId('cbat');
    const billNameClean = selectedBulkTarget.label.replace(/\s*\((Bulanan|Nonbulanan).*$/, '').trim();
    const targetIds = new Set(bulkFinalStudents.map((s) => s.id));

    onUpdate((prev) => {
      const created = bulkFinalStudents.map((st) => ({
        id: makeId('con'),
        billCategory: selectedBulkTarget.billCategory,
        monthlyRuleId: selectedBulkTarget.monthlyRuleId,
        catalogId: selectedBulkTarget.catalogId,
        billName: billNameClean,
        studentId: st.id,
        targetLabel: `${st.fullName} (${st.nis})`,
        concessionType: bulkType,
        value: clampedVal,
        startDate: bulkStartDate,
        endDate: bulkEndDate || undefined,
        isActive: true,
        notes: bulkNotes.trim(),
        sourceType: 'massal' as const,
        concessionBatchId: batchId,
      }));

      // Nonaktifkan aturan aktif sebelumnya untuk santri & jenis tagihan yang sama (jika tidak di-skip)
      const nextExisting = prev.concessions.map((c) => {
        if (!c.isActive || !c.studentId || !targetIds.has(c.studentId)) return c;
        const matchMonthly = selectedBulkTarget.monthlyRuleId && c.monthlyRuleId === selectedBulkTarget.monthlyRuleId;
        const matchCatalog = selectedBulkTarget.catalogId && c.catalogId === selectedBulkTarget.catalogId;
        return matchMonthly || matchCatalog ? {...c, isActive: false} : c;
      });

      const nextBills = prev.bills.map((b) => {
        if (!targetIds.has(b.studentId) || b.status === 'lunas' || b.status === 'batal') return b;
        const matchMonthly = selectedBulkTarget.monthlyRuleId && b.monthlyRuleId === selectedBulkTarget.monthlyRuleId;
        const matchCatalog = selectedBulkTarget.catalogId && b.catalogId === selectedBulkTarget.catalogId;
        if (!matchMonthly && !matchCatalog) return b;
        if (
          matchMonthly &&
          !doesConcessionApplyToPeriod({
            startDate: bulkStartDate,
            endDate: bulkEndDate || undefined,
            periodMonth: b.periodMonth,
          })
        ) {
          return b;
        }
        const disc =
          bulkType === 'persentase'
            ? Math.min(Math.round(b.latestAmount * (clampedVal / 100)), b.latestAmount)
            : Math.min(clampedVal, b.latestAmount);
        return {...b, concessionAmount: disc};
      });

      return {
        ...prev,
        concessions: [...created, ...nextExisting],
        bills: nextBills,
      };
    }, `Keringanan massal berhasil diterapkan ke ${bulkFinalStudents.length} santri.`);

    setBulkClassIds([]);
    setBulkRoomIds([]);
    setBulkTargetKey('');
    setBulkVal('');
    setBulkStartDate(todayISO);
    setBulkEndDate('');
    setBulkNotes('');
    setBulkExcludedIds({});
    setBulkError('');
    setTab('daftar');
  };

  const toggleConcessionActive = (conId: string) => {
    if (!isAdmin) return;
    const target = state.concessions.find((c) => c.id === conId);
    if (!target) return;
    const nextActive = !target.isActive;

    onUpdate((prev) => {
      const nextConcessions = prev.concessions.map((c) => {
        if (c.id === conId) return {...c, isActive: nextActive};
        if (
          nextActive &&
          c.isActive &&
          c.studentId &&
          c.studentId === target.studentId &&
          ((target.monthlyRuleId && c.monthlyRuleId === target.monthlyRuleId) ||
            (target.catalogId && c.catalogId === target.catalogId))
        ) {
          return {...c, isActive: false};
        }
        return c;
      });

      const nextBills = prev.bills.map((b) => {
        if (b.studentId !== target.studentId || b.status === 'lunas' || b.status === 'batal') {
          return b;
        }
        const matchMonthly = target.monthlyRuleId && b.monthlyRuleId === target.monthlyRuleId;
        const matchCatalog = target.catalogId && b.catalogId === target.catalogId;
        if (!matchMonthly && !matchCatalog) return b;
        if (!nextActive) return {...b, concessionAmount: 0};
        if (
          matchMonthly &&
          !doesConcessionApplyToPeriod({
            startDate: target.startDate,
            endDate: target.endDate,
            periodMonth: b.periodMonth,
          })
        ) {
          return b;
        }
        const disc =
          target.concessionType === 'persentase'
            ? Math.min(Math.round(b.latestAmount * (target.value / 100)), b.latestAmount)
            : Math.min(target.value, b.latestAmount);
        return {...b, concessionAmount: disc};
      });

      return {
        ...prev,
        concessions: nextConcessions,
        bills: nextBills,
      };
    }, nextActive ? `Keringanan "${target.billName}" diaktifkan.` : `Keringanan "${target.billName}" dihentikan.`);
  };

  const filteredConcessions = useMemo(() => {
    const q = tableSearch.trim().toLowerCase();
    return state.concessions.filter((c) => {
      if (tableStatusFilter === 'aktif' && !c.isActive) return false;
      if (tableStatusFilter === 'nonaktif' && c.isActive) return false;
      if (tableCategoryFilter !== 'all' && c.billCategory !== tableCategoryFilter) return false;
      const src = c.sourceType ?? 'satuan';
      if (tableSourceFilter !== 'all' && src !== tableSourceFilter) return false;
      if (!q) return true;
      const st = c.studentId ? studentMap.get(c.studentId) : undefined;
      return (
        c.targetLabel.toLowerCase().includes(q) ||
        c.billName.toLowerCase().includes(q) ||
        c.notes.toLowerCase().includes(q) ||
        (st?.fullName ?? '').toLowerCase().includes(q) ||
        (st?.nis ?? '').toLowerCase().includes(q) ||
        (st?.nik ?? '').toLowerCase().includes(q) ||
        (st?.address ?? '').toLowerCase().includes(q)
      );
    });
  }, [state.concessions, tableSearch, tableStatusFilter, tableCategoryFilter, tableSourceFilter, studentMap]);

  const submenuOptions = useMemo(() => {
    const list: {id: 'daftar' | 'satuan' | 'massal'; label: string; description: string; icon: React.ReactNode; badge?: number}[] = [
      {
        id: 'daftar',
        label: 'Daftar Keringanan',
        description: 'Riwayat dan status aturan potongan aktif',
        icon: <Percent className="h-4 w-4" />,
        badge: state.concessions.length,
      },
    ];
    if (isAdmin) {
      list.push(
        {
          id: 'satuan',
          label: 'Keringanan Satuan',
          description: 'Untuk satu santri (aktif maupun arsip)',
          icon: <Users className="h-4 w-4" />,
        },
        {
          id: 'massal',
          label: 'Keringanan Massal',
          description: 'Per kelas/kamar (khusus santri aktif)',
          icon: <FileSpreadsheet className="h-4 w-4" />,
        }
      );
    }
    return list;
  }, [isAdmin, state.concessions.length]);

  const bulkSummaryText = useMemo(() => {
    const clsNames = bulkClassIds.map((id) => classMap.get(id) ?? id);
    const rmNames = bulkRoomIds.map((id) => roomMap.get(id) ?? id);
    if (clsNames.length === 0 && rmNames.length === 0) return 'Belum memilih kelas atau kamar.';
    if (clsNames.length > 0 && rmNames.length > 0) {
      return `Target: (${clsNames.join(' atau ')}) DAN (${rmNames.join(' atau ')}) · ${bulkMatchedStudents.length} santri aktif cocok`;
    }
    if (clsNames.length > 0) {
      return `Target: ${clsNames.join(' atau ')} · ${bulkMatchedStudents.length} santri aktif cocok`;
    }
    return `Target: ${rmNames.join(' atau ')} · ${bulkMatchedStudents.length} santri aktif cocok`;
  }, [bulkClassIds, bulkRoomIds, classMap, roomMap, bulkMatchedStudents.length]);

  return (
    <AppPageShell
      icon={<Percent className="h-6 w-6" />}
      title="Potongan dan Keringanan"
      description="Tetapkan keringanan biaya satuan maupun massal per santri dan jenis tagihan. Tidak ada tombol hapus; gunakan saklar ON/OFF agar riwayat tetap utuh."
      stats={[
        {
          label: 'Aturan Aktif',
          value: state.concessions.filter((c) => c.isActive).length,
          tone: 'mint',
          icon: <CheckCircle2 className="h-4 w-4" />,
        },
        {
          label: 'Satuan',
          value: state.concessions.filter((c) => (c.sourceType ?? 'satuan') === 'satuan').length,
          tone: 'plum',
          icon: <Users className="h-4 w-4" />,
        },
        {
          label: 'Massal',
          value: state.concessions.filter((c) => c.sourceType === 'massal').length,
          tone: 'amber',
          icon: <FileSpreadsheet className="h-4 w-4" />,
        },
        {
          label: 'Nonaktif',
          value: state.concessions.filter((c) => !c.isActive).length,
          icon: <Power className="h-4 w-4" />,
        },
      ]}
      mobileSubmenu={
        submenuOptions.length > 1 ? (
          <SubmenuDropdownBar
            ariaLabel="Navigasi menu keringanan"
            value={tab}
            onChange={setTab}
            options={submenuOptions}
          />
        ) : undefined
      }
      desktopSubmenu={
        submenuOptions.length > 1 ? (
          <SegmentedControl
            ariaLabel="Navigasi menu keringanan"
            value={tab}
            onChange={setTab}
            options={submenuOptions.map((o) => ({id: o.id, label: o.label, badge: o.badge}))}
          />
        ) : undefined
      }
      mobileFilterBar={
        tab === 'daftar' ? (
          <PageFilterBar
            searchValue={tableSearch}
            onSearchChange={setTableSearch}
            searchPlaceholder="Cari nama, NIS, alamat, tagihan, atau keterangan..."
            showReset={Boolean(
              tableSearch.trim() ||
                tableStatusFilter !== 'all' ||
                tableCategoryFilter !== 'all' ||
                tableSourceFilter !== 'all'
            )}
            onReset={() => {
              setTableSearch('');
              setTableStatusFilter('all');
              setTableCategoryFilter('all');
              setTableSourceFilter('all');
            }}
          >
            <CompactFilterSelect
              ariaLabel="Filter status keringanan"
              value={tableStatusFilter}
              onChange={setTableStatusFilter}
              options={[
                {id: 'all', label: 'Semua Status'},
                {id: 'aktif', label: 'Aktif'},
                {id: 'nonaktif', label: 'Nonaktif'},
              ]}
            />
            <CompactFilterSelect
              ariaLabel="Filter jenis tagihan keringanan"
              value={tableCategoryFilter}
              onChange={setTableCategoryFilter}
              options={[
                {id: 'all', label: 'Semua Jenis'},
                {id: 'bulanan', label: 'Bulanan'},
                {id: 'nonbulanan', label: 'Nonbulanan'},
              ]}
            />
            <CompactFilterSelect
              ariaLabel="Filter sumber keringanan"
              value={tableSourceFilter}
              onChange={setTableSourceFilter}
              options={[
                {id: 'all', label: 'Semua Sumber'},
                {id: 'satuan', label: 'Satuan'},
                {id: 'massal', label: 'Massal'},
              ]}
            />
          </PageFilterBar>
        ) : undefined
      }
    >
      {tab === 'satuan' && isAdmin && (
        <form onSubmit={addConcession} className="bento-card p-5 space-y-4 animate-fade-rise" noValidate>
          <div>
            <h2 className="font-display text-base font-bold">Tambah Keringanan Satuan</h2>
            <p className="text-[11px] text-[var(--text-muted)]">
              Dapat diberikan kepada santri aktif maupun arsip (lulus/nonaktif). Batas Akhir boleh dikosongkan.
            </p>
          </div>

          <div
            ref={studentCardRef}
            className={`space-y-2 rounded-2xl transition-all ${
              warningField === 'student' ? 'warning-highlight p-2.5 -m-2.5' : ''
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-[var(--text-secondary)]">Santri (Aktif & Arsip) *</span>
              {selectedStudent ? (
                <span className="text-[11px] font-semibold text-[var(--accent-mint)] truncate">
                  Terpilih: {selectedStudent.fullName} ({selectedStudent.nis}) · {selectedStudent.status.toUpperCase()}
                </span>
              ) : (
                <span className="text-[11px] text-[var(--text-muted)]">Belum ada santri dipilih</span>
              )}
            </div>
            <StudentSearchSelector
              state={state}
              selectedId={studentId}
              onSelect={(id) => {
                setStudentId(id);
                if (warningField === 'student') setWarningField(null);
              }}
              onViewDetail={(s) => setDetailStudent(s)}
              activeOnly={false}
              maxHeightClass="max-h-60"
            />
          </div>

          <div ref={fieldsRef} className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              <div className={warningField === 'target' ? 'warning-highlight rounded-2xl p-1 -m-1' : ''}>
                <Field label="Jenis Tagihan (Bulanan / Nonbulanan Katalog) *">
                  <select
                    value={targetKey}
                    onChange={(e) => {
                      setTargetKey(e.target.value);
                      if (warningField === 'target') setWarningField(null);
                    }}
                    className="input-pill"
                  >
                    <option value="">
                      {selectedStudent
                        ? availableTargets.length > 0
                          ? '-- Pilih jenis tagihan --'
                          : 'Santri belum punya tagihan bulanan/katalog'
                        : '-- Pilih santri terlebih dahulu --'}
                    </option>
                    {availableTargets.map((opt) => (
                      <option key={opt.key} value={opt.key}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </Field>
              </div>
              <div className={warningField === 'type' ? 'warning-highlight rounded-2xl p-1 -m-1' : ''}>
                <Field label="Jenis Potongan *">
                  <select
                    value={conType}
                    onChange={(e) => {
                      setConType(e.target.value as '' | ConcessionType);
                      if (warningField === 'type') setWarningField(null);
                    }}
                    className="input-pill"
                  >
                    <option value="">-- Pilih jenis potongan --</option>
                    <option value="persentase">Persentase (%)</option>
                    <option value="nominal">Nominal Tetap (IDR)</option>
                  </select>
                </Field>
              </div>
              <div className={warningField === 'value' ? 'warning-highlight rounded-2xl p-1 -m-1' : ''}>
                <Field label={conType === 'nominal' ? 'Nilai Potongan (IDR) *' : 'Nilai Potongan *'}>
                  <input
                    type="number"
                    min={1}
                    max={conType === 'persentase' ? 100 : undefined}
                    value={val}
                    onChange={(e) => {
                      setVal(e.target.value);
                      if (warningField === 'value') setWarningField(null);
                    }}
                    placeholder={conType === 'persentase' ? 'Contoh: 20' : conType === 'nominal' ? 'Contoh: 50000' : 'Isi nilai...'}
                    className="input-pill font-mono"
                  />
                </Field>
              </div>
            </div>

            <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-muted)]/60 px-3.5 py-2.5 text-[11px] text-[var(--text-secondary)] flex items-start gap-2 leading-relaxed">
              <Info className="h-4 w-4 text-[var(--accent-plum)] shrink-0 mt-0.5" />
              <span>
                <strong>Persentase (%)</strong> dihitung otomatis mengikuti tarif tagihan terbaru jika ada kenaikan/penurunan. <strong>Nominal Tetap (Rp)</strong> selalu memotong sebesar rupiah yang sama meskipun tarif berubah.
              </span>
            </div>

            {singlePreview && (
              <div className="rounded-2xl border border-[var(--accent-mint)]/35 bg-[var(--accent-mint-soft)]/50 p-3.5 grid grid-cols-3 gap-2 text-center text-xs">
                <div>
                  <div className="text-[10px] text-[var(--text-muted)]">Nominal Asli</div>
                  <div className="font-mono font-bold text-[var(--text-primary)]">{formatIDR(singlePreview.original)}</div>
                </div>
                <div>
                  <div className="text-[10px] text-[var(--text-muted)]">Potongan</div>
                  <div className="font-mono font-bold text-[var(--accent-danger)]">-{formatIDR(singlePreview.discount)}</div>
                </div>
                <div>
                  <div className="text-[10px] text-[var(--text-muted)]">Tagihan Bersih</div>
                  <div className="font-mono font-bold text-[var(--accent-mint)]">{formatIDR(singlePreview.net)}</div>
                </div>
              </div>
            )}

            {targetKey && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-2xl border border-[var(--border)] bg-[var(--surface-muted)]/60 p-3.5 animate-fade-rise">
                <div className={warningField === 'startDate' ? 'warning-highlight rounded-2xl p-1 -m-1' : ''}>
                  <Field label="Tanggal Mulai Berlaku * (hari ini / akan datang)">
                    <input
                      type="date"
                      min={todayISO}
                      value={startDate}
                      onChange={(e) => {
                        setStartDate(e.target.value);
                        if (warningField === 'startDate') setWarningField(null);
                      }}
                      className="input-pill font-mono"
                    />
                  </Field>
                </div>
                <div className={warningField === 'endDate' ? 'warning-highlight rounded-2xl p-1 -m-1' : ''}>
                  <Field label="Batas Akhir Keringanan">
                    <input
                      type="date"
                      min={startDate || todayISO}
                      value={endDate}
                      onChange={(e) => {
                        setEndDate(e.target.value);
                        if (warningField === 'endDate') setWarningField(null);
                      }}
                      className="input-pill font-mono"
                    />
                  </Field>
                </div>
                <p className="sm:col-span-2 text-[11px] text-[var(--text-muted)] leading-relaxed">
                  Untuk tagihan bulanan, keringanan otomatis berlaku mulai bulan pertama dari tanggal mulai walaupun belum genap 1 bulan penuh. Jika Batas Akhir dikosongkan, keringanan berlaku seterusnya sampai dinonaktifkan.
                </p>
              </div>
            )}

            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[10px] font-semibold uppercase tracking-wide text-[var(--text-muted)] mr-1">Alasan cepat:</span>
                {QUICK_CONCESSION_REASONS.map((reason) => (
                  <button
                    key={reason}
                    type="button"
                    onClick={() => {
                      setNotes(reason);
                      if (warningField === 'notes') setWarningField(null);
                    }}
                    className="rounded-lg border border-[var(--border)] bg-[var(--surface-solid)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-secondary)] hover:border-[var(--accent-primary)] hover:text-[var(--accent-primary)] cursor-pointer transition-colors"
                  >
                    {reason}
                  </button>
                ))}
              </div>
              <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-end">
                <div className={`flex-1 ${warningField === 'notes' ? 'warning-highlight rounded-2xl p-1 -m-1' : ''}`}>
                  <Field label="Keterangan *">
                    <input
                      value={notes}
                      onChange={(e) => {
                        setNotes(e.target.value);
                        if (warningField === 'notes') setWarningField(null);
                      }}
                      placeholder="Contoh: Keringanan saudara kandung / daftar akhir bulan..."
                      className="input-pill"
                    />
                  </Field>
                </div>
                <MagneticButton type="submit" variant="primary">
                  Simpan Keringanan Satuan
                </MagneticButton>
              </div>
            </div>
          </div>
        </form>
      )}

      {tab === 'massal' && isAdmin && (
        <form onSubmit={addBulkConcession} className="bento-card p-5 space-y-5 animate-fade-rise" noValidate>
          <div>
            <h2 className="font-display text-base font-bold">Tambah Keringanan Massal</h2>
            <p className="text-[11px] text-[var(--text-muted)]">
              Khusus santri aktif. Memilih beberapa kelas = <strong>ATAU</strong>, beberapa kamar = <strong>ATAU</strong>, kelas & kamar bersama = <strong>DAN</strong>.
            </p>
          </div>

          {bulkError && (
            <div className="rounded-xl bg-[var(--accent-danger-soft)] px-3.5 py-2.5 text-xs font-medium text-[var(--accent-danger)] flex items-start gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{bulkError}</span>
            </div>
          )}

          {/* Target Kelas & Kamar */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-2 rounded-2xl border border-[var(--border)] bg-[var(--surface-muted)]/40 p-3.5">
              <div className="text-xs font-semibold text-[var(--text-primary)]">Pilih Kelas Sasaran</div>
              <div className="flex flex-wrap gap-1.5">
                {state.classes.filter((c) => c.isActive !== false).map((c) => {
                  const active = bulkClassIds.includes(c.id);
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => toggleClassChip(c.id)}
                      className={`rounded-xl border px-3 py-1.5 text-xs font-semibold cursor-pointer transition-all ${
                        active
                          ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)] text-white shadow-sm'
                          : 'border-[var(--border)] bg-[var(--surface-solid)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]'
                      }`}
                    >
                      {c.name}
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="space-y-2 rounded-2xl border border-[var(--border)] bg-[var(--surface-muted)]/40 p-3.5">
              <div className="text-xs font-semibold text-[var(--text-primary)]">Pilih Kamar Sasaran</div>
              <div className="flex flex-wrap gap-1.5">
                {state.rooms.filter((r) => r.isActive !== false).map((r) => {
                  const active = bulkRoomIds.includes(r.id);
                  return (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => toggleRoomChip(r.id)}
                      className={`rounded-xl border px-3 py-1.5 text-xs font-semibold cursor-pointer transition-all ${
                        active
                          ? 'border-[var(--accent-plum)] bg-[var(--accent-plum)] text-white shadow-sm'
                          : 'border-[var(--border)] bg-[var(--surface-solid)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]'
                      }`}
                    >
                      {r.name}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-[var(--accent-plum)]/35 bg-[var(--accent-plum-soft)]/50 px-3.5 py-2.5 text-xs font-medium text-[var(--text-primary)]">
            {bulkSummaryText}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            <Field label="Jenis Tagihan *">
              <select
                value={bulkTargetKey}
                onChange={(e) => {
                  setBulkTargetKey(e.target.value);
                  setBulkError('');
                }}
                className="input-pill"
              >
                <option value="">-- Pilih jenis tagihan --</option>
                {bulkTargetOptions.map((opt) => (
                  <option key={opt.key} value={opt.key}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Jenis Potongan *">
              <select
                value={bulkType}
                onChange={(e) => setBulkType(e.target.value as ConcessionType)}
                className="input-pill"
              >
                <option value="persentase">Persentase (%)</option>
                <option value="nominal">Nominal Tetap (IDR)</option>
              </select>
            </Field>
            <Field label={bulkType === 'nominal' ? 'Nilai Potongan (IDR) *' : 'Nilai Potongan (%) *'}>
              <input
                type="number"
                min={1}
                max={bulkType === 'persentase' ? 100 : undefined}
                value={bulkVal}
                onChange={(e) => setBulkVal(e.target.value)}
                placeholder={bulkType === 'persentase' ? 'Contoh: 15' : 'Contoh: 50000'}
                className="input-pill font-mono"
              />
            </Field>
            <Field label="Tanggal Mulai Berlaku *">
              <input
                type="date"
                min={todayISO}
                value={bulkStartDate}
                onChange={(e) => setBulkStartDate(e.target.value)}
                className="input-pill font-mono"
              />
            </Field>
            <Field label="Batas Akhir Keringanan">
              <input
                type="date"
                min={bulkStartDate || todayISO}
                value={bulkEndDate}
                onChange={(e) => setBulkEndDate(e.target.value)}
                className="input-pill font-mono"
              />
            </Field>
          </div>

          {bulkPreview && (
            <div className="rounded-2xl border border-[var(--accent-mint)]/35 bg-[var(--accent-mint-soft)]/50 p-3.5 grid grid-cols-3 gap-2 text-center text-xs">
              <div>
                <div className="text-[10px] text-[var(--text-muted)]">Nominal Asli</div>
                <div className="font-mono font-bold text-[var(--text-primary)]">{formatIDR(bulkPreview.original)}</div>
              </div>
              <div>
                <div className="text-[10px] text-[var(--text-muted)]">Potongan / Santri</div>
                <div className="font-mono font-bold text-[var(--accent-danger)]">-{formatIDR(bulkPreview.discount)}</div>
              </div>
              <div>
                <div className="text-[10px] text-[var(--text-muted)]">Tagihan Bersih</div>
                <div className="font-mono font-bold text-[var(--accent-mint)]">{formatIDR(bulkPreview.net)}</div>
              </div>
            </div>
          )}

          {/* Daftar kartu santri cocok (tanpa kotak pencarian sesuai E.5) */}
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-bold text-[var(--text-primary)]">
                Daftar Santri Sasaran ({bulkFinalStudents.length} terpilih dari {bulkMatchedStudents.length})
              </div>
              {duplicateStudentIdSet.size > 0 && (
                <label className="inline-flex items-center gap-2 text-[11px] font-medium text-[var(--accent-amber)] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={bulkSkipDuplicates}
                    onChange={(e) => setBulkSkipDuplicates(e.target.checked)}
                  />
                  <span>Lewati otomatis {duplicateStudentIdSet.size} santri yang sudah punya keringanan aktif</span>
                </label>
              )}
            </div>
            {bulkMatchedStudents.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-[var(--border-strong)] p-6 text-center text-xs text-[var(--text-muted)]">
                Pilih minimal satu Kelas atau Kamar di atas untuk menampilkan daftar santri aktif.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-72 overflow-y-auto pr-1">
                {bulkMatchedStudents.map((st) => {
                  const hasDup = duplicateStudentIdSet.has(st.id);
                  const skippedByDup = hasDup && bulkSkipDuplicates;
                  const checked = !bulkExcludedIds[st.id] && !skippedByDup;
                  return (
                    <button
                      key={st.id}
                      type="button"
                      disabled={skippedByDup}
                      onClick={() =>
                        setBulkExcludedIds((prev) => ({...prev, [st.id]: !prev[st.id]}))
                      }
                      className={`flex items-center gap-2.5 rounded-2xl border p-2.5 text-left transition-all ${
                        skippedByDup
                          ? 'border-[var(--accent-amber)]/35 bg-[var(--accent-amber-soft)]/30 opacity-70 cursor-not-allowed'
                          : checked
                          ? 'border-[var(--accent-primary)] bg-[var(--accent-primary-soft)]/60 cursor-pointer'
                          : 'border-[var(--border)] bg-[var(--surface-solid)] opacity-60 cursor-pointer'
                      }`}
                    >
                      <input type="checkbox" readOnly checked={checked} className="shrink-0" />
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-semibold text-[var(--text-primary)] truncate">{st.fullName}</div>
                        <div className="text-[10px] text-[var(--text-muted)] truncate">
                          {classMap.get(st.classId) ?? '-'} · {roomMap.get(st.roomId) ?? '-'}
                        </div>
                      </div>
                      {hasDup && (
                        <span className="shrink-0 rounded-md bg-[var(--accent-amber-soft)] px-1.5 py-0.5 text-[9px] font-bold text-[var(--accent-amber)]">
                          Sudah punya
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[10px] font-semibold uppercase tracking-wide text-[var(--text-muted)] mr-1">Alasan cepat:</span>
              {QUICK_CONCESSION_REASONS.map((reason) => (
                <button
                  key={reason}
                  type="button"
                  onClick={() => setBulkNotes(reason)}
                  className="rounded-lg border border-[var(--border)] bg-[var(--surface-solid)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-secondary)] hover:border-[var(--accent-primary)] hover:text-[var(--accent-primary)] cursor-pointer transition-colors"
                >
                  {reason}
                </button>
              ))}
            </div>
            <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-end">
              <div className="flex-1">
                <Field label="Alasan / Keterangan Keringanan Massal *">
                  <input
                    value={bulkNotes}
                    onChange={(e) => setBulkNotes(e.target.value)}
                    placeholder="Contoh: Program keringanan semester genap kelas VII A..."
                    className="input-pill"
                  />
                </Field>
              </div>
              <MagneticButton type="submit" variant="primary" disabled={bulkFinalStudents.length === 0}>
                Terapkan ke {bulkFinalStudents.length} Santri
              </MagneticButton>
            </div>
          </div>
        </form>
      )}

      {tab === 'daftar' && (
        <div className="space-y-4 animate-fade-rise">
          {/* Filter & Tabel Data Keringanan Santri (Desktop & Tablet) */}
          <div className="hidden md:flex bento-card p-3.5 sm:p-4 flex-col gap-3">
            <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
              <div className="relative flex-1 lg:max-w-md">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--text-muted)]" />
                <input
                  value={tableSearch}
                  onChange={(e) => setTableSearch(e.target.value)}
                  placeholder="Cari nama, NIS, alamat, tagihan, atau keterangan..."
                  className="w-full rounded-full border border-[var(--border)] bg-[var(--surface-muted)] py-2.5 pl-10 pr-4 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-primary)] focus:bg-[var(--surface-solid)] transition-colors"
                />
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <SegmentedControl
                  ariaLabel="Filter status keringanan"
                  size="sm"
                  value={tableStatusFilter}
                  onChange={setTableStatusFilter}
                  options={[
                    {id: 'all', label: 'Semua'},
                    {id: 'aktif', label: 'Aktif'},
                    {id: 'nonaktif', label: 'Nonaktif'},
                  ]}
                />
                <SegmentedControl
                  ariaLabel="Filter jenis tagihan keringanan"
                  size="sm"
                  value={tableCategoryFilter}
                  onChange={setTableCategoryFilter}
                  options={[
                    {id: 'all', label: 'Semua Jenis'},
                    {id: 'bulanan', label: 'Bulanan'},
                    {id: 'nonbulanan', label: 'Nonbulanan'},
                  ]}
                />
                <SegmentedControl
                  ariaLabel="Filter sumber keringanan"
                  size="sm"
                  value={tableSourceFilter}
                  onChange={setTableSourceFilter}
                  options={[
                    {id: 'all', label: 'Semua Sumber'},
                    {id: 'satuan', label: 'Satuan'},
                    {id: 'massal', label: 'Massal'},
                  ]}
                />
              </div>
            </div>
          </div>

          <div className="bento-card overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[var(--border)] bg-[var(--surface-muted)]/60 text-[11px] uppercase tracking-wide text-[var(--text-muted)]">
                    <th className="py-3 px-4 font-semibold">Santri</th>
                    <th className="py-3 px-3 font-semibold">Alamat</th>
                    <th className="py-3 px-3 font-semibold">NIS</th>
                    <th className="py-3 px-3 font-semibold">Jenis Tagihan</th>
                    <th className="py-3 px-3 font-semibold">Sumber</th>
                    <th className="py-3 px-3 font-semibold text-right">Potongan</th>
                    <th className="py-3 px-3 font-semibold">Keterangan</th>
                    <th className="py-3 px-4 font-semibold text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {filteredConcessions.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-10 px-4 text-center text-[var(--text-muted)]">
                        Belum ada data keringanan yang sesuai filter.
                      </td>
                    </tr>
                  ) : (
                    filteredConcessions.map((c) => {
                      const st = c.studentId ? studentMap.get(c.studentId) : undefined;
                      const displayName = st?.fullName ?? c.targetLabel;
                      const src = c.sourceType ?? 'satuan';
                      return (
                        <tr
                          key={c.id}
                          onClick={() =>
                            setDetailRow({
                              title: `Keringanan · ${displayName}`,
                              subtitle: c.billName,
                              highlightLabel: 'Nilai Potongan',
                              highlightValue: c.concessionType === 'persentase' ? `${c.value}%` : formatIDR(c.value),
                              highlightTone: c.isActive ? 'mint' : 'default',
                              badge: c.isActive ? 'Aktif' : 'Nonaktif',
                              badgeTone: c.isActive ? 'mint' : 'default',
                              fields: [
                                {
                                  label: 'Nama Santri',
                                  value: (
                                    <EntityNameWithEye
                                      name={displayName}
                                      ariaLabel={`Lihat detail ${displayName}`}
                                      onInspect={(rect) =>
                                        inspectStudent({studentId: c.studentId, studentName: displayName, rect})
                                      }
                                    />
                                  ),
                                },
                                {label: 'NIS', value: st?.nis ?? '-', mono: true},
                                {label: 'Alamat', value: st?.address || '-'},
                                {label: 'Sumber', value: src === 'massal' ? 'Massal' : 'Satuan'},
                                {label: 'Jenis Tagihan', value: `${c.billName} (${c.billCategory === 'bulanan' ? 'Bulanan' : 'Nonbulanan'})`},
                                {label: 'Jenis Potongan', value: c.concessionType === 'persentase' ? 'Persentase (dari nominal terbaru)' : 'Nominal Tetap'},
                                {label: 'Mulai Berlaku', value: c.startDate, mono: true},
                                {label: 'Batas Akhir', value: c.endDate ?? 'Seterusnya (tanpa batas)', mono: true},
                              ],
                              notes: c.notes || 'Tidak ada catatan tambahan.',
                            })
                          }
                          className="interactive-row cursor-pointer"
                        >
                          <td className="py-3 px-4">
                            <div className="flex items-center gap-2.5 min-w-[160px]">
                              {st?.photoUrl ? (
                                <img
                                  src={st.photoUrl}
                                  alt={displayName}
                                  className="h-9 w-9 shrink-0 rounded-xl object-cover border border-[var(--border)]"
                                />
                              ) : (
                                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-plum-soft)] font-display text-[11px] font-bold text-[var(--accent-plum)]">
                                  {displayName
                                    .split(' ')
                                    .slice(0, 2)
                                    .map((w) => w[0])
                                    .join('')}
                                </div>
                              )}
                              <div className="min-w-0">
                                <span className="font-semibold text-[var(--text-primary)] block truncate">{displayName}</span>
                                {st && st.status !== 'aktif' && (
                                  <span className="text-[9px] font-bold uppercase text-[var(--accent-amber)]">{st.status}</span>
                                )}
                              </div>
                            </div>
                          </td>
                          <td className="py-3 px-3 text-[var(--text-secondary)] max-w-[160px]">
                            <span className="line-clamp-2">{st?.address || '-'}</span>
                          </td>
                          <td className="py-3 px-3 font-mono text-[var(--text-secondary)] whitespace-nowrap">
                            {st?.nis ?? '-'}
                          </td>
                          <td className="py-3 px-3 min-w-[140px]">
                            <div className="font-medium text-[var(--text-primary)]">{c.billName}</div>
                            <div className="text-[10px] text-[var(--text-muted)] capitalize">
                              {c.billCategory} · {c.startDate} s.d. {c.endDate ?? '∞'}
                            </div>
                          </td>
                          <td className="py-3 px-3 whitespace-nowrap">
                            <span
                              className={`inline-flex rounded-md px-2 py-0.5 text-[10px] font-bold ${
                                src === 'massal'
                                  ? 'bg-[var(--accent-amber-soft)] text-[var(--accent-amber)]'
                                  : 'bg-[var(--accent-plum-soft)] text-[var(--accent-plum)]'
                              }`}
                            >
                              {src === 'massal' ? 'Massal' : 'Satuan'}
                            </span>
                          </td>
                          <td
                            className={`py-3 px-3 text-right font-mono font-bold whitespace-nowrap ${
                              c.isActive ? 'text-[var(--accent-mint)]' : 'text-[var(--text-muted)] line-through'
                            }`}
                          >
                            {c.concessionType === 'persentase' ? `${c.value}%` : formatIDR(c.value)}
                          </td>
                          <td className="py-3 px-3 text-[var(--text-secondary)] max-w-[190px]">
                            <span className="line-clamp-2">{c.notes || '-'}</span>
                          </td>
                          <td className="py-3 px-4 text-right whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                            {isAdmin ? (
                              <button
                                type="button"
                                role="switch"
                                aria-checked={c.isActive}
                                onClick={() => toggleConcessionActive(c.id)}
                                title={c.isActive ? 'Nonaktifkan keringanan' : 'Aktifkan kembali keringanan'}
                                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-bold transition-colors cursor-pointer ${
                                  c.isActive
                                    ? 'border-[var(--accent-mint)]/40 bg-[var(--accent-mint-soft)] text-[var(--accent-mint)]'
                                    : 'border-[var(--border-strong)] bg-[var(--surface-muted)] text-[var(--text-muted)]'
                                }`}
                              >
                                <Power className="h-3 w-3" />
                                <span>{c.isActive ? 'ON' : 'OFF'}</span>
                              </button>
                            ) : (
                              <span
                                className={`inline-flex items-center rounded-full px-2.5 py-1 text-[10px] font-bold ${
                                  c.isActive
                                    ? 'bg-[var(--accent-mint-soft)] text-[var(--accent-mint)]'
                                    : 'bg-[var(--surface-muted)] text-[var(--text-muted)]'
                                }`}
                              >
                                {c.isActive ? 'Aktif' : 'Nonaktif'}
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      <StudentDetailSheet
        student={detailStudent}
        state={state}
        user={user}
        onClose={() => setDetailStudent(null)}
        hidePayButton
      />

      <RowDetailModal detail={detailRow} onClose={() => setDetailRow(null)} />
    </AppPageShell>
  );
};

/* ==========================================================================
   HALAMAN CATAT PEMBAYARAN + PRA-TERBIT BULANAN + BUKTI TRANSFER
   ========================================================================== */
export const PembayaranPage: React.FC<ModuleProps> = ({
  state,
  user,
  onUpdate,
  onRecordPayment,
  preselectedStudentId,
  onConsumePreselectedStudent,
  onPayStudent,
}) => {
  const {notify, beginSaving, endSaving} = useActionFeedback();
  const canPay = user.role === 'petugas' || user.role === 'admin';
  const [query, setQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [studentId, setStudentId] = useState(
    () =>
      preselectedStudentId && state.students.some((s) => s.id === preselectedStudentId)
        ? preselectedStudentId
        : state.students.find((s) => s.status === 'aktif')?.id ?? state.students[0]?.id ?? ''
  );
  const [detailStudent, setDetailStudent] = useState<Student | null>(null);
  const [payMode, setPayMode] = useState<'satuan' | 'multi'>('satuan');
  const [allocMap, setAllocMap] = useState<Record<string, number>>({});
  const [praAllocMap, setPraAllocMap] = useState<Record<string, number>>({});
  const [multiSelectedKeys, setMultiSelectedKeys] = useState<Record<string, boolean>>({});
  const [praMonth, setPraMonth] = useState(() => getTodayWIBISO().slice(0, 7));
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [warningField, setWarningField] = useState<'student' | 'allocation' | 'transfer_confirm' | null>(null);

  const [useDeposit, setUseDeposit] = useState(0);
  const [method, setMethod] = useState<PaymentMethod>('tunai');
  const [transferConfirmed, setTransferConfirmed] = useState(false);
  const [transferRef, setTransferRef] = useState('');
  const [transferProofUrl, setTransferProofUrl] = useState('');
  const [proofUploading, setProofUploading] = useState(false);
  const [notes, setNotes] = useState('');
  const [lastReceipt, setLastReceipt] = useState<Payment | null>(null);
  const [printMode, setPrintMode] = useState<'a4' | '58' | '80'>('a4');

  const studentCardRef = useRef<HTMLDivElement>(null);
  const allocCardRef = useRef<HTMLDivElement>(null);
  const transferBoxRef = useRef<HTMLDivElement>(null);
  const proofInputRef = useRef<HTMLInputElement>(null);

  // Terima preselectedStudentId dari tombol "Lanjut ke Pembayaran Santri" di Detail Santri
  useEffect(() => {
    if (preselectedStudentId && state.students.some((s) => s.id === preselectedStudentId)) {
      setStudentId(preselectedStudentId);
      setAllocMap({});
      setPraAllocMap({});
      setUseDeposit(0);
      setWarningField(null);
      setSubmitError(null);
      onConsumePreselectedStudent?.();
    }
  }, [preselectedStudentId, state.students, onConsumePreselectedStudent]);

  // Fallback jika studentId saat ini kosong/tidak ada di state
  useEffect(() => {
    if (!studentId || !state.students.some((s) => s.id === studentId)) {
      const firstActive = state.students.find((s) => s.status === 'aktif') ?? state.students[0];
      if (firstActive) setStudentId(firstActive.id);
    }
  }, [state.students, studentId]);

  // Auto-hapus glow peringatan setelah beberapa detik agar UI tetap nyaman
  useEffect(() => {
    if (!warningField) return;
    const t = window.setTimeout(() => setWarningField(null), 4200);
    return () => window.clearTimeout(t);
  }, [warningField]);

  const classMap = useMemo(() => new Map(state.classes.map((c) => [c.id, c.name])), [state.classes]);
  const unpaidCountByStudent = useMemo(() => {
    const map = new Map<string, number>();
    for (const b of state.bills) {
      if (getBillRemaining(b) > 0) {
        map.set(b.studentId, (map.get(b.studentId) ?? 0) + 1);
      }
    }
    return map;
  }, [state.bills]);

  // Tampilkan santri AKTIF maupun ARSIP/LULUS (arsip mungkin masih memiliki tunggakan)
  const matchingStudents = useMemo(() => {
    const q = query.trim().toLowerCase();
    return state.students
      .filter(
        (s) =>
          !q ||
          s.fullName.toLowerCase().includes(q) ||
          s.nis.toLowerCase().includes(q) ||
          s.nik.toLowerCase().includes(q)
      )
      .sort((a, b) => {
        if (a.status === 'aktif' && b.status !== 'aktif') return -1;
        if (a.status !== 'aktif' && b.status === 'aktif') return 1;
        return a.fullName.localeCompare(b.fullName, 'id');
      });
  }, [state.students, query]);

  const student = state.students.find((s) => s.id === studentId);
  const openBills = useMemo(
    () => state.bills.filter((b) => b.studentId === studentId && getBillRemaining(b) > 0),
    [state.bills, studentId]
  );

  // Daftar aturan bulanan aktif yang sesuai santri namun belum diterbitkan Admin untuk `praMonth`
  const unbilledMonthlyRules = useMemo(() => {
    if (!student || !praMonth || student.status !== 'aktif') return [];
    return state.monthlyRules.filter((rule) => {
      if (!rule.isActive) return false;
      if (!matchesStudentTarget(rule.targetAll, rule.targetClassIds, rule.targetRoomIds, student)) return false;
      const alreadyBilled = state.bills.some(
        (b) =>
          b.studentId === student.id &&
          b.status !== 'batal' &&
          b.monthlyRuleId === rule.id &&
          b.periodMonth === praMonth
      );
      return !alreadyBilled;
    });
  }, [student, state.monthlyRules, state.bills, praMonth]);

  const praKey = (ruleId: string) => `${ruleId}__${praMonth}`;
  const todayWIB = useMemo(() => getTodayWIBISO(), []);

  const multiGroups = useMemo(
    () =>
      buildMultiMonthEntries({
        state,
        student,
        startMonth: todayWIB.slice(0, 7),
        monthsCount: 12,
      }),
    [state, student, todayWIB]
  );

  const selectedMultiEntries = useMemo(() => {
    const out = [];
    for (const g of multiGroups) {
      for (const e of g.entries) {
        if (multiSelectedKeys[e.key] && e.status !== 'lunas' && e.payableAmount > 0) {
          out.push(e);
        }
      }
    }
    return out;
  }, [multiGroups, multiSelectedKeys]);

  const totalOpenAllocated = openBills.reduce(
    (s, b) => s + Math.min(allocMap[b.id] ?? 0, getBillRemaining(b)),
    0
  );
  const totalPraAllocated = unbilledMonthlyRules.reduce(
    (s, r) => s + Math.max(0, praAllocMap[praKey(r.id)] ?? 0),
    0
  );
  const totalMultiAllocated = selectedMultiEntries.reduce((s, e) => s + e.payableAmount, 0);

  const totalAllocated =
    payMode === 'multi' ? totalMultiAllocated : totalOpenAllocated + totalPraAllocated;
  const hasSelectedPraItems =
    payMode === 'multi'
      ? selectedMultiEntries.some((e) => e.status === 'estimasi')
      : unbilledMonthlyRules.some(
          (r) =>
            (praAllocMap[praKey(r.id)] ?? 0) > 0 && !isPeriodCoveredByAutoPublish(r, praMonth)
        );

  const maxDeposit = Math.min(student?.depositBalance ?? 0, totalAllocated);
  const depositApplied = Math.min(useDeposit, maxDeposit);
  const cashDue = Math.max(totalAllocated - depositApplied, 0);

  const toggleBill = (b: Bill) => {
    const rem = getBillRemaining(b);
    setWarningField((w) => (w === 'allocation' ? null : w));
    setAllocMap((prev) => ({...prev, [b.id]: prev[b.id] ? 0 : rem}));
  };

  const togglePraRule = (r: MonthlyBillingRule) => {
    const key = praKey(r.id);
    setWarningField((w) => (w === 'allocation' ? null : w));
    setPraAllocMap((prev) => ({...prev, [key]: prev[key] ? 0 : r.amount}));
  };

  const triggerFieldWarning = (field: 'student' | 'allocation' | 'transfer_confirm', message: string) => {
    setWarningField(field);
    notify(message, 'error');
    const targetRef =
      field === 'student' ? studentCardRef : field === 'allocation' ? allocCardRef : transferBoxRef;
    targetRef.current?.scrollIntoView({behavior: 'smooth', block: 'center'});
  };

  const lastDepositWarnAtRef = useRef(0);
  const handleDepositGuard = () => {
    if (totalAllocated <= 0) {
      const now = Date.now();
      if (now - lastDepositWarnAtRef.current < 800) {
        return true;
      }
      lastDepositWarnAtRef.current = now;
      triggerFieldWarning(
        'allocation',
        'Isi kolom alokasi tagihan terlebih dahulu sebelum menentukan penggunaan deposit.'
      );
      return true;
    }
    return false;
  };

  const handleProofUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !student) return;
    setProofUploading(true);
    setSubmitError(null);
    beginSaving('Mengunggah bukti pembayaran transfer...');
    try {
      const url = await uploadTransferProofFile(file, student.id);
      setTransferProofUrl(url);
      notify('Bukti pembayaran transfer berhasil dilampirkan.', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal mengunggah bukti transfer.', 'error');
    } finally {
      setProofUploading(false);
      endSaving();
      if (proofInputRef.current) proofInputRef.current.value = '';
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canPay || submitting) return;

    const validation = validatePaymentSubmission({
      hasStudent: Boolean(student),
      totalAllocated,
      method,
      cashDue,
      transferConfirmed,
    });
    if (!validation.valid && validation.field && validation.message) {
      triggerFieldWarning(validation.field, validation.message);
      return;
    }
    if (!student) return;

    setWarningField(null);
    setSubmitError(null);
    const idempotencyKey = makeId('idem');
    let depPool = depositApplied;

    const existingAllocations: PaymentAllocation[] = [];
    const estimatedBills: RpcEstimatedBillInput[] = [];
    const praAllocations: PaymentAllocation[] = [];
    let anyTrulyEstimate = false;

    if (payMode === 'multi') {
      for (const entry of selectedMultiEntries) {
        const amt = entry.payableAmount;
        if (amt <= 0) continue;
        const depPart = Math.min(amt, depPool);
        depPool -= depPart;
        if (entry.existingBill) {
          const isEstExisting = isBillEstimateStatus(entry.existingBill, state.monthlyRules);
          if (isEstExisting) anyTrulyEstimate = true;
          existingAllocations.push({
            billId: entry.existingBill.id,
            billTitle: formatDisplayBillTitle(entry.existingBill.title, isEstExisting),
            periodMonth: entry.periodMonth,
            amountCash: amt - depPart,
            amountDeposit: depPart,
          });
        } else {
          const tempId = makeId('pra');
          const clampedDay = String(Math.min(Math.max(entry.rule.dueDay || 10, 1), 28)).padStart(2, '0');
          const dueDate = `${entry.periodMonth}-${clampedDay}`;
          const isEst = entry.status === 'estimasi';
          if (isEst) anyTrulyEstimate = true;
          const displayTitle = formatDisplayBillTitle(entry.rule.name, isEst);
          estimatedBills.push({
            temp_id: tempId,
            monthly_rule_id: entry.rule.id,
            title: displayTitle,
            period_month: entry.periodMonth,
            amount: entry.baseAmount,
            concession_amount: entry.discountAmount,
            due_date: dueDate,
            is_estimate: isEst,
          });
          praAllocations.push({
            billId: tempId,
            billTitle: displayTitle,
            periodMonth: entry.periodMonth,
            amountCash: amt - depPart,
            amountDeposit: depPart,
          });
        }
      }
    } else {
      for (const b of openBills) {
        if ((allocMap[b.id] ?? 0) <= 0) continue;
        const amt = Math.min(allocMap[b.id] ?? 0, getBillRemaining(b));
        const depPart = Math.min(amt, depPool);
        depPool -= depPart;
        const isEstExisting = isBillEstimateStatus(b, state.monthlyRules);
        if (isEstExisting) anyTrulyEstimate = true;
        existingAllocations.push({
          billId: b.id,
          billTitle: formatDisplayBillTitle(b.title, isEstExisting),
          periodMonth: b.periodMonth,
          amountCash: amt - depPart,
          amountDeposit: depPart,
        });
      }

      for (const r of unbilledMonthlyRules) {
        const amt = Math.max(0, praAllocMap[praKey(r.id)] ?? 0);
        if (amt <= 0) continue;
        const tempId = makeId('pra');
        const clampedDay = String(Math.min(Math.max(r.dueDay || 10, 1), 28)).padStart(2, '0');
        const dueDate = `${praMonth}-${clampedDay}`;
        const depPart = Math.min(amt, depPool);
        depPool -= depPart;
        const effAmt = getEffectiveMonthlyAmountForMonth(r, praMonth);
        const effDisc = computeMonthlyConcessionDiscount({
          concessions: state.concessions,
          monthlyRuleId: r.id,
          studentId: student.id,
          baseAmount: effAmt,
          periodMonth: praMonth,
        });
        const isEst = !isPeriodCoveredByAutoPublish(r, praMonth);
        if (isEst) anyTrulyEstimate = true;
        const displayTitle = formatDisplayBillTitle(r.name, isEst);
        estimatedBills.push({
          temp_id: tempId,
          monthly_rule_id: r.id,
          title: displayTitle,
          period_month: praMonth,
          amount: effAmt,
          concession_amount: effDisc,
          due_date: dueDate,
          is_estimate: isEst,
        });
        praAllocations.push({
          billId: tempId,
          billTitle: displayTitle,
          periodMonth: praMonth,
          amountCash: amt - depPart,
          amountDeposit: depPart,
        });
      }
    }

    const allocations = [...existingAllocations, ...praAllocations];
    const finalNotes = anyTrulyEstimate
      ? `[ESTIMASI] ${notes.trim() ? `${notes.trim()} · ` : ''}Tagihan bulanan belum diterbitkan Admin; nominal dapat menyesuaikan saat terbit resmi.`
      : notes.trim();

    if (onRecordPayment) {
      setSubmitting(true);
      try {
        const savedPayment = await onRecordPayment({
          studentId: student.id,
          studentName: student.fullName,
          studentNis: student.nis,
          method: cashDue === 0 ? 'deposit' : method,
          allocations,
          cashDue,
          depositApplied,
          idempotencyKey,
          transferConfirmed: method === 'transfer' && cashDue > 0,
          transferReference: method === 'transfer' ? transferRef : undefined,
          transferProofUrl: method === 'transfer' ? transferProofUrl || undefined : undefined,
          estimatedBills,
          notes: finalNotes,
        });
        setLastReceipt(savedPayment);
        setAllocMap({});
        setPraAllocMap({});
        setMultiSelectedKeys({});
        setUseDeposit(0);
        setTransferConfirmed(false);
        setTransferRef('');
        setTransferProofUrl('');
        setNotes('');
        notify(`Pembayaran ${savedPayment.receiptNo} berhasil disimpan!`, 'success');
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Gagal menyimpan pembayaran ke Supabase.';
        setSubmitError(msg);
        notify(`Gagal menyimpan pembayaran: ${msg}`, 'error');
      } finally {
        setSubmitting(false);
      }
      return;
    }

    // Mode pratinjau lokal (tanpa Supabase)
    const receiptNo = generateReceiptNo();
    const newBillsForPreview: Bill[] = estimatedBills.map((eb) => ({
      id: eb.temp_id,
      studentId: student.id,
      academicYearId: state.activeYearId || 'yr-active',
      category: 'bulanan',
      monthlyRuleId: eb.monthly_rule_id,
      title: eb.title,
      periodMonth: eb.period_month,
      baseAmount: eb.amount,
      latestAmount: eb.amount,
      concessionAmount: eb.concession_amount ?? 0,
      paidAmount: 0,
      dueDate: eb.due_date,
      status: 'belum_lunas',
      isEstimate: Boolean(eb.is_estimate),
    }));

    const newPayment: Payment = {
      id: makeId('pay'),
      receiptNo,
      studentId: student.id,
      studentName: student.fullName,
      studentNis: student.nis,
      cashierId: user.id,
      cashierName: user.fullName,
      method: cashDue === 0 ? 'deposit' : method,
      cashAmount: cashDue,
      depositUsed: depositApplied,
      transferConfirmed: method === 'transfer' && cashDue > 0,
      transferReference: method === 'transfer' ? transferRef : undefined,
      transferProofUrl: method === 'transfer' ? transferProofUrl || undefined : undefined,
      hasEstimatedMonthly: anyTrulyEstimate,
      idempotencyKey,
      status: 'sah',
      notes: finalNotes,
      paidAt: new Date().toISOString(),
      allocations,
    };

    onUpdate((prev) => {
      const targetAccount =
        method === 'transfer'
          ? prev.cashAccounts.find((a) => a.bucketType === 'bank_pesantren')
          : prev.cashAccounts.find((a) => a.ownerUserId === user.id) ??
            prev.cashAccounts.find((a) => a.bucketType === 'tunai_admin');

      const mergedBills = [...newBillsForPreview, ...prev.bills];
      return {
        ...prev,
        payments: [newPayment, ...prev.payments],
        bills: mergedBills.map((b) => {
          const al = allocations.find((x) => x.billId === b.id);
          if (!al) return b;
          const nextPaid = b.paidAmount + al.amountCash + al.amountDeposit;
          const net = getBillNetAmount(b);
          return {
            ...b,
            paidAmount: nextPaid,
            status: computeBillStatusAfterPayment(net, nextPaid, b.status),
          };
        }),
        students: prev.students.map((s) =>
          s.id === student.id ? {...s, depositBalance: Math.max(s.depositBalance - depositApplied, 0)} : s
        ),
        depositLedger:
          depositApplied > 0
            ? [
                {
                  id: makeId('dl'),
                  studentId: student.id,
                  studentName: student.fullName,
                  txType: 'pakai_tagihan',
                  amount: depositApplied,
                  balanceBefore: student.depositBalance,
                  balanceAfter: Math.max(student.depositBalance - depositApplied, 0),
                  reason: `Penggunaan deposit pada transaksi ${receiptNo}`,
                  actorName: user.fullName,
                  createdAt: new Date().toISOString(),
                },
                ...prev.depositLedger,
              ]
            : prev.depositLedger,
        cashAccounts:
          cashDue > 0 && targetAccount
            ? prev.cashAccounts.map((a) =>
                a.id === targetAccount.id ? {...a, currentBalance: a.currentBalance + cashDue} : a
              )
            : prev.cashAccounts,
        auditLogs: [
          {
            id: makeId('au'),
            actorName: user.fullName,
            actorRole: user.role,
            action: 'CATAT_PEMBAYARAN',
            entityTable: 'payments',
            summary: `Mencatat pembayaran ${receiptNo} (${student.fullName}) sebesar ${formatIDR(totalAllocated)}`,
            createdAt: new Date().toISOString(),
          },
          ...prev.auditLogs,
        ],
      };
    }, `Pembayaran ${receiptNo} berhasil disimpan!`);

    setLastReceipt(newPayment);
    setAllocMap({});
    setPraAllocMap({});
    setUseDeposit(0);
    setTransferConfirmed(false);
    setTransferRef('');
    setTransferProofUrl('');
    setNotes('');
  };

  const validPaymentsCount = state.payments.filter((p) => p.status === 'sah').length;
  const totalTunaiMasuk = state.payments
    .filter((p) => p.status === 'sah' && p.method === 'tunai')
    .reduce((s, p) => s + p.cashAmount, 0);
  const totalTransferMasuk = state.payments
    .filter((p) => p.status === 'sah' && p.method === 'transfer')
    .reduce((s, p) => s + p.cashAmount, 0);

  return (
    <AppPageShell
      icon={<CreditCard className="h-6 w-6" />}
      title="Catat Pembayaran"
      description="Pilih santri, alokasikan tagihan satuan atau multi-bulan, gunakan saldo deposit bila tersedia, lalu terbitkan kwitansi resmi."
      stats={[
        {
          label: 'Total Transaksi Sah',
          value: validPaymentsCount,
          icon: <Receipt className="h-4 w-4" />,
        },
        {
          label: 'Tunai Masuk',
          value: formatIDR(totalTunaiMasuk),
          tone: 'mint',
          icon: <Wallet className="h-4 w-4" />,
        },
        {
          label: 'Transfer Masuk',
          value: formatIDR(totalTransferMasuk),
          tone: 'plum',
          icon: <Banknote className="h-4 w-4" />,
        },
      ]}
      contentKey={canPay ? payMode : undefined}
      mobileSubmenu={
        canPay ? (
          <SubmenuDropdownBar
            ariaLabel="Pilih mode pencatatan pembayaran"
            value={payMode}
            onChange={(nextMode) => {
              setPayMode(nextMode);
              setWarningField(null);
              setSubmitError(null);
              setUseDeposit(0);
            }}
            options={[
              {
                id: 'satuan',
                label: 'Pembayaran Satuan',
                description: 'Bayar tagihan terpilih satu per satu',
                icon: <CreditCard className="h-4 w-4" />,
              },
              {
                id: 'multi',
                label: 'Pembayaran Bulanan Banyak',
                description: 'Bayar hingga 12 bulan sekaligus',
                icon: <CalendarPlus className="h-4 w-4" />,
              },
            ]}
          />
        ) : undefined
      }
      desktopSubmenu={
        canPay ? (
          <SegmentedControl
            ariaLabel="Pilih mode pencatatan pembayaran"
            value={payMode}
            onChange={(nextMode) => {
              setPayMode(nextMode);
              setWarningField(null);
              setSubmitError(null);
              setUseDeposit(0);
            }}
            options={[
              {id: 'satuan', label: 'Pembayaran Satuan'},
              {id: 'multi', label: 'Pembayaran Bulanan Banyak (s.d. 12 Bln)'},
            ]}
          />
        ) : undefined
      }
    >
      {!canPay ? (
        <div className="bento-card p-6 text-sm text-[var(--text-secondary)]">
          Peran Pimpinan bersifat lihat-saja untuk transaksi pembayaran. Gunakan menu Riwayat Transaksi untuk pengawasan.
        </div>
      ) : (
        <div className="space-y-4">
          <form onSubmit={handleSubmit} noValidate className="grid grid-cols-1 lg:grid-cols-12 gap-4 lg:gap-5">
            {/* Kolom Kiri: Pilih Santri + Tagihan + Pra-Terbit / Multi-Bulan */}
            <div className="lg:col-span-7 space-y-4">
              <div
                ref={studentCardRef}
              className={`bento-card p-5 space-y-3 transition-all ${
                warningField === 'student' ? 'warning-highlight' : ''
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-sm font-bold text-[var(--text-primary)]">
                  Pilih Santri
                </h2>
                <span className="text-[11px] text-[var(--text-muted)]">
                  {matchingStudents.length} santri (termasuk arsip)
                </span>
              </div>

              <div className="relative">
                {!(searchFocused || query.length > 0) && (
                  <Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--text-muted)] transition-opacity" />
                )}
                <input
                  value={query}
                  onFocus={() => setSearchFocused(true)}
                  onBlur={() => setSearchFocused(false)}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={searchFocused || query.length > 0 ? '' : 'Cari nama, NIK, atau NIS santri'}
                  className={`input-pill transition-all ${searchFocused || query.length > 0 ? 'pl-4' : 'pl-10'}`}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-60 overflow-y-auto pr-1">
                {matchingStudents.length === 0 ? (
                  <p className="col-span-full py-6 text-center text-xs text-[var(--text-muted)]">
                    Tidak ada santri yang cocok dengan pencarian.
                  </p>
                ) : (
                  matchingStudents.map((s) => {
                    const isSelected = s.id === studentId;
                    const unpaidCnt = unpaidCountByStudent.get(s.id) ?? 0;
                    const isArchived = s.status !== 'aktif';
                    return (
                      <div
                        key={s.id}
                        role="button"
                        tabIndex={0}
                        onClick={() => {
                          setStudentId(s.id);
                          setAllocMap({});
                          setPraAllocMap({});
                          setUseDeposit(0);
                          setWarningField((w) => (w === 'student' ? null : w));
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setStudentId(s.id);
                            setAllocMap({});
                            setPraAllocMap({});
                            setUseDeposit(0);
                          }
                        }}
                        className={`rounded-2xl p-3 text-left border cursor-pointer transition-all flex items-center gap-2.5 min-w-0 ${
                          isSelected
                            ? 'border-[var(--accent-primary)] bg-[var(--accent-primary-soft)] shadow-sm'
                            : 'border-[var(--border)] bg-[var(--surface-muted)] hover:border-[var(--border-strong)]'
                        }`}
                      >
                        {s.photoUrl ? (
                          <img
                            src={s.photoUrl}
                            alt={s.fullName}
                            className="h-10 w-10 shrink-0 rounded-xl object-cover border border-[var(--border)]"
                          />
                        ) : (
                          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-plum-soft)] font-display text-xs font-bold text-[var(--accent-plum)]">
                            {s.fullName
                              .split(' ')
                              .slice(0, 2)
                              .map((w) => w[0])
                              .join('')}
                          </div>
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className="text-xs font-semibold text-[var(--text-primary)] truncate">
                              {s.fullName}
                            </span>
                            {isArchived && (
                              <span className="shrink-0 rounded-md bg-[var(--accent-amber-soft)] px-1.5 py-0.5 text-[9px] font-bold uppercase text-[var(--accent-amber)]">
                                {s.status}
                              </span>
                            )}
                          </div>
                          <div className="font-mono text-[10px] text-[var(--text-muted)] truncate">
                            {s.nis} · {classMap.get(s.classId) ?? '-'}
                          </div>
                          <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 font-mono text-[10px] leading-tight text-[var(--text-secondary)] mt-0.5">
                            <span>Deposit {formatIDR(s.depositBalance)}</span>
                            {unpaidCnt > 0 && (
                              <span className="text-[var(--accent-primary)] font-semibold">
                                · {unpaidCnt} belum lunas
                              </span>
                            )}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setDetailStudent(s);
                          }}
                          title={`Lihat detail ${s.fullName}`}
                          aria-label={`Lihat detail ${s.fullName}`}
                          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--surface)] text-[var(--text-secondary)] hover:text-[var(--accent-primary)] hover:border-[var(--accent-primary)] cursor-pointer transition-colors"
                        >
                          <Eye className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            {/* Kartu Tagihan Terbuka / Pembayaran Bulanan Banyak */}
            <div
              ref={allocCardRef}
              className={`bento-card p-5 space-y-3 transition-all ${
                warningField === 'allocation' ? 'warning-highlight' : ''
              }`}
            >
              {payMode === 'multi' ? (
                <MultiMonthPaymentPanel
                  state={state}
                  student={student}
                  startMonth={todayWIB.slice(0, 7)}
                  selectedKeys={multiSelectedKeys}
                  onChangeKeys={setMultiSelectedKeys}
                  onClearWarning={() => setWarningField((w) => (w === 'allocation' ? null : w))}
                />
              ) : (
                <>
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <h2 className="font-display text-base font-bold">
                  Tagihan Terbuka {student ? `· ${student.fullName}` : ''}
                </h2>
                {warningField === 'allocation' && (
                  <span className="text-[11px] font-semibold text-[var(--accent-primary)] inline-flex items-center gap-1">
                    <AlertTriangle className="h-3.5 w-3.5" /> Wajib diisi terlebih dahulu
                  </span>
                )}
              </div>

              {openBills.length === 0 ? (
                <p className="py-5 text-center text-xs text-[var(--text-muted)]">
                  Tidak ada tagihan belum lunas yang sudah diterbitkan untuk santri ini.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {openBills.map((b) => {
                    const rem = getBillRemaining(b);
                    const cur = allocMap[b.id] ?? 0;
                    const stillEst = isBillEstimateStatus(b, state.monthlyRules);
                    const displayTitle = formatDisplayBillTitle(b.title, stillEst);
                    return (
                      <div
                        key={b.id}
                        className={`rounded-2xl border p-3.5 transition-all ${
                          cur > 0 ? 'border-[var(--accent-mint)] bg-[var(--accent-mint-soft)]' : 'border-[var(--border)] bg-[var(--surface-muted)]'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <button type="button" onClick={() => toggleBill(b)} className="text-left cursor-pointer flex-1 min-w-0">
                            <div className="text-xs font-semibold text-[var(--text-primary)] leading-snug break-words flex items-center gap-1.5 flex-wrap">
                              <span>{displayTitle} {b.periodMonth ? `· ${b.periodMonth}` : ''}</span>
                              {stillEst && (
                                <span className="inline-flex items-center gap-0.5 rounded-md bg-[var(--accent-amber-soft)] px-1.5 py-0.5 text-[9px] font-bold uppercase text-[var(--accent-amber)]">
                                  <Sparkles className="h-2.5 w-2.5" /> Estimasi
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-[var(--text-muted)]">
                              Jatuh tempo {b.dueDate} · Sisa {formatIDR(rem)}
                              {isBillOverdue(b) ? ' · Tunggakan' : ''}
                            </div>
                          </button>
                          <input
                            type="number"
                            min={0}
                            max={rem}
                            value={cur || ''}
                            onChange={(e) => {
                              const v = Math.min(Math.max(Number(e.target.value) || 0, 0), rem);
                              setWarningField((w) => (w === 'allocation' ? null : w));
                              setAllocMap((prev) => ({...prev, [b.id]: v}));
                            }}
                            placeholder="Alokasi..."
                            className="w-32 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-right font-mono text-xs tabular-nums"
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Fitur Pra-Terbit: Pembayaran Tagihan Bulanan yang Belum Diterbitkan Admin */}
              {student && student.status === 'aktif' && state.monthlyRules.some((r) => r.isActive) && (
                <div className="pt-3 mt-3 border-t border-[var(--border)] space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <CalendarClock className="h-4 w-4 text-[var(--accent-amber)]" />
                      <h3 className="text-xs font-bold text-[var(--text-primary)]">
                        Tagihan Bulanan Belum Diterbitkan
                      </h3>
                    </div>
                    <input
                      type="month"
                      value={praMonth}
                      onChange={(e) => {
                        setPraMonth(e.target.value);
                        setPraAllocMap({});
                      }}
                      className="rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] px-2.5 py-1 font-mono text-xs text-[var(--text-primary)]"
                    />
                  </div>

                  {unbilledMonthlyRules.some((r) => !isPeriodCoveredByAutoPublish(r, praMonth)) && (
                    <div className="rounded-xl border border-[var(--accent-amber)]/35 bg-[var(--accent-amber-soft)] p-3 text-[11px] leading-relaxed text-[var(--text-primary)] flex items-start gap-2">
                      <AlertTriangle className="h-4 w-4 shrink-0 text-[var(--accent-amber)] mt-0.5" />
                      <span>{PRA_TERBIT_DISCLAIMER}</span>
                    </div>
                  )}

                  {unbilledMonthlyRules.length === 0 ? (
                    <p className="text-[11px] text-[var(--text-muted)] text-center py-2">
                      Semua aturan tagihan bulanan aktif untuk periode {praMonth} sudah diterbitkan.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {unbilledMonthlyRules.map((r) => {
                        const key = praKey(r.id);
                        const cur = praAllocMap[key] ?? 0;
                        const coveredByAuto = isPeriodCoveredByAutoPublish(r, praMonth);
                        const effAmt = getEffectiveMonthlyAmountForMonth(r, praMonth);
                        return (
                          <div
                            key={key}
                            className={`rounded-2xl border p-3 transition-all ${
                              coveredByAuto
                                ? cur > 0
                                  ? 'border-[var(--accent-mint)] bg-[var(--accent-mint-soft)]'
                                  : 'border-[var(--accent-mint)]/45 bg-[var(--surface-muted)]/60'
                                : cur > 0
                                ? 'border-dashed border-[var(--accent-amber)] bg-[var(--accent-amber-soft)]'
                                : 'border-dashed border-[var(--border-strong)] bg-[var(--surface-muted)]/60'
                            }`}
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <button
                                type="button"
                                onClick={() => togglePraRule(r)}
                                className="text-left cursor-pointer flex-1 min-w-0"
                              >
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span className="text-xs font-semibold text-[var(--text-primary)]">
                                    {r.name} · {praMonth}
                                  </span>
                                  {coveredByAuto ? (
                                    <span className="inline-flex items-center gap-0.5 rounded-md bg-[var(--accent-mint)]/15 px-1.5 py-0.5 text-[9px] font-bold uppercase text-[var(--accent-mint)]">
                                      <CalendarClock className="h-2.5 w-2.5" /> Otomatis (Sah)
                                    </span>
                                  ) : (
                                    <span className="inline-flex items-center gap-0.5 rounded-md bg-[var(--accent-amber-soft)] px-1.5 py-0.5 text-[9px] font-bold uppercase text-[var(--accent-amber)]">
                                      <Sparkles className="h-2.5 w-2.5" /> Estimasi
                                    </span>
                                  )}
                                </div>
                                <div className="text-[11px] text-[var(--text-muted)]">
                                  {coveredByAuto
                                    ? `Tarif terkunci ${formatIDR(effAmt)} · Terjadwal terbit otomatis`
                                    : `Tarif saat ini ${formatIDR(effAmt)} · Belum diterbitkan Admin`}
                                </div>
                              </button>
                              <input
                                type="number"
                                min={0}
                                value={cur || ''}
                                onChange={(e) => {
                                  const v = Math.max(Number(e.target.value) || 0, 0);
                                  setWarningField((w) => (w === 'allocation' ? null : w));
                                  setPraAllocMap((prev) => ({...prev, [key]: v}));
                                }}
                                placeholder="Nominal..."
                                className="w-32 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-right font-mono text-xs tabular-nums"
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
                </>
              )}
            </div>
          </div>

          {/* Kolom Kanan: Verifikasi Pembayaran */}
          <div className="lg:col-span-5">
            <div className="bento-card p-5 space-y-4 lg:sticky lg:top-20">
              <h2 className="font-display text-base font-bold">Verifikasi Pembayaran</h2>

              <div className="flex gap-2">
                {(['tunai', 'transfer'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => {
                      setMethod(m);
                      setWarningField((w) => (w === 'transfer_confirm' ? null : w));
                    }}
                    className={`flex-1 rounded-full py-2.5 text-xs font-semibold capitalize cursor-pointer border transition-all ${
                      method === m
                        ? 'bg-[var(--nav-active-bg)] text-[var(--nav-active-text)] border-transparent shadow-sm'
                        : 'bg-[var(--surface-muted)] border-[var(--border)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]'
                    }`}
                  >
                    {m === 'tunai' ? 'Tunai' : 'Transfer'}
                  </button>
                ))}
              </div>

              {student && (
                <Field label={`Gunakan Deposit (Maks ${formatIDR(maxDeposit)})`}>
                  <input
                    type="number"
                    min={0}
                    max={maxDeposit}
                    value={useDeposit || ''}
                    onFocus={() => {
                      handleDepositGuard();
                    }}
                    onClick={() => {
                      handleDepositGuard();
                    }}
                    onChange={(e) => {
                      if (handleDepositGuard()) return;
                      setUseDeposit(Math.min(Math.max(Number(e.target.value) || 0, 0), maxDeposit));
                    }}
                    className="input-pill font-mono"
                    placeholder="0"
                  />
                </Field>
              )}

              {method === 'transfer' && (
                <div
                  ref={transferBoxRef}
                  className={`space-y-3 rounded-2xl border p-3.5 text-xs transition-all ${
                    warningField === 'transfer_confirm'
                      ? 'warning-highlight bg-[var(--accent-amber-soft)]'
                      : 'border-[var(--accent-amber)]/40 bg-[var(--accent-amber-soft)]'
                  }`}
                >
                  {cashDue > 0 && (
                    <label className="flex items-start gap-2 cursor-pointer font-medium">
                      <input
                        type="checkbox"
                        checked={transferConfirmed}
                        onChange={(e) => {
                          setTransferConfirmed(e.target.checked);
                          if (e.target.checked) {
                            setWarningField((w) => (w === 'transfer_confirm' ? null : w));
                          }
                        }}
                        className="mt-0.5"
                      />
                      <span>Saya sudah memastikan dana transfer benar-benar masuk ke rekening pesantren.</span>
                    </label>
                  )}

                  <input
                    value={transferRef}
                    onChange={(e) => setTransferRef(e.target.value)}
                    placeholder="Nomor referensi bank (opsional)"
                    className="input-pill font-mono"
                  />

                  {/* Upload Bukti Transfer */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-[var(--text-primary)]">
                        Bukti Pembayaran Transfer
                      </span>
                      <span className="text-[10px] text-[var(--text-muted)]">JPG/PNG/WEBP · Maks 4 MB</span>
                    </div>
                    <input
                      ref={proofInputRef}
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      onChange={handleProofUpload}
                      className="hidden"
                    />
                    {transferProofUrl ? (
                      <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-2 flex items-center gap-3">
                        <img
                          src={transferProofUrl}
                          alt="Bukti transfer"
                          className="h-14 w-14 rounded-lg object-cover border border-[var(--border)] shrink-0"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="text-[11px] font-semibold text-[var(--accent-mint)]">
                            Bukti berhasil dilampirkan
                          </div>
                          <button
                            type="button"
                            onClick={() => proofInputRef.current?.click()}
                            className="text-[10px] text-[var(--text-secondary)] underline cursor-pointer mt-0.5"
                          >
                            Ganti gambar
                          </button>
                        </div>
                        <button
                          type="button"
                          onClick={() => setTransferProofUrl('')}
                          aria-label="Hapus bukti transfer"
                          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--accent-danger-soft)] text-[var(--accent-danger)] cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={proofUploading || !student}
                        onClick={() => proofInputRef.current?.click()}
                        className="w-full rounded-xl border border-dashed border-[var(--border-strong)] bg-[var(--surface)]/70 hover:bg-[var(--surface)] py-3 px-3 flex items-center justify-center gap-2 text-xs font-medium text-[var(--text-primary)] cursor-pointer transition-colors disabled:opacity-50"
                      >
                        <ImagePlus className="h-4 w-4 text-[var(--accent-primary)]" />
                        <span>{proofUploading ? 'Mengunggah bukti...' : 'Unggah Foto Bukti Transfer'}</span>
                      </button>
                    )}
                  </div>
                </div>
              )}

              <Field label="Catatan Transaksi">
                <input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Opsional..." className="input-pill" />
              </Field>

              {hasSelectedPraItems && (
                <div className="rounded-xl border border-[var(--accent-amber)]/40 bg-[var(--accent-amber-soft)] p-3 text-[11px] text-[var(--text-primary)] leading-relaxed">
                  <strong>Estimasi Pra-Terbit Aktif:</strong> Pernyataan penyesuaian nominal akan dicantumkan otomatis pada bukti pembayaran.
                </div>
              )}

              <div className="rounded-2xl bg-[var(--surface-muted)] p-4 space-y-2 text-xs">
                <div className="flex justify-between">
                  <span className="text-[var(--text-muted)]">Total Alokasi Tagihan</span>
                  <span className="font-mono font-semibold">{formatIDR(totalAllocated)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[var(--text-muted)]">Deposit Terpakai</span>
                  <span className="font-mono font-semibold text-[var(--accent-mint)]">-{formatIDR(depositApplied)}</span>
                </div>
                <div className="border-t border-[var(--border)] pt-2 flex justify-between text-sm font-bold">
                  <span>Uang Diterima</span>
                  <span className="font-mono">{formatIDR(cashDue)}</span>
                </div>
              </div>

              {submitError && (
                <div role="alert" className="rounded-2xl border border-[var(--accent-danger)]/40 bg-[var(--accent-danger)]/10 p-3 text-xs text-[var(--accent-danger)] leading-relaxed">
                  <strong>Pembayaran belum tersimpan:</strong> {submitError}
                </div>
              )}

              <MagneticButton
                type="submit"
                variant="mint"
                size="lg"
                className="w-full"
                disabled={submitting || proofUploading}
              >
                <HandCoins className="h-4 w-4" />
                {submitting ? 'Menyimpan Transaksi...' : 'Simpan & Terbitkan Bukti'}
              </MagneticButton>
            </div>
          </div>
        </form>
        </div>
      )}

      {/* Panel Detail Santri yang sama persis dengan halaman Data Santri */}
      <StudentDetailSheet
        student={detailStudent}
        state={state}
        user={user}
        onClose={() => setDetailStudent(null)}
        onPayStudent={(targetId) => {
          setStudentId(targetId);
          setAllocMap({});
          setPraAllocMap({});
          setUseDeposit(0);
          setWarningField(null);
          if (onPayStudent) onPayStudent(targetId);
        }}
      />

      {/* Bottom Sheet Bukti Pembayaran Otomatis (A4 & Thermal 58/80mm) */}
      <ReceiptSheet
        payment={lastReceipt}
        bills={state.bills}
        monthlyRules={state.monthlyRules}
        settings={state.settings}
        printMode={printMode}
        onChangePrintMode={setPrintMode}
        onClose={() => setLastReceipt(null)}
      />
    </AppPageShell>
  );
};

/* ==========================================================================
   HALAMAN RIWAYAT TRANSAKSI & PEMBATALAN DENGAN PERSETUJUAN
   ========================================================================== */
export const RiwayatPembatalanPage: React.FC<ModuleProps> = ({state, user, onUpdate}) => {
  const {inspectStudent, inspectUser} = useQuickEntity();
  const [selectedReceipt, setSelectedReceipt] = useState<Payment | null>(null);
  const [printMode, setPrintMode] = useState<'a4' | '58' | '80'>('a4');
  const [cancelTarget, setCancelTarget] = useState<Payment | null>(null);
  const [reason, setReason] = useState('');

  // Pencarian & filter lengkap (G.1)
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'sah' | 'batal'>('all');
  const [methodFilter, setMethodFilter] = useState<'all' | 'tunai' | 'transfer' | 'deposit'>('all');
  const [estimateFilter, setEstimateFilter] = useState<'all' | 'estimasi' | 'final'>('all');
  const [cashierFilter, setCashierFilter] = useState<string>('all');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  const baseRows = useMemo(
    () => (user.role === 'petugas' ? state.payments.filter((p) => p.cashierId === user.id) : state.payments),
    [state.payments, user.role, user.id]
  );

  const cashierOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of baseRows) {
      map.set(p.cashierId, p.cashierName);
    }
    return Array.from(map.entries()).map(([id, name]) => ({id, label: name}));
  }, [baseRows]);

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return baseRows.filter((p) => {
      if (statusFilter !== 'all' && p.status !== statusFilter) return false;
      if (methodFilter !== 'all' && p.method !== methodFilter) return false;
      if (cashierFilter !== 'all' && p.cashierId !== cashierFilter) return false;
      const paidDay = p.paidAt.slice(0, 10);
      if (startDate && paidDay < startDate) return false;
      if (endDate && paidDay > endDate) return false;
      if (estimateFilter !== 'all') {
        const isEst = computePaymentEstimateState(p, state.bills, state.monthlyRules).hasAnyEstimate;
        if (estimateFilter === 'estimasi' && !isEst) return false;
        if (estimateFilter === 'final' && isEst) return false;
      }
      if (!q) return true;
      return (
        p.receiptNo.toLowerCase().includes(q) ||
        p.studentName.toLowerCase().includes(q) ||
        p.studentNis.toLowerCase().includes(q) ||
        p.cashierName.toLowerCase().includes(q) ||
        (p.notes ?? '').toLowerCase().includes(q)
      );
    });
  }, [baseRows, search, statusFilter, methodFilter, estimateFilter, cashierFilter, startDate, endDate, state.bills, state.monthlyRules]);

  const hasFilter = Boolean(
    search.trim() || statusFilter !== 'all' || methodFilter !== 'all' || estimateFilter !== 'all' || cashierFilter !== 'all' || startDate || endDate
  );

  const resetFilters = () => {
    setSearch('');
    setStatusFilter('all');
    setMethodFilter('all');
    setEstimateFilter('all');
    setCashierFilter('all');
    setStartDate('');
    setEndDate('');
  };

  const submitCancel = (e: React.FormEvent) => {
    e.preventDefault();
    if (!cancelTarget || !reason.trim()) return;
    onUpdate((prev) => ({
      ...prev,
      cancellations: [
        {
          id: makeId('can'),
          paymentId: cancelTarget.id,
          receiptNo: cancelTarget.receiptNo,
          studentName: cancelTarget.studentName,
          amount: cancelTarget.cashAmount + cancelTarget.depositUsed,
          requestedById: user.id,
          requestedByName: user.fullName,
          reason: reason.trim(),
          status: 'menunggu',
          createdAt: new Date().toISOString(),
        },
        ...prev.cancellations,
      ],
    }), 'Pengajuan pembatalan dikirim ke Admin.');
    setCancelTarget(null);
    setReason('');
  };

  return (
    <AppPageShell
      icon={<Receipt className="h-6 w-6" />}
      title="Riwayat Transaksi"
      description="Seluruh bukti pembayaran tersimpan permanen. Pembatalan diproses melalui pengajuan alasan dan persetujuan Admin."
      stats={[
        {
          label: 'Total Ditemukan',
          value: rows.length,
          icon: <Receipt className="h-4 w-4" />,
        },
        {
          label: 'Transaksi Sah',
          value: rows.filter((p) => p.status === 'sah').length,
          tone: 'mint',
          icon: <CheckCircle2 className="h-4 w-4" />,
        },
        {
          label: 'Transaksi Batal',
          value: rows.filter((p) => p.status === 'batal').length,
          tone: 'coral',
          icon: <Ban className="h-4 w-4" />,
        },
        {
          label: 'Pengajuan Menunggu',
          value: state.cancellations.filter((c) => c.status === 'menunggu').length,
          tone: 'amber',
          icon: <Clock className="h-4 w-4" />,
        },
      ]}
      mobileFilterBar={
        <PageFilterBar
          searchValue={search}
          onSearchChange={setSearch}
          searchPlaceholder="Cari no. bukti, santri, NIS, petugas, catatan..."
          showReset={hasFilter}
          onReset={resetFilters}
        >
          <CompactFilterSelect
            ariaLabel="Filter status transaksi"
            value={statusFilter}
            onChange={setStatusFilter}
            options={[
              {id: 'all', label: 'Semua Status'},
              {id: 'sah', label: 'Sah'},
              {id: 'batal', label: 'Batal'},
            ]}
          />
          <CompactFilterSelect
            ariaLabel="Filter metode pembayaran"
            value={methodFilter}
            onChange={setMethodFilter}
            options={[
              {id: 'all', label: 'Semua Metode'},
              {id: 'tunai', label: 'Tunai'},
              {id: 'transfer', label: 'Transfer'},
              {id: 'deposit', label: 'Deposit'},
            ]}
          />
          <CompactFilterSelect
            ariaLabel="Filter status estimasi"
            value={estimateFilter}
            onChange={setEstimateFilter}
            options={[
              {id: 'all', label: 'Estimasi & Resmi'},
              {id: 'estimasi', label: 'Estimasi'},
              {id: 'final', label: 'Resmi / Final'},
            ]}
          />
        </PageFilterBar>
      }
    >
      {/* Filter lengkap Desktop & Tablet */}
      <div className="bento-card p-3.5 sm:p-4 space-y-3">
        <div className="hidden md:flex flex-col lg:flex-row lg:items-center gap-2.5">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--text-muted)]" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari no. bukti, santri, NIS, petugas, atau catatan..."
              className="w-full rounded-full border border-[var(--border)] bg-[var(--surface-muted)] py-2 pl-10 pr-4 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-primary)] focus:bg-[var(--surface-solid)]"
            />
          </div>
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as 'all' | 'sah' | 'batal')} className="input-pill md:w-36">
            <option value="all">Semua Status</option>
            <option value="sah">Sah</option>
            <option value="batal">Batal</option>
          </select>
          <select value={methodFilter} onChange={(e) => setMethodFilter(e.target.value as 'all' | 'tunai' | 'transfer' | 'deposit')} className="input-pill md:w-36">
            <option value="all">Semua Metode</option>
            <option value="tunai">Tunai</option>
            <option value="transfer">Transfer</option>
            <option value="deposit">Deposit</option>
          </select>
          <select value={estimateFilter} onChange={(e) => setEstimateFilter(e.target.value as 'all' | 'estimasi' | 'final')} className="input-pill md:w-40">
            <option value="all">Estimasi & Resmi</option>
            <option value="estimasi">Estimasi</option>
            <option value="final">Resmi / Final</option>
          </select>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 items-end">
          {user.role !== 'petugas' && (
            <Field label="Petugas">
              <select value={cashierFilter} onChange={(e) => setCashierFilter(e.target.value)} className="input-pill">
                <option value="all">Semua Petugas</option>
                {cashierOptions.map((c) => (
                  <option key={c.id} value={c.id}>{c.label}</option>
                ))}
              </select>
            </Field>
          )}
          <Field label="Dari Tanggal">
            <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="input-pill font-mono" />
          </Field>
          <Field label="Sampai Tanggal">
            <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className="input-pill font-mono" />
          </Field>
          {hasFilter && (
            <MagneticButton type="button" size="sm" variant="ghost" onClick={resetFilters}>
              Reset Filter
            </MagneticButton>
          )}
        </div>
      </div>

      <div className="bento-card overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-[var(--border)] text-[var(--text-muted)]">
              <th className="py-3 px-4 font-medium">No. Bukti</th>
              <th className="py-3 px-4 font-medium">Santri & Petugas</th>
              <th className="py-3 px-4 font-medium hidden md:table-cell">Metode</th>
              <th className="py-3 px-4 font-medium text-right">Nominal</th>
              <th className="py-3 px-4 font-medium">Status</th>
              <th className="py-3 px-4 font-medium text-right">Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border)]">
            {rows.length === 0 ? (
              <tr>
                <td colSpan={6} className="py-10 px-4 text-center text-[var(--text-muted)]">
                  Tidak ada transaksi yang sesuai filter.
                </td>
              </tr>
            ) : (
              rows.map((p) => (
                <tr key={p.id} className="interactive-row cursor-pointer" onClick={() => setSelectedReceipt(p)}>
                  <td className="py-3 px-4 font-mono">
                    <div className="font-medium text-[var(--text-primary)]">{p.receiptNo}</div>
                    <div className="text-[10px] text-[var(--text-muted)]">{formatDateWIB(p.paidAt, true)}</div>
                  </td>
                  <td className="py-3 px-4 min-w-[180px]" onClick={(e) => e.stopPropagation()}>
                    <div className="font-medium text-[var(--text-primary)]">
                      <EntityNameWithEye
                        name={p.studentName}
                        ariaLabel={`Lihat profil ${p.studentName}`}
                        onInspect={(rect) => inspectStudent({studentId: p.studentId, studentName: p.studentName, rect})}
                      />
                    </div>
                    <div className="text-[11px] text-[var(--text-muted)] mt-0.5">
                      <EntityNameWithEye
                        name={p.cashierName}
                        ariaLabel={`Lihat profil petugas ${p.cashierName}`}
                        onInspect={(rect) => inspectUser({userId: p.cashierId, userName: p.cashierName, rect})}
                      />
                    </div>
                  </td>
                  <td className="py-3 px-4 hidden md:table-cell capitalize">{p.method}</td>
                  <td className="py-3 px-4 text-right font-mono font-semibold tabular-nums">
                    {formatIDR(p.cashAmount + p.depositUsed)}
                  </td>
                  <td className="py-3 px-4">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className={`font-semibold uppercase ${p.status === 'sah' ? 'text-[var(--accent-mint)]' : 'text-[var(--accent-danger)]'}`}>
                        {p.status}
                      </span>
                      {p.status === 'sah' && computePaymentEstimateState(p, state.bills, state.monthlyRules).hasAnyEstimate && (
                        <span className="inline-flex items-center gap-0.5 rounded-md bg-[var(--accent-amber-soft)] px-1.5 py-0.5 text-[9px] font-bold uppercase text-[var(--accent-amber)]">
                          <Sparkles className="h-2.5 w-2.5" /> Estimasi
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="py-3 px-4 text-right" onClick={(e) => e.stopPropagation()}>
                    {p.status === 'sah' && user.role === 'petugas' && (
                      <button
                        type="button"
                        onClick={() => setCancelTarget(p)}
                        className="inline-flex items-center gap-1 rounded-full bg-[var(--accent-danger-soft)] px-2.5 py-1.5 text-[11px] font-medium text-[var(--accent-danger)] cursor-pointer"
                      >
                        <Undo2 className="h-3 w-3" /> Ajukan Batal
                      </button>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <ReceiptSheet
        payment={selectedReceipt}
        bills={state.bills}
        monthlyRules={state.monthlyRules}
        settings={state.settings}
        printMode={printMode}
        onChangePrintMode={setPrintMode}
        onClose={() => setSelectedReceipt(null)}
      />

      <BottomSheet
        open={Boolean(cancelTarget)}
        onClose={() => setCancelTarget(null)}
        title="Ajukan Pembatalan Transaksi"
        subtitle={cancelTarget ? `${cancelTarget.receiptNo} · ${cancelTarget.studentName}` : ''}
      >
        <form onSubmit={submitCancel} className="space-y-4">
          <div className="flex items-start gap-2 rounded-2xl bg-[var(--accent-amber-soft)] p-3 text-xs text-[var(--text-primary)]">
            <AlertTriangle className="h-4 w-4 shrink-0 text-[var(--accent-amber)]" />
            <span>Bukti transaksi tidak dihapus. Bila disetujui Admin, kwitansi tetap tersimpan dengan penanda Batal dan tagihan santri dipulihkan.</span>
          </div>
          <Field label="Alasan Pembatalan (Wajib)">
            <textarea
              rows={3}
              required
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Jelaskan alasan pengajuan pembatalan..."
              className="w-full rounded-2xl border border-[var(--border)] bg-[var(--surface-muted)] p-3 text-sm"
            />
          </Field>
          <MagneticButton type="submit" variant="danger" className="w-full">
            <Ban className="h-4 w-4" /> Kirim Pengajuan
          </MagneticButton>
        </form>
      </BottomSheet>
    </AppPageShell>
  );
};

/* Komponen Cetak Bukti Pembayaran (A4 / Thermal 58mm / Thermal 80mm) */
const ReceiptSheet: React.FC<{
  payment: Payment | null;
  bills: Bill[];
  monthlyRules: MonthlyBillingRule[];
  settings: AppStateSnapshot['settings'];
  printMode: 'a4' | '58' | '80';
  onChangePrintMode: (m: 'a4' | '58' | '80') => void;
  onClose: () => void;
}> = ({payment, bills, monthlyRules, settings, printMode, onChangePrintMode, onClose}) => {
  const {inspectStudent, inspectUser} = useQuickEntity();
  const estEval = payment ? computePaymentEstimateState(payment, bills, monthlyRules) : null;
  return (
    <BottomSheet open={Boolean(payment)} onClose={onClose} title="Bukti Pembayaran Resmi" subtitle="Mendukung cetak PDF/A4 dan Struk Thermal 58mm / 80mm">
      {payment && estEval && (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-2 no-print">
            <SegmentedControl
              ariaLabel="Pilih ukuran cetak kuitansi"
              size="sm"
              value={printMode}
              onChange={onChangePrintMode}
              options={[
                {id: 'a4', label: 'A4 / PDF'},
                {id: '58', label: 'Thermal 58mm'},
                {id: '80', label: 'Thermal 80mm'},
              ]}
            />
            <MagneticButton size="sm" variant="primary" onClick={() => window.print()}>
              <Printer className="h-4 w-4" /> Cetak
            </MagneticButton>
          </div>

          <div
            className={`mx-auto rounded-2xl border border-[var(--border)] bg-white p-5 text-[#1A1A1A] shadow-sm ${
              printMode === '58' ? 'max-w-[240px] text-[11px]' : printMode === '80' ? 'max-w-[320px] text-xs' : 'w-full text-xs'
            }`}
          >
            <div className="text-center border-b border-dashed border-neutral-300 pb-3">
              <div className="font-display text-base font-bold">{settings.institutionName}</div>
              <div className="text-neutral-500">{settings.address}</div>
              {payment.status === 'batal' && (
                <div className="mt-2 inline-flex items-center gap-1 rounded-md bg-red-100 px-2.5 py-0.5 text-[11px] font-bold text-red-700">
                  <Ban className="h-3 w-3" /> Transaksi Dibatalkan
                </div>
              )}
            </div>
            <div className="py-3 space-y-1 border-b border-dashed border-neutral-300 font-mono">
              <div className="flex justify-between"><span>No. Bukti</span><span className="font-bold">{payment.receiptNo}</span></div>
              <div className="flex justify-between"><span>Waktu</span><span>{formatDateWIB(payment.paidAt, true)}</span></div>
              <div className="flex justify-between items-center gap-2">
                <span>Santri</span>
                <span className="font-sans font-semibold max-w-[65%]">
                  <EntityNameWithEye
                    name={payment.studentName}
                    ariaLabel={`Lihat profil ${payment.studentName}`}
                    onInspect={(rect) => inspectStudent({studentId: payment.studentId, studentName: payment.studentName, rect})}
                  />
                </span>
              </div>
              <div className="flex justify-between"><span>NIS</span><span>{payment.studentNis}</span></div>
              <div className="flex justify-between items-center gap-2">
                <span>Petugas</span>
                <span className="font-sans max-w-[65%]">
                  <EntityNameWithEye
                    name={payment.cashierName}
                    ariaLabel={`Lihat profil petugas ${payment.cashierName}`}
                    onInspect={(rect) => inspectUser({userId: payment.cashierId, userName: payment.cashierName, rect})}
                  />
                </span>
              </div>
              <div className="flex justify-between"><span>Metode</span><span className="capitalize">{payment.method}</span></div>
            </div>
            <div className="py-3 space-y-1.5 border-b border-dashed border-neutral-300">
              {payment.allocations.map((a, i) => {
                const isItemEst = Boolean(estEval.allocationIsEstimate[i]);
                const cleanTitle = formatDisplayBillTitle(a.billTitle, isItemEst);
                return (
                  <div key={i} className="flex justify-between gap-2">
                    <span>{cleanTitle} {a.periodMonth ? `(${a.periodMonth})` : ''}</span>
                    <span className="font-mono font-semibold">{formatIDR(a.amountCash + a.amountDeposit)}</span>
                  </div>
                );
              })}
            </div>
            <div className="py-3 space-y-1 font-mono">
              <div className="flex justify-between"><span>Deposit Terpakai</span><span>{formatIDR(payment.depositUsed)}</span></div>
              <div className="flex justify-between text-sm font-bold"><span>Total Dibayar</span><span>{formatIDR(payment.cashAmount + payment.depositUsed)}</span></div>
            </div>
            {estEval.cleanedNotes && (
              <div className="mb-3 rounded-lg bg-neutral-50 border border-neutral-200 px-2.5 py-2 text-[10px] text-neutral-700">
                <strong>Catatan:</strong> {estEval.cleanedNotes}
              </div>
            )}
            {estEval.hasAnyEstimate && (
              <div className="mb-3 rounded-xl border border-amber-400/60 bg-amber-50 p-2.5 text-[10px] leading-relaxed text-amber-900">
                {PRA_TERBIT_DISCLAIMER}
              </div>
            )}
            {payment.transferProofUrl && (
              <div className="mb-3 border-t border-dashed border-neutral-300 pt-3 text-center">
                <div className="text-[10px] font-semibold text-neutral-600 mb-1.5">Bukti Pembayaran Transfer</div>
                <img
                  src={payment.transferProofUrl}
                  alt="Bukti pembayaran transfer"
                  className="mx-auto max-h-48 rounded-lg border border-neutral-200 object-contain"
                />
              </div>
            )}
            <div className="pt-2 text-center text-[11px] text-neutral-500">
              <div className="inline-flex items-center gap-1 text-emerald-700 font-medium mb-1">
                <CheckCircle2 className="h-3.5 w-3.5" /> Tercatat di sistem <ArrowRight className="h-3 w-3" /> {resolveAppBrandName(settings.appName)}
              </div>
              <div>{settings.receiptFooter}</div>
            </div>
          </div>
        </div>
      )}
    </BottomSheet>
  );
};
