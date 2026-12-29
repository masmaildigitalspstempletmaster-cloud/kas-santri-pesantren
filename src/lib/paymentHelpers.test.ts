import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildRegisterProfileSql,
  buildRpcPaymentPayload,
  canActivateAcademicYear,
  canPublishMonthlyRule,
  canSyncAdminTableDirectly,
  classifyBillKind,
  computeBillStatusAfterPayment,
  doesConcessionApplyToPeriod,
  isAcademicYearExpired,
  isSessionNearExpiry,
  readCachedTabProfile,
  resolveAppBrandName,
  selectTargetCashAccountId,
  shouldKeepExistingProfileOnBackgroundError,
  shouldSkipDuplicateProfileFetch,
  TAB_PROFILE_CACHE_KEY,
  validateConcessionForm,
  validateNewAcademicYear,
  validateNonMonthlyCatalogForm,
  validatePaymentSubmission,
  writeCachedTabProfile,
  type SimpleStorageLike,
} from './paymentHelpers';
import type {CashAccount, UserProfile} from '../types';

const sampleAccounts: CashAccount[] = [
  {
    id: 'acc-admin',
    bucketType: 'tunai_admin',
    ownerUserId: 'admin-1',
    label: 'Kas Tunai Admin',
    openingBalance: 0,
    currentBalance: 100000,
  },
  {
    id: 'acc-petugas',
    bucketType: 'tunai_petugas',
    ownerUserId: 'petugas-1',
    label: 'Kas Tunai Petugas 1',
    openingBalance: 0,
    currentBalance: 50000,
  },
  {
    id: 'acc-bank',
    bucketType: 'bank_pesantren',
    label: 'BSI Pesantren',
    openingBalance: 0,
    currentBalance: 500000,
  },
];

const samplePetugas: UserProfile = {
  id: 'petugas-1',
  username: 'petugas1',
  fullName: 'Petugas Satu',
  email: 'petugas1@pesantren.id',
  role: 'petugas',
  mustChangePassword: false,
  isActive: true,
};

test('selectTargetCashAccountId routes transfer strictly to bank_pesantren', () => {
  assert.equal(selectTargetCashAccountId(sampleAccounts, 'transfer', 650000, 'petugas-1'), 'acc-bank');
});

test('selectTargetCashAccountId routes cash to owner account first, then admin fallback', () => {
  assert.equal(selectTargetCashAccountId(sampleAccounts, 'tunai', 650000, 'petugas-1'), 'acc-petugas');
  assert.equal(selectTargetCashAccountId(sampleAccounts, 'tunai', 650000, 'petugas-2'), 'acc-admin');
});

test('selectTargetCashAccountId returns null for pure deposit payment', () => {
  assert.equal(selectTargetCashAccountId(sampleAccounts, 'deposit', 0, 'petugas-1'), null);
  assert.equal(selectTargetCashAccountId(sampleAccounts, 'tunai', 0, 'petugas-1'), null);
});

test('buildRpcPaymentPayload formats atomic RPC args and strips zero allocations', () => {
  const payload = buildRpcPaymentPayload({
    studentId: 'std-uuid',
    method: 'tunai',
    allocations: [
      {billId: 'bill-1', billTitle: 'Pendaftaran', amountCash: 650000, amountDeposit: 0},
      {billId: 'bill-2', billTitle: 'Kosong', amountCash: 0, amountDeposit: 0},
    ],
    cashDue: 650000,
    idempotencyKey: 'idem-123',
    transferConfirmed: false,
    cashAccountId: 'acc-petugas',
    notes: '  Lunas pendaftaran  ',
  });

  assert.equal(payload.p_method, 'tunai');
  assert.equal(payload.p_allocations.length, 1);
  assert.deepEqual(payload.p_allocations[0], {
    bill_id: 'bill-1',
    amount_cash: 650000,
    amount_deposit: 0,
  });
  assert.equal(payload.p_cash_account_id, 'acc-petugas');
  assert.equal(payload.p_notes, 'Lunas pendaftaran');
  assert.equal(payload.p_transfer_confirmed, false);
});

test('buildRpcPaymentPayload switches method to deposit when cashDue is zero', () => {
  const payload = buildRpcPaymentPayload({
    studentId: 'std-uuid',
    method: 'transfer',
    allocations: [{billId: 'bill-1', billTitle: 'SPP', amountCash: 0, amountDeposit: 200000}],
    cashDue: 0,
    idempotencyKey: 'idem-dep',
    transferConfirmed: true,
    transferReference: 'REF99',
    cashAccountId: 'acc-bank',
  });

  assert.equal(payload.p_method, 'deposit');
  assert.equal(payload.p_cash_account_id, null);
  assert.equal(payload.p_transfer_confirmed, false);
  assert.equal(payload.p_transfer_reference, null);
});

test('computeBillStatusAfterPayment handles lunas, sebagian, belum_lunas, and batal', () => {
  assert.equal(computeBillStatusAfterPayment(650000, 650000, 'belum_lunas'), 'lunas');
  assert.equal(computeBillStatusAfterPayment(650000, 300000, 'belum_lunas'), 'sebagian');
  assert.equal(computeBillStatusAfterPayment(650000, 0, 'belum_lunas'), 'belum_lunas');
  assert.equal(computeBillStatusAfterPayment(650000, 650000, 'batal'), 'batal');
});

test('shouldKeepExistingProfileOnBackgroundError prevents wiping active session on refresh flake', () => {
  assert.equal(shouldKeepExistingProfileOnBackgroundError(samplePetugas, 'petugas-1', true), true);
  assert.equal(shouldKeepExistingProfileOnBackgroundError(samplePetugas, 'petugas-1', false), false);
  assert.equal(shouldKeepExistingProfileOnBackgroundError(samplePetugas, 'other-user', true), false);
  assert.equal(shouldKeepExistingProfileOnBackgroundError(null, 'petugas-1', true), false);
});

test('canSyncAdminTableDirectly restricts direct admin table sync to admin only', () => {
  assert.equal(canSyncAdminTableDirectly('admin'), true);
  assert.equal(canSyncAdminTableDirectly('petugas'), false);
  assert.equal(canSyncAdminTableDirectly('pimpinan'), false);
});

test('buildRegisterProfileSql escapes single quotes and defaults role to petugas', () => {
  const sql = buildRegisterProfileSql('dd6df664-3638-4682-a53b-2b5c9104cf99', "petugas'test@gmail.com");
  assert.match(sql, /'dd6df664-3638-4682-a53b-2b5c9104cf99'/);
  assert.match(sql, /'petugas''test@gmail.com'/);
  assert.match(sql, /'petugas'/);
  assert.match(sql, /ON CONFLICT \(id\) DO UPDATE/);
});

test('read/writeCachedTabProfile caches active user per UID and clears on null', () => {
  const map = new Map<string, string>();
  const storage: SimpleStorageLike = {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => {
      map.set(k, v);
    },
    removeItem: (k) => {
      map.delete(k);
    },
  };

  writeCachedTabProfile(storage, samplePetugas);
  assert.equal(map.has(TAB_PROFILE_CACHE_KEY), true);
  assert.deepEqual(readCachedTabProfile(storage, 'petugas-1'), samplePetugas);
  assert.equal(readCachedTabProfile(storage, 'other-uid'), null);

  writeCachedTabProfile(storage, null);
  assert.equal(readCachedTabProfile(storage, 'petugas-1'), null);
});

test('isSessionNearExpiry detects expired and near-expiry JWTs', () => {
  const now = 1_700_000_000_000;
  assert.equal(isSessionNearExpiry(1_700_000_030, now, 60), true);
  assert.equal(isSessionNearExpiry(1_699_999_990, now, 60), true);
  assert.equal(isSessionNearExpiry(1_700_000_300, now, 60), false);
  assert.equal(isSessionNearExpiry(null, now, 60), false);
});

test('shouldSkipDuplicateProfileFetch deduplicates non-forced fetches for same UID', () => {
  assert.equal(shouldSkipDuplicateProfileFetch('petugas-1', 'petugas-1', false), true);
  assert.equal(shouldSkipDuplicateProfileFetch('petugas-1', 'petugas-1', true), false);
  assert.equal(shouldSkipDuplicateProfileFetch('petugas-1', 'admin-1', false), false);
  assert.equal(shouldSkipDuplicateProfileFetch(null, 'petugas-1', false), false);
});

test('resolveAppBrandName normalizes legacy KasSantri labels to PembayaranSantriDigital', () => {
  assert.equal(resolveAppBrandName('KasSantri'), 'PembayaranSantriDigital');
  assert.equal(resolveAppBrandName('Sistem Pembayaran Santri'), 'PembayaranSantriDigital');
  assert.equal(resolveAppBrandName('Pembayaran Santri Digital'), 'PembayaranSantriDigital');
  assert.equal(resolveAppBrandName(''), 'PembayaranSantriDigital');
  assert.equal(resolveAppBrandName(null), 'PembayaranSantriDigital');
  assert.equal(resolveAppBrandName('PembayaranSantriDigital'), 'PembayaranSantriDigital');
});

test('validatePaymentSubmission checks student, allocation, and transfer confirmation', () => {
  assert.deepEqual(
    validatePaymentSubmission({
      hasStudent: false,
      totalAllocated: 100000,
      method: 'tunai',
      cashDue: 100000,
      transferConfirmed: false,
    }),
    {
      valid: false,
      field: 'student',
      message: 'Pilih santri terlebih dahulu sebelum mencatat pembayaran.',
    }
  );
  assert.deepEqual(
    validatePaymentSubmission({
      hasStudent: true,
      totalAllocated: 0,
      method: 'tunai',
      cashDue: 0,
      transferConfirmed: false,
    }),
    {
      valid: false,
      field: 'allocation',
      message: 'Isi minimal satu kolom alokasi tagihan terlebih dahulu sebelum menyimpan pembayaran.',
    }
  );
  assert.deepEqual(
    validatePaymentSubmission({
      hasStudent: true,
      totalAllocated: 250000,
      method: 'transfer',
      cashDue: 250000,
      transferConfirmed: false,
    }),
    {
      valid: false,
      field: 'transfer_confirm',
      message: 'Centang konfirmasi dana transfer sudah masuk ke rekening sebelum menerbitkan bukti.',
    }
  );
  assert.deepEqual(
    validatePaymentSubmission({
      hasStudent: true,
      totalAllocated: 250000,
      method: 'transfer',
      cashDue: 250000,
      transferConfirmed: true,
    }),
    {valid: true}
  );
});

test('buildRpcPaymentPayload includes transfer proof URL and estimated monthly bills when provided', () => {
  const payload = buildRpcPaymentPayload({
    studentId: 'std-1',
    method: 'transfer',
    allocations: [{billId: 'pra-1', billTitle: 'SPP (Estimasi)', amountCash: 350000, amountDeposit: 0}],
    cashDue: 350000,
    idempotencyKey: 'idem-pra',
    transferConfirmed: true,
    transferReference: 'BRIVA-888',
    transferProofUrl: 'https://example.com/proof.jpg',
    estimatedBills: [
      {
        temp_id: 'pra-1',
        monthly_rule_id: 'rule-spp',
        title: 'SPP (Estimasi)',
        period_month: '2027-01',
        amount: 350000,
        due_date: '2027-01-10',
      },
    ],
    cashAccountId: 'acc-bank',
    notes: '[ESTIMASI] Bayar lebih awal',
  });

  assert.equal(payload.p_transfer_proof_url, 'https://example.com/proof.jpg');
  assert.equal(payload.p_estimated_bills.length, 1);
  assert.equal(payload.p_estimated_bills[0].temp_id, 'pra-1');
});

test('canActivateAcademicYear and isAcademicYearExpired enforce ongoing/future rule', () => {
  const today = '2026-12-29';
  assert.equal(canActivateAcademicYear('2026-11-30', today), false);
  assert.equal(canActivateAcademicYear('2027-06-30', today), true);
  assert.equal(canActivateAcademicYear('2027-12-31', today), true);
  assert.equal(canActivateAcademicYear('2026-12-29', today), true);

  assert.equal(isAcademicYearExpired({isActive: true, endDate: '2026-12-28'}, today), true);
  assert.equal(isAcademicYearExpired({isActive: true, endDate: '2026-12-29'}, today), false);
  assert.equal(isAcademicYearExpired({isActive: false, endDate: '2026-11-30'}, today), false);
});

test('validateNewAcademicYear allows duplicate dates but blocks duplicate names and empty fields', () => {
  assert.equal(
    validateNewAcademicYear({name: ' ', startDate: '2027-01-01', endDate: '2027-12-31', existingNames: []}).field,
    'name'
  );
  assert.equal(
    validateNewAcademicYear({name: '2027/2028', startDate: '2027-07-01', endDate: '2027-07-01', existingNames: []}).field,
    'endDate'
  );
  assert.equal(
    validateNewAcademicYear({
      name: '2026/2027',
      startDate: '2027-01-01',
      endDate: '2027-12-31',
      existingNames: ['2026/2027'],
    }).field,
    'name'
  );
  assert.deepEqual(
    validateNewAcademicYear({
      name: '2026/2027 Gelombang B',
      startDate: '2026-07-01',
      endDate: '2027-06-30',
      existingNames: ['2026/2027'],
    }),
    {valid: true}
  );
});

test('classifyBillKind separates bulanan, nonbulanan catalog, and manual satuan bills safely', () => {
  assert.equal(classifyBillKind({category: 'bulanan', catalogId: undefined}), 'bulanan');
  assert.equal(classifyBillKind({category: 'nonbulanan', catalogId: 'cat-1'}), 'nonbulanan');
  assert.equal(classifyBillKind({category: 'nonbulanan', catalogId: undefined}), 'satuan');
});

test('validateConcessionForm and doesConcessionApplyToPeriod enforce all rules', () => {
  const today = '2026-12-29';
  assert.equal(
    validateConcessionForm({
      studentId: '',
      targetKey: 'mr:1',
      concessionType: 'persentase',
      value: '10',
      startDate: today,
      endDate: '',
      notes: 'Beasiswa',
      todayISO: today,
    }).field,
    'student'
  );
  assert.equal(
    validateConcessionForm({
      studentId: 's1',
      targetKey: 'mr:1',
      concessionType: 'persentase',
      value: '10',
      startDate: '2026-12-28',
      endDate: '',
      notes: 'Beasiswa',
      todayISO: today,
    }).field,
    'startDate'
  );
  assert.equal(
    validateConcessionForm({
      studentId: 's1',
      targetKey: 'mr:1',
      concessionType: 'persentase',
      value: '10',
      startDate: today,
      endDate: '',
      notes: '  ',
      todayISO: today,
    }).field,
    'notes'
  );
  assert.deepEqual(
    validateConcessionForm({
      studentId: 's1',
      targetKey: 'mr:1',
      concessionType: 'persentase',
      value: '20',
      startDate: today,
      endDate: '',
      notes: 'Beasiswa tahfidz',
      todayISO: today,
    }),
    {valid: true}
  );

  // Partial first month applies immediately
  assert.equal(doesConcessionApplyToPeriod({startDate: '2026-12-29', periodMonth: '2026-12'}), true);
  assert.equal(doesConcessionApplyToPeriod({startDate: '2026-12-29', periodMonth: '2026-11'}), false);
  assert.equal(
    doesConcessionApplyToPeriod({startDate: '2026-12-29', endDate: '2027-02-05', periodMonth: '2027-02'}),
    true
  );
  assert.equal(
    doesConcessionApplyToPeriod({startDate: '2026-12-29', endDate: '2027-02-05', periodMonth: '2027-03'}),
    false
  );
});

test('canPublishMonthlyRule blocks future startDate and inactive rules with clear messages', () => {
  const today = '2026-12-29';
  assert.deepEqual(
    canPublishMonthlyRule({ruleName: 'SPP', startDate: '2026-12-29', isActive: true, todayISO: today}),
    {allowed: true}
  );
  assert.deepEqual(
    canPublishMonthlyRule({ruleName: 'SPP', startDate: '2026-12-01', isActive: true, todayISO: today}),
    {allowed: true}
  );
  const future = canPublishMonthlyRule({ruleName: 'SPP', startDate: '2027-01-01', isActive: true, todayISO: today});
  assert.equal(future.allowed, false);
  assert.match(future.message ?? '', /Berlaku Mulai/);
  const inactive = canPublishMonthlyRule({ruleName: 'SPP', startDate: '2026-12-01', isActive: false, todayISO: today});
  assert.equal(inactive.allowed, false);
  assert.match(inactive.message ?? '', /nonaktif/);
});

test('validateNonMonthlyCatalogForm requires name, code, and positive defaultAmount while notes stay optional', () => {
  assert.equal(validateNonMonthlyCatalogForm({name: '', code: 'KTB', defaultAmount: '100000'}).field, 'name');
  assert.equal(validateNonMonthlyCatalogForm({name: 'Kitab', code: '  ', defaultAmount: '100000'}).field, 'code');
  assert.equal(validateNonMonthlyCatalogForm({name: 'Kitab', code: 'KTB', defaultAmount: '0'}).field, 'defaultAmount');
  assert.deepEqual(validateNonMonthlyCatalogForm({name: 'Kitab', code: 'KTB', defaultAmount: '150000'}), {valid: true});
});
