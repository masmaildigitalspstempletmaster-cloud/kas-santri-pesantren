import React, {useEffect, useMemo, useRef, useState} from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Ban,
  Banknote,
  CalendarClock,
  CalendarPlus,
  CheckCircle2,
  Clock,
  CreditCard,
  Eye,
  FileSpreadsheet,
  HandCoins,
  ImagePlus,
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
import {RowDetailModal, type RowDetailData} from './RowDetailModal';
import {Field} from './StudentsModule';
import {StudentDetailSheet} from './StudentDetailSheet';
import {StudentSearchSelector} from './StudentSearchSelector';
import {useActionFeedback} from './ActionFeedback';
import {computeBillSummaryStats} from '../lib/billingStats';
import {
  classifyBillKind,
  computeBillStatusAfterPayment,
  doesConcessionApplyToPeriod,
  getLocalTodayISO,
  PRA_TERBIT_DISCLAIMER,
  resolveAppBrandName,
  validateConcessionForm,
  validatePaymentSubmission,
  type BillKindFilter,
  type RpcEstimatedBillInput,
} from '../lib/paymentHelpers';
import {uploadTransferProofFile} from '../lib/supabaseSync';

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
  const isAdmin = user.role === 'admin';
  const [tab, setTab] = useState<'daftar' | 'bulanan' | 'nonbulanan' | 'ubah_nominal'>('daftar');
  const [detailRow, setDetailRow] = useState<RowDetailData | null>(null);

  const currentMonth = useMemo(() => new Date().toISOString().slice(0, 7), []);
  const todayISO = useMemo(() => new Date().toISOString().slice(0, 10), []);

  // Filter daftar tagihan
  const [billSearch, setBillSearch] = useState('');
  const [billStatusFilter, setBillStatusFilter] = useState<'all' | 'belum_lunas' | 'sebagian' | 'tunggakan' | 'lunas'>('all');
  const [billKindFilter, setBillKindFilter] = useState<BillKindFilter>('all');

  // Form tagihan satuan manual (modal)
  const [manualOpen, setManualOpen] = useState(false);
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
  const [genMonth, setGenMonth] = useState(currentMonth);

  // Form tambah katalog tagihan nonbulanan
  const [newCatName, setNewCatName] = useState('');
  const [newCatCode, setNewCatCode] = useState('');
  const [newCatAmount, setNewCatAmount] = useState('250000');
  const [newCatNotes, setNewCatNotes] = useState('');

  // Form penugasan nonbulanan OR/AND
  const [catId, setCatId] = useState(state.catalog[0]?.id ?? '');
  const [assignTitle, setAssignTitle] = useState('');
  const [assignAmount, setAssignAmount] = useState('250000');
  const [assignDue, setAssignDue] = useState(todayISO);
  const [targetAll, setTargetAll] = useState(true);
  const [selClasses, setSelClasses] = useState<string[]>([]);
  const [selRooms, setSelRooms] = useState<string[]>([]);

  // Form perubahan nominal (pratinjau dampak -> deposit & keringanan % terbaru)
  const [ruleId, setRuleId] = useState(state.monthlyRules[0]?.id ?? '');
  const [newAmt, setNewAmt] = useState('300000');
  const [effFrom, setEffFrom] = useState(currentMonth);
  const [changeNotes, setChangeNotes] = useState('');

  // Sinkronisasi state dropdown saat data Supabase selesai dimuat secara async
  useEffect(() => {
    if ((!catId || !state.catalog.some((c) => c.id === catId)) && state.catalog[0]) {
      setCatId(state.catalog[0].id);
      setAssignAmount(String(state.catalog[0].defaultAmount || 0));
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

  const filteredBills = useMemo(() => {
    const q = billSearch.trim().toLowerCase();
    return state.bills.filter((b) => {
      if (billKindFilter !== 'all' && classifyBillKind(b) !== billKindFilter) return false;
      if (billStatusFilter === 'tunggakan' && !isBillOverdue(b)) return false;
      if (billStatusFilter === 'belum_lunas' && b.status !== 'belum_lunas') return false;
      if (billStatusFilter === 'sebagian' && b.status !== 'sebagian') return false;
      if (billStatusFilter === 'lunas' && b.status !== 'lunas') return false;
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
  }, [state.bills, billSearch, billKindFilter, billStatusFilter, studentMap]);

  const previewTargetCount = useMemo(() => {
    return state.students.filter((s) =>
      matchesStudentTarget(targetAll, selClasses, selRooms, s)
    ).length;
  }, [state.students, targetAll, selClasses, selRooms]);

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

  const createMonthlyRule = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;
    if (!mName.trim()) {
      setMError('Nama tagihan bulanan wajib diisi.');
      return;
    }
    const amt = Number(mAmount) || 0;
    if (amt <= 0) {
      setMError('Nominal tagihan harus lebih dari Rp 0.');
      return;
    }
    const due = Math.min(28, Math.max(1, Number(mDueDay) || 10));
    const codeFinal = (mCode.trim() || mName.trim().replace(/[^a-zA-Z0-9]/g, '').slice(0, 6) + '-BLN').toUpperCase();
    if (state.monthlyRules.some((r) => r.code.toUpperCase() === codeFinal)) {
      setMError(`Kode "${codeFinal}" sudah digunakan. Silakan gunakan kode lain.`);
      return;
    }
    setMError('');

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
    };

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
          summary: `Membuat aturan tagihan bulanan ${newRule.name} (${formatIDR(newRule.amount)})`,
          createdAt: new Date().toISOString(),
        },
        ...prev.auditLogs,
      ],
    }), `Aturan "${newRule.name}" berhasil ditambahkan.`);

    setRuleId(newRule.id);
    setNewAmt(String(newRule.amount));
    setMName('');
    setMCode('');
    setMNotes('');
    setMSelClasses([]);
    setMSelRooms([]);
  };

  const generateBillsForRule = (rule: MonthlyBillingRule) => {
    if (!isAdmin || !genMonth) return;
    if (!rule.isActive) return;

    const eligible = state.students.filter((s) =>
      matchesStudentTarget(rule.targetAll, rule.targetClassIds, rule.targetRoomIds, s)
    );
    const existingSet = new Set(
      state.bills
        .filter((b) => b.monthlyRuleId === rule.id && b.periodMonth === genMonth && b.status !== 'batal')
        .map((b) => b.studentId)
    );
    const toCreate = eligible.filter((s) => !existingSet.has(s.id));

    if (toCreate.length === 0) {
      onUpdate(
        (prev) => prev,
        eligible.length === 0
          ? 'Belum ada santri aktif yang sesuai sasaran aturan ini.'
          : `Semua tagihan ${rule.name} bulan ${genMonth} sudah pernah diterbitkan.`
      );
      return;
    }

    const paddedDay = String(Math.min(28, Math.max(1, rule.dueDay))).padStart(2, '0');
    const dueDate = `${genMonth}-${paddedDay}`;

    onUpdate((prev) => {
      const createdBills: Bill[] = toCreate.map((s) => {
        const conRule = prev.concessions.find(
          (c) => c.isActive && c.monthlyRuleId === rule.id && c.studentId === s.id
        );
        const disc = conRule
          ? conRule.concessionType === 'persentase'
            ? Math.min(Math.round(rule.amount * (conRule.value / 100)), rule.amount)
            : Math.min(conRule.value, rule.amount)
          : 0;
        const net = Math.max(rule.amount - disc, 0);
        return {
          id: makeId('bl'),
          studentId: s.id,
          academicYearId: prev.activeYearId,
          category: 'bulanan',
          monthlyRuleId: rule.id,
          title: rule.name,
          periodMonth: genMonth,
          baseAmount: rule.amount,
          latestAmount: rule.amount,
          concessionAmount: disc,
          paidAmount: 0,
          dueDate,
          status: net === 0 ? 'lunas' : 'belum_lunas',
        };
      });

      return {
        ...prev,
        bills: [...createdBills, ...prev.bills],
        auditLogs: [
          {
            id: makeId('au'),
            actorName: user.fullName,
            actorRole: user.role,
            action: 'TERBITKAN_TAGIHAN_BULANAN',
            entityTable: 'bills',
            summary: `Menerbitkan ${createdBills.length} tagihan ${rule.name} periode ${genMonth}`,
            createdAt: new Date().toISOString(),
          },
          ...prev.auditLogs,
        ],
      };
    }, `${toCreate.length} tagihan ${rule.name} periode ${genMonth} berhasil diterbitkan.`);
  };

  const toggleRuleActive = (rule: MonthlyBillingRule) => {
    if (!isAdmin) return;
    onUpdate(
      (prev) => ({
        ...prev,
        monthlyRules: prev.monthlyRules.map((r) =>
          r.id === rule.id ? {...r, isActive: !r.isActive} : r
        ),
      }),
      `Aturan "${rule.name}" ${rule.isActive ? 'dinonaktifkan' : 'diaktifkan'}.`
    );
  };

  const createCatalogItem = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin || !newCatName.trim()) return;
    const defaultAmt = Math.max(0, Number(newCatAmount) || 0);
    const codeFinal = (newCatCode.trim() || newCatName.trim().replace(/[^a-zA-Z0-9]/g, '').slice(0, 5)).toUpperCase();
    const newItem: BillCatalogItem = {
      id: makeId('cat'),
      code: `${codeFinal}-${Math.floor(10 + Math.random() * 89)}`.slice(0, 12),
      name: newCatName.trim(),
      defaultAmount: defaultAmt,
      isActive: true,
      notes: newCatNotes.trim(),
    };
    onUpdate(
      (prev) => ({
        ...prev,
        catalog: [newItem, ...prev.catalog],
      }),
      `Katalog "${newItem.name}" berhasil ditambahkan.`
    );
    setCatId(newItem.id);
    setAssignTitle(newItem.name);
    setAssignAmount(String(newItem.defaultAmount));
    setNewCatName('');
    setNewCatCode('');
    setNewCatNotes('');
  };

  const createManualBill = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin || !manualStudentId || !manualTitle.trim()) return;
    const amt = Number(manualAmount) || 0;
    if (amt <= 0) return;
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
    if (!isAdmin || !catId) return;
    const amt = Number(assignAmount) || 0;
    const cat = state.catalog.find((c) => c.id === catId);
    const targets = state.students.filter((s) =>
      matchesStudentTarget(targetAll, selClasses, selRooms, s)
    );
    if (targets.length === 0) return;

    onUpdate((prev) => {
      const newBills: Bill[] = targets.map((s) => ({
        id: makeId('bl'),
        studentId: s.id,
        academicYearId: prev.activeYearId,
        category: 'nonbulanan',
        catalogId: catId,
        title: assignTitle.trim() || cat?.name || 'Tagihan Nonbulanan',
        baseAmount: amt,
        latestAmount: amt,
        concessionAmount: 0,
        paidAmount: 0,
        dueDate: assignDue,
        status: 'belum_lunas',
      }));
      return {
        ...prev,
        bills: [...newBills, ...prev.bills],
        auditLogs: [
          {
            id: makeId('au'),
            actorName: user.fullName,
            actorRole: user.role,
            action: 'TUGASKAN_TAGIHAN_MASSAL',
            entityTable: 'bills',
            summary: `Menugaskan ${assignTitle.trim() || cat?.name} ke ${newBills.length} santri (logika OR/AND)`,
            createdAt: new Date().toISOString(),
          },
          ...prev.auditLogs,
        ],
      };
    }, `${targets.length} tagihan baru berhasil ditugaskan.`);
  };

  const applyNominalChange = () => {
    if (!isAdmin || !ruleId) return;
    const val = Number(newAmt) || 0;
    if (val < 0) return;

    onUpdate((prev) => {
      const rule = prev.monthlyRules.find((r) => r.id === ruleId);
      if (!rule) return prev;
      let totalDep = 0;
      const newLedger = [...prev.depositLedger];
      const nextStudents = prev.students.map((s) => ({...s}));

      const nextBills = prev.bills.map((b) => {
        if (b.monthlyRuleId !== ruleId || b.status === 'batal' || (b.periodMonth ?? '') < effFrom) return b;
        const conRule = prev.concessions.find(
          (c) => c.isActive && c.monthlyRuleId === ruleId && c.studentId === b.studentId
        );
        // Persentase keringanan DIHITUNG ULANG dari NOMINAL TAGIHAN TERBARU!
        const disc = conRule
          ? conRule.concessionType === 'persentase'
            ? Math.min(Math.round(val * (conRule.value / 100)), val)
            : Math.min(conRule.value, val)
          : b.concessionAmount;
        const newNet = Math.max(val - disc, 0);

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
              reason: `Penurunan nominal ${rule.name} (${b.periodMonth}) menjadi ${formatIDR(val)}`,
              actorName: user.fullName,
              createdAt: new Date().toISOString(),
            });
          }
          return {...b, latestAmount: val, concessionAmount: disc, paidAmount: newNet, status: 'lunas' as const};
        }
        return {
          ...b,
          latestAmount: val,
          concessionAmount: disc,
          status: b.paidAmount >= newNet ? ('lunas' as const) : b.paidAmount > 0 ? ('sebagian' as const) : ('belum_lunas' as const),
        };
      });

      return {
        ...prev,
        students: nextStudents,
        bills: nextBills,
        depositLedger: newLedger,
        monthlyRules: prev.monthlyRules.map((r) => (r.id === ruleId ? {...r, amount: val} : r)),
        nominalChanges: [
          {
            id: makeId('nc'),
            monthlyRuleId: ruleId,
            ruleName: rule.name,
            oldAmount: rule.amount,
            newAmount: val,
            effectiveFromMonth: effFrom,
            affectedBillCount: nominalPreview.count,
            totalDepositGenerated: totalDep,
            notes: changeNotes || 'Perubahan nominal diterapkan dengan pratinjau dampak',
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
            summary: `Mengubah nominal ${rule.name} (${formatIDR(rule.amount)} → ${formatIDR(val)}), deposit terbentuk ${formatIDR(totalDep)}`,
            createdAt: new Date().toISOString(),
          },
          ...prev.auditLogs,
        ],
      };
    }, 'Nominal diperbarui; keringanan % dan deposit otomatis dihitung ulang.');
    setChangeNotes('');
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
    <div className="space-y-4 lg:space-y-5">
      <PageInfoCard
        icon={<FileSpreadsheet className="h-6 w-6" />}
        title="Tagihan dan Tunggakan"
        description="Kelola tagihan santri, atur jadwal pembayaran, lakukan penugasan tagihan, dan pantau pembayaran serta tunggakan dengan mudah."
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
        action={
          isAdmin ? (
            <MagneticButton size="sm" variant="primary" onClick={() => setManualOpen(true)}>
              <Plus className="h-4 w-4" />
              Tambah Tagihan Satuan
            </MagneticButton>
          ) : undefined
        }
      />

      <SegmentedControl
        ariaLabel="Navigasi menu tagihan"
        value={tab}
        onChange={setTab}
        responsiveGrid
        options={[
          {id: 'daftar', label: 'Daftar Tagihan', badge: filteredStats.billCount},
          {id: 'bulanan', label: 'Aturan Bulanan', badge: state.monthlyRules.length},
          {id: 'nonbulanan', label: 'Penugasan Nonbulanan'},
          {id: 'ubah_nominal', label: 'Ubah Nominal'},
        ]}
      />

      {tab === 'daftar' && (
        <div key="tab-daftar" className="space-y-4 animate-fade-rise">
          {/* Pencarian, Filter Jenis & Filter Status */}
          <div className="bento-card p-3.5 sm:p-4 flex flex-col gap-3">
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
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-[var(--border)]/60">
              <SegmentedControl
                ariaLabel="Filter status tagihan"
                size="sm"
                value={billStatusFilter}
                onChange={setBillStatusFilter}
                fullWidthOnMobile
                options={[
                  {id: 'all', label: 'Semua'},
                  {id: 'belum_lunas', label: 'Belum Lunas'},
                  {id: 'sebagian', label: 'Sebagian'},
                  {id: 'tunggakan', label: 'Tunggakan'},
                  {id: 'lunas', label: 'Lunas'},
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

          <div className="bento-card overflow-x-auto">
            {filteredBills.length === 0 ? (
              <div className="py-12 px-6 text-center space-y-3">
                <p className="text-sm font-semibold text-[var(--text-primary)]">
                  {state.bills.length === 0 ? 'Belum ada tagihan yang diterbitkan' : 'Tidak ada tagihan yang cocok dengan filter'}
                </p>
                <p className="text-xs text-[var(--text-muted)] max-w-md mx-auto">
                  {state.bills.length === 0
                    ? 'Mulai buat aturan SPP di tab Aturan Bulanan, buat katalog & tugaskan tagihan Nonbulanan, atau klik Tambah Tagihan Satuan.'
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
              <table className="w-full text-left text-xs">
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
                    return (
                      <tr
                        key={b.id}
                        tabIndex={0}
                        onClick={() =>
                          setDetailRow({
                            title: b.title,
                            subtitle: `${st?.fullName ?? '-'} (${st?.nis ?? '-'})`,
                            highlightLabel: 'Sisa Tagihan',
                            highlightValue: formatIDR(rem),
                            highlightTone: rem === 0 ? 'mint' : isBillOverdue(b) ? 'danger' : 'amber',
                            badge: isBillOverdue(b) ? 'Tunggakan' : b.status.replace('_', ' '),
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
                          <div>{b.title}</div>
                          <div className="text-[11px] text-[var(--text-muted)]">
                            {b.periodMonth ?? 'Nonbulanan'} · JT {b.dueDate}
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
            )}
          </div>
        </div>
      )}

      {tab === 'bulanan' && (
        <div key="tab-bulanan" className="space-y-4 animate-fade-rise">
          {isAdmin && (
            <form onSubmit={createMonthlyRule} className="bento-card p-5 space-y-4">
              <div>
                <h2 className="font-display text-base font-bold">Buat Aturan Tagihan Bulanan</h2>
                <p className="text-xs text-[var(--text-muted)]">
                  Contoh: SPP Syahriah Bulanan, Iuran Makan, atau Asrama. Setelah disimpan, Anda dapat menerbitkan tagihan per bulan dalam 1 klik.
                </p>
              </div>
              {mError && (
                <div className="rounded-xl bg-[var(--accent-danger-soft)] px-3.5 py-2.5 text-xs font-medium text-[var(--accent-danger)]">
                  {mError}
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                <div className="lg:col-span-2">
                  <Field label="Nama Tagihan">
                    <input value={mName} onChange={(e) => setMName(e.target.value)} placeholder="Contoh: SPP Syahriah Bulanan" className="input-pill" required />
                  </Field>
                </div>
                <Field label="Kode (Opsional)">
                  <input value={mCode} onChange={(e) => setMCode(e.target.value.toUpperCase())} placeholder="SPP-BLN" className="input-pill font-mono" />
                </Field>
                <Field label="Nominal (IDR)">
                  <input type="number" min={1} value={mAmount} onChange={(e) => setMAmount(e.target.value)} className="input-pill font-mono" required />
                </Field>
                <Field label="Jatuh Tempo (Tgl 1–28)">
                  <input type="number" min={1} max={28} value={mDueDay} onChange={(e) => setMDueDay(e.target.value)} className="input-pill font-mono" />
                </Field>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <Field label="Berlaku Mulai">
                  <input type="date" value={mStartDate} onChange={(e) => setMStartDate(e.target.value)} className="input-pill font-mono" />
                </Field>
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
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface-muted)] p-3.5 space-y-2">
                    <div className="text-xs font-semibold">Pilih Kelas (OR)</div>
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
                    <div className="text-xs font-semibold">Pilih Kamar (OR · AND dengan Kelas)</div>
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
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[var(--border)]">
                <div className="text-xs text-[var(--text-secondary)]">
                  Sasaran saat ini: <strong className="font-mono text-[var(--text-primary)]">{mPreviewTargetCount} santri aktif</strong>
                </div>
                <MagneticButton type="submit" variant="primary">
                  <Plus className="h-4 w-4" /> Simpan Aturan Bulanan
                </MagneticButton>
              </div>
            </form>
          )}

          {/* Periode penerbitan tagihan bulanan */}
          {isAdmin && state.monthlyRules.length > 0 && (
            <div className="bento-card p-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-xs font-semibold text-[var(--text-primary)]">Periode Penerbitan Tagihan Bulanan</div>
                <div className="text-[11px] text-[var(--text-muted)]">
                  Tagihan yang sudah pernah diterbitkan di bulan yang sama otomatis dilewati (anti duplikat).
                </div>
              </div>
              <input
                type="month"
                value={genMonth}
                onChange={(e) => setGenMonth(e.target.value)}
                className="input-pill font-mono w-44"
              />
            </div>
          )}

          {state.monthlyRules.length === 0 ? (
            <div className="bento-card p-8 text-center text-xs text-[var(--text-muted)]">
              Belum ada aturan tagihan bulanan. {isAdmin ? 'Silakan tambahkan aturan pertama menggunakan formulir di atas.' : ''}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {state.monthlyRules.map((r) => {
                const eligibleCount = state.students.filter((s) =>
                  matchesStudentTarget(r.targetAll, r.targetClassIds, r.targetRoomIds, s)
                ).length;
                const alreadyCount = state.bills.filter(
                  (b) => b.monthlyRuleId === r.id && b.periodMonth === genMonth && b.status !== 'batal'
                ).length;
                return (
                  <div key={r.id} className="bento-card p-5 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="font-display font-bold text-[var(--text-primary)] flex items-center gap-2">
                          <span>{r.name}</span>
                          {!r.isActive && (
                            <span className="text-[10px] font-semibold text-[var(--accent-amber)]">(Nonaktif)</span>
                          )}
                        </div>
                        <div className="font-mono text-xs text-[var(--text-muted)]">{r.code} · Jatuh tempo tgl {r.dueDay}</div>
                      </div>
                      <div className="font-mono text-base font-bold text-[var(--accent-plum)]">{formatIDR(r.amount)}</div>
                    </div>
                    {r.notes && <p className="text-xs text-[var(--text-secondary)]">{r.notes}</p>}
                    <div className="text-[11px] text-[var(--text-muted)]">
                      Sasaran: {r.targetAll ? 'Semua Santri Aktif' : 'Kelas/Kamar terpilih (OR/AND)'} ({eligibleCount} santri) · Mulai {r.startDate}
                    </div>
                    {isAdmin && (
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--border)]">
                        <button
                          type="button"
                          onClick={() => toggleRuleActive(r)}
                          className="rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-1.5 text-[11px] font-medium hover:border-[var(--border-strong)] cursor-pointer"
                        >
                          {r.isActive ? 'Nonaktifkan' : 'Aktifkan'}
                        </button>
                        <MagneticButton
                          size="sm"
                          variant="mint"
                          disabled={!r.isActive || !genMonth}
                          onClick={() => generateBillsForRule(r)}
                        >
                          <CalendarPlus className="h-3.5 w-3.5" />
                          Terbitkan {genMonth} ({Math.max(eligibleCount - alreadyCount, 0)})
                        </MagneticButton>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {tab === 'nonbulanan' && (
        <div key="tab-nonbulanan" className="space-y-4 animate-fade-rise">
          {isAdmin && (
            <form onSubmit={createCatalogItem} className="bento-card p-5 space-y-3">
              <div>
                <h2 className="font-display text-base font-bold">1. Tambah Katalog Tagihan Nonbulanan</h2>
                <p className="text-xs text-[var(--text-muted)]">
                  Contoh: Uang Ujian, Daftar Ulang, Seragam, Kitab, atau Kegiatan Study Tour.
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
                <div className="lg:col-span-2">
                  <Field label="Nama Item Katalog">
                    <input value={newCatName} onChange={(e) => setNewCatName(e.target.value)} placeholder="Contoh: Kitab & Seragam" className="input-pill" required />
                  </Field>
                </div>
                <Field label="Kode (Opsional)">
                  <input value={newCatCode} onChange={(e) => setNewCatCode(e.target.value.toUpperCase())} placeholder="KTB" className="input-pill font-mono" />
                </Field>
                <Field label="Nominal Default (IDR)">
                  <input type="number" min={0} value={newCatAmount} onChange={(e) => setNewCatAmount(e.target.value)} className="input-pill font-mono" />
                </Field>
                <MagneticButton type="submit" variant="mint">
                  <Plus className="h-4 w-4" /> Tambah Katalog
                </MagneticButton>
              </div>
              <Field label="Catatan Katalog (Opsional)">
                <input value={newCatNotes} onChange={(e) => setNewCatNotes(e.target.value)} placeholder="Keterangan singkat..." className="input-pill" />
              </Field>
            </form>
          )}

          <div className="bento-card p-5 space-y-4">
            <h2 className="font-display text-base font-bold">2. Penugasan Massal Nonbulanan (Logika OR / AND)</h2>
            <p className="text-xs text-[var(--text-muted)]">
              Antar-kelas digabung <strong>OR</strong>, antar-kamar digabung <strong>OR</strong>, kombinasi kelas dan kamar digabung <strong>AND</strong>.
            </p>
            {!isAdmin ? (
              <p className="text-xs text-[var(--accent-amber)]">Hanya Admin yang dapat membuat penugasan tagihan baru.</p>
            ) : state.catalog.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-[var(--border-strong)] bg-[var(--surface-muted)] p-5 text-xs text-[var(--text-secondary)]">
                Belum ada item katalog. Tambahkan minimal 1 item katalog di formulir <strong>1. Tambah Katalog Tagihan Nonbulanan</strong> di atas.
              </div>
            ) : (
              <form onSubmit={assignNonMonthly} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <Field label="Katalog Tagihan">
                    <select
                      value={catId}
                      onChange={(e) => {
                        const nextId = e.target.value;
                        setCatId(nextId);
                        const item = state.catalog.find((c) => c.id === nextId);
                        if (item) {
                          setAssignAmount(String(item.defaultAmount));
                          if (!assignTitle.trim()) setAssignTitle(item.name);
                        }
                      }}
                      className="input-pill"
                    >
                      {state.catalog.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                    </select>
                  </Field>
                  <Field label="Judul Penugasan">
                    <input value={assignTitle} onChange={(e) => setAssignTitle(e.target.value)} placeholder="Contoh: Ujian Semester Genap" className="input-pill" />
                  </Field>
                  <Field label="Nominal (IDR)">
                    <input type="number" value={assignAmount} onChange={(e) => setAssignAmount(e.target.value)} className="input-pill font-mono" />
                  </Field>
                  <Field label="Jatuh Tempo">
                    <input type="date" value={assignDue} onChange={(e) => setAssignDue(e.target.value)} className="input-pill font-mono" />
                  </Field>
                </div>

                <label className="inline-flex items-center gap-2 text-xs font-medium cursor-pointer">
                  <input type="checkbox" checked={targetAll} onChange={(e) => setTargetAll(e.target.checked)} />
                  Targetkan seluruh santri aktif
                </label>

                {!targetAll && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface-muted)] p-3.5 space-y-2">
                      <div className="text-xs font-semibold">Pilih Kelas (OR)</div>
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
                      <div className="text-xs font-semibold">Pilih Kamar (OR · AND dengan Kelas)</div>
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
                )}

                <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[var(--border)]">
                  <div className="text-xs text-[var(--text-secondary)]">
                    Pratinjau sasaran cocok: <strong className="font-mono text-[var(--text-primary)]">{previewTargetCount} santri aktif</strong>
                  </div>
                  <MagneticButton type="submit" disabled={previewTargetCount === 0 || !catId}>
                    Terbitkan {previewTargetCount} Tagihan
                  </MagneticButton>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {tab === 'ubah_nominal' && (
        <div key="tab-ubah-nominal" className="space-y-4 animate-fade-rise">
          <div className="bento-card p-5 space-y-4">
            <h2 className="font-display text-base font-bold">Ubah Nominal Tagihan Bulanan (Pratinjau Dampak)</h2>
            <p className="text-xs text-[var(--text-muted)]">
              Sesuai keputusan final: keringanan persentase dihitung ulang dari <strong>nominal tagihan terbaru</strong>, dan kelebihan bayar akibat penurunan nominal otomatis masuk <strong>Deposit Santri</strong>.
            </p>
            {!isAdmin ? (
              <p className="text-xs text-[var(--accent-amber)]">Hanya Admin yang dapat mengubah nominal tagihan.</p>
            ) : (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <Field label="Aturan Tagihan">
                    <select value={ruleId} onChange={(e) => setRuleId(e.target.value)} className="input-pill">
                      {state.monthlyRules.map((r) => (
                        <option key={r.id} value={r.id}>{r.name} ({formatIDR(r.amount)})</option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Nominal Baru (IDR)">
                    <input type="number" value={newAmt} onChange={(e) => setNewAmt(e.target.value)} className="input-pill font-mono" />
                  </Field>
                  <Field label="Berlaku Mulai Bulan">
                    <input type="month" value={effFrom} onChange={(e) => setEffFrom(e.target.value)} className="input-pill font-mono" />
                  </Field>
                  <Field label="Catatan Perubahan">
                    <input value={changeNotes} onChange={(e) => setChangeNotes(e.target.value)} placeholder="Alasan perubahan..." className="input-pill" />
                  </Field>
                </div>

                <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface-muted)] p-4 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                  <div>
                    <div className="text-[var(--text-muted)]">Nominal Lama → Baru</div>
                    <div className="mt-0.5 font-mono font-bold">
                      {formatIDR(nominalPreview.oldAmount)} → {formatIDR(Number(newAmt) || 0)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[var(--text-muted)]">Tagihan Terdampak</div>
                    <div className="mt-0.5 font-mono font-bold">{nominalPreview.count} tagihan</div>
                  </div>
                  <div>
                    <div className="text-[var(--text-muted)]">Otomatis Jadi Deposit Santri</div>
                    <div className="mt-0.5 font-mono font-bold text-[var(--accent-mint)]">
                      {formatIDR(nominalPreview.excessToDeposit)}
                    </div>
                  </div>
                </div>

                <div className="flex justify-end">
                  <MagneticButton onClick={applyNominalChange} disabled={nominalPreview.count === 0}>
                    Terapkan Perubahan Nominal
                  </MagneticButton>
                </div>
              </>
            )}
          </div>

          <div className="bento-card p-5 space-y-2">
            <h3 className="font-display text-sm font-bold">Riwayat Perubahan Nominal</h3>
            <div className="divide-y divide-[var(--border)]">
              {state.nominalChanges.map((nc) => (
                <div
                  key={nc.id}
                  onClick={() =>
                    setDetailRow({
                      title: `Perubahan Nominal · ${nc.ruleName}`,
                      subtitle: `Berlaku mulai ${nc.effectiveFromMonth}`,
                      highlightLabel: 'Deposit Otomatis Terbentuk',
                      highlightValue: formatIDR(nc.totalDepositGenerated),
                      highlightTone: 'mint',
                      badge: `${nc.affectedBillCount} tagihan`,
                      badgeTone: 'plum',
                      fields: [
                        {label: 'Nominal Lama', value: formatIDR(nc.oldAmount), mono: true},
                        {label: 'Nominal Baru', value: formatIDR(nc.newAmount), mono: true, tone: 'coral'},
                        {label: 'Periode Mulai', value: nc.effectiveFromMonth, mono: true},
                        {label: 'Periode Selesai', value: nc.effectiveToMonth ?? 'Seterusnya', mono: true},
                        {label: 'Tagihan Terdampak', value: `${nc.affectedBillCount} tagihan`, mono: true},
                        {label: 'Diubah Oleh', value: nc.changedByName},
                        {label: 'Waktu Perubahan', value: formatDateWIB(nc.createdAt, true), mono: true, fullWidth: true},
                      ],
                      notes: nc.notes,
                    })
                  }
                  className="interactive-row px-2 -mx-2 rounded-xl py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs"
                >
                  <div>
                    <div className="font-medium text-[var(--text-primary)]">{nc.ruleName} · Mulai {nc.effectiveFromMonth}</div>
                    <div className="text-[var(--text-muted)]">{nc.notes} · {nc.changedByName}</div>
                  </div>
                  <div className="font-mono text-right">
                    <div>{formatIDR(nc.oldAmount)} → {formatIDR(nc.newAmount)}</div>
                    <div className="text-[var(--accent-mint)]">Deposit +{formatIDR(nc.totalDepositGenerated)}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>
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
    </div>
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

export const KeringananPage: React.FC<ModuleProps> = ({
  state,
  user,
  onUpdate,
  preselectedConcessionStudentId,
  onConsumePreselectedConcessionStudent,
}) => {
  const isAdmin = user.role === 'admin';
  const {notify} = useActionFeedback();
  const todayISO = useMemo(() => getLocalTodayISO(), []);

  // Tampilan awal: semua kolom kosong (kecuali jika dibuka dari tombol "Tambahkan Keringanan" di Detail Santri)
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
  const [detailRow, setDetailRow] = useState<RowDetailData | null>(null);
  const [detailStudent, setDetailStudent] = useState<Student | null>(null);

  // Filter tabel data keringanan santri
  const [tableSearch, setTableSearch] = useState('');
  const [tableStatusFilter, setTableStatusFilter] = useState<'all' | 'aktif' | 'nonaktif'>('all');
  const [tableCategoryFilter, setTableCategoryFilter] = useState<'all' | 'bulanan' | 'nonbulanan'>('all');

  const studentCardRef = useRef<HTMLDivElement>(null);
  const fieldsRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (preselectedConcessionStudentId && state.students.some((s) => s.id === preselectedConcessionStudentId)) {
      setStudentId(preselectedConcessionStudentId);
      setTargetKey('');
      setStartDate('');
      setEndDate('');
      setWarningField(null);
      onConsumePreselectedConcessionStudent?.();
    }
  }, [preselectedConcessionStudentId, state.students, onConsumePreselectedConcessionStudent]);

  useEffect(() => {
    if (!warningField) return;
    const t = window.setTimeout(() => setWarningField(null), 4200);
    return () => window.clearTimeout(t);
  }, [warningField]);

  const studentMap = useMemo(() => new Map(state.students.map((s) => [s.id, s])), [state.students]);
  const selectedStudent = studentId ? studentMap.get(studentId) ?? null : null;

  // Pilihan jenis tagihan = semua tagihan bulanan + nonbulanan katalog yang wajib dibayar santri terpilih
  const availableTargets = useMemo<ConcessionTargetOption[]>(() => {
    if (!selectedStudent) return [];
    const items: ConcessionTargetOption[] = [];
    const seenMonthly = new Set<string>();
    const seenCatalog = new Set<string>();

    // 1. Aturan bulanan aktif yang sesuai sasaran santri terpilih
    for (const r of state.monthlyRules) {
      if (
        r.isActive &&
        matchesStudentTarget(r.targetAll, r.targetClassIds, r.targetRoomIds, selectedStudent)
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

    // 2. Tagihan bulanan & nonbulanan katalog milik santri terpilih yang sudah terbit (belum batal)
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

  // Reset jenis tagihan bila santri berubah dan opsi sebelumnya tidak tersedia
  useEffect(() => {
    if (targetKey && !availableTargets.some((t) => t.key === targetKey)) {
      setTargetKey('');
      setStartDate('');
      setEndDate('');
    }
  }, [availableTargets, targetKey]);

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
      };

      const nextConcessions = [
        newRule,
        ...prev.concessions.filter((c) => {
          if (c.studentId !== selectedStudent.id || !c.isActive) return true;
          if (chosenTarget.monthlyRuleId && c.monthlyRuleId === chosenTarget.monthlyRuleId) return false;
          if (chosenTarget.catalogId && c.catalogId === chosenTarget.catalogId) return false;
          return true;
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
    }, 'Keringanan berhasil disimpan dan diterapkan sesuai masa berlaku.');

    // Kembalikan seluruh kolom ke keadaan kosong
    setStudentId('');
    setTargetKey('');
    setConType('');
    setVal('');
    setStartDate('');
    setEndDate('');
    setNotes('');
    setWarningField(null);
  };

  const toggleConcessionActive = (conId: string) => {
    if (!isAdmin) return;
    const target = state.concessions.find((c) => c.id === conId);
    if (!target) return;
    const nextActive = !target.isActive;

    onUpdate((prev) => {
      // Saat mengaktifkan kembali, matikan aturan aktif lain yang identik (1 aktif per santri per jenis tagihan)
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

      // Hitung ulang diskon pada tagihan belum lunas santri terkait
      const nextBills = prev.bills.map((b) => {
        if (b.studentId !== target.studentId || b.status === 'lunas' || b.status === 'batal') {
          return b;
        }
        const matchMonthly = target.monthlyRuleId && b.monthlyRuleId === target.monthlyRuleId;
        const matchCatalog = target.catalogId && b.catalogId === target.catalogId;
        if (!matchMonthly && !matchCatalog) return b;
        if (!nextActive) {
          return {...b, concessionAmount: 0};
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
  }, [state.concessions, tableSearch, tableStatusFilter, tableCategoryFilter, studentMap]);

  return (
    <div className="space-y-4 lg:space-y-5">
      <PageInfoCard
        icon={<Percent className="h-6 w-6" />}
        title="Potongan dan Keringanan"
        description="Maksimal 1 keringanan aktif per santri per jenis tagihan. Persentase selalu dihitung dari nominal tagihan terbaru yang berlaku."
        stats={[
          {
            label: 'Aturan Aktif',
            value: state.concessions.filter((c) => c.isActive).length,
            tone: 'mint',
            icon: <CheckCircle2 className="h-4 w-4" />,
          },
          {
            label: 'Persentase',
            value: state.concessions.filter((c) => c.concessionType === 'persentase').length,
            tone: 'plum',
            icon: <Percent className="h-4 w-4" />,
          },
          {
            label: 'Nominal Tetap',
            value: state.concessions.filter((c) => c.concessionType === 'nominal').length,
            icon: <Banknote className="h-4 w-4" />,
          },
        ]}
      />

      {isAdmin && (
        <form onSubmit={addConcession} className="bento-card p-5 space-y-4" noValidate>
          <div>
            <h2 className="font-display text-base font-bold">Tambah Keringanan Santri</h2>
            <p className="text-[11px] text-[var(--text-muted)]">
              Semua kolom wajib diisi kecuali Batas Akhir (boleh dikosongkan dan dapat dihentikan kapan saja).
            </p>
          </div>

          <div
            ref={studentCardRef}
            className={`space-y-2 rounded-2xl transition-all ${
              warningField === 'student' ? 'warning-highlight p-2.5 -m-2.5' : ''
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-[var(--text-secondary)]">Santri *</span>
              {selectedStudent ? (
                <span className="text-[11px] font-semibold text-[var(--accent-mint)] truncate">
                  Terpilih: {selectedStudent.fullName} ({selectedStudent.nis})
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
              activeOnly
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

            {/* Muncul setelah Jenis Tagihan dipilih: Tanggal Mulai & Batas Akhir */}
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
                  <Field label="Batas Akhir Keringanan (opsional)">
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
                  Untuk tagihan bulanan, keringanan otomatis berlaku mulai bulan pertama dari tanggal mulai walaupun belum genap 1 bulan penuh. Jika Batas Akhir dikosongkan, keringanan berlaku seterusnya sampai Anda menonaktifkannya.
                </p>
              </div>
            )}

            <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-end">
              <div className={`flex-1 ${warningField === 'notes' ? 'warning-highlight rounded-2xl p-1 -m-1' : ''}`}>
                <Field label="Keterangan *">
                  <input
                    value={notes}
                    onChange={(e) => {
                      setNotes(e.target.value);
                      if (warningField === 'notes') setWarningField(null);
                    }}
                    placeholder="Alasan pemberian keringanan (wajib diisi)..."
                    className="input-pill"
                  />
                </Field>
              </div>
              <MagneticButton type="submit" variant="primary">
                Simpan Keringanan
              </MagneticButton>
            </div>
          </div>
        </form>
      )}

      {/* Filter & Tabel Data Keringanan Santri */}
      <div className="bento-card p-3.5 sm:p-4 flex flex-col gap-3">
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
                <th className="py-3 px-3 font-semibold">Jenis Potongan</th>
                <th className="py-3 px-3 font-semibold text-right">Nominal</th>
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
                            {label: 'Nama Santri', value: displayName},
                            {label: 'NIS', value: st?.nis ?? '-', mono: true},
                            {label: 'Alamat', value: st?.address || '-'},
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
                          <span className="font-semibold text-[var(--text-primary)]">{displayName}</span>
                        </div>
                      </td>
                      <td className="py-3 px-3 text-[var(--text-secondary)] max-w-[180px]">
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
                      <td className="py-3 px-3 whitespace-nowrap text-[var(--text-secondary)]">
                        {c.concessionType === 'persentase' ? 'Persentase' : 'Nominal Tetap'}
                      </td>
                      <td
                        className={`py-3 px-3 text-right font-mono font-bold whitespace-nowrap ${
                          c.isActive ? 'text-[var(--accent-mint)]' : 'text-[var(--text-muted)] line-through'
                        }`}
                      >
                        {c.concessionType === 'persentase' ? `${c.value}%` : formatIDR(c.value)}
                      </td>
                      <td className="py-3 px-3 text-[var(--text-secondary)] max-w-[200px]">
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

      <StudentDetailSheet
        student={detailStudent}
        state={state}
        user={user}
        onClose={() => setDetailStudent(null)}
        hidePayButton
      />

      <RowDetailModal detail={detailRow} onClose={() => setDetailRow(null)} />
    </div>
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
  const [allocMap, setAllocMap] = useState<Record<string, number>>({});
  const [praAllocMap, setPraAllocMap] = useState<Record<string, number>>({});
  const [praMonth, setPraMonth] = useState(() => new Date().toISOString().slice(0, 7));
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

  const totalOpenAllocated = openBills.reduce(
    (s, b) => s + Math.min(allocMap[b.id] ?? 0, getBillRemaining(b)),
    0
  );
  const totalPraAllocated = unbilledMonthlyRules.reduce(
    (s, r) => s + Math.max(0, praAllocMap[praKey(r.id)] ?? 0),
    0
  );
  const totalAllocated = totalOpenAllocated + totalPraAllocated;
  const hasSelectedPraItems = totalPraAllocated > 0;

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

    const existingAllocations: PaymentAllocation[] = openBills
      .filter((b) => (allocMap[b.id] ?? 0) > 0)
      .map((b) => {
        const amt = Math.min(allocMap[b.id] ?? 0, getBillRemaining(b));
        const depPart = Math.min(amt, depPool);
        depPool -= depPart;
        return {
          billId: b.id,
          billTitle: b.title,
          periodMonth: b.periodMonth,
          amountCash: amt - depPart,
          amountDeposit: depPart,
        };
      });

    const estimatedBills: RpcEstimatedBillInput[] = [];
    const praAllocations: PaymentAllocation[] = [];
    for (const r of unbilledMonthlyRules) {
      const amt = Math.max(0, praAllocMap[praKey(r.id)] ?? 0);
      if (amt <= 0) continue;
      const tempId = makeId('pra');
      const clampedDay = String(Math.min(Math.max(r.dueDay || 10, 1), 28)).padStart(2, '0');
      const dueDate = `${praMonth}-${clampedDay}`;
      const depPart = Math.min(amt, depPool);
      depPool -= depPart;
      estimatedBills.push({
        temp_id: tempId,
        monthly_rule_id: r.id,
        title: `${r.name} (Estimasi)`,
        period_month: praMonth,
        amount: r.amount,
        due_date: dueDate,
      });
      praAllocations.push({
        billId: tempId,
        billTitle: `${r.name} (Estimasi)`,
        periodMonth: praMonth,
        amountCash: amt - depPart,
        amountDeposit: depPart,
      });
    }

    const allocations = [...existingAllocations, ...praAllocations];
    const finalNotes =
      estimatedBills.length > 0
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
      concessionAmount: 0,
      paidAmount: 0,
      dueDate: eb.due_date,
      status: 'belum_lunas',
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
      hasEstimatedMonthly: estimatedBills.length > 0,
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
    <div className="space-y-4 lg:space-y-5">
      <PageInfoCard
        icon={<CreditCard className="h-6 w-6" />}
        title="Catat Pembayaran"
        description="Pilih santri, alokasikan tagihan, gunakan deposit jika ada, lalu terbitkan bukti pembayaran resmi."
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
      />

      {!canPay ? (
        <div className="bento-card p-6 text-sm text-[var(--text-secondary)]">
          Peran Pimpinan bersifat lihat-saja untuk transaksi pembayaran. Gunakan menu Riwayat Transaksi untuk pengawasan.
        </div>
      ) : (
        <form onSubmit={handleSubmit} noValidate className="grid grid-cols-1 lg:grid-cols-12 gap-4 lg:gap-5">
          {/* Kolom Kiri: Pilih Santri + Tagihan + Pra-Terbit */}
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

            {/* Kartu Tagihan Terbuka */}
            <div
              ref={allocCardRef}
              className={`bento-card p-5 space-y-3 transition-all ${
                warningField === 'allocation' ? 'warning-highlight' : ''
              }`}
            >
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
                    return (
                      <div
                        key={b.id}
                        className={`rounded-2xl border p-3.5 transition-all ${
                          cur > 0 ? 'border-[var(--accent-mint)] bg-[var(--accent-mint-soft)]' : 'border-[var(--border)] bg-[var(--surface-muted)]'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <button type="button" onClick={() => toggleBill(b)} className="text-left cursor-pointer flex-1 min-w-0">
                            <div className="text-xs font-semibold text-[var(--text-primary)] leading-snug break-words">
                              {b.title} {b.periodMonth ? `· ${b.periodMonth}` : ''}
                            </div>
                            <div className="text-[11px] text-[var(--text-muted)]">
                              JT {b.dueDate} · Sisa {formatIDR(rem)}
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
                        Tagihan Bulanan Belum Diterbitkan (Estimasi)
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

                  <div className="rounded-xl border border-[var(--accent-amber)]/35 bg-[var(--accent-amber-soft)] p-3 text-[11px] leading-relaxed text-[var(--text-primary)] flex items-start gap-2">
                    <AlertTriangle className="h-4 w-4 shrink-0 text-[var(--accent-amber)] mt-0.5" />
                    <span>{PRA_TERBIT_DISCLAIMER}</span>
                  </div>

                  {unbilledMonthlyRules.length === 0 ? (
                    <p className="text-[11px] text-[var(--text-muted)] text-center py-2">
                      Semua aturan tagihan bulanan aktif untuk periode {praMonth} sudah diterbitkan.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {unbilledMonthlyRules.map((r) => {
                        const key = praKey(r.id);
                        const cur = praAllocMap[key] ?? 0;
                        return (
                          <div
                            key={key}
                            className={`rounded-2xl border border-dashed p-3 transition-all ${
                              cur > 0
                                ? 'border-[var(--accent-amber)] bg-[var(--accent-amber-soft)]'
                                : 'border-[var(--border-strong)] bg-[var(--surface-muted)]/60'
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
                                  <span className="inline-flex items-center gap-0.5 rounded-md bg-[var(--accent-amber-soft)] px-1.5 py-0.5 text-[9px] font-bold uppercase text-[var(--accent-amber)]">
                                    <Sparkles className="h-2.5 w-2.5" /> Estimasi
                                  </span>
                                </div>
                                <div className="text-[11px] text-[var(--text-muted)]">
                                  Tarif saat ini {formatIDR(r.amount)} · Belum diterbitkan Admin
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
        settings={state.settings}
        printMode={printMode}
        onChangePrintMode={setPrintMode}
        onClose={() => setLastReceipt(null)}
      />
    </div>
  );
};

/* ==========================================================================
   HALAMAN RIWAYAT TRANSAKSI & PEMBATALAN DENGAN PERSETUJUAN
   ========================================================================== */
export const RiwayatPembatalanPage: React.FC<ModuleProps> = ({state, user, onUpdate}) => {
  const [selectedReceipt, setSelectedReceipt] = useState<Payment | null>(null);
  const [printMode, setPrintMode] = useState<'a4' | '58' | '80'>('a4');
  const [cancelTarget, setCancelTarget] = useState<Payment | null>(null);
  const [reason, setReason] = useState('');

  const rows =
    user.role === 'petugas'
      ? state.payments.filter((p) => p.cashierId === user.id)
      : state.payments;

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
    <div className="space-y-4 lg:space-y-5">
      <PageInfoCard
        icon={<Receipt className="h-6 w-6" />}
        title="Riwayat Transaksi"
        description="Transaksi tidak pernah dihapus permanen. Pembatalan dilakukan lewat pengajuan alasan dan persetujuan Admin."
        stats={[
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
      />

      <div className="bento-card overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-[var(--border)] text-[var(--text-muted)]">
              <th className="py-3 px-4 font-medium">No. Bukti</th>
              <th className="py-3 px-4 font-medium">Santri</th>
              <th className="py-3 px-4 font-medium hidden md:table-cell">Metode</th>
              <th className="py-3 px-4 font-medium text-right">Nominal</th>
              <th className="py-3 px-4 font-medium">Status</th>
              <th className="py-3 px-4 font-medium text-right">Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border)]">
            {rows.map((p) => (
              <tr key={p.id} className="interactive-row" onClick={() => setSelectedReceipt(p)}>
                <td className="py-3 px-4 font-mono">
                  <div className="font-medium text-[var(--text-primary)]">{p.receiptNo}</div>
                  <div className="text-[10px] text-[var(--text-muted)]">{formatDateWIB(p.paidAt, true)}</div>
                </td>
                <td className="py-3 px-4">
                  <div className="font-medium">{p.studentName}</div>
                  <div className="text-[11px] text-[var(--text-muted)]">{p.cashierName}</div>
                </td>
                <td className="py-3 px-4 hidden md:table-cell capitalize">{p.method}</td>
                <td className="py-3 px-4 text-right font-mono font-semibold tabular-nums">
                  {formatIDR(p.cashAmount + p.depositUsed)}
                </td>
                <td className="py-3 px-4">
                  <span className={`font-semibold uppercase ${p.status === 'sah' ? 'text-[var(--accent-mint)]' : 'text-[var(--accent-danger)]'}`}>
                    {p.status}
                  </span>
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
            ))}
          </tbody>
        </table>
      </div>

      <ReceiptSheet
        payment={selectedReceipt}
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
            <span>Transaksi tidak dihapus. Jika disetujui Admin, bukti tetap tersimpan dengan tanda BATAL dan kewajiban santri dipulihkan.</span>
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
    </div>
  );
};

/* Komponen Cetak Bukti Pembayaran (A4 / Thermal 58mm / Thermal 80mm) */
const ReceiptSheet: React.FC<{
  payment: Payment | null;
  settings: AppStateSnapshot['settings'];
  printMode: 'a4' | '58' | '80';
  onChangePrintMode: (m: 'a4' | '58' | '80') => void;
  onClose: () => void;
}> = ({payment, settings, printMode, onChangePrintMode, onClose}) => (
  <BottomSheet open={Boolean(payment)} onClose={onClose} title="Bukti Pembayaran Resmi" subtitle="Mendukung cetak PDF/A4 dan Struk Thermal 58mm / 80mm">
    {payment && (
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
              <div className="mt-2 inline-flex items-center gap-1 rounded-full bg-red-100 px-3 py-0.5 text-xs font-bold text-red-700">
                <Ban className="h-3 w-3" /> TRANSAKSI DIBATALKAN
              </div>
            )}
          </div>
          <div className="py-3 space-y-1 border-b border-dashed border-neutral-300 font-mono">
            <div className="flex justify-between"><span>No. Bukti</span><span className="font-bold">{payment.receiptNo}</span></div>
            <div className="flex justify-between"><span>Waktu</span><span>{formatDateWIB(payment.paidAt, true)}</span></div>
            <div className="flex justify-between"><span>Santri</span><span className="font-sans font-semibold">{payment.studentName}</span></div>
            <div className="flex justify-between"><span>NIS</span><span>{payment.studentNis}</span></div>
            <div className="flex justify-between"><span>Petugas</span><span className="font-sans">{payment.cashierName}</span></div>
            <div className="flex justify-between"><span>Metode</span><span className="capitalize">{payment.method}</span></div>
          </div>
          <div className="py-3 space-y-1.5 border-b border-dashed border-neutral-300">
            {payment.allocations.map((a, i) => (
              <div key={i} className="flex justify-between gap-2">
                <span>{a.billTitle} {a.periodMonth ? `(${a.periodMonth})` : ''}</span>
                <span className="font-mono font-semibold">{formatIDR(a.amountCash + a.amountDeposit)}</span>
              </div>
            ))}
          </div>
          <div className="py-3 space-y-1 font-mono">
            <div className="flex justify-between"><span>Deposit Terpakai</span><span>{formatIDR(payment.depositUsed)}</span></div>
            <div className="flex justify-between text-sm font-bold"><span>Total Dibayar</span><span>{formatIDR(payment.cashAmount + payment.depositUsed)}</span></div>
          </div>
          {payment.hasEstimatedMonthly && (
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
