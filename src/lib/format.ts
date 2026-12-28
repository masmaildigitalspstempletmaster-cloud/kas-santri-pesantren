import * as XLSX from 'xlsx';
import type {Bill, Student} from '../types';

export function formatIDR(value: number): string {
  const safe = Number.isFinite(value) ? value : 0;
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(Math.round(safe));
}

export function formatIDRCompact(value: number): string {
  const abs = Math.abs(value);
  if (abs >= 1_000_000_000) return `Rp${(value / 1_000_000_000).toFixed(1)}M`;
  if (abs >= 1_000_000) return `Rp${(value / 1_000_000).toFixed(1)}jt`;
  if (abs >= 1_000) return `Rp${Math.round(value / 1_000)}rb`;
  return `Rp${Math.round(value)}`;
}

export function formatDateWIB(isoOrDate: string, includeTime = false): string {
  if (!isoOrDate) return '-';
  const d = new Date(isoOrDate);
  if (Number.isNaN(d.getTime())) return isoOrDate;
  const opts: Intl.DateTimeFormatOptions = {
    timeZone: 'Asia/Jakarta',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    ...(includeTime ? {hour: '2-digit', minute: '2-digit'} : {}),
  };
  const formatted = new Intl.DateTimeFormat('id-ID', opts).format(d);
  return includeTime ? `${formatted} WIB` : formatted;
}

export function getMonthLabel(periodMonth?: string): string {
  if (!periodMonth) return 'Nonbulanan';
  const [y, m] = periodMonth.split('-').map(Number);
  if (!y || !m) return periodMonth;
  const d = new Date(y, m - 1, 1);
  return new Intl.DateTimeFormat('id-ID', {month: 'short', year: 'numeric'}).format(d);
}

export function getBillNetAmount(bill: Bill): number {
  return Math.max(bill.latestAmount - bill.concessionAmount, 0);
}

export function getBillRemaining(bill: Bill): number {
  if (bill.status === 'batal') return 0;
  return Math.max(getBillNetAmount(bill) - bill.paidAmount, 0);
}

export function isBillOverdueAt(bill: Bill, todayISO?: string): boolean {
  if (bill.status === 'lunas' || bill.status === 'batal') return false;
  if (getBillRemaining(bill) <= 0) return false;
  const today = todayISO ?? new Date().toISOString().slice(0, 10);
  return bill.dueDate < today;
}

export function isBillOverdue(bill: Bill): boolean {
  return isBillOverdueAt(bill);
}

/**
 * Format NIS resmi PRD Revisi:
 * 3 huruf kapital kode lembaga + YYMM + 4 digit urut (contoh: PPS26120001)
 */
export function generateNISPreview(institutionCode: string, existingStudents: Student[]): string {
  const prefix = (institutionCode || 'PPS').replace(/[^A-Za-z]/g, '').toUpperCase().slice(0, 3).padEnd(3, 'X');
  const now = new Date();
  const yy = String(now.getFullYear()).slice(-2);
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const head = `${prefix}${yy}${mm}`;
  let maxSeq = 0;
  for (const s of existingStudents) {
    if (s.nis.startsWith(head) && s.nis.length >= head.length + 4) {
      const seq = Number.parseInt(s.nis.slice(head.length, head.length + 4), 10);
      if (!Number.isNaN(seq) && seq > maxSeq) maxSeq = seq;
    }
  }
  return `${head}${String(maxSeq + 1).padStart(4, '0')}`;
}

/**
 * Logika sasaran tagihan:
 * Antar-kelas = OR, Antar-kamar = OR, kombinasi kelas & kamar = AND
 */
export function matchesStudentTarget(
  targetAll: boolean,
  targetClassIds: string[],
  targetRoomIds: string[],
  student: Pick<Student, 'classId' | 'roomId' | 'status'>
): boolean {
  if (student.status !== 'aktif') return false;
  if (targetAll) return true;
  if (targetClassIds.length === 0 && targetRoomIds.length === 0) return false;
  const classMatch = targetClassIds.length === 0 || targetClassIds.includes(student.classId);
  const roomMatch = targetRoomIds.length === 0 || targetRoomIds.includes(student.roomId);
  return classMatch && roomMatch;
}

export function generateReceiptNo(): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  const stamp = `${String(now.getFullYear()).slice(-2)}${pad(now.getMonth() + 1)}${pad(now.getDate())}${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
  const rand = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `TRX-${stamp}-${rand}`;
}

export function makeId(prefix = 'id'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function exportRowsToExcel(filename: string, sheetName: string, rows: Record<string, string | number>[]): void {
  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, sheetName.slice(0, 31));
  XLSX.writeFile(wb, `${filename}.xlsx`);
}

export function downloadJsonFile(filename: string, data: unknown): void {
  const blob = new Blob([JSON.stringify(data, null, 2)], {type: 'application/json;charset=utf-8'});
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${filename}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
