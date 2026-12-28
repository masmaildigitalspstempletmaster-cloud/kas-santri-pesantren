import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildRegisterProfileSql,
  buildRpcPaymentPayload,
  canSyncAdminTableDirectly,
  computeBillStatusAfterPayment,
  selectTargetCashAccountId,
  shouldKeepExistingProfileOnBackgroundError,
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
