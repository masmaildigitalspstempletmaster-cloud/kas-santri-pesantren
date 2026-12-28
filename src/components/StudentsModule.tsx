import React, {useEffect, useMemo, useRef, useState} from 'react';
import {
  Archive,
  BedDouble,
  CalendarCheck2,
  CalendarRange,
  Camera,
  Check,
  Edit3,
  Eye,
  GraduationCap,
  Layers,
  Loader2,
  Plus,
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
}

/* ==========================================================================
   HALAMAN DATA SANTRI (Petugas STRICTLY READ-ONLY!) + Detail 4 Tab
   ========================================================================== */
export const SantriPage: React.FC<ModuleProps> = ({state, user, onUpdate, onNavigate, onPayStudent}) => {
  const isAdmin = user.role === 'admin';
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
      setFormError('NIK wajib diisi minimal 8 karakter.');
      return;
    }
    if (!formName.trim()) {
      setFormError('Nama lengkap santri wajib diisi.');
      return;
    }
    const nikDup = state.students.some((s) => s.nik === formNik.trim() && s.id !== editing?.id);
    if (nikDup) {
      setFormError('NIK tersebut sudah terdaftar pada santri lain.');
      return;
    }
    const nisFinal = (formNis.trim() || generateNISPreview(state.settings.institutionCode, state.students)).toUpperCase();
    const nisDup = state.students.some((s) => s.nis === nisFinal && s.id !== editing?.id);
    if (nisDup) {
      setFormError('NIS tersebut sudah digunakan.');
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
      return {
        ...prev,
        students: [newStudent, ...prev.students],
        auditLogs: [
          {
            id: makeId('au'),
            actorName: user.fullName,
            actorRole: user.role,
            action: 'TAMBAH_SANTRI',
            entityTable: 'students',
            summary: `Menambahkan santri baru ${newStudent.fullName} (${newStudent.nis})`,
            createdAt: new Date().toISOString(),
          },
          ...prev.auditLogs,
        ],
      };
    }, editing ? 'Data santri diperbarui.' : 'Santri baru berhasil ditambahkan.');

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
    <div className="space-y-4 lg:space-y-5">
      <PageInfoCard
        icon={<Users className="h-6 w-6" />}
        title="Data Santri"
        description={
          isAdmin
            ? 'Kelola profil santri, format NIS otomatis, arsip, serta pantau 4 tab detail termasuk deposit.'
            : 'Akses baca-saja (read-only) untuk melihat profil, mencari santri, dan memindai QR Code.'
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
      />

      {/* Filter & Pencarian */}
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

      {/* Tabel Interaktif (Klik baris -> BottomSheet Detail 4 Tab) */}
      <div className="bento-card overflow-hidden">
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
          <div className="pt-2 flex justify-end gap-2">
            <MagneticButton type="button" variant="ghost" onClick={() => setFormOpen(false)}>Batal</MagneticButton>
            <MagneticButton type="submit" variant="primary" disabled={photoUploading}>
              {photoUploading ? 'Tunggu Foto...' : 'Simpan Data Santri'}
            </MagneticButton>
          </div>
        </form>
      </BottomSheet>
    </div>
  );
};

/* ==========================================================================
   HALAMAN KELAS & KAMAR (+ Utilitas Kenaikan Kelas Massal Opsional)
   ========================================================================== */
export const KelasKamarPage: React.FC<ModuleProps> = ({state, user, onUpdate}) => {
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
    if (!isAdmin || !newClass.trim()) return;
    onUpdate((prev) => ({
      ...prev,
      classes: [
        ...prev.classes,
        {id: makeId('cls'), name: newClass.trim(), code: newClass.trim().slice(0, 3).toUpperCase(), isActive: true},
      ],
    }), 'Kelas baru ditambahkan.');
    setNewClass('');
  };

  const addRoom = () => {
    if (!isAdmin || !newRoom.trim()) return;
    onUpdate((prev) => ({
      ...prev,
      rooms: [
        ...prev.rooms,
        {id: makeId('rm'), name: newRoom.trim(), code: newRoom.trim().slice(0, 3).toUpperCase(), isActive: true},
      ],
    }), 'Kamar baru ditambahkan.');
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
    if (!isAdmin || !fromCls || !toCls || fromCls === toCls) return;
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
    <div className="space-y-4 lg:space-y-5">
      <PageInfoCard
        icon={<Layers className="h-6 w-6" />}
        title="Kelas dan Kamar"
        description="Menghapus kelas/kamar hanya menyembunyikannya dari pilihan formulir santri baru; data santri & tagihan yang sudah ada tetap aman."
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
      />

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
    </div>
  );
};

/* ==========================================================================
   HALAMAN TAHUN AJARAN
   ========================================================================== */
export const TahunAjaranPage: React.FC<ModuleProps> = ({state, user, onUpdate}) => {
  const isAdmin = user.role === 'admin';
  const [name, setName] = useState('');
  const [start, setStart] = useState('2027-07-01');
  const [end, setEnd] = useState('2028-06-30');

  return (
    <div className="space-y-4 lg:space-y-5">
      <PageInfoCard
        icon={<CalendarRange className="h-6 w-6" />}
        title="Tahun Ajaran"
        description="Pengelompokan periode tagihan dan laporan tanpa mengubah riwayat tahun ajaran sebelumnya."
        stats={[
          {label: 'Total Tahun Ajaran', value: state.academicYears.length, icon: <CalendarRange className="h-4 w-4" />},
          {
            label: 'Tahun Aktif',
            value: state.academicYears.find((a) => a.isActive)?.name ?? '-',
            tone: 'mint',
            icon: <CalendarCheck2 className="h-4 w-4" />,
          },
        ]}
      />
      {isAdmin && (
        <div className="bento-card p-5 grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
          <Field label="Nama (mis. 2027/2028)">
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="2027/2028" className="input-pill" />
          </Field>
          <Field label="Mulai">
            <input type="date" value={start} onChange={(e) => setStart(e.target.value)} className="input-pill font-mono" />
          </Field>
          <Field label="Selesai">
            <input type="date" value={end} onChange={(e) => setEnd(e.target.value)} className="input-pill font-mono" />
          </Field>
          <MagneticButton
            onClick={() => {
              if (!name.trim()) return;
              onUpdate((prev) => ({
                ...prev,
                academicYears: [
                  ...prev.academicYears,
                  {id: makeId('ay'), name: name.trim(), startDate: start, endDate: end, isActive: false},
                ],
              }), 'Tahun ajaran baru ditambahkan.');
              setName('');
            }}
          >
            <Plus className="h-4 w-4" /> Tambah
          </MagneticButton>
        </div>
      )}

      <div className="bento-card divide-y divide-[var(--border)] overflow-hidden">
        {state.academicYears.map((ay) => (
          <div key={ay.id} className="p-4 flex items-center justify-between gap-3">
            <div>
              <div className="font-display font-bold text-[var(--text-primary)]">{ay.name}</div>
              <div className="font-mono text-xs text-[var(--text-muted)]">
                {ay.startDate} s.d. {ay.endDate}
              </div>
            </div>
            {ay.isActive ? (
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--accent-mint)]">
                <Check className="h-4 w-4" /> Aktif
              </span>
            ) : isAdmin ? (
              <MagneticButton
                size="sm"
                variant="ghost"
                onClick={() =>
                  onUpdate((prev) => ({
                    ...prev,
                    activeYearId: ay.id,
                    academicYears: prev.academicYears.map((x) => ({...x, isActive: x.id === ay.id})),
                  }), `Tahun ajaran aktif diganti ke ${ay.name}.`)
                }
              >
                Aktifkan
              </MagneticButton>
            ) : (
              <span className="text-xs text-[var(--text-muted)]">Arsip</span>
            )}
          </div>
        ))}
      </div>
    </div>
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
