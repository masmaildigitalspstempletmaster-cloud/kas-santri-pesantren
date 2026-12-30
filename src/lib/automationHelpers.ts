import type {
  AppStateSnapshot,
  Bill,
  BillCatalogItem,
  EmergencyEditRequest,
  MonthlyBillingRule,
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

  if (candidateDate <= params.startDate) {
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
}): AutoPublishValidationResult {
  if (!params.autoPublish) {
    return {valid: true, errors: {}};
  }
  const errors: Record<string, string> = {};
  const autoDate = (params.autoPublishDate ?? '').trim();
  const dueDate = (params.dueDate ?? '').trim();

  if (!autoDate || !parseISODate(autoDate)) {
    errors.autoPublishDate = 'Isi tanggal penerbitan otomatis yang valid.';
  }
  if (!dueDate || !parseISODate(dueDate)) {
    errors.dueDate = 'Isi tanggal jatuh tempo tagihan nonbulanan yang valid.';
  }
  if (!errors.autoPublishDate && !errors.dueDate && autoDate > dueDate) {
    errors.autoPublishDate = 'Tanggal penerbitan otomatis tidak boleh melewati tanggal jatuh tempo.';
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
        baseAmount: rule.amount,
        latestAmount: rule.amount,
        concessionAmount: 0,
        paidAmount: 0,
        dueDate,
        status: 'belum_lunas',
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
