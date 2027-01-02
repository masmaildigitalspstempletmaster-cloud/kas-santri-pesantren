import React, {useEffect, useMemo, useState} from 'react';
import {
  Check,
  CheckSquare,
  Download,
  Eye,
  FileDown,
  IdCard,
  Layers,
  Palette,
  Printer,
  RotateCcw,
  Scissors,
  Search,
  Square,
  Sticker,
} from 'lucide-react';
import type {AppStateSnapshot, Student, UserProfile} from '../types';
import {
  CARD_HEIGHT_MM,
  CARD_PALETTES,
  CARD_WIDTH_MM,
  DEFAULT_BLEED_MM,
  STICKER_SIZE_PRESETS,
  buildCustomCardPalette,
  computeA4Grid,
  computeProportionalHeightMm,
  exportA4SheetPdf,
  exportCardTwoSidedPdf,
  exportStickerPdf,
  type A4SheetMode,
  type CardColorPalette,
} from '../lib/studentCardPdf';
import {AppPageShell, CompactFilterSelect} from './PageShell';
import {BottomSheet, SegmentedControl} from './MotionUI';
import {AsyncButton, useActionFeedback} from './ActionFeedback';
import {QrScanIconButton, useQrScanner} from './QrScannerModal';
import {StudentIdCardBack, StudentIdCardFront} from './StudentIdCard';

const CARD_DESIGN_STORAGE_KEY = 'kassantri_idcard_design_v1';

interface SavedCardDesign {
  presetId: string;
  customPrimary?: string;
  customGold?: string;
  includeBleed: boolean;
  stickerWidthMm: number;
}

function loadSavedDesign(): SavedCardDesign {
  try {
    const raw = window.localStorage.getItem(CARD_DESIGN_STORAGE_KEY);
    if (!raw) {
      return {
        presetId: CARD_PALETTES[0].id,
        includeBleed: false,
        stickerWidthMm: CARD_WIDTH_MM,
      };
    }
    const parsed = JSON.parse(raw) as Partial<SavedCardDesign>;
    return {
      presetId: CARD_PALETTES.some((p) => p.id === parsed.presetId)
        ? String(parsed.presetId)
        : CARD_PALETTES[0].id,
      customPrimary: parsed.customPrimary,
      customGold: parsed.customGold,
      includeBleed: Boolean(parsed.includeBleed),
      stickerWidthMm:
        typeof parsed.stickerWidthMm === 'number' && parsed.stickerWidthMm >= 40
          ? Math.min(130, parsed.stickerWidthMm)
          : CARD_WIDTH_MM,
    };
  } catch {
    return {
      presetId: CARD_PALETTES[0].id,
      includeBleed: false,
      stickerWidthMm: CARD_WIDTH_MM,
    };
  }
}

export interface CetakKartuPageProps {
  state: AppStateSnapshot;
  user: UserProfile;
  preselectedStudentId?: string | null;
  onConsumePreselectedStudent?: () => void;
}

const DEMO_FALLBACK_STUDENT: Student = {
  id: 'contoh-alhuda',
  nik: '3201010101010001',
  nis: 'ALH26120007',
  fullName: 'Ahmad Fulan',
  gender: 'L',
  qrToken: 'CONTOH-ALH26120007',
  address: 'Jl. Pendidikan No. 123, Sukamaju, Kec. Sejahtera',
  classId: '',
  roomId: '',
  entryYear: new Date().getFullYear(),
  guardianName: '-',
  guardianPhone: '-',
  status: 'aktif',
  depositBalance: 0,
};

export const CetakKartuPage: React.FC<CetakKartuPageProps> = ({
  state,
  user,
  preselectedStudentId,
  onConsumePreselectedStudent,
}) => {
  const {notify} = useActionFeedback();
  const {openScanner} = useQrScanner();

  const [activeTab, setActiveTab] = useState<'kartu' | 'stiker' | 'a4'>('kartu');
  const [design, setDesign] = useState<SavedCardDesign>(loadSavedDesign);
  const [search, setSearch] = useState('');
  const [classFilter, setClassFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'aktif' | 'lulus' | 'keluar' | 'arsip'>('aktif');
  const [selectedStudentId, setSelectedStudentId] = useState<string>(
    () => preselectedStudentId || state.students.find((s) => s.status === 'aktif')?.id || state.students[0]?.id || ''
  );
  const [selectedBulkIds, setSelectedBulkIds] = useState<string[]>([]);
  const [a4Mode, setA4Mode] = useState<A4SheetMode>('kartu_dua_sisi');
  const [a4GapMm, setA4GapMm] = useState<number>(6);
  const [showCropMarks, setShowCropMarks] = useState<boolean>(true);
  const [previewModalOpen, setPreviewModalOpen] = useState(false);

  const [exportingCard, setExportingCard] = useState(false);
  const [exportingSticker, setExportingSticker] = useState(false);
  const [exportingA4, setExportingA4] = useState(false);

  useEffect(() => {
    try {
      window.localStorage.setItem(CARD_DESIGN_STORAGE_KEY, JSON.stringify(design));
    } catch {
      // ignore
    }
  }, [design]);

  useEffect(() => {
    if (preselectedStudentId && state.students.some((s) => s.id === preselectedStudentId)) {
      setSelectedStudentId(preselectedStudentId);
      setSelectedBulkIds((prev) =>
        prev.includes(preselectedStudentId) ? prev : [preselectedStudentId, ...prev]
      );
      onConsumePreselectedStudent?.();
    }
  }, [preselectedStudentId, state.students, onConsumePreselectedStudent]);

  const activePalette: CardColorPalette = useMemo(() => {
    const base = CARD_PALETTES.find((p) => p.id === design.presetId) ?? CARD_PALETTES[0];
    if (design.customPrimary || design.customGold) {
      return buildCustomCardPalette(base, {
        primary: design.customPrimary,
        gold: design.customGold,
      });
    }
    return base;
  }, [design.presetId, design.customPrimary, design.customGold]);

  const classMap = useMemo(() => new Map(state.classes.map((c) => [c.id, c.name])), [state.classes]);

  const filteredStudents = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.students
      .filter((s) => {
        if (statusFilter !== 'all' && s.status !== statusFilter) return false;
        if (classFilter !== 'all' && s.classId !== classFilter) return false;
        if (!q) return true;
        return (
          s.fullName.toLowerCase().includes(q) ||
          s.nis.toLowerCase().includes(q) ||
          (s.address || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => a.fullName.localeCompare(b.fullName));
  }, [state.students, search, classFilter, statusFilter]);

  const previewStudent: Student = useMemo(() => {
    return (
      state.students.find((s) => s.id === selectedStudentId) ??
      filteredStudents[0] ??
      state.students[0] ??
      DEMO_FALLBACK_STUDENT
    );
  }, [state.students, selectedStudentId, filteredStudents]);

  const bulkStudents = useMemo(() => {
    const map = new Map(state.students.map((s) => [s.id, s]));
    const picked = selectedBulkIds.map((id) => map.get(id)).filter(Boolean) as Student[];
    return picked.length > 0 ? picked : [previewStudent];
  }, [state.students, selectedBulkIds, previewStudent]);

  const stickerHeightMm = computeProportionalHeightMm(design.stickerWidthMm);
  const a4ItemW = a4Mode === 'stiker' ? design.stickerWidthMm : CARD_WIDTH_MM;
  const a4ItemH = a4Mode === 'stiker' ? stickerHeightMm : CARD_HEIGHT_MM;
  const a4Grid = useMemo(
    () =>
      computeA4Grid({
        itemWidthMm: a4ItemW,
        itemHeightMm: a4ItemH,
        gapMm: a4GapMm,
        marginMm: 10,
      }),
    [a4ItemW, a4ItemH, a4GapMm]
  );

  // Strict admin guard
  if (user.role !== 'admin') {
    return (
      <AppPageShell
        icon={<IdCard className="h-6 w-6" />}
        title="Cetak Kartu"
        description="Akses dibatasi khusus Administrator."
        lockedScroll={false}
      >
        <div className="bento-card p-8 text-center text-sm text-[var(--text-muted)]">
          Halaman Desain &amp; Cetak Kartu Identitas Santri hanya dapat diakses oleh peran <strong>Admin</strong>.
        </div>
      </AppPageShell>
    );
  }

  const toggleBulkId = (id: string) => {
    setSelectedBulkIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const selectAllFiltered = () => {
    setSelectedBulkIds(filteredStudents.map((s) => s.id));
    notify(`${filteredStudents.length} santri dipilih untuk lembar cetak A4.`, 'info');
  };

  const handleExportCard = async () => {
    setExportingCard(true);
    try {
      await exportCardTwoSidedPdf({
        student: previewStudent,
        settings: state.settings,
        palette: activePalette,
        includeBleed: design.includeBleed,
        bleedMm: DEFAULT_BLEED_MM,
      });
      notify(`PDF Kartu dua sisi ${previewStudent.fullName} berhasil diunduh.`, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal membuat PDF kartu.', 'error');
    } finally {
      setExportingCard(false);
    }
  };

  const handleExportSticker = async () => {
    setExportingSticker(true);
    try {
      await exportStickerPdf({
        student: previewStudent,
        palette: activePalette,
        widthMm: design.stickerWidthMm,
        includeBleed: design.includeBleed,
        bleedMm: DEFAULT_BLEED_MM,
      });
      notify(
        `PDF Stiker (${design.stickerWidthMm}×${stickerHeightMm} mm) ${previewStudent.fullName} berhasil diunduh.`,
        'success'
      );
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal membuat PDF stiker.', 'error');
    } finally {
      setExportingSticker(false);
    }
  };

  const handleExportA4 = async () => {
    setExportingA4(true);
    try {
      await exportA4SheetPdf({
        students: bulkStudents,
        settings: state.settings,
        palette: activePalette,
        mode: a4Mode,
        stickerWidthMm: design.stickerWidthMm,
        gapMm: a4GapMm,
        showCropMarks,
      });
      notify(`PDF Lembar Cetak A4 (${bulkStudents.length} santri) berhasil diunduh.`, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal membuat PDF lembar A4.', 'error');
    } finally {
      setExportingA4(false);
    }
  };

  const handlePrintBrowser = () => {
    notify('Pilih skala 100% (Actual Size) pada dialog cetak agar ukuran kartu tepat 85,6 × 54 mm.', 'info');
    window.setTimeout(() => window.print(), 180);
  };

  const totalA4Sheets = Math.ceil(bulkStudents.length / a4Grid.perPage) * (a4Mode === 'kartu_dua_sisi' ? 2 : 1);

  return (
    <>
      <div className="no-print flex flex-col flex-1 min-h-0 h-full md:block md:h-auto">
        <AppPageShell
          icon={<IdCard className="h-6 w-6" />}
          title="Cetak Kartu"
          description="Desain & cetak Kartu Identitas Santri resmi (85,60 × 53,98 mm), Stiker Identitas, dan Lembar Cetak A4 vektor tajam."
          lockedScroll={false}
          mobileScrollPaddingClass="pb-6"
          action={
            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={() => setPreviewModalOpen(true)}
                className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] px-3.5 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--border-strong)] cursor-pointer"
              >
                <Eye className="h-4 w-4" />
                <span>Preview Kartu</span>
              </button>
              <button
                type="button"
                onClick={handlePrintBrowser}
                className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-[var(--accent-primary)] px-3.5 text-xs font-semibold text-[var(--accent-primary-text)] shadow-sm hover:bg-[var(--accent-primary-hover)] cursor-pointer"
              >
                <Printer className="h-4 w-4" />
                <span>Cetak Dua Sisi</span>
              </button>
            </div>
          }
        >
          {/* Submenu Mode */}
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <SegmentedControl
              ariaLabel="Mode cetak kartu"
              value={activeTab}
              onChange={setActiveTab}
              fullWidthOnMobile
              options={[
                {id: 'kartu', label: 'Kartu Dua Sisi', icon: <IdCard className="h-3.5 w-3.5" />},
                {id: 'stiker', label: 'Stiker Identitas', icon: <Sticker className="h-3.5 w-3.5" />},
                {id: 'a4', label: 'Lembar Cetak A4', icon: <Layers className="h-3.5 w-3.5" />},
              ]}
            />
            <div className="text-[11px] font-medium text-[var(--text-muted)] font-mono">
              Standar ID-1: {CARD_WIDTH_MM.toFixed(2)} × {CARD_HEIGHT_MM.toFixed(2)} mm · QR EC-H
            </div>
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
            {/* PANEL KIRI: Pilih Santri + Pengaturan Warna */}
            <div className="xl:col-span-4 space-y-4">
              {/* 1. Konfigurasi Warna Kartu */}
              <div className="bento-card p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Palette className="h-4 w-4 text-[var(--accent-primary)]" />
                    <h3 className="font-display text-sm font-bold text-[var(--text-primary)]">
                      Tema Warna Kartu
                    </h3>
                  </div>
                  {(design.customPrimary || design.customGold) && (
                    <button
                      type="button"
                      onClick={() =>
                        setDesign((prev) => ({
                          ...prev,
                          customPrimary: undefined,
                          customGold: undefined,
                        }))
                      }
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--accent-primary)] hover:underline cursor-pointer"
                    >
                      <RotateCcw className="h-3 w-3" /> Reset
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-2">
                  {CARD_PALETTES.map((p) => {
                    const active = design.presetId === p.id && !design.customPrimary && !design.customGold;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() =>
                          setDesign((prev) => ({
                            ...prev,
                            presetId: p.id,
                            customPrimary: undefined,
                            customGold: undefined,
                          }))
                        }
                        className={`flex items-center gap-2 rounded-xl border p-2 text-left text-[11px] cursor-pointer transition-all ${
                          active
                            ? 'border-[var(--accent-primary)] bg-[var(--accent-primary-soft)] font-bold text-[var(--text-primary)]'
                            : 'border-[var(--border)] bg-[var(--surface-muted)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]'
                        }`}
                      >
                        <span className="flex h-6 w-6 shrink-0 overflow-hidden rounded-lg border border-black/15">
                          <span className="h-full w-1/2" style={{background: p.primary}} />
                          <span className="h-full w-1/2" style={{background: p.gold}} />
                        </span>
                        <span className="truncate">{p.name.split(' (')[0]}</span>
                      </button>
                    );
                  })}
                </div>

                {/* Custom Color Pickers */}
                <div className="grid grid-cols-2 gap-2.5 pt-2 border-t border-[var(--border)]">
                  <label className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] px-2.5 py-2 text-[11px] cursor-pointer">
                    <span className="font-medium text-[var(--text-secondary)]">Warna Utama</span>
                    <input
                      type="color"
                      value={activePalette.primary}
                      onChange={(e) => setDesign((prev) => ({...prev, customPrimary: e.target.value}))}
                      className="h-6 w-8 cursor-pointer rounded border-0 bg-transparent p-0"
                    />
                  </label>
                  <label className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] px-2.5 py-2 text-[11px] cursor-pointer">
                    <span className="font-medium text-[var(--text-secondary)]">Warna Emas</span>
                    <input
                      type="color"
                      value={activePalette.gold}
                      onChange={(e) => setDesign((prev) => ({...prev, customGold: e.target.value}))}
                      className="h-6 w-8 cursor-pointer rounded border-0 bg-transparent p-0"
                    />
                  </label>
                </div>

                {/* Toggle Bleed & Safe Area */}
                <label className="flex items-center justify-between gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-2.5 text-xs cursor-pointer">
                  <div>
                    <div className="font-semibold text-[var(--text-primary)]">Bleed 3 mm &amp; Garis Aman</div>
                    <div className="text-[10px] text-[var(--text-muted)]">
                      Tampilkan batas aman &amp; tambahkan area bleed saat ekspor PDF satuan
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={design.includeBleed}
                    onChange={(e) => setDesign((prev) => ({...prev, includeBleed: e.target.checked}))}
                    className="h-4 w-4 accent-[var(--accent-primary)] cursor-pointer"
                  />
                </label>
              </div>

              {/* 2. Pemilih Santri */}
              <div className="bento-card p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-display text-sm font-bold text-[var(--text-primary)]">
                    Pilih Santri ({filteredStudents.length})
                  </h3>
                  {activeTab === 'a4' && (
                    <span className="rounded-md bg-[var(--accent-primary-soft)] px-2 py-0.5 text-[10px] font-bold text-[var(--accent-primary)]">
                      {bulkStudents.length} dipilih
                    </span>
                  )}
                </div>

                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
                  <input
                    type="search"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Cari nama, NIS, atau alamat..."
                    className="input-pill pl-9 pr-10 min-h-[38px] text-xs"
                  />
                  <QrScanIconButton
                    onClick={() =>
                      openScanner({
                        title: 'Scan QR Pilih Kartu Santri',
                        subtitle: 'Arahkan kamera ke kode QR kartu/stiker untuk memilih santri otomatis.',
                        onDetected: (student) => {
                          setSelectedStudentId(student.id);
                          setSearch(student.nis);
                          setStatusFilter('all');
                          setClassFilter('all');
                        },
                      })
                    }
                    className="absolute right-1.5 top-1/2 -translate-y-1/2"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <CompactFilterSelect
                    ariaLabel="Filter kelas"
                    value={classFilter}
                    onChange={setClassFilter}
                    options={[
                      {id: 'all', label: 'Semua Kelas'},
                      ...state.classes.map((c) => ({id: c.id, label: c.name})),
                    ]}
                  />
                  <CompactFilterSelect
                    ariaLabel="Filter status santri"
                    value={statusFilter}
                    onChange={(v) => setStatusFilter(v as typeof statusFilter)}
                    options={[
                      {id: 'aktif', label: 'Aktif'},
                      {id: 'all', label: 'Semua Status'},
                      {id: 'lulus', label: 'Lulus'},
                      {id: 'keluar', label: 'Keluar'},
                      {id: 'arsip', label: 'Arsip'},
                    ]}
                  />
                </div>

                {activeTab === 'a4' && (
                  <div className="flex items-center gap-2 text-[11px]">
                    <button
                      type="button"
                      onClick={selectAllFiltered}
                      className="rounded-lg border border-[var(--border)] bg-[var(--surface-muted)] px-2.5 py-1.5 font-semibold text-[var(--text-primary)] hover:border-[var(--border-strong)] cursor-pointer"
                    >
                      Pilih Semua ({filteredStudents.length})
                    </button>
                    {selectedBulkIds.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setSelectedBulkIds([])}
                        className="rounded-lg border border-[var(--border)] px-2.5 py-1.5 font-semibold text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                      >
                        Bersihkan
                      </button>
                    )}
                  </div>
                )}

                <div className="max-h-[320px] overflow-y-auto divide-y divide-[var(--border)] rounded-xl border border-[var(--border)] bg-[var(--surface-muted)]/40">
                  {filteredStudents.length === 0 ? (
                    <div className="p-5 text-center text-xs text-[var(--text-muted)]">
                      {state.students.length === 0
                        ? 'Belum ada data santri — menampilkan contoh desain Al-Huda.'
                        : 'Tidak ada santri yang sesuai pencarian.'}
                    </div>
                  ) : (
                    filteredStudents.map((st) => {
                      const isPreview = previewStudent.id === st.id;
                      const isChecked = selectedBulkIds.includes(st.id);
                      return (
                        <div
                          key={st.id}
                          className={`flex items-center gap-2.5 px-3 py-2.5 text-xs transition-colors ${
                            isPreview ? 'bg-[var(--accent-primary-soft)]' : 'hover:bg-[var(--surface-hover)]'
                          }`}
                        >
                          {activeTab === 'a4' && (
                            <button
                              type="button"
                              onClick={() => toggleBulkId(st.id)}
                              aria-label={`Pilih ${st.fullName} untuk cetak A4`}
                              className="shrink-0 text-[var(--accent-primary)] cursor-pointer"
                            >
                              {isChecked ? (
                                <CheckSquare className="h-4 w-4" />
                              ) : (
                                <Square className="h-4 w-4 text-[var(--text-muted)]" />
                              )}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setSelectedStudentId(st.id)}
                            className="flex flex-1 items-center justify-between gap-2 text-left min-w-0 cursor-pointer"
                          >
                            <div className="min-w-0">
                              <div className="font-semibold text-[var(--text-primary)] truncate">
                                {st.fullName}
                              </div>
                              <div className="text-[10px] font-mono text-[var(--text-muted)] truncate">
                                {st.nis} · {classMap.get(st.classId) ?? '-'}
                              </div>
                            </div>
                            {isPreview && (
                              <Check className="h-4 w-4 shrink-0 text-[var(--accent-primary)]" />
                            )}
                          </button>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            </div>

            {/* PANEL KANAN: Live Preview & Ekspor PDF */}
            <div className="xl:col-span-8 space-y-4">
              {activeTab === 'kartu' && (
                <div className="bento-card p-4 sm:p-5 space-y-5">
                  <div className="flex items-start justify-between gap-3 flex-wrap">
                    <div>
                      <h3 className="font-display text-base font-bold text-[var(--text-primary)]">
                        Preview Kartu Identitas Dua Sisi
                      </h3>
                      <p className="text-xs text-[var(--text-muted)]">
                        Bagian depan menampilkan identitas lembaga saja. Bagian belakang memuat foto, QR asli, Nama, NIS, dan Alamat.
                      </p>
                    </div>
                    <span className="rounded-lg border border-[var(--border)] bg-[var(--surface-muted)] px-2.5 py-1 font-mono text-[11px] font-semibold text-[var(--text-secondary)]">
                      {design.includeBleed
                        ? `${(CARD_WIDTH_MM + DEFAULT_BLEED_MM * 2).toFixed(2)} × ${(CARD_HEIGHT_MM + DEFAULT_BLEED_MM * 2).toFixed(2)} mm (termasuk bleed)`
                        : `${CARD_WIDTH_MM.toFixed(2)} × ${CARD_HEIGHT_MM.toFixed(2)} mm`}
                    </span>
                  </div>

                  {/* Side-by-side Front & Back */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                        <span>Sisi Depan (Lembaga)</span>
                        <span>Tanpa Foto &amp; QR</span>
                      </div>
                      <StudentIdCardFront
                        settings={state.settings}
                        palette={activePalette}
                        showBleedGuides={design.includeBleed}
                      />
                    </div>
                    <div className="space-y-2">
                      <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                        <span>Sisi Belakang (Identitas)</span>
                        <span className="font-mono">{previewStudent.nis}</span>
                      </div>
                      <StudentIdCardBack
                        student={previewStudent}
                        palette={activePalette}
                        showBleedGuides={design.includeBleed}
                      />
                    </div>
                  </div>

                  {/* Tombol Aksi */}
                  <div className="flex flex-wrap items-center gap-2.5 pt-3 border-t border-[var(--border)]">
                    <AsyncButton
                      loading={exportingCard}
                      loadingText="Membuat PDF..."
                      onClick={handleExportCard}
                    >
                      <FileDown className="h-4 w-4" />
                      Ekspor PDF Kartu
                    </AsyncButton>
                    <button
                      type="button"
                      onClick={handlePrintBrowser}
                      className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] px-4 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--border-strong)] cursor-pointer"
                    >
                      <Printer className="h-4 w-4" />
                      Cetak Kartu Dua Sisi
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab('stiker')}
                      className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-[var(--border)] bg-transparent px-3.5 text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                    >
                      <Sticker className="h-4 w-4" />
                      Buka Opsi Stiker
                    </button>
                  </div>
                </div>
              )}

              {activeTab === 'stiker' && (
                <div className="bento-card p-4 sm:p-5 space-y-5">
                  <div className="flex items-start justify-between gap-3 flex-wrap">
                    <div>
                      <h3 className="font-display text-base font-bold text-[var(--text-primary)]">
                        Stiker Identitas Santri (Bagian Belakang Saja)
                      </h3>
                      <p className="text-xs text-[var(--text-muted)]">
                        Menggunakan desain persis bagian belakang kartu untuk ditempel pada sampul buku pembayaran santri.
                      </p>
                    </div>
                    <span className="rounded-lg border border-[var(--border)] bg-[var(--surface-muted)] px-2.5 py-1 font-mono text-[11px] font-semibold text-[var(--text-secondary)]">
                      {design.stickerWidthMm.toFixed(1)} × {stickerHeightMm.toFixed(2)} mm
                    </span>
                  </div>

                  {/* Pilihan Ukuran Stiker */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {STICKER_SIZE_PRESETS.map((preset) => {
                      const active = Math.abs(design.stickerWidthMm - preset.widthMm) < 0.2;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => setDesign((prev) => ({...prev, stickerWidthMm: preset.widthMm}))}
                          className={`rounded-xl border p-2.5 text-left cursor-pointer transition-all ${
                            active
                              ? 'border-[var(--accent-primary)] bg-[var(--accent-primary-soft)]'
                              : 'border-[var(--border)] bg-[var(--surface-muted)] hover:border-[var(--border-strong)]'
                          }`}
                        >
                          <div className="text-xs font-bold text-[var(--text-primary)]">{preset.label}</div>
                          <div className="font-mono text-[10px] font-semibold text-[var(--accent-primary)] mt-0.5">
                            {preset.widthMm} × {preset.heightMm} mm
                          </div>
                          <div className="text-[10px] text-[var(--text-muted)] mt-0.5">{preset.desc}</div>
                        </button>
                      );
                    })}
                  </div>

                  <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-muted)]/60 p-3 flex flex-col sm:flex-row sm:items-center gap-3">
                    <span className="text-xs font-semibold text-[var(--text-secondary)] shrink-0">
                      Ukuran Kustom (Rasio Terkunci)
                    </span>
                    <input
                      type="range"
                      min={45}
                      max={120}
                      step={1}
                      value={Math.round(design.stickerWidthMm)}
                      onChange={(e) =>
                        setDesign((prev) => ({...prev, stickerWidthMm: Number(e.target.value)}))
                      }
                      className="flex-1 accent-[var(--accent-primary)] cursor-pointer"
                    />
                    <span className="font-mono text-xs font-bold text-[var(--text-primary)] shrink-0">
                      {Math.round(design.stickerWidthMm)} × {stickerHeightMm.toFixed(1)} mm
                    </span>
                  </div>

                  {/* Preview Stiker Terpisah */}
                  <div className="rounded-2xl border border-dashed border-[var(--border-strong)] bg-[var(--surface-muted)]/35 p-5 sm:p-7 flex flex-col items-center gap-3">
                    <div className="w-full max-w-[460px]">
                      <StudentIdCardBack
                        student={previewStudent}
                        palette={activePalette}
                        showBleedGuides={design.includeBleed}
                        isSticker
                      />
                    </div>
                    <p className="text-[11px] text-[var(--text-muted)] text-center">
                      Pratinjau Stiker <strong>{previewStudent.fullName}</strong> · Proporsi fisik terjaga ({design.stickerWidthMm.toFixed(1)} × {stickerHeightMm.toFixed(2)} mm)
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5 pt-2 border-t border-[var(--border)]">
                    <AsyncButton
                      loading={exportingSticker}
                      loadingText="Membuat PDF Stiker..."
                      onClick={handleExportSticker}
                    >
                      <Download className="h-4 w-4" />
                      Ekspor PDF Stiker
                    </AsyncButton>
                    <button
                      type="button"
                      onClick={() => {
                        setA4Mode('stiker');
                        setActiveTab('a4');
                      }}
                      className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] px-4 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--border-strong)] cursor-pointer"
                    >
                      <Layers className="h-4 w-4" />
                      Cetak Banyak di Lembar A4
                    </button>
                  </div>
                </div>
              )}

              {activeTab === 'a4' && (
                <div className="bento-card p-4 sm:p-5 space-y-5">
                  <div className="flex items-start justify-between gap-3 flex-wrap">
                    <div>
                      <h3 className="font-display text-base font-bold text-[var(--text-primary)]">
                        PDF Lembar Cetak A4 (210 × 297 mm)
                      </h3>
                      <p className="text-xs text-[var(--text-muted)]">
                        Susun banyak kartu atau stiker pada satu lembar A4 dengan jarak &amp; garis potong presisi. Mode dua sisi otomatis membalik kolom belakang agar pas saat duplex.
                      </p>
                    </div>
                    <span className="rounded-lg bg-[var(--accent-primary-soft)] px-2.5 py-1 font-mono text-[11px] font-bold text-[var(--accent-primary)]">
                      {a4Grid.cols} × {a4Grid.rows} = {a4Grid.perPage} item / hal
                    </span>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <label className="space-y-1.5 text-xs">
                      <span className="font-semibold text-[var(--text-secondary)]">Isi Lembar A4</span>
                      <CompactFilterSelect
                        ariaLabel="Mode lembar cetak A4"
                        value={a4Mode}
                        onChange={(v) => setA4Mode(v as A4SheetMode)}
                        options={[
                          {id: 'kartu_dua_sisi', label: 'Kartu Dua Sisi (Depan + Belakang Mirror)'},
                          {id: 'kartu_depan', label: 'Kartu Depan Saja'},
                          {id: 'kartu_belakang', label: 'Kartu Belakang Saja'},
                          {id: 'stiker', label: `Stiker Identitas (${design.stickerWidthMm.toFixed(0)}×${stickerHeightMm.toFixed(1)} mm)`},
                        ]}
                      />
                    </label>

                    <label className="space-y-1.5 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-[var(--text-secondary)]">Jarak Antar Kartu / Stiker</span>
                        <span className="font-mono font-bold text-[var(--text-primary)]">{a4GapMm} mm</span>
                      </div>
                      <input
                        type="range"
                        min={2}
                        max={14}
                        step={1}
                        value={a4GapMm}
                        onChange={(e) => setA4GapMm(Number(e.target.value))}
                        className="w-full accent-[var(--accent-primary)] cursor-pointer mt-2"
                      />
                    </label>
                  </div>

                  <label className="flex items-center justify-between gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] px-3.5 py-2.5 text-xs cursor-pointer">
                    <div className="flex items-center gap-2">
                      <Scissors className="h-4 w-4 text-[var(--accent-primary)]" />
                      <div>
                        <div className="font-semibold text-[var(--text-primary)]">Garis Potong (Crop Marks)</div>
                        <div className="text-[10px] text-[var(--text-muted)]">
                          Tambahkan tanda potong tajam di setiap sudut kartu / stiker untuk pemotongan rapi
                        </div>
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={showCropMarks}
                      onChange={(e) => setShowCropMarks(e.target.checked)}
                      className="h-4 w-4 accent-[var(--accent-primary)] cursor-pointer"
                    />
                  </label>

                  {/* Visual Skema Tata Letak A4 */}
                  <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface-muted)]/50 p-4 flex flex-col sm:flex-row items-center gap-5">
                    <div
                      className="relative shrink-0 bg-white border border-black/15 shadow-md rounded-sm overflow-hidden"
                      style={{width: '168px', aspectRatio: '210 / 297'}}
                    >
                      {a4Grid.cells.map((cell, i) => {
                        const filled = i < Math.min(bulkStudents.length, a4Grid.perPage);
                        return (
                          <div
                            key={`${cell.row}-${cell.col}`}
                            className="absolute rounded-[2px] border flex items-center justify-center text-[7px] font-bold"
                            style={{
                              left: `${(cell.xMm / 210) * 100}%`,
                              top: `${(cell.yMm / 297) * 100}%`,
                              width: `${(a4ItemW / 210) * 100}%`,
                              height: `${(a4ItemH / 297) * 100}%`,
                              backgroundColor: filled ? `${activePalette.primary}22` : '#F5F5F4',
                              borderColor: filled ? activePalette.primary : '#D4D4D8',
                              color: filled ? activePalette.primary : '#A1A1AA',
                            }}
                          >
                            {i + 1}
                          </div>
                        );
                      })}
                    </div>

                    <div className="space-y-2 text-xs flex-1 min-w-0">
                      <div className="font-display text-sm font-bold text-[var(--text-primary)]">
                        Ringkasan Tata Letak A4
                      </div>
                      <ul className="space-y-1 text-[var(--text-secondary)]">
                        <li>• Jumlah santri dicetak: <strong>{bulkStudents.length} santri</strong> {selectedBulkIds.length === 0 ? '(santri yang sedang di-preview)' : ''}</li>
                        <li>• Kapasitas per lembar: <strong>{a4Grid.perPage} {a4Mode === 'stiker' ? 'stiker' : 'kartu'}</strong> ({a4Grid.cols} kolom × {a4Grid.rows} baris)</li>
                        <li>• Ukuran fisik per item: <strong className="font-mono">{a4ItemW.toFixed(2)} × {a4ItemH.toFixed(2)} mm</strong></li>
                        <li>• Estimasi total halaman PDF: <strong>{totalA4Sheets} halaman A4</strong></li>
                      </ul>
                      <p className="text-[11px] text-[var(--text-muted)] pt-1">
                        Saat mencetak PDF, pastikan memilih opsi <strong>&ldquo;Actual Size / Skala 100%&rdquo;</strong> (bukan &ldquo;Fit to Page&rdquo;) agar dimensi milimeter tetap akurat.
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5 pt-2 border-t border-[var(--border)]">
                    <AsyncButton
                      loading={exportingA4}
                      loadingText="Menyusun PDF A4..."
                      onClick={handleExportA4}
                    >
                      <Layers className="h-4 w-4" />
                      Ekspor PDF Lembar Cetak A4 ({bulkStudents.length})
                    </AsyncButton>
                  </div>
                </div>
              )}
            </div>
          </div>
        </AppPageShell>
      </div>

      {/* Modal Zoom Preview Kartu */}
      <BottomSheet
        open={previewModalOpen}
        onClose={() => setPreviewModalOpen(false)}
        title={`Preview Kartu — ${previewStudent.fullName}`}
        subtitle={`Ukuran asli ISO ID-1: ${CARD_WIDTH_MM.toFixed(2)} × ${CARD_HEIGHT_MM.toFixed(2)} mm · NIS ${previewStudent.nis}`}
        maxWidthClass="max-w-4xl"
      >
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 py-2">
          <div className="space-y-1.5">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
              Sisi Depan
            </div>
            <StudentIdCardFront
              settings={state.settings}
              palette={activePalette}
              showBleedGuides={design.includeBleed}
            />
          </div>
          <div className="space-y-1.5">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
              Sisi Belakang
            </div>
            <StudentIdCardBack
              student={previewStudent}
              palette={activePalette}
              showBleedGuides={design.includeBleed}
            />
          </div>
        </div>
      </BottomSheet>

      {/* Print-Only Exact Physical mm Sheet (Dipakai tombol "Cetak Kartu Dua Sisi") */}
      <div className="hidden print-only print-id-card-sheet">
        <div className="print-id-card-item">
          <StudentIdCardFront
            settings={state.settings}
            palette={activePalette}
            className="shadow-none!"
          />
        </div>
        <div className="print-id-card-item">
          <StudentIdCardBack
            student={previewStudent}
            palette={activePalette}
            className="shadow-none!"
          />
        </div>
      </div>
    </>
  );
};
