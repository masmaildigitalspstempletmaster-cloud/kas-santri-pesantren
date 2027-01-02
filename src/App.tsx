import React, {useEffect, useMemo, useRef, useState} from 'react';
import {
  ArrowUpRight,
  Banknote,
  Bell,
  CalendarRange,
  CreditCard,
  DatabaseBackup,
  FileSpreadsheet,
  History,
  IdCard,
  Layers,
  LayoutDashboard,
  Loader2,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Percent,
  Receipt,
  RefreshCw,
  Settings,
  ShieldCheck,
  UserCheck,
  Users,
} from 'lucide-react';
import type {
  AmbienceMode,
  AppStateSnapshot,
  ColorPaletteId,
  NavPageId,
  UserProfile,
  UserRole,
} from './types';
import {isSupabaseConfigured, supabase} from './lib/supabase';
import {loadStateFromSupabase, recordPaymentViaRpc, syncStateDiffToSupabase} from './lib/supabaseSync';
import {
  getLocalTodayISO,
  isAcademicYearExpired,
  isSessionNearExpiry,
  readCachedTabProfile,
  resolveAppBrandName,
  shouldKeepExistingProfileOnBackgroundError,
  shouldSkipDuplicateProfileFetch,
  writeCachedTabProfile,
} from './lib/paymentHelpers';
import {computeAutoPublishCatchUpBills, getTodayWIBISO} from './lib/automationHelpers';
import {
  commitPageHistory,
  consumeSuppressPop,
  createNavStack,
  ensureRootHistoryGuard,
  getOpenOverlayCount,
  isExitingApp,
  performAppExit,
  popNavStack,
  popTopOverlayFromBack,
  pushNavStack,
  rearmRootPageHistory,
  registerBackOverlay,
} from './lib/backNavigation';
import {makeId} from './lib/format';
import {EMPTY_PRODUCTION_STATE, SANDBOX_PREVIEW_STATE} from './data/initialState';
import {
  BottomSheet,
  BrandLoadingScreen,
  DepositAmanahIcon,
  OfflineIndicator,
  PWAInstallButton,
} from './components/MotionUI';
import {ActionFeedbackProvider, useActionFeedback} from './components/ActionFeedback';
import {QuickEntityProvider} from './components/QuickEntityPopover';
import {QrScannerProvider} from './components/QrScannerModal';
import {QuickQrActionFab} from './components/QuickQrActionFab';
import {ComfortPreferencesPicker} from './components/ComfortPreferencesPicker';
import {
  applyUiPrefsToDocument,
  loadUiPrefs,
  saveUiPrefs,
  type UiPreferences,
} from './lib/uiPreferences';
import {
  AppearanceAmbiencePicker,
  ColorPalettePicker,
  PALETTE_META_COLOR,
} from './components/AppearanceAmbiencePicker';
import {AuthErrorScreen, ChangePasswordScreen, LoginScreen, MissingProfileScreen} from './components/LoginScreen';
import {BentoDashboard} from './components/BentoDashboard';
import {KelasKamarPage, SantriPage, TahunAjaranPage} from './components/StudentsModule';
import {CetakKartuPage} from './components/CetakKartuPage';
import {
  KeringananPage,
  PembayaranPage,
  RiwayatPembatalanPage,
  TagihanPage,
  type RecordPaymentInput,
} from './components/BillingAndPaymentModule';
import {
  AuditPage,
  BackupResetPage,
  DepositPage,
  KasSetoranPage,
  LaporanPage,
  NotifikasiPage,
  PemasukanPengeluaranPage,
  PengaturanPage,
  PenggunaPage,
  ProfilPage,
  PusatPersetujuanPage,
} from './components/FinanceAndSystemModule';

interface MenuEntry {
  id: NavPageId;
  label: string;
  group: 'Utama' | 'Santri' | 'Keuangan' | 'Kas' | 'Sistem';
  icon: React.ReactNode;
  roles: UserRole[];
}

const ALL_MENUS: MenuEntry[] = [
  {id: 'dashboard', label: 'Dashboard', group: 'Utama', icon: <LayoutDashboard className="h-[18px] w-[18px]" />, roles: ['pimpinan', 'admin', 'petugas']},
  {id: 'santri', label: 'Data Santri', group: 'Santri', icon: <Users className="h-[18px] w-[18px]" />, roles: ['pimpinan', 'admin', 'petugas']},
  {id: 'cetak_kartu', label: 'Cetak Kartu', group: 'Santri', icon: <IdCard className="h-[18px] w-[18px]" />, roles: ['admin']},
  {id: 'kelas_kamar', label: 'Kelas & Kamar', group: 'Santri', icon: <Layers className="h-[18px] w-[18px]" />, roles: ['admin']},
  {id: 'tahun_ajaran', label: 'Tahun Ajaran', group: 'Santri', icon: <CalendarRange className="h-[18px] w-[18px]" />, roles: ['admin']},
  {id: 'tagihan', label: 'Tagihan', group: 'Keuangan', icon: <FileSpreadsheet className="h-[18px] w-[18px]" />, roles: ['pimpinan', 'admin', 'petugas']},
  {id: 'keringanan', label: 'Keringanan', group: 'Keuangan', icon: <Percent className="h-[18px] w-[18px]" />, roles: ['admin']},
  {id: 'pembayaran', label: 'Pembayaran', group: 'Keuangan', icon: <CreditCard className="h-[18px] w-[18px]" />, roles: ['admin', 'petugas']},
  {id: 'riwayat_transaksi', label: 'Riwayat', group: 'Keuangan', icon: <Receipt className="h-[18px] w-[18px]" />, roles: ['pimpinan', 'admin', 'petugas']},
  {id: 'deposit', label: 'Deposit Santri', group: 'Keuangan', icon: <DepositAmanahIcon className="h-[18px] w-[18px]" />, roles: ['pimpinan', 'admin', 'petugas']},
  {id: 'pemasukan', label: 'Kas Lain & Biaya', group: 'Keuangan', icon: <ArrowUpRight className="h-[18px] w-[18px]" />, roles: ['pimpinan', 'admin']},
  {id: 'kas_setoran', label: 'Kas & Setoran', group: 'Kas', icon: <Banknote className="h-[18px] w-[18px]" />, roles: ['pimpinan', 'admin', 'petugas']},
  {id: 'laporan', label: 'Laporan', group: 'Kas', icon: <FileSpreadsheet className="h-[18px] w-[18px]" />, roles: ['pimpinan', 'admin']},
  {id: 'pusat_persetujuan', label: 'Persetujuan', group: 'Sistem', icon: <ShieldCheck className="h-[18px] w-[18px]" />, roles: ['admin', 'pimpinan', 'petugas']},
  {id: 'pemberitahuan', label: 'Pemberitahuan', group: 'Sistem', icon: <Bell className="h-[18px] w-[18px]" />, roles: ['pimpinan', 'admin', 'petugas']},
  {id: 'pengguna', label: 'Pengguna', group: 'Sistem', icon: <UserCheck className="h-[18px] w-[18px]" />, roles: ['admin']},
  {id: 'pengaturan', label: 'Pengaturan', group: 'Sistem', icon: <Settings className="h-[18px] w-[18px]" />, roles: ['admin']},
  {id: 'backup_reset', label: 'Backup & Reset', group: 'Sistem', icon: <DatabaseBackup className="h-[18px] w-[18px]" />, roles: ['pimpinan', 'admin', 'petugas']},
  {id: 'audit', label: 'Riwayat Audit', group: 'Sistem', icon: <History className="h-[18px] w-[18px]" />, roles: ['pimpinan', 'admin']},
  {id: 'profil', label: 'Profil', group: 'Sistem', icon: <UserCheck className="h-[18px] w-[18px]" />, roles: ['pimpinan', 'admin', 'petugas']},
];

const TAB_STORAGE_PAGE = 'kassantri_tab_page';
const TAB_STORAGE_ROLE = 'kassantri_tab_role';
const PREVIEW_AUTH_KEY = 'kassantri_preview_logged_in';
const SIDEBAR_STORAGE_KEY = 'kassantri_sidebar_collapsed';
const PERSIST_HERO_KEY = 'kassantri_hero_config_v1';

const VALID_PALETTES: ColorPaletteId[] = [
  'coral-plum',
  'emerald-gold',
  'sapphire-teal',
  'indigo-violet',
  'amber-bronze',
  'rose-berry',
];

function readRolePalette(targetRole: UserRole): ColorPaletteId {
  try {
    const saved = window.localStorage.getItem(`kassantri_palette_role_${targetRole}`) as ColorPaletteId | null;
    if (saved && VALID_PALETTES.includes(saved)) return saved;
  } catch {
    // ignore
  }
  return 'coral-plum';
}

function loadInitialState(): AppStateSnapshot {
  const base = isSupabaseConfigured ? EMPTY_PRODUCTION_STATE : SANDBOX_PREVIEW_STATE;
  try {
    const raw = window.localStorage.getItem(PERSIST_HERO_KEY);
    if (!raw) return base;
    const saved = JSON.parse(raw) as Partial<{
      institutionName: string;
      institutionCode: string;
      heroImageUrl: string;
      heroImageGallery: AppStateSnapshot['settings']['heroImageGallery'];
      heroRotationMode: AppStateSnapshot['settings']['heroRotationMode'];
      heroImagePosition: AppStateSnapshot['settings']['heroImagePosition'];
      bottomBannerEnabled: boolean;
      bottomBannerImageUrl: string;
      bottomBannerImagePosition: AppStateSnapshot['settings']['bottomBannerImagePosition'];
      bottomBannerCaption: string;
      storagePlan: AppStateSnapshot['settings']['storagePlan'];
      storageDbLimitMB: number;
      storageBucketLimitMB: number;
      quotes: AppStateSnapshot['quotes'];
    }>;
    return {
      ...base,
      settings: {
        ...base.settings,
        ...(saved.institutionName ? {institutionName: saved.institutionName} : {}),
        ...(saved.institutionCode ? {institutionCode: saved.institutionCode} : {}),
        ...(saved.heroImageUrl ? {heroImageUrl: saved.heroImageUrl} : {}),
        ...(saved.heroImageGallery ? {heroImageGallery: saved.heroImageGallery} : {}),
        ...(saved.heroRotationMode ? {heroRotationMode: saved.heroRotationMode} : {}),
        ...(saved.heroImagePosition ? {heroImagePosition: saved.heroImagePosition} : {}),
        ...(typeof saved.bottomBannerEnabled === 'boolean' ? {bottomBannerEnabled: saved.bottomBannerEnabled} : {}),
        ...(saved.bottomBannerImageUrl ? {bottomBannerImageUrl: saved.bottomBannerImageUrl} : {}),
        ...(saved.bottomBannerImagePosition ? {bottomBannerImagePosition: saved.bottomBannerImagePosition} : {}),
        ...(typeof saved.bottomBannerCaption === 'string' ? {bottomBannerCaption: saved.bottomBannerCaption} : {}),
        ...(saved.storagePlan ? {storagePlan: saved.storagePlan} : {}),
        ...(typeof saved.storageDbLimitMB === 'number' ? {storageDbLimitMB: saved.storageDbLimitMB} : {}),
        ...(typeof saved.storageBucketLimitMB === 'number' ? {storageBucketLimitMB: saved.storageBucketLimitMB} : {}),
      },
      ...(Array.isArray(saved.quotes) ? {quotes: saved.quotes} : {}),
    };
  } catch {
    return base;
  }
}

function readUserAmbience(userId: string): AmbienceMode {
  try {
    const saved = window.localStorage.getItem(`kassantri_ambience_${userId}`) as AmbienceMode | null;
    if (saved === 'light' || saved === 'dim' || saved === 'dark') return saved;
  } catch {
    // ignore
  }
  return 'dark';
}

const AppShell: React.FC = () => {
  const {notify, beginSaving, endSaving} = useActionFeedback();
  const [state, setState] = useState<AppStateSnapshot>(loadInitialState);
  const stateRef = useRef<AppStateSnapshot>(state);
  useEffect(() => {
    stateRef.current = state;
  }, [state]);
  const syncQueueRef = useRef<Promise<void>>(Promise.resolve());
  const [dataLoading, setDataLoading] = useState<boolean>(false);
  const [syncing, setSyncing] = useState<boolean>(false);
  const [preselectedPaymentStudentId, setPreselectedPaymentStudentId] = useState<string | null>(null);
  const [preselectedConcessionStudentId, setPreselectedConcessionStudentId] = useState<string | null>(null);
  const [preselectedCardStudentId, setPreselectedCardStudentId] = useState<string | null>(null);
  const [quickBillsNis, setQuickBillsNis] = useState<string | null>(null);
  const [quickDepositNis, setQuickDepositNis] = useState<string | null>(null);
  const [quickDetailStudentId, setQuickDetailStudentId] = useState<string | null>(null);
  const [focusPeriodList, setFocusPeriodList] = useState(false);
  const handledExpiredYearIdsRef = useRef<Set<string>>(new Set());
  const appBrandName = resolveAppBrandName(state.settings.appName);

  // Isolasi multi-tab: setiap tab menyimpan peran & halaman di sessionStorage sendiri
  const [role, setRole] = useState<UserRole>(() => {
    try {
      const saved = window.sessionStorage.getItem(TAB_STORAGE_ROLE) as UserRole | null;
      return saved && ['pimpinan', 'admin', 'petugas'].includes(saved) ? saved : 'admin';
    } catch {
      return 'admin';
    }
  });

  const [page, setPage] = useState<NavPageId>(() => {
    try {
      return (window.sessionStorage.getItem(TAB_STORAGE_PAGE) as NavPageId) || 'dashboard';
    } catch {
      return 'dashboard';
    }
  });

  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(SIDEBAR_STORAGE_KEY) === '1';
    } catch {
      return false;
    }
  });

  const [tabletExpanded, setTabletExpanded] = useState(false);
  const [menuSheetOpen, setMenuSheetOpen] = useState(false);
  const [exitConfirmOpen, setExitConfirmOpen] = useState(false);
  const exitConfirmOpenRef = useRef(false);
  exitConfirmOpenRef.current = exitConfirmOpen;
  const navStackRef = useRef(createNavStack('dashboard', page));
  const [navTooltip, setNavTooltip] = useState<{label: string; top: number; left: number} | null>(null);

  // Status autentikasi nyata Supabase (terisolasi per tab melalui sessionStorage)
  const [authLoading, setAuthLoading] = useState<boolean>(isSupabaseConfigured);
  const [authUserId, setAuthUserId] = useState<string | null>(null);
  const [authEmail, setAuthEmail] = useState<string>('');
  const [authProfile, setAuthProfile] = useState<UserProfile | null>(null);
  const [profileMissing, setProfileMissing] = useState<boolean>(false);
  const [profileLoading, setProfileLoading] = useState<boolean>(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [passwordRecovery, setPasswordRecovery] = useState<boolean>(() => {
    try {
      return window.location.hash.includes('type=recovery');
    } catch {
      return false;
    }
  });

  // Status login mode pratinjau lokal (hanya saat Supabase belum dikonfigurasi)
  const [previewLoggedIn, setPreviewLoggedIn] = useState<boolean>(() => {
    if (isSupabaseConfigured) return false;
    try {
      return window.sessionStorage.getItem(PREVIEW_AUTH_KEY) === '1';
    } catch {
      return false;
    }
  });

  const authProfileRef = useRef<UserProfile | null>(null);
  useEffect(() => {
    authProfileRef.current = authProfile;
  }, [authProfile]);
  const profileReqIdRef = useRef(0);
  const inFlightProfileUidRef = useRef<string | null>(null);

  const getTabStorage = () => {
    try {
      return typeof window !== 'undefined' ? window.localStorage : null;
    } catch {
      return null;
    }
  };

  const loadUserProfile = async (
    uid: string,
    emailFallback: string,
    options: {isBackgroundRefresh?: boolean; force?: boolean} = {}
  ) => {
    if (!supabase) return;
    const {isBackgroundRefresh = false, force = false} = options;

    if (shouldSkipDuplicateProfileFetch(inFlightProfileUidRef.current, uid, force)) {
      return;
    }

    const reqId = ++profileReqIdRef.current;
    inFlightProfileUidRef.current = uid;

    // Jika belum ada di state tapi ada di cache tab ini, tampilkan langsung agar bebas kedipan
    const cachedForUid = readCachedTabProfile(getTabStorage(), uid);
    if (!authProfileRef.current && cachedForUid && !force) {
      authProfileRef.current = cachedForUid;
      setAuthProfile(cachedForUid);
      setRole(cachedForUid.role);
      setProfileMissing(false);
    }

    const keepExisting = shouldKeepExistingProfileOnBackgroundError(
      authProfileRef.current,
      uid,
      isBackgroundRefresh || Boolean(cachedForUid && !force)
    );

    if (!keepExisting) {
      setAuthError(null);
      setProfileMissing(false);
      setProfileLoading(true);
    }

    let timedOut = false;
    const timeoutId = window.setTimeout(() => {
      if (profileReqIdRef.current !== reqId) return;
      timedOut = true;
      inFlightProfileUidRef.current = null;
      setProfileLoading(false);
      if (!keepExisting) {
        setAuthError('Waktu koneksi ke Supabase habis (timeout 15 detik). Periksa koneksi internet atau status proyek Supabase Anda.');
        setAuthProfile(null);
      }
    }, 15000);

    try {
      // Pastikan JWT aktif & segar sebelum membaca user_profiles (agar auth.uid() tidak null saat perpindahan tab)
      const {data: sessionInfo} = await supabase.auth.getSession();
      if (!sessionInfo.session || isSessionNearExpiry(sessionInfo.session.expires_at)) {
        try {
          await supabase.auth.refreshSession();
        } catch {
          // lanjutkan percobaan query dengan sesi saat ini
        }
      }

      const fetchRow = () =>
        supabase!
          .from('user_profiles')
          .select('id, username, full_name, email, phone, role, is_first_admin, must_change_password, is_active')
          .eq('id', uid)
          .maybeSingle();

      const retryDelaysMs = [800, 1600];
      let {data, error} = await fetchRow();

      for (const delay of retryDelaysMs) {
        if (data && !error) break;
        if (timedOut || profileReqIdRef.current !== reqId) return;
        await new Promise((resolve) => window.setTimeout(resolve, delay));
        if (timedOut || profileReqIdRef.current !== reqId) return;
        try {
          await supabase.auth.refreshSession();
        } catch {
          // ignore refresh glitch on retry
        }
        const retry = await fetchRow();
        data = retry.data;
        error = retry.error;
      }

      window.clearTimeout(timeoutId);
      if (timedOut || profileReqIdRef.current !== reqId) return;
      inFlightProfileUidRef.current = null;
      setProfileLoading(false);

      if (error) {
        if (!keepExisting) {
          setAuthError(`Gagal memuat profil akun: ${error.message}`);
          setAuthProfile(null);
          setProfileMissing(false);
        }
        return;
      }

      if (!data) {
        if (!keepExisting) {
          writeCachedTabProfile(getTabStorage(), null);
          setAuthProfile(null);
          setProfileMissing(true);
        }
        return;
      }

      if (!data.is_active) {
        writeCachedTabProfile(getTabStorage(), null);
        setAuthError('Akun Anda sedang dinonaktifkan oleh Admin. Silakan hubungi pengurus.');
        await supabase.auth.signOut();
        setAuthUserId(null);
        setAuthEmail('');
        setAuthProfile(null);
        authProfileRef.current = null;
        setProfileMissing(false);
        return;
      }

      const mappedRole = data.role as UserRole;
      const verifiedProfile: UserProfile = {
        id: data.id,
        username: data.username,
        fullName: data.full_name,
        email: data.email || emailFallback,
        phone: data.phone ?? undefined,
        role: mappedRole,
        isFirstAdmin: Boolean(data.is_first_admin),
        mustChangePassword: Boolean(data.must_change_password),
        isActive: Boolean(data.is_active),
      };
      writeCachedTabProfile(getTabStorage(), verifiedProfile);
      authProfileRef.current = verifiedProfile;
      setAuthProfile(verifiedProfile);
      setRole(mappedRole);
      setProfileMissing(false);
      setAuthError(null);
    } catch (err) {
      window.clearTimeout(timeoutId);
      if (timedOut || profileReqIdRef.current !== reqId) return;
      inFlightProfileUidRef.current = null;
      setProfileLoading(false);
      if (!keepExisting) {
        setAuthError(err instanceof Error ? err.message : 'Gagal membaca profil pengguna.');
        setAuthProfile(null);
      }
    }
  };

  useEffect(() => {
    const client = supabase;
    if (!isSupabaseConfigured || !client) {
      setAuthLoading(false);
      return;
    }

    let mounted = true;
    const isRecoveryHash = (() => {
      try {
        return window.location.hash.includes('type=recovery');
      } catch {
        return false;
      }
    })();

    const initSession = async () => {
      try {
        const {data} = await client.auth.getSession();
        if (!mounted) return;
        const sessionUser = data.session?.user;
        if (sessionUser) {
          setAuthUserId(sessionUser.id);
          setAuthEmail(sessionUser.email ?? '');
          if (isRecoveryHash) {
            setPasswordRecovery(true);
          } else {
            // Hydrate cache tab instan agar pindah tab Admin/Pimpinan <-> Petugas tidak pernah berkedip
            const cached = readCachedTabProfile(getTabStorage(), sessionUser.id);
            if (cached) {
              authProfileRef.current = cached;
              setAuthProfile(cached);
              setRole(cached.role);
              setProfileMissing(false);
              setAuthLoading(false);
              void loadUserProfile(sessionUser.id, sessionUser.email ?? '', {isBackgroundRefresh: true});
            } else {
              await loadUserProfile(sessionUser.id, sessionUser.email ?? '');
            }
          }
        } else {
          writeCachedTabProfile(getTabStorage(), null);
          setAuthUserId(null);
          setAuthEmail('');
          setAuthProfile(null);
          authProfileRef.current = null;
          setProfileMissing(false);
        }
      } catch (err) {
        if (mounted) {
          setAuthError(err instanceof Error ? err.message : 'Gagal memeriksa sesi login.');
        }
      } finally {
        if (mounted) setAuthLoading(false);
      }
    };

    initSession();

    const {data: authSub} = client.auth.onAuthStateChange((event, session) => {
      if (!mounted) return;
      const sessionUser = session?.user;
      if (event === 'PASSWORD_RECOVERY' && sessionUser) {
        setAuthUserId(sessionUser.id);
        setAuthEmail(sessionUser.email ?? '');
        setPasswordRecovery(true);
        setAuthError(null);
        setAuthLoading(false);
        return;
      }
      if (sessionUser) {
        setAuthUserId(sessionUser.id);
        setAuthEmail(sessionUser.email ?? '');
        if (event === 'SIGNED_IN' || event === 'USER_UPDATED') {
          const isSameActiveUser = authProfileRef.current?.id === sessionUser.id;
          window.setTimeout(() => {
            if (mounted && !window.location.hash.includes('type=recovery')) {
              void loadUserProfile(sessionUser.id, sessionUser.email ?? '', {isBackgroundRefresh: isSameActiveUser});
            }
          }, 0);
        }
      } else if (event === 'SIGNED_OUT') {
        writeCachedTabProfile(getTabStorage(), null);
        inFlightProfileUidRef.current = null;
        authProfileRef.current = null;
        setAuthUserId(null);
        setAuthEmail('');
        setAuthProfile(null);
        setProfileMissing(false);
        setProfileLoading(false);
        setPasswordRecovery(false);
      }
    });

    return () => {
      mounted = false;
      authSub.subscription.unsubscribe();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const hydrateFromSupabase = async (profile: UserProfile, showToast = false) => {
    if (!isSupabaseConfigured || !supabase) return;
    setDataLoading(true);
    try {
      let localOverrides: Partial<{
        heroImageUrl: string;
        heroImageGallery: AppStateSnapshot['settings']['heroImageGallery'];
        heroRotationMode: AppStateSnapshot['settings']['heroRotationMode'];
        heroImagePosition: AppStateSnapshot['settings']['heroImagePosition'];
        bottomBannerEnabled: boolean;
        bottomBannerImageUrl: string;
        bottomBannerImagePosition: AppStateSnapshot['settings']['bottomBannerImagePosition'];
        bottomBannerCaption: string;
        storagePlan: AppStateSnapshot['settings']['storagePlan'];
        storageDbLimitMB: number;
        storageBucketLimitMB: number;
        quotes: AppStateSnapshot['quotes'];
      }> = {};
      try {
        const raw = window.localStorage.getItem(PERSIST_HERO_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          localOverrides = {
            ...(parsed.heroImageUrl ? {heroImageUrl: parsed.heroImageUrl} : {}),
            ...(parsed.heroImageGallery ? {heroImageGallery: parsed.heroImageGallery} : {}),
            ...(parsed.heroRotationMode ? {heroRotationMode: parsed.heroRotationMode} : {}),
            ...(parsed.heroImagePosition ? {heroImagePosition: parsed.heroImagePosition} : {}),
            ...(typeof parsed.bottomBannerEnabled === 'boolean' ? {bottomBannerEnabled: parsed.bottomBannerEnabled} : {}),
            ...(parsed.bottomBannerImageUrl ? {bottomBannerImageUrl: parsed.bottomBannerImageUrl} : {}),
            ...(parsed.bottomBannerImagePosition ? {bottomBannerImagePosition: parsed.bottomBannerImagePosition} : {}),
            ...(typeof parsed.bottomBannerCaption === 'string' ? {bottomBannerCaption: parsed.bottomBannerCaption} : {}),
            ...(parsed.storagePlan ? {storagePlan: parsed.storagePlan} : {}),
            ...(typeof parsed.storageDbLimitMB === 'number' ? {storageDbLimitMB: parsed.storageDbLimitMB} : {}),
            ...(typeof parsed.storageBucketLimitMB === 'number' ? {storageBucketLimitMB: parsed.storageBucketLimitMB} : {}),
            ...(Array.isArray(parsed.quotes) ? {quotes: parsed.quotes} : {}),
          };
        }
      } catch {
        // ignore
      }
      const loaded = await loadStateFromSupabase(profile, localOverrides);
      stateRef.current = loaded;
      setState(loaded);

      // Idempotent catch-up otomatisasi (aman walau pg_cron 01:00 WIB belum aktif)
      if (profile.role === 'admin' && isSupabaseConfigured) {
        const todayWIB = getTodayWIBISO();
        const catchUp = computeAutoPublishCatchUpBills({
          state: loaded,
          todayISO: todayWIB,
          makeBillId: () => makeId('bl'),
        });
        if (catchUp.newBills.length > 0) {
          const totalAuto = catchUp.newBills.length;
          const nextAutoState: AppStateSnapshot = {
            ...loaded,
            bills: [...catchUp.newBills, ...loaded.bills],
            auditLogs: [
              {
                id: makeId('au'),
                actorName: profile.fullName,
                actorRole: profile.role,
                action: 'AUTO_PUBLISH_CATCHUP',
                entityTable: 'bills',
                summary: `Otomatisasi menerbitkan ${catchUp.monthlyCount} tagihan bulanan dan ${catchUp.nonMonthlyCount} tagihan nonbulanan (${todayWIB})`,
                createdAt: new Date().toISOString(),
              },
              ...loaded.auditLogs,
            ],
          };
          stateRef.current = nextAutoState;
          setState(nextAutoState);
          void syncStateDiffToSupabase(loaded, nextAutoState, profile).then((res) => {
            if (res.errors.length === 0) {
              stateRef.current = res.normalizedNext;
              setState(res.normalizedNext);
              notify(`${totalAuto} tagihan otomatis berhasil diterbitkan sesuai jadwal.`, 'success');
            }
          });
        }
      }

      if (showToast) notify('Data berhasil dimuat ulang dari Supabase.', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal memuat data dari Supabase.', 'error');
    } finally {
      setDataLoading(false);
    }
  };

  useEffect(() => {
    if (isSupabaseConfigured && authProfile && !passwordRecovery && !authProfile.mustChangePassword) {
      void hydrateFromSupabase(authProfile, false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authProfile?.id, passwordRecovery, authProfile?.mustChangePassword]);

  const handleLogout = async () => {
    if (isSupabaseConfigured && supabase) {
      try {
        await supabase.auth.signOut();
      } catch {
        // Tetap bersihkan state lokal meskipun jaringan sedang offline
      }
    }
    writeCachedTabProfile(getTabStorage(), null);
    inFlightProfileUidRef.current = null;
    authProfileRef.current = null;
    try {
      window.sessionStorage.removeItem(TAB_STORAGE_PAGE);
      window.sessionStorage.removeItem(TAB_STORAGE_ROLE);
      window.sessionStorage.removeItem(PREVIEW_AUTH_KEY);
      if (window.location.hash.includes('type=recovery')) {
        window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);
      }
    } catch {
      // ignore
    }
    setAuthUserId(null);
    setAuthEmail('');
    setAuthProfile(null);
    setProfileMissing(false);
    setProfileLoading(false);
    setAuthError(null);
    setPasswordRecovery(false);
    setPreviewLoggedIn(false);
    setMenuSheetOpen(false);
    setTabletExpanded(false);
    setPage('dashboard');
    notify('Anda telah keluar dari akun.', 'info');
  };

  const handlePreviewLogin = (nextRole: UserRole) => {
    setRole(nextRole);
    setPage('dashboard');
    setPreviewLoggedIn(true);
    try {
      window.sessionStorage.setItem(PREVIEW_AUTH_KEY, '1');
      window.sessionStorage.setItem(TAB_STORAGE_ROLE, nextRole);
    } catch {
      // ignore
    }
    notify(`Masuk ke mode pratinjau sebagai ${nextRole}.`, 'success');
  };

  const activeUser: UserProfile = useMemo(() => {
    if (isSupabaseConfigured && authProfile) return authProfile;
    const found = state.users.find((u) => u.role === role);
    if (found) return found;
    return {
      id: `preview-${role}`,
      username: role,
      fullName: role === 'admin' ? 'Admin Utama' : role === 'pimpinan' ? 'Pimpinan Pesantren' : 'Petugas Kas',
      email: `${role}@pesantren.id`,
      role,
      mustChangePassword: false,
      isActive: true,
    };
  }, [authProfile, state.users, role]);

  // Preferensi Appearance & Ambience disimpan INDIVIDUAL per pengguna
  const [ambience, setAmbience] = useState<AmbienceMode>(() => readUserAmbience(activeUser.id));
  // Preferensi Warna Dasar disimpan TERPISAH untuk masing-masing ROLE
  const [palette, setPalette] = useState<ColorPaletteId>(() => readRolePalette(activeUser.role));
  // Preferensi Ukuran Teks & Kepadatan Baris disimpan INDIVIDUAL per pengguna
  const [uiPrefs, setUiPrefs] = useState<UiPreferences>(() => loadUiPrefs(activeUser.id));

  useEffect(() => {
    setAmbience(readUserAmbience(activeUser.id));
    setUiPrefs(loadUiPrefs(activeUser.id));
  }, [activeUser.id]);

  useEffect(() => {
    setPalette(readRolePalette(activeUser.role));
  }, [activeUser.role]);

  useEffect(() => {
    applyUiPrefsToDocument(uiPrefs);
  }, [uiPrefs]);

  const handleChangeAmbience = (next: AmbienceMode) => {
    setAmbience(next);
    try {
      window.localStorage.setItem(`kassantri_ambience_${activeUser.id}`, next);
    } catch {
      // ignore
    }
  };

  const handleChangePalette = (next: ColorPaletteId) => {
    setPalette(next);
    try {
      window.localStorage.setItem(`kassantri_palette_role_${activeUser.role}`, next);
    } catch {
      // ignore
    }
  };

  const handleChangeUiPrefs = (next: UiPreferences) => {
    setUiPrefs(next);
    saveUiPrefs(activeUser.id, next);
  };

  useEffect(() => {
    const html = document.documentElement;
    html.classList.remove('theme-light', 'theme-dim', 'theme-dark', 'theme-dark-plum', 'theme-soft-lavender', 'theme-cream-peach', 'dark');
    html.classList.add(`theme-${ambience}`);
    if (ambience === 'dark' || ambience === 'dim') html.classList.add('dark');
    html.dataset.palette = palette;
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) metaTheme.setAttribute('content', PALETTE_META_COLOR[palette][ambience]);
  }, [ambience, palette]);

  useEffect(() => {
    try {
      window.sessionStorage.setItem(TAB_STORAGE_PAGE, page);
    } catch {
      // ignore
    }
  }, [page]);

  useEffect(() => {
    try {
      window.sessionStorage.setItem(TAB_STORAGE_ROLE, role);
    } catch {
      // ignore
    }
  }, [role]);

  useEffect(() => {
    try {
      window.localStorage.setItem(SIDEBAR_STORAGE_KEY, sidebarCollapsed ? '1' : '0');
    } catch {
      // ignore
    }
  }, [sidebarCollapsed]);

  // Persist pengaturan identitas, foto hero banner (atas & bawah), galeri, rotasi, kutipan, dan preset kuota storage
  useEffect(() => {
    try {
      window.localStorage.setItem(
        PERSIST_HERO_KEY,
        JSON.stringify({
          institutionName: state.settings.institutionName,
          institutionCode: state.settings.institutionCode,
          heroImageUrl: state.settings.heroImageUrl,
          heroImageGallery: state.settings.heroImageGallery,
          heroRotationMode: state.settings.heroRotationMode,
          heroImagePosition: state.settings.heroImagePosition,
          bottomBannerEnabled: state.settings.bottomBannerEnabled,
          bottomBannerImageUrl: state.settings.bottomBannerImageUrl,
          bottomBannerImagePosition: state.settings.bottomBannerImagePosition,
          bottomBannerCaption: state.settings.bottomBannerCaption,
          storagePlan: state.settings.storagePlan,
          storageDbLimitMB: state.settings.storageDbLimitMB,
          storageBucketLimitMB: state.settings.storageBucketLimitMB,
          quotes: state.quotes,
        })
      );
    } catch {
      // Jika storage penuh (mis. gambar sangat besar), jangan gagalkan aplikasi
    }
  }, [
    state.settings.institutionName,
    state.settings.institutionCode,
    state.settings.heroImageUrl,
    state.settings.heroImageGallery,
    state.settings.heroRotationMode,
    state.settings.heroImagePosition,
    state.settings.bottomBannerEnabled,
    state.settings.bottomBannerImageUrl,
    state.settings.bottomBannerImagePosition,
    state.settings.bottomBannerCaption,
    state.settings.storagePlan,
    state.settings.storageDbLimitMB,
    state.settings.storageBucketLimitMB,
    state.quotes,
  ]);

  const allowedMenus = useMemo(() => ALL_MENUS.filter((m) => m.roles.includes(role)), [role]);

  // Mobile (< 768px): Bottom Navigation ringkas (4 menu utama + Menu)
  const mobileBottomTabs = useMemo(() => {
    const ids: NavPageId[] =
      role === 'petugas'
        ? ['dashboard', 'santri', 'pembayaran', 'kas_setoran']
        : ['dashboard', 'santri', 'tagihan', 'kas_setoran'];
    return ids.map((id) => allowedMenus.find((m) => m.id === id)).filter(Boolean) as MenuEntry[];
  }, [allowedMenus, role]);

  const groupedMenus = useMemo(() => {
    const groups = new Map<string, MenuEntry[]>();
    for (const m of allowedMenus.filter((x) => x.id !== 'profil' && x.id !== 'pemberitahuan')) {
      groups.set(m.group, [...(groups.get(m.group) ?? []), m]);
    }
    return Array.from(groups.entries());
  }, [allowedMenus]);

  const currentMenu = allowedMenus.find((m) => m.id === page) ?? allowedMenus[0];
  const unreadCount = state.notifications.filter((n) => (!n.roleTarget || n.roleTarget === role) && !n.isRead).length;
  const activeYear = state.academicYears.find((y) => y.isActive);
  const activeYearLabel = activeYear ? `Tahun Ajaran ${activeYear.name}` : 'Tanpa Periode Aktif';
  const activeYearShortLabel = activeYear ? `TA ${activeYear.name}` : 'Tanpa Periode';

  const userInitials = activeUser.fullName
    .split(' ')
    .slice(0, 2)
    .map((w) => w[0])
    .join('');

  const handleUpdate = (updater: (prev: AppStateSnapshot) => AppStateSnapshot, message?: string) => {
    const prevSnapshot = stateRef.current;
    const nextSnapshot = updater(prevSnapshot);

    if (!isSupabaseConfigured || !authProfile) {
      stateRef.current = nextSnapshot;
      setState(nextSnapshot);
      if (message) notify(message, 'success');
      return;
    }

    // Optimistic update sementara proses simpan ke Supabase berjalan berurutan (queued)
    stateRef.current = nextSnapshot;
    setState(nextSnapshot);
    setSyncing(true);
    beginSaving('Menyimpan perubahan...');

    syncQueueRef.current = syncQueueRef.current.then(async () => {
      try {
        const result = await syncStateDiffToSupabase(prevSnapshot, nextSnapshot, authProfile);
        if (result.errors.length > 0) {
          console.error('[Supabase sync errors]', result.errors);
          notify(`Gagal menyimpan ke Supabase: ${result.errors[0]}`, 'error');
          // Muat ulang dari database agar tampilan selalu sesuai data yang benar-benar tersimpan
          await hydrateFromSupabase(authProfile, false);
        } else {
          // Terapkan ID UUID hasil normalisasi ke state lokal bila belum ada update susulan
          if (stateRef.current === nextSnapshot) {
            stateRef.current = result.normalizedNext;
            setState(result.normalizedNext);
          }
          if (message) notify(message, 'success');
        }
      } catch (err) {
        notify(err instanceof Error ? err.message : 'Gagal menyimpan perubahan ke Supabase.', 'error');
        await hydrateFromSupabase(authProfile, false);
      } finally {
        setSyncing(false);
        endSaving();
      }
    });
  };

  const isInsideAppShell =
    (!isSupabaseConfigured && previewLoggedIn) ||
    (isSupabaseConfigured && Boolean(authUserId && authProfile && !passwordRecovery && !authProfile.mustChangePassword));

  // Daftarkan drawer navigasi tablet ke tumpukan tombol Back
  useEffect(() => {
    if (!tabletExpanded) return;
    return registerBackOverlay(() => setTabletExpanded(false), 'tablet-drawer');
  }, [tabletExpanded]);

  // Sinkronisasi global Android Back Button (History API + popstate) & Konfirmasi Keluar PWA
  useEffect(() => {
    if (!isInsideAppShell) return;
    ensureRootHistoryGuard(page);

    const onPopState = (event: PopStateEvent) => {
      if (consumeSuppressPop() || isExitingApp()) return;

      // Jika dialog konfirmasi keluar sedang terbuka lalu user tekan Back lagi -> tutup dialog & tetap di aplikasi
      if (exitConfirmOpenRef.current) {
        setExitConfirmOpen(false);
        rearmRootPageHistory('dashboard');
        return;
      }

      // Prioritas 1: Tutup overlay/modal/sheet/drawer paling atas
      if (getOpenOverlayCount() > 0) {
        popTopOverlayFromBack();
        return;
      }

      const st = event.state && typeof event.state === 'object' ? (event.state as {__ksBack?: string; page?: NavPageId}) : null;

      // Prioritas 2: Kembali ke halaman sebelumnya sesuai urutan History API
      if (st?.__ksBack === 'page' && st.page) {
        const target = allowedMenus.some((m) => m.id === st.page) ? st.page : 'dashboard';
        if (target === 'dashboard') {
          navStackRef.current = createNavStack('dashboard');
        } else {
          const stack = navStackRef.current.stack;
          const prevIdx = stack.lastIndexOf(target);
          navStackRef.current =
            prevIdx >= 0
              ? {rootPage: 'dashboard', stack: stack.slice(0, prevIdx + 1)}
              : pushNavStack(navStackRef.current, target);
        }
        setPage(target);
        window.scrollTo({top: 0, behavior: 'smooth'});
        return;
      }

      // Prioritas 3: Mencapai batas guard di halaman utama
      const popped = popNavStack(navStackRef.current);
      if (!popped.reachedRootExit) {
        navStackRef.current = popped.next;
        setPage(popped.page);
        rearmRootPageHistory(popped.page);
        window.scrollTo({top: 0, behavior: 'smooth'});
        return;
      }

      // Sudah di dashboard & tidak ada riwayat internal -> tampilkan konfirmasi keluar
      rearmRootPageHistory('dashboard');
      setExitConfirmOpen(true);
    };

    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isInsideAppShell, allowedMenus]);

  const navigateTo = (target: NavPageId) => {
    const safeTarget: NavPageId = allowedMenus.some((m) => m.id === target) ? target : 'dashboard';
    const nextStack = pushNavStack(navStackRef.current, safeTarget);
    const changed = nextStack !== navStackRef.current;
    navStackRef.current = nextStack;
    setPage(safeTarget);
    setMenuSheetOpen(false);
    setTabletExpanded(false);
    setExitConfirmOpen(false);
    if (changed) {
      commitPageHistory(safeTarget, {replace: safeTarget === 'dashboard'});
    }
    window.scrollTo({top: 0, behavior: 'smooth'});
  };

  const navigateToPaymentForStudent = (studentId: string) => {
    setPreselectedPaymentStudentId(studentId);
    navigateTo('pembayaran');
  };

  const navigateToConcessionForStudent = (studentId: string) => {
    setPreselectedConcessionStudentId(studentId);
    navigateTo('keringanan');
  };

  const navigateToCardForStudent = (studentId: string) => {
    setPreselectedCardStudentId(studentId);
    navigateTo('cetak_kartu');
  };

  // Nonaktifkan otomatis periode aktif yang masa berlakunya sudah habis & beri notifikasi Admin
  useEffect(() => {
    if (isSupabaseConfigured && (!authProfile || authProfile.role !== 'admin' || dataLoading)) return;
    if (!isSupabaseConfigured && (!previewLoggedIn || role !== 'admin')) return;

    const todayISO = getLocalTodayISO();
    const expiredActive = state.academicYears.find((y) => y.isActive && isAcademicYearExpired(y, todayISO));
    if (!expiredActive) return;
    if (handledExpiredYearIdsRef.current.has(expiredActive.id)) return;
    handledExpiredYearIdsRef.current.add(expiredActive.id);

    const notifBody = `Masa periode ${expiredActive.name} sudah habis. Untuk memaksimalkan pendataan, silakan pilih kembali periode yang akan diaktifkan.`;
    handleUpdate((prev) => {
      const hasNotif = prev.notifications.some(
        (n) => n.title === 'Masa Periode Berakhir' && n.body === notifBody
      );
      return {
        ...prev,
        activeYearId: prev.activeYearId === expiredActive.id ? '' : prev.activeYearId,
        academicYears: prev.academicYears.map((y) =>
          y.id === expiredActive.id ? {...y, isActive: false} : y
        ),
        notifications: hasNotif
          ? prev.notifications
          : [
              {
                id: makeId('ntf'),
                roleTarget: 'admin',
                title: 'Masa Periode Berakhir',
                body: notifBody,
                linkPage: 'tahun_ajaran',
                isRead: false,
                createdAt: new Date().toISOString(),
              },
              ...prev.notifications,
            ],
      };
    });
    notify(`Masa periode ${expiredActive.name} telah berakhir dan dinonaktifkan otomatis.`, 'info');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.academicYears, authProfile?.id, authProfile?.role, dataLoading, previewLoggedIn, role]);

  const handleRecordPayment = async (input: RecordPaymentInput) => {
    if (!authProfile) {
      throw new Error('Sesi pengguna tidak aktif. Silakan masuk ulang.');
    }
    setSyncing(true);
    beginSaving('Menyimpan transaksi pembayaran...');
    try {
      const savedPayment = await recordPaymentViaRpc({
        ...input,
        cashier: authProfile,
        cashAccounts: stateRef.current.cashAccounts,
      });
      // Muat ulang dari Supabase agar status tagihan, riwayat, deposit & saldo kas 100% sinkron
      await hydrateFromSupabase(authProfile, false);
      return savedPayment;
    } finally {
      setSyncing(false);
      endSaving();
    }
  };

  const renderPage = () => {
    switch (page) {
      case 'dashboard':
        return <BentoDashboard state={state} user={activeUser} onNavigate={navigateTo} />;
      case 'santri':
        return (
          <SantriPage
            state={state}
            user={activeUser}
            onUpdate={handleUpdate}
            onNavigate={navigateTo}
            onPayStudent={navigateToPaymentForStudent}
            onAddConcession={navigateToConcessionForStudent}
            onPrintCard={navigateToCardForStudent}
            openStudentId={quickDetailStudentId}
            onConsumeOpenStudent={() => setQuickDetailStudentId(null)}
          />
        );
      case 'cetak_kartu':
        return (
          <CetakKartuPage
            state={state}
            user={activeUser}
            preselectedStudentId={preselectedCardStudentId}
            onConsumePreselectedStudent={() => setPreselectedCardStudentId(null)}
          />
        );
      case 'kelas_kamar':
        return <KelasKamarPage state={state} user={activeUser} onUpdate={handleUpdate} />;
      case 'tahun_ajaran':
        return (
          <TahunAjaranPage
            state={state}
            user={activeUser}
            onUpdate={handleUpdate}
            focusPeriodList={focusPeriodList}
            onConsumeFocusPeriodList={() => setFocusPeriodList(false)}
          />
        );
      case 'tagihan':
        return (
          <TagihanPage
            state={state}
            user={activeUser}
            onUpdate={handleUpdate}
            initialSearchNis={quickBillsNis}
            onConsumeInitialSearch={() => setQuickBillsNis(null)}
          />
        );
      case 'keringanan':
        return (
          <KeringananPage
            state={state}
            user={activeUser}
            onUpdate={handleUpdate}
            preselectedConcessionStudentId={preselectedConcessionStudentId}
            onConsumePreselectedConcessionStudent={() => setPreselectedConcessionStudentId(null)}
          />
        );
      case 'pembayaran':
        return (
          <PembayaranPage
            state={state}
            user={activeUser}
            onUpdate={handleUpdate}
            onRecordPayment={isSupabaseConfigured && authProfile ? handleRecordPayment : undefined}
            preselectedStudentId={preselectedPaymentStudentId}
            onConsumePreselectedStudent={() => setPreselectedPaymentStudentId(null)}
            onPayStudent={navigateToPaymentForStudent}
          />
        );
      case 'riwayat_transaksi':
      case 'pembatalan':
        return <RiwayatPembatalanPage state={state} user={activeUser} onUpdate={handleUpdate} />;
      case 'deposit':
        return (
          <DepositPage
            state={state}
            user={activeUser}
            onUpdate={handleUpdate}
            initialSearchNis={quickDepositNis}
            onConsumeInitialSearch={() => setQuickDepositNis(null)}
          />
        );
      case 'pemasukan':
      case 'pengeluaran':
        return <PemasukanPengeluaranPage state={state} user={activeUser} onUpdate={handleUpdate} />;
      case 'kas_setoran':
      case 'pencocokan_kas':
        return <KasSetoranPage state={state} user={activeUser} onUpdate={handleUpdate} />;
      case 'laporan':
        return <LaporanPage state={state} user={activeUser} onUpdate={handleUpdate} />;
      case 'pusat_persetujuan':
        return <PusatPersetujuanPage state={state} user={activeUser} onUpdate={handleUpdate} />;
      case 'backup_reset':
        return <BackupResetPage state={state} user={activeUser} onUpdate={handleUpdate} />;
      case 'pengguna':
        return <PenggunaPage state={state} user={activeUser} onUpdate={handleUpdate} />;
      case 'pengaturan':
        if (role !== 'admin') {
          return (
            <BentoDashboard
              state={state}
              user={activeUser}
              onNavigate={navigateTo}
            />
          );
        }
        return (
          <PengaturanPage
            state={state}
            user={activeUser}
            onUpdate={handleUpdate}
            ambience={ambience}
            onChangeAmbience={handleChangeAmbience}
            palette={palette}
            onChangePalette={handleChangePalette}
            uiPrefs={uiPrefs}
            onChangeUiPrefs={handleChangeUiPrefs}
          />
        );
      case 'pemberitahuan':
        return (
          <NotifikasiPage
            state={state}
            user={activeUser}
            onUpdate={handleUpdate}
            onNavigate={(target) => {
              if (target === 'tahun_ajaran') {
                setFocusPeriodList(true);
              }
              navigateTo(target);
            }}
          />
        );
      case 'audit':
        return <AuditPage state={state} user={activeUser} onUpdate={handleUpdate} />;
      case 'profil':
        return (
          <ProfilPage
            state={state}
            user={activeUser}
            onUpdate={handleUpdate}
            ambience={ambience}
            onChangeAmbience={handleChangeAmbience}
            palette={palette}
            onChangePalette={handleChangePalette}
            uiPrefs={uiPrefs}
            onChangeUiPrefs={handleChangeUiPrefs}
            onLogout={handleLogout}
            onSwitchRole={
              !isSupabaseConfigured
                ? (nextRole) => {
                    setRole(nextRole);
                    setPage('dashboard');
                    notify(`Beralih ke peran ${nextRole}.`, 'info');
                  }
                : undefined
            }
          />
        );
      default:
        return <BentoDashboard state={state} user={activeUser} onNavigate={navigateTo} />;
    }
  };

  /* Helper renderer item sidebar (dipakai bersama Desktop & Tablet) */
  const renderSidebarNav = (isCompact: boolean) => (
    <nav
      aria-label="Navigasi samping"
      onScroll={() => isCompact && setNavTooltip(null)}
      className="flex-1 overflow-y-auto overflow-x-hidden px-2.5 py-3 space-y-4"
    >
      {groupedMenus.map(([group, entries]) => (
        <div key={group} className="space-y-1">
          {!isCompact && (
            <div className="px-3 pb-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              {group}
            </div>
          )}
          {entries.map((entry) => {
            const active = page === entry.id;
            return (
              <div key={entry.id} className="relative">
                <button
                  type="button"
                  onClick={() => navigateTo(entry.id)}
                  onMouseEnter={(e) => {
                    if (!isCompact) return;
                    const r = e.currentTarget.getBoundingClientRect();
                    setNavTooltip({label: entry.label, top: r.top + r.height / 2, left: r.right + 12});
                  }}
                  onMouseLeave={() => isCompact && setNavTooltip(null)}
                  onBlur={() => isCompact && setNavTooltip(null)}
                  aria-current={active ? 'page' : undefined}
                  aria-label={entry.label}
                  className={`relative w-full flex items-center rounded-xl text-[13px] font-medium cursor-pointer transition-all ${
                    isCompact ? 'justify-center h-11 px-0' : 'gap-3 h-10 px-3'
                  } ${
                    active
                      ? 'bg-[var(--accent-primary-soft)] text-[var(--accent-primary)] font-semibold'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {/* Active sliding vertical indicator */}
                  <span
                    aria-hidden="true"
                    className={`absolute left-0 top-1/2 -translate-y-1/2 rounded-r-full bg-[var(--accent-primary)] transition-all duration-200 ${
                      active ? 'h-6 w-1 opacity-100' : 'h-2 w-0.5 opacity-0'
                    }`}
                  />
                  <span className="shrink-0">{entry.icon}</span>
                  {!isCompact && <span className="truncate">{entry.label}</span>}
                </button>
              </div>
            );
          })}
        </div>
      ))}
    </nav>
  );

  // ==================================================================
  // AUTH GATE — wajib login sebelum mengakses dashboard
  // ==================================================================
  if (isSupabaseConfigured && authLoading) {
    return <BrandLoadingScreen brandName={appBrandName} label="Memeriksa sesi login Anda..." />;
  }

  if (isSupabaseConfigured && !authUserId) {
    return (
      <LoginScreen
        appName={appBrandName}
        institutionName={state.settings.institutionName}
        ambience={ambience}
        onChangeAmbience={handleChangeAmbience}
        initialError={authError}
      />
    );
  }

  if (isSupabaseConfigured && authUserId && passwordRecovery) {
    return (
      <ChangePasswordScreen
        userId={authUserId}
        userEmail={authEmail}
        isRecoveryMode
        onSuccess={() => {
          setPasswordRecovery(false);
          notify('Password baru berhasil disimpan. Memuat profil akun...', 'success');
          void loadUserProfile(authUserId, authEmail, {force: true});
        }}
        onLogout={() => void handleLogout()}
      />
    );
  }

  if (isSupabaseConfigured && authUserId && !authProfile && profileLoading) {
    return <BrandLoadingScreen brandName={appBrandName} label="Memverifikasi profil dan hak akses..." />;
  }

  if (isSupabaseConfigured && authUserId && !authProfile && profileMissing) {
    return (
      <MissingProfileScreen
        userId={authUserId}
        email={authEmail}
        onRetry={() => void loadUserProfile(authUserId, authEmail, {force: true})}
        onLogout={() => void handleLogout()}
      />
    );
  }

  if (isSupabaseConfigured && authUserId && !authProfile && authError) {
    return (
      <AuthErrorScreen
        email={authEmail}
        message={authError}
        onRetry={() => void loadUserProfile(authUserId, authEmail, {force: true})}
        onLogout={() => void handleLogout()}
      />
    );
  }

  if (isSupabaseConfigured && authUserId && !authProfile) {
    return <BrandLoadingScreen brandName={appBrandName} label="Memuat profil dan hak akses..." />;
  }

  if (isSupabaseConfigured && authUserId && authProfile?.mustChangePassword) {
    return (
      <ChangePasswordScreen
        userId={authUserId}
        userEmail={authEmail}
        onSuccess={() => {
          setAuthProfile((prev) => (prev ? {...prev, mustChangePassword: false} : prev));
          notify('Password baru berhasil disimpan.', 'success');
        }}
        onLogout={() => void handleLogout()}
      />
    );
  }

  if (!isSupabaseConfigured && !previewLoggedIn) {
    return (
      <LoginScreen
        appName={appBrandName}
        institutionName={state.settings.institutionName}
        ambience={ambience}
        onChangeAmbience={handleChangeAmbience}
        onPreviewLogin={handlePreviewLogin}
      />
    );
  }

  const isNestedPage = page !== 'dashboard';
  const isDesktopLockedPage =
    page !== 'dashboard' &&
    page !== 'pembayaran' &&
    page !== 'cetak_kartu' &&
    page !== 'pengaturan' &&
    page !== 'backup_reset' &&
    page !== 'profil';

  return (
    <QrScannerProvider students={state.students} notify={notify}>
    <QuickEntityProvider state={state}>
    <div
      className={
        isDesktopLockedPage
          ? 'h-dvh overflow-hidden flex print:h-auto print:overflow-visible'
          : isNestedPage
            ? 'h-dvh overflow-hidden flex md:h-auto md:min-h-screen md:overflow-visible print:h-auto print:overflow-visible'
            : 'min-h-screen flex'
      }
    >
      {/* ==================================================================
          1. DESKTOP SIDEBAR PERMANEN (≥ lg / 1024px) — Expanded / Collapsed
          ================================================================== */}
      <aside
        className={`hidden lg:flex lg:flex-col lg:sticky lg:top-0 lg:h-screen shrink-0 border-r border-[var(--sidebar-border)] bg-[var(--sidebar-bg)] backdrop-blur-xl transition-[width] duration-250 ease-out z-30 no-print ${
          sidebarCollapsed ? 'w-[78px]' : 'w-[254px]'
        }`}
      >
        {/* Brand */}
        <div
          className={`flex items-center h-16 border-b border-[var(--sidebar-border)] shrink-0 ${
            sidebarCollapsed ? 'justify-center px-2' : 'justify-between px-4'
          }`}
        >
          <button
            type="button"
            onClick={() => navigateTo('dashboard')}
            className="flex items-center gap-2.5 cursor-pointer min-w-0"
          >
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[var(--accent-primary)] to-[var(--accent-mint)] text-[var(--accent-primary-text)] shadow-sm">
              <Banknote className="h-5 w-5" />
            </span>
            {!sidebarCollapsed && (
              <div className="text-left min-w-0 leading-tight">
                <div className="font-display text-sm font-bold text-[var(--text-primary)] truncate">
                  {appBrandName}
                </div>
                <div className="text-[10px] text-[var(--text-muted)] truncate">
                  {state.settings.institutionCode} · {activeYearShortLabel}
                </div>
              </div>
            )}
          </button>
        </div>

        {/* Menu List */}
        {renderSidebarNav(sidebarCollapsed)}

        {/* Collapse Toggle + User Mini Card */}
        <div className="border-t border-[var(--sidebar-border)] p-2.5 space-y-2 shrink-0">
          <button
            type="button"
            onClick={() => setSidebarCollapsed((v) => !v)}
            aria-label={sidebarCollapsed ? 'Perluas sidebar' : 'Perkecil sidebar'}
            className={`w-full flex items-center rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer h-9 ${
              sidebarCollapsed ? 'justify-center' : 'justify-between px-3'
            }`}
          >
            {!sidebarCollapsed && <span>Perkecil Sidebar</span>}
            {sidebarCollapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
          </button>

          <button
            type="button"
            onClick={() => navigateTo('profil')}
            className={`w-full flex items-center rounded-xl hover:bg-[var(--surface-hover)] cursor-pointer p-1.5 ${
              sidebarCollapsed ? 'justify-center' : 'gap-2.5'
            }`}
          >
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--accent-mint)] text-[11px] font-bold text-[var(--accent-mint-text)]">
              {userInitials}
            </span>
            {!sidebarCollapsed && (
              <div className="text-left min-w-0 leading-tight">
                <div className="text-xs font-semibold text-[var(--text-primary)] truncate">
                  {activeUser.fullName}
                </div>
                <div className="text-[10px] capitalize text-[var(--text-muted)] truncate">{role}</div>
              </div>
            )}
          </button>

          <button
            type="button"
            onClick={() => void handleLogout()}
            onMouseEnter={(e) => {
              if (!sidebarCollapsed) return;
              const r = e.currentTarget.getBoundingClientRect();
              setNavTooltip({label: 'Keluar', top: r.top + r.height / 2, left: r.right + 12});
            }}
            onMouseLeave={() => sidebarCollapsed && setNavTooltip(null)}
            aria-label="Keluar"
            className={`w-full flex items-center rounded-xl border border-[var(--accent-danger)]/25 bg-[var(--accent-danger)]/8 text-xs font-semibold text-[var(--accent-danger)] hover:bg-[var(--accent-danger)]/15 cursor-pointer h-9 transition-colors ${
              sidebarCollapsed ? 'justify-center' : 'justify-center gap-2 px-3'
            }`}
          >
            <LogOut className="h-4 w-4 shrink-0" />
            {!sidebarCollapsed && <span>Keluar</span>}
          </button>
        </div>
      </aside>

      {/* ==================================================================
          2. TABLET COMPACT RAIL SIDEBAR (md: 768px – 1023px)
          ================================================================== */}
      <aside className="hidden md:flex lg:hidden md:flex-col md:sticky md:top-0 md:h-screen w-[76px] shrink-0 border-r border-[var(--sidebar-border)] bg-[var(--sidebar-bg)] backdrop-blur-xl z-30 no-print">
        <div className="flex h-16 items-center justify-center border-b border-[var(--sidebar-border)] shrink-0">
          <button
            type="button"
            onClick={() => setTabletExpanded(true)}
            aria-label="Perluas navigasi tablet"
            className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-[var(--accent-primary)] to-[var(--accent-mint)] text-[var(--accent-primary-text)] shadow-sm cursor-pointer"
          >
            <Banknote className="h-5 w-5" />
          </button>
        </div>
        {renderSidebarNav(true)}
        <div className="border-t border-[var(--sidebar-border)] p-2 flex flex-col items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setTabletExpanded(true)}
            aria-label="Buka label menu"
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] text-[var(--text-secondary)] cursor-pointer"
          >
            <PanelLeftOpen className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => void handleLogout()}
            aria-label="Keluar"
            title="Keluar"
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--accent-danger)]/25 bg-[var(--accent-danger)]/8 text-[var(--accent-danger)] hover:bg-[var(--accent-danger)]/15 cursor-pointer"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </aside>

      {/* Tablet Expandable Drawer Overlay */}
      {tabletExpanded && (
        <div className="fixed inset-0 z-50 hidden md:flex lg:hidden no-print">
          <div className="absolute inset-0 bg-black/45 backdrop-blur-xs animate-backdrop" onClick={() => setTabletExpanded(false)} />
          <aside className="relative z-10 w-[264px] h-full flex flex-col border-r border-[var(--sidebar-border)] bg-[var(--sheet-bg)] shadow-2xl animate-fade-rise">
            <div className="flex h-16 items-center justify-between px-4 border-b border-[var(--sidebar-border)]">
              <div className="flex items-center gap-2.5">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--accent-primary)] text-[var(--accent-primary-text)]">
                  <Banknote className="h-5 w-5" />
                </span>
                <div>
                  <div className="font-display text-sm font-bold text-[var(--text-primary)]">{appBrandName}</div>
                  <div className="text-[10px] text-[var(--text-muted)]">{activeYearShortLabel}</div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setTabletExpanded(false)}
                aria-label="Tutup navigasi tablet"
                className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--surface-muted)] text-[var(--text-secondary)] cursor-pointer"
              >
                <PanelLeftClose className="h-4 w-4" />
              </button>
            </div>
            {renderSidebarNav(false)}
            <div className="border-t border-[var(--sidebar-border)] p-3 shrink-0">
              <button
                type="button"
                onClick={() => void handleLogout()}
                className="w-full flex items-center justify-center gap-2 rounded-xl border border-[var(--accent-danger)]/25 bg-[var(--accent-danger)]/8 text-xs font-semibold text-[var(--accent-danger)] hover:bg-[var(--accent-danger)]/15 cursor-pointer h-10"
              >
                <LogOut className="h-4 w-4" />
                <span>Keluar dari Akun</span>
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* ==================================================================
          3. KOLOM KANAN (HEADER + KONTEN UTAMA)
          ================================================================== */}
      <div
        className={
          isNestedPage
            ? 'flex-1 min-w-0 min-h-0 flex flex-col overflow-hidden md:overflow-visible print:overflow-visible'
            : 'flex-1 min-w-0 flex flex-col'
        }
      >
        {/* MOBILE HEADER (< 768px) */}
        <header className="sticky top-0 shrink-0 z-20 md:hidden border-b border-[var(--border)] bg-[var(--nav-bg)] backdrop-blur-md no-print">
          <div className="flex h-14 items-center justify-between px-4">
            {isSupabaseConfigured && authProfile ? (
              <button
                type="button"
                onClick={() => void hydrateFromSupabase(authProfile, true)}
                disabled={dataLoading || syncing}
                aria-label="Sinkronkan data dari Supabase"
                title={syncing ? 'Menyimpan ke Supabase...' : 'Muat ulang data dari Supabase'}
                className="flex h-10 w-10 items-center justify-center rounded-xl text-[var(--text-primary)] hover:bg-[var(--surface-hover)] disabled:opacity-60 cursor-pointer"
              >
                <RefreshCw className={`h-5 w-5 ${dataLoading || syncing ? 'animate-spin text-[var(--accent-primary)]' : ''}`} />
              </button>
            ) : (
              <span className="h-10 w-10 shrink-0" aria-hidden="true" />
            )}

            <button
              type="button"
              onClick={() => navigateTo('dashboard')}
              className="flex items-center gap-2 cursor-pointer whitespace-nowrap"
            >
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-gradient-to-br from-[var(--accent-primary)] to-[var(--accent-mint)] text-[var(--accent-primary-text)]">
                <Banknote className="h-4 w-4" />
              </span>
              <span className="font-display text-base font-bold tracking-tight text-[var(--text-primary)]">
                {appBrandName}
              </span>
            </button>

            <button
              type="button"
              onClick={() => navigateTo('pemberitahuan')}
              aria-label="Pemberitahuan"
              className="relative flex h-10 w-10 items-center justify-center rounded-xl text-[var(--text-primary)] hover:bg-[var(--surface-hover)] cursor-pointer"
            >
              <Bell className="h-5 w-5" />
              {unreadCount > 0 && (
                <span className="absolute right-2 top-2 h-2 w-2 rounded-full bg-[var(--accent-danger)]" />
              )}
            </button>
          </div>
        </header>

        {/* TABLET & DESKTOP TOP BAR (≥ 768px) */}
        <header className="hidden md:flex sticky top-0 z-20 h-16 items-center justify-between gap-4 border-b border-[var(--border)] bg-[var(--nav-bg)] backdrop-blur-md px-5 lg:px-6 no-print">
          <div className="min-w-0">
            <h2 className="font-display text-base lg:text-lg font-bold text-[var(--text-primary)] truncate">
              {currentMenu?.label ?? 'Dashboard'}
            </h2>
            <p className="text-[11px] text-[var(--text-muted)] truncate hidden xl:block">
              {state.settings.institutionName} · {activeYearLabel}
            </p>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {isSupabaseConfigured && authProfile && (
              <button
                type="button"
                onClick={() => void hydrateFromSupabase(authProfile, true)}
                disabled={dataLoading || syncing}
                aria-label="Sinkronkan data dari Supabase"
                title={syncing ? 'Menyimpan ke Supabase...' : 'Muat ulang data dari Supabase'}
                className="flex h-9 w-9 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--surface-muted)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] disabled:opacity-60 cursor-pointer"
              >
                <RefreshCw className={`h-4 w-4 ${dataLoading || syncing ? 'animate-spin text-[var(--accent-primary)]' : ''}`} />
              </button>
            )}

            <AppearanceAmbiencePicker mode={ambience} onChange={handleChangeAmbience} compact />

            <PWAInstallButton compact />

            <button
              type="button"
              onClick={() => navigateTo('pemberitahuan')}
              aria-label="Pemberitahuan"
              className="relative flex h-9 w-9 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--surface-muted)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <Bell className="h-4 w-4" />
              {unreadCount > 0 && (
                <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-[var(--accent-danger)]" />
              )}
            </button>

            <button
              type="button"
              onClick={() => navigateTo('profil')}
              className="flex items-center gap-2 rounded-full border border-[var(--border)] bg-[var(--surface-muted)] pl-1 pr-3 py-1 hover:border-[var(--border-strong)] cursor-pointer"
            >
              <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[var(--accent-mint)] text-[11px] font-bold text-[var(--accent-mint-text)]">
                {userInitials}
              </span>
              <span className="text-xs font-semibold text-[var(--text-primary)] hidden sm:inline whitespace-nowrap">
                {activeUser.fullName.split(' ')[0]}
              </span>
            </button>

            <button
              type="button"
              onClick={() => void handleLogout()}
              aria-label="Keluar"
              title="Keluar dari akun"
              className="flex h-9 w-9 items-center justify-center rounded-full border border-[var(--accent-danger)]/25 bg-[var(--accent-danger)]/8 text-[var(--accent-danger)] hover:bg-[var(--accent-danger)]/15 cursor-pointer"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </header>

        {/* MAIN CONTENT dengan modern Page Transition Animation */}
        <main
          className={
            isDesktopLockedPage
              ? 'mx-auto w-full max-w-[1440px] flex-1 min-h-0 flex flex-col overflow-hidden px-3.5 pt-2.5 mobile-nav-clearance md:px-5 md:pt-4 md:pb-3 lg:px-6 lg:pt-5 lg:pb-4 print:h-auto print:overflow-visible print:pb-0'
              : isNestedPage
                ? 'mx-auto w-full max-w-[1440px] flex-1 min-h-0 flex flex-col overflow-hidden px-3.5 pt-2.5 mobile-nav-clearance md:block md:overflow-visible md:px-5 md:py-5 md:pb-10 lg:px-6 lg:py-6 print:h-auto print:overflow-visible print:pb-0'
                : 'mx-auto w-full max-w-[1440px] flex-1 px-4 pt-4 mobile-nav-clearance md:px-5 md:py-5 md:pb-10 lg:px-6 lg:py-6 print:pb-0'
          }
        >
          {isSupabaseConfigured && dataLoading && (
            <div className="mb-3 shrink-0 flex items-center gap-2.5 rounded-2xl border border-[var(--accent-primary)]/30 bg-[var(--accent-primary-soft)] px-4 py-2 text-xs font-medium text-[var(--accent-primary)]">
              <Loader2 className="h-4 w-4 animate-spin shrink-0" />
              <span>Memuat data terbaru dari Supabase...</span>
            </div>
          )}
          <div
            key={page}
            className={
              isDesktopLockedPage
                ? 'flex-1 min-h-0 flex flex-col animate-page-enter print:h-auto'
                : isNestedPage
                  ? 'flex-1 min-h-0 flex flex-col md:block animate-page-enter print:h-auto'
                  : 'animate-page-enter'
            }
          >
            {renderPage()}
          </div>
        </main>

        {/* FOOTER DESKTOP & TABLET */}
        <footer className={`${isDesktopLockedPage ? 'hidden' : 'hidden md:block'} border-t border-[var(--border)] py-3.5 text-center text-xs text-[var(--text-muted)] no-print`}>
          {state.settings.institutionName} · {activeYearLabel} ·{' '}
          {isSupabaseConfigured ? 'Terhubung ke Supabase' : 'Mode Pratinjau Lokal'}
        </footer>
      </div>

      {/* ==================================================================
          4. MOBILE BOTTOM NAVIGATION (< 768px ONLY — dihilangkan di Desktop & Tablet)
          ================================================================== */}
      <nav
        aria-label="Navigasi bawah mobile"
        className="fixed bottom-0 left-0 right-0 z-40 md:hidden border-t border-[var(--border)] bg-[var(--nav-bg)] backdrop-blur-md pb-safe no-print"
      >
        <div className="grid grid-cols-5 items-center h-16 px-1">
          {mobileBottomTabs.map((t) => {
            const active = page === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => navigateTo(t.id)}
                className={`flex flex-col items-center justify-center gap-1 min-h-[44px] cursor-pointer ${
                  active ? 'text-[var(--accent-primary)]' : 'text-[var(--text-muted)]'
                }`}
              >
                <span
                  className={`flex h-7 w-11 items-center justify-center rounded-full transition-all duration-200 ${
                    active ? 'bg-[var(--accent-primary-soft)] scale-105' : ''
                  }`}
                >
                  {t.icon}
                </span>
                <span className="text-[10px] font-medium leading-none truncate max-w-full">{t.label}</span>
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setMenuSheetOpen(true)}
            className="flex flex-col items-center justify-center gap-1 min-h-[44px] cursor-pointer text-[var(--text-muted)] hover:text-[var(--text-primary)]"
          >
            <span className="flex h-7 w-11 items-center justify-center rounded-full">
              <Menu className="h-4 w-4" />
            </span>
            <span className="text-[10px] font-medium leading-none">Menu</span>
          </button>
        </div>
      </nav>

      {/* BOTTOM SHEET MENU LENGKAP (Mobile) */}
      <BottomSheet
        open={menuSheetOpen}
        onClose={() => setMenuSheetOpen(false)}
        title="Menu Aplikasi"
        subtitle={`${activeUser.fullName} · Peran ${role} · ${activeYearLabel}`}
        headerAction={
          <AppearanceAmbiencePicker mode={ambience} onChange={handleChangeAmbience} compact />
        }
      >
        <div className="space-y-5">

          {!isSupabaseConfigured && (
            <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface-muted)] p-3.5 space-y-2">
              <div className="text-xs font-medium text-[var(--text-secondary)]">
                Simulasi Peran (berlaku khusus di tab ini)
              </div>
              <div className="grid grid-cols-3 gap-2">
                {(['pimpinan', 'admin', 'petugas'] as UserRole[]).map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => {
                      setRole(r);
                      setPage('dashboard');
                      setMenuSheetOpen(false);
                      notify(`Beralih ke peran ${r}.`, 'info');
                    }}
                    className={`rounded-xl py-2 text-xs font-semibold capitalize cursor-pointer ${
                      role === r
                        ? 'bg-[var(--nav-active-bg)] text-[var(--nav-active-text)] shadow-sm'
                        : 'bg-[var(--surface-solid)] border border-[var(--border)] text-[var(--text-secondary)]'
                    }`}
                  >
                    {r}
                  </button>
                ))}
              </div>
            </div>
          )}

          {groupedMenus.map(([group, entries]) => (
            <div key={group} className="space-y-2">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)] px-1">
                {group}
              </div>
              <div className="grid grid-cols-2 gap-2">
                {entries.map((entry) => {
                  const active = page === entry.id;
                  return (
                    <button
                      key={entry.id}
                      type="button"
                      onClick={() => navigateTo(entry.id)}
                      className={`flex items-center gap-2.5 rounded-2xl p-3 text-left text-xs font-medium cursor-pointer border min-h-[48px] ${
                        active
                          ? 'bg-[var(--nav-active-bg)] text-[var(--nav-active-text)] border-transparent shadow-sm'
                          : 'bg-[var(--surface-muted)] border-[var(--border)] text-[var(--text-primary)] hover:border-[var(--border-strong)]'
                      }`}
                    >
                      <span className="shrink-0">{entry.icon}</span>
                      <span className="truncate">{entry.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}

          <div className="space-y-2 rounded-2xl border border-[var(--border)] bg-[var(--surface-muted)] p-3.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold text-[var(--text-secondary)]">
                Warna Dasar ({role})
              </span>
              <span className="text-[10px] text-[var(--text-muted)]">
                Mode tampilan di kanan atas
              </span>
            </div>
            <ColorPalettePicker
              palette={palette}
              onChange={handleChangePalette}
              compact
            />
            <div className="pt-2.5 border-t border-[var(--border)]/70">
              <ComfortPreferencesPicker
                prefs={uiPrefs}
                onChange={handleChangeUiPrefs}
                compact
              />
            </div>
          </div>

          <div className="flex flex-wrap justify-center gap-2">
            <PWAInstallButton />
          </div>

          <button
            type="button"
            onClick={() => void handleLogout()}
            className="w-full flex items-center justify-center gap-2 rounded-2xl border border-[var(--accent-danger)]/30 bg-[var(--accent-danger)]/10 text-sm font-semibold text-[var(--accent-danger)] hover:bg-[var(--accent-danger)]/20 cursor-pointer min-h-[48px]"
          >
            <LogOut className="h-4 w-4" />
            <span>Keluar dari Akun</span>
          </button>
        </div>
      </BottomSheet>

      {/* Floating Tooltip untuk Sidebar Collapsed (tidak terpotong scroll) */}
      {navTooltip && (
        <div
          role="tooltip"
          style={{top: navTooltip.top, left: navTooltip.left}}
          className="fixed -translate-y-1/2 z-[60] pointer-events-none whitespace-nowrap rounded-lg border border-[var(--border-strong)] bg-[var(--sheet-bg)] px-2.5 py-1.5 text-xs font-semibold text-[var(--text-primary)] shadow-xl animate-fade-rise no-print"
        >
          {navTooltip.label}
        </div>
      )}

      {/* Dialog Konfirmasi Keluar PWA Android (hanya muncul di Dashboard tanpa riwayat internal) */}
      <BottomSheet
        open={exitConfirmOpen}
        onClose={() => {
          setExitConfirmOpen(false);
          rearmRootPageHistory('dashboard');
        }}
        title="Keluar dari Aplikasi"
        subtitle="Konfirmasi sebelum menutup"
        maxWidthClass="max-w-md"
        disableBackHandler
      >
        <div className="space-y-5 text-sm">
          <p className="text-[var(--text-secondary)] leading-relaxed">
            Apakah Anda yakin ingin keluar dari aplikasi? Sesi akun Anda tetap tersimpan sehingga tidak perlu masuk
            ulang saat membuka aplikasi kembali.
          </p>
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => {
                setExitConfirmOpen(false);
                rearmRootPageHistory('dashboard');
              }}
              className="min-h-[44px] rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] px-4 py-2.5 text-sm font-semibold text-[var(--text-primary)] hover:bg-[var(--surface-hover)] cursor-pointer transition-colors"
            >
              Batal
            </button>
            <button
              type="button"
              onClick={() => {
                setExitConfirmOpen(false);
                performAppExit();
              }}
              className="min-h-[44px] rounded-xl bg-[var(--accent-danger)] px-4 py-2.5 text-sm font-semibold text-white hover:brightness-95 cursor-pointer transition-all"
            >
              Ya, Keluar
            </button>
          </div>
        </div>
      </BottomSheet>

      {page === 'dashboard' && (
        <QuickQrActionFab
          state={state}
          user={activeUser}
          onPayStudent={navigateToPaymentForStudent}
          onOpenBills={(student) => {
            setQuickBillsNis(student.nis);
            navigateTo('tagihan');
          }}
          onOpenDeposit={(student) => {
            setQuickDepositNis(student.nis);
            navigateTo('deposit');
          }}
          onOpenDetail={(student) => {
            setQuickDetailStudentId(student.id);
            navigateTo('santri');
          }}
          onAddConcession={role === 'admin' ? navigateToConcessionForStudent : undefined}
          onPrintCard={role === 'admin' ? navigateToCardForStudent : undefined}
        />
      )}

      <OfflineIndicator />
    </div>
    </QuickEntityProvider>
    </QrScannerProvider>
  );
};

export default function App() {
  return (
    <ActionFeedbackProvider>
      <AppShell />
    </ActionFeedbackProvider>
  );
}
