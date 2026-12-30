import React, {useEffect, useMemo, useRef, useState} from 'react';
import {
  AlertTriangle,
  Archive,
  BedDouble,
  CalendarCheck2,
  CalendarRange,
  Camera,
  Check,
  Edit3,
  Eye,
  GraduationCap,
  Info,
  Layers,
  Loader2,
  Lock,
  Plus,
  Power,
  Receipt,
  RotateCcw,
  Search,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
} from 'lucide-react';
import type {
  AppStateSnapshot,
  GenderType,
  NavPageId,
  Student,
  UserProfile,
} from '../types';
import {
  formatIDR,
  generateNISPreview,
  makeId,
} from '../lib/format';
import {isSupabaseConfigured, supabase} from '../lib/supabase';
import {
  AnimatedStatValue,
  BottomSheet,
  DepositAmanahIcon,
  MagneticButton,
  PageInfoCard,
  SegmentedControl,
} from './MotionUI';
import {StudentDetailSheet} from './StudentDetailSheet';
import {useActionFeedback} from './ActionFeedback';
import {
  canActivateAcademicYear,
  getLocalTodayISO,
  validateNewAcademicYear,
} from '../lib/paymentHelpers';
import {
  buildBillsForNewStudent,
  formatIndonesianDateShort,
  formatIndonesianMonth,
  getMandatoryEnrollmentBills,
  getTodayWIBISO,
} from '../lib/automationHelpers';
import {SmoothHeight} from './SmoothMotion';
import {AppPageShell, CompactFilterSelect, PageFilterBar} from './PageShell';

const STUDENT_PHOTO_MAX_BYTES = 3 * 1024 * 1024;
const STUDENT_PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

/**
 * Unggah foto profil santri:
 * - Validasi JPG/PNG/WEBP ≤ 3 MB.
 * - Jika Supabase terhubung: simpan ke bucket Storage `santri-private/santri-photos/...`
 *   lalu kembalikan signed URL (otomatis fallback ke JPEG terkompresi jika bucket belum siap).
 */
async function uploadStudentPhotoFile(file: File): Promise<string> {
  if (!STUDENT_PHOTO_TYPES.includes(file.type)) {
    throw new Error('Format foto harus JPG, PNG, atau WEBP.');
  }
  if (file.size > STUDENT_PHOTO_MAX_BYTES) {
    throw new Error('Ukuran foto santri maksimal 3 MB.');
  }

  const compressToDataUrl = () =>
    new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Gagal membaca berkas foto.'));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error('Berkas bukan gambar yang valid.'));
        img.onload = () => {
          const maxSide = 480;
          const scale = Math.max(img.width, img.height) > maxSide ? maxSide / Math.max(img.width, img.height) : 1;
          const canvas = document.createElement('canvas');
          canvas.width = Math.max(1, Math.round(img.width * scale));
          canvas.height = Math.max(1, Math.round(img.height * scale));
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            reject(new Error('Gagal memproses gambar di browser.'));
            return;
          }
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          resolve(canvas.toDataURL('image/jpeg', 0.8));
        };
        img.src = String(reader.result);
      };
      reader.readAsDataURL(file);
    });

  if (isSupabaseConfigured && supabase) {
    const ext = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg';
    const path = `santri-photos/santri-${Date.now()}-${Math.random().toString(36).slice(2, 6)}.${ext}`;
    const {error} = await supabase.storage.from('santri-private').upload(path, file, {
      upsert: true,
      contentType: file.type,
    });
    if (!error) {
      const {data} = await supabase.storage.from('santri-private').createSignedUrl(path, 60 * 60 * 24 * 365);
      if (data?.signedUrl) {
        return data.signedUrl;
      }
    }
    // Jika bucket Storage belum dikonfigurasi/permission error, fallback aman ke data URL terkompresi
    return compressToDataUrl();
  }

  return compressToDataUrl();
}

interface ModuleProps {
  state: AppStateSnapshot;
  user: UserProfile;
  onUpdate: (updater: (prev: AppStateSnapshot) => AppStateSnapshot, toast?: string) => void;
  onNavigate?: (page: NavPageId) => void;
  onPayStudent?: (studentId: string) => void;
  onAddConcession?: (studentId: string) => void;
  focusPeriodList?: boolean;
  onConsumeFocusPeriodList?: () => void;
}

/* ==========================================================================
   HALAMAN DATA SANTRI (Petugas STRICTLY READ-ONLY!) + Detail 4 Tab
   ========================================================================== */
export const SantriPage: React.FC<ModuleProps> = ({
  state,
  user,
  onUpdate,
  onNavigate,
  onPayStudent,
  onAddConcession,
}) => {
  const {notify} = useActionFeedback();
  const isAdmin = user.role === 'admin';
  const todayWIB = useMemo(() => getTodayWIBISO(), []);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'aktif' | 'arsip'>('all');
  const [selected, setSelected] = useState<Student | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Student | null>(null);

  const [formNik, setFormNik] = useState('');
  const [formNis, setFormNis] = useState('');
  const [formName, setFormName] = useState('');
  const [formGender, setFormGender] = useState<GenderType>('L');
  const [formAddress, setFormAddress] = useState('');
  const [formClassId, setFormClassId] = useState('');
  const [formRoomId, setFormRoomId] = useState('');
  const [formEntryYear, setFormEntryYear] = useState(String(new Date().getFullYear()));
  const [formGuardian, setFormGuardian] = useState('');
  const [formPhone, setFormPhone] = useState('');
  const [formPhotoUrl, setFormPhotoUrl] = useState('');
  const [photoUploading, setPhotoUploading] = useState(false);
  const [formError, setFormError] = useState('');
  const photoInputRef = useRef<HTMLInputElement>(null);

  const classMap = useMemo(() => new Map(state.classes.map((c) => [c.id, c.name])), [state.classes]);
  const roomMap = useMemo(() => new Map(state.rooms.map((r) => [r.id, r.name])), [state.rooms]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.students.filter((s) => {
      if (statusFilter === 'aktif' && s.status !== 'aktif') return false;
      if (statusFilter === 'arsip' && s.status === 'aktif') return false;
      if (!q) return true;
      const cls = (classMap.get(s.classId) ?? '').toLowerCase();
      const rm = (roomMap.get(s.roomId) ?? '').toLowerCase();
      return (
        s.fullName.toLowerCase().includes(q) ||
        s.nis.toLowerCase().includes(q) ||
        s.nik.toLowerCase().includes(q) ||
        cls.includes(q) ||
        rm.includes(q)
      );
    });
  }, [state.students, search, statusFilter, classMap, roomMap]);

  const activeCount = filtered.filter((s) => s.status === 'aktif').length;
  const archivedCount = filtered.length - activeCount;
  const filteredDepositTotal = filtered.reduce((s, x) => s + x.depositBalance, 0);

  const activeClasses = useMemo(() => state.classes.filter((c) => c.isActive), [state.classes]);
  const activeRooms = useMemo(() => state.rooms.filter((r) => r.isActive), [state.rooms]);

  const mandatoryPreview = useMemo(() => {
    if (editing || !formOpen) return [];
    return getMandatoryEnrollmentBills({
      state,
      classId: formClassId,
      roomId: formRoomId,
      todayISO: todayWIB,
    });
  }, [editing, formOpen, state, formClassId, formRoomId, todayWIB]);

  const mandatoryPreviewTotal = useMemo(
    () => mandatoryPreview.reduce((sum, item) => sum + item.amount, 0),
    [mandatoryPreview]
  );

  const openAddForm = () => {
    if (!isAdmin) return;
    setEditing(null);
    setFormNik('');
    setFormNis(generateNISPreview(state.settings.institutionCode, state.students));
    setFormName('');
    setFormGender('L');
    setFormAddress('');
    setFormClassId(activeClasses[0]?.id ?? '');
    setFormRoomId(activeRooms[0]?.id ?? '');
    setFormEntryYear(String(new Date().getFullYear()));
    setFormGuardian('');
    setFormPhone('');
    setFormPhotoUrl('');
    setFormError('');
    setFormOpen(true);
  };

  const openEditForm = (s: Student) => {
    if (!isAdmin) return;
    setEditing(s);
    setFormNik(s.nik);
    setFormNis(s.nis);
    setFormName(s.fullName);
    setFormGender(s.gender);
    setFormAddress(s.address);
    setFormClassId(s.classId);
    setFormRoomId(s.roomId);
    setFormEntryYear(String(s.entryYear));
    setFormGuardian(s.guardianName);
    setFormPhone(s.guardianPhone);
    setFormPhotoUrl(s.photoUrl ?? '');
    setFormError('');
    setFormOpen(true);
  };

  const handlePhotoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFormError('');
    setPhotoUploading(true);
    try {
      const url = await uploadStudentPhotoFile(file);
      setFormPhotoUrl(url);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Gagal mengunggah foto santri.');
    } finally {
      setPhotoUploading(false);
      if (photoInputRef.current) photoInputRef.current.value = '';
    }
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;
    if (formNik.trim().length < 8) {
      const msg = 'NIK wajib diisi minimal 8 karakter.';
      setFormError(msg);
      notify(msg, 'error');
      return;
    }
    if (!formName.trim()) {
      const msg = 'Nama lengkap santri wajib diisi.';
      setFormError(msg);
      notify(msg, 'error');
      return;
    }
    const nikDup = state.students.some((s) => s.nik === formNik.trim() && s.id !== editing?.id);
    if (nikDup) {
      const msg = 'NIK tersebut sudah terdaftar pada santri lain.';
      setFormError(msg);
      notify(msg, 'error');
      return;
    }
    const nisFinal = (formNis.trim() || generateNISPreview(state.settings.institutionCode, state.students)).toUpperCase();
    const nisDup = state.students.some((s) => s.nis === nisFinal && s.id !== editing?.id);
    if (nisDup) {
      const msg = 'NIS tersebut sudah digunakan.';
      setFormError(msg);
      notify(msg, 'error');
      return;
    }

    onUpdate((prev) => {
      if (editing) {
        return {
          ...prev,
          students: prev.students.map((s) =>
            s.id === editing.id
              ? {
                  ...s,
                  nik: formNik.trim(),
                  nis: nisFinal,
                  fullName: formName.trim(),
                  gender: formGender,
                  address: formAddress.trim(),
                  classId: formClassId,
                  roomId: formRoomId,
                  entryYear: Number(formEntryYear) || new Date().getFullYear(),
                  guardianName: formGuardian.trim(),
                  guardianPhone: formPhone.trim(),
                  photoUrl: formPhotoUrl || undefined,
                }
              : s
          ),
          auditLogs: [
            {
              id: makeId('au'),
              actorName: user.fullName,
              actorRole: user.role,
              action: 'UBAH_SANTRI',
              entityTable: 'students',
              summary: `Memperbarui data santri ${formName.trim()} (${nisFinal})`,
              createdAt: new Date().toISOString(),
            },
            ...prev.auditLogs,
          ],
        };
      }

      const newStudent: Student = {
        id: makeId('std'),
        nik: formNik.trim(),
        nis: nisFinal,
        fullName: formName.trim(),
        gender: formGender,
        photoUrl: formPhotoUrl || undefined,
        qrToken: makeId('qr'),
        address: formAddress.trim(),
        classId: formClassId,
        roomId: formRoomId,
        entryYear: Number(formEntryYear) || new Date().getFullYear(),
        guardianName: formGuardian.trim(),
        guardianPhone: formPhone.trim(),
        status: 'aktif',
        depositBalance: 0,
      };
      const autoBills = buildBillsForNewStudent({
        student: newStudent,
        state: prev,
        todayISO: todayWIB,
        makeBillId: () => makeId('bl'),
      });
      return {
        ...prev,
        students: [newStudent, ...prev.students],
        bills: [...autoBills, ...prev.bills],
        auditLogs: [
          {
            id: makeId('au'),
            actorName: user.fullName,
            actorRole: user.role,
            action: 'TAMBAH_SANTRI',
            entityTable: 'students',
            summary:
              autoBills.length > 0
                ? `Menambahkan santri baru ${newStudent.fullName} (${newStudent.nis}) beserta ${autoBills.length} tagihan wajib otomatis`
                : `Menambahkan santri baru ${newStudent.fullName} (${newStudent.nis})`,
            createdAt: new Date().toISOString(),
          },
          ...prev.auditLogs,
        ],
      };
    }, editing
      ? 'Data santri berhasil diperbarui.'
      : mandatoryPreview.length > 0
      ? `Santri baru berhasil ditambahkan dengan ${mandatoryPreview.length} tagihan wajib otomatis.`
      : 'Santri baru berhasil ditambahkan.');

    setFormOpen(false);
  };

  const handleArchive = (s: Student) => {
    if (!isAdmin) return;
    onUpdate(
      (prev) => ({
        ...prev,
        students: prev.students.map((item) =>
          item.id === s.id
            ? {
                ...item,
                status: item.status === 'aktif' ? 'arsip' : 'aktif',
                archiveReason:
                  item.status === 'aktif' ? 'Diarsipkan Admin (histori & tunggakan tetap tersimpan)' : undefined,
              }
            : item
        ),
        auditLogs: [
          {
            id: makeId('au'),
            actorName: user.fullName,
            actorRole: user.role,
            action: s.status === 'aktif' ? 'ARSIP_SANTRI' : 'AKTIFKAN_SANTRI',
            entityTable: 'students',
            summary: `${s.status === 'aktif' ? 'Mengarsipkan' : 'Mengaktifkan kembali'} santri ${s.fullName}`,
            createdAt: new Date().toISOString(),
          },
          ...prev.auditLogs,
        ],
      }),
      s.status === 'aktif' ? 'Santri diarsipkan; histori dan tunggakan tetap aman.' : 'Santri diaktifkan kembali.'
    );
    setSelected(null);
  };

  return (
    <AppPageShell
      icon={<Users className="h-6 w-6" />}
      title="Data Santri"
      description={
        isAdmin
          ? 'Kelola biodata santri, penomoran NIS otomatis, status arsip, serta pantau tagihan dan saldo deposit masing-masing santri.'
          : 'Mode lihat untuk menelusuri profil santri, memeriksa riwayat tagihan, dan memindai kode QR.'
      }
      stats={[
        {
          label: 'Total Santri',
          value: <AnimatedStatValue value={filtered.length} />,
          icon: <Users className="h-4 w-4" />,
        },
        {
          label: 'Aktif',
          value: <AnimatedStatValue value={activeCount} />,
          tone: 'mint',
          icon: <UserCheck className="h-4 w-4" />,
        },
        {
          label: 'Arsip / Lulus',
          value: <AnimatedStatValue value={archivedCount} />,
          tone: 'amber',
          icon: <Archive className="h-4 w-4" />,
        },
        {
          label: 'Total Deposit',
          value: <AnimatedStatValue value={filteredDepositTotal} formatter={formatIDR} />,
          tone: 'plum',
          icon: <DepositAmanahIcon className="h-4 w-4" />,
        },
      ]}
      action={
        isAdmin ? (
          <MagneticButton variant="primary" size="sm" onClick={openAddForm}>
            <UserPlus className="h-4 w-4" />
            Tambah Santri
          </MagneticButton>
        ) : (
          <span className="inline-flex items-center gap-1.5 text-xs text-[var(--text-muted)]">
            <Eye className="h-3.5 w-3.5" /> Mode Lihat Saja
          </span>
        )
      }
      mobileAction={
        isAdmin ? (
          <MagneticButton variant="primary" size="sm" onClick={openAddForm}>
            <UserPlus className="h-4 w-4" />
            Tambah
          </MagneticButton>
        ) : (
          <span className="inline-flex items-center gap-1 text-[11px] text-[var(--text-muted)] whitespace-nowrap">
            <Eye className="h-3.5 w-3.5" />
          </span>
        )
      }
      mobileFilterBar={
        <PageFilterBar
          searchValue={search}
          onSearchChange={setSearch}
          searchPlaceholder="Cari nama, NIS, NIK, kelas, atau kamar..."
          meta={
            <span>
              <strong className="font-mono text-[var(--text-primary)]">{filtered.length}</strong> santri
            </span>
          }
          showReset={Boolean(search.trim() || statusFilter !== 'all')}
          onReset={() => {
            setSearch('');
            setStatusFilter('all');
          }}
        >
          <CompactFilterSelect
            ariaLabel="Filter status santri"
            value={statusFilter}
            onChange={setStatusFilter}
            options={[
              {id: 'all', label: 'Semua Status'},
              {id: 'aktif', label: 'Aktif'},
              {id: 'arsip', label: 'Arsip'},
            ]}
          />
        </PageFilterBar>
      }
      desktopFilterBar={
        <div className="bento-card p-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative flex-1 max-w-md">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--text-muted)]" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari nama, NIS, NIK, kelas, atau kamar..."
              className="w-full rounded-full border border-[var(--border)] bg-[var(--surface-muted)] py-2.5 pl-10 pr-4 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-primary)]"
            />
          </div>
          <SegmentedControl
            ariaLabel="Filter status santri"
            size="sm"
            value={statusFilter}
            onChange={setStatusFilter}
            options={[
              {id: 'all', label: 'Semua'},
              {id: 'aktif', label: 'Aktif'},
              {id: 'arsip', label: 'Arsip'},
            ]}
          />
        </div>
      }
    >
      {/* Tabel Interaktif (Klik baris -> BottomSheet Detail 4 Tab) */}
      <SmoothHeight>
        <div key={statusFilter} className="bento-card overflow-hidden content-swap-enter">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-[var(--border)] text-xs text-[var(--text-muted)]">
                <th className="py-3.5 px-4 font-medium">Santri</th>
                <th className="py-3.5 px-4 font-medium hidden md:table-cell">NIK</th>
                <th className="py-3.5 px-4 font-medium">Kelas / Kamar</th>
                <th className="py-3.5 px-4 font-medium hidden sm:table-cell text-right">Deposit</th>
                <th className="py-3.5 px-4 font-medium">Status</th>
                {isAdmin && <th className="py-3.5 px-4 font-medium text-right">Aksi</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)]">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={isAdmin ? 6 : 5} className="py-12 text-center text-xs text-[var(--text-muted)]">
                    Tidak ada data santri yang cocok dengan pencarian.
                  </td>
                </tr>
              ) : (
                filtered.map((s) => (
                  <tr
                    key={s.id}
                    tabIndex={0}
                    onClick={() => setSelected(s)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') setSelected(s);
                    }}
                    className="interactive-row"
                  >
                    <td className="py-3.5 px-4">
                      <div className="flex items-center gap-3 min-w-0">
                        {s.photoUrl ? (
                          <img
                            src={s.photoUrl}
                            alt={s.fullName}
                            className="h-10 w-10 shrink-0 rounded-2xl object-cover border border-[var(--border)]"
                          />
                        ) : (
                          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[var(--accent-plum-soft)] font-display text-xs font-bold text-[var(--accent-plum)]">
                            {s.fullName
                              .split(' ')
                              .slice(0, 2)
                              .map((w) => w[0])
                              .join('')}
                          </div>
                        )}
                        <div className="min-w-0">
                          <div className="font-medium text-[var(--text-primary)] truncate">
                            {s.fullName}
                          </div>
                          <div className="font-mono text-[11px] text-[var(--text-muted)]">
                            {s.nis} · {s.gender === 'L' ? 'Putra' : 'Putri'}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="py-3.5 px-4 hidden md:table-cell font-mono text-xs text-[var(--text-secondary)]">
                      {s.nik}
                    </td>
                    <td className="py-3.5 px-4 text-xs text-[var(--text-secondary)]">
                      <div>{classMap.get(s.classId) ?? '-'}</div>
                      <div className="text-[var(--text-muted)]">{roomMap.get(s.roomId) ?? '-'}</div>
                    </td>
                    <td className="py-3.5 px-4 hidden sm:table-cell text-right font-mono text-xs font-medium tabular-nums text-[var(--accent-mint)]">
                      {formatIDR(s.depositBalance)}
                    </td>
                    <td className="py-3.5 px-4 text-xs">
                      <span
                        className={`font-medium capitalize ${
                          s.status === 'aktif' ? 'text-[var(--accent-mint)]' : 'text-[var(--accent-amber)]'
                        }`}
                      >
                        {s.status}
                      </span>
                    </td>
                    {isAdmin && (
                      <td className="py-3.5 px-4 text-right">
                        <div className="inline-flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                          <button
                            type="button"
                            onClick={() => openEditForm(s)}
                            aria-label="Edit santri"
                            className="flex h-9 w-9 items-center justify-center rounded-full bg-[var(--surface-muted)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleArchive(s)}
                            aria-label="Arsipkan santri"
                            className="flex h-9 w-9 items-center justify-center rounded-full bg-[var(--surface-muted)] text-[var(--accent-amber)] cursor-pointer"
                          >
                            <Archive className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
      </SmoothHeight>

      {/* Panel Detail Santri Terpadu — 4 TAB dengan Tinggi Tetap & Scroll Internal */}
      <StudentDetailSheet
        student={selected}
        state={state}
        user={user}
        onClose={() => setSelected(null)}
        onPayStudent={
          onPayStudent ??
          (onNavigate ? () => onNavigate('pembayaran') : undefined)
        }
        onAddConcession={onAddConcession}
      />

      {/* Bottom Sheet Form Tambah / Edit Santri (HANYA ADMIN) */}
      <BottomSheet
        open={formOpen && isAdmin}
        onClose={() => setFormOpen(false)}
        title={editing ? 'Edit Data Santri' : 'Tambah Santri Baru'}
        subtitle="Format NIS otomatis: 3 huruf kode lembaga + YYMM + 4 digit urut"
      >
        <form onSubmit={handleSave} className="space-y-3.5 text-sm">
          {formError && (
            <div className="rounded-xl bg-[var(--accent-danger-soft)] px-3.5 py-2.5 text-xs font-medium text-[var(--accent-danger)]">
              {formError}
            </div>
          )}

          {/* Upload Foto Santri */}
          <div className="flex flex-wrap items-center gap-4 rounded-2xl border border-[var(--border)] bg-[var(--surface-muted)] p-3.5">
            {formPhotoUrl ? (
              <img
                src={formPhotoUrl}
                alt="Pratinjau foto santri"
                className="h-16 w-16 shrink-0 rounded-2xl object-cover border border-[var(--border-strong)]"
              />
            ) : (
              <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl border border-dashed border-[var(--border-strong)] bg-[var(--surface-solid)] text-[var(--text-muted)]">
                <Camera className="h-6 w-6" />
              </div>
            )}
            <div className="flex-1 min-w-[180px] space-y-1.5">
              <div className="text-xs font-semibold text-[var(--text-primary)]">Foto Santri (Opsional)</div>
              <p className="text-[11px] text-[var(--text-muted)]">Format JPG, PNG, atau WEBP (maks. 3 MB).</p>
              <div className="flex flex-wrap items-center gap-2 pt-0.5">
                <input
                  ref={photoInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={handlePhotoChange}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={photoUploading}
                  onClick={() => photoInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[var(--accent-primary-soft)] px-3 py-1.5 text-[11px] font-semibold text-[var(--accent-primary)] hover:brightness-95 cursor-pointer disabled:opacity-50"
                >
                  {photoUploading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Camera className="h-3.5 w-3.5" />}
                  {photoUploading ? 'Mengunggah...' : formPhotoUrl ? 'Ganti Foto' : 'Upload Foto'}
                </button>
                {formPhotoUrl && (
                  <button
                    type="button"
                    onClick={() => setFormPhotoUrl('')}
                    className="inline-flex items-center gap-1 rounded-full bg-[var(--accent-danger-soft)] px-2.5 py-1.5 text-[11px] font-semibold text-[var(--accent-danger)] cursor-pointer"
                  >
                    <Trash2 className="h-3 w-3" />
                    Hapus
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="NIK (Wajib, Unik)">
              <input value={formNik} onChange={(e) => setFormNik(e.target.value)} className="input-pill font-mono" required />
            </Field>
            <Field label="NIS Otomatis (Dapat Diedit)">
              <input value={formNis} onChange={(e) => setFormNis(e.target.value.toUpperCase())} className="input-pill font-mono" />
            </Field>
            <Field label="Nama Lengkap">
              <input value={formName} onChange={(e) => setFormName(e.target.value)} className="input-pill" required />
            </Field>
            <Field label="Jenis Kelamin">
              <select value={formGender} onChange={(e) => setFormGender(e.target.value as GenderType)} className="input-pill">
                <option value="L">Laki-laki</option>
                <option value="P">Perempuan</option>
              </select>
            </Field>
            <Field label="Kelas">
              <select value={formClassId} onChange={(e) => setFormClassId(e.target.value)} className="input-pill">
                {(() => {
                  const currentInactive = editing && formClassId
                    ? state.classes.find((c) => c.id === formClassId && !c.isActive)
                    : undefined;
                  if (activeClasses.length === 0 && !currentInactive) {
                    return <option value="">Belum ada kelas aktif</option>;
                  }
                  return (
                    <>
                      {currentInactive && (
                        <option value={currentInactive.id}>{currentInactive.name} (Dihapus dari pilihan)</option>
                      )}
                      {activeClasses.map((c) => (
                        <option key={c.id} value={c.id}>{c.name}</option>
                      ))}
                    </>
                  );
                })()}
              </select>
            </Field>
            <Field label="Kamar">
              <select value={formRoomId} onChange={(e) => setFormRoomId(e.target.value)} className="input-pill">
                {(() => {
                  const currentInactive = editing && formRoomId
                    ? state.rooms.find((r) => r.id === formRoomId && !r.isActive)
                    : undefined;
                  if (activeRooms.length === 0 && !currentInactive) {
                    return <option value="">Belum ada kamar aktif</option>;
                  }
                  return (
                    <>
                      {currentInactive && (
                        <option value={currentInactive.id}>{currentInactive.name} (Dihapus dari pilihan)</option>
                      )}
                      {activeRooms.map((r) => (
                        <option key={r.id} value={r.id}>{r.name}</option>
                      ))}
                    </>
                  );
                })()}
              </select>
            </Field>
            <Field label="Tahun Masuk">
              <input type="number" value={formEntryYear} onChange={(e) => setFormEntryYear(e.target.value)} className="input-pill font-mono" />
            </Field>
            <Field label="Nama Wali">
              <input value={formGuardian} onChange={(e) => setFormGuardian(e.target.value)} className="input-pill" />
            </Field>
            <Field label="Telepon Wali">
              <input value={formPhone} onChange={(e) => setFormPhone(e.target.value)} className="input-pill font-mono" />
            </Field>
            <div className="sm:col-span-2">
              <Field label="Alamat Lengkap">
                <input value={formAddress} onChange={(e) => setFormAddress(e.target.value)} className="input-pill" />
              </Field>
            </div>
          </div>

          {!editing && (
            <SmoothHeight>
              <div className="rounded-2xl border border-[var(--border-strong)] bg-[var(--surface-muted)] p-4 space-y-3 content-swap-enter">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-primary-soft)] text-[var(--accent-primary)]">
                      <Receipt className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <h4 className="font-display text-sm font-bold text-[var(--text-primary)] flex items-center gap-1.5">
                        Tagihan Wajib Santri Baru
                        <span className="inline-flex items-center gap-1 rounded-full bg-[var(--surface-solid)] border border-[var(--border)] px-2 py-0.5 text-[10px] font-medium text-[var(--text-muted)]">
                          <Lock className="h-2.5 w-2.5" />
                          Otomatis & Terkunci
                        </span>
                      </h4>
                      <p className="text-[11px] text-[var(--text-muted)] mt-0.5">
                        Bulan pendaftaran: <strong className="text-[var(--text-primary)]">{formatIndonesianMonth(todayWIB.slice(0, 7))}</strong>. Hanya tagihan aktif yang sudah diterbitkan untuk bulan ini & tagihan nonbulanan wajib.
                      </p>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-[10px] uppercase tracking-wider text-[var(--text-muted)]">Total Wajib</p>
                    <p className="font-mono text-sm font-bold text-[var(--accent-primary)] tabular-nums">
                      {formatIDR(mandatoryPreviewTotal)}
                    </p>
                  </div>
                </div>

                {mandatoryPreview.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-[var(--border)] bg-[var(--surface-solid)]/60 px-3 py-2.5 text-xs text-[var(--text-muted)]">
                    Belum ada tagihan aktif yang sudah diterbitkan untuk kelas & kamar ini pada bulan pendaftaran ini.
                  </p>
                ) : (
                  <div className="divide-y divide-[var(--border)] rounded-xl border border-[var(--border)] bg-[var(--surface-solid)]/70 overflow-hidden">
                    {mandatoryPreview.map((item) => (
                      <div key={item.key} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 text-xs">
                        <div className="min-w-0">
                          <p className="font-semibold text-[var(--text-primary)] flex items-center gap-1.5 flex-wrap">
                            <span>{item.title}</span>
                            <span
                              className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                                item.category === 'bulanan'
                                  ? 'bg-[var(--accent-plum-soft)] text-[var(--accent-plum)]'
                                  : 'bg-[var(--accent-warning-soft)] text-[var(--accent-warning)]'
                              }`}
                            >
                              {item.category === 'bulanan' ? 'Bulanan' : 'Nonbulanan'}
                            </span>
                          </p>
                          <p className="text-[11px] text-[var(--text-muted)] mt-0.5">
                            {item.sourceLabel} · Jatuh tempo {formatIndonesianDateShort(item.dueDate)}
                          </p>
                        </div>
                        <span className="font-mono font-bold text-[var(--text-primary)] tabular-nums shrink-0">
                          {formatIDR(item.amount)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                <p className="flex items-start gap-2 rounded-xl bg-[var(--accent-info-soft,var(--accent-plum-soft))] px-3 py-2 text-[11px] text-[var(--text-secondary)]">
                  <Info className="h-3.5 w-3.5 shrink-0 mt-0.5 text-[var(--accent-primary)]" />
                  <span>
                    Nominal di atas otomatis mengikuti penerbitan terbaru dan tidak dapat diubah di formulir pendaftaran. Bila santri memerlukan penyesuaian (misalnya mendaftar di akhir bulan), gunakan menu <strong>Potongan & Keringanan</strong> dengan alasan yang jelas setelah data santri tersimpan.
                  </span>
                </p>
              </div>
            </SmoothHeight>
          )}

          <div className="pt-2 flex justify-end gap-2">
            <MagneticButton type="button" variant="ghost" onClick={() => setFormOpen(false)}>Batal</MagneticButton>
            <MagneticButton type="submit" variant="primary" disabled={photoUploading}>
              {photoUploading ? 'Tunggu Foto...' : editing ? 'Simpan Perubahan' : 'Simpan Data Santri'}
            </MagneticButton>
          </div>
        </form>
      </BottomSheet>
    </AppPageShell>
  );
};

/* ==========================================================================
   HALAMAN KELAS & KAMAR (+ Utilitas Kenaikan Kelas Massal Opsional)
   ========================================================================== */
export const KelasKamarPage: React.FC<ModuleProps> = ({state, user, onUpdate}) => {
  const {notify} = useActionFeedback();
  const isAdmin = user.role === 'admin';
  const [newClass, setNewClass] = useState('');
  const [newRoom, setNewRoom] = useState('');
  const [showArchivedClasses, setShowArchivedClasses] = useState(false);
  const [showArchivedRooms, setShowArchivedRooms] = useState(false);

  const activeClasses = useMemo(() => state.classes.filter((c) => c.isActive), [state.classes]);
  const archivedClasses = useMemo(() => state.classes.filter((c) => !c.isActive), [state.classes]);
  const activeRooms = useMemo(() => state.rooms.filter((r) => r.isActive), [state.rooms]);
  const archivedRooms = useMemo(() => state.rooms.filter((r) => !r.isActive), [state.rooms]);

  const [fromCls, setFromCls] = useState(activeClasses[0]?.id ?? '');
  const [toCls, setToCls] = useState(activeClasses[1]?.id ?? activeClasses[0]?.id ?? '');

  useEffect(() => {
    if ((!fromCls || !activeClasses.some((c) => c.id === fromCls)) && activeClasses[0]) {
      setFromCls(activeClasses[0].id);
    }
    if ((!toCls || !activeClasses.some((c) => c.id === toCls)) && activeClasses.length > 0) {
      setToCls((activeClasses[1] ?? activeClasses[0]).id);
    }
  }, [activeClasses, fromCls, toCls]);

  const addClass = () => {
    if (!isAdmin) return;
    const trimmed = newClass.trim();
    if (!trimmed) {
      notify('Isi nama kelas terlebih dahulu sebelum menambahkan.', 'error');
      return;
    }
    if (state.classes.some((c) => c.name.trim().toLowerCase() === trimmed.toLowerCase())) {
      notify(`Nama kelas "${trimmed}" sudah ada. Gunakan nama lain.`, 'error');
      return;
    }
    onUpdate((prev) => ({
      ...prev,
      classes: [
        ...prev.classes,
        {id: makeId('cls'), name: trimmed, code: trimmed.slice(0, 3).toUpperCase(), isActive: true},
      ],
    }), `Kelas "${trimmed}" berhasil ditambahkan.`);
    setNewClass('');
  };

  const addRoom = () => {
    if (!isAdmin) return;
    const trimmed = newRoom.trim();
    if (!trimmed) {
      notify('Isi nama kamar terlebih dahulu sebelum menambahkan.', 'error');
      return;
    }
    if (state.rooms.some((r) => r.name.trim().toLowerCase() === trimmed.toLowerCase())) {
      notify(`Nama kamar "${trimmed}" sudah ada. Gunakan nama lain.`, 'error');
      return;
    }
    onUpdate((prev) => ({
      ...prev,
      rooms: [
        ...prev.rooms,
        {id: makeId('rm'), name: trimmed, code: trimmed.slice(0, 3).toUpperCase(), isActive: true},
      ],
    }), `Kamar "${trimmed}" berhasil ditambahkan.`);
    setNewRoom('');
  };

  const toggleClassActive = (clsId: string, clsName: string, nextActive: boolean) => {
    if (!isAdmin) return;
    const assignedCount = state.students.filter((s) => s.classId === clsId).length;
    onUpdate(
      (prev) => ({
        ...prev,
        classes: prev.classes.map((c) => (c.id === clsId ? {...c, isActive: nextActive} : c)),
        auditLogs: [
          {
            id: makeId('au'),
            actorName: user.fullName,
            actorRole: user.role,
            action: nextActive ? 'PULIHKAN_KELAS' : 'HAPUS_KELAS',
            entityTable: 'classes',
            summary: nextActive
              ? `Memulihkan kelas "${clsName}" ke pilihan formulir santri baru`
              : `Menghapus kelas "${clsName}" dari pilihan formulir santri baru (${assignedCount} data santri lama tetap aman)`,
            createdAt: new Date().toISOString(),
          },
          ...prev.auditLogs,
        ],
      }),
      nextActive
        ? `Kelas "${clsName}" dipulihkan.`
        : `Kelas "${clsName}" dihapus dari pilihan santri baru. Data santri yang sudah ada tetap aman.`
    );
  };

  const toggleRoomActive = (rmId: string, rmName: string, nextActive: boolean) => {
    if (!isAdmin) return;
    const assignedCount = state.students.filter((s) => s.roomId === rmId).length;
    onUpdate(
      (prev) => ({
        ...prev,
        rooms: prev.rooms.map((r) => (r.id === rmId ? {...r, isActive: nextActive} : r)),
        auditLogs: [
          {
            id: makeId('au'),
            actorName: user.fullName,
            actorRole: user.role,
            action: nextActive ? 'PULIHKAN_KAMAR' : 'HAPUS_KAMAR',
            entityTable: 'rooms',
            summary: nextActive
              ? `Memulihkan kamar "${rmName}" ke pilihan formulir santri baru`
              : `Menghapus kamar "${rmName}" dari pilihan formulir santri baru (${assignedCount} data santri lama tetap aman)`,
            createdAt: new Date().toISOString(),
          },
          ...prev.auditLogs,
        ],
      }),
      nextActive
        ? `Kamar "${rmName}" dipulihkan.`
        : `Kamar "${rmName}" dihapus dari pilihan santri baru. Data santri yang sudah ada tetap aman.`
    );
  };

  const promoteClass = () => {
    if (!isAdmin) return;
    if (!fromCls || !toCls) {
      notify('Pilih kelas asal dan kelas tujuan terlebih dahulu.', 'error');
      return;
    }
    if (fromCls === toCls) {
      notify('Kelas asal dan kelas tujuan tidak boleh sama. Pilih kelas tujuan yang berbeda.', 'error');
      return;
    }
    const movingCount = state.students.filter((s) => s.status === 'aktif' && s.classId === fromCls).length;
    if (movingCount === 0) {
      notify('Tidak ada santri aktif di kelas asal yang dipilih.', 'info');
      return;
    }
    onUpdate((prev) => {
      const count = prev.students.filter((s) => s.status === 'aktif' && s.classId === fromCls).length;
      return {
        ...prev,
        students: prev.students.map((s) =>
          s.status === 'aktif' && s.classId === fromCls ? {...s, classId: toCls} : s
        ),
        auditLogs: [
          {
            id: makeId('au'),
            actorName: user.fullName,
            actorRole: user.role,
            action: 'KENAIKAN_KELAS_MASSAL',
            entityTable: 'students',
            summary: `Memindahkan ${count} santri aktif ke kelas tujuan (tagihan lama tetap pada sasaran awal)`,
            createdAt: new Date().toISOString(),
          },
          ...prev.auditLogs,
        ],
      };
    }, 'Kenaikan kelas massal selesai; tagihan lama tidak berubah.');
  };

  return (
    <AppPageShell
      icon={<Layers className="h-6 w-6" />}
      title="Kelas dan Kamar"
      description="Atur daftar kelas dan asrama. Menonaktifkan item hanya menyembunyikannya dari pendaftaran baru tanpa mengubah data santri maupun tagihan lama."
      stats={[
        {label: 'Kelas Aktif', value: activeClasses.length, icon: <Layers className="h-4 w-4" />},
        {label: 'Kamar Aktif', value: activeRooms.length, icon: <BedDouble className="h-4 w-4" />},
        {
          label: 'Santri Aktif',
          value: state.students.filter((s) => s.status === 'aktif').length,
          tone: 'mint',
          icon: <UserCheck className="h-4 w-4" />,
        },
      ]}
    >

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bento-card p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-base font-bold">Daftar Kelas</h2>
            <span className="font-mono text-xs text-[var(--text-muted)]">{activeClasses.length} aktif</span>
          </div>
          {isAdmin && (
            <div className="flex gap-2">
              <input value={newClass} onChange={(e) => setNewClass(e.target.value)} placeholder="Nama kelas baru..." className="input-pill flex-1" />
              <MagneticButton size="sm" onClick={addClass}><Plus className="h-4 w-4" /> Tambah</MagneticButton>
            </div>
          )}
          <div className="divide-y divide-[var(--border)]">
            {activeClasses.length === 0 ? (
              <p className="py-4 text-center text-xs text-[var(--text-muted)]">Belum ada kelas aktif.</p>
            ) : (
              activeClasses.map((c) => (
                <div key={c.id} className="py-2.5 flex items-center justify-between gap-2 text-sm">
                  <div className="min-w-0">
                    <div className="font-medium truncate">{c.name}</div>
                    <div className="font-mono text-[11px] text-[var(--text-muted)]">
                      {state.students.filter((s) => s.classId === c.id && s.status === 'aktif').length} santri aktif
                    </div>
                  </div>
                  {isAdmin && (
                    <button
                      type="button"
                      onClick={() => toggleClassActive(c.id, c.name, false)}
                      title="Hapus dari pilihan santri baru (data santri lama tetap aman)"
                      aria-label={`Hapus kelas ${c.name}`}
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--accent-danger-soft)] text-[var(--accent-danger)] hover:brightness-95 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              ))
            )}
          </div>
          {isAdmin && archivedClasses.length > 0 && (
            <div className="pt-2 border-t border-[var(--border)] space-y-2">
              <button
                type="button"
                onClick={() => setShowArchivedClasses((v) => !v)}
                className="text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                {showArchivedClasses ? 'Sembunyikan' : 'Lihat'} kelas yang dihapus ({archivedClasses.length})
              </button>
              {showArchivedClasses && (
                <div className="divide-y divide-[var(--border)] rounded-2xl bg-[var(--surface-muted)] px-3">
                  {archivedClasses.map((c) => (
                    <div key={c.id} className="py-2 flex items-center justify-between gap-2 text-xs">
                      <span className="text-[var(--text-muted)] line-through truncate">
                        {c.name} ({state.students.filter((s) => s.classId === c.id).length} santri lama)
                      </span>
                      <button
                        type="button"
                        onClick={() => toggleClassActive(c.id, c.name, true)}
                        className="inline-flex items-center gap-1 rounded-full bg-[var(--accent-mint-soft)] px-2.5 py-1 text-[11px] font-semibold text-[var(--accent-mint)] cursor-pointer shrink-0"
                      >
                        <RotateCcw className="h-3 w-3" /> Pulihkan
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="bento-card p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-base font-bold">Daftar Kamar</h2>
            <span className="font-mono text-xs text-[var(--text-muted)]">{activeRooms.length} aktif</span>
          </div>
          {isAdmin && (
            <div className="flex gap-2">
              <input value={newRoom} onChange={(e) => setNewRoom(e.target.value)} placeholder="Nama kamar baru..." className="input-pill flex-1" />
              <MagneticButton size="sm" variant="mint" onClick={addRoom}><Plus className="h-4 w-4" /> Tambah</MagneticButton>
            </div>
          )}
          <div className="divide-y divide-[var(--border)]">
            {activeRooms.length === 0 ? (
              <p className="py-4 text-center text-xs text-[var(--text-muted)]">Belum ada kamar aktif.</p>
            ) : (
              activeRooms.map((r) => (
                <div key={r.id} className="py-2.5 flex items-center justify-between gap-2 text-sm">
                  <div className="min-w-0">
                    <div className="font-medium truncate">{r.name}</div>
                    <div className="font-mono text-[11px] text-[var(--text-muted)]">
                      {state.students.filter((s) => s.roomId === r.id && s.status === 'aktif').length} santri aktif
                    </div>
                  </div>
                  {isAdmin && (
                    <button
                      type="button"
                      onClick={() => toggleRoomActive(r.id, r.name, false)}
                      title="Hapus dari pilihan santri baru (data santri lama tetap aman)"
                      aria-label={`Hapus kamar ${r.name}`}
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--accent-danger-soft)] text-[var(--accent-danger)] hover:brightness-95 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              ))
            )}
          </div>
          {isAdmin && archivedRooms.length > 0 && (
            <div className="pt-2 border-t border-[var(--border)] space-y-2">
              <button
                type="button"
                onClick={() => setShowArchivedRooms((v) => !v)}
                className="text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                {showArchivedRooms ? 'Sembunyikan' : 'Lihat'} kamar yang dihapus ({archivedRooms.length})
              </button>
              {showArchivedRooms && (
                <div className="divide-y divide-[var(--border)] rounded-2xl bg-[var(--surface-muted)] px-3">
                  {archivedRooms.map((r) => (
                    <div key={r.id} className="py-2 flex items-center justify-between gap-2 text-xs">
                      <span className="text-[var(--text-muted)] line-through truncate">
                        {r.name} ({state.students.filter((s) => s.roomId === r.id).length} santri lama)
                      </span>
                      <button
                        type="button"
                        onClick={() => toggleRoomActive(r.id, r.name, true)}
                        className="inline-flex items-center gap-1 rounded-full bg-[var(--accent-mint-soft)] px-2.5 py-1 text-[11px] font-semibold text-[var(--accent-mint)] cursor-pointer shrink-0"
                      >
                        <RotateCcw className="h-3 w-3" /> Pulihkan
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {isAdmin && (
        <div className="bento-card p-5 space-y-3">
          <div className="flex items-center gap-2">
            <GraduationCap className="h-5 w-5 text-[var(--accent-plum)]" />
            <h2 className="font-display text-base font-bold">Kenaikan Kelas Massal (Opsional)</h2>
          </div>
          <p className="text-xs text-[var(--text-muted)]">
            Memindahkan santri aktif dari satu kelas ke kelas berikutnya tanpa mengubah histori tagihan yang sudah terbit.
          </p>
          <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center">
            <select value={fromCls} onChange={(e) => setFromCls(e.target.value)} className="input-pill flex-1">
              {activeClasses.map((c) => <option key={c.id} value={c.id}>Dari: {c.name}</option>)}
            </select>
            <select value={toCls} onChange={(e) => setToCls(e.target.value)} className="input-pill flex-1">
              {activeClasses.map((c) => <option key={c.id} value={c.id}>Ke: {c.name}</option>)}
            </select>
            <MagneticButton size="sm" variant="primary" disabled={activeClasses.length < 2 || fromCls === toCls} onClick={promoteClass}>
              Proses Pindah
            </MagneticButton>
          </div>
        </div>
      )}
    </AppPageShell>
  );
};

/* ==========================================================================
   HALAMAN TAHUN AJARAN (OPSIONAL — ON/OFF, VALIDASI, KONFIRMASI)
   ========================================================================== */
export const TahunAjaranPage: React.FC<ModuleProps> = ({
  state,
  user,
  onUpdate,
  focusPeriodList,
  onConsumeFocusPeriodList,
}) => {
  const isAdmin = user.role === 'admin';
  const {notify} = useActionFeedback();
  const todayISO = useMemo(() => getLocalTodayISO(), []);

  const [name, setName] = useState('');
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [warningField, setWarningField] = useState<'name' | 'startDate' | 'endDate' | null>(null);
  const [highlightList, setHighlightList] = useState(false);

  // Modal konfirmasi aktifkan / alihkan / nonaktifkan periode
  const [confirmActivateId, setConfirmActivateId] = useState<string | null>(null);
  const [confirmDeactivateOpen, setConfirmDeactivateOpen] = useState(false);

  const formCardRef = useRef<HTMLDivElement>(null);
  const periodListRef = useRef<HTMLDivElement>(null);

  const activeYear = useMemo(
    () => state.academicYears.find((a) => a.isActive) ?? null,
    [state.academicYears]
  );

  const validPeriods = useMemo(
    () => state.academicYears.filter((a) => canActivateAcademicYear(a.endDate, todayISO)),
    [state.academicYears, todayISO]
  );

  const targetActivateYear = useMemo(
    () => state.academicYears.find((a) => a.id === confirmActivateId) ?? null,
    [state.academicYears, confirmActivateId]
  );

  useEffect(() => {
    if (!warningField) return;
    const t = window.setTimeout(() => setWarningField(null), 4000);
    return () => window.clearTimeout(t);
  }, [warningField]);

  useEffect(() => {
    if (!highlightList) return;
    const t = window.setTimeout(() => setHighlightList(false), 3800);
    return () => window.clearTimeout(t);
  }, [highlightList]);

  useEffect(() => {
    if (focusPeriodList) {
      setHighlightList(true);
      window.setTimeout(() => {
        periodListRef.current?.scrollIntoView({behavior: 'smooth', block: 'center'});
      }, 150);
      onConsumeFocusPeriodList?.();
    }
  }, [focusPeriodList, onConsumeFocusPeriodList]);

  const handleAddPeriod = () => {
    if (!isAdmin) return;
    const check = validateNewAcademicYear({
      name,
      startDate: start,
      endDate: end,
      existingNames: state.academicYears.map((y) => y.name),
    });
    if (!check.valid) {
      setWarningField(check.field ?? null);
      notify(check.message ?? 'Periksa kembali kolom periode.', 'error');
      formCardRef.current?.scrollIntoView({behavior: 'smooth', block: 'center'});
      return;
    }

    onUpdate(
      (prev) => ({
        ...prev,
        academicYears: [
          ...prev.academicYears,
          {
            id: makeId('ay'),
            name: name.trim(),
            startDate: start,
            endDate: end,
            isActive: false,
          },
        ],
      }),
      `Periode "${name.trim()}" berhasil ditambahkan.`
    );
    setName('');
    setStart('');
    setEnd('');
    setWarningField(null);
  };

  const handleToggleMaster = () => {
    if (!isAdmin) return;
    if (activeYear) {
      setConfirmDeactivateOpen(true);
      return;
    }
    if (validPeriods.length === 0) {
      setWarningField('name');
      notify(
        'Belum ada periode yang masih berlaku (hari ini atau akan datang). Buat periode baru terlebih dahulu lalu aktifkan.',
        'error'
      );
      formCardRef.current?.scrollIntoView({behavior: 'smooth', block: 'center'});
      return;
    }
    setHighlightList(true);
    notify('Pilih salah satu periode yang masih berlaku di bawah untuk diaktifkan.', 'info');
    periodListRef.current?.scrollIntoView({behavior: 'smooth', block: 'center'});
  };

  const handleConfirmActivate = () => {
    if (!targetActivateYear) return;
    if (!canActivateAcademicYear(targetActivateYear.endDate, todayISO)) {
      notify(
        `Periode "${targetActivateYear.name}" sudah berakhir dan tidak dapat diaktifkan.`,
        'error'
      );
      setConfirmActivateId(null);
      return;
    }
    const chosen = targetActivateYear;
    onUpdate(
      (prev) => ({
        ...prev,
        activeYearId: chosen.id,
        academicYears: prev.academicYears.map((x) => ({...x, isActive: x.id === chosen.id})),
        auditLogs: [
          {
            id: makeId('au'),
            actorName: user.fullName,
            actorRole: user.role,
            action: 'AKTIFKAN_TAHUN_AJARAN',
            entityTable: 'academic_years',
            summary: `Mengaktifkan periode ${chosen.name} (${chosen.startDate} s.d. ${chosen.endDate})`,
            createdAt: new Date().toISOString(),
          },
          ...prev.auditLogs,
        ],
      }),
      `Periode aktif ditetapkan ke ${chosen.name}.`
    );
    setConfirmActivateId(null);
  };

  const handleConfirmDeactivate = () => {
    const prevName = activeYear?.name ?? '';
    onUpdate(
      (prev) => ({
        ...prev,
        activeYearId: '',
        academicYears: prev.academicYears.map((x) => ({...x, isActive: false})),
        auditLogs: [
          {
            id: makeId('au'),
            actorName: user.fullName,
            actorRole: user.role,
            action: 'NONAKTIFKAN_TAHUN_AJARAN',
            entityTable: 'academic_years',
            summary: `Menonaktifkan pengelompokan periode ${prevName || '-'} (mode opsional OFF)`,
            createdAt: new Date().toISOString(),
          },
          ...prev.auditLogs,
        ],
      }),
      'Pengelompokan periode Tahun Ajaran dinonaktifkan.'
    );
    setConfirmDeactivateOpen(false);
  };

  return (
    <AppPageShell
      icon={<CalendarRange className="h-6 w-6" />}
      title="Tahun Ajaran (Opsional)"
      description={
        activeYear
          ? `Periode "${activeYear.name}" sedang aktif. Tagihan, pembayaran, dan laporan baru dikelompokkan ke periode ini tanpa mengubah arsip sebelumnya.`
          : 'Aktifkan bila lembaga ingin mengelompokkan transaksi per periode akademik. Seluruh riwayat tetap aman meski fitur ini dinonaktifkan.'
      }
      action={
        isAdmin ? (
          <button
            type="button"
            role="switch"
            aria-checked={Boolean(activeYear)}
            aria-label="Aktifkan atau nonaktifkan Tahun Ajaran"
            onClick={handleToggleMaster}
            className={`inline-flex items-center gap-2 rounded-full border px-3.5 py-2 text-xs font-bold transition-all cursor-pointer ${
              activeYear
                ? 'border-[var(--accent-mint)]/45 bg-[var(--accent-mint-soft)] text-[var(--accent-mint)] shadow-sm'
                : 'border-[var(--border-strong)] bg-[var(--surface-muted)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <span
              className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
                activeYear ? 'bg-[var(--accent-mint)]' : 'bg-[var(--border-strong)]'
              }`}
            >
              <span
                className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition-transform ${
                  activeYear ? 'translate-x-[18px]' : 'translate-x-[3px]'
                }`}
              />
            </span>
            <Power className="h-3.5 w-3.5" />
            <span>{activeYear ? 'ON · Aktif' : 'OFF · Nonaktif'}</span>
          </button>
        ) : undefined
      }
      mobileAction={
        isAdmin ? (
          <button
            type="button"
            role="switch"
            aria-checked={Boolean(activeYear)}
            aria-label="Aktifkan atau nonaktifkan Tahun Ajaran"
            onClick={handleToggleMaster}
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1.5 text-[11px] font-bold transition-all cursor-pointer whitespace-nowrap ${
              activeYear
                ? 'border-[var(--accent-mint)]/45 bg-[var(--accent-mint-soft)] text-[var(--accent-mint)] shadow-sm'
                : 'border-[var(--border-strong)] bg-[var(--surface-muted)] text-[var(--text-secondary)]'
            }`}
          >
            <span
              className={`relative inline-flex h-4 w-7 shrink-0 items-center rounded-full transition-colors ${
                activeYear ? 'bg-[var(--accent-mint)]' : 'bg-[var(--border-strong)]'
              }`}
            >
              <span
                className={`inline-block h-3 w-3 transform rounded-full bg-white shadow transition-transform ${
                  activeYear ? 'translate-x-[13px]' : 'translate-x-[2px]'
                }`}
              />
            </span>
            <span>{activeYear ? 'ON' : 'OFF'}</span>
          </button>
        ) : undefined
      }
      stats={[
        {
          label: 'Total Periode',
          value: state.academicYears.length,
          icon: <CalendarRange className="h-4 w-4" />,
        },
        {
          label: 'Periode Aktif',
          value: activeYear ? activeYear.name : 'Tidak ada',
          tone: activeYear ? 'mint' : 'amber',
          icon: <CalendarCheck2 className="h-4 w-4" />,
        },
        {
          label: 'Siap Diaktifkan',
          value: validPeriods.length,
          sublabel: 'Berjalan / akan datang',
          tone: 'plum',
          icon: <Check className="h-4 w-4" />,
        },
      ]}
    >

      {!activeYear && (
        <div className="rounded-2xl border border-[var(--accent-amber)]/35 bg-[var(--accent-amber-soft)] px-4 py-3 flex items-start gap-2.5 text-xs text-[var(--text-primary)]">
          <AlertTriangle className="h-4 w-4 text-[var(--accent-amber)] shrink-0 mt-0.5" />
          <p className="leading-relaxed">
            Saat ini <strong>tidak ada periode aktif</strong>. Aktivitas baru tetap bisa dicatat tanpa pengelompokan periode. Aktifkan salah satu periode yang masih berlaku (selesai hari ini atau di masa mendatang) untuk memaksimalkan pelaporan.
          </p>
        </div>
      )}

      {isAdmin && (
        <div ref={formCardRef} className="bento-card p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-bold text-[var(--text-primary)]">
                Buat Periode Baru
              </h2>
              <p className="text-[11px] text-[var(--text-muted)]">
                Nama periode harus unik. Rentang tanggal boleh sama dengan periode lain.
              </p>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end">
            <div className={warningField === 'name' ? 'warning-highlight rounded-2xl p-1 -m-1' : ''}>
              <Field label="Nama Periode (mis. 2027/2028)">
                <input
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    if (warningField === 'name') setWarningField(null);
                  }}
                  placeholder="Contoh: 2027/2028"
                  className="input-pill"
                />
              </Field>
            </div>
            <div className={warningField === 'startDate' ? 'warning-highlight rounded-2xl p-1 -m-1' : ''}>
              <Field label="Tanggal Mulai">
                <input
                  type="date"
                  value={start}
                  onChange={(e) => {
                    setStart(e.target.value);
                    if (warningField === 'startDate') setWarningField(null);
                  }}
                  className="input-pill font-mono"
                />
              </Field>
            </div>
            <div className={warningField === 'endDate' ? 'warning-highlight rounded-2xl p-1 -m-1' : ''}>
              <Field label="Tanggal Selesai">
                <input
                  type="date"
                  value={end}
                  onChange={(e) => {
                    setEnd(e.target.value);
                    if (warningField === 'endDate') setWarningField(null);
                  }}
                  className="input-pill font-mono"
                />
              </Field>
            </div>
            <MagneticButton type="button" onClick={handleAddPeriod} className="w-full sm:w-auto">
              <Plus className="h-4 w-4" /> Tambah
            </MagneticButton>
          </div>
        </div>
      )}

      <div
        ref={periodListRef}
        id="daftar-periode-tahun-ajaran"
        className={`bento-card overflow-hidden transition-all ${
          highlightList ? 'warning-highlight' : ''
        }`}
      >
        <div className="px-5 py-3.5 border-b border-[var(--border)] flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-sm sm:text-base font-bold text-[var(--text-primary)]">
            Data Nama Periode
          </h2>
          <span className="text-[11px] text-[var(--text-muted)]">
            Hanya 1 periode yang boleh aktif dalam satu waktu
          </span>
        </div>
        <div className="divide-y divide-[var(--border)]">
          {state.academicYears.length === 0 ? (
            <div className="p-8 text-center text-xs text-[var(--text-muted)]">
              Belum ada nama periode yang dibuat.
            </div>
          ) : (
            state.academicYears.map((ay) => {
              const canActivate = canActivateAcademicYear(ay.endDate, todayISO);
              const isPast = !canActivate;
              const isFuture = ay.startDate > todayISO;
              return (
                <div
                  key={ay.id}
                  className="p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-display font-bold text-[var(--text-primary)]">
                        {ay.name}
                      </span>
                      {ay.isActive && (
                        <span className="rounded-full bg-[var(--accent-mint-soft)] px-2 py-0.5 text-[10px] font-bold text-[var(--accent-mint)]">
                          Aktif
                        </span>
                      )}
                      {isPast && (
                        <span className="rounded-full bg-[var(--surface-muted)] px-2 py-0.5 text-[10px] font-semibold text-[var(--text-muted)]">
                          Masa Berakhir
                        </span>
                      )}
                      {!ay.isActive && !isPast && isFuture && (
                        <span className="rounded-full bg-[var(--accent-plum-soft)] px-2 py-0.5 text-[10px] font-semibold text-[var(--accent-plum)]">
                          Akan Datang
                        </span>
                      )}
                      {!ay.isActive && !isPast && !isFuture && (
                        <span className="rounded-full bg-[var(--accent-amber-soft)] px-2 py-0.5 text-[10px] font-semibold text-[var(--accent-amber)]">
                          Berjalan
                        </span>
                      )}
                    </div>
                    <div className="font-mono text-xs text-[var(--text-muted)] mt-0.5">
                      {ay.startDate} s.d. {ay.endDate}
                    </div>
                  </div>
                  {ay.isActive ? (
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--accent-mint)]">
                        <Check className="h-4 w-4" /> Sedang Aktif
                      </span>
                      {isAdmin && (
                        <MagneticButton
                          size="sm"
                          variant="ghost"
                          onClick={() => setConfirmDeactivateOpen(true)}
                        >
                          Nonaktifkan
                        </MagneticButton>
                      )}
                    </div>
                  ) : isAdmin ? (
                    <MagneticButton
                      size="sm"
                      variant={canActivate ? 'primary' : 'ghost'}
                      onClick={() => {
                        if (!canActivate) {
                          notify(
                            `Periode "${ay.name}" sudah lewat (${ay.endDate}). Hanya periode hari ini atau yang akan datang yang boleh diaktifkan.`,
                            'error'
                          );
                          return;
                        }
                        setConfirmActivateId(ay.id);
                      }}
                    >
                      {canActivate ? (activeYear ? 'Alihkan ke Ini' : 'Aktifkan') : 'Sudah Berakhir'}
                    </MagneticButton>
                  ) : (
                    <span className="text-xs text-[var(--text-muted)]">
                      {isPast ? 'Arsip' : 'Nonaktif'}
                    </span>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Modal Konfirmasi Aktifkan / Alihkan Periode */}
      <BottomSheet
        open={Boolean(targetActivateYear)}
        onClose={() => setConfirmActivateId(null)}
        title={activeYear ? 'Konfirmasi Alihkan Periode Aktif' : 'Konfirmasi Aktifkan Periode'}
        subtitle={
          targetActivateYear
            ? `${targetActivateYear.name} (${targetActivateYear.startDate} s.d. ${targetActivateYear.endDate})`
            : ''
        }
        maxWidthClass="max-w-lg"
      >
        {targetActivateYear && (
          <div className="space-y-4 text-sm">
            <div className="rounded-2xl border border-[var(--accent-amber)]/35 bg-[var(--accent-amber-soft)] p-4 flex items-start gap-3 text-xs leading-relaxed text-[var(--text-primary)]">
              <AlertTriangle className="h-5 w-5 text-[var(--accent-amber)] shrink-0 mt-0.5" />
              <div className="space-y-2">
                {activeYear ? (
                  <p>
                    Anda akan mengalihkan periode aktif dari <strong>{activeYear.name}</strong> ke{' '}
                    <strong>{targetActivateYear.name}</strong> meskipun masa periode sebelumnya belum berakhir.
                  </p>
                ) : (
                  <p>
                    Anda akan mengaktifkan periode <strong>{targetActivateYear.name}</strong>.
                  </p>
                )}
                <p>
                  Seluruh aktivitas baru (tagihan, pembayaran, dan pelaporan) akan dikategorikan ke dalam periode{' '}
                  <strong>{targetActivateYear.name}</strong>.
                </p>
                <p className="text-[var(--text-secondary)]">
                  Aktivitas dan riwayat transaksi yang sudah terdata sebelumnya <strong>tidak akan berubah</strong> dan tetap tersimpan pada periodenya masing-masing.
                </p>
              </div>
            </div>
            <div className="flex flex-col-reverse sm:flex-row justify-end gap-2">
              <MagneticButton variant="ghost" onClick={() => setConfirmActivateId(null)}>
                Batal
              </MagneticButton>
              <MagneticButton variant="mint" onClick={handleConfirmActivate}>
                <Check className="h-4 w-4" />
                {activeYear ? 'Ya, Alihkan Periode' : 'Ya, Aktifkan Periode'}
              </MagneticButton>
            </div>
          </div>
        )}
      </BottomSheet>

      {/* Modal Konfirmasi Nonaktifkan Tahun Ajaran (Mode Opsional OFF) */}
      <BottomSheet
        open={confirmDeactivateOpen && Boolean(activeYear)}
        onClose={() => setConfirmDeactivateOpen(false)}
        title="Nonaktifkan Tahun Ajaran?"
        subtitle={activeYear ? `Periode aktif saat ini: ${activeYear.name}` : ''}
        maxWidthClass="max-w-lg"
      >
        <div className="space-y-4 text-sm">
          <div className="rounded-2xl border border-[var(--border-strong)] bg-[var(--surface-muted)] p-4 text-xs leading-relaxed text-[var(--text-secondary)] space-y-2">
            <p>
              Karena Tahun Ajaran bersifat <strong>opsional</strong>, menonaktifkan periode tidak akan menghapus data atau mengubah riwayat aktivitas yang sudah tercatat.
            </p>
            <p>
              Aktivitas baru setelah ini akan disimpan <strong>tanpa periode aktif</strong> hingga Anda mengaktifkan kembali salah satu periode yang berlaku.
            </p>
          </div>
          <div className="flex flex-col-reverse sm:flex-row justify-end gap-2">
            <MagneticButton variant="ghost" onClick={() => setConfirmDeactivateOpen(false)}>
              Batal
            </MagneticButton>
            <MagneticButton variant="primary" onClick={handleConfirmDeactivate}>
              Ya, Nonaktifkan
            </MagneticButton>
          </div>
        </div>
      </BottomSheet>
    </AppPageShell>
  );
};

/* Helpers lokal yang dipakai ulang modul lain */
export const InfoRow: React.FC<{label: string; value: string; mono?: boolean}> = ({label, value, mono}) => (
  <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-2">
    <div className="text-[11px] text-[var(--text-muted)]">{label}</div>
    <div className={`mt-0.5 text-xs font-medium text-[var(--text-primary)] ${mono ? 'font-mono' : ''}`}>
      {value}
    </div>
  </div>
);

export const Field: React.FC<{label: string; children: React.ReactNode}> = ({label, children}) => (
  <label className="block space-y-1">
    <span className="block text-xs font-medium text-[var(--text-secondary)]">{label}</span>
    {children}
  </label>
);
