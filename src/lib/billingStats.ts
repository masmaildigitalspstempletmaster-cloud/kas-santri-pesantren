import type {Bill} from '../types';
import {getBillNetAmount, getBillRemaining, isBillOverdueAt} from './format';

export interface BillSummaryStats {
  /** Jumlah baris tagihan aktif (tidak dibatalkan) dalam cakupan filter */
  billCount: number;
  /** Total nominal bersih (setelah keringanan) dari tagihan hasil filter */
  totalNetAmount: number;
  /** Total nominal yang sudah dibayarkan dari tagihan hasil filter */
  totalPaidAmount: number;
  /** Total sisa tunggakan (melewati jatuh tempo & belum lunas) dari tagihan hasil filter */
  totalOverdueAmount: number;
  /** Total santri unik yang memiliki tagihan dalam cakupan filter */
  totalUniqueStudents: number;
  /** Santri unik yang memiliki minimal 1 tagihan melewati jatuh tempo & bersisa */
  overdueStudents: number;
  /** Santri unik yang memiliki minimal 1 tagihan belum lunas (termasuk belum jatuh tempo) */
  unpaidStudents: number;
  /** Santri unik yang SELURUH tagihannya dalam cakupan filter telah lunas */
  paidStudents: number;
}

/**
 * Menghitung ringkasan nominal dan statistik santri unik dari satu sumber data tagihan hasil filter.
 * - Tagihan berstatus 'batal' selalu diabaikan.
 * - Satu santri hanya dihitung 1x per kategori meskipun memiliki banyak baris tagihan.
 * - Santri dengan minimal 1 tagihan belum lunas masuk kategori `unpaidStudents`,
 *   dan TIDAK masuk `paidStudents` sampai seluruh tagihannya di cakupan filter lunas.
 */
export function computeBillSummaryStats(bills: Bill[], todayISO?: string): BillSummaryStats {
  const activeBills = bills.filter((b) => b.status !== 'batal');

  let totalNetAmount = 0;
  let totalPaidAmount = 0;
  let totalOverdueAmount = 0;

  const studentIds = new Set<string>();
  const overdueStudentIds = new Set<string>();
  const unpaidStudentIds = new Set<string>();

  for (const bill of activeBills) {
    const net = getBillNetAmount(bill);
    const remaining = getBillRemaining(bill);
    const overdue = isBillOverdueAt(bill, todayISO);

    totalNetAmount += net;
    totalPaidAmount += bill.paidAmount;
    if (overdue) {
      totalOverdueAmount += remaining;
    }

    studentIds.add(bill.studentId);
    if (overdue) {
      overdueStudentIds.add(bill.studentId);
    }
    if (remaining > 0 && bill.status !== 'lunas') {
      unpaidStudentIds.add(bill.studentId);
    }
  }

  let paidStudents = 0;
  for (const studentId of studentIds) {
    if (!unpaidStudentIds.has(studentId)) {
      paidStudents += 1;
    }
  }

  return {
    billCount: activeBills.length,
    totalNetAmount,
    totalPaidAmount,
    totalOverdueAmount,
    totalUniqueStudents: studentIds.size,
    overdueStudents: overdueStudentIds.size,
    unpaidStudents: unpaidStudentIds.size,
    paidStudents,
  };
}
