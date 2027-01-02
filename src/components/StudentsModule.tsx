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
  getBillRemaining,
  isBillOverdue,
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
import {FloatingActionButton} from './ReusableFab';
import {RowDetailModal, type RowDetailData} from './RowDetailModal';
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
import {AppPageShell, CompactFilterSelect, PageFilterBar, SubmenuDropdownBar} from './PageShell';
import {QrScanIconButton, useQrScanner} from './QrScannerModal';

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
  onPrintCard?: (studentId: string) => void;
  focusPeriodList?: boolean;
  onConsumeFocusPeriodList?: () => void;
  openStudentId?: string | null;
  onConsumeOpenStudent?: () => void;
}

const DesktopSantriQrButton: React.FC<{onFound: (nis: string) => void}> = ({onFound}) => {
  const {openScanner} = useQrScanner();
  return (
    <QrScanIconButton
      title="Scan QR Kartu Santri"
      onClick={() =>
        openScanner({
          title: 'Scan QR Cari Santri',
          subtitle: 'Scan kartu/stiker untuk langsung menemukan data santri.',
          onDetected: (student) => onFound(student.nis),
        })
      }
      className="absolute right-2 top-1/2 -translate-y-1/2"
    />
  );
};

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
  onPrintCard,
  openStudentId,
  onConsumeOpenStudent,
}) => {
  const {notify} = useActionFeedback();
  const isAdmin = user.role === 'admin';
  const todayWIB = useMemo(() => getTodayWIBISO(), []);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'aktif' | 'arsip'>('all');
  const [selected, setSelected] = useState<Student | null>(null);

  useEffect(() => {
    if (!openStudentId) return;
    const hit = state.students.find((s) => s.id === openStudentId);
    if (hit) {
      setSearch(hit.nis);
      setStatusFilter('all');
      setSelected(hit);
    }
    onConsumeOpenStudent?.();
  }, [openStudentId, state.students, onConsumeOpenStudent]);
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
        !isAdmin ? (
          <span className="inline-flex items-center gap-1.5 text-xs text-[var(--text-muted)]">
            <Eye className="h-3.5 w-3.5" /> Mode Lihat Saja
          </span>
        ) : undefined
      }
      mobileAction={
        !isAdmin ? (
          <span className="inline-flex items-center gap-1 text-[11px] text-white/85 whitespace-nowrap px-1.5">
            <Eye className="h-3.5 w-3.5" />
          </span>
        ) : undefined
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
        <div className="layer-filter rounded-2xl p-2.5 flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative flex-1 max-w-md">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--text-muted)]" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari nama, NIS, NIK, kelas, atau kamar..."
              className="w-full rounded-full border border-[var(--border)] bg-[var(--surface-muted)] py-2.5 pl-10 pr-11 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-primary)]"
            />
            <DesktopSantriQrButton onFound={(nis) => setSearch(nis)} />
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
          <div className="app-table-wrap">
            <table className="app-table">
            <thead>
              <tr>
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
        onPrintCard={isAdmin ? onPrintCard : undefined}
        onEditProfile={isAdmin ? openEditForm : undefined}
      />

      {/* Bottom Sheet Form Tambah / Edit Santri (HANYA ADMIN) */}
      <BottomSheet
        open={formOpen && isAdmin}
        onClose={() => setFormOpen(false)}
        title={editing ? 'Edit Data Santri' : 'Tambah Santri Baru'}
        subtitle="Format NIS otomatis: 3 huruf kode lembaga + YYMM + 4 digit urut"
        isDirty={Boolean(
          !editing
            ? formName.trim() || formNik.trim() || formAddress.trim() || formGuardian.trim() || formPhone.trim()
            : formName.trim() !== editing.fullName ||
              formNik.trim() !== editing.nik ||
              formAddress.trim() !== editing.address ||
              formGuardian.trim() !== editing.guardianName ||
              formPhone.trim() !== editing.guardianPhone
        )}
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

      {isAdmin && (
        <FloatingActionButton
          ariaLabel="Tambah Santri Baru"
          onSingleClick={openAddForm}
        />
      )}
    </AppPageShell>
  );
};

/* ==========================================================================
   HALAMAN KELAS & KAMAR (+ Utilitas Kenaikan Kelas Massal)
   ========================================================================== */
type KelasKamarTab = 'daftar' | 'kenaikan';
type KelasKamarFilter = 'all' | 'kelas' | 'kamar' | 'aktif' | 'arsip';

interface KelasKamarRow {
  id: string;
  kind: 'kelas' | 'kamar';
  name: string;
  code: string;
  isActive: boolean;
  totalStudents: number;
  activeStudents: number;
  archivedStudents: number;
  unpaidAmount: number;
  overdueAmount: number;
  paidAmount: number;
  billCount: number;
}

export const KelasKamarPage: React.FC<ModuleProps> = ({state, user, onUpdate}) => {
  const {notify} = useActionFeedback();
  const isAdmin = user.role === 'admin';
  const [tab, setTab] = useState<KelasKamarTab>('daftar');
  const [search, setSearch] = useState('');
  const [listFilter, setListFilter] = useState<KelasKamarFilter>('all');
  const [fabOpen, setFabOpen] = useState(false);
  const [addModalKind, setAddModalKind] = useState<'kelas' | 'kamar' | null>(null);
  const [newName, setNewName] = useState('');
  const [newCode, setNewCode] = useState('');
  const [formError, setFormError] = useState('');
  const [detailTarget, setDetailTarget] = useState<KelasKamarRow | null>(null);

  const activeClasses = useMemo(() => state.classes.filter((c) => c.isActive), [state.classes]);
  const [fromCls, setFromCls] = useState(activeClasses[0]?.id ?? '');
  const [toCls, setToCls] = useState(activeClasses[1]?.id ?? activeClasses[0]?.id ?? '');
  const [excludedPromoteIds, setExcludedPromoteIds] = useState<string[]>([]);

  useEffect(() => {
    setExcludedPromoteIds([]);
  }, [fromCls]);

  useEffect(() => {
    if ((!fromCls || !activeClasses.some((c) => c.id === fromCls)) && activeClasses[0]) {
      setFromCls(activeClasses[0].id);
    }
    if ((!toCls || !activeClasses.some((c) => c.id === toCls)) && activeClasses.length > 0) {
      setToCls((activeClasses[1] ?? activeClasses[0]).id);
    }
  }, [activeClasses, fromCls, toCls]);

  // Hitung metrik lengkap per kelas & kamar
  const allRows = useMemo<KelasKamarRow[]>(() => {
    const buildRow = (kind: 'kelas' | 'kamar', item: {id: string; name: string; code: string; isActive: boolean}): KelasKamarRow => {
      const members = state.students.filter((s) => (kind === 'kelas' ? s.classId === item.id : s.roomId === item.id));
      const memberIds = new Set(members.map((s) => s.id));
      const memberBills = state.bills.filter((b) => b.status !== 'batal' && memberIds.has(b.studentId));
      const unpaidAmount = memberBills.reduce((sum, b) => sum + getBillRemaining(b), 0);
      const overdueAmount = memberBills
        .filter((b) => isBillOverdue(b))
        .reduce((sum, b) => sum + getBillRemaining(b), 0);
      const paidAmount = memberBills.reduce((sum, b) => sum + b.paidAmount, 0);
      return {
        id: item.id,
        kind,
        name: item.name,
        code: item.code,
        isActive: item.isActive,
        totalStudents: members.length,
        activeStudents: members.filter((s) => s.status === 'aktif').length,
        archivedStudents: members.filter((s) => s.status !== 'aktif').length,
        unpaidAmount,
        overdueAmount,
        paidAmount,
        billCount: memberBills.length,
      };
    };

    return [
      ...state.classes.map((c) => buildRow('kelas', c)),
      ...state.rooms.map((r) => buildRow('kamar', r)),
    ];
  }, [state.classes, state.rooms, state.students, state.bills]);

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allRows.filter((row) => {
      if (listFilter === 'kelas' && row.kind !== 'kelas') return false;
      if (listFilter === 'kamar' && row.kind !== 'kamar') return false;
      if (listFilter === 'aktif' && !row.isActive) return false;
      if (listFilter === 'arsip' && row.isActive) return false;
      if (!q) return true;
      return (
        row.name.toLowerCase().includes(q) ||
        row.code.toLowerCase().includes(q) ||
        row.kind.includes(q)
      );
    });
  }, [allRows, listFilter, search]);

  // Kartu KPI atas otomatis mengikuti filter aktif
  const summaryStats = useMemo(() => {
    const memberIds = new Set<string>();
    const activeMemberIds = new Set<string>();
    for (const row of filteredRows) {
      for (const s of state.students) {
        const match = row.kind === 'kelas' ? s.classId === row.id : s.roomId === row.id;
        if (match) {
          memberIds.add(s.id);
          if (s.status === 'aktif') activeMemberIds.add(s.id);
        }
      }
    }
    const matchingBills = state.bills.filter((b) => b.status !== 'batal' && memberIds.has(b.studentId));
    const unpaidTotal = matchingBills.reduce((s, b) => s + getBillRemaining(b), 0);
    const overdueTotal = matchingBills
      .filter((b) => isBillOverdue(b))
      .reduce((s, b) => s + getBillRemaining(b), 0);

    return {
      itemCount: filteredRows.length,
      activeStudents: activeMemberIds.size,
      unpaidTotal,
      overdueTotal,
    };
  }, [filteredRows, state.students, state.bills]);

  const openAddModal = (kind: 'kelas' | 'kamar') => {
    setFormError('');
    setNewName('');
    setNewCode('');
    setAddModalKind(kind);
  };

  const handleSaveGroup = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin || !addModalKind) return;
    const trimmed = newName.trim();
    if (!trimmed) {
      setFormError(`Nama ${addModalKind} wajib diisi.`);
      return;
    }
    const targetList = addModalKind === 'kelas' ? state.classes : state.rooms;
    if (targetList.some((x) => x.name.trim().toLowerCase() === trimmed.toLowerCase())) {
      setFormError(`Nama ${addModalKind} "${trimmed}" sudah ada. Gunakan nama lain.`);
      return;
    }
    const code = (newCode.trim() || trimmed.slice(0, 3)).toUpperCase().slice(0, 8);
    if (addModalKind === 'kelas') {
      onUpdate(
        (prev) => ({
          ...prev,
          classes: [...prev.classes, {id: makeId('cls'), name: trimmed, code, isActive: true}],
        }),
        `Kelas "${trimmed}" berhasil ditambahkan.`
      );
    } else {
      onUpdate(
        (prev) => ({
          ...prev,
          rooms: [...prev.rooms, {id: makeId('rm'), name: trimmed, code, isActive: true}],
        }),
        `Kamar "${trimmed}" berhasil ditambahkan.`
      );
    }
    setAddModalKind(null);
    setNewName('');
    setNewCode('');
    setFormError('');
  };

  const toggleItemActive = (row: KelasKamarRow, nextActive: boolean) => {
    if (!isAdmin) return;
    if (row.kind === 'kelas') {
      onUpdate(
        (prev) => ({
          ...prev,
          classes: prev.classes.map((c) => (c.id === row.id ? {...c, isActive: nextActive} : c)),
          auditLogs: [
            {
              id: makeId('au'),
              actorName: user.fullName,
              actorRole: user.role,
              action: nextActive ? 'PULIHKAN_KELAS' : 'ARSIP_KELAS',
              entityTable: 'classes',
              summary: nextActive
                ? `Memulihkan kelas "${row.name}" ke pilihan formulir santri baru`
                : `Mengarsipkan kelas "${row.name}" (${row.totalStudents} data santri tetap aman)`,
              createdAt: new Date().toISOString(),
            },
            ...prev.auditLogs,
          ],
        }),
        nextActive
          ? `Kelas "${row.name}" berhasil dipulihkan.`
          : `Kelas "${row.name}" dipindahkan ke Arsip.`
      );
    } else {
      onUpdate(
        (prev) => ({
          ...prev,
          rooms: prev.rooms.map((r) => (r.id === row.id ? {...r, isActive: nextActive} : r)),
          auditLogs: [
            {
              id: makeId('au'),
              actorName: user.fullName,
              actorRole: user.role,
              action: nextActive ? 'PULIHKAN_KAMAR' : 'ARSIP_KAMAR',
              entityTable: 'rooms',
              summary: nextActive
                ? `Memulihkan kamar "${row.name}" ke pilihan formulir santri baru`
                : `Mengarsipkan kamar "${row.name}" (${row.totalStudents} data santri tetap aman)`,
              createdAt: new Date().toISOString(),
            },
            ...prev.auditLogs,
          ],
        }),
        nextActive
          ? `Kamar "${row.name}" berhasil dipulihkan.`
          : `Kamar "${row.name}" dipindahkan ke Arsip.`
      );
    }
    setDetailTarget(null);
  };

  const promoteCandidates = useMemo(
    () =>
      state.students
        .filter((s) => s.status === 'aktif' && s.classId === fromCls)
        .sort((a, b) => a.fullName.localeCompare(b.fullName, 'id')),
    [state.students, fromCls]
  );

  const selectedPromoteIds = useMemo(
    () => new Set(promoteCandidates.filter((s) => !excludedPromoteIds.includes(s.id)).map((s) => s.id)),
    [promoteCandidates, excludedPromoteIds]
  );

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
    const movingCount = selectedPromoteIds.size;
    if (movingCount === 0) {
      notify('Tidak ada santri terpilih untuk dipindahkan ke kelas tujuan.', 'info');
      return;
    }
    const idsToMove = new Set(selectedPromoteIds);
    const skippedCount = promoteCandidates.length - movingCount;
    onUpdate((prev) => {
      return {
        ...prev,
        students: prev.students.map((s) =>
          idsToMove.has(s.id) ? {...s, classId: toCls} : s
        ),
        auditLogs: [
          {
            id: makeId('au'),
            actorName: user.fullName,
            actorRole: user.role,
            action: 'KENAIKAN_KELAS_MASSAL',
            entityTable: 'students',
            summary: `Memindahkan ${movingCount} santri aktif ke kelas tujuan${
              skippedCount > 0 ? ` (${skippedCount} santri dikecualikan / tinggal kelas)` : ''
            } — tagihan lama tetap pada sasaran awal.`,
            createdAt: new Date().toISOString(),
          },
          ...prev.auditLogs,
        ],
      };
    }, `Kenaikan kelas selesai: ${movingCount} santri dipindahkan.`);
    setExcludedPromoteIds([]);
  };

  const activeRowCount = allRows.filter((r) => r.isActive).length;
  const archivedRowCount = allRows.filter((r) => !r.isActive).length;

  return (
    <AppPageShell
      icon={<Layers className="h-6 w-6" />}
      title="Kelas dan Kamar"
      description="Atur daftar kelas dan asrama beserta ringkasan santri, tagihan belum lunas, dan tunggakan. Mengarsipkan item tidak mengubah data santri maupun tagihan lama."
      stats={[
        {
          label: listFilter === 'kelas' ? 'Jumlah Kelas' : listFilter === 'kamar' ? 'Jumlah Kamar' : 'Kelas & Kamar',
          value: summaryStats.itemCount,
          sublabel: `${activeRowCount} aktif · ${archivedRowCount} arsip`,
          icon: <Layers className="h-4 w-4" />,
        },
        {
          label: 'Santri Aktif',
          value: summaryStats.activeStudents,
          tone: 'mint',
          icon: <UserCheck className="h-4 w-4" />,
        },
        {
          label: 'Tagihan Belum Lunas',
          value: formatIDR(summaryStats.unpaidTotal),
          tone: 'amber',
          icon: <Receipt className="h-4 w-4" />,
        },
        {
          label: 'Tunggakan',
          value: formatIDR(summaryStats.overdueTotal),
          tone: summaryStats.overdueTotal > 0 ? 'coral' : 'mint',
          icon: <AlertTriangle className="h-4 w-4" />,
        },
      ]}
      contentKey={tab}
      mobileSubmenu={
        <SubmenuDropdownBar
          ariaLabel="Navigasi kelas dan kamar"
          value={tab}
          onChange={setTab}
          options={[
            {
              id: 'daftar',
              label: 'Daftar Kelas & Kamar',
              description: 'Kelola seluruh kelas dan asrama',
              icon: <Layers className="h-4 w-4" />,
              badge: allRows.length,
            },
            {
              id: 'kenaikan',
              label: 'Kenaikan Kelas Massal',
              description: 'Pindahkan santri antar kelas sekaligus',
              icon: <GraduationCap className="h-4 w-4" />,
            },
          ]}
        />
      }
      desktopSubmenu={
        <SegmentedControl
          ariaLabel="Navigasi kelas dan kamar"
          value={tab}
          onChange={setTab}
          options={[
            {id: 'daftar', label: 'Daftar Kelas & Kamar', icon: <Layers className="h-3.5 w-3.5" />, badge: allRows.length},
            {id: 'kenaikan', label: 'Kenaikan Kelas Massal', icon: <GraduationCap className="h-3.5 w-3.5" />},
          ]}
        />
      }
      mobileFilterBar={
        tab === 'daftar' ? (
          <PageFilterBar
            searchValue={search}
            onSearchChange={setSearch}
            searchPlaceholder="Cari nama kelas atau kamar..."
            showReset={Boolean(search.trim() || listFilter !== 'all')}
            onReset={() => {
              setSearch('');
              setListFilter('all');
            }}
          >
            <CompactFilterSelect
              ariaLabel="Filter daftar kelas dan kamar"
              value={listFilter}
              onChange={setListFilter}
              options={[
                {id: 'all', label: `Semua (${allRows.length})`},
                {id: 'kelas', label: `Kelas (${state.classes.length})`},
                {id: 'kamar', label: `Kamar (${state.rooms.length})`},
                {id: 'aktif', label: `Aktif (${activeRowCount})`},
                {id: 'arsip', label: `Arsip (${archivedRowCount})`},
              ]}
            />
          </PageFilterBar>
        ) : undefined
      }
      desktopFilterBar={
        tab === 'daftar' ? (
          <div className="layer-filter rounded-2xl p-2.5 flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative flex-1 max-w-md">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--text-muted)]" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari nama kelas, kamar, atau kode..."
                className="w-full rounded-full border border-[var(--border)] bg-[var(--surface-muted)] py-2.5 pl-10 pr-4 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-primary)]"
              />
            </div>
            <SegmentedControl
              ariaLabel="Filter daftar kelas dan kamar"
              size="sm"
              value={listFilter}
              onChange={setListFilter}
              options={[
                {id: 'all', label: 'Semua', badge: allRows.length},
                {id: 'kelas', label: 'Kelas', badge: state.classes.length},
                {id: 'kamar', label: 'Kamar', badge: state.rooms.length},
                {id: 'aktif', label: 'Aktif', badge: activeRowCount},
                {id: 'arsip', label: 'Arsip', badge: archivedRowCount},
              ]}
            />
          </div>
        ) : undefined
      }
    >
      {tab === 'daftar' ? (
        <SmoothHeight>
          <div key={listFilter} className="space-y-2 md:bento-card md:space-y-0 md:divide-y md:divide-[var(--border)] md:overflow-hidden content-swap-enter">
            {filteredRows.length === 0 ? (
              <div className="bento-card md:border-0 md:shadow-none md:bg-transparent p-10 text-center text-xs text-[var(--text-muted)]">
                Tidak ada data kelas atau kamar yang sesuai filter.
              </div>
            ) : (
              filteredRows.map((row) => (
                <button
                  key={`${row.kind}-${row.id}`}
                  type="button"
                  onClick={() => setDetailTarget(row)}
                  className="w-full text-left rounded-2xl border border-[var(--border)] bg-[var(--surface)]/95 px-3.5 py-3 md:rounded-none md:border-0 md:bg-transparent md:px-5 md:py-3.5 flex items-center justify-between gap-3 interactive-row cursor-pointer"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border ${
                        !row.isActive
                          ? 'bg-[var(--surface-muted)] text-[var(--text-muted)] border-[var(--border)]'
                          : row.kind === 'kelas'
                          ? 'bg-[var(--accent-plum-soft)] text-[var(--accent-plum)] border-[var(--accent-plum)]/20'
                          : 'bg-[var(--accent-mint-soft)] text-[var(--accent-mint)] border-[var(--accent-mint)]/20'
                      }`}
                    >
                      {row.kind === 'kelas' ? <Layers className="h-4 w-4" /> : <BedDouble className="h-4 w-4" />}
                    </span>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className={`text-sm font-bold truncate ${row.isActive ? 'text-[var(--text-primary)]' : 'text-[var(--text-muted)] line-through'}`}>
                          {row.name}
                        </span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                            row.kind === 'kelas'
                              ? 'bg-[var(--accent-plum-soft)] text-[var(--accent-plum)]'
                              : 'bg-[var(--accent-mint-soft)] text-[var(--accent-mint)]'
                          }`}
                        >
                          {row.kind}
                        </span>
                        {!row.isActive && (
                          <span className="rounded-full bg-[var(--accent-amber-soft)] px-2 py-0.5 text-[10px] font-bold text-[var(--accent-amber)]">
                            Arsip
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-[var(--text-muted)] font-mono mt-0.5">
                        {row.activeStudents} santri aktif
                      </div>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="font-mono text-xs sm:text-sm font-bold tabular-nums text-[var(--text-primary)]">
                      {formatIDR(row.unpaidAmount)}
                    </div>
                    <div className={`text-[10px] font-medium ${row.overdueAmount > 0 ? 'text-[var(--accent-danger)]' : 'text-[var(--text-muted)]'}`}>
                      {row.overdueAmount > 0 ? `Tunggakan ${formatIDR(row.overdueAmount)}` : 'Belum lunas'}
                    </div>
                  </div>
                </button>
              ))
            )}
          </div>
        </SmoothHeight>
      ) : (
        <div className="bento-card p-5 space-y-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--accent-plum-soft)] text-[var(--accent-plum)]">
              <GraduationCap className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-display text-base font-bold text-[var(--text-primary)]">Kenaikan Kelas Massal</h2>
              <p className="text-xs text-[var(--text-muted)]">
                Memindahkan seluruh santri aktif dari satu kelas ke kelas tujuan tanpa mengubah histori tagihan yang sudah terbit.
              </p>
            </div>
          </div>
          {isAdmin ? (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                <Field label="Kelas Asal">
                  <select value={fromCls} onChange={(e) => setFromCls(e.target.value)} className="input-pill">
                    {activeClasses.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({state.students.filter((s) => s.classId === c.id && s.status === 'aktif').length} santri)
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Kelas Tujuan">
                  <select value={toCls} onChange={(e) => setToCls(e.target.value)} className="input-pill">
                    {activeClasses.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </Field>
                <MagneticButton
                  variant="primary"
                  disabled={activeClasses.length < 2 || fromCls === toCls || selectedPromoteIds.size === 0}
                  onClick={promoteClass}
                  className="justify-center h-[42px]"
                >
                  <GraduationCap className="h-4 w-4" /> Naikkan ({selectedPromoteIds.size} Santri)
                </MagneticButton>
              </div>

              <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface-muted)]/50 p-3.5 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-[var(--text-primary)]">
                    Pratinjau Santri yang Akan Naik ({selectedPromoteIds.size}/{promoteCandidates.length})
                  </span>
                  {promoteCandidates.length > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        setExcludedPromoteIds((prev) =>
                          prev.length > 0 ? [] : promoteCandidates.map((s) => s.id)
                        )
                      }
                      className="text-[11px] font-semibold text-[var(--accent-primary)] hover:underline cursor-pointer"
                    >
                      {excludedPromoteIds.length > 0 ? 'Centang semua' : 'Lepas semua'}
                    </button>
                  )}
                </div>
                {promoteCandidates.length === 0 ? (
                  <p className="text-[11px] text-[var(--text-muted)]">
                    Tidak ada santri aktif pada kelas asal ini.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-60 overflow-y-auto pr-0.5">
                    {promoteCandidates.map((s) => {
                      const checked = selectedPromoteIds.has(s.id);
                      return (
                        <label
                          key={s.id}
                          className={`flex items-center gap-2.5 rounded-xl border px-3 py-2 text-xs cursor-pointer transition-colors ${
                            checked
                              ? 'border-[var(--accent-primary)]/45 bg-[var(--accent-primary-soft)]/50 text-[var(--text-primary)]'
                              : 'border-[var(--border)] bg-[var(--surface-solid)] text-[var(--text-muted)] opacity-75'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() =>
                              setExcludedPromoteIds((prev) =>
                                prev.includes(s.id) ? prev.filter((id) => id !== s.id) : [...prev, s.id]
                              )
                            }
                            className="h-4 w-4 accent-[var(--accent-primary)] rounded cursor-pointer shrink-0"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="font-semibold truncate">{s.fullName}</div>
                            <div className="font-mono text-[10px] text-[var(--text-muted)] truncate">
                              {s.nis} {!checked ? '· Tinggal kelas' : ''}
                            </div>
                          </div>
                        </label>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="rounded-xl bg-[var(--surface-muted)] p-4 text-xs text-[var(--text-muted)] flex items-center gap-2">
              <Lock className="h-4 w-4 shrink-0" /> Hanya Admin yang dapat memproses kenaikan kelas massal.
            </div>
          )}
        </div>
      )}

      {/* Detail Lengkap Kelas / Kamar */}
      <RowDetailModal
        detail={
          detailTarget
            ? {
                title: `${detailTarget.kind === 'kelas' ? 'Kelas' : 'Kamar'} · ${detailTarget.name}`,
                subtitle: `Kode ${detailTarget.code}`,
                badge: detailTarget.isActive ? 'Aktif' : 'Arsip',
                badgeTone: detailTarget.isActive ? 'mint' : 'amber',
                highlightLabel: 'Tagihan Belum Lunas',
                highlightValue: formatIDR(detailTarget.unpaidAmount),
                highlightTone: detailTarget.overdueAmount > 0 ? 'danger' : 'amber',
                fields: [
                  {label: 'Jenis', value: detailTarget.kind === 'kelas' ? 'Kelas' : 'Kamar Asrama'},
                  {label: 'Kode', value: detailTarget.code, mono: true},
                  {label: 'Santri Aktif', value: `${detailTarget.activeStudents} santri`, mono: true, tone: 'mint'},
                  {label: 'Santri Arsip / Lulus', value: `${detailTarget.archivedStudents} santri`, mono: true},
                  {label: 'Total Santri Terdata', value: `${detailTarget.totalStudents} santri`, mono: true},
                  {label: 'Jumlah Baris Tagihan', value: `${detailTarget.billCount} tagihan`, mono: true},
                  {label: 'Sudah Terbayar', value: formatIDR(detailTarget.paidAmount), mono: true, tone: 'mint'},
                  {label: 'Total Tunggakan', value: formatIDR(detailTarget.overdueAmount), mono: true, tone: detailTarget.overdueAmount > 0 ? 'danger' : 'mint'},
                ],
                footer: isAdmin ? (
                  detailTarget.isActive ? (
                    <MagneticButton
                      size="sm"
                      variant="ghost"
                      onClick={() => toggleItemActive(detailTarget, false)}
                    >
                      <Archive className="h-4 w-4" /> Arsipkan {detailTarget.kind === 'kelas' ? 'Kelas' : 'Kamar'}
                    </MagneticButton>
                  ) : (
                    <MagneticButton
                      size="sm"
                      variant="mint"
                      onClick={() => toggleItemActive(detailTarget, true)}
                    >
                      <RotateCcw className="h-4 w-4" /> Pulihkan {detailTarget.kind === 'kelas' ? 'Kelas' : 'Kamar'}
                    </MagneticButton>
                  )
                ) : undefined,
              }
            : null
        }
        onClose={() => setDetailTarget(null)}
      />

      {/* BottomSheet Formulir Tambah Kelas / Kamar */}
      <BottomSheet
        open={Boolean(addModalKind) && isAdmin}
        onClose={() => setAddModalKind(null)}
        title={addModalKind === 'kelas' ? 'Tambah Kelas Baru' : 'Tambah Kamar Baru'}
        subtitle="Nama harus unik dan langsung tersedia pada formulir pendaftaran santri baru"
        maxWidthClass="max-w-lg"
        isDirty={Boolean(newName.trim() || newCode.trim())}
      >
        <form onSubmit={handleSaveGroup} className="space-y-4 text-sm">
          {formError && (
            <div className="rounded-xl bg-[var(--accent-danger-soft)] px-3.5 py-2.5 text-xs font-medium text-[var(--accent-danger)]">
              {formError}
            </div>
          )}
          <Field label={addModalKind === 'kelas' ? 'Nama Kelas (Wajib)' : 'Nama Kamar (Wajib)'}>
            <input
              value={newName}
              onChange={(e) => {
                setNewName(e.target.value);
                if (formError) setFormError('');
              }}
              placeholder={addModalKind === 'kelas' ? 'Contoh: Kelas VII C' : 'Contoh: Kamar Al-Mulk 2'}
              className="input-pill"
              autoFocus
              required
            />
          </Field>
          <Field label="Kode Singkat (Wajib)">
            <input
              value={newCode}
              onChange={(e) => setNewCode(e.target.value.toUpperCase())}
              maxLength={8}
              placeholder={addModalKind === 'kelas' ? 'Contoh: 7C' : 'Contoh: MLK2'}
              className="input-pill font-mono uppercase"
              required
            />
          </Field>
          <div className="pt-2 flex justify-end gap-2">
            <MagneticButton type="button" variant="ghost" onClick={() => setAddModalKind(null)}>
              Batal
            </MagneticButton>
            <MagneticButton type="submit" variant={addModalKind === 'kamar' ? 'mint' : 'primary'}>
              <Plus className="h-4 w-4" />
              Simpan {addModalKind === 'kelas' ? 'Kelas' : 'Kamar'}
            </MagneticButton>
          </div>
        </form>
      </BottomSheet>

      {/* Floating Action Button (+) dengan 2 pilihan: Tambah Kelas & Tambah Kamar */}
      {isAdmin && (
        <FloatingActionButton
          ariaLabel="Tambah Kelas atau Kamar"
          open={fabOpen}
          onToggle={() => setFabOpen((v) => !v)}
          onClose={() => setFabOpen(false)}
          onSelect={(id) => openAddModal(id === 'kamar' ? 'kamar' : 'kelas')}
          options={[
            {
              id: 'kelas',
              label: 'Tambah Kelas',
              description: 'Buat rombel atau jenjang kelas baru',
              icon: <Layers className="h-4 w-4" />,
              accentClass: 'bg-[var(--accent-plum-soft)] text-[var(--accent-plum)]',
            },
            {
              id: 'kamar',
              label: 'Tambah Kamar',
              description: 'Buat kamar atau asrama santri baru',
              icon: <BedDouble className="h-4 w-4" />,
              accentClass: 'bg-[var(--accent-mint-soft)] text-[var(--accent-mint)]',
            },
          ]}
        />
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
  const [formOpen, setFormOpen] = useState(false);
  const [warningField, setWarningField] = useState<'name' | 'startDate' | 'endDate' | null>(null);
  const [highlightList, setHighlightList] = useState(false);

  // Modal konfirmasi aktifkan / alihkan / nonaktifkan periode
  const [confirmActivateId, setConfirmActivateId] = useState<string | null>(null);
  const [confirmDeactivateOpen, setConfirmDeactivateOpen] = useState(false);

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
    setFormOpen(false);
  };

  const handleToggleMaster = () => {
    if (!isAdmin) return;
    if (activeYear) {
      setConfirmDeactivateOpen(true);
      return;
    }
    if (validPeriods.length === 0) {
      setWarningField('name');
      setFormOpen(true);
      notify(
        'Belum ada periode yang masih berlaku (hari ini atau akan datang). Buat periode baru terlebih dahulu lalu aktifkan.',
        'error'
      );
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
            summary: `Menonaktifkan pengelompokan periode ${prevName || '-'}`,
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
      title="Tahun Ajaran"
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
                ? 'border-[var(--accent-mint)]/60 bg-[var(--accent-mint)]/25 text-white shadow-sm'
                : 'border-white/25 bg-white/12 text-white/85'
            }`}
          >
            <span
              className={`relative inline-flex h-4 w-7 shrink-0 items-center rounded-full transition-colors ${
                activeYear ? 'bg-[var(--accent-mint)]' : 'bg-white/25'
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

      {/* Modal Konfirmasi Nonaktifkan Tahun Ajaran */}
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
              Menonaktifkan periode tidak akan menghapus data atau mengubah riwayat aktivitas yang sudah tercatat.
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

      {/* BottomSheet Buat Periode Baru (C.2) */}
      <BottomSheet
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title="Buat Periode Baru"
        subtitle="Semua kolom wajib diisi. Nama periode harus unik."
        maxWidthClass="max-w-lg"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleAddPeriod();
          }}
          noValidate
          className="space-y-4 text-xs"
        >
          <div className={warningField === 'name' ? 'warning-highlight rounded-2xl p-1 -m-1' : ''}>
            <Field label="Nama Periode *">
              <input
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  if (warningField === 'name') setWarningField(null);
                }}
                placeholder="Contoh: 2027/2028"
                className="input-pill"
                required
              />
            </Field>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className={warningField === 'startDate' ? 'warning-highlight rounded-2xl p-1 -m-1' : ''}>
              <Field label="Tanggal Mulai *">
                <input
                  type="date"
                  value={start}
                  onChange={(e) => {
                    setStart(e.target.value);
                    if (warningField === 'startDate') setWarningField(null);
                  }}
                  className="input-pill font-mono"
                  required
                />
              </Field>
            </div>
            <div className={warningField === 'endDate' ? 'warning-highlight rounded-2xl p-1 -m-1' : ''}>
              <Field label="Tanggal Selesai *">
                <input
                  type="date"
                  value={end}
                  onChange={(e) => {
                    setEnd(e.target.value);
                    if (warningField === 'endDate') setWarningField(null);
                  }}
                  className="input-pill font-mono"
                  required
                />
              </Field>
            </div>
          </div>
          <div className="flex flex-col-reverse sm:flex-row justify-end gap-2 pt-2">
            <MagneticButton type="button" variant="ghost" onClick={() => setFormOpen(false)}>
              Batal
            </MagneticButton>
            <MagneticButton type="submit" variant="primary">
              <Plus className="h-4 w-4" /> Simpan Periode
            </MagneticButton>
          </div>
        </form>
      </BottomSheet>

      {isAdmin && (
        <FloatingActionButton
          ariaLabel="Buat Periode Baru"
          onSingleClick={() => {
            setWarningField(null);
            setFormOpen(true);
          }}
        />
      )}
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
