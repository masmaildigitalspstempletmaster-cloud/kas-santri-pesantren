import React, {useState} from 'react';
import {
  AlertCircle,
  Banknote,
  CheckCircle2,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  LogIn,
  LogOut,
  Mail,
  ShieldCheck,
} from 'lucide-react';
import type {AmbienceMode, UserRole} from '../types';
import {supabase, isSupabaseConfigured} from '../lib/supabase';
import {buildRegisterProfileSql} from '../lib/paymentHelpers';
import {AppearanceAmbiencePicker} from './AppearanceAmbiencePicker';
import {AsyncButton} from './ActionFeedback';

import defaultHeroBgAsset from '../assets/images/pesantren_hero_bg_1798382703384.jpg';

const BASE_HERO_BG = defaultHeroBgAsset;

interface LoginScreenProps {
  appName: string;
  institutionName: string;
  ambience: AmbienceMode;
  onChangeAmbience: (mode: AmbienceMode) => void;
  initialError?: string | null;
  onPreviewLogin?: (role: UserRole) => void;
}

export const LoginScreen: React.FC<LoginScreenProps> = ({
  appName,
  institutionName,
  ambience,
  onChangeAmbience,
  initialError,
  onPreviewLogin,
}) => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [forgotMode, setForgotMode] = useState(false);
  const [error, setError] = useState<string | null>(initialError ?? null);
  const [info, setInfo] = useState<string | null>(null);

  const handleSubmitLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);

    if (!isSupabaseConfigured || !supabase) {
      setError('Konfigurasi Supabase belum aktif di mode ini.');
      return;
    }

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password) {
      setError('Email dan password wajib diisi.');
      return;
    }

    setLoading(true);
    try {
      const {error: signInError} = await supabase.auth.signInWithPassword({
        email: trimmedEmail,
        password,
      });
      if (signInError) {
        if (signInError.message.toLowerCase().includes('invalid login credentials')) {
          setError('Email atau password salah. Pastikan akun sudah terdaftar di Supabase Authentication.');
        } else if (signInError.message.toLowerCase().includes('email not confirmed')) {
          setError('Email belum dikonfirmasi. Buka email Anda atau centang Auto Confirm di Supabase.');
        } else {
          setError(signInError.message);
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal terhubung ke server autentikasi.');
    } finally {
      setLoading(false);
    }
  };

  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);

    if (!isSupabaseConfigured || !supabase) {
      setError('Konfigurasi Supabase belum aktif.');
      return;
    }

    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setError('Masukkan alamat email akun Anda terlebih dahulu.');
      return;
    }

    setLoading(true);
    try {
      const {error: resetError} = await supabase.auth.resetPasswordForEmail(trimmedEmail, {
        redirectTo: `${window.location.origin}${window.location.pathname}`,
      });
      if (resetError) {
        setError(resetError.message);
      } else {
        setInfo('Tautan reset password telah dikirim ke email Anda (jika akun terdaftar).');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengirim tautan reset password.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="relative min-h-screen w-full flex flex-col justify-between overflow-hidden bg-[var(--canvas)]">
      {/* Background image with refined ambient scrim */}
      <img
        src={BASE_HERO_BG}
        alt={institutionName}
        className="pointer-events-none fixed inset-0 h-full w-full object-cover object-center opacity-22 dark:opacity-18"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0"
        style={{
          background:
            'radial-gradient(circle at 18% 14%, var(--canvas-glow-1), transparent 44%), radial-gradient(circle at 82% 86%, var(--canvas-glow-3), transparent 46%)',
        }}
      />

      {/* Top bar: Brand + Ambience Picker */}
      <header className="relative z-10 flex items-center justify-between gap-4 px-5 py-4 sm:px-8">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[var(--accent-primary)] to-[var(--accent-mint)] text-[var(--accent-primary-text)] shadow-sm">
            <Banknote className="h-5 w-5" />
          </span>
          <div className="leading-tight min-w-0">
            <div className="font-display text-sm sm:text-base font-bold text-[var(--text-primary)] truncate">
              {appName}
            </div>
            <div className="text-[11px] text-[var(--text-muted)] truncate">{institutionName}</div>
          </div>
        </div>
        <AppearanceAmbiencePicker mode={ambience} onChange={onChangeAmbience} compact />
      </header>

      {/* Main Login Card */}
      <main className="relative z-10 flex flex-1 items-center justify-center px-4 py-8">
        <div className="w-full max-w-md rounded-[1.75rem] border border-[var(--border-strong)] bg-[var(--sheet-bg)]/95 backdrop-blur-xl p-6 sm:p-8 shadow-2xl animate-page-enter space-y-6">
          <div className="text-center space-y-2">
            <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--accent-primary-soft)] text-[var(--accent-primary)]">
              {forgotMode ? <KeyRound className="h-6 w-6" /> : <ShieldCheck className="h-6 w-6" />}
            </span>
            <h1 className="font-display text-2xl font-bold tracking-tight text-[var(--text-primary)]">
              {forgotMode ? 'Atur Ulang Kata Sandi' : 'Selamat Datang'}
            </h1>
            <p className="text-xs sm:text-sm text-[var(--text-secondary)] leading-relaxed">
              {forgotMode
                ? 'Masukkan email terdaftar untuk menerima tautan pemulihan kata sandi.'
                : isSupabaseConfigured
                  ? 'Silakan masuk dengan akun resmi pesantren untuk mengelola administrasi keuangan.'
                  : 'Mode pratinjau lokal — pilih peran di bawah untuk mencoba aplikasi.'}
            </p>
          </div>

          {error && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-2xl border border-[var(--accent-danger)]/40 bg-[var(--accent-danger)]/10 p-3.5 text-xs text-[var(--accent-danger)]"
            >
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span className="leading-relaxed">{error}</span>
            </div>
          )}

          {info && (
            <div
              role="status"
              className="flex items-start gap-2.5 rounded-2xl border border-[var(--accent-mint)]/40 bg-[var(--accent-mint)]/10 p-3.5 text-xs text-[var(--accent-mint)]"
            >
              <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
              <span className="leading-relaxed">{info}</span>
            </div>
          )}

          {isSupabaseConfigured ? (
            forgotMode ? (
              <form onSubmit={handleForgotPassword} className="space-y-4">
                <div className="space-y-1.5">
                  <label htmlFor="reset-email" className="block text-xs font-semibold text-[var(--text-secondary)]">
                    Alamat Email
                  </label>
                  <div className="relative">
                    <Mail className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--text-muted)]" />
                    <input
                      id="reset-email"
                      type="email"
                      required
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="admin@pesantren.id"
                      className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] pl-10 pr-4 py-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-primary)] focus:outline-none"
                    />
                  </div>
                </div>

                <AsyncButton
                  type="submit"
                  loading={loading}
                  loadingText="Mengirim tautan..."
                  variant="primary"
                  className="w-full justify-center py-3"
                >
                  <Mail className="h-4 w-4" />
                  <span>Kirim Tautan Reset</span>
                </AsyncButton>

                <button
                  type="button"
                  onClick={() => {
                    setForgotMode(false);
                    setError(null);
                    setInfo(null);
                  }}
                  className="w-full text-center text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer py-1"
                >
                  Kembali ke halaman masuk
                </button>
              </form>
            ) : (
              <form onSubmit={handleSubmitLogin} className="space-y-4">
                <div className="space-y-1.5">
                  <label htmlFor="login-email" className="block text-xs font-semibold text-[var(--text-secondary)]">
                    Email
                  </label>
                  <div className="relative">
                    <Mail className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--text-muted)]" />
                    <input
                      id="login-email"
                      type="email"
                      required
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="nama@pesantren.id"
                      className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] pl-10 pr-4 py-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-primary)] focus:outline-none"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label htmlFor="login-password" className="block text-xs font-semibold text-[var(--text-secondary)]">
                      Kata Sandi
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setForgotMode(true);
                        setError(null);
                        setInfo(null);
                      }}
                      className="text-[11px] font-medium text-[var(--accent-primary)] hover:underline cursor-pointer"
                    >
                      Lupa kata sandi?
                    </button>
                  </div>
                  <div className="relative">
                    <Lock className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--text-muted)]" />
                    <input
                      id="login-password"
                      type={showPassword ? 'text' : 'password'}
                      required
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Masukkan kata sandi"
                      className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] pl-10 pr-11 py-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-primary)] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? 'Sembunyikan kata sandi' : 'Lihat kata sandi'}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer p-1"
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                <AsyncButton
                  type="submit"
                  loading={loading}
                  loadingText="Memverifikasi akun..."
                  variant="primary"
                  className="w-full justify-center py-3"
                >
                  <LogIn className="h-4 w-4" />
                  <span>Masuk</span>
                </AsyncButton>

                <p className="text-center text-[11px] text-[var(--text-muted)] leading-relaxed pt-1">
                  Sesi tersimpan di perangkat ini agar Anda tidak perlu masuk berulang kali. Tekan{' '}
                  <strong>Keluar</strong> bila selesai menggunakan perangkat bersama.
                </p>
              </form>
            )
          ) : (
            <div className="space-y-3">
              <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface-muted)] p-3.5 text-[11px] text-[var(--text-secondary)] leading-relaxed">
                Supabase belum dihubungkan di lingkungan pratinjau ini. Pilih salah satu peran simulasi untuk mencoba
                dashboard dan fitur logout.
              </div>
              <div className="space-y-2.5">
                {(
                  [
                    {role: 'admin' as UserRole, label: 'Masuk sebagai Admin', desc: 'Akses penuh manajemen santri, tagihan, pengguna & pengaturan'},
                    {role: 'pimpinan' as UserRole, label: 'Masuk sebagai Pimpinan', desc: 'Monitoring dashboard, laporan, audit & persetujuan kas'},
                    {role: 'petugas' as UserRole, label: 'Masuk sebagai Petugas', desc: 'Input pembayaran, lihat santri/tagihan & setoran kas'},
                  ]
                ).map((item) => (
                  <button
                    key={item.role}
                    type="button"
                    onClick={() => onPreviewLogin?.(item.role)}
                    className="w-full flex items-center justify-between gap-3 rounded-2xl border border-[var(--border)] bg-[var(--surface-solid)] hover:border-[var(--accent-primary)] hover:bg-[var(--surface-hover)] p-3.5 text-left cursor-pointer transition-all"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-[var(--text-primary)]">{item.label}</div>
                      <div className="text-[11px] text-[var(--text-muted)] mt-0.5">{item.desc}</div>
                    </div>
                    <LogIn className="h-4 w-4 shrink-0 text-[var(--accent-primary)]" />
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </main>

      <footer className="relative z-10 py-4 text-center text-[11px] text-[var(--text-muted)]">
        {institutionName} · {isSupabaseConfigured ? 'Terhubung ke Supabase Auth' : 'Mode Pratinjau Lokal'}
      </footer>
    </div>
  );
};

interface MissingProfileScreenProps {
  userId: string;
  email: string;
  onRetry: () => void;
  onLogout: () => void;
}

export const MissingProfileScreen: React.FC<MissingProfileScreenProps> = ({
  userId,
  email,
  onRetry,
  onLogout,
}) => {
  const [copied, setCopied] = useState(false);
  const [copiedSql, setCopiedSql] = useState(false);
  const registerSql = buildRegisterProfileSql(userId, email, 'petugas');

  const handleCopy = () => {
    try {
      navigator.clipboard.writeText(userId);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore
    }
  };

  const handleCopySql = () => {
    try {
      navigator.clipboard.writeText(registerSql);
      setCopiedSql(true);
      window.setTimeout(() => setCopiedSql(false), 1800);
    } catch {
      // ignore
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center px-4 py-8 bg-[var(--canvas)]">
      <div className="w-full max-w-lg rounded-[1.75rem] border border-[var(--border-strong)] bg-[var(--sheet-bg)] p-6 sm:p-8 shadow-2xl space-y-5">
        <div className="flex items-start gap-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[var(--accent-primary-soft)] text-[var(--accent-primary)]">
            <AlertCircle className="h-5 w-5" />
          </span>
          <div className="space-y-1">
            <h1 className="font-display text-lg font-bold text-[var(--text-primary)]">
              Profil Akun Belum Terdaftar
            </h1>
            <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
              Login Supabase berhasil untuk <strong className="font-mono break-all">{email}</strong>, namun data peran Anda belum
              ditemukan di tabel <code className="font-mono">public.user_profiles</code>.
            </p>
          </div>
        </div>

        <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface-muted)] p-4 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-[var(--text-secondary)]">User UID (Auth)</span>
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1 rounded-lg bg-[var(--surface-solid)] border border-[var(--border)] px-2 py-1 text-[11px] font-medium text-[var(--text-primary)] cursor-pointer hover:border-[var(--border-strong)]"
            >
              {copied ? <CheckCircle2 className="h-3.5 w-3.5 text-[var(--accent-mint)]" /> : <Copy className="h-3.5 w-3.5" />}
              <span>{copied ? 'Tersalin' : 'Salin UID'}</span>
            </button>
          </div>
          <div className="font-mono text-xs text-[var(--text-primary)] break-all">{userId}</div>
        </div>

        <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface-muted)] p-4 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-[var(--text-secondary)]">SQL Cepat untuk Admin (Supabase SQL Editor)</span>
            <button
              type="button"
              onClick={handleCopySql}
              className="inline-flex items-center gap-1 rounded-lg bg-[var(--surface-solid)] border border-[var(--border)] px-2 py-1 text-[11px] font-medium text-[var(--text-primary)] cursor-pointer hover:border-[var(--border-strong)]"
            >
              {copiedSql ? <CheckCircle2 className="h-3.5 w-3.5 text-[var(--accent-mint)]" /> : <Copy className="h-3.5 w-3.5" />}
              <span>{copiedSql ? 'SQL Tersalin' : 'Salin SQL'}</span>
            </button>
          </div>
          <pre className="max-h-40 overflow-auto rounded-xl bg-[var(--surface-solid)] border border-[var(--border)] p-2.5 font-mono text-[10px] leading-relaxed text-[var(--text-primary)] whitespace-pre-wrap break-all">
            {registerSql}
          </pre>
        </div>

        <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
          Salin SQL di atas dan jalankan di <strong>Supabase SQL Editor</strong> lalu tekan <strong>Cek Ulang Profil</strong>.
          Agar tidak perlu menjalankan SQL untuk setiap anggota baru, jalankan file <code className="font-mono">supabase/fix_rls_and_reconcile.sql</code> 1x agar akun baru otomatis terdaftar.
        </p>

        <div className="flex flex-wrap gap-2.5 pt-1">
          <AsyncButton variant="primary" onClick={onRetry} className="flex-1 justify-center">
            Cek Ulang Profil
          </AsyncButton>
          <AsyncButton variant="ghost" onClick={onLogout} className="flex-1 justify-center">
            <LogOut className="h-4 w-4" />
            <span>Keluar</span>
          </AsyncButton>
        </div>
      </div>
    </div>
  );
};

interface AuthErrorScreenProps {
  email: string;
  message: string;
  onRetry: () => void;
  onLogout: () => void;
}

export const AuthErrorScreen: React.FC<AuthErrorScreenProps> = ({
  email,
  message,
  onRetry,
  onLogout,
}) => (
  <div className="min-h-screen flex items-center justify-center px-4 py-8 bg-[var(--canvas)]">
    <div className="w-full max-w-lg rounded-[1.75rem] border border-[var(--accent-danger)]/40 bg-[var(--sheet-bg)] p-6 sm:p-8 shadow-2xl space-y-5">
      <div className="flex items-start gap-3">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[var(--accent-danger)]/15 text-[var(--accent-danger)]">
          <AlertCircle className="h-5 w-5" />
        </span>
        <div className="space-y-1 min-w-0">
          <h1 className="font-display text-lg font-bold text-[var(--text-primary)]">
            Gagal Memuat Profil Akun
          </h1>
          <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
            Sesi login untuk <strong className="font-mono break-all">{email || 'akun ini'}</strong> aktif, tetapi
            aplikasi belum berhasil membaca data profil dari Supabase.
          </p>
        </div>
      </div>

      <div className="rounded-2xl border border-[var(--accent-danger)]/30 bg-[var(--accent-danger)]/8 p-4 text-xs text-[var(--accent-danger)] leading-relaxed break-words">
        {message}
      </div>

      <p className="text-[11px] text-[var(--text-muted)] leading-relaxed">
        {message.toLowerCase().includes('permission denied')
          ? 'Jalankan perintah GRANT untuk role authenticated di Supabase SQL Editor agar pengguna yang sudah login diizinkan membaca tabel (tetap dibatasi oleh RLS).'
          : (
            <>
              Jika pesan menyebutkan tabel <code className="font-mono">user_profiles</code> tidak ditemukan, pastikan isi file{' '}
              <code className="font-mono">supabase/schema.sql</code> sudah dijalankan di <strong>Supabase SQL Editor</strong>.
            </>
          )}
      </p>

      <div className="flex flex-wrap gap-2.5 pt-1">
        <AsyncButton variant="primary" onClick={onRetry} className="flex-1 justify-center">
          Coba Lagi
        </AsyncButton>
        <AsyncButton variant="ghost" onClick={onLogout} className="flex-1 justify-center">
          <LogOut className="h-4 w-4" />
          <span>Keluar</span>
        </AsyncButton>
      </div>
    </div>
  </div>
);

interface ChangePasswordScreenProps {
  userId: string;
  userEmail: string;
  isRecoveryMode?: boolean;
  onSuccess: () => void;
  onLogout: () => void;
}

export const ChangePasswordScreen: React.FC<ChangePasswordScreenProps> = ({
  userId,
  userEmail,
  isRecoveryMode = false,
  onSuccess,
  onLogout,
}) => {
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (newPassword.length < 8) {
      setError('Password baru minimal 8 karakter.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('Konfirmasi password tidak cocok.');
      return;
    }
    if (!supabase) return;

    setLoading(true);
    try {
      const {error: pwErr} = await supabase.auth.updateUser({password: newPassword});
      if (pwErr) {
        setError(pwErr.message);
        return;
      }
      try {
        await supabase.from('user_profiles').update({must_change_password: false}).eq('id', userId);
      } catch {
        // Jangan gagalkan reset password bila baris profil belum tersedia
      }
      try {
        window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);
      } catch {
        // ignore
      }
      onSuccess();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memperbarui password.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center px-4 py-8 bg-[var(--canvas)]">
      <div className="w-full max-w-md rounded-[1.75rem] border border-[var(--border-strong)] bg-[var(--sheet-bg)] p-6 sm:p-8 shadow-2xl space-y-5">
        <div className="text-center space-y-2">
          <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--accent-primary-soft)] text-[var(--accent-primary)]">
            <KeyRound className="h-6 w-6" />
          </span>
          <h1 className="font-display text-xl font-bold text-[var(--text-primary)]">
            {isRecoveryMode ? 'Atur Password Baru' : 'Wajib Ganti Password'}
          </h1>
          <p className="text-xs text-[var(--text-secondary)]">
            {isRecoveryMode
              ? 'Tautan reset berhasil diverifikasi. Buat password baru untuk akun '
              : 'Demi keamanan, buat password baru untuk akun '}
            <strong className="font-mono">{userEmail}</strong> sebelum melanjutkan.
          </p>
        </div>

        {error && (
          <div className="flex items-start gap-2 rounded-2xl border border-[var(--accent-danger)]/40 bg-[var(--accent-danger)]/10 p-3 text-xs text-[var(--accent-danger)]">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="new-pw" className="block text-xs font-semibold text-[var(--text-secondary)]">
              Password Baru (min. 8 karakter)
            </label>
            <div className="relative">
              <Lock className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--text-muted)]" />
              <input
                id="new-pw"
                type={showNewPassword ? 'text' : 'password'}
                required
                minLength={8}
                autoComplete="new-password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Minimal 8 karakter"
                className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] pl-10 pr-11 py-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-primary)] focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowNewPassword((v) => !v)}
                aria-label={showNewPassword ? 'Sembunyikan password baru' : 'Lihat password baru'}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer p-1"
              >
                {showNewPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>
          <div className="space-y-1.5">
            <label htmlFor="confirm-pw" className="block text-xs font-semibold text-[var(--text-secondary)]">
              Ulangi Password Baru
            </label>
            <div className="relative">
              <Lock className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--text-muted)]" />
              <input
                id="confirm-pw"
                type={showConfirmPassword ? 'text' : 'password'}
                required
                minLength={8}
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Ketik ulang password baru"
                className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] pl-10 pr-11 py-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-primary)] focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowConfirmPassword((v) => !v)}
                aria-label={showConfirmPassword ? 'Sembunyikan konfirmasi password' : 'Lihat konfirmasi password'}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer p-1"
              >
                {showConfirmPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          <div className="flex flex-col gap-2 pt-1">
            <AsyncButton type="submit" variant="primary" loading={loading} loadingText="Menyimpan..." className="w-full justify-center py-3">
              Simpan Password Baru
            </AsyncButton>
            <AsyncButton type="button" variant="ghost" onClick={onLogout} className="w-full justify-center">
              <LogOut className="h-4 w-4" />
              <span>Keluar</span>
            </AsyncButton>
          </div>
        </form>
      </div>
    </div>
  );
};
