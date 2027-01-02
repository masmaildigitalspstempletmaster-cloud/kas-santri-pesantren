import React, {useEffect, useMemo, useState} from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Award,
  Banknote,
  BookOpen,
  CalendarDays,
  ChevronRight,
  CreditCard,
  DatabaseBackup,
  Download,
  FileSpreadsheet,
  HandCoins,
  Lightbulb,
  Plus,
  QrCode,
  Receipt,
  RotateCcw,
  TrendingUp,
  Users,
  Wallet,
} from 'lucide-react';
import type {AppStateSnapshot, NavPageId, UserProfile} from '../types';
import {
  formatIDR,
  formatIDRCompact,
  getBillNetAmount,
  getBillRemaining,
  isBillOverdue,
} from '../lib/format';
import {DepositAmanahIcon, MagneticButton, ParallaxSurface} from './MotionUI';
import {HeroMotivationBanner, resolveHeroBgUrl} from './HeroMotivationBanner';
import {
  estimateSnapshotBreakdown,
  getImageObjectPositionClass,
  resolveStorageLimits,
} from '../lib/storageMetrics';
import {
  buildDashboardSystemAlerts,
  evaluateBackupReminder,
  evaluateStorageAlert,
} from '../lib/dashboardAlerts';
import {isSupabaseConfigured, supabase} from '../lib/supabase';
import {RowDetailModal, type RowDetailData} from './RowDetailModal';
import {SmoothHeight} from './SmoothMotion';

interface BentoDashboardProps {
  state: AppStateSnapshot;
  user: UserProfile;
  onNavigate: (page: NavPageId) => void;
}

type DatePreset = 'semua' | 'hari_ini' | '7_hari' | 'bulan_ini' | 'tahun_ini';

function toDateStr(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function inRange(rawDate: string | undefined, start: string, end: string): boolean {
  if (!rawDate) return true;
  const d = rawDate.slice(0, 10);
  if (start && d < start) return false;
  if (end && d > end) return false;
  return true;
}

export const BentoDashboard: React.FC<BentoDashboardProps> = ({state, user, onNavigate}) => {
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [preset, setPreset] = useState<DatePreset>('semua');
  const [detailRow, setDetailRow] = useState<RowDetailData | null>(null);
  const [liveStorageBytes, setLiveStorageBytes] = useState<{db: number; bucket: number} | null>(null);

  useEffect(() => {
    if (user.role !== 'admin' || !isSupabaseConfigured || !supabase) return;
    let cancelled = false;
    const client = supabase;
    void (async () => {
      try {
        const {data, error} = await client.rpc('get_app_storage_metrics');
        if (cancelled || error || !data) return;
        const row = data as Record<string, unknown>;
        setLiveStorageBytes({
          db: Number(row.db_size_bytes) || 0,
          bucket: Number(row.bucket_size_bytes) || 0,
        });
      } catch {
        // Biarkan fallback ke estimasi snapshot lokal jika RPC belum terpasang
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [user.role]);

  const systemAlerts = useMemo(() => {
    if (user.role !== 'admin' && user.role !== 'pimpinan') return [];
    const limits = resolveStorageLimits(state.settings);
    const est = estimateSnapshotBreakdown(state);
    const dbUsedBytes = liveStorageBytes ? liveStorageBytes.db : est.totalBytes;
    const bucketUsedBytes = liveStorageBytes ? liveStorageBytes.bucket : 0;
    const storageAlert = evaluateStorageAlert({
      dbUsedBytes,
      dbLimitBytes: limits.dbLimitBytes,
      bucketUsedBytes,
      bucketLimitBytes: limits.bucketLimitBytes,
    });
    const hasAnyData =
      state.students.length > 0 || state.bills.length > 0 || state.payments.length > 0;
    const backupReminder = evaluateBackupReminder({
      backups: state.backups,
      hasAnyData,
      maxDays: 30,
    });
    return buildDashboardSystemAlerts({storage: storageAlert, backup: backupReminder});
  }, [user.role, state, liveStorageBytes]);

  const applyPreset = (p: DatePreset) => {
    setPreset(p);
    const now = new Date();
    const todayStr = toDateStr(now);
    if (p === 'semua') {
      setStartDate('');
      setEndDate('');
    } else if (p === 'hari_ini') {
      setStartDate(todayStr);
      setEndDate(todayStr);
    } else if (p === '7_hari') {
      const from = new Date(now);
      from.setDate(now.getDate() - 6);
      setStartDate(toDateStr(from));
      setEndDate(todayStr);
    } else if (p === 'bulan_ini') {
      const from = new Date(now.getFullYear(), now.getMonth(), 1);
      setStartDate(toDateStr(from));
      setEndDate(todayStr);
    } else if (p === 'tahun_ini') {
      const from = new Date(now.getFullYear(), 0, 1);
      setStartDate(toDateStr(from));
      setEndDate(todayStr);
    }
  };

  const hasFilter = Boolean(startDate || endDate);
  const isPetugas = user.role === 'petugas';
  const activeStudents = state.students.filter((s) => s.status === 'aktif');

  // Filter data sesuai rentang Tanggal Awal & Akhir
  const filteredBills = useMemo(
    () => state.bills.filter((b) => inRange(b.dueDate, startDate, endDate)),
    [state.bills, startDate, endDate]
  );
  const activeBills = useMemo(
    () => filteredBills.filter((b) => b.status !== 'batal'),
    [filteredBills]
  );

  const validPayments = useMemo(
    () =>
      state.payments.filter(
        (p) =>
          p.status === 'sah' &&
          (!isPetugas || p.cashierId === user.id) &&
          inRange(p.paidAt, startDate, endDate)
      ),
    [state.payments, isPetugas, user.id, startDate, endDate]
  );

  const filteredOtherIncome = useMemo(
    () => state.otherIncome.filter((i) => inRange(i.incomeDate, startDate, endDate)),
    [state.otherIncome, startDate, endDate]
  );

  const filteredExpenses = useMemo(
    () =>
      state.expenses.filter(
        (e) => e.status === 'sah' && inRange(e.expenseDate, startDate, endDate)
      ),
    [state.expenses, startDate, endDate]
  );

  const totalTagihan = activeBills.reduce((s, b) => s + getBillNetAmount(b), 0);
  const totalTunggakan = activeBills.filter(isBillOverdue).reduce((s, b) => s + getBillRemaining(b), 0);
  const totalPembayaran = validPayments.reduce((s, p) => s + p.cashAmount, 0);
  const totalTunaiMasuk = validPayments.filter((p) => p.method === 'tunai').reduce((s, p) => s + p.cashAmount, 0);
  const totalTransferMasuk = validPayments.filter((p) => p.method === 'transfer').reduce((s, p) => s + p.cashAmount, 0);
  const totalOtherIncome = filteredOtherIncome.reduce((s, i) => s + i.amount, 0);
  const totalExpenses = filteredExpenses.reduce((s, e) => s + e.amount, 0);
  const totalDeposit = state.students.reduce((s, st) => s + st.depositBalance, 0);

  const kasTunaiTotal = state.cashAccounts
    .filter((a) => a.bucketType !== 'bank_pesantren' && (!isPetugas || a.ownerUserId === user.id))
    .reduce((s, a) => s + a.currentBalance, 0);
  const kasBankTotal = state.cashAccounts
    .filter((a) => a.bucketType === 'bank_pesantren')
    .reduce((s, a) => s + a.currentBalance, 0);
  const totalKas = isPetugas ? kasTunaiTotal : kasTunaiTotal + kasBankTotal;

  const today = new Date().toISOString().slice(0, 10);
  const todayTotal = state.payments
    .filter((p) => p.status === 'sah' && (!isPetugas || p.cashierId === user.id) && p.paidAt.slice(0, 10) === today)
    .reduce((s, p) => s + p.cashAmount, 0);
  const pendingHandovers = state.handovers.filter((h) => h.status === 'menunggu').length;
  const activePetugasCount = state.users.filter((u) => u.role === 'petugas' && u.isActive).length;
  const collectedPct = totalTagihan > 0 ? Math.min(100, Math.round((totalPembayaran / totalTagihan) * 100)) : 0;

  // Trend series berbasis data aktual yang telah terfilter tanggal (atau ringkasan bulanan)
  const trendSeries = useMemo(() => {
    const map = new Map<string, {label: string; pembayaran: number; pengeluaran: number}>();
    for (const p of validPayments) {
      const key = hasFilter ? p.paidAt.slice(0, 10) : p.paidAt.slice(0, 7);
      const cur = map.get(key) ?? {
        label: hasFilter ? key.slice(5) : key.slice(2, 7),
        pembayaran: 0,
        pengeluaran: 0,
      };
      cur.pembayaran += p.cashAmount;
      map.set(key, cur);
    }
    for (const ex of filteredExpenses) {
      const key = hasFilter ? ex.expenseDate.slice(0, 10) : ex.expenseDate.slice(0, 7);
      const cur = map.get(key) ?? {
        label: hasFilter ? key.slice(5) : key.slice(2, 7),
        pembayaran: 0,
        pengeluaran: 0,
      };
      cur.pengeluaran += ex.amount;
      map.set(key, cur);
    }
    if (map.size >= 2) {
      return Array.from(map.entries())
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([, v]) => v);
    }
    // Jika titik data < 2 (mis. 1 hari saja atau kosong), tampilkan 6 titik visual proporsional
    const labels = ['Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
    const payBase = totalPembayaran;
    const expBase = totalExpenses;
    const payF = [0.25, 0.42, 0.38, 0.65, 0.82, 1];
    const expF = [0.22, 0.35, 0.30, 0.52, 0.68, 0.85];
    return labels.map((label, i) => ({
      label,
      pembayaran: Math.round((payBase * payF[i]) / 1000) * 1000,
      pengeluaran: Math.round((expBase * expF[i]) / 1000) * 1000,
    }));
  }, [validPayments, filteredExpenses, hasFilter, totalPembayaran, totalExpenses]);

  const sparkA = useMemo(() => [18, 26, 22, 35, 30, 44, Math.max(10, collectedPct)].map((v, i) => ({i, v})), [collectedPct]);
  const sparkB = useMemo(() => [12, 18, 16, 24, 21, 30, Math.max(8, validPayments.length * 4)].map((v, i) => ({i, v})), [validPayments.length]);
  const sparkC = useMemo(() => [20, 22, 24, 23, 28, 30, Math.max(10, activeStudents.length * 3)].map((v, i) => ({i, v})), [activeStudents.length]);
  const sparkD = useMemo(() => [25, 22, 28, 20, 24, 18, Math.max(6, activeBills.filter(isBillOverdue).length * 4)].map((v, i) => ({i, v})), [activeBills]);

  const chartColors = ['var(--chart-1)', 'var(--chart-2)', 'var(--chart-3)', 'var(--chart-4)'];

  const breakdownItems = useMemo(() => {
    const raw = [
      {name: 'Kas Tunai', value: Math.max(kasTunaiTotal, 0)},
      {name: 'Rekening Bank', value: Math.max(kasBankTotal, 0)},
      {name: 'Deposit Santri', value: Math.max(totalDeposit, 0)},
      {name: 'Tunggakan', value: Math.max(totalTunggakan, 0)},
    ];
    const sum = raw.reduce((s, x) => s + x.value, 0) || 1;
    return raw.map((item) => ({
      ...item,
      chartValue: item.value || 1,
      pct: Math.round((item.value / sum) * 100),
    }));
  }, [kasTunaiTotal, kasBankTotal, totalDeposit, totalTunggakan]);

  const topTagihan = useMemo(() => {
    const map = new Map<string, {title: string; count: number; total: number; paid: number; overdue: number}>();
    for (const b of activeBills) {
      const cur = map.get(b.title) ?? {title: b.title, count: 0, total: 0, paid: 0, overdue: 0};
      cur.count += 1;
      cur.total += getBillNetAmount(b);
      cur.paid += b.paidAmount;
      if (isBillOverdue(b)) cur.overdue += 1;
      map.set(b.title, cur);
    }
    return Array.from(map.values())
      .sort((a, b) => b.total - a.total)
      .slice(0, 5);
  }, [activeBills]);

  const statusStats = useMemo(() => {
    const all = filteredBills;
    const total = all.length || 1;
    const lunas = all.filter((b) => b.status === 'lunas').length;
    const sebagian = all.filter((b) => b.status === 'sebagian').length;
    const belum = all.filter((b) => b.status === 'belum_lunas').length;
    const batal = all.filter((b) => b.status === 'batal').length;
    return [
      {label: 'Lunas', count: lunas, pct: Math.round((lunas / total) * 100), color: 'var(--chart-1)'},
      {label: 'Sebagian', count: sebagian, pct: Math.round((sebagian / total) * 100), color: 'var(--chart-4)'},
      {label: 'Belum', count: belum, pct: Math.round((belum / total) * 100), color: 'var(--chart-3)'},
      {label: 'Batal', count: batal, pct: Math.round((batal / total) * 100), color: 'var(--accent-danger)'},
    ];
  }, [filteredBills]);

  const activeYearName = state.academicYears.find((y) => y.isActive)?.name ?? 'Tanpa Periode Aktif';

  const openTopBillDetail = (item: {title: string; count: number; total: number; paid: number; overdue: number}) => {
    const remaining = Math.max(0, item.total - item.paid);
    setDetailRow({
      title: item.title,
      subtitle: `Ringkasan kelompok tagihan${hasFilter ? ` (${startDate || '...'} s/d ${endDate || '...'})` : ''}`,
      highlightLabel: 'Total Nilai Bersih',
      highlightValue: formatIDR(item.total),
      highlightTone: 'coral',
      badge: item.overdue > 0 ? `${item.overdue} Menunggak` : 'Terkendali',
      badgeTone: item.overdue > 0 ? 'danger' : 'mint',
      fields: [
        {label: 'Jumlah Tagihan', value: `${item.count} tagihan`, mono: true},
        {label: 'Sudah Terbayar', value: formatIDR(item.paid), mono: true, tone: 'mint'},
        {label: 'Sisa Belum Terbayar', value: formatIDR(remaining), mono: true, tone: remaining > 0 ? 'amber' : 'mint'},
        {label: 'Melewati Jatuh Tempo', value: `${item.overdue} tagihan`, mono: true, tone: item.overdue > 0 ? 'danger' : 'default'},
      ],
      footer: (
        <MagneticButton size="sm" variant="primary" onClick={() => { setDetailRow(null); onNavigate('tagihan'); }}>
          Buka Halaman Tagihan
        </MagneticButton>
      ),
    });
  };

  const dateFilterBar = (
    <div className="bento-card p-3.5 sm:p-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--text-secondary)] mr-1">
          <CalendarDays className="h-4 w-4 text-[var(--accent-primary)]" />
          Filter Periode:
        </span>
        {([
          {id: 'semua', label: 'Semua'},
          {id: 'hari_ini', label: 'Hari Ini'},
          {id: '7_hari', label: '7 Hari'},
          {id: 'bulan_ini', label: 'Bulan Ini'},
          {id: 'tahun_ini', label: 'Tahun Ini'},
        ] as {id: DatePreset; label: string}[]).map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => applyPreset(p.id)}
            className={`rounded-full px-3 py-1.5 text-[11px] font-semibold cursor-pointer whitespace-nowrap ${
              preset === p.id
                ? 'bg-[var(--nav-active-bg)] text-[var(--nav-active-text)] shadow-sm'
                : 'bg-[var(--surface-muted)] text-[var(--text-secondary)] border border-[var(--border)] hover:border-[var(--border-strong)]'
            }`}
          >
            {p.label}
          </button>
        ))}
      </div>

      <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
        <div className="flex items-center gap-1.5 flex-1 sm:flex-initial min-w-[140px]">
          <span className="text-[11px] text-[var(--text-muted)] shrink-0">Dari</span>
          <input
            type="date"
            value={startDate}
            onChange={(e) => {
              setStartDate(e.target.value);
              setPreset('semua');
            }}
            aria-label="Tanggal awal dashboard"
            className="input-pill !min-h-[36px] !py-1 !px-2.5 !text-xs font-mono"
          />
        </div>
        <div className="flex items-center gap-1.5 flex-1 sm:flex-initial min-w-[140px]">
          <span className="text-[11px] text-[var(--text-muted)] shrink-0">s/d</span>
          <input
            type="date"
            value={endDate}
            onChange={(e) => {
              setEndDate(e.target.value);
              setPreset('semua');
            }}
            aria-label="Tanggal akhir dashboard"
            className="input-pill !min-h-[36px] !py-1 !px-2.5 !text-xs font-mono"
          />
        </div>
        {hasFilter && (
          <button
            type="button"
            onClick={() => applyPreset('semua')}
            title="Reset filter tanggal"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--surface-muted)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
        )}
      </div>
    </div>
  );

  const rangeLabel = hasFilter
    ? `${startDate || 'Awal'} s/d ${endDate || 'Sekarang'}`
    : `TA ${activeYearName}`;

  return (
    <div className="space-y-4 lg:space-y-5">
      {/* PREMIUM MOTIVATIONAL HERO BANNER — paling atas dashboard */}
      <HeroMotivationBanner
        imageUrl={state.settings.heroImageUrl}
        imagePosition={state.settings.heroImagePosition}
        institutionName={state.settings.institutionName}
        quotes={state.quotes}
        rotationMode={state.settings.heroRotationMode}
        role={user.role}
        userName={user.fullName}
        onManageBanner={() => onNavigate('pengaturan')}
      />

      {/* Peringatan Otomatis Kapasitas Storage (≥80%) & Pengingat Backup (>30 Hari) */}
      {systemAlerts.length > 0 && (
        <div className="space-y-2" role="region" aria-label="Peringatan sistem">
          {systemAlerts.map((alert) => {
            const isDanger = alert.tone === 'danger';
            return (
              <div
                key={alert.id}
                className={`flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 rounded-2xl border px-4 py-3 ${
                  isDanger
                    ? 'border-[var(--accent-danger)]/45 bg-[var(--accent-danger)]/10'
                    : 'border-[var(--accent-amber)]/45 bg-[var(--accent-amber-soft)]'
                }`}
              >
                <div className="flex items-start gap-2.5 min-w-0">
                  <span
                    className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${
                      isDanger
                        ? 'bg-[var(--accent-danger)]/20 text-[var(--accent-danger)]'
                        : 'bg-[var(--accent-amber)]/20 text-[var(--accent-amber)]'
                    }`}
                  >
                    {alert.id.includes('storage') ? (
                      <AlertTriangle className="h-4 w-4" />
                    ) : (
                      <DatabaseBackup className="h-4 w-4" />
                    )}
                  </span>
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-[var(--text-primary)]">{alert.title}</div>
                    <p className="mt-0.5 text-[11px] leading-relaxed text-[var(--text-secondary)]">
                      {alert.body}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate(alert.target)}
                  className={`shrink-0 inline-flex h-8 items-center justify-center gap-1 rounded-xl px-3 text-[11px] font-bold cursor-pointer transition-opacity hover:opacity-90 ${
                    isDanger
                      ? 'bg-[#C9364C] text-white'
                      : 'bg-[var(--accent-amber)] text-[#1a1206]'
                  }`}
                >
                  <span>{alert.ctaLabel}</span>
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            );
          })}
        </div>
      )}

      {/* Filter Tanggal Awal & Akhir (Berlaku untuk HP, Tablet, dan Desktop) */}
      {dateFilterBar}

      <SmoothHeight>
        <div key={`${preset}-${startDate}-${endDate}`} className="space-y-4 lg:space-y-5 content-swap-enter">
      {/* ==================================================================
          1. HP & TABLET POTRET (< lg)
          ================================================================== */}
      <div className="lg:hidden space-y-4">
        {/* Hero Card with Dual Spline Area Chart */}
        <ParallaxSurface intensity={10} className="bento-card-hero p-4 sm:p-5">
          <div className="text-center">
            <div className="text-[11px] uppercase tracking-[0.18em] text-[var(--text-on-hero-muted)]">
              {isPetugas ? 'Saldo Kas Saya' : 'Total Kas & Arus Kelola'} · {rangeLabel}
            </div>
            <div className="mt-1 flex items-baseline justify-center gap-1.5">
              <span className="font-mono text-2xl sm:text-3xl font-bold tabular-nums tracking-tight">
                {formatIDR(totalKas)}
              </span>
            </div>
            <div className="mt-1 text-[11px] text-[var(--text-on-hero-muted)]">
              Pemasukan periode: <strong className="font-mono text-[var(--accent-mint)]">{formatIDRCompact(totalPembayaran + totalOtherIncome)}</strong>
            </div>
          </div>

          <div className="mt-3 h-[165px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={trendSeries} margin={{top: 8, right: 6, left: -24, bottom: 0}}>
                <defs>
                  <linearGradient id="mobGrad1" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="var(--chart-1)" stopOpacity={0.42} />
                    <stop offset="100%" stopColor="var(--chart-1)" stopOpacity={0.02} />
                  </linearGradient>
                  <linearGradient id="mobGrad2" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="var(--chart-2)" stopOpacity={0.34} />
                    <stop offset="100%" stopColor="var(--chart-2)" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(255,255,255,0.12)" />
                <XAxis dataKey="label" axisLine={false} tickLine={false} tick={{fill: 'rgba(255,240,248,0.72)', fontSize: 10}} />
                <YAxis axisLine={false} tickLine={false} tickFormatter={(v) => `${Math.round(v / 1000)}rb`} tick={{fill: 'rgba(255,240,248,0.72)', fontSize: 10}} />
                <Tooltip
                  formatter={(v: unknown, name: unknown) => [
                    formatIDR(Number(v ?? 0)),
                    name === 'pembayaran' ? 'Pembayaran' : 'Pengeluaran',
                  ]}
                  contentStyle={{
                    background: 'var(--tooltip-bg)',
                    border: '1px solid var(--border-strong)',
                    borderRadius: '12px',
                    color: '#FDF2F8',
                    fontSize: '11px',
                  }}
                />
                <Area type="monotone" dataKey="pembayaran" stroke="var(--chart-1)" strokeWidth={2.4} fill="url(#mobGrad1)" />
                <Area type="monotone" dataKey="pengeluaran" stroke="var(--chart-2)" strokeWidth={2} fill="url(#mobGrad2)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </ParallaxSurface>

        {/* 4 Square Quick Action Tiles */}
        <div className="grid grid-cols-4 gap-2.5">
          {[
            {label: 'Bayar', icon: <QrCode className="h-5 w-5 text-[var(--accent-primary)]" />, target: 'pembayaran' as NavPageId},
            {label: 'Santri', icon: <Users className="h-5 w-5 text-[var(--accent-plum)]" />, target: 'santri' as NavPageId},
            {label: 'Setoran', icon: <Banknote className="h-5 w-5 text-[var(--accent-mint)]" />, target: 'kas_setoran' as NavPageId},
            {
              label: isPetugas ? 'Riwayat' : 'Laporan',
              icon: isPetugas ? (
                <Receipt className="h-5 w-5 text-[var(--accent-amber)]" />
              ) : (
                <FileSpreadsheet className="h-5 w-5 text-[var(--accent-amber)]" />
              ),
              target: (isPetugas ? 'riwayat_transaksi' : 'laporan') as NavPageId,
            },
          ].map((tile) => (
            <button
              key={tile.label}
              type="button"
              onClick={() => onNavigate(tile.target)}
              className="bento-card bento-card-hover flex flex-col items-center justify-center gap-1.5 py-3 px-1.5 min-h-[76px] cursor-pointer"
            >
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[var(--surface-muted)]">
                {tile.icon}
              </span>
              <span className="text-[11px] font-medium text-[var(--text-primary)] leading-tight">
                {tile.label}
              </span>
            </button>
          ))}
        </div>

        {/* Komposisi Keuangan Donut */}
        <div className="bento-card p-4 space-y-3">
          <div className="text-xs font-semibold tracking-wider uppercase text-[var(--text-secondary)]">
            Komposisi Keuangan
          </div>
          <div className="grid grid-cols-12 items-center gap-2">
            <div className="col-span-6 h-[155px]">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={breakdownItems}
                    dataKey="chartValue"
                    innerRadius={42}
                    outerRadius={66}
                    paddingAngle={2}
                    stroke="var(--pie-stroke)"
                    strokeWidth={2}
                  >
                    {breakdownItems.map((_, idx) => (
                      <Cell key={idx} fill={chartColors[idx % chartColors.length]} />
                    ))}
                  </Pie>
                  <Tooltip
                    formatter={(_v: unknown, _n: unknown, entry: {payload?: {name?: string; value?: number}}) => [
                      formatIDR(entry?.payload?.value ?? 0),
                      entry?.payload?.name ?? '',
                    ]}
                    contentStyle={{
                      background: 'var(--tooltip-bg)',
                      border: '1px solid var(--border-strong)',
                      borderRadius: '10px',
                      color: '#FDF2F8',
                      fontSize: '11px',
                    }}
                  />
                </PieChart>
              </ResponsiveContainer>
            </div>
            <div className="col-span-6 space-y-2.5 text-xs">
              {breakdownItems.map((item, idx) => (
                <div key={item.name} className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-2 min-w-0">
                    <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{background: chartColors[idx % chartColors.length]}} />
                    <span className="truncate text-[var(--text-secondary)]">{item.name}</span>
                  </span>
                  <span className="font-mono font-semibold text-[var(--text-primary)] shrink-0">
                    {item.pct}%
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2 pt-1">
            <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] p-2.5">
              <div className="text-[11px] font-semibold text-[var(--text-primary)] truncate">Kas Tunai</div>
              <div className="mt-1 font-mono text-[11px] font-bold text-[var(--accent-mint)] tabular-nums truncate">
                {formatIDRCompact(kasTunaiTotal)}
              </div>
              <div className="text-[10px] text-[var(--text-muted)]">Uang fisik</div>
            </div>
            <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] p-2.5">
              <div className="text-[11px] font-semibold text-[var(--text-primary)] truncate">Rek. Bank</div>
              <div className="mt-1 font-mono text-[11px] font-bold text-[var(--accent-plum)] tabular-nums truncate">
                {formatIDRCompact(kasBankTotal)}
              </div>
              <div className="text-[10px] text-[var(--text-muted)]">Transfer</div>
            </div>
            <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] p-2.5">
              <div className="text-[11px] font-semibold text-[var(--text-primary)] truncate">Deposit</div>
              <div className="mt-1 font-mono text-[11px] font-bold text-[var(--accent-primary)] tabular-nums truncate">
                {formatIDRCompact(totalDeposit)}
              </div>
              <div className="text-[10px] text-[var(--text-muted)]">Hak santri</div>
            </div>
          </div>
        </div>

        {/* Mobile Top Tagihan Clickable */}
        <div className="bento-card p-4 space-y-2">
          <div className="flex items-center justify-between">
            <div className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
              Tagihan Terbesar
            </div>
            <button type="button" onClick={() => onNavigate('tagihan')} className="text-xs font-semibold text-[var(--accent-primary)] cursor-pointer">
              Lihat Semua
            </button>
          </div>
          <div className="divide-y divide-[var(--border)]">
            {topTagihan.length === 0 ? (
              <p className="py-6 text-center text-xs text-[var(--text-muted)]">Tidak ada tagihan pada periode ini.</p>
            ) : (
              topTagihan.map((item) => (
                <div
                  key={item.title}
                  onClick={() => openTopBillDetail(item)}
                  className="interactive-row py-2.5 px-2 -mx-2 rounded-xl flex items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-[var(--text-primary)] truncate">{item.title}</div>
                    <div className="text-[11px] text-[var(--text-muted)]">{item.count} tagihan · {item.overdue} menunggak</div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <span className="font-mono font-bold text-[var(--text-primary)]">{formatIDRCompact(item.total)}</span>
                    <ChevronRight className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

      </div>

      {/* ==================================================================
          2. DESKTOP & TABLET LANDSKEP (≥ lg) — BENTO PERSONAL FINANCE
          ================================================================== */}
      <div className="hidden lg:block space-y-5">
        {/* Greeting + Actions */}
        <div className="flex items-center justify-between gap-4">
          <div className="min-w-0">
            <h1 className="font-display text-2xl font-bold tracking-tight text-[var(--text-primary)]">
              Assalamu&apos;alaikum, {user.fullName.split(' ')[0]}
            </h1>
            <p className="text-sm text-[var(--text-secondary)]">
              Ringkasan kondisi keuangan dan pelayanan santri · Periode {rangeLabel}
            </p>
          </div>
          <div className="flex items-center gap-2.5 shrink-0">
            {!isPetugas && (
              <MagneticButton variant="mint" size="sm" onClick={() => onNavigate('laporan')}>
                <Download className="h-4 w-4" />
                Ekspor Laporan
              </MagneticButton>
            )}
            <MagneticButton variant="primary" size="sm" onClick={() => onNavigate('pembayaran')}>
              <Plus className="h-4 w-4" />
              Catat Pembayaran
            </MagneticButton>
          </div>
        </div>

        {/* ROW 1: 4 KPI Cards dengan Mini Sparkline */}
        <div className="grid grid-cols-4 gap-4">
          <SparkKpiCard
            icon={<HandCoins className="h-4 w-4 text-[var(--accent-mint)]" />}
            iconBg="bg-[var(--accent-mint-soft)]"
            label="Total Pembayaran"
            value={formatIDRCompact(totalPembayaran)}
            delta={`${collectedPct}% dari tagihan`}
            deltaColor="text-[var(--accent-mint)]"
            data={sparkA}
            stroke="var(--chart-1)"
            onClick={() => onNavigate('riwayat_transaksi')}
          />
          <SparkKpiCard
            icon={<CreditCard className="h-4 w-4 text-[var(--accent-primary)]" />}
            iconBg="bg-[var(--accent-primary-soft)]"
            label="Transaksi Sah"
            value={String(validPayments.length)}
            delta={`Hari ini ${formatIDRCompact(todayTotal)}`}
            deltaColor="text-[var(--accent-primary)]"
            data={sparkB}
            stroke="var(--chart-2)"
            onClick={() => onNavigate('pembayaran')}
          />
          <SparkKpiCard
            icon={<Users className="h-4 w-4 text-[var(--accent-plum)]" />}
            iconBg="bg-[var(--accent-plum-soft)]"
            label="Santri Aktif"
            value={String(activeStudents.length)}
            delta={`${state.students.length - activeStudents.length} arsip / lulus`}
            deltaColor="text-[var(--accent-plum)]"
            data={sparkC}
            stroke="var(--chart-3)"
            onClick={() => onNavigate('santri')}
          />
          <SparkKpiCard
            icon={<Wallet className="h-4 w-4 text-[var(--accent-danger)]" />}
            iconBg="bg-[var(--accent-danger-soft)]"
            label="Total Tunggakan"
            value={formatIDRCompact(totalTunggakan)}
            delta={`${activeBills.filter(isBillOverdue).length} lewat jatuh tempo`}
            deltaColor="text-[var(--accent-danger)]"
            data={sparkD}
            stroke="var(--accent-danger)"
            onClick={() => onNavigate('tagihan')}
          />
        </div>

        {/* ROW 2: Hero Card + Inflow Bar Chart + Donut (Terinspirasi referensi) */}
        <div className="grid grid-cols-12 gap-5">
          {/* Hero Balance + Mini Flow */}
          <ParallaxSurface intensity={8} className="bento-card-hero col-span-4 p-5 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-[var(--text-on-hero-muted)]">
                  {isPetugas ? 'Saldo Kas Saya' : 'Total Kas Bebas'}
                </span>
                <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-white/15">
                  <Banknote className="h-4 w-4" />
                </span>
              </div>
              <div className="mt-1 font-mono text-2xl xl:text-3xl font-bold tabular-nums tracking-tight">
                {formatIDR(totalKas)}
              </div>
              <div className="mt-1 text-xs text-[var(--text-on-hero-muted)]">
                Arus bersih periode:{' '}
                <strong className="font-mono text-[var(--accent-mint)]">
                  {formatIDRCompact(totalPembayaran + totalOtherIncome - totalExpenses)}
                </strong>
              </div>
            </div>

            <div className="mt-4 h-[135px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={trendSeries}>
                  <defs>
                    <linearGradient id="heroBar" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="var(--chart-1)" stopOpacity={0.95} />
                      <stop offset="100%" stopColor="var(--chart-3)" stopOpacity={0.65} />
                    </linearGradient>
                  </defs>
                  <XAxis dataKey="label" axisLine={false} tickLine={false} tick={{fill: 'rgba(255,240,248,0.72)', fontSize: 10}} />
                  <Tooltip
                    formatter={(v: unknown) => [formatIDR(Number(v ?? 0)), 'Pembayaran']}
                    contentStyle={{
                      background: 'var(--tooltip-bg)',
                      border: '1px solid var(--border-strong)',
                      borderRadius: '10px',
                      color: '#FDF2F8',
                      fontSize: '11px',
                    }}
                  />
                  <Bar dataKey="pembayaran" fill="url(#heroBar)" radius={[8, 8, 4, 4]} />
                </BarChart>
              </ResponsiveContainer>
            </div>

            <div className="mt-3 pt-3 border-t border-white/15 grid grid-cols-2 gap-2 text-xs">
              <div>
                <div className="text-[var(--text-on-hero-muted)]">Tunai Masuk</div>
                <div className="font-mono font-bold">{formatIDRCompact(totalTunaiMasuk)}</div>
              </div>
              <div className="text-right">
                <div className="text-[var(--text-on-hero-muted)]">Transfer Masuk</div>
                <div className="font-mono font-bold">{formatIDRCompact(totalTransferMasuk)}</div>
              </div>
            </div>
          </ParallaxSurface>

          {/* Dual Spline Trend */}
          <div className="bento-card col-span-8 p-5 flex flex-col">
            <div className="flex items-center justify-between gap-3 mb-3">
              <div>
                <h2 className="font-display text-base font-bold text-[var(--text-primary)]">
                  Tren Pembayaran &amp; Pengeluaran
                </h2>
                <p className="text-xs text-[var(--text-muted)]">
                  Perbandingan arus dana masuk dan biaya operasional pada periode terpilih
                </p>
              </div>
              <div className="flex items-center gap-4 text-xs text-[var(--text-secondary)]">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-[var(--chart-1)]" /> Pembayaran
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-[var(--chart-2)]" /> Pengeluaran
                </span>
              </div>
            </div>

            <div className="h-[225px] w-full flex-1">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={trendSeries} margin={{top: 10, right: 8, left: -10, bottom: 0}}>
                  <defs>
                    <linearGradient id="deskG1" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="var(--chart-1)" stopOpacity={0.38} />
                      <stop offset="95%" stopColor="var(--chart-1)" stopOpacity={0.02} />
                    </linearGradient>
                    <linearGradient id="deskG2" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="var(--chart-2)" stopOpacity={0.32} />
                      <stop offset="95%" stopColor="var(--chart-2)" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--grid-line)" />
                  <XAxis dataKey="label" axisLine={false} tickLine={false} tick={{fill: 'var(--text-muted)', fontSize: 11}} />
                  <YAxis axisLine={false} tickLine={false} tickFormatter={(v) => `${Math.round(v / 1000)}rb`} tick={{fill: 'var(--text-muted)', fontSize: 11}} />
                  <Tooltip
                    formatter={(v: unknown, name: unknown) => [
                      formatIDR(Number(v ?? 0)),
                      name === 'pembayaran' ? 'Pembayaran' : 'Pengeluaran',
                    ]}
                    contentStyle={{
                      background: 'var(--tooltip-bg)',
                      border: '1px solid var(--border-strong)',
                      borderRadius: '12px',
                      color: '#FDF2F8',
                      fontSize: '12px',
                    }}
                  />
                  <Area type="monotone" dataKey="pembayaran" stroke="var(--chart-1)" strokeWidth={2.5} fill="url(#deskG1)" />
                  <Area type="monotone" dataKey="pengeluaran" stroke="var(--chart-2)" strokeWidth={2.3} fill="url(#deskG2)" />
                </AreaChart>
              </ResponsiveContainer>
            </div>

            <div className="mt-4 grid grid-cols-4 gap-3 rounded-2xl bg-[var(--surface-muted)] p-3 border border-[var(--border)]">
              <SummaryStrip icon={<TrendingUp className="h-4 w-4 text-[var(--accent-mint)]" />} label="Hari Ini" value={formatIDR(todayTotal)} />
              <SummaryStrip icon={<Banknote className="h-4 w-4 text-[var(--accent-primary)]" />} label="Tunai Masuk" value={formatIDR(totalTunaiMasuk)} />
              <SummaryStrip icon={<ArrowDownRight className="h-4 w-4 text-[var(--accent-plum)]" />} label="Transfer Masuk" value={formatIDR(totalTransferMasuk)} />
              <SummaryStrip icon={<DepositAmanahIcon className="h-4 w-4 text-[var(--accent-amber)]" />} label="Saldo Deposit" value={formatIDR(totalDeposit)} />
            </div>
          </div>
        </div>

        {/* ROW 3: 3-Column Bento (Top Tagihan · Komposisi Donut · Status Gauge) */}
        <div className="grid grid-cols-12 gap-5">
          {/* Top Tagihan Ranked List (Klik baris -> Detail Modal) */}
          <div className="bento-card col-span-4 p-5">
            <div className="flex items-center justify-between mb-3">
              <h2 className="font-display text-base font-bold text-[var(--text-primary)]">
                Tagihan Terbesar
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('tagihan')}
                className="text-xs font-semibold text-[var(--accent-primary)] hover:underline cursor-pointer"
              >
                Lihat Semua
              </button>
            </div>
            <div className="divide-y divide-[var(--border)]">
              {topTagihan.length === 0 ? (
                <p className="py-8 text-center text-xs text-[var(--text-muted)]">Belum ada tagihan pada periode ini.</p>
              ) : (
                topTagihan.map((item, idx) => (
                  <div
                    key={item.title}
                    onClick={() => openTopBillDetail(item)}
                    className="interactive-row py-2.5 px-2 -mx-2 rounded-xl flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[10px] font-bold ${
                          idx === 0
                            ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-text)]'
                            : 'bg-[var(--surface-muted)] text-[var(--text-secondary)]'
                        }`}
                      >
                        {idx + 1}
                      </span>
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--accent-plum-soft)] text-[var(--accent-plum)]">
                        <BookOpen className="h-4 w-4" />
                      </span>
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-[var(--text-primary)] truncate">{item.title}</div>
                        <div className="text-[11px] text-[var(--text-muted)]">{item.count} tagihan · klik detail</div>
                      </div>
                    </div>
                    <span className="font-mono text-xs font-bold tabular-nums text-[var(--text-primary)] shrink-0">
                      {formatIDRCompact(item.total)}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Komposisi Donut */}
          <div className="bento-card col-span-4 p-5 flex flex-col justify-between">
            <div className="flex items-center justify-between mb-1">
              <h2 className="font-display text-base font-bold text-[var(--text-primary)]">
                Komposisi Keuangan
              </h2>
              <span className="text-xs text-[var(--text-muted)]">Aktual</span>
            </div>

            <div className="grid grid-cols-12 items-center gap-2 my-1">
              <div className="col-span-6 h-[170px] relative">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={breakdownItems}
                      dataKey="chartValue"
                      innerRadius={48}
                      outerRadius={72}
                      paddingAngle={2}
                      stroke="var(--pie-stroke)"
                      strokeWidth={2}
                    >
                      {breakdownItems.map((_, idx) => (
                        <Cell key={idx} fill={chartColors[idx % chartColors.length]} />
                      ))}
                    </Pie>
                    <Tooltip
                      formatter={(_v: unknown, _n: unknown, entry: {payload?: {name?: string; value?: number}}) => [
                        formatIDR(entry?.payload?.value ?? 0),
                        entry?.payload?.name ?? '',
                      ]}
                      contentStyle={{
                        background: 'var(--tooltip-bg)',
                        border: '1px solid var(--border-strong)',
                        borderRadius: '10px',
                        color: '#FDF2F8',
                        fontSize: '12px',
                      }}
                    />
                  </PieChart>
                </ResponsiveContainer>
                <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
                  <span className="font-mono text-xs font-bold text-[var(--text-primary)]">
                    {formatIDRCompact(totalKas)}
                  </span>
                  <span className="text-[10px] text-[var(--text-muted)]">Total Kas</span>
                </div>
              </div>

              <div className="col-span-6 space-y-2 text-xs">
                {breakdownItems.map((item, idx) => (
                  <div key={item.name} className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-2 min-w-0">
                      <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{background: chartColors[idx % chartColors.length]}} />
                      <span className="truncate font-medium text-[var(--text-secondary)]">{item.name}</span>
                    </span>
                    <span className="font-mono font-semibold text-[var(--text-primary)] shrink-0">
                      {item.pct}%
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-xl bg-[var(--accent-mint-soft)] border border-[var(--border)] p-3 flex items-start gap-2.5">
              <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[var(--accent-mint)] text-[var(--accent-mint-text)]">
                <Award className="h-3.5 w-3.5" />
              </div>
              <div className="text-[11px] leading-relaxed">
                <div className="font-semibold text-[var(--accent-mint)]">Deposit Terpisah</div>
                <div className="text-[var(--text-secondary)]">
                  Hak kredit santri: <strong className="font-mono">{formatIDR(totalDeposit)}</strong>.
                </div>
              </div>
            </div>
          </div>

          {/* Status Tagihan Semi-Circle Gauge + Ringkasan */}
          <div className="bento-card col-span-4 p-5 flex flex-col justify-between">
            <div className="flex items-center justify-between mb-1">
              <div className="flex items-center gap-2">
                <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[var(--accent-primary-soft)] text-[var(--accent-primary)]">
                  <Lightbulb className="h-4 w-4" />
                </span>
                <h2 className="font-display text-base font-bold text-[var(--text-primary)]">
                  Status Tagihan
                </h2>
              </div>
              <span className="text-xs text-[var(--text-muted)]">{filteredBills.length} total</span>
            </div>

            <div className="h-[130px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={statusStats.map((x) => ({...x, v: x.count || 0.25}))}
                    dataKey="v"
                    startAngle={180}
                    endAngle={0}
                    cx="50%"
                    cy="88%"
                    innerRadius={58}
                    outerRadius={84}
                    paddingAngle={2}
                    stroke="var(--pie-stroke)"
                    strokeWidth={2}
                  >
                    {statusStats.map((x, idx) => (
                      <Cell key={idx} fill={x.color} />
                    ))}
                  </Pie>
                </PieChart>
              </ResponsiveContainer>
            </div>

            <div className="grid grid-cols-4 gap-2 pt-2 border-t border-[var(--border)] text-center">
              {statusStats.map((x) => (
                <div key={x.label}>
                  <div className="font-mono text-xs font-bold" style={{color: x.color}}>
                    {x.pct}%
                  </div>
                  <div className="font-mono text-base font-bold text-[var(--text-primary)] tabular-nums">
                    {x.count}
                  </div>
                  <div className="text-[11px] text-[var(--text-muted)] truncate">{x.label}</div>
                </div>
              ))}
            </div>

            <div className="mt-3 grid grid-cols-2 gap-2 text-[11px]">
              <div className="rounded-xl bg-[var(--surface-muted)] px-3 py-2 flex items-center justify-between">
                <span className="text-[var(--text-muted)]">Setoran Pending</span>
                <span className="font-mono font-bold text-[var(--accent-primary)]">{pendingHandovers}</span>
              </div>
              <div className="rounded-xl bg-[var(--surface-muted)] px-3 py-2 flex items-center justify-between">
                <span className="text-[var(--text-muted)]">Petugas Aktif</span>
                <span className="font-mono font-bold text-[var(--text-primary)]">{activePetugasCount}</span>
              </div>
            </div>
          </div>
        </div>

        {/* Bottom Operational Strip */}
        <div className="bento-card p-4 flex flex-wrap items-center justify-between gap-4 text-xs">
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--accent-mint-soft)] text-[var(--accent-mint)]">
              <ArrowUpRight className="h-4 w-4" />
            </span>
            <div>
              <div className="text-[var(--text-muted)]">Pemasukan Lain Periode</div>
              <div className="font-mono text-sm font-bold text-[var(--text-primary)]">
                {formatIDR(totalOtherIncome)}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-6">
            <div>
              <div className="text-[var(--text-muted)]">Total Pengeluaran</div>
              <div className="font-mono text-sm font-bold text-[var(--accent-danger)]">
                {formatIDR(totalExpenses)}
              </div>
            </div>
            <div className="text-right">
              <div className="text-[var(--text-muted)]">Arus Bersih Periode</div>
              <div className="font-mono text-sm font-bold text-[var(--accent-mint)]">
                {formatIDR(totalPembayaran + totalOtherIncome - totalExpenses)}
              </div>
            </div>
          </div>
        </div>
      </div>

      </div>
      </SmoothHeight>

      {state.settings.bottomBannerEnabled && (
        <section
          aria-label="Foto bagian bawah dashboard"
          className="relative overflow-hidden rounded-[1.5rem] border border-[var(--border-strong)] shadow-[var(--shadow-card)] min-h-[150px] sm:min-h-[190px] flex items-end p-4 sm:p-6"
        >
          <img
            src={resolveHeroBgUrl(state.settings.bottomBannerImageUrl || state.settings.heroImageUrl)}
            alt={state.settings.bottomBannerCaption || state.settings.institutionName}
            className={`absolute inset-0 h-full w-full object-cover ${getImageObjectPositionClass(
              state.settings.bottomBannerImagePosition
            )} transition-all duration-300`}
          />
          <div
            aria-hidden="true"
            className="absolute inset-0"
            style={{
              background:
                'linear-gradient(180deg, rgba(20, 8, 22, 0.08) 0%, rgba(20, 8, 22, 0.72) 100%)',
            }}
          />
          <div className="relative z-10 flex w-full flex-wrap items-end justify-between gap-2">
            <div className="min-w-0">
              {state.settings.bottomBannerCaption ? (
                <p className="font-display text-sm sm:text-base font-bold text-white drop-shadow">
                  {state.settings.bottomBannerCaption}
                </p>
              ) : (
                <p className="font-display text-sm font-semibold text-white/90 drop-shadow">
                  {state.settings.institutionName}
                </p>
              )}
            </div>
            {user.role === 'admin' && (
              <button
                type="button"
                onClick={() => onNavigate('pengaturan')}
                className="inline-flex items-center gap-1.5 rounded-lg bg-white/15 hover:bg-white/25 border border-white/25 px-3 py-1.5 text-[11px] font-semibold text-white backdrop-blur-sm cursor-pointer"
              >
                Atur Foto
              </button>
            )}
          </div>
        </section>
      )}

      <RowDetailModal detail={detailRow} onClose={() => setDetailRow(null)} />
    </div>
  );
};

/* Helper: KPI Card dengan inline mini sparkline */
const SparkKpiCard: React.FC<{
  icon: React.ReactNode;
  iconBg: string;
  label: string;
  value: string;
  delta: string;
  deltaColor: string;
  data: {i: number; v: number}[];
  stroke: string;
  onClick: () => void;
}> = ({icon, iconBg, label, value, delta, deltaColor, data, stroke, onClick}) => (
  <button
    type="button"
    onClick={onClick}
    className="bento-card bento-card-hover p-4 text-left cursor-pointer flex items-end justify-between gap-2"
  >
    <div className="min-w-0">
      <div className="flex items-center gap-2">
        <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${iconBg}`}>
          {icon}
        </span>
        <span className="text-xs font-medium text-[var(--text-secondary)] truncate">{label}</span>
      </div>
      <div className="mt-2.5 font-mono text-2xl font-bold tabular-nums tracking-tight text-[var(--text-primary)] truncate">
        {value}
      </div>
      <div className={`mt-1 text-[11px] font-medium truncate ${deltaColor}`}>{delta}</div>
    </div>
    <div className="h-[46px] w-[78px] shrink-0">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data}>
          <Area
            type="monotone"
            dataKey="v"
            stroke={stroke}
            strokeWidth={2}
            fill={stroke}
            fillOpacity={0.18}
            isAnimationActive={false}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  </button>
);

const SummaryStrip: React.FC<{icon: React.ReactNode; label: string; value: string}> = ({icon, label, value}) => (
  <div className="flex items-center gap-2.5 min-w-0">
    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--surface-solid)] border border-[var(--border)]">
      {icon}
    </span>
    <div className="min-w-0">
      <div className="text-[11px] text-[var(--text-muted)] truncate">{label}</div>
      <div className="font-mono text-xs font-bold tabular-nums text-[var(--text-primary)] truncate">{value}</div>
    </div>
  </div>
);
