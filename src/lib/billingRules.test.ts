import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canDeactivateConcession,
  computeBillConcessionUpdate,
  computeWaiverFromRemainingObligation,
  evaluateConcessionAutoDeactivation,
  getBillDisplayStatus,
  getConcessionInactiveLabel,
  isBillEligibleForConcession,
  isBillOverdueForWaiver,
  isCatalogPublishedOrAutomated,
  isConcessionRuleWaiver,
  isMonthlyRulePublishedOrAutomated,
  validateArrearsWaiverForm,
  validateCatalogAutoSetupForm,
  validateHandoverSubmission,
  validateManualBillForm,
  validateMonthlyAutoSetupForm,
  validateNominalChangeForm,
  validateNonMonthlyPublishDueDate,
} from './billingRules';
import {computeFirstAutoPublishDate, validateCatalogAutoPublishConfig} from './automationHelpers';
import {validateNonMonthlyCatalogForm} from './paymentHelpers';

test('validateManualBillForm requires all fields except notes and rejects dueDate <= createdDate', () => {
  assert.equal(
    validateManualBillForm({studentId: '', title: 'Seragam', amount: '100000', createdDate: '2026-01-10', dueDate: '2026-01-15'}).valid,
    false
  );
  assert.equal(
    validateManualBillForm({studentId: 's1', title: 'Seragam', amount: '100000', createdDate: '', dueDate: '2026-01-15'}).valid,
    false
  );
  assert.equal(
    validateManualBillForm({studentId: 's1', title: 'Seragam', amount: '100000', createdDate: '2026-01-10', dueDate: '2026-01-10'}).valid,
    false
  );
  assert.equal(
    validateManualBillForm({studentId: 's1', title: 'Seragam', amount: '100000', createdDate: '2026-01-10', dueDate: '2026-01-09'}).valid,
    false
  );
  assert.equal(
    validateManualBillForm({studentId: 's1', title: 'Seragam', amount: '100000', createdDate: '2026-01-10', dueDate: '2026-01-11'}).valid,
    true
  );
});

test('computeFirstAutoPublishDate allows same month when autoPublishDay >= startDate day', () => {
  const sameDay = computeFirstAutoPublishDate({startDate: '2027-01-05', dueDay: 10, autoPublishDay: 5});
  assert.equal(sameDay?.date, '2027-01-05');
  assert.equal(sameDay?.periodMonth, '2027-01');

  const laterDay = computeFirstAutoPublishDate({startDate: '2027-01-03', dueDay: 10, autoPublishDay: 5});
  assert.equal(laterDay?.date, '2027-01-05');

  const passedDay = computeFirstAutoPublishDate({startDate: '2027-01-08', dueDay: 10, autoPublishDay: 5});
  assert.equal(passedDay?.date, '2027-02-05');
});

test('validateNonMonthlyCatalogForm & auto config enforce createdDate <= autoPublishDate <= dueDate', () => {
  assert.equal(
    validateNonMonthlyCatalogForm({name: 'Ujian', code: 'UJN', defaultAmount: '50000', createdDate: ''}).valid,
    false
  );
  assert.equal(
    validateCatalogAutoPublishConfig({
      autoPublish: true,
      createdDate: '2026-05-10',
      autoPublishDate: '2026-05-09',
      dueDate: '2026-05-15',
    }).valid,
    false
  );
  assert.equal(
    validateCatalogAutoPublishConfig({
      autoPublish: true,
      createdDate: '2026-05-10',
      autoPublishDate: '2026-05-10',
      dueDate: '2026-05-09',
    }).valid,
    false
  );
  assert.equal(
    validateCatalogAutoPublishConfig({
      autoPublish: true,
      createdDate: '2026-05-10',
      autoPublishDate: '2026-05-10',
      dueDate: '2026-05-10',
    }).valid,
    true
  );
});

test('validateNonMonthlyPublishDueDate rejects due dates before catalog creation date', () => {
  assert.equal(validateNonMonthlyPublishDueDate({dueDate: '2026-04-09', catalogCreatedDate: '2026-04-10'}).valid, false);
  assert.equal(validateNonMonthlyPublishDueDate({dueDate: '2026-04-10', catalogCreatedDate: '2026-04-10'}).valid, true);
});

test('validateMonthlyAutoSetupForm & validateCatalogAutoSetupForm check required confirmation and dates', () => {
  assert.equal(
    validateMonthlyAutoSetupForm({
      autoCreatedDate: '2026-06-01',
      ruleCreatedDate: '2026-06-02',
      ruleStartDate: '2026-06-02',
      dueDay: 10,
      autoPublishDay: '5',
      autoPublishUntilMonth: '2026-12',
      confirmed: true,
    }).valid,
    false
  );
  assert.equal(
    validateMonthlyAutoSetupForm({
      autoCreatedDate: '2026-06-02',
      ruleCreatedDate: '2026-06-02',
      ruleStartDate: '2026-06-02',
      dueDay: 10,
      autoPublishDay: '5',
      autoPublishUntilMonth: '2026-12',
      confirmed: false,
    }).valid,
    false
  );
  assert.equal(
    validateCatalogAutoSetupForm({
      autoCreatedDate: '2026-06-02',
      catalogCreatedDate: '2026-06-01',
      autoPublishDate: '2026-06-03',
      dueDate: '2026-06-02',
      targetAll: true,
      classCount: 0,
      roomCount: 0,
      confirmed: true,
    }).valid,
    false
  );
});

test('validateNominalChangeForm enforces today date, different amount, notes, and confirmation', () => {
  assert.equal(
    validateNominalChangeForm({
      selectedId: 'r1',
      changeDate: '2026-06-01',
      todayISO: '2026-06-02',
      currentAmount: 300000,
      newAmountRaw: '350000',
      notes: 'Penyesuaian',
      confirmed: true,
      label: 'aturan tagihan bulanan',
    }).valid,
    false
  );
  assert.equal(
    validateNominalChangeForm({
      selectedId: 'r1',
      changeDate: '2026-06-02',
      todayISO: '2026-06-02',
      currentAmount: 300000,
      newAmountRaw: '300000',
      notes: 'Sama',
      confirmed: true,
      label: 'aturan tagihan bulanan',
    }).valid,
    false
  );
  assert.equal(
    validateNominalChangeForm({
      selectedId: 'r1',
      changeDate: '2026-06-02',
      todayISO: '2026-06-02',
      currentAmount: 300000,
      newAmountRaw: '350000',
      notes: '   ',
      confirmed: true,
      label: 'aturan tagihan bulanan',
    }).valid,
    false
  );
  assert.equal(
    validateNominalChangeForm({
      selectedId: 'r1',
      changeDate: '2026-06-02',
      todayISO: '2026-06-02',
      currentAmount: 300000,
      newAmountRaw: '350000',
      notes: 'Kenaikan resmi semester baru',
      confirmed: true,
      label: 'aturan tagihan bulanan',
    }).valid,
    true
  );
});

test('Keringanan eligibility allows only published or automated rules/catalogs', () => {
  const bills = [
    {category: 'bulanan' as const, monthlyRuleId: 'mr1', status: 'belum_lunas' as const, studentId: 's1'},
    {category: 'nonbulanan' as const, catalogId: 'c1', status: 'lunas' as const, studentId: 's1'},
  ];
  assert.equal(isMonthlyRulePublishedOrAutomated({id: 'mr1', autoPublish: false}, bills, 's1'), true);
  assert.equal(isMonthlyRulePublishedOrAutomated({id: 'mr1', autoPublish: false}, bills, 's2'), false);
  assert.equal(isMonthlyRulePublishedOrAutomated({id: 'mr2', autoPublish: true}, bills, 's2'), true);
  assert.equal(isMonthlyRulePublishedOrAutomated({id: 'mr3', autoPublish: false}, bills), false);

  assert.equal(isCatalogPublishedOrAutomated({id: 'c1', autoPublish: false}, bills, 's1'), true);
  assert.equal(isCatalogPublishedOrAutomated({id: 'c1', autoPublish: false}, bills, 's2'), false);
  assert.equal(isCatalogPublishedOrAutomated({id: 'c2', autoPublish: true}, bills, 's2'), true);
  assert.equal(isCatalogPublishedOrAutomated({id: 'c3', autoPublish: false}, bills), false);
});

test('getBillDisplayStatus distinguishes Dibebaskan, Dipotong Sebagian, Tunggakan, and Lunas', () => {
  assert.equal(
    getBillDisplayStatus(
      {latestAmount: 300000, concessionAmount: 300000, paidAmount: 0, status: 'lunas', dueDate: '2026-08-10'},
      '2026-12-31'
    ).key,
    'dibebaskan'
  );
  const partialFuture = getBillDisplayStatus(
    {latestAmount: 300000, concessionAmount: 100000, paidAmount: 0, status: 'belum_lunas', dueDate: '2027-01-20'},
    '2026-12-31'
  );
  assert.equal(partialFuture.key, 'dipotong_sebagian');
  assert.equal(partialFuture.label, 'Dipotong Sebagian');
  assert.equal(partialFuture.isPartiallyDiscounted, true);

  const partialOverdue = getBillDisplayStatus(
    {latestAmount: 300000, concessionAmount: 100000, paidAmount: 0, status: 'belum_lunas', dueDate: '2026-08-10'},
    '2026-12-31'
  );
  assert.equal(partialOverdue.key, 'tunggakan');
  assert.equal(partialOverdue.isPartiallyDiscounted, true);

  const paidWithDiscount = getBillDisplayStatus(
    {latestAmount: 300000, concessionAmount: 100000, paidAmount: 200000, status: 'lunas', dueDate: '2026-08-10'},
    '2026-12-31'
  );
  assert.equal(paidWithDiscount.key, 'lunas');
  assert.equal(paidWithDiscount.isPartiallyDiscounted, true);
});

test('computeBillConcessionUpdate and validateArrearsWaiverForm work safely', () => {
  const full = computeBillConcessionUpdate(
    {latestAmount: 250000, paidAmount: 0, status: 'belum_lunas'},
    'bebaskan',
    'persentase',
    100
  );
  assert.equal(full.concessionAmount, 250000);
  assert.equal(full.nextStatus, 'lunas');
  assert.equal(full.isFullWaiver, true);

  const capped = computeBillConcessionUpdate(
    {latestAmount: 250000, paidAmount: 100000, status: 'sebagian'},
    'potong_sebagian',
    'nominal',
    200000
  );
  assert.equal(capped.concessionAmount, 150000);
  assert.equal(capped.netAmount, 100000);
  assert.equal(capped.nextStatus, 'lunas');
  assert.equal(capped.isFullWaiver, false);

  assert.equal(
    validateArrearsWaiverForm({
      studentId: 's1',
      selectedBillCount: 0,
      mode: 'bebaskan',
      discountType: 'persentase',
      valueRaw: '',
      notes: 'Kurang mampu',
    }).valid,
    false
  );
  assert.equal(
    validateArrearsWaiverForm({
      studentId: 's1',
      selectedBillCount: 2,
      mode: 'potong_sebagian',
      discountType: 'persentase',
      valueRaw: '120',
      notes: 'Kurang mampu',
    }).valid,
    false
  );
  assert.equal(
    validateArrearsWaiverForm({
      studentId: 's1',
      selectedBillCount: 2,
      mode: 'bebaskan',
      discountType: 'persentase',
      valueRaw: '',
      notes: 'Kurang mampu',
    }).valid,
    true
  );
});

test('isBillOverdueForWaiver and isBillEligibleForConcession strictly partition future vs overdue unpaid bills', () => {
  const today = '2026-06-15';
  const overdueUnpaid = {
    latestAmount: 300000,
    concessionAmount: 50000,
    paidAmount: 0,
    status: 'belum_lunas' as const,
    dueDate: '2026-06-10',
  };
  const futureUnpaid = {
    latestAmount: 300000,
    concessionAmount: 0,
    paidAmount: 0,
    status: 'belum_lunas' as const,
    dueDate: '2026-06-20',
  };
  const dueTodayUnpaid = {
    latestAmount: 300000,
    concessionAmount: 0,
    paidAmount: 0,
    status: 'belum_lunas' as const,
    dueDate: '2026-06-15',
  };
  const futurePartialPaid = {
    latestAmount: 300000,
    concessionAmount: 0,
    paidAmount: 100000,
    status: 'sebagian' as const,
    dueDate: '2026-06-20',
  };
  const paidBill = {
    latestAmount: 300000,
    concessionAmount: 0,
    paidAmount: 300000,
    status: 'lunas' as const,
    dueDate: '2026-06-10',
  };

  assert.equal(isBillOverdueForWaiver(overdueUnpaid, today), true);
  assert.equal(isBillOverdueForWaiver(futureUnpaid, today), false);
  assert.equal(isBillOverdueForWaiver(dueTodayUnpaid, today), false);
  assert.equal(isBillOverdueForWaiver(paidBill, today), false);

  assert.equal(isBillEligibleForConcession(overdueUnpaid, today), false);
  assert.equal(isBillEligibleForConcession(futureUnpaid, today), true);
  assert.equal(isBillEligibleForConcession(dueTodayUnpaid, today), true);
  assert.equal(isBillEligibleForConcession(futurePartialPaid, today), false);
  assert.equal(isBillEligibleForConcession(paidBill, today), false);
});

test('canDeactivateConcession enforces one-way deactivation, permanent waivers, and blocks when paid', () => {
  const activeCon = {isActive: true, isWaiver: false, lockedPermanent: false, notes: 'Beasiswa'};
  const inactiveCon = {isActive: false, isWaiver: false, lockedPermanent: true, notes: 'Beasiswa'};
  const waiverCon = {isActive: true, isWaiver: true, lockedPermanent: true, notes: 'Yatim'};
  const legacyWaiver = {isActive: true, isWaiver: false, lockedPermanent: false, notes: '[PEMBEBASAN] Dhuafa'};

  assert.equal(isConcessionRuleWaiver(waiverCon), true);
  assert.equal(isConcessionRuleWaiver(legacyWaiver), true);
  assert.equal(isConcessionRuleWaiver(activeCon), false);

  assert.equal(canDeactivateConcession(activeCon, [{paidAmount: 0, status: 'belum_lunas'}]).allowed, true);
  assert.equal(canDeactivateConcession(activeCon, [{paidAmount: 50000, status: 'sebagian'}]).allowed, false);
  assert.equal(canDeactivateConcession(inactiveCon, []).allowed, false);
  assert.equal(canDeactivateConcession(waiverCon, []).allowed, false);
  assert.equal(canDeactivateConcession(legacyWaiver, []).allowed, false);
});

test('evaluateConcessionAutoDeactivation handles monthly overdue retention and non-monthly auto-finish', () => {
  const monthlyRule = {
    isActive: true,
    isWaiver: false,
    notes: 'Rutin',
    billCategory: 'bulanan' as const,
    endDate: '2026-03-31',
  };
  const unpaidBill = {status: 'belum_lunas' as const, paidAmount: 0, latestAmount: 300000, concessionAmount: 100000};
  const paidBill = {status: 'lunas' as const, paidAmount: 200000, latestAmount: 300000, concessionAmount: 100000};

  // Masih ada tagihan menunggak melewati endDate -> tetap aktif
  assert.equal(evaluateConcessionAutoDeactivation(monthlyRule, [unpaidBill], '2026-05-01'), null);
  // Semua tagihan lunas & sudah melewati endDate -> lunas_otomatis
  assert.equal(evaluateConcessionAutoDeactivation(monthlyRule, [paidBill], '2026-05-01'), 'lunas_otomatis');
  // Tidak ada tagihan & sudah melewati endDate -> masa_berakhir
  assert.equal(evaluateConcessionAutoDeactivation(monthlyRule, [], '2026-05-01'), 'masa_berakhir');

  const singleRule = {
    isActive: true,
    isWaiver: false,
    notes: 'Satuan',
    billCategory: 'nonbulanan' as const,
    endDate: '2026-06-30',
  };
  assert.equal(evaluateConcessionAutoDeactivation(singleRule, [unpaidBill], '2026-06-01'), null);
  assert.equal(evaluateConcessionAutoDeactivation(singleRule, [paidBill], '2026-06-01'), 'lunas_otomatis');

  assert.equal(getConcessionInactiveLabel('manual'), 'Dinonaktifkan Admin');
  assert.equal(getConcessionInactiveLabel('masa_berakhir'), 'Masa Berakhir');
  assert.equal(getConcessionInactiveLabel('lunas_otomatis'), 'Lunas Otomatis');
});

test('computeWaiverFromRemainingObligation computes percentage on obligation remaining after prior concession', () => {
  // Tagihan 300rb, sudah dapat keringanan 100rb (sisa wajib 200rb), belum dibayar
  // Potong sebagian 50% -> 50% x 200rb = 100rb (bukan 150rb)
  const res = computeWaiverFromRemainingObligation(
    {latestAmount: 300000, concessionAmount: 100000, paidAmount: 0, status: 'belum_lunas'},
    'potong_sebagian',
    'persentase',
    50
  );
  assert.equal(res.remainingBefore, 200000);
  assert.equal(res.deltaDiscount, 100000);
  assert.equal(res.concessionAmount, 200000);
  assert.equal(res.remainingAfter, 100000);
  assert.equal(res.nextStatus, 'belum_lunas');
  assert.equal(res.isFullWaiver, false);

  const full = computeWaiverFromRemainingObligation(
    {latestAmount: 300000, concessionAmount: 100000, paidAmount: 50000, status: 'sebagian'},
    'bebaskan',
    'persentase',
    100
  );
  assert.equal(full.remainingBefore, 150000);
  assert.equal(full.deltaDiscount, 150000);
  assert.equal(full.concessionAmount, 250000);
  assert.equal(full.remainingAfter, 0);
  assert.equal(full.nextStatus, 'lunas');
});

test('validateHandoverSubmission enforces proof photo, transfer ref, and available balance', () => {
  assert.equal(
    validateHandoverSubmission({
      method: 'tunai',
      amountRaw: '100000',
      availableBalance: 50000,
      proofUrl: 'https://example.com/p.jpg',
      transferReference: '',
      toAccountId: 'acc-2',
    }).valid,
    false
  );
  assert.equal(
    validateHandoverSubmission({
      method: 'tunai',
      amountRaw: '100000',
      availableBalance: 200000,
      proofUrl: '',
      transferReference: '',
      toAccountId: 'acc-2',
    }).valid,
    false
  );
  assert.equal(
    validateHandoverSubmission({
      method: 'tunai',
      amountRaw: '100000',
      availableBalance: 200000,
      proofUrl: 'data:image/png;base64,abc',
      transferReference: '',
      toAccountId: 'acc-2',
    }).valid,
    true
  );
  assert.equal(
    validateHandoverSubmission({
      method: 'transfer',
      amountRaw: '100000',
      availableBalance: 200000,
      proofUrl: 'data:image/png;base64,abc',
      transferReference: '   ',
      toAccountId: 'acc-2',
    }).valid,
    false
  );
  assert.equal(
    validateHandoverSubmission({
      method: 'transfer',
      amountRaw: '100000',
      availableBalance: 200000,
      proofUrl: 'data:image/png;base64,abc',
      transferReference: 'TRF-20260615-001',
      toAccountId: 'acc-2',
    }).valid,
    true
  );
});


