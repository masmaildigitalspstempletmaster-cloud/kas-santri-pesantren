import test from 'node:test';
import assert from 'node:assert/strict';
import {computeBillSummaryStats} from './billingStats';
import type {Bill} from '../types';

const TODAY = '2026-12-28';

function makeBill(overrides: Partial<Bill>): Bill {
  return {
    id: overrides.id ?? 'b-1',
    studentId: overrides.studentId ?? 's-1',
    academicYearId: 'ay-1',
    category: 'bulanan',
    title: 'SPP Syahriah',
    baseAmount: 300000,
    latestAmount: 300000,
    concessionAmount: 0,
    paidAmount: 0,
    dueDate: '2026-12-10',
    status: 'belum_lunas',
    ...overrides,
  };
}

test('computeBillSummaryStats deduplicates unique students across multiple bills', () => {
  const bills: Bill[] = [
    // Santri A: 1 lunas + 1 tunggakan -> total 1 santri, menunggak, belum lunas, BUKAN sudah lunas
    makeBill({id: 'a1', studentId: 'A', status: 'lunas', paidAmount: 300000, dueDate: '2026-11-10'}),
    makeBill({id: 'a2', studentId: 'A', status: 'belum_lunas', paidAmount: 0, dueDate: '2026-12-10'}),
    // Santri A tambahan tunggakan kedua -> tetap dihitung 1x
    makeBill({id: 'a3', studentId: 'A', status: 'sebagian', paidAmount: 100000, dueDate: '2026-12-05'}),
    // Santri B: belum jatuh tempo & belum bayar -> belum lunas, BUKAN menunggak, BUKAN sudah lunas
    makeBill({id: 'b1', studentId: 'B', status: 'belum_lunas', paidAmount: 0, dueDate: '2027-01-10'}),
    // Santri C: semua lunas (2 tagihan) -> sudah lunas (dihitung 1x)
    makeBill({id: 'c1', studentId: 'C', status: 'lunas', paidAmount: 300000, dueDate: '2026-11-10'}),
    makeBill({id: 'c2', studentId: 'C', status: 'lunas', paidAmount: 250000, latestAmount: 300000, concessionAmount: 50000, dueDate: '2026-12-10'}),
    // Tagihan batal wajib diabaikan
    makeBill({id: 'x1', studentId: 'D', status: 'batal', paidAmount: 0, dueDate: '2026-11-10'}),
  ];

  const stats = computeBillSummaryStats(bills, TODAY);
  assert.equal(stats.billCount, 6);
  assert.equal(stats.totalUniqueStudents, 3);
  assert.equal(stats.overdueStudents, 1);
  assert.equal(stats.unpaidStudents, 2);
  assert.equal(stats.paidStudents, 1);
  assert.equal(stats.totalNetAmount, 1_750_000);
  assert.equal(stats.totalPaidAmount, 950_000);
  assert.equal(stats.totalOverdueAmount, 500_000);
});

test('computeBillSummaryStats returns zeros for empty or only-cancelled bills', () => {
  const stats = computeBillSummaryStats([makeBill({status: 'batal'})], TODAY);
  assert.deepEqual(stats, {
    billCount: 0,
    totalNetAmount: 0,
    totalPaidAmount: 0,
    totalOverdueAmount: 0,
    totalUniqueStudents: 0,
    overdueStudents: 0,
    unpaidStudents: 0,
    paidStudents: 0,
  });
});

test('computeBillSummaryStats handles partial future bill without marking overdue', () => {
  const bills: Bill[] = [
    makeBill({id: 'p1', studentId: 'S1', status: 'sebagian', latestAmount: 400000, paidAmount: 150000, dueDate: '2027-02-01'}),
  ];
  const stats = computeBillSummaryStats(bills, TODAY);
  assert.equal(stats.totalUniqueStudents, 1);
  assert.equal(stats.overdueStudents, 0);
  assert.equal(stats.unpaidStudents, 1);
  assert.equal(stats.paidStudents, 0);
  assert.equal(stats.totalOverdueAmount, 0);
  assert.equal(stats.totalNetAmount - stats.totalPaidAmount, 250000);
});
