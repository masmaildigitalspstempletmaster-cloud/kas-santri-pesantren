import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildBillsForNewStudent,
  buildUpcomingMonthlyPeriods,
  computeAutoPublishCatchUpBills,
  computeFirstAutoPublishDate,
  computeMonthlyConcessionDiscount,
  computePaymentEstimateState,
  evaluateEmergencyEditApproval,
  formatDisplayBillTitle,
  getCatalogNominalChangePolicy,
  getEffectiveMonthlyAmountForMonth,
  getMandatoryEnrollmentBills,
  getMonthlyNominalChangePolicy,
  isBillEstimateStatus,
  isManualPublishBeforeAutoDay,
  isMonthlyRuleAutoLocked,
  isPeriodCoveredByAutoPublish,
  validateCatalogAutoPublishConfig,
  validateMonthlyAutoPublishConfig,
} from './automationHelpers';
import type {Bill, BillCatalogItem, MonthlyBillingRule, Student, UserProfile} from '../types';

const sampleRule: MonthlyBillingRule = {
  id: 'mr-1',
  code: 'SPP',
  name: 'SPP Bulanan',
  dueDay: 5,
  startDate: '2027-01-10',
  amount: 350000,
  targetAll: true,
  targetClassIds: [],
  targetRoomIds: [],
  notes: '',
  isActive: true,
  autoPublish: true,
  autoPublishDay: 1,
  autoPublishUntilMonth: '2027-06',
};

const sampleCatalog: BillCatalogItem = {
  id: 'cat-1',
  code: 'DFU',
  name: 'Daftar Ulang',
  defaultAmount: 500000,
  isActive: true,
  notes: '',
  autoPublish: true,
  autoPublishDate: '2026-12-20',
  dueDate: '2027-01-15',
  targetAll: true,
  targetClassIds: [],
  targetRoomIds: [],
};

test('computeFirstAutoPublishDate matches B.5 example strictly after startDate', () => {
  const first = computeFirstAutoPublishDate({
    startDate: '2027-01-10',
    dueDay: 5,
    autoPublishDay: 1,
  });
  assert.deepEqual(first, {
    date: '2027-02-01',
    periodMonth: '2027-02',
    dueDate: '2027-02-05',
  });
});

test('computeFirstAutoPublishDate uses same month when autoPublishDay is after startDate', () => {
  const first = computeFirstAutoPublishDate({
    startDate: '2027-01-01',
    dueDay: 10,
    autoPublishDay: 5,
  });
  assert.deepEqual(first, {
    date: '2027-01-05',
    periodMonth: '2027-01',
    dueDate: '2027-01-10',
  });
});

test('validateMonthlyAutoPublishConfig rejects autoPublishDay >= dueDay and early untilMonth', () => {
  const invalidDay = validateMonthlyAutoPublishConfig({
    startDate: '2027-01-10',
    dueDay: 5,
    autoPublish: true,
    autoPublishDay: 5,
    autoPublishUntilMonth: '2027-06',
  });
  assert.equal(invalidDay.valid, false);
  assert.ok(invalidDay.errors.autoPublishDay);

  const invalidUntil = validateMonthlyAutoPublishConfig({
    startDate: '2027-01-10',
    dueDay: 5,
    autoPublish: true,
    autoPublishDay: 1,
    autoPublishUntilMonth: '2027-01',
  });
  assert.equal(invalidUntil.valid, false);
  assert.ok(invalidUntil.errors.autoPublishUntilMonth);
});

test('validateCatalogAutoPublishConfig rejects publish date after due date', () => {
  const res = validateCatalogAutoPublishConfig({
    autoPublish: true,
    autoPublishDate: '2027-02-10',
    dueDate: '2027-02-05',
  });
  assert.equal(res.valid, false);
  assert.ok(res.errors.autoPublishDate);
});

test('isMonthlyRuleAutoLocked locks rule until end of autoPublishUntilMonth', () => {
  assert.equal(isMonthlyRuleAutoLocked(sampleRule, '2027-03-15'), true);
  assert.equal(isMonthlyRuleAutoLocked(sampleRule, '2027-06-30'), true);
  assert.equal(isMonthlyRuleAutoLocked(sampleRule, '2027-07-01'), false);
});

test('isManualPublishBeforeAutoDay detects early manual publish', () => {
  const rule = {...sampleRule, autoPublishDay: 10, dueDay: 20, startDate: '2026-07-01'};
  assert.equal(isManualPublishBeforeAutoDay(rule, '2026-12', '2026-12-05'), true);
  assert.equal(isManualPublishBeforeAutoDay(rule, '2026-12', '2026-12-10'), false);
});

test('getMandatoryEnrollmentBills only includes current month monthly bills and issued non-monthly', () => {
  const existingBills: Bill[] = [
    {
      id: 'b-prev',
      studentId: 's-old',
      academicYearId: 'ay-1',
      category: 'bulanan',
      monthlyRuleId: 'mr-prev',
      title: 'SPP Lama',
      periodMonth: '2026-11',
      baseAmount: 200000,
      latestAmount: 200000,
      concessionAmount: 0,
      paidAmount: 0,
      dueDate: '2026-11-10',
      status: 'belum_lunas',
    },
    {
      id: 'b-now',
      studentId: 's-old',
      academicYearId: 'ay-1',
      category: 'bulanan',
      monthlyRuleId: 'mr-now',
      title: 'SPP Desember',
      periodMonth: '2026-12',
      baseAmount: 300000,
      latestAmount: 300000,
      concessionAmount: 0,
      paidAmount: 0,
      dueDate: '2026-12-10',
      status: 'belum_lunas',
    },
  ];
  const monthlyRules: MonthlyBillingRule[] = [
    {...sampleRule, id: 'mr-prev', name: 'SPP Lama', autoPublish: false, startDate: '2026-07-01'},
    {...sampleRule, id: 'mr-now', name: 'SPP Desember', amount: 300000, autoPublish: false, startDate: '2026-07-01'},
  ];

  const list = getMandatoryEnrollmentBills({
    state: {monthlyRules, catalog: [sampleCatalog], bills: existingBills},
    classId: 'c1',
    roomId: 'r1',
    todayISO: '2026-12-29',
  });

  assert.equal(list.length, 2);
  assert.equal(list[0].title, 'SPP Desember');
  assert.equal(list[1].title, 'Daftar Ulang');
});

test('buildBillsForNewStudent and computeAutoPublishCatchUpBills prevent duplicates', () => {
  const student: Student = {
    id: 's-new',
    nik: '3201010101010001',
    nis: 'PPS26120001',
    fullName: 'Santri Baru',
    gender: 'L',
    qrToken: 'qr-1',
    address: 'Bandung',
    classId: 'c1',
    roomId: 'r1',
    entryYear: 2026,
    guardianName: 'Wali',
    guardianPhone: '0812',
    status: 'aktif',
    depositBalance: 0,
  };
  let seq = 0;
  const makeBillId = () => `b-${++seq}`;
  const state = {
    students: [student],
    monthlyRules: [{...sampleRule, startDate: '2026-12-01', autoPublishDay: 2, dueDay: 10}],
    catalog: [sampleCatalog],
    bills: [] as Bill[],
    activeYearId: 'ay-1',
    academicYears: [{id: 'ay-1', name: '2026/2027', startDate: '2026-07-01', endDate: '2027-06-30', isActive: true}],
  };

  const firstEnroll = buildBillsForNewStudent({student, state, todayISO: '2026-12-29', makeBillId});
  assert.equal(firstEnroll.length, 2);

  const catchUp = computeAutoPublishCatchUpBills({
    state: {...state, bills: firstEnroll},
    todayISO: '2026-12-29',
    makeBillId,
  });
  assert.equal(catchUp.newBills.length, 0);
});

test('evaluateEmergencyEditApproval requires ALL active pimpinan + 2 distinct active petugas', () => {
  const users: Pick<UserProfile, 'id' | 'role' | 'isActive'>[] = [
    {id: 'p1', role: 'pimpinan', isActive: true},
    {id: 'p2', role: 'pimpinan', isActive: true},
    {id: 't1', role: 'petugas', isActive: true},
    {id: 't2', role: 'petugas', isActive: true},
    {id: 't3', role: 'petugas', isActive: false},
  ];

  const partial = evaluateEmergencyEditApproval({
    users,
    request: {
      approvals: [
        {approverId: 'p1', approverName: 'P1', approverRole: 'pimpinan', approvedAt: ''},
        {approverId: 't1', approverName: 'T1', approverRole: 'petugas', approvedAt: ''},
        {approverId: 't2', approverName: 'T2', approverRole: 'petugas', approvedAt: ''},
      ],
    },
  });
  assert.equal(partial.isReadyToExecute, false);
  assert.equal(partial.approvedPimpinanIds.length, 1);
  assert.equal(partial.requiredPimpinanCount, 2);

  const full = evaluateEmergencyEditApproval({
    users,
    request: {
      approvals: [
        {approverId: 'p1', approverName: 'P1', approverRole: 'pimpinan', approvedAt: ''},
        {approverId: 'p2', approverName: 'P2', approverRole: 'pimpinan', approvedAt: ''},
        {approverId: 't1', approverName: 'T1', approverRole: 'petugas', approvedAt: ''},
        {approverId: 't2', approverName: 'T2', approverRole: 'petugas', approvedAt: ''},
      ],
    },
  });
  assert.equal(full.isReadyToExecute, true);
});

test('getEffectiveMonthlyAmountForMonth keeps locked tariff until pendingEffectiveFromMonth', () => {
  const ruleWithPending = {
    ...sampleRule,
    amount: 350000,
    pendingAmount: 400000,
    pendingEffectiveFromMonth: '2027-07',
  };
  assert.equal(getEffectiveMonthlyAmountForMonth(ruleWithPending, '2027-03'), 350000);
  assert.equal(getEffectiveMonthlyAmountForMonth(ruleWithPending, '2027-06'), 350000);
  assert.equal(getEffectiveMonthlyAmountForMonth(ruleWithPending, '2027-07'), 400000);
  assert.equal(getEffectiveMonthlyAmountForMonth(ruleWithPending, '2027-12'), 400000);
});

test('isPeriodCoveredByAutoPublish and dynamic estimate state clear (Estimasi) cleanly', () => {
  const activeAutoRule: MonthlyBillingRule = {
    ...sampleRule,
    startDate: '2026-12-01',
    dueDay: 10,
    autoPublishDay: 1,
    autoPublishUntilMonth: '2027-06',
  };
  assert.equal(isPeriodCoveredByAutoPublish(activeAutoRule, '2027-03'), true);
  assert.equal(isPeriodCoveredByAutoPublish(activeAutoRule, '2027-06'), true);
  assert.equal(isPeriodCoveredByAutoPublish(activeAutoRule, '2027-07'), false);

  const billInsideAuto: Bill = {
    id: 'b-auto',
    studentId: 's1',
    academicYearId: 'ay1',
    category: 'bulanan',
    monthlyRuleId: activeAutoRule.id,
    title: 'SPP Bulanan (Estimasi)',
    periodMonth: '2027-03',
    baseAmount: 350000,
    latestAmount: 350000,
    concessionAmount: 0,
    paidAmount: 350000,
    dueDate: '2027-03-10',
    status: 'lunas',
    isEstimate: true,
  };
  const billAfterAuto: Bill = {
    ...billInsideAuto,
    id: 'b-future',
    periodMonth: '2027-08',
    dueDate: '2027-08-10',
  };

  assert.equal(isBillEstimateStatus(billInsideAuto, [activeAutoRule]), false);
  assert.equal(isBillEstimateStatus(billAfterAuto, [activeAutoRule]), true);
  assert.equal(formatDisplayBillTitle('SPP Bulanan (Estimasi)', false), 'SPP Bulanan');
  assert.equal(formatDisplayBillTitle('SPP Bulanan', true), 'SPP Bulanan (Estimasi)');

  const paymentOnlyAuto = computePaymentEstimateState(
    {
      allocations: [{billId: 'b-auto', billTitle: 'SPP Bulanan (Estimasi)', periodMonth: '2027-03', amountCash: 350000, amountDeposit: 0}],
      hasEstimatedMonthly: true,
      notes: '[ESTIMASI] Lunas awal · Tagihan bulanan belum diterbitkan Admin; nominal dapat menyesuaikan saat terbit resmi.',
    },
    [billInsideAuto, billAfterAuto],
    [activeAutoRule]
  );
  assert.equal(paymentOnlyAuto.hasAnyEstimate, false);
  assert.deepEqual(paymentOnlyAuto.allocationIsEstimate, [false]);
  assert.equal(paymentOnlyAuto.cleanedNotes, 'Lunas awal');

  const paymentMixed = computePaymentEstimateState(
    {
      allocations: [
        {billId: 'b-auto', billTitle: 'SPP Bulanan (Estimasi)', periodMonth: '2027-03', amountCash: 350000, amountDeposit: 0},
        {billId: 'b-future', billTitle: 'SPP Bulanan (Estimasi)', periodMonth: '2027-08', amountCash: 350000, amountDeposit: 0},
      ],
      hasEstimatedMonthly: true,
      notes: '[ESTIMASI] Bayar 2 bulan',
    },
    [billInsideAuto, billAfterAuto],
    [activeAutoRule]
  );
  assert.equal(paymentMixed.hasAnyEstimate, true);
  assert.deepEqual(paymentMixed.allocationIsEstimate, [false, true]);
});

test('getMonthlyNominalChangePolicy and getCatalogNominalChangePolicy enforce A.8 and #5', () => {
  const mPolicy = getMonthlyNominalChangePolicy({
    rule: sampleRule,
    bills: [],
    todayISO: '2027-02-15',
  });
  assert.equal(mPolicy.isAutoLockedNow, true);
  assert.equal(mPolicy.minEffectiveMonth, '2027-07');
  assert.match(mPolicy.confirmationSummary, /Juni 2027/);
  assert.match(mPolicy.confirmationSummary, /Juli 2027/);
  assert.match(mPolicy.confirmationSummary, /1 Jun 2027/);

  const blockedCat = getCatalogNominalChangePolicy({
    catalog: {...sampleCatalog, autoPublish: true, autoPublishDate: '2027-01-20'},
    bills: [],
    todayISO: '2027-01-10',
  });
  assert.equal(blockedCat.blockedByAutoSchedule, true);

  const openCat = getCatalogNominalChangePolicy({
    catalog: {...sampleCatalog, autoPublish: true, autoPublishDate: '2026-12-20'},
    bills: [],
    todayISO: '2027-01-10',
  });
  assert.equal(openCat.blockedByAutoSchedule, false);
  assert.match(openCat.confirmationSummary, /20 Des 2026/);
});

test('computeMonthlyConcessionDiscount and buildUpcomingMonthlyPeriods work cleanly', () => {
  const disc = computeMonthlyConcessionDiscount({
    concessions: [
      {
        id: 'c1',
        billCategory: 'bulanan',
        monthlyRuleId: 'mr-1',
        billName: 'SPP Bulanan',
        studentId: 's1',
        targetLabel: 'Santri',
        concessionType: 'persentase',
        value: 20,
        startDate: '2027-01-01',
        endDate: '2027-06-30',
        isActive: true,
        notes: 'Beasiswa',
      },
    ],
    monthlyRuleId: 'mr-1',
    studentId: 's1',
    baseAmount: 350000,
    periodMonth: '2027-03',
  });
  assert.equal(disc, 70000);

  const outOfRange = computeMonthlyConcessionDiscount({
    concessions: [
      {
        id: 'c1',
        billCategory: 'bulanan',
        monthlyRuleId: 'mr-1',
        billName: 'SPP Bulanan',
        studentId: 's1',
        targetLabel: 'Santri',
        concessionType: 'persentase',
        value: 20,
        startDate: '2027-01-01',
        endDate: '2027-06-30',
        isActive: true,
        notes: 'Beasiswa',
      },
    ],
    monthlyRuleId: 'mr-1',
    studentId: 's1',
    baseAmount: 350000,
    periodMonth: '2027-08',
  });
  assert.equal(outOfRange, 0);

  const periods = buildUpcomingMonthlyPeriods('2026-12', 12);
  assert.equal(periods.length, 12);
  assert.equal(periods[0], '2026-12');
  assert.equal(periods[11], '2027-11');
});

