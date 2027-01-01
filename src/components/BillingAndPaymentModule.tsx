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
  HandHeart,
  ImagePlus,
  Info,
  Lock,
  Percent,
  Plus,
  Power,
  Printer,
  Receipt,
  Search,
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
import {
  getBillDisplayStatus,
  isCatalogPublishedOrAutomated,
  isMonthlyRulePublishedOrAutomated,
  validateCatalogAutoSetupForm,
  validateManualBillForm,
  validateMonthlyAutoSetupForm,
  validateNonMonthlyPublishDueDate,
} from '../lib/billingRules';
import {BillStatusBadge, CompactInfoNote} from './BillStatusBadge';
import {TunggakanPembebasanPanel} from './TunggakanPembebasanPanel';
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
  const [billStatusFilter, setBillStatusFilter] = useState<'all' | 'belum_lunas' | 'sebagian' | 'tunggakan' | 'dibebaskan' | 'lunas' | 'terkunci' | 'arsip'>('all');
  const [billKindFilter, setBillKindFilter] = useState<BillKindFilter>('all');

  // Form tagihan satuan manual & semua modal aksi dari tombol + kanan bawah
  const [fabOpen, setFabOpen] = useState(false);
  const [manualOpen, setManualOpen] = useState(false);
  const [monthlyFormOpen, setMonthlyFormOpen] = useState(false);
  const [monthlyPublishOpen, setMonthlyPublishOpen] = useState(false);
  const [catalogFormOpen, setCatalogFormOpen] = useState(false);
  const [assignFormOpen, setAssignFormOpen] = useState(false);
  const [nominalModalOpen, setNominalModalOpen] = useState(false);
  const [ncSearch, setNcSearch] = useState('');
  const [ncKindFilter, setNcKindFilter] = useState<'all' | 'bulanan' | 'nonbulanan'>('all');
  const [manualStudentId, setManualStudentId] = useState(state.students.find((s) => s.status === 'aktif')?.id ?? '');
  const [manualDetailStudent, setManualDetailStudent] = useState<Student | null>(null);
  const [manualTitle, setManualTitle] = useState('');
  const [manualAmount, setManualAmount] = useState('250000');
  const [manualCreatedDate, setManualCreatedDate] = useState(todayISO);
  const [manualDue, setManualDue] = useState(() => {
    const d = new Date(`${todayISO}T00:00:00`);
    d.setDate(d.getDate() + 7);
    return d.toISOString().slice(0, 10);
  });
  const [manualNotes, setManualNotes] = useState('');
  const [manualError, setManualError] = useState('');
  const [manualWarnField, setManualWarnField] = useState<'' | 'student' | 'title' | 'amount' | 'createdDate' | 'dueDate'>('');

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

  // Form Terbitkan Tagihan Bulanan (melalui tombol +)
  const [pubRuleId, setPubRuleId] = useState(state.monthlyRules.find((r) => r.isActive)?.id ?? '');
  const [pubMonth, setPubMonth] = useState(currentMonth);
  const [pubTitle, setPubTitle] = useState('');
  const [pubDueDate, setPubDueDate] = useState('');
  const [pubTargetAll, setPubTargetAll] = useState(true);
  const [pubSelClasses, setPubSelClasses] = useState<string[]>([]);
  const [pubSelRooms, setPubSelRooms] = useState<string[]>([]);
  const [pubError, setPubError] = useState('');
  const [pendingPublishMonthly, setPendingPublishMonthly] = useState<{
    rule: MonthlyBillingRule;
    periodMonth: string;
    customTitle: string;
    dueDate: string;
    targetAll: boolean;
    targetClassIds: string[];
    targetRoomIds: string[];
    toCreateCount: number;
    toUpgradeCount: number;
    skippedCount: number;
    isEarly: boolean;
  } | null>(null);
  const [pubFinalChecked, setPubFinalChecked] = useState(false);

  // Formulir Aktivasi Otomatisasi dari tombol ON/OFF — Aturan Bulanan
  const [ruleAutoSetupTarget, setRuleAutoSetupTarget] = useState<MonthlyBillingRule | null>(null);
  const [ruleSetupCreatedDate, setRuleSetupCreatedDate] = useState(todayISO);
  const [ruleSetupDay, setRuleSetupDay] = useState('1');
  const [ruleSetupUntil, setRuleSetupUntil] = useState(() => addMonthsToYM(currentMonth, 6));
  const [ruleSetupTargetAll, setRuleSetupTargetAll] = useState(true);
  const [ruleSetupClasses, setRuleSetupClasses] = useState<string[]>([]);
  const [ruleSetupRooms, setRuleSetupRooms] = useState<string[]>([]);
  const [ruleSetupChecked, setRuleSetupChecked] = useState(false);
  const [ruleSetupError, setRuleSetupError] = useState('');
  const [pendingRuleAutoSave, setPendingRuleAutoSave] = useState<MonthlyBillingRule | null>(null);
  const [ruleAutoFinalChecked, setRuleAutoFinalChecked] = useState(false);
  const [genMonth, setGenMonth] = useState(currentMonth);

  // Filter data aturan tagihan bulanan
  const [mListSearch, setMListSearch] = useState('');
  const [mListStatus, setMListStatus] = useState<'all' | 'aktif' | 'terkunci' | 'arsip'>('all');

  // Form tambah katalog tagihan nonbulanan
  const [newCatName, setNewCatName] = useState('');
  const [newCatCode, setNewCatCode] = useState('');
  const [newCatAmount, setNewCatAmount] = useState('');
  const [newCatCreatedDate, setNewCatCreatedDate] = useState(todayISO);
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
  const [catWarnField, setCatWarnField] = useState<'' | 'name' | 'code' | 'defaultAmount' | 'createdDate' | 'autoPublishDate' | 'dueDate'>('');
  const catNameRef = useRef<HTMLInputElement>(null);
  const catCodeRef = useRef<HTMLInputElement>(null);
  const catAmountRef = useRef<HTMLInputElement>(null);

  // Formulir Aktivasi Otomatisasi dari tombol ON/OFF — Katalog Nonbulanan
  const [catAutoSetupTarget, setCatAutoSetupTarget] = useState<BillCatalogItem | null>(null);
  const [catSetupCreatedDate, setCatSetupCreatedDate] = useState(todayISO);
  const [catSetupPublishDate, setCatSetupPublishDate] = useState(todayISO);
  const [catSetupDueDate, setCatSetupDueDate] = useState(todayISO);
  const [catSetupTargetAll, setCatSetupTargetAll] = useState(true);
  const [catSetupClasses, setCatSetupClasses] = useState<string[]>([]);
  const [catSetupRooms, setCatSetupRooms] = useState<string[]>([]);
  const [catSetupChecked, setCatSetupChecked] = useState(false);
  const [catSetupError, setCatSetupError] = useState('');
  const [pendingCatAutoSave, setPendingCatAutoSave] = useState<BillCatalogItem | null>(null);
  const [catAutoFinalChecked, setCatAutoFinalChecked] = useState(false);

  // Form terbitkan tagihan nonbulanan
  const [catId, setCatId] = useState(state.catalog.find((c) => c.isActive)?.id ?? state.catalog[0]?.id ?? '');
  const [assignTitle, setAssignTitle] = useState('');
  const [assignAmount, setAssignAmount] = useState('');
  const [assignDue, setAssignDue] = useState(todayISO);
  const [assignError, setAssignError] = useState('');
  const [targetAll, setTargetAll] = useState(true);
  const [selClasses, setSelClasses] = useState<string[]>([]);
  const [selRooms, setSelRooms] = useState<string[]>([]);
  const [pendingAssignNonMonthly, setPendingAssignNonMonthly] = useState<{
    cat: BillCatalogItem;
    finalTitle: string;
    dueDate: string;
    targetAll: boolean;
    targetClassIds: string[];
    targetRoomIds: string[];
    toCreateCount: number;
    skippedCount: number;
  } | null>(null);
  const [assignFinalChecked, setAssignFinalChecked] = useState(false);

  // Filter daftar tagihan nonbulanan
  const [nbListSearch, setNbListSearch] = useState('');
  const [nbListStatus, setNbListStatus] = useState<'all' | 'aktif' | 'terkunci' | 'arsip'>('all');

  // Form perubahan nominal (legacy state kept minimal for compatibility)
  const [ruleId, setRuleId] = useState(state.monthlyRules[0]?.id ?? '');
  const [newAmt, setNewAmt] = useState('300000');
  const [effFrom, setEffFrom] = useState(currentMonth);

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

  useEffect(() => {
    const activeRules = state.monthlyRules.filter((r) => r.isActive);
    if (!pubRuleId || !activeRules.some((r) => r.id === pubRuleId)) {
      const next = activeRules[0];
      setPubRuleId(next?.id ?? '');
      if (next) {
        setPubTargetAll(next.targetAll);
        setPubSelClasses(next.targetClassIds);
        setPubSelRooms(next.targetRoomIds);
        const pd = String(Math.min(28, Math.max(1, next.dueDay))).padStart(2, '0');
        setPubDueDate(`${pubMonth}-${pd}`);
      }
    }
  }, [state.monthlyRules, pubRuleId, pubMonth]);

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
      const stInfo = getBillDisplayStatus(b, todayISO);
      if (billStatusFilter === 'tunggakan' && stInfo.key !== 'tunggakan') return false;
      if (billStatusFilter === 'dibebaskan' && !stInfo.isWaived) return false;
      if (billStatusFilter === 'belum_lunas' && stInfo.key !== 'belum_lunas' && stInfo.key !== 'dipotong_sebagian') return false;
      if (billStatusFilter === 'sebagian' && stInfo.key !== 'sebagian') return false;
      if (billStatusFilter === 'lunas' && stInfo.key !== 'lunas') return false;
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
  }, [state.bills, billSearch, billKindFilter, billStatusFilter, studentMap, lockedMonthlyRuleIds, lockedCatalogIds, todayISO]);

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

  const selectedPubRule = useMemo(
    () => state.monthlyRules.find((r) => r.id === pubRuleId && r.isActive) ?? null,
    [state.monthlyRules, pubRuleId]
  );

  const pubTargetStats = useMemo(() => {
    if (!selectedPubRule || !pubMonth) {
      return {totalMatched: 0, toCreateCount: 0, toUpgradeCount: 0, skippedCount: 0};
    }
    const matched = state.students.filter((s) =>
      matchesStudentTarget(pubTargetAll, pubSelClasses, pubSelRooms, s)
    );
    const existingByStudent = new Map<string, Bill>();
    for (const b of state.bills) {
      if (b.monthlyRuleId === selectedPubRule.id && b.periodMonth === pubMonth && b.status !== 'batal') {
        existingByStudent.set(b.studentId, b);
      }
    }
    let toCreate = 0;
    let toUpgrade = 0;
    let skipped = 0;
    for (const s of matched) {
      const existing = existingByStudent.get(s.id);
      if (!existing) toCreate += 1;
      else if (existing.isEstimate === true || /\(estimasi\)/i.test(existing.title)) toUpgrade += 1;
      else skipped += 1;
    }
    return {
      totalMatched: matched.length,
      toCreateCount: toCreate,
      toUpgradeCount: toUpgrade,
      skippedCount: skipped,
    };
  }, [state.students, state.bills, selectedPubRule, pubMonth, pubTargetAll, pubSelClasses, pubSelRooms]);

  const ruleSetupFirstAutoPreview = useMemo(() => {
    if (!ruleAutoSetupTarget) return null;
    const autoDay = Number(ruleSetupDay) || 0;
    if (autoDay < 1 || autoDay > 28 || autoDay >= ruleAutoSetupTarget.dueDay) return null;
    return computeFirstAutoPublishDate({
      startDate: ruleSetupCreatedDate || ruleAutoSetupTarget.startDate,
      dueDay: ruleAutoSetupTarget.dueDay,
      autoPublishDay: autoDay,
    });
  }, [ruleAutoSetupTarget, ruleSetupCreatedDate, ruleSetupDay]);

  const previewTargetCount = previewTargetStats.toCreateCount;

  const mPreviewTargetCount = useMemo(() => {
    return state.students.filter((s) =>
      matchesStudentTarget(mTargetAll, mSelClasses, mSelRooms, s)
    ).length;
  }, [state.students, mTargetAll, mSelClasses, mSelRooms]);

  const nominalPreview = useMemo(() => {
    const rule = state.monthlyRules.find((r) => r.id === ruleId);
    return {count: 0, excessToDeposit: 0, oldAmount: rule?.amount ?? 0};
  }, [state.monthlyRules, ruleId]);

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
    if (!mCode.trim()) {
      const msg = 'Kode tagihan bulanan wajib diisi terlebih dahulu.';
      setMError(msg);
      setMWarnField('code');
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
    const codeFinal = mCode.trim().toUpperCase();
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
      createdDate: mStartDate || todayISO,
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

    setMonthlyConfirmChecked(false);
    setPendingMonthlyRule(newRule);
  };

  const finalizePublishMonthlyForm = () => {
    if (!pendingPublishMonthly) return;
    const {rule, periodMonth, customTitle, dueDate, targetAll: tAll, targetClassIds, targetRoomIds} =
      pendingPublishMonthly;
    const eligible = state.students.filter((s) =>
      matchesStudentTarget(tAll, targetClassIds, targetRoomIds, s)
    );
    const existingByStudent = new Map<string, Bill>();
    for (const b of state.bills) {
      if (b.monthlyRuleId === rule.id && b.periodMonth === periodMonth && b.status !== 'batal') {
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

    const effAmount = getEffectiveMonthlyAmountForMonth(rule, periodMonth);
    const finalTitle = customTitle.trim() || rule.name;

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
          title: finalTitle,
          periodMonth,
          baseAmount: effAmount,
          latestAmount: effAmount,
          concessionAmount: disc,
          paidAmount: 0,
          createdDate: todayISO,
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
            summary: `Menerbitkan ${createdBills.length} tagihan baru dan mengesahkan ${toUpgradeIds.size} estimasi "${finalTitle}" periode ${periodMonth}`,
            createdAt: new Date().toISOString(),
          },
          ...prev.auditLogs,
        ],
      };
    }, `${toCreate.length} tagihan baru diterbitkan${toUpgradeIds.size > 0 ? ` & ${toUpgradeIds.size} estimasi disahkan` : ''} untuk ${finalTitle} periode ${periodMonth}.`);

    setPendingPublishMonthly(null);
    setPubFinalChecked(false);
    setPubTitle('');
    setMonthlyPublishOpen(false);
  };

  const submitMonthlyPublishForm = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;
    setPubError('');
    if (!selectedPubRule) {
      setPubError('Pilih jenis tagihan bulanan yang aktif terlebih dahulu.');
      return;
    }
    if (!pubMonth) {
      setPubError('Pilih periode bulan penerbitan terlebih dahulu.');
      return;
    }
    const publishCheck = canPublishMonthlyRule({
      ruleName: selectedPubRule.name,
      startDate: selectedPubRule.startDate,
      isActive: selectedPubRule.isActive,
      todayISO,
    });
    if (!publishCheck.allowed) {
      setPubError(publishCheck.message ?? 'Tagihan belum bisa diterbitkan saat ini.');
      return;
    }
    if (!pubDueDate) {
      setPubError('Tanggal jatuh tempo wajib diisi.');
      return;
    }
    if (!pubTargetAll && pubSelClasses.length === 0 && pubSelRooms.length === 0) {
      setPubError('Pilih minimal satu Kelas atau Kamar, atau centang "Targetkan seluruh santri aktif".');
      return;
    }
    if (pubTargetStats.toCreateCount === 0 && pubTargetStats.toUpgradeCount === 0) {
      setPubError(
        pubTargetStats.totalMatched === 0
          ? 'Belum ada santri aktif yang sesuai sasaran yang dipilih.'
          : `Semua ${pubTargetStats.totalMatched} santri sasaran sudah memiliki tagihan aktif "${selectedPubRule.name}" periode ${pubMonth}.`
      );
      return;
    }
    setPubFinalChecked(false);
    setPendingPublishMonthly({
      rule: selectedPubRule,
      periodMonth: pubMonth,
      customTitle: pubTitle,
      dueDate: pubDueDate,
      targetAll: pubTargetAll,
      targetClassIds: pubTargetAll ? [] : pubSelClasses,
      targetRoomIds: pubTargetAll ? [] : pubSelRooms,
      toCreateCount: pubTargetStats.toCreateCount,
      toUpgradeCount: pubTargetStats.toUpgradeCount,
      skippedCount: pubTargetStats.skippedCount,
      isEarly: isManualPublishBeforeAutoDay(selectedPubRule, pubMonth, getTodayWIBISO()),
    });
  };

  const toggleRuleActive = (rule: MonthlyBillingRule) => {
    if (!isAdmin) return;
    if (rule.isActive && isMonthlyRuleAutoLocked(rule, getTodayWIBISO())) {
      notify(
        `Aturan "${rule.name}" terkunci otomatisasi hingga akhir ${formatIndonesianMonth(rule.autoPublishUntilMonth ?? currentMonth)} dan tidak dapat dinonaktifkan atau diubah nominalnya. Gunakan menu Keringanan jika diperlukan penyesuaian.`,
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

  const finalizeRuleAutoPublish = () => {
    if (!isAdmin || !pendingRuleAutoSave) return;
    const updatedRule = pendingRuleAutoSave;
    onUpdate(
      (prev) => ({
        ...prev,
        monthlyRules: prev.monthlyRules.map((r) => (r.id === updatedRule.id ? updatedRule : r)),
        bills: prev.bills.map((b) => {
          if (
            b.category === 'bulanan' &&
            b.monthlyRuleId === updatedRule.id &&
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
            summary: `Mengaktifkan terbit otomatis "${updatedRule.name}" tiap tanggal ${updatedRule.autoPublishDay} s.d. ${updatedRule.autoPublishUntilMonth}`,
            createdAt: new Date().toISOString(),
          },
          ...prev.auditLogs,
        ],
      }),
      `Otomatisasi "${updatedRule.name}" aktif setiap tanggal ${updatedRule.autoPublishDay} s.d. ${formatIndonesianMonth(updatedRule.autoPublishUntilMonth ?? '')}.`
    );
    setPendingRuleAutoSave(null);
    setRuleAutoFinalChecked(false);
    setRuleAutoSetupTarget(null);
    setRuleSetupChecked(false);
  };

  const saveRuleAutoPublish = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin || !ruleAutoSetupTarget) return;
    setRuleSetupError('');
    const check = validateMonthlyAutoSetupForm({
      autoCreatedDate: ruleSetupCreatedDate,
      ruleCreatedDate: ruleAutoSetupTarget.createdDate,
      ruleStartDate: ruleAutoSetupTarget.startDate,
      dueDay: ruleAutoSetupTarget.dueDay,
      autoPublishDay: ruleSetupDay,
      autoPublishUntilMonth: ruleSetupUntil,
      confirmed: ruleSetupChecked,
    });
    if (!check.valid) {
      setRuleSetupError(check.message ?? 'Pengaturan otomatisasi belum sesuai aturan.');
      return;
    }
    if (!ruleSetupTargetAll && ruleSetupClasses.length === 0 && ruleSetupRooms.length === 0) {
      setRuleSetupError('Pilih minimal satu Kelas atau Kamar, atau centang "Targetkan seluruh santri aktif".');
      return;
    }
    const autoCheck = validateMonthlyAutoPublishConfig({
      startDate: ruleSetupCreatedDate,
      dueDay: ruleAutoSetupTarget.dueDay,
      autoPublish: true,
      autoPublishDay: Number(ruleSetupDay),
      autoPublishUntilMonth: ruleSetupUntil,
    });
    if (!autoCheck.valid) {
      setRuleSetupError(autoCheck.message ?? 'Pengaturan otomatisasi belum sesuai aturan.');
      return;
    }
    setRuleAutoFinalChecked(false);
    setPendingRuleAutoSave({
      ...ruleAutoSetupTarget,
      autoPublish: true,
      autoPublishDay: Number(ruleSetupDay),
      autoPublishUntilMonth: ruleSetupUntil,
      targetAll: ruleSetupTargetAll,
      targetClassIds: ruleSetupTargetAll ? [] : ruleSetupClasses,
      targetRoomIds: ruleSetupTargetAll ? [] : ruleSetupRooms,
    });
  };

  const finalizeCatalogAutoPublish = () => {
    if (!isAdmin || !pendingCatAutoSave) return;
    const updatedCat = pendingCatAutoSave;
    onUpdate(
      (prev) => ({
        ...prev,
        catalog: prev.catalog.map((c) => (c.id === updatedCat.id ? updatedCat : c)),
        auditLogs: [
          {
            id: makeId('au'),
            actorName: user.fullName,
            actorRole: user.role,
            action: 'AKTIFKAN_OTOMATISASI_NONBULANAN',
            entityTable: 'bill_catalog',
            summary: `Mengaktifkan terbit otomatis katalog "${updatedCat.name}" tanggal ${updatedCat.autoPublishDate}`,
            createdAt: new Date().toISOString(),
          },
          ...prev.auditLogs,
        ],
      }),
      `Otomatisasi katalog "${updatedCat.name}" berhasil dijadwalkan untuk tanggal ${updatedCat.autoPublishDate}.`
    );
    setPendingCatAutoSave(null);
    setCatAutoFinalChecked(false);
    setCatAutoSetupTarget(null);
    setCatSetupChecked(false);
  };

  const saveCatalogAutoPublish = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin || !catAutoSetupTarget) return;
    setCatSetupError('');
    const check = validateCatalogAutoSetupForm({
      autoCreatedDate: catSetupCreatedDate,
      catalogCreatedDate: catAutoSetupTarget.createdDate,
      autoPublishDate: catSetupPublishDate,
      dueDate: catSetupDueDate,
      targetAll: catSetupTargetAll,
      classCount: catSetupClasses.length,
      roomCount: catSetupRooms.length,
      confirmed: catSetupChecked,
    });
    if (!check.valid) {
      setCatSetupError(check.message ?? 'Pengaturan otomatisasi katalog belum sesuai aturan.');
      return;
    }
    setCatAutoFinalChecked(false);
    setPendingCatAutoSave({
      ...catAutoSetupTarget,
      autoPublish: true,
      autoPublishDate: catSetupPublishDate,
      dueDate: catSetupDueDate,
      targetAll: catSetupTargetAll,
      targetClassIds: catSetupTargetAll ? [] : catSetupClasses,
      targetRoomIds: catSetupTargetAll ? [] : catSetupRooms,
    });
  };

  const toggleCatalogActive = (cat: BillCatalogItem) => {
    if (!isAdmin) return;
    if (cat.isActive && isCatalogAutoLocked(cat, getTodayWIBISO())) {
      notify(
        `Katalog "${cat.name}" terkunci karena jadwal otomatis ${cat.autoPublishDate} belum selesai. Nominal dan status tidak dapat diubah; gunakan menu Keringanan bila diperlukan.`,
        'info'
      );
      return;
    }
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
      createdDate: newCatCreatedDate,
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
      createdDate: newCatCreatedDate,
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
      createdDate: newCatCreatedDate,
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
    setManualError('');
    setManualWarnField('');
    const check = validateManualBillForm({
      studentId: manualStudentId,
      title: manualTitle,
      amount: manualAmount,
      createdDate: manualCreatedDate,
      dueDate: manualDue,
    });
    if (!check.valid) {
      const msg = check.message ?? 'Lengkapi seluruh kolom wajib tagihan satuan.';
      setManualError(msg);
      setManualWarnField(check.field ?? '');
      notify(msg, 'error');
      return;
    }
    const amt = Number(manualAmount) || 0;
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
      createdDate: manualCreatedDate,
      dueDate: manualDue,
      notes: manualNotes.trim() || undefined,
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
          summary: `Membuat tagihan satuan "${newBill.title}" (${formatIDR(amt)}) untuk ${st?.fullName ?? 'santri'}`,
          createdAt: new Date().toISOString(),
        },
        ...prev.auditLogs,
      ],
    }), `Tagihan satuan "${newBill.title}" otomatis diterbitkan.`);
    setManualTitle('');
    setManualNotes('');
    setManualError('');
    setManualWarnField('');
    setManualOpen(false);
  };

  const finalizeAssignNonMonthly = () => {
    if (!pendingAssignNonMonthly) return;
    const {cat, finalTitle, dueDate, targetAll: tAll, targetClassIds, targetRoomIds} =
      pendingAssignNonMonthly;
    const amt = Math.max(0, cat.defaultAmount);
    const matched = state.students.filter((s) =>
      matchesStudentTarget(tAll, targetClassIds, targetRoomIds, s)
    );
    const existingSet = new Set(
      state.bills
        .filter((b) => b.catalogId === cat.id && b.status !== 'batal')
        .map((b) => b.studentId)
    );
    const targets = matched.filter((s) => !existingSet.has(s.id));
    const skippedCount = matched.length - targets.length;

    onUpdate((prev) => {
      const newBills: Bill[] = targets.map((s) => ({
        id: makeId('bl'),
        studentId: s.id,
        academicYearId: prev.activeYearId,
        category: 'nonbulanan',
        catalogId: cat.id,
        title: finalTitle,
        baseAmount: amt,
        latestAmount: amt,
        concessionAmount: 0,
        paidAmount: 0,
        createdDate: todayISO,
        dueDate,
        status: 'belum_lunas',
      }));
      return {
        ...prev,
        catalog: prev.catalog.map((c) =>
          c.id === cat.id
            ? {
                ...c,
                dueDate,
                targetAll: tAll,
                targetClassIds: tAll ? [] : targetClassIds,
                targetRoomIds: tAll ? [] : targetRoomIds,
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
    setPendingAssignNonMonthly(null);
    setAssignFinalChecked(false);
    setAssignTitle('');
    setAssignError('');
    setAssignFormOpen(false);
  };

  const assignNonMonthly = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;
    setAssignError('');
    if (!catId) {
      setAssignError('Pilih katalog tagihan terlebih dahulu.');
      return;
    }
    const cat = state.catalog.find((c) => c.id === catId);
    if (!cat || !cat.isActive) {
      setAssignError('Katalog yang dipilih sedang nonaktif (diarsipkan). Aktifkan kembali atau pilih katalog lain.');
      return;
    }
    const amt = Math.max(0, cat.defaultAmount);
    if (amt <= 0) {
      setAssignError('Nominal katalog harus lebih dari Rp 0.');
      return;
    }
    const dueCheck = validateNonMonthlyPublishDueDate({
      dueDate: assignDue,
      catalogCreatedDate: cat.createdDate,
    });
    if (!dueCheck.valid) {
      setAssignError(dueCheck.message ?? 'Tanggal jatuh tempo tidak valid.');
      notify(dueCheck.message ?? 'Tanggal jatuh tempo tidak valid.', 'error');
      return;
    }
    const matched = state.students.filter((s) =>
      matchesStudentTarget(targetAll, selClasses, selRooms, s)
    );
    if (matched.length === 0) {
      setAssignError('Belum ada santri aktif yang sesuai sasaran yang dipilih. Periksa pilihan kelas atau kamar.');
      return;
    }
    const existingSet = new Set(
      state.bills
        .filter((b) => b.catalogId === catId && b.status !== 'batal')
        .map((b) => b.studentId)
    );
    const targets = matched.filter((s) => !existingSet.has(s.id));
    const skippedCount = matched.length - targets.length;
    if (targets.length === 0) {
      setAssignError(
        `Semua ${matched.length} santri sasaran sudah memiliki tagihan aktif "${cat.name}". Tidak ada tagihan ganda yang dibuat.`
      );
      return;
    }

    setAssignFinalChecked(false);
    setPendingAssignNonMonthly({
      cat,
      finalTitle: assignTitle.trim() || cat.name,
      dueDate: assignDue,
      targetAll,
      targetClassIds: targetAll ? [] : selClasses,
      targetRoomIds: targetAll ? [] : selRooms,
      toCreateCount: targets.length,
      skippedCount,
    });
  };

  const handleSubmitMonthlyNominal = (payload: MonthlyNominalSubmitPayload): boolean => {
    if (!isAdmin) return false;
    const {
      rule,
      newAmount,
      changeDate,
      effectiveFromMonth,
      notes,
      scheduleAsPending,
      effectiveReferenceLabel,
    } = payload;

    // Aturan mutlak: perubahan nominal HANYA untuk tagihan yang belum diterbitkan / diotomatisasikan.
    // Seluruh tagihan terbit, tunggakan lewat, dan transaksi sah sebelumnya tidak berubah sama sekali.
    onUpdate((prev) => ({
      ...prev,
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
          effectiveFromMonth: scheduleAsPending ? effectiveFromMonth : changeDate.slice(0, 7),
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
          action: 'UBAH_NOMINAL_TAGIHAN',
          entityTable: 'bill_nominal_changes',
          summary: scheduleAsPending
            ? `Menjadwalkan tarif baru ${rule.name} (${formatIDR(rule.amount)} → ${formatIDR(newAmount)}) mulai ${effectiveFromMonth}`
            : `Mengubah nominal aturan ${rule.name} (${formatIDR(rule.amount)} → ${formatIDR(newAmount)}) untuk penerbitan mendatang`,
          createdAt: new Date().toISOString(),
        },
        ...prev.auditLogs,
      ],
    }), scheduleAsPending
      ? `Tarif baru "${rule.name}" (${formatIDR(newAmount)}) dijadwalkan untuk penerbitan mulai ${formatIndonesianMonth(effectiveFromMonth)}. Tagihan berjalan tidak berubah.`
      : `Tarif "${rule.name}" diperbarui menjadi ${formatIDR(newAmount)} khusus untuk penerbitan berikutnya.`);
    return true;
  };

  const handleSubmitCatalogNominal = (payload: CatalogNominalSubmitPayload): boolean => {
    if (!isAdmin) return false;
    const {catalog, newAmount, changeDate, notes, effectiveReferenceLabel} = payload;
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
          effectiveFromMonth: changeDate.slice(0, 7),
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
    if (actionId === 'manual') {
      setManualError('');
      setManualWarnField('');
      setManualCreatedDate(todayISO);
      setManualOpen(true);
    } else if (actionId === 'bulanan') {
      setMError('');
      setMWarnField('');
      setMonthlyFormOpen(true);
    } else if (actionId === 'terbit_bulanan') {
      setPubError('');
      setMonthlyPublishOpen(true);
    } else if (actionId === 'katalog') {
      setCatError('');
      setCatWarnField('');
      setNewCatCreatedDate(todayISO);
      setCatalogFormOpen(true);
    } else if (actionId === 'terbit_nonbulanan') {
      setAssignError('');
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
                {id: 'dibebaskan', label: 'Dibebaskan'},
                {id: 'lunas', label: 'Lunas'},
                {id: 'terkunci', label: `Terkunci (${lockedBillCount})`},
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
            <div className="w-full pt-1 border-t border-[var(--border)]/60 flex flex-wrap items-center justify-between gap-2">
              <SegmentedControl
                ariaLabel="Filter status tagihan"
                size="sm"
                value={billStatusFilter === 'terkunci' || billStatusFilter === 'arsip' ? 'all' : billStatusFilter}
                onChange={(v) => setBillStatusFilter(v)}
                responsiveGrid
                mobileCols={3}
                options={[
                  {id: 'all', label: 'Semua'},
                  {id: 'belum_lunas', label: 'Belum Lunas'},
                  {id: 'sebagian', label: 'Sebagian'},
                  {id: 'tunggakan', label: 'Tunggakan'},
                  {id: 'dibebaskan', label: 'Dibebaskan'},
                  {id: 'lunas', label: 'Lunas'},
                ]}
              />
              <CompactFilterSelect
                ariaLabel="Filter status tambahan"
                value={billStatusFilter === 'terkunci' || billStatusFilter === 'arsip' ? billStatusFilter : 'lainnya'}
                onChange={(v) => {
                  if (v === 'terkunci' || v === 'arsip') setBillStatusFilter(v);
                  else setBillStatusFilter('all');
                }}
                options={[
                  {id: 'lainnya', label: 'Filter Lainnya'},
                  {id: 'terkunci', label: `Terkunci (${lockedBillCount})`},
                  {id: 'arsip', label: `Arsip (${archivedBillCount})`},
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
                    const stInfo = getBillDisplayStatus(b, todayISO);
                    const stillEst = isBillEstimateStatus(b, state.monthlyRules);
                    const displayTitle = formatDisplayBillTitle(b.title, stillEst);
                    const initials = (st?.fullName ?? '?')
                      .split(/\s+/)
                      .slice(0, 2)
                      .map((p) => p[0] ?? '')
                      .join('')
                      .toUpperCase();
                    const avatarClass =
                      stInfo.isWaived
                        ? 'bg-[var(--accent-plum-soft)] text-[var(--accent-plum)] border-[var(--accent-plum)]/25'
                        : stInfo.key === 'lunas'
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
                            highlightLabel: stInfo.isWaived ? 'Status' : 'Sisa Tagihan',
                            highlightValue: stInfo.isWaived ? 'Dibebaskan' : formatIDR(rem),
                            highlightTone: stInfo.isWaived ? 'plum' : rem === 0 ? 'mint' : overdue ? 'danger' : 'amber',
                            badge: stillEst ? 'Estimasi' : stInfo.isPartiallyDiscounted && stInfo.key !== 'dipotong_sebagian' ? `${stInfo.label} · Dipotong Sebagian` : stInfo.label,
                            badgeTone: stInfo.isWaived || stInfo.key === 'dipotong_sebagian' ? 'plum' : stInfo.key === 'lunas' ? 'mint' : overdue ? 'danger' : 'amber',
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
                            <BillStatusBadge bill={b} todayISO={todayISO} compact />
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
                      const stInfo = getBillDisplayStatus(b, todayISO);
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
                              highlightLabel: stInfo.isWaived ? 'Status' : 'Sisa Tagihan',
                              highlightValue: stInfo.isWaived ? 'Dibebaskan' : formatIDR(rem),
                              highlightTone: stInfo.isWaived ? 'plum' : rem === 0 ? 'mint' : isBillOverdue(b) ? 'danger' : 'amber',
                              badge: stillEst ? 'Estimasi' : stInfo.isPartiallyDiscounted && stInfo.key !== 'dipotong_sebagian' ? `${stInfo.label} · Dipotong Sebagian` : stInfo.label,
                              badgeTone: stInfo.isWaived || stInfo.key === 'dipotong_sebagian' ? 'plum' : stInfo.key === 'lunas' ? 'mint' : isBillOverdue(b) ? 'danger' : 'amber',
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
                          <td className="py-3 px-4">
                            <BillStatusBadge bill={b} todayISO={todayISO} />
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
                                  `Otomatisasi "${r.name}" terkunci hingga akhir ${formatIndonesianMonth(r.autoPublishUntilMonth ?? currentMonth)}. Nominal tidak dapat diubah selama masa otomatisasi; gunakan menu Keringanan jika diperlukan penyesuaian.`,
                                  'info'
                                );
                                return;
                              }
                              setRuleAutoSetupTarget(r);
                              setRuleSetupCreatedDate(
                                r.createdDate && r.createdDate > todayISO ? r.createdDate : todayISO
                              );
                              setRuleSetupDay(String(Math.min(Math.max(1, r.dueDay - 1), 1)));
                              setRuleSetupUntil(addMonthsToYM(currentMonth, 6));
                              setRuleSetupTargetAll(r.targetAll);
                              setRuleSetupClasses(r.targetClassIds);
                              setRuleSetupRooms(r.targetRoomIds);
                              setRuleSetupError('');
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
                            <span className="inline-flex items-center gap-1 rounded-xl border border-[var(--accent-mint)]/35 bg-[var(--accent-mint)]/10 px-3 py-1.5 text-[11px] font-semibold text-[var(--accent-mint)]">
                              <Lock className="h-3.5 w-3.5" /> Nominal Terkunci
                            </span>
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
                      {isAdmin && cat.isActive && (
                        <div className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface-solid)]/60 px-3 py-2">
                          <div className="min-w-0 text-[11px]">
                            <span className="font-semibold text-[var(--text-primary)]">
                              Terbit otomatis (01:00 WIB)
                            </span>
                            {cat.autoPublish && cat.autoPublishDate ? (
                              <p className="text-[var(--accent-mint)] font-medium">
                                Terbit {formatIndonesianDateShort(cat.autoPublishDate)}
                              </p>
                            ) : (
                              <p className="text-[var(--text-muted)]">Saat ini manual</p>
                            )}
                          </div>
                          <button
                            type="button"
                            role="switch"
                            aria-checked={Boolean(cat.autoPublish)}
                            aria-label={`Otomatisasi ${cat.name}`}
                            onClick={() => {
                              if (isCatLocked) {
                                notify(
                                  `Otomatisasi "${cat.name}" terkunci untuk jadwal ${cat.autoPublishDate}. Nominal tidak dapat diubah; gunakan menu Keringanan bila diperlukan.`,
                                  'info'
                                );
                                return;
                              }
                              const minCreated = cat.createdDate && cat.createdDate > todayISO ? cat.createdDate : todayISO;
                              setCatAutoSetupTarget(cat);
                              setCatSetupCreatedDate(minCreated);
                              setCatSetupPublishDate(minCreated);
                              setCatSetupDueDate(minCreated);
                              setCatSetupTargetAll(cat.targetAll ?? true);
                              setCatSetupClasses(cat.targetClassIds ?? []);
                              setCatSetupRooms(cat.targetRoomIds ?? []);
                              setCatSetupError('');
                              setCatSetupChecked(false);
                            }}
                            className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors cursor-pointer ${
                              cat.autoPublish
                                ? 'border-[var(--accent-mint)] bg-[var(--accent-mint)]'
                                : 'border-[var(--border-strong)] bg-[var(--surface-muted)]'
                            }`}
                          >
                            <span
                              className={`inline-block h-4 w-4 rounded-full bg-white shadow-sm transition-transform ${
                                cat.autoPublish ? 'translate-x-5' : 'translate-x-1'
                              }`}
                            />
                          </button>
                        </div>
                      )}
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--border)]">
                        <button
                          type="button"
                          onClick={openCatDetail}
                          className="inline-flex items-center gap-1 rounded-xl border border-[var(--border)] bg-[var(--surface-solid)] px-3 py-1.5 text-[11px] font-medium text-[var(--text-primary)] hover:border-[var(--border-strong)] cursor-pointer"
                        >
                          <Eye className="h-3.5 w-3.5" /> Detail
                        </button>
                        {isAdmin && isCatLocked ? (
                          <span className="inline-flex items-center gap-1 rounded-xl border border-[var(--accent-mint)]/35 bg-[var(--accent-mint)]/10 px-3 py-1.5 text-[11px] font-semibold text-[var(--accent-mint)]">
                            <Lock className="h-3.5 w-3.5" /> Nominal Terkunci
                          </span>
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
        subtitle="Otomatis terbit sebagai tagihan resmi & berubah menjadi tunggakan bila melewati jatuh tempo"
        maxWidthClass="max-w-2xl"
      >
        <form onSubmit={createManualBill} noValidate className="space-y-4 text-xs">
          {manualError && (
            <div role="alert" className="rounded-xl bg-[var(--accent-danger-soft)] px-3.5 py-2.5 text-xs font-medium text-[var(--accent-danger)] flex items-start gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{manualError}</span>
            </div>
          )}
          <div className="space-y-2">
            <span className="text-xs font-medium text-[var(--text-secondary)]">Pilih Santri Aktif *</span>
            <StudentSearchSelector
              state={state}
              selectedId={manualStudentId}
              onSelect={(id) => {
                setManualStudentId(id);
                if (manualWarnField === 'student') setManualWarnField('');
              }}
              onViewDetail={(s) => setManualDetailStudent(s)}
              activeOnly
              maxHeightClass="max-h-52"
              emptyLabel="Tidak ada santri aktif yang sesuai pencarian."
            />
          </div>

          {manualStudentId && studentMap.get(manualStudentId) && (() => {
            const picked = studentMap.get(manualStudentId)!;
            const unpaidCnt = state.bills.filter((b) => b.studentId === picked.id && getBillRemaining(b) > 0).length;
            return (
              <div className="space-y-1.5">
                <span className="text-xs font-medium text-[var(--text-secondary)]">Santri yang Terpilih *</span>
                <button
                  type="button"
                  onClick={() => setManualDetailStudent(picked)}
                  className="w-full rounded-2xl border border-[var(--accent-primary)]/45 bg-[var(--accent-primary-soft)]/50 p-3 text-left transition-colors hover:border-[var(--accent-primary)] cursor-pointer flex items-center gap-3"
                >
                  {picked.photoUrl ? (
                    <img
                      src={picked.photoUrl}
                      alt={picked.fullName}
                      className="h-10 w-10 shrink-0 rounded-xl object-cover border border-[var(--border)]"
                    />
                  ) : (
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-plum-soft)] font-display text-xs font-bold text-[var(--accent-plum)]">
                      {picked.fullName.split(' ').slice(0, 2).map((w) => w[0]).join('')}
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-bold text-[var(--text-primary)] truncate">{picked.fullName}</div>
                    <div className="font-mono text-[10.5px] text-[var(--text-muted)] truncate">
                      {picked.nis} · {classMap.get(picked.classId) ?? '-'}
                    </div>
                    <div className="flex flex-wrap items-center gap-x-1.5 font-mono text-[10.5px] text-[var(--text-secondary)] mt-0.5">
                      <span>Deposit {formatIDR(picked.depositBalance)}</span>
                      {unpaidCnt > 0 && (
                        <span className="text-[var(--accent-primary)] font-semibold">· {unpaidCnt} belum lunas</span>
                      )}
                    </div>
                  </div>
                  <span className="text-[10px] font-semibold text-[var(--accent-primary)] shrink-0">Klik detail</span>
                </button>
              </div>
            );
          })()}

          <Field label="Nama Tagihan *">
            <input
              value={manualTitle}
              onChange={(e) => {
                setManualTitle(e.target.value);
                if (manualWarnField === 'title') setManualWarnField('');
              }}
              placeholder="Contoh: Denda Kehilangan Kitab / Seragam Khusus"
              className={`input-pill ${manualWarnField === 'title' ? 'warning-highlight' : ''}`}
            />
          </Field>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Field label="Nominal (IDR) *">
              <input
                type="number"
                min={1}
                value={manualAmount}
                onChange={(e) => {
                  setManualAmount(e.target.value);
                  if (manualWarnField === 'amount') setManualWarnField('');
                }}
                placeholder="Contoh: 150000"
                className={`input-pill font-mono ${manualWarnField === 'amount' ? 'warning-highlight' : ''}`}
              />
            </Field>
            <Field label="Tanggal Pembuatan *">
              <input
                type="date"
                value={manualCreatedDate}
                onChange={(e) => {
                  setManualCreatedDate(e.target.value);
                  if (manualWarnField === 'createdDate') setManualWarnField('');
                }}
                className={`input-pill font-mono ${manualWarnField === 'createdDate' ? 'warning-highlight' : ''}`}
              />
            </Field>
            <Field label="Jatuh Tempo *">
              <input
                type="date"
                min={manualCreatedDate || undefined}
                value={manualDue}
                onChange={(e) => {
                  setManualDue(e.target.value);
                  if (manualWarnField === 'dueDate') setManualWarnField('');
                }}
                className={`input-pill font-mono ${manualWarnField === 'dueDate' ? 'warning-highlight' : ''}`}
              />
            </Field>
          </div>
          <Field label="Catatan (Opsional)">
            <textarea
              rows={2}
              value={manualNotes}
              onChange={(e) => setManualNotes(e.target.value)}
              placeholder="Contoh: Penggantian buku kitab Fiqih yang rusak saat ujian semester."
              className="w-full rounded-2xl border border-[var(--border)] bg-[var(--surface-muted)] p-3 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-primary)]"
            />
          </Field>
          <div className="rounded-xl border border-[var(--accent-amber)]/35 bg-[var(--accent-amber)]/10 p-3 text-[11px] leading-relaxed text-[var(--text-primary)] flex items-start gap-2">
            <Info className="h-4 w-4 shrink-0 text-[var(--accent-amber)] mt-0.5" />
            <span>
              Tagihan satuan otomatis terbit dan <strong>tidak dapat dibatalkan atau diubah nominalnya</strong>. Jika terjadi kesalahan input atau penyesuaian nominal, gunakan menu <strong>Keringanan</strong> (jenis <em>Kesalahan Input / Pembuatan Tagihan</em>).
            </span>
          </div>
          <div className="pt-2 flex justify-end gap-2">
            <MagneticButton type="button" variant="ghost" onClick={() => setManualOpen(false)}>Batal</MagneticButton>
            <MagneticButton type="submit" variant="primary" disabled={!manualStudentId}>
              Simpan & Terbitkan Tagihan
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
                    <strong>Ketentuan Otomatisasi:</strong> Nominal & aturan <strong>terkunci penuh</strong> hingga akhir bulan otomatisasi terakhir dan <strong>tidak dapat diubah nominalnya</strong> (tidak berlaku koreksi darurat). Tagihan yang terbit bersifat <strong>resmi &amp; wajib dibayar</strong> oleh seluruh santri aktif serta santri baru yang mendaftar setelah tanggal aktif. Bila terjadi kesalahan nominal, gunakan menu <strong>Keringanan Satuan / Massal</strong>.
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
      {/* Formulir Aktivasi Otomatisasi Aturan Bulanan (dari tombol ON/OFF) */}
      <BottomSheet
        open={Boolean(ruleAutoSetupTarget)}
        onClose={() => {
          setRuleAutoSetupTarget(null);
          setRuleSetupChecked(false);
          setRuleSetupError('');
        }}
        title={ruleAutoSetupTarget ? `Formulir Otomatisasi ${ruleAutoSetupTarget.name}` : 'Formulir Otomatisasi'}
        subtitle="Atur jadwal penerbitan otomatis bulanan dan sasaran santri secara teliti sebelum dikunci."
        maxWidthClass="max-w-2xl"
      >
        {ruleAutoSetupTarget && (
          <form onSubmit={saveRuleAutoPublish} noValidate className="space-y-4 text-xs">
            <p className="text-[11.5px] text-[var(--text-muted)] leading-relaxed">
              Setelah diaktifkan, sistem akan menerbitkan tagihan resmi setiap bulan secara otomatis pada pukul <strong>01:00 WIB</strong> untuk seluruh santri sasaran aktif maupun santri baru yang mendaftar setelah tanggal aktif.
            </p>
            {ruleSetupError && (
              <div role="alert" className="rounded-xl bg-[var(--accent-danger-soft)] px-3.5 py-2.5 text-xs font-medium text-[var(--accent-danger)] flex items-start gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{ruleSetupError}</span>
              </div>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Field label="Tanggal Dibuat Otomatisasi *">
                <input
                  type="date"
                  min={ruleAutoSetupTarget.createdDate || ruleAutoSetupTarget.startDate || undefined}
                  value={ruleSetupCreatedDate}
                  onChange={(e) => setRuleSetupCreatedDate(e.target.value)}
                  className="input-pill font-mono"
                />
              </Field>
              <Field label="Nominal (IDR) · Terkunci">
                <input
                  type="text"
                  readOnly
                  value={formatIDR(ruleAutoSetupTarget.amount)}
                  className="input-pill font-mono opacity-80 cursor-not-allowed"
                />
              </Field>
              <Field label={`Tanggal Terbit (1–${Math.max(1, ruleAutoSetupTarget.dueDay - 1)}) *`}>
                <input
                  type="number"
                  min={1}
                  max={Math.max(1, ruleAutoSetupTarget.dueDay - 1)}
                  value={ruleSetupDay}
                  onChange={(e) => setRuleSetupDay(e.target.value)}
                  className="input-pill font-mono"
                />
              </Field>
              <Field label="Otomatis Sampai Bulan *">
                <input
                  type="month"
                  value={ruleSetupUntil}
                  onChange={(e) => setRuleSetupUntil(e.target.value)}
                  className="input-pill font-mono"
                />
              </Field>
            </div>

            <label className="inline-flex items-center gap-2 text-xs font-medium cursor-pointer">
              <input
                type="checkbox"
                checked={ruleSetupTargetAll}
                onChange={(e) => setRuleSetupTargetAll(e.target.checked)}
              />
              Targetkan seluruh santri aktif
            </label>
            {!ruleSetupTargetAll && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] p-3 space-y-2">
                  <div className="text-[11px] font-semibold">Pilih Kelas</div>
                  <div className="flex flex-wrap gap-1.5">
                    {state.classes.filter((c) => c.isActive).map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => toggleArr(ruleSetupClasses, c.id, setRuleSetupClasses)}
                        className={`rounded-full px-2.5 py-1 text-[11px] cursor-pointer ${
                          ruleSetupClasses.includes(c.id)
                            ? 'bg-[var(--nav-active-bg)] text-[var(--nav-active-text)]'
                            : 'bg-[var(--surface)] border border-[var(--border)] text-[var(--text-secondary)]'
                        }`}
                      >
                        {c.name}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] p-3 space-y-2">
                  <div className="text-[11px] font-semibold">Pilih Kamar</div>
                  <div className="flex flex-wrap gap-1.5">
                    {state.rooms.filter((r) => r.isActive).map((r) => (
                      <button
                        key={r.id}
                        type="button"
                        onClick={() => toggleArr(ruleSetupRooms, r.id, setRuleSetupRooms)}
                        className={`rounded-full px-2.5 py-1 text-[11px] cursor-pointer ${
                          ruleSetupRooms.includes(r.id)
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
            )}

            <div className="rounded-xl border border-[var(--accent-amber)]/40 bg-[var(--accent-amber)]/10 p-3.5 text-[11px] leading-relaxed space-y-1.5 text-[var(--text-primary)]">
              <div className="font-bold">Ketentuan Otomatisasi Penerbitan:</div>
              <p>
                Nominal <strong>{formatIDR(ruleAutoSetupTarget.amount)}</strong> dan status aturan akan <strong>terkunci penuh</strong> hingga akhir bulan otomatisasi terakhir serta <strong>tidak dapat diubah nominalnya</strong> (koreksi hanya melalui menu <strong>Keringanan Satuan / Massal</strong>).
              </p>
              {ruleSetupFirstAutoPreview && (
                <p className="text-[var(--accent-mint)] font-semibold">
                  Pertama kali aktif otomatis: {formatIndonesianDateShort(ruleSetupFirstAutoPreview.date)} (jatuh tempo {formatIndonesianDateShort(ruleSetupFirstAutoPreview.dueDate)}).
                </p>
              )}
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
              <MagneticButton
                type="submit"
                variant="mint"
                disabled={
                  !ruleSetupChecked ||
                  !ruleSetupCreatedDate ||
                  !ruleSetupDay ||
                  !ruleSetupUntil ||
                  (!ruleSetupTargetAll && ruleSetupClasses.length === 0 && ruleSetupRooms.length === 0)
                }
              >
                Lanjut ke Konfirmasi Akhir
              </MagneticButton>
            </div>
          </form>
        )}
      </BottomSheet>

      {/* Konfirmasi Akhir Aktivasi Otomatisasi Bulanan */}
      <BottomSheet
        open={Boolean(pendingRuleAutoSave)}
        onClose={() => {
          setPendingRuleAutoSave(null);
          setRuleAutoFinalChecked(false);
        }}
        title="Konfirmasi Akhir Otomatisasi"
        subtitle="Pengesahan penguncian nominal & kewajiban tagihan"
        maxWidthClass="max-w-lg"
      >
        {pendingRuleAutoSave && (
          <div className="space-y-4 text-xs">
            <div className="rounded-xl border border-[var(--accent-danger)]/35 bg-[var(--accent-danger-soft)]/50 p-3.5 text-[11.5px] leading-relaxed text-[var(--text-primary)]">
              Setelah disahkan, tagihan otomatis <strong>{pendingRuleAutoSave.name}</strong> ({formatIDR(pendingRuleAutoSave.amount)}) <strong>tidak dapat diubah nominalnya</strong> dan sah menjadi kewajiban bayar bagi seluruh santri aktif serta santri yang mendaftar setelah tanggal aktif otomatisasi.
            </div>
            <label className="flex items-start gap-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface-solid)]/60 p-3 cursor-pointer">
              <input
                type="checkbox"
                checked={ruleAutoFinalChecked}
                onChange={(e) => setRuleAutoFinalChecked(e.target.checked)}
                className="mt-0.5"
              />
              <span className="font-medium text-[var(--text-primary)]">
                Saya mengesahkan otomatisasi ini untuk diberlakukan secara resmi.
              </span>
            </label>
            <div className="flex justify-end gap-2">
              <MagneticButton type="button" variant="ghost" onClick={() => setPendingRuleAutoSave(null)}>
                Kembali
              </MagneticButton>
              <MagneticButton type="button" variant="mint" disabled={!ruleAutoFinalChecked} onClick={finalizeRuleAutoPublish}>
                Sahkan &amp; Aktifkan
              </MagneticButton>
            </div>
          </div>
        )}
      </BottomSheet>

      {/* Formulir Aktivasi Otomatisasi Katalog Nonbulanan (dari tombol ON/OFF) */}
      <BottomSheet
        open={Boolean(catAutoSetupTarget)}
        onClose={() => {
          setCatAutoSetupTarget(null);
          setCatSetupChecked(false);
          setCatSetupError('');
        }}
        title={catAutoSetupTarget ? `Formulir Otomatisasi ${catAutoSetupTarget.name}` : 'Formulir Otomatisasi'}
        subtitle="Atur jadwal penerbitan otomatis tagihan nonbulanan dan sasaran santri."
        maxWidthClass="max-w-2xl"
      >
        {catAutoSetupTarget && (
          <form onSubmit={saveCatalogAutoPublish} noValidate className="space-y-4 text-xs">
            <p className="text-[11.5px] text-[var(--text-muted)] leading-relaxed">
              Saat tanggal terbit tiba pukul <strong>01:00 WIB</strong>, sistem menerbitkan tagihan resmi secara otomatis ke seluruh santri sasaran aktif maupun santri baru setelah tanggal terbit.
            </p>
            {catSetupError && (
              <div role="alert" className="rounded-xl bg-[var(--accent-danger-soft)] px-3.5 py-2.5 text-xs font-medium text-[var(--accent-danger)] flex items-start gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{catSetupError}</span>
              </div>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Field label="Tanggal Dibuat Otomatisasi *">
                <input
                  type="date"
                  min={catAutoSetupTarget.createdDate || undefined}
                  value={catSetupCreatedDate}
                  onChange={(e) => setCatSetupCreatedDate(e.target.value)}
                  className="input-pill font-mono"
                />
              </Field>
              <Field label="Nominal (IDR) · Terkunci">
                <input
                  type="text"
                  readOnly
                  value={formatIDR(catAutoSetupTarget.defaultAmount)}
                  className="input-pill font-mono opacity-80 cursor-not-allowed"
                />
              </Field>
              <Field label="Tanggal Terbit Otomatis *">
                <input
                  type="date"
                  min={catSetupCreatedDate || catAutoSetupTarget.createdDate || undefined}
                  value={catSetupPublishDate}
                  onChange={(e) => setCatSetupPublishDate(e.target.value)}
                  className="input-pill font-mono"
                />
              </Field>
              <Field label="Tanggal Jatuh Tempo *">
                <input
                  type="date"
                  min={catSetupPublishDate || catAutoSetupTarget.createdDate || undefined}
                  value={catSetupDueDate}
                  onChange={(e) => setCatSetupDueDate(e.target.value)}
                  className="input-pill font-mono"
                />
              </Field>
            </div>

            <label className="inline-flex items-center gap-2 text-xs font-medium cursor-pointer">
              <input
                type="checkbox"
                checked={catSetupTargetAll}
                onChange={(e) => setCatSetupTargetAll(e.target.checked)}
              />
              Targetkan seluruh santri aktif
            </label>
            {!catSetupTargetAll && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] p-3 space-y-2">
                  <div className="text-[11px] font-semibold">Pilih Kelas</div>
                  <div className="flex flex-wrap gap-1.5">
                    {state.classes.filter((c) => c.isActive).map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => toggleArr(catSetupClasses, c.id, setCatSetupClasses)}
                        className={`rounded-full px-2.5 py-1 text-[11px] cursor-pointer ${
                          catSetupClasses.includes(c.id)
                            ? 'bg-[var(--nav-active-bg)] text-[var(--nav-active-text)]'
                            : 'bg-[var(--surface)] border border-[var(--border)] text-[var(--text-secondary)]'
                        }`}
                      >
                        {c.name}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] p-3 space-y-2">
                  <div className="text-[11px] font-semibold">Pilih Kamar</div>
                  <div className="flex flex-wrap gap-1.5">
                    {state.rooms.filter((r) => r.isActive).map((r) => (
                      <button
                        key={r.id}
                        type="button"
                        onClick={() => toggleArr(catSetupRooms, r.id, setCatSetupRooms)}
                        className={`rounded-full px-2.5 py-1 text-[11px] cursor-pointer ${
                          catSetupRooms.includes(r.id)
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
            )}

            <div className="rounded-xl border border-[var(--accent-amber)]/40 bg-[var(--accent-amber)]/10 p-3.5 text-[11px] leading-relaxed space-y-1.5 text-[var(--text-primary)]">
              <div className="font-bold">Ketentuan Otomatisasi Penerbitan:</div>
              <p>
                Nominal <strong>{formatIDR(catAutoSetupTarget.defaultAmount)}</strong> akan <strong>terkunci penuh</strong> dan <strong>tidak dapat diubah nominalnya</strong> (koreksi hanya melalui menu <strong>Keringanan Satuan / Massal</strong>).
              </p>
              {catSetupPublishDate && (
                <p className="text-[var(--accent-mint)] font-semibold">
                  Pertama kali aktif otomatis: {formatIndonesianDateShort(catSetupPublishDate)} (jatuh tempo {formatIndonesianDateShort(catSetupDueDate)}).
                </p>
              )}
            </div>

            <label className="flex items-start gap-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface-solid)]/60 p-3 cursor-pointer">
              <input
                type="checkbox"
                checked={catSetupChecked}
                onChange={(e) => setCatSetupChecked(e.target.checked)}
                className="mt-0.5"
              />
              <span className="font-medium text-[var(--text-primary)]">
                Saya telah membaca dan memahami semua ketentuan otomatisasi penerbitan.
              </span>
            </label>
            <div className="flex justify-end gap-2">
              <MagneticButton type="button" variant="ghost" onClick={() => setCatAutoSetupTarget(null)}>
                Batal
              </MagneticButton>
              <MagneticButton
                type="submit"
                variant="mint"
                disabled={
                  !catSetupChecked ||
                  !catSetupCreatedDate ||
                  !catSetupPublishDate ||
                  !catSetupDueDate ||
                  (!catSetupTargetAll && catSetupClasses.length === 0 && catSetupRooms.length === 0)
                }
              >
                Lanjut ke Konfirmasi Akhir
              </MagneticButton>
            </div>
          </form>
        )}
      </BottomSheet>

      {/* Konfirmasi Akhir Aktivasi Otomatisasi Nonbulanan */}
      <BottomSheet
        open={Boolean(pendingCatAutoSave)}
        onClose={() => {
          setPendingCatAutoSave(null);
          setCatAutoFinalChecked(false);
        }}
        title="Konfirmasi Akhir Otomatisasi Katalog"
        subtitle="Pengesahan penguncian nominal & kewajiban tagihan"
        maxWidthClass="max-w-lg"
      >
        {pendingCatAutoSave && (
          <div className="space-y-4 text-xs">
            <div className="rounded-xl border border-[var(--accent-danger)]/35 bg-[var(--accent-danger-soft)]/50 p-3.5 text-[11.5px] leading-relaxed text-[var(--text-primary)]">
              Setelah disahkan, tagihan otomatis <strong>{pendingCatAutoSave.name}</strong> ({formatIDR(pendingCatAutoSave.defaultAmount)}) <strong>tidak dapat diubah nominalnya</strong> dan sah menjadi kewajiban bayar bagi seluruh santri aktif serta santri yang mendaftar setelah tanggal terbit {pendingCatAutoSave.autoPublishDate}.
            </div>
            <label className="flex items-start gap-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface-solid)]/60 p-3 cursor-pointer">
              <input
                type="checkbox"
                checked={catAutoFinalChecked}
                onChange={(e) => setCatAutoFinalChecked(e.target.checked)}
                className="mt-0.5"
              />
              <span className="font-medium text-[var(--text-primary)]">
                Saya mengesahkan otomatisasi katalog ini untuk diberlakukan secara resmi.
              </span>
            </label>
            <div className="flex justify-end gap-2">
              <MagneticButton type="button" variant="ghost" onClick={() => setPendingCatAutoSave(null)}>
                Kembali
              </MagneticButton>
              <MagneticButton type="button" variant="mint" disabled={!catAutoFinalChecked} onClick={finalizeCatalogAutoPublish}>
                Sahkan &amp; Aktifkan
              </MagneticButton>
            </div>
          </div>
        )}
      </BottomSheet>

      {/* Formulir Terbitkan Tagihan Bulanan (dibuka dari tombol +) */}
      <BottomSheet
        open={monthlyPublishOpen && isAdmin}
        onClose={() => setMonthlyPublishOpen(false)}
        title="Terbitkan Tagihan Bulanan"
        subtitle="Pilih aturan bulanan aktif, periode bulan, dan sasaran santri"
        maxWidthClass="max-w-3xl"
      >
        <div className="space-y-4 text-xs">
          <p className="text-xs text-[var(--text-muted)] leading-relaxed">
            Terbitkan tagihan bulanan resmi ke banyak santri sekaligus sesuai aturan yang telah dibuat. Nominal terkunci mengikuti tarif resmi aturan pada periode terpilih, dan santri yang sudah memiliki tagihan pada bulan tersebut otomatis dilewati.
          </p>
          {activeRuleCount === 0 ? (
            <div className="rounded-2xl border border-dashed border-[var(--border-strong)] bg-[var(--surface-muted)] p-5 text-xs text-[var(--text-secondary)]">
              Belum ada aturan tagihan bulanan aktif. Buat aturan terlebih dahulu melalui tombol <strong>+</strong> di kanan bawah.
            </div>
          ) : (
            <form onSubmit={submitMonthlyPublishForm} noValidate className="space-y-4">
              {pubError && (
                <div role="alert" className="rounded-xl bg-[var(--accent-danger-soft)] px-3.5 py-2.5 text-xs font-medium text-[var(--accent-danger)] flex items-start gap-2">
                  <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>{pubError}</span>
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <Field label="Jenis Tagihan Bulanan *">
                  <select
                    value={pubRuleId}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      setPubRuleId(nextId);
                      const nextRule = state.monthlyRules.find((r) => r.id === nextId);
                      if (nextRule) {
                        setPubTargetAll(nextRule.targetAll);
                        setPubSelClasses(nextRule.targetClassIds);
                        setPubSelRooms(nextRule.targetRoomIds);
                        const pd = String(Math.min(28, Math.max(1, nextRule.dueDay))).padStart(2, '0');
                        setPubDueDate(`${pubMonth}-${pd}`);
                      }
                      setPubError('');
                    }}
                    className="input-pill"
                  >
                    {state.monthlyRules.filter((r) => r.isActive).map((r) => (
                      <option key={r.id} value={r.id}>{r.name}</option>
                    ))}
                  </select>
                </Field>
                <Field label="Periode Bulan *">
                  <input
                    type="month"
                    value={pubMonth}
                    onChange={(e) => {
                      const nextYm = e.target.value;
                      setPubMonth(nextYm);
                      if (selectedPubRule && nextYm) {
                        const pd = String(Math.min(28, Math.max(1, selectedPubRule.dueDay))).padStart(2, '0');
                        setPubDueDate(`${nextYm}-${pd}`);
                      }
                      setPubError('');
                    }}
                    className="input-pill font-mono"
                  />
                </Field>
                <Field label="Nominal (IDR) · Terkunci">
                  <input
                    type="text"
                    readOnly
                    value={
                      selectedPubRule
                        ? formatIDR(getEffectiveMonthlyAmountForMonth(selectedPubRule, pubMonth || currentMonth))
                        : 'Rp 0'
                    }
                    className="input-pill font-mono bg-[var(--surface-solid)]/60 opacity-85 cursor-not-allowed"
                  />
                </Field>
                <Field label="Jatuh Tempo *">
                  <input
                    type="date"
                    value={pubDueDate}
                    onChange={(e) => setPubDueDate(e.target.value)}
                    className="input-pill font-mono"
                  />
                </Field>
              </div>
              <Field label="Judul Khusus (Opsional)">
                <input
                  value={pubTitle}
                  onChange={(e) => setPubTitle(e.target.value)}
                  placeholder="Boleh dikosongkan — otomatis mengikuti nama aturan bulanan"
                  className="input-pill"
                />
              </Field>
              <label className="inline-flex items-center gap-2 text-xs font-medium cursor-pointer">
                <input type="checkbox" checked={pubTargetAll} onChange={(e) => setPubTargetAll(e.target.checked)} />
                Targetkan seluruh santri aktif
              </label>
              {!pubTargetAll && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface-muted)] p-3.5 space-y-2">
                    <div className="text-xs font-semibold">Pilih Kelas (Boleh lebih dari satu)</div>
                    <div className="flex flex-wrap gap-2">
                      {state.classes.filter((c) => c.isActive).map((c) => (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => toggleArr(pubSelClasses, c.id, setPubSelClasses)}
                          className={`rounded-full px-3 py-1.5 text-xs cursor-pointer transition-all ${
                            pubSelClasses.includes(c.id)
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
                          onClick={() => toggleArr(pubSelRooms, r.id, setPubSelRooms)}
                          className={`rounded-full px-3 py-1.5 text-xs cursor-pointer transition-all ${
                            pubSelRooms.includes(r.id)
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
              )}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[var(--border)]">
                <div className="text-xs text-[var(--text-secondary)]">
                  Akan diterbitkan: <strong className="font-mono text-[var(--text-primary)]">{pubTargetStats.toCreateCount} santri baru</strong>
                  {pubTargetStats.toUpgradeCount > 0 && (
                    <span className="text-[var(--accent-mint)]"> · {pubTargetStats.toUpgradeCount} estimasi disahkan</span>
                  )}
                  {pubTargetStats.skippedCount > 0 && (
                    <span className="text-[var(--text-muted)]"> · {pubTargetStats.skippedCount} santri dilewati (sudah ada)</span>
                  )}
                </div>
                <MagneticButton
                  type="submit"
                  disabled={pubTargetStats.toCreateCount === 0 && pubTargetStats.toUpgradeCount === 0}
                >
                  Terbitkan {pubTargetStats.toCreateCount + pubTargetStats.toUpgradeCount} Tagihan
                </MagneticButton>
              </div>
            </form>
          )}
        </div>
      </BottomSheet>

      {/* Konfirmasi Akhir Penerbitan Tagihan Bulanan */}
      <BottomSheet
        open={Boolean(pendingPublishMonthly)}
        onClose={() => {
          setPendingPublishMonthly(null);
          setPubFinalChecked(false);
        }}
        title="Konfirmasi Akhir Penerbitan Bulanan"
        subtitle="Pengesahan nominal & kewajiban bayar santri"
        maxWidthClass="max-w-lg"
      >
        {pendingPublishMonthly && (
          <div className="space-y-4 text-xs">
            <div className="rounded-xl border border-[var(--accent-danger)]/35 bg-[var(--accent-danger-soft)]/50 p-3.5 text-[11.5px] leading-relaxed text-[var(--text-primary)]">
              Anda akan menerbitkan <strong>{pendingPublishMonthly.toCreateCount + pendingPublishMonthly.toUpgradeCount} tagihan</strong> untuk <strong>{pendingPublishMonthly.customTitle.trim() || pendingPublishMonthly.rule.name}</strong> periode <strong>{pendingPublishMonthly.periodMonth}</strong>. Setelah diterbitkan, <strong>nominal tagihan tidak dapat diubah</strong> dan sah menjadi kewajiban bayar seluruh santri aktif sasaran serta santri baru yang mendaftar pada/setelah periode ini.
              {pendingPublishMonthly.isEarly && (
                <div className="mt-2 font-semibold text-[var(--accent-amber)]">
                  Catatan: Penerbitan dilakukan lebih awal sebelum tanggal otomatis (tgl {pendingPublishMonthly.rule.autoPublishDay}). Sistem tidak akan membuat tagihan ganda saat jadwal otomatis berjalan.
                </div>
              )}
            </div>
            <label className="flex items-start gap-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface-solid)]/60 p-3 cursor-pointer">
              <input
                type="checkbox"
                checked={pubFinalChecked}
                onChange={(e) => setPubFinalChecked(e.target.checked)}
                className="mt-0.5"
              />
              <span className="font-medium text-[var(--text-primary)]">
                Saya mengesahkan penerbitan tagihan bulanan ini secara resmi.
              </span>
            </label>
            <div className="flex justify-end gap-2">
              <MagneticButton type="button" variant="ghost" onClick={() => setPendingPublishMonthly(null)}>
                Kembali
              </MagneticButton>
              <MagneticButton type="button" variant="mint" disabled={!pubFinalChecked} onClick={finalizePublishMonthlyForm}>
                Sahkan &amp; Terbitkan
              </MagneticButton>
            </div>
          </div>
        )}
      </BottomSheet>

      {/* Konfirmasi Akhir Penerbitan Tagihan Nonbulanan */}
      <BottomSheet
        open={Boolean(pendingAssignNonMonthly)}
        onClose={() => {
          setPendingAssignNonMonthly(null);
          setAssignFinalChecked(false);
        }}
        title="Konfirmasi Akhir Penerbitan Nonbulanan"
        subtitle="Pengesahan nominal & kewajiban bayar santri"
        maxWidthClass="max-w-lg"
      >
        {pendingAssignNonMonthly && (
          <div className="space-y-4 text-xs">
            <div className="rounded-xl border border-[var(--accent-danger)]/35 bg-[var(--accent-danger-soft)]/50 p-3.5 text-[11.5px] leading-relaxed text-[var(--text-primary)]">
              Anda akan menerbitkan <strong>{pendingAssignNonMonthly.toCreateCount} tagihan</strong> untuk <strong>{pendingAssignNonMonthly.finalTitle}</strong> ({formatIDR(pendingAssignNonMonthly.cat.defaultAmount)}, jatuh tempo {formatIndonesianDateShort(pendingAssignNonMonthly.dueDate)}). Setelah diterbitkan, <strong>nominal tagihan tidak dapat diubah</strong> dan sah menjadi kewajiban bayar bagi santri aktif sasaran serta santri yang mendaftar setelah tanggal penerbitan ini.
            </div>
            <label className="flex items-start gap-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface-solid)]/60 p-3 cursor-pointer">
              <input
                type="checkbox"
                checked={assignFinalChecked}
                onChange={(e) => setAssignFinalChecked(e.target.checked)}
                className="mt-0.5"
              />
              <span className="font-medium text-[var(--text-primary)]">
                Saya mengesahkan penerbitan tagihan nonbulanan ini secara resmi.
              </span>
            </label>
            <div className="flex justify-end gap-2">
              <MagneticButton type="button" variant="ghost" onClick={() => setPendingAssignNonMonthly(null)}>
                Kembali
              </MagneticButton>
              <MagneticButton type="button" variant="mint" disabled={!assignFinalChecked} onClick={finalizeAssignNonMonthly}>
                Sahkan &amp; Terbitkan
              </MagneticButton>
            </div>
          </div>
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
                <Field label="Kode *">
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
                      Penerbitan berjalan otomatis jam <strong>01:00 WIB</strong> tanpa perlu login. Selama masa aktif otomatisasi, nominal dan aturan <strong>tidak dapat diubah</strong>; gunakan menu <strong>Keringanan Satuan / Massal</strong> bila terjadi penyesuaian.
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
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Field label="Tanggal Dibuat Katalog *">
                  <input
                    type="date"
                    value={newCatCreatedDate}
                    onChange={(e) => {
                      const nextDate = e.target.value;
                      setNewCatCreatedDate(nextDate);
                      if (catWarnField === 'createdDate') setCatWarnField('');
                      if (newCatAutoDate < nextDate) setNewCatAutoDate(nextDate);
                      if (newCatDueDate < nextDate) setNewCatDueDate(nextDate);
                    }}
                    className={`input-pill font-mono ${catWarnField === 'createdDate' ? 'warning-highlight' : ''}`}
                  />
                </Field>
                <Field label="Catatan Katalog (Opsional)">
                  <input value={newCatNotes} onChange={(e) => setNewCatNotes(e.target.value)} placeholder="Keterangan singkat..." className="input-pill" />
                </Field>
              </div>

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
                            min={newCatCreatedDate || undefined}
                            value={newCatAutoDate}
                            onChange={(e) => {
                              const next = e.target.value;
                              setNewCatAutoDate(next);
                              if (catWarnField === 'autoPublishDate') setCatWarnField('');
                              if (newCatDueDate < next) setNewCatDueDate(next);
                            }}
                            className={`input-pill font-mono ${catWarnField === 'autoPublishDate' ? 'warning-highlight' : ''}`}
                          />
                        </Field>
                        <Field label="Tanggal Jatuh Tempo *">
                          <input
                            type="date"
                            min={newCatAutoDate || newCatCreatedDate || undefined}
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
            <p className="text-xs text-[var(--text-muted)] leading-relaxed">
              Terbitkan tagihan dari katalog ke banyak santri sekaligus (satu kelas, satu kamar, atau seluruh santri aktif). Nominal otomatis terkunci mengikuti harga resmi katalog, dan santri yang sudah memiliki tagihan dari katalog ini otomatis dilewati.
            </p>
            {assignError && (
              <div role="alert" className="rounded-xl bg-[var(--accent-danger-soft)] px-3.5 py-2.5 text-xs font-medium text-[var(--accent-danger)] flex items-start gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{assignError}</span>
              </div>
            )}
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
                    <input
                      type="date"
                      min={selectedCatalog?.createdDate || undefined}
                      value={assignDue}
                      onChange={(e) => {
                        setAssignDue(e.target.value);
                        setAssignError('');
                      }}
                      className="input-pill font-mono"
                    />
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
  key: string; // "monthly:<ruleId>" | "catalog:<catalogId>" | "bill:<billId>"
  billCategory: 'bulanan' | 'nonbulanan';
  monthlyRuleId?: string;
  catalogId?: string;
  targetBillId?: string;
  label: string;
  amount: number;
}

const QUICK_CONCESSION_REASONS = [
  'Yatim / Dhuafa',
  'Saudara Kandung',
  'Daftar Akhir Bulan',
  'Prestasi',
  'Kesalahan Input / Pembuatan Tagihan',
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

  const [tab, setTab] = useState<'daftar' | 'satuan' | 'massal' | 'tunggakan'>(() =>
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

  // Pilihan jenis tagihan satuan:
  // Hanya aturan/katalog yang SUDAH diterbitkan ke santri ini atau SUDAH berstatus otomatis,
  // ditambah Tagihan Satuan milik santri ini secara langsung (via targetBillId).
  const availableTargets = useMemo<ConcessionTargetOption[]>(() => {
    if (!selectedStudent) return [];
    const items: ConcessionTargetOption[] = [];
    const seenMonthly = new Set<string>();
    const seenCatalog = new Set<string>();

    for (const r of state.monthlyRules) {
      const eligibleTarget =
        r.isActive &&
        (selectedStudent.status !== 'aktif' ||
          matchesStudentTarget(r.targetAll, r.targetClassIds, r.targetRoomIds, selectedStudent));
      if (eligibleTarget && isMonthlyRulePublishedOrAutomated(r, state.bills, selectedStudent.id)) {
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

    for (const c of state.catalog) {
      const eligibleTarget =
        c.isActive &&
        c.autoPublish &&
        (selectedStudent.status !== 'aktif' ||
          matchesStudentTarget(
            c.targetAll ?? true,
            c.targetClassIds ?? [],
            c.targetRoomIds ?? [],
            selectedStudent
          ));
      if (eligibleTarget && isCatalogPublishedOrAutomated(c, state.bills, selectedStudent.id)) {
        if (!seenCatalog.has(c.id)) {
          seenCatalog.add(c.id);
          items.push({
            key: `catalog:${c.id}`,
            billCategory: 'nonbulanan',
            catalogId: c.id,
            label: `${c.name} (Nonbulanan · ${formatIDR(c.defaultAmount)})`,
            amount: c.defaultAmount,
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
      } else if (b.category === 'nonbulanan' && !b.catalogId) {
        items.push({
          key: `bill:${b.id}`,
          billCategory: 'nonbulanan',
          targetBillId: b.id,
          label: `${b.title} (Tagihan Satuan · ${formatIDR(b.latestAmount)})`,
          amount: b.latestAmount,
        });
      }
    }

    return items;
  }, [selectedStudent, state.monthlyRules, state.bills, state.catalog]);

  // Pilihan jenis tagihan massal: hanya aturan bulanan & katalog nonbulanan aktif
  // yang SUDAH diterbitkan atau SUDAH diaktifkan otomatisasinya.
  const bulkTargetOptions = useMemo<ConcessionTargetOption[]>(() => {
    const items: ConcessionTargetOption[] = [];
    for (const r of state.monthlyRules) {
      if (!r.isActive || !isMonthlyRulePublishedOrAutomated(r, state.bills)) continue;
      items.push({
        key: `monthly:${r.id}`,
        billCategory: 'bulanan',
        monthlyRuleId: r.id,
        label: `${r.name} (Bulanan · ${formatIDR(r.amount)})`,
        amount: r.amount,
      });
    }
    for (const c of state.catalog) {
      if (!c.isActive || !isCatalogPublishedOrAutomated(c, state.bills)) continue;
      items.push({
        key: `catalog:${c.id}`,
        billCategory: 'nonbulanan',
        catalogId: c.id,
        label: `${c.name} (Nonbulanan · ${formatIDR(c.defaultAmount)})`,
        amount: c.defaultAmount,
      });
    }
    return items;
  }, [state.monthlyRules, state.catalog, state.bills]);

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
      const billNameClean = chosenTarget.label
        .replace(/\s*\((Bulanan|Nonbulanan|Tagihan Satuan).*$/, '')
        .trim();
      const newRule = {
        id: nextRuleId,
        billCategory: chosenTarget.billCategory,
        monthlyRuleId: chosenTarget.monthlyRuleId,
        catalogId: chosenTarget.catalogId,
        targetBillId: chosenTarget.targetBillId,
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
          if (chosenTarget.targetBillId && c.targetBillId === chosenTarget.targetBillId) {
            return {...c, isActive: false};
          }
          if (chosenTarget.monthlyRuleId && c.monthlyRuleId === chosenTarget.monthlyRuleId && !c.targetBillId) {
            return {...c, isActive: false};
          }
          if (chosenTarget.catalogId && c.catalogId === chosenTarget.catalogId && !c.targetBillId) {
            return {...c, isActive: false};
          }
          return c;
        }),
      ];

      const nextBills = prev.bills.map((b) => {
        if (b.studentId !== selectedStudent.id || b.status === 'lunas' || b.status === 'batal') {
          return b;
        }
        const matchExactBill = chosenTarget.targetBillId && b.id === chosenTarget.targetBillId;
        const matchMonthly = chosenTarget.monthlyRuleId && b.monthlyRuleId === chosenTarget.monthlyRuleId;
        const matchCatalog = chosenTarget.catalogId && b.catalogId === chosenTarget.catalogId;
        if (!matchExactBill && !matchMonthly && !matchCatalog) return b;
        if (
          matchMonthly &&
          !doesConcessionApplyToPeriod({startDate, endDate: endDate || undefined, periodMonth: b.periodMonth})
        ) {
          return b;
        }
        const disc =
          conType === 'persentase'
            ? Math.min(Math.round(b.latestAmount * (clampedVal / 100)), Math.max(b.latestAmount - b.paidAmount, 0))
            : Math.min(clampedVal, Math.max(b.latestAmount - b.paidAmount, 0));
        const nextNet = Math.max(b.latestAmount - disc, 0);
        return {
          ...b,
          concessionAmount: disc,
          status: computeBillStatusAfterPayment(nextNet, b.paidAmount, b.status),
        };
      });

      const billLabel = chosenTarget.label.replace(/\s*\((Bulanan|Nonbulanan|Tagihan Satuan).*$/, '').trim();
      const valDesc = conType === 'persentase' ? `${clampedVal}%` : formatIDR(clampedVal);

      return {
        ...prev,
        concessions: nextConcessions,
        bills: nextBills,
        auditLogs: [
          {
            id: makeId('au'),
            actorName: user.fullName,
            actorRole: user.role,
            action: 'TAMBAH_KERINGANAN_SATUAN',
            entityTable: 'concession_rules',
            summary: `Menambahkan keringanan satuan "${billLabel}" (${valDesc}) untuk ${selectedStudent.fullName} (${selectedStudent.nis}). Alasan: ${notes.trim()}`,
            createdAt: new Date().toISOString(),
          },
          ...prev.auditLogs,
        ],
      };
    }, 'Keringanan satuan berhasil disimpan dan dicatat di Riwayat Audit.');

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
            ? Math.min(Math.round(b.latestAmount * (clampedVal / 100)), Math.max(b.latestAmount - b.paidAmount, 0))
            : Math.min(clampedVal, Math.max(b.latestAmount - b.paidAmount, 0));
        const nextNet = Math.max(b.latestAmount - disc, 0);
        return {
          ...b,
          concessionAmount: disc,
          status: computeBillStatusAfterPayment(nextNet, b.paidAmount, b.status),
        };
      });

      const valDesc = bulkType === 'persentase' ? `${clampedVal}%` : formatIDR(clampedVal);

      return {
        ...prev,
        concessions: [...created, ...nextExisting],
        bills: nextBills,
        auditLogs: [
          {
            id: makeId('au'),
            actorName: user.fullName,
            actorRole: user.role,
            action: 'TAMBAH_KERINGANAN_MASSAL',
            entityTable: 'concession_rules',
            summary: `Menerapkan keringanan massal "${billNameClean}" (${valDesc}) ke ${bulkFinalStudents.length} santri. Alasan: ${bulkNotes.trim()}`,
            createdAt: new Date().toISOString(),
          },
          ...prev.auditLogs,
        ],
      };
    }, `Keringanan massal berhasil diterapkan ke ${bulkFinalStudents.length} santri dan dicatat di Riwayat Audit.`);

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
          ((target.targetBillId && c.targetBillId === target.targetBillId) ||
            (!target.targetBillId &&
              !c.targetBillId &&
              ((target.monthlyRuleId && c.monthlyRuleId === target.monthlyRuleId) ||
                (target.catalogId && c.catalogId === target.catalogId))))
        ) {
          return {...c, isActive: false};
        }
        return c;
      });

      const nextBills = prev.bills.map((b) => {
        if (b.studentId !== target.studentId || b.status === 'batal') {
          return b;
        }
        const matchExactBill = target.targetBillId && b.id === target.targetBillId;
        const matchMonthly = target.monthlyRuleId && b.monthlyRuleId === target.monthlyRuleId;
        const matchCatalog = target.catalogId && b.catalogId === target.catalogId;
        if (!matchExactBill && !matchMonthly && !matchCatalog) return b;
        // Lindungi tagihan yang sudah lunas karena pembayaran kas (kecuali saat membebaskan/mematikan tagihan hasil keringanan)
        if (b.status === 'lunas' && b.paidAmount >= Math.max(b.latestAmount - b.concessionAmount, 0) && b.concessionAmount === 0) {
          return b;
        }
        if (!nextActive) {
          return {
            ...b,
            concessionAmount: 0,
            status: computeBillStatusAfterPayment(b.latestAmount, b.paidAmount, 'belum_lunas'),
          };
        }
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
            ? Math.min(Math.round(b.latestAmount * (target.value / 100)), Math.max(b.latestAmount - b.paidAmount, 0))
            : Math.min(target.value, Math.max(b.latestAmount - b.paidAmount, 0));
        const nextNet = Math.max(b.latestAmount - disc, 0);
        return {
          ...b,
          concessionAmount: disc,
          status: computeBillStatusAfterPayment(nextNet, b.paidAmount, 'belum_lunas'),
        };
      });

      return {
        ...prev,
        concessions: nextConcessions,
        bills: nextBills,
        auditLogs: [
          {
            id: makeId('au'),
            actorName: user.fullName,
            actorRole: user.role,
            action: nextActive ? 'AKTIFKAN_KERINGANAN' : 'NONAKTIFKAN_KERINGANAN',
            entityTable: 'concession_rules',
            summary: `${nextActive ? 'Mengaktifkan kembali' : 'Menonaktifkan'} keringanan "${target.billName}" untuk ${target.targetLabel}`,
            createdAt: new Date().toISOString(),
          },
          ...prev.auditLogs,
        ],
      };
    }, nextActive ? `Keringanan "${target.billName}" diaktifkan & dicatat.` : `Keringanan "${target.billName}" dihentikan & dicatat.`);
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
    const list: {id: 'daftar' | 'satuan' | 'massal' | 'tunggakan'; label: string; description: string; icon: React.ReactNode; badge?: number}[] = [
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
          id: 'tunggakan',
          label: 'Tunggakan / Pembebasan',
          description: 'Bebaskan penuh atau potong sebagian tagihan lewat',
          icon: <HandHeart className="h-4 w-4" />,
        },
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
      description="Kelola potongan rutin, pembebasan tunggakan, dan riwayat keringanan (gunakan saklar ON/OFF)."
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
      {tab === 'tunggakan' && isAdmin && (
        <TunggakanPembebasanPanel
          state={state}
          user={user}
          onUpdate={onUpdate}
          onInspectStudent={(s) => setDetailStudent(s)}
          onDone={() => setTab('daftar')}
        />
      )}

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
                <Field label="Jenis Tagihan (Sudah Terbit / Otomatis / Tagihan Satuan) *">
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
                          : 'Belum ada tagihan terbit / otomatis untuk santri ini'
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

            <CompactInfoNote
              summary="Persentase (%) mengikuti tarif terbaru; Nominal Tetap (Rp) memotong angka tetap."
              detail="Jika nominal tagihan berubah di kemudian hari, potongan persentase otomatis ikut menyesuaikan sementara potongan rupiah tetap sama."
            />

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
            <Field label="Jenis Tagihan (Sudah Terbit / Otomatis) *">
              <select
                value={bulkTargetKey}
                onChange={(e) => {
                  setBulkTargetKey(e.target.value);
                  setBulkError('');
                }}
                className="input-pill"
              >
                <option value="">
                  {bulkTargetOptions.length > 0
                    ? '-- Pilih jenis tagihan --'
                    : 'Belum ada tagihan bulanan/nonbulanan yang terbit atau otomatis'}
                </option>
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
                                {
                                  label: 'Jenis Tagihan',
                                  value: `${c.billName} (${
                                    c.targetBillId
                                      ? 'Tagihan Satuan'
                                      : c.billCategory === 'bulanan'
                                      ? 'Bulanan'
                                      : 'Nonbulanan'
                                  })`,
                                },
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
                            <div className="text-[10px] text-[var(--text-muted)]">
                              {c.targetBillId
                                ? 'Tagihan Satuan'
                                : c.billCategory === 'bulanan'
                                ? 'Bulanan'
                                : 'Nonbulanan'}{' '}
                              · {c.startDate} s.d. {c.endDate ?? '∞'}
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
                            <div className="text-[11px] text-[var(--text-muted)] flex flex-wrap items-center gap-1.5 mt-0.5">
                              <span>Jatuh tempo {b.dueDate} · Sisa {formatIDR(rem)}</span>
                              <BillStatusBadge bill={b} compact />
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
