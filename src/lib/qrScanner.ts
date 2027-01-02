import type {Student} from '../types';

export type QrMatchField = 'qrToken' | 'nis' | 'id' | 'name';

export interface QrResolveResult {
  student: Student;
  matchedBy: QrMatchField;
}

/**
 * Normalisasi teks hasil scan QR / scanner USB / input manual:
 * - Menghapus spasi tepi
 * - Jika berupa format resmi aplikasi "SANTRI:<token>", ambil <token>-nya
 * - Jika berupa URL yang membawa query ?qr= / ?token= / ?nis=, ambil nilainya
 */
export function extractQrPayload(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';

  // Format resmi kartu identitas santri: SANTRI:<qrToken>
  if (/^santri:/i.test(trimmed)) {
    return trimmed.slice('santri:'.length).trim();
  }

  // Fallback jika hasil scan berupa URL berparameter
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const url = new URL(trimmed);
      const param =
        url.searchParams.get('qr') ||
        url.searchParams.get('token') ||
        url.searchParams.get('nis') ||
        url.searchParams.get('santri');
      if (param && param.trim()) {
        return param.trim();
      }
    } catch {
      // Abaikan jika bukan URL valid
    }
  }

  return trimmed;
}

/**
 * Mencocokkan hasil scan QR / input manual dengan daftar santri.
 * Urutan prioritas: qrToken persis -> qrToken (case-insensitive) -> NIS -> ID -> Nama lengkap persis (unik).
 */
export function resolveStudentFromQr(
  raw: string,
  students: readonly Student[]
): QrResolveResult | null {
  const payload = extractQrPayload(raw);
  if (!payload || students.length === 0) return null;

  const lower = payload.toLowerCase();

  // 1. Exact qrToken match (preferred)
  const exactToken = students.find((s) => s.qrToken && s.qrToken === payload);
  if (exactToken) {
    return {student: exactToken, matchedBy: 'qrToken'};
  }

  // 2. Case-insensitive qrToken match (useful for manual typing / uppercase scanners)
  const ciToken = students.find((s) => s.qrToken && s.qrToken.toLowerCase() === lower);
  if (ciToken) {
    return {student: ciToken, matchedBy: 'qrToken'};
  }

  // 3. NIS match (case-insensitive)
  const byNis = students.find((s) => s.nis && s.nis.trim().toLowerCase() === lower);
  if (byNis) {
    return {student: byNis, matchedBy: 'nis'};
  }

  // 4. Internal ID match
  const byId = students.find((s) => s.id === payload);
  if (byId) {
    return {student: byId, matchedBy: 'id'};
  }

  // 5. Unique exact fullName match (case-insensitive)
  const byName = students.filter(
    (s) => s.fullName && s.fullName.trim().toLowerCase() === lower
  );
  if (byName.length === 1) {
    return {student: byName[0], matchedBy: 'name'};
  }

  return null;
}

/**
 * Menghasilkan label singkat sumber pencocokan untuk umpan balik pengguna.
 */
export function describeQrMatch(matchedBy: QrMatchField): string {
  switch (matchedBy) {
    case 'qrToken':
      return 'Kode QR Kartu';
    case 'nis':
      return 'NIS';
    case 'id':
      return 'ID Santri';
    case 'name':
      return 'Nama Santri';
  }
}
