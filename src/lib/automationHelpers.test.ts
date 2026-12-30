import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildBillsForNewStudent,
  computeAutoPublishCatchUpBills,
  computeFirstAutoPublishDate,
  evaluateEmergencyEditApproval,
  getMandatoryEnrollmentBills,
  isManualPublishBeforeAutoDay,
  isMonthlyRuleAutoLocked,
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
