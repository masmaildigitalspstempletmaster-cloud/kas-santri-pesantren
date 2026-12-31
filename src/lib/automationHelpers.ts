import type {
  AppStateSnapshot,
  Bill,
  BillCatalogItem,
  ConcessionRule,
  EmergencyEditRequest,
  MonthlyBillingRule,
  Payment,
  Student,
  UserProfile,
} from '../types';

export interface FirstAutoPublishInfo {
  date: string; // YYYY-MM-DD
  periodMonth: string; // YYYY-MM
  dueDate: string; // YYYY-MM-DD
}

export interface MandatoryEnrollmentBill {
  key: string;
  category: 'bulanan' | 'nonbulanan';
  monthlyRuleId?: string;
  catalogId?: string;
  title: string;
  periodMonth?: string;
  amount: number;
  dueDate: string;
  sourceLabel: string;
}

export interface AutoPublishValidationResult {
  valid: boolean;
  errors: Record<string, string>;
  message?: string;
  firstRun?: FirstAutoPublishInfo;
}

export interface EmergencyApprovalProgress {
  activePimpinanIds: string[];
  approvedPimpinanIds: string[];
  approvedPetugasIds: string[];
  requiredPimpinanCount: number;
  requiredPetugasCount: number;
  isReadyToExecute: boolean;
  missingSummary: string;
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function parseYearMonth(ym: string): {year: number; month: number} | null {
  const m = /^(\d{4})-(\d{2})$/.exec(ym.trim());
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  if (!Number.isInteger(year) || !Number.isInteger(month) || month < 1 || month > 12) return null;
  return {year, month};
}

function parseISODate(d: string): {year: number; month: number; day: number} | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(d.trim());
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  return {year, month, day};
}

export function getTodayWIBISO(): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Jakarta',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

export function addMonthsToYM(ym: string, delta: number): string {
  const parsed = parseYearMonth(ym);
  if (!parsed) return ym;
  const d = new Date(Date.UTC(parsed.year, parsed.month - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}`;
}

export function matchesStudentTarget(
  targetAll: boolean,
  targetClassIds: string[],
  targetRoomIds: string[],
  classId: string,
  roomId: string
): boolean {
  if (targetAll) return true;
  if (targetClassIds.length === 0 && targetRoomIds.length === 0) return false;
  const matchClass = targetClassIds.length === 0 || targetClassIds.includes(classId);
  const matchRoom = targetRoomIds.length === 0 || targetRoomIds.includes(roomId);
  return matchClass && matchRoom;
}

/**
 * Menghitung tanggal penerbitan otomatis PERTAMA untuk aturan tagihan bulanan.
 * Aturan mutlak: tanggal otomatis pertama wajib jatuh SETELAH `startDate` (Berlaku Mulai).
 * Contoh: startDate = 2027-01-10, dueDay = 5, autoPublishDay = 1 -> 2027-02-01 (jatuh tempo 2027-02-05).
 */
export function computeFirstAutoPublishDate(params: {
  startDate: string;
  dueDay: number;
  autoPublishDay: number;
}): FirstAutoPublishInfo | null {
  const parsedStart = parseISODate(params.startDate);
  if (!parsedStart) return null;
  if (
    !Number.isInteger(params.dueDay) ||
    params.dueDay < 1 ||
    params.dueDay > 28 ||
    !Number.isInteger(params.autoPublishDay) ||
    params.autoPublishDay < 1 ||
    params.autoPublishDay > 28
  ) {
    return null;
  }

  let periodMonth = `${parsedStart.year}-${pad2(parsedStart.month)}`;
  let candidateDate = `${periodMonth}-${pad2(params.autoPublishDay)}`;

  // Boleh mulai pada bulan yang sama jika tanggal terbit >= tanggal mulai
  if (candidateDate < params.startDate) {
    periodMonth = addMonthsToYM(periodMonth, 1);
    candidateDate = `${periodMonth}-${pad2(params.autoPublishDay)}`;
  }

  const dueDate = `${periodMonth}-${pad2(params.dueDay)}`;
  return {
    date: candidateDate,
    periodMonth,
    dueDate,
  };
}

export function isMonthlyRuleAutoLocked(
  rule: Pick<MonthlyBillingRule, 'autoPublish' | 'autoPublishUntilMonth'>,
  todayISO: string
): boolean {
  if (!rule.autoPublish) return false;
  const currentMonth = todayISO.slice(0, 7);
  if (!rule.autoPublishUntilMonth) return true;
  return currentMonth <= rule.autoPublishUntilMonth;
}

export function isCatalogAutoLocked(
  item: Pick<BillCatalogItem, 'autoPublish' | 'autoPublishDate'>,
  todayISO: string
): boolean {
  if (!item.autoPublish) return false;
  if (!item.autoPublishDate) return true;
  return todayISO <= item.autoPublishDate;
}

export function validateMonthlyAutoPublishConfig(params: {
  startDate: string;
  dueDay: number;
  autoPublish: boolean;
  autoPublishDay?: number | null;
  autoPublishUntilMonth?: string | null;
}): AutoPublishValidationResult {
  if (!params.autoPublish) {
    return {valid: true, errors: {}};
  }

  const errors: Record<string, string> = {};
  if (!parseISODate(params.startDate)) {
    errors.startDate = 'Tanggal Berlaku Mulai belum valid.';
  }
  if (!Number.isInteger(params.dueDay) || params.dueDay < 1 || params.dueDay > 28) {
    errors.dueDay = 'Tanggal jatuh tempo harus di antara 1 sampai 28.';
  }

  const autoDay = Number(params.autoPublishDay);
  if (!params.autoPublishDay || !Number.isInteger(autoDay) || autoDay < 1 || autoDay > 28) {
    errors.autoPublishDay = 'Pilih tanggal penerbitan otomatis antara 1 sampai 28.';
  } else if (Number.isInteger(params.dueDay) && autoDay >= params.dueDay) {
    errors.autoPublishDay = `Tanggal terbit otomatis (${autoDay}) wajib sebelum tanggal jatuh tempo (${params.dueDay}).`;
  }

  const firstRun =
    !errors.startDate && !errors.dueDay && !errors.autoPublishDay
      ? computeFirstAutoPublishDate({
          startDate: params.startDate,
          dueDay: params.dueDay,
          autoPublishDay: autoDay,
        }) ?? undefined
      : undefined;

  const until = (params.autoPublishUntilMonth ?? '').trim();
  if (!until || !parseYearMonth(until)) {
    errors.autoPublishUntilMonth = 'Tentukan bulan berakhir otomatisasi (format YYYY-MM).';
  } else if (firstRun && until < firstRun.periodMonth) {
    errors.autoPublishUntilMonth = `Bulan terakhir otomatisasi minimal ${firstRun.periodMonth} (tidak boleh sebelum penerbitan otomatis pertama).`;
  }

  const firstError = Object.values(errors)[0];
  return {
    valid: Object.keys(errors).length === 0,
    errors,
    message: firstError,
    firstRun,
  };
}

export function validateCatalogAutoPublishConfig(params: {
  autoPublish: boolean;
  autoPublishDate?: string | null;
  dueDate?: string | null;
  createdDate?: string | null;
}): AutoPublishValidationResult {
  if (!params.autoPublish) {
    return {valid: true, errors: {}};
  }
  const errors: Record<string, string> = {};
  const autoDate = (params.autoPublishDate ?? '').trim();
  const dueDate = (params.dueDate ?? '').trim();
  const createdDate = (params.createdDate ?? '').trim();

  if (!autoDate || !parseISODate(autoDate)) {
    errors.autoPublishDate = 'Isi tanggal penerbitan otomatis yang valid.';
  } else if (createdDate && parseISODate(createdDate) && autoDate < createdDate) {
    errors.autoPublishDate = `Tanggal terbit otomatis (${autoDate}) harus sama atau setelah tanggal dibuat katalog (${createdDate}).`;
  }
  if (!dueDate || !parseISODate(dueDate)) {
    errors.dueDate = 'Isi tanggal jatuh tempo tagihan nonbulanan yang valid.';
  } else if (createdDate && parseISODate(createdDate) && dueDate < createdDate) {
    errors.dueDate = `Tanggal jatuh tempo (${dueDate}) harus sama atau setelah tanggal dibuat katalog (${createdDate}).`;
  }
  if (!errors.autoPublishDate && !errors.dueDate && autoDate > dueDate) {
    errors.dueDate = 'Tanggal jatuh tempo harus sama atau setelah tanggal penerbitan otomatis.';
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
    message: Object.values(errors)[0],
  };
}

/**
 * Apakah tanggal hari ini berada SEBELUM tanggal otomatis terbit bulan ini?
 * Dipakai untuk menampilkan modal konfirmasi saat Admin menekan Terbitkan manual.
 */
export function isManualPublishBeforeAutoDay(
  rule: Pick<MonthlyBillingRule, 'autoPublish' | 'autoPublishDay' | 'autoPublishUntilMonth'>,
  periodMonth: string,
  todayISO: string
): boolean {
  if (!rule.autoPublish || !rule.autoPublishDay) return false;
  if (rule.autoPublishUntilMonth && periodMonth > rule.autoPublishUntilMonth) return false;
  const currentMonth = todayISO.slice(0, 7);
  if (periodMonth !== currentMonth) return false;
  const todayDay = Number(todayISO.slice(8, 10));
  return todayDay < rule.autoPublishDay;
}

/**
 * Sumber kebenaran tunggal untuk daftar Tagihan Wajib Santri Baru (A.1 & B.12).
 * - Hanya tagihan aktif yang SUDAH diterbitkan/diwajibkan oleh Admin.
 * - Bulanan: HANYA bulan santri baru mendaftar (bulan-bulan sebelumnya tidak muncul & tidak wajib).
 * - Nonbulanan: katalog aktif yang sudah pernah diterbitkan atau tanggal otomatisnya sudah tiba,
 *   dan sasarannya cocok dengan Kelas/Kamar santri baru.
 */
export function getMandatoryEnrollmentBills(params: {
  state: Pick<AppStateSnapshot, 'monthlyRules' | 'catalog' | 'bills'>;
  classId: string;
  roomId: string;
  todayISO: string;
}): MandatoryEnrollmentBill[] {
  const {state, classId, roomId, todayISO} = params;
  if (!classId && !roomId) return [];
  const currentMonth = todayISO.slice(0, 7);
  const result: MandatoryEnrollmentBill[] = [];

  // 1. Tagihan Bulanan bulan pendaftaran saja
  for (const rule of state.monthlyRules) {
    if (!rule.isActive) continue;
    if (!matchesStudentTarget(rule.targetAll, rule.targetClassIds, rule.targetRoomIds, classId, roomId)) {
      continue;
    }

    const issuedThisMonth = state.bills.filter(
      (b) =>
        b.category === 'bulanan' &&
        b.monthlyRuleId === rule.id &&
        b.periodMonth === currentMonth &&
        b.status !== 'batal'
    );

    const autoTriggeredThisMonth = (() => {
      if (!rule.autoPublish || !rule.autoPublishDay || rule.autoPublishDay >= rule.dueDay) return false;
      const first = computeFirstAutoPublishDate({
        startDate: rule.startDate,
        dueDay: rule.dueDay,
        autoPublishDay: rule.autoPublishDay,
      });
      if (!first || currentMonth < first.periodMonth) return false;
      if (rule.autoPublishUntilMonth && currentMonth > rule.autoPublishUntilMonth) return false;
      const todayDay = Number(todayISO.slice(8, 10));
      return todayDay >= rule.autoPublishDay;
    })();

    if (issuedThisMonth.length === 0 && !autoTriggeredThisMonth) continue;

    const latestAmount = rule.amount;
    const dueDate = issuedThisMonth[0]?.dueDate || `${currentMonth}-${pad2(rule.dueDay)}`;

    result.push({
      key: `bulanan:${rule.id}:${currentMonth}`,
      category: 'bulanan',
      monthlyRuleId: rule.id,
      title: rule.name,
      periodMonth: currentMonth,
      amount: latestAmount,
      dueDate,
      sourceLabel: autoTriggeredThisMonth && issuedThisMonth.length === 0
        ? `Otomatis bulan ${currentMonth}`
        : `Sudah diterbitkan (${currentMonth})`,
    });
  }

  // 2. Tagihan Nonbulanan katalog yang sudah diterbitkan/diwajibkan
  for (const cat of state.catalog) {
    if (!cat.isActive) continue;
    const targetAll = cat.targetAll ?? true;
    const targetClassIds = cat.targetClassIds ?? [];
    const targetRoomIds = cat.targetRoomIds ?? [];
    if (!matchesStudentTarget(targetAll, targetClassIds, targetRoomIds, classId, roomId)) {
      continue;
    }

    const issuedBills = state.bills.filter(
      (b) => b.category === 'nonbulanan' && b.catalogId === cat.id && b.status !== 'batal'
    );
    const autoDueNow = Boolean(
      cat.autoPublish && cat.autoPublishDate && cat.autoPublishDate <= todayISO
    );

    if (issuedBills.length === 0 && !autoDueNow) continue;

    const dueDate = cat.dueDate || issuedBills[0]?.dueDate || todayISO;
    result.push({
      key: `nonbulanan:${cat.id}`,
      category: 'nonbulanan',
      catalogId: cat.id,
      title: cat.name,
      amount: cat.defaultAmount,
      dueDate,
      sourceLabel: issuedBills.length > 0 ? 'Sudah diterbitkan (wajib)' : `Otomatis sejak ${cat.autoPublishDate}`,
    });
  }

  return result;
}

export function buildBillsForNewStudent(params: {
  student: Pick<Student, 'id' | 'classId' | 'roomId'>;
  state: Pick<AppStateSnapshot, 'monthlyRules' | 'catalog' | 'bills' | 'activeYearId' | 'academicYears'>;
  todayISO: string;
  makeBillId: (seed: string) => string;
}): Bill[] {
  const {student, state, todayISO, makeBillId} = params;
  const mandatory = getMandatoryEnrollmentBills({
    state,
    classId: student.classId,
    roomId: student.roomId,
    todayISO,
  });

  const activeYear = state.academicYears.find(
    (y) => y.id === state.activeYearId && y.isActive && y.endDate >= todayISO
  );
  const academicYearId = activeYear?.id ?? '';

  return mandatory
    .filter((item) => {
      if (item.category === 'bulanan') {
        return !state.bills.some(
          (b) =>
            b.studentId === student.id &&
            b.monthlyRuleId === item.monthlyRuleId &&
            b.periodMonth === item.periodMonth &&
            b.status !== 'batal'
        );
      }
      return !state.bills.some(
        (b) =>
          b.studentId === student.id &&
          b.catalogId === item.catalogId &&
          b.status !== 'batal'
      );
    })
    .map((item) => ({
      id: makeBillId(item.key),
      studentId: student.id,
      academicYearId,
      category: item.category,
      monthlyRuleId: item.monthlyRuleId,
      catalogId: item.catalogId,
      title: item.title,
      periodMonth: item.periodMonth,
      baseAmount: item.amount,
      latestAmount: item.amount,
      concessionAmount: 0,
      paidAmount: 0,
      dueDate: item.dueDate,
      status: 'belum_lunas',
    }));
}

/**
 * Catch-up otomatis di sisi klien (idempotent, sama persis dengan RPC run_scheduled_bill_automation).
 * Menjamin otomatisasi tetap berjalan segera saat aplikasi dibuka bahkan bila pg_cron belum aktif.
 */
export function computeAutoPublishCatchUpBills(params: {
  state: Pick<
    AppStateSnapshot,
    'students' | 'monthlyRules' | 'catalog' | 'bills' | 'activeYearId' | 'academicYears'
  >;
  todayISO: string;
  makeBillId: (seed: string) => string;
}): {newBills: Bill[]; monthlyCount: number; nonMonthlyCount: number} {
  const {state, todayISO, makeBillId} = params;
  const currentMonth = todayISO.slice(0, 7);
  const todayDay = Number(todayISO.slice(8, 10));
  const activeStudents = state.students.filter((s) => s.status === 'aktif');
  if (activeStudents.length === 0) {
    return {newBills: [], monthlyCount: 0, nonMonthlyCount: 0};
  }

  const activeYear = state.academicYears.find(
    (y) => y.id === state.activeYearId && y.isActive && y.endDate >= todayISO
  );
  const academicYearId = activeYear?.id ?? '';

  const existingMonthly = new Set(
    state.bills
      .filter((b) => b.category === 'bulanan' && b.monthlyRuleId && b.periodMonth && b.status !== 'batal')
      .map((b) => `${b.studentId}|${b.monthlyRuleId}|${b.periodMonth}`)
  );
  const existingNonMonthly = new Set(
    state.bills
      .filter((b) => b.category === 'nonbulanan' && b.catalogId && b.status !== 'batal')
      .map((b) => `${b.studentId}|${b.catalogId}`)
  );

  const newBills: Bill[] = [];
  let monthlyCount = 0;
  let nonMonthlyCount = 0;

  // A. Bulanan otomatis
  for (const rule of state.monthlyRules) {
    if (!rule.isActive || !rule.autoPublish || !rule.autoPublishDay || rule.autoPublishDay >= rule.dueDay) {
      continue;
    }
    const first = computeFirstAutoPublishDate({
      startDate: rule.startDate,
      dueDay: rule.dueDay,
      autoPublishDay: rule.autoPublishDay,
    });
    if (!first || currentMonth < first.periodMonth) continue;
    if (rule.autoPublishUntilMonth && currentMonth > rule.autoPublishUntilMonth) continue;
    if (todayDay < rule.autoPublishDay) continue;

    const dueDate = `${currentMonth}-${pad2(rule.dueDay)}`;
    const effectiveAmt = getEffectiveMonthlyAmountForMonth(rule, currentMonth);
    for (const stu of activeStudents) {
      if (!matchesStudentTarget(rule.targetAll, rule.targetClassIds, rule.targetRoomIds, stu.classId, stu.roomId)) {
        continue;
      }
      const key = `${stu.id}|${rule.id}|${currentMonth}`;
      if (existingMonthly.has(key)) continue;
      existingMonthly.add(key);
      newBills.push({
        id: makeBillId(key),
        studentId: stu.id,
        academicYearId,
        category: 'bulanan',
        monthlyRuleId: rule.id,
        title: rule.name,
        periodMonth: currentMonth,
        baseAmount: effectiveAmt,
        latestAmount: effectiveAmt,
        concessionAmount: 0,
        paidAmount: 0,
        dueDate,
        status: 'belum_lunas',
        isEstimate: false,
      });
      monthlyCount += 1;
    }
  }

  // B. Nonbulanan otomatis
  for (const cat of state.catalog) {
    if (!cat.isActive || !cat.autoPublish || !cat.autoPublishDate || !cat.dueDate) continue;
    if (cat.autoPublishDate > todayISO) continue;
    const targetAll = cat.targetAll ?? true;
    const targetClassIds = cat.targetClassIds ?? [];
    const targetRoomIds = cat.targetRoomIds ?? [];

    for (const stu of activeStudents) {
      if (!matchesStudentTarget(targetAll, targetClassIds, targetRoomIds, stu.classId, stu.roomId)) {
        continue;
      }
      const key = `${stu.id}|${cat.id}`;
      if (existingNonMonthly.has(key)) continue;
      existingNonMonthly.add(key);
      newBills.push({
        id: makeBillId(key),
        studentId: stu.id,
        academicYearId,
        category: 'nonbulanan',
        catalogId: cat.id,
        title: cat.name,
        baseAmount: cat.defaultAmount,
        latestAmount: cat.defaultAmount,
        concessionAmount: 0,
        paidAmount: 0,
        dueDate: cat.dueDate,
        status: 'belum_lunas',
      });
      nonMonthlyCount += 1;
    }
  }

  return {newBills, monthlyCount, nonMonthlyCount};
}

/**
 * Evaluasi syarat persetujuan Koreksi Darurat aturan otomatis:
 * WAJIB disetujui oleh SEMUA pimpinan aktif + minimal 2 petugas aktif berbeda.
 */
export function evaluateEmergencyEditApproval(params: {
  request: Pick<EmergencyEditRequest, 'approvals'>;
  users: Pick<UserProfile, 'id' | 'role' | 'isActive'>[];
}): EmergencyApprovalProgress {
  const activePimpinanIds = params.users
    .filter((u) => u.isActive && u.role === 'pimpinan')
    .map((u) => u.id);
  const activePetugasSet = new Set(
    params.users.filter((u) => u.isActive && u.role === 'petugas').map((u) => u.id)
  );

  const approverIds = new Set(params.request.approvals.map((a) => a.approverId));
  const approvedPimpinanIds = activePimpinanIds.filter((id) => approverIds.has(id));
  const approvedPetugasIds = Array.from(approverIds).filter((id) => activePetugasSet.has(id));

  const requiredPimpinanCount = activePimpinanIds.length;
  const requiredPetugasCount = 2;

  const isReadyToExecute =
    requiredPimpinanCount > 0 &&
    approvedPimpinanIds.length === requiredPimpinanCount &&
    approvedPetugasIds.length >= requiredPetugasCount;

  const parts: string[] = [];
  if (requiredPimpinanCount === 0) {
    parts.push('belum ada akun Pimpinan aktif');
  } else if (approvedPimpinanIds.length < requiredPimpinanCount) {
    parts.push(`Pimpinan ${approvedPimpinanIds.length}/${requiredPimpinanCount}`);
  }
  if (approvedPetugasIds.length < requiredPetugasCount) {
    parts.push(`Petugas ${approvedPetugasIds.length}/${requiredPetugasCount}`);
  }

  return {
    activePimpinanIds,
    approvedPimpinanIds,
    approvedPetugasIds,
    requiredPimpinanCount,
    requiredPetugasCount,
    isReadyToExecute,
    missingSummary: parts.length === 0 ? 'Semua persetujuan terpenuhi.' : `Menunggu: ${parts.join(' · ')}`,
  };
}

export function formatIndonesianDateShort(isoDate: string): string {
  const parsed = parseISODate(isoDate);
  if (!parsed) return isoDate;
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  return `${parsed.day} ${months[parsed.month - 1]} ${parsed.year}`;
}

export function formatIndonesianMonth(ym: string): string {
  const parsed = parseYearMonth(ym);
  if (!parsed) return ym;
  const months = [
    'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
    'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
  ];
  return `${months[parsed.month - 1]} ${parsed.year}`;
}

/**
 * Mengembalikan nominal efektif aturan bulanan pada bulan tertentu (`YYYY-MM`).
 * Bila terdapat perubahan tarif masa depan (`pendingAmount`), bulan sebelum
 * `pendingEffectiveFromMonth` tetap memakai nominal lama (`amount`).
 */
export function getEffectiveMonthlyAmountForMonth(
  rule: Pick<MonthlyBillingRule, 'amount' | 'pendingAmount' | 'pendingEffectiveFromMonth'>,
  periodMonth: string
): number {
  if (
    rule.pendingAmount !== undefined &&
    rule.pendingAmount !== null &&
    rule.pendingEffectiveFromMonth &&
    periodMonth >= rule.pendingEffectiveFromMonth
  ) {
    return Math.max(0, Number(rule.pendingAmount));
  }
  return Math.max(0, Number(rule.amount));
}

/**
 * Mengecek apakah sebuah bulan (`YYYY-MM`) masuk cakupan otomatisasi terkunci
 * dari aturan bulanan tertentu. Bulan dalam cakupan ini bersifat SAH (bukan estimasi).
 */
export function isPeriodCoveredByAutoPublish(
  rule: Pick<MonthlyBillingRule, 'isActive' | 'autoPublish' | 'autoPublishDay' | 'autoPublishUntilMonth' | 'startDate' | 'dueDay'>,
  periodMonth: string
): boolean {
  if (!rule.isActive || !rule.autoPublish || !rule.autoPublishDay || rule.autoPublishDay >= rule.dueDay) {
    return false;
  }
  const first = computeFirstAutoPublishDate({
    startDate: rule.startDate,
    dueDay: rule.dueDay,
    autoPublishDay: rule.autoPublishDay,
  });
  if (!first || periodMonth < first.periodMonth) return false;
  if (rule.autoPublishUntilMonth && periodMonth > rule.autoPublishUntilMonth) return false;
  return true;
}

/**
 * Menghapus akhiran " (Estimasi)" bila tagihan sudah tidak lagi berstatus estimasi.
 */
export function formatDisplayBillTitle(rawTitle: string, isStillEstimate: boolean): string {
  const cleaned = (rawTitle || '').replace(/\s*\(Estimasi\)\s*$/i, '').trim();
  if (isStillEstimate) {
    return cleaned ? `${cleaned} (Estimasi)` : 'Tagihan Bulanan (Estimasi)';
  }
  return cleaned || rawTitle;
}

/**
 * Mengevaluasi secara dinamis apakah sebuah baris `Bill` masih berstatus Estimasi:
 * - Tagihan nonbulanan / satuan tidak pernah estimasi.
 * - Jika ditandai estimasi (via `isEstimate` atau teks `(Estimasi)`), status otomatis
 *   hilang begitu aturan bulanan terkait mengunci otomatis bulan tersebut.
 */
export function isBillEstimateStatus(
  bill: Pick<Bill, 'category' | 'monthlyRuleId' | 'periodMonth' | 'title' | 'isEstimate'>,
  monthlyRules: Array<Pick<MonthlyBillingRule, 'id' | 'isActive' | 'autoPublish' | 'autoPublishDay' | 'autoPublishUntilMonth' | 'startDate' | 'dueDay'>>
): boolean {
  if (bill.category !== 'bulanan') return false;
  const markedEstimate =
    Boolean(bill.isEstimate) || /\(estimasi\)/i.test(bill.title || '');
  if (!markedEstimate) return false;
  if (bill.monthlyRuleId && bill.periodMonth) {
    const rule = monthlyRules.find((r) => r.id === bill.monthlyRuleId);
    if (rule && isPeriodCoveredByAutoPublish(rule, bill.periodMonth)) {
      return false;
    }
  }
  return true;
}

export interface PaymentEstimateEvaluation {
  hasAnyEstimate: boolean;
  allocationIsEstimate: boolean[];
  cleanedNotes: string;
}

/**
 * Evaluasi dinamis status estimasi pada sebuah transaksi (`Payment`) beserta alokasinya.
 * Dipakai pada Riwayat Transaksi & PDF/Kwitansi agar label `(Estimasi)` dan peringatan
 * otomatis hilang ketika tagihan telah masuk masa otomatisasi terkunci / terbit resmi.
 */
export function computePaymentEstimateState(
  payment: Pick<Payment, 'allocations' | 'hasEstimatedMonthly' | 'notes'>,
  bills: Array<Pick<Bill, 'id' | 'category' | 'monthlyRuleId' | 'periodMonth' | 'title' | 'isEstimate'>>,
  monthlyRules: Array<Pick<MonthlyBillingRule, 'id' | 'isActive' | 'autoPublish' | 'autoPublishDay' | 'autoPublishUntilMonth' | 'startDate' | 'dueDay'>>
): PaymentEstimateEvaluation {
  const billById = new Map(bills.map((b) => [b.id, b]));
  const allocationIsEstimate = payment.allocations.map((a) => {
    const linkedBill = billById.get(a.billId);
    if (linkedBill) {
      return isBillEstimateStatus(linkedBill, monthlyRules);
    }
    // Fallback bila baris bill belum termuat: cek apakah ada tanda (Estimasi) di judul alokasi
    return /\(estimasi\)/i.test(a.billTitle || '');
  });
  const hasAnyEstimate = allocationIsEstimate.some(Boolean);
  const rawNotes = (payment.notes ?? '').trim();
  const cleanedNotes = hasAnyEstimate
    ? rawNotes.replace(/^\[ESTIMASI\]\s*/i, '').trim()
    : rawNotes
        .replace(/^\[ESTIMASI\]\s*/i, '')
        .replace(/\s*·?\s*Tagihan bulanan belum diterbitkan Admin; nominal dapat menyesuaikan saat terbit resmi\.?/i, '')
        .trim();

  return {
    hasAnyEstimate,
    allocationIsEstimate,
    cleanedNotes,
  };
}

export interface MonthlyNominalChangePolicy {
  isAutoLockedNow: boolean;
  lockedUntilMonth?: string;
  lastPublishedMonth?: string;
  lastPublishedDateLabel: string;
  minEffectiveMonth: string;
  effectiveReferenceLabel: string;
  confirmationSummary: string;
}

/**
 * Menghitung kebijakan perubahan nominal tagihan bulanan (A.2, A.3, A.8):
 * - Bila otomatisasi aktif s.d. `autoPublishUntilMonth`, perubahan nominal reguler
 *   diizinkan TANPA persetujuan pimpinan/petugas, tetapi HANYA mulai bulan setelah
 *   `autoPublishUntilMonth` (bulan di dalam masa otomatisasi tetap aman pakai nominal lama).
 * - Menyertakan gabungan batas bulan DAN tanggal spesifik penerbitan terakhir.
 */
export function getMonthlyNominalChangePolicy(params: {
  rule: MonthlyBillingRule;
  bills: Bill[];
  todayISO: string;
}): MonthlyNominalChangePolicy {
  const {rule, bills, todayISO} = params;
  const currentMonth = todayISO.slice(0, 7);
  const isAutoLockedNow = isMonthlyRuleAutoLocked(rule, todayISO);

  // Cari bulan penerbitan resmi (non-estimasi) terakhir dari tagihan yang sudah ada
  const officialBills = bills.filter(
    (b) =>
      b.category === 'bulanan' &&
      b.monthlyRuleId === rule.id &&
      b.status !== 'batal' &&
      b.periodMonth &&
      !Boolean(b.isEstimate) &&
      !/\(estimasi\)/i.test(b.title || '')
  );
  const lastOfficialMonth = officialBills
    .map((b) => b.periodMonth!)
    .sort()
    .pop();

  let boundaryMonth: string | undefined;
  let lastPublishedDateLabel = 'Belum ada penerbitan sebelumnya';
  let minEffectiveMonth = currentMonth;

  if (isAutoLockedNow && rule.autoPublishUntilMonth) {
    boundaryMonth = rule.autoPublishUntilMonth;
    minEffectiveMonth = addMonthsToYM(rule.autoPublishUntilMonth, 1);
    const autoDay = pad2(rule.autoPublishDay ?? 1);
    lastPublishedDateLabel = `${formatIndonesianDateShort(`${rule.autoPublishUntilMonth}-${autoDay}`)} (batas akhir otomatisasi)`;
  } else if (lastOfficialMonth) {
    boundaryMonth = lastOfficialMonth;
    minEffectiveMonth = addMonthsToYM(lastOfficialMonth, 1);
    const refDay = pad2(rule.autoPublish && rule.autoPublishDay ? rule.autoPublishDay : Math.min(28, Math.max(1, rule.dueDay)));
    lastPublishedDateLabel = `${formatIndonesianDateShort(`${lastOfficialMonth}-${refDay}`)} (periode ${formatIndonesianMonth(lastOfficialMonth)})`;
  }

  const effectiveReferenceLabel = boundaryMonth
    ? `Setelah ${formatIndonesianMonth(boundaryMonth)} (${lastPublishedDateLabel}), mulai ${formatIndonesianMonth(minEffectiveMonth)}`
    : `Mulai ${formatIndonesianMonth(minEffectiveMonth)} (belum ada penerbitan sebelumnya)`;

  const confirmationSummary = boundaryMonth
    ? `Perubahan nominal "${rule.name}" HANYA berlaku untuk penerbitan dan otomatisasi tagihan yang belum diterbitkan setelah ${formatIndonesianMonth(boundaryMonth)} (batas terakhir: ${lastPublishedDateLabel}), mulai ${formatIndonesianMonth(minEffectiveMonth)}. Seluruh tagihan, tunggakan, dan transaksi sah sebelumnya tidak berubah.`
    : `Perubahan nominal "${rule.name}" hanya berlaku untuk tagihan yang belum diterbitkan atau diotomatisasikan mulai ${formatIndonesianMonth(minEffectiveMonth)}. Tagihan dan transaksi sah yang sudah lewat tidak berubah.`;

  return {
    isAutoLockedNow,
    lockedUntilMonth: rule.autoPublishUntilMonth,
    lastPublishedMonth: boundaryMonth,
    lastPublishedDateLabel,
    minEffectiveMonth,
    effectiveReferenceLabel,
    confirmationSummary,
  };
}

export interface CatalogNominalChangePolicy {
  blockedByAutoSchedule: boolean;
  blockReason?: string;
  lastPublishedDateLabel: string;
  effectiveReferenceLabel: string;
  confirmationSummary: string;
}

/**
 * Menghitung kebijakan perubahan nominal katalog Nonbulanan (A.5 + Konfirmasi #5):
 * - Bila terjadwal otomatis dan tanggal terbit otomatisnya BELUM lewat, perubahan
 *   nominal langsung DITOLAK sampai lewat tanggal otomatis tersebut.
 * - Setelah itu, perubahan hanya berlaku untuk penerbitan berikutnya (tidak mengubah
 *   tagihan yang sudah resmi terbit).
 */
export function getCatalogNominalChangePolicy(params: {
  catalog: BillCatalogItem;
  bills: Bill[];
  todayISO: string;
}): CatalogNominalChangePolicy {
  const {catalog, bills, todayISO} = params;
  if (catalog.autoPublish && catalog.autoPublishDate && todayISO <= catalog.autoPublishDate) {
    return {
      blockedByAutoSchedule: true,
      blockReason: `Nominal "${catalog.name}" terkunci karena jadwal penerbitan otomatis pada ${formatIndonesianDateShort(catalog.autoPublishDate)} belum lewat. Perubahan nominal baru dapat dilakukan setelah tanggal tersebut (untuk penerbitan manual berikutnya).`,
      lastPublishedDateLabel: formatIndonesianDateShort(catalog.autoPublishDate),
      effectiveReferenceLabel: `Terkunci hingga ${formatIndonesianDateShort(catalog.autoPublishDate)}`,
      confirmationSummary: '',
    };
  }

  const issuedBills = bills.filter(
    (b) => b.category === 'nonbulanan' && b.catalogId === catalog.id && b.status !== 'batal'
  );
  const lastDueDate = issuedBills
    .map((b) => b.dueDate)
    .filter(Boolean)
    .sort()
    .pop();

  const lastPublishedDateLabel = catalog.autoPublish && catalog.autoPublishDate
    ? `${formatIndonesianDateShort(catalog.autoPublishDate)} (jadwal otomatis terakhir)`
    : lastDueDate
    ? `${formatIndonesianDateShort(lastDueDate)} (jatuh tempo terbitan terakhir)`
    : 'Belum ada penerbitan sebelumnya';

  const effectiveReferenceLabel =
    issuedBills.length > 0 || (catalog.autoPublish && catalog.autoPublishDate)
      ? `Setelah ${lastPublishedDateLabel}`
      : 'Berlaku untuk penerbitan baru berikutnya';

  const confirmationSummary =
    issuedBills.length > 0 || (catalog.autoPublish && catalog.autoPublishDate)
      ? `Perubahan nominal katalog "${catalog.name}" HANYA berlaku untuk penerbitan yang akan datang (baik otomatis maupun manual) setelah ${lastPublishedDateLabel}. Tagihan santri yang sudah terbit sebelumnya tidak akan berubah.`
      : `Perubahan nominal katalog "${catalog.name}" akan menjadi tarif resmi untuk penerbitan berikutnya.`;

  return {
    blockedByAutoSchedule: false,
    lastPublishedDateLabel,
    effectiveReferenceLabel,
    confirmationSummary,
  };
}

/**
 * Menghitung potongan/keringanan aktif untuk tagihan bulanan santri pada bulan tertentu.
 */
export function computeMonthlyConcessionDiscount(params: {
  concessions: ConcessionRule[];
  monthlyRuleId: string;
  studentId: string;
  baseAmount: number;
  periodMonth: string;
}): number {
  const {concessions, monthlyRuleId, studentId, baseAmount, periodMonth} = params;
  const activeCon = concessions.find((c) => {
    if (!c.isActive || c.billCategory !== 'bulanan' || c.monthlyRuleId !== monthlyRuleId) return false;
    if (c.studentId && c.studentId !== studentId) return false;
    const startMonth = c.startDate ? c.startDate.slice(0, 7) : '';
    if (startMonth && periodMonth < startMonth) return false;
    if (c.endDate && periodMonth > c.endDate.slice(0, 7)) return false;
    return true;
  });
  if (!activeCon) return 0;
  if (activeCon.concessionType === 'persentase') {
    return Math.min(Math.round(baseAmount * (activeCon.value / 100)), baseAmount);
  }
  return Math.min(Math.max(0, activeCon.value), baseAmount);
}

/**
 * Membuat daftar N bulan berturut-turut mulai dari `startYM` (format `YYYY-MM`).
 */
export function buildUpcomingMonthlyPeriods(startYM: string, count = 12): string[] {
  const parsed = parseYearMonth(startYM);
  if (!parsed || count <= 0) return [];
  const list: string[] = [];
  for (let i = 0; i < count; i++) {
    list.push(addMonthsToYM(startYM, i));
  }
  return list;
}

