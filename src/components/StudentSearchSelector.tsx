import React, {useMemo, useState} from 'react';
import {CheckCircle2, Search, X} from 'lucide-react';
import type {AppStateSnapshot, Student} from '../types';
import {formatIDR, getBillRemaining} from '../lib/format';
import {QrScanIconButton, useQrScanner} from './QrScannerModal';

interface StudentSearchSelectorProps {
  state: AppStateSnapshot;
  selectedId: string;
  onSelect: (studentId: string) => void;
  onViewDetail: (student: Student, rect?: DOMRect) => void;
  activeOnly?: boolean;
  emptyLabel?: string;
  maxHeightClass?: string;
  gridColsClass?: string;
  showSelectedCard?: boolean;
  selectedLabel?: string;
  selectedExtra?: React.ReactNode;
}

/**
 * Pemilih santri seragam di seluruh aplikasi:
 * - Pencarian berdasarkan Nama, NIK, atau NIS.
 * - Tanpa ikon mata: klik teks nama santri untuk melihat detail; klik area kartu
 *   untuk memilih santri.
 * - Menampilkan kartu "Santri yang Terpilih" di bawah daftar secara konsisten
 *   (klik baris untuk detail, atau tekan tombol "Ganti" untuk melepas pilihan).
 */
export const StudentSearchSelector: React.FC<StudentSearchSelectorProps> = ({
  state,
  selectedId,
  onSelect,
  onViewDetail,
  activeOnly = false,
  emptyLabel = 'Tidak ada santri yang sesuai pencarian.',
  maxHeightClass = 'max-h-60',
  gridColsClass = 'grid-cols-1 sm:grid-cols-2',
  showSelectedCard = true,
  selectedLabel = 'Santri yang Terpilih *',
  selectedExtra,
}) => {
  const [query, setQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const {openScanner} = useQrScanner();

  const classMap = useMemo(
    () => new Map(state.classes.map((c) => [c.id, c.name])),
    [state.classes]
  );

  const unpaidCountByStudent = useMemo(() => {
    const map = new Map<string, number>();
    for (const b of state.bills) {
      if (b.status !== 'batal' && getBillRemaining(b) > 0) {
        map.set(b.studentId, (map.get(b.studentId) ?? 0) + 1);
      }
    }
    return map;
  }, [state.bills]);

  const matchingStudents = useMemo(() => {
    const q = query.trim().toLowerCase();
    return state.students
      .filter((s) => (!activeOnly || s.status === 'aktif'))
      .filter(
        (s) =>
          !q ||
          s.fullName.toLowerCase().includes(q) ||
          s.nis.toLowerCase().includes(q) ||
          s.nik.toLowerCase().includes(q)
      )
      .sort((a, b) => {
        if (a.status === 'aktif' && b.status !== 'aktif') return -1;
        if (a.status !== 'aktif' && b.status === 'aktif') return 1;
        return a.fullName.localeCompare(b.fullName, 'id');
      });
  }, [state.students, activeOnly, query]);

  const selectedStudent = useMemo(
    () => (selectedId ? state.students.find((s) => s.id === selectedId) : undefined),
    [selectedId, state.students]
  );

  const hideSearchChrome = searchFocused || query.length > 0;

  return (
    <div className="space-y-3">
      <div className="space-y-2.5">
        <div className="relative">
          {!hideSearchChrome && (
            <Search
              className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--text-muted)]"
              aria-hidden="true"
            />
          )}
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onFocus={() => setSearchFocused(true)}
            onBlur={() => setSearchFocused(false)}
            placeholder={hideSearchChrome ? '' : 'Cari nama, NIK, atau NIS santri'}
            className={`input-pill pr-11 ${hideSearchChrome ? 'pl-4' : 'pl-10'}`}
          />
          <QrScanIconButton
            title="Scan QR untuk pilih santri"
            size="md"
            onClick={() =>
              openScanner({
                title: 'Scan QR Pilih Santri',
                subtitle: 'Arahkan kamera ke kartu atau stiker santri untuk memilih otomatis.',
                onDetected: (student) => {
                  onSelect(student.id);
                  setQuery(student.nis);
                },
              })
            }
            className="absolute right-1.5 top-1/2 -translate-y-1/2"
          />
        </div>

        <div className={`grid ${gridColsClass} gap-2 ${maxHeightClass} overflow-y-auto pr-0.5`}>
          {matchingStudents.length === 0 ? (
            <div className="col-span-full rounded-2xl border border-dashed border-[var(--border)] p-5 text-center text-xs text-[var(--text-muted)]">
              {emptyLabel}
            </div>
          ) : (
            matchingStudents.map((s) => {
              const active = selectedId === s.id;
              const unpaidCnt = unpaidCountByStudent.get(s.id) ?? 0;
              const isArchived = s.status !== 'aktif';
              return (
                <div
                  key={s.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => onSelect(s.id)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onSelect(s.id);
                    }
                  }}
                  className={`rounded-2xl border p-2.5 text-left transition-all cursor-pointer flex items-center gap-2.5 min-w-0 ${
                    active
                      ? 'border-[var(--accent-primary)] bg-[var(--accent-primary-soft)] shadow-sm'
                      : 'border-[var(--border)] bg-[var(--surface-muted)] hover:border-[var(--border-strong)]'
                  }`}
                >
                  {s.photoUrl ? (
                    <img
                      src={s.photoUrl}
                      alt={s.fullName}
                      className="h-10 w-10 shrink-0 rounded-xl object-cover border border-[var(--border)]"
                    />
                  ) : (
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-plum-soft)] font-display text-xs font-bold text-[var(--accent-plum)]">
                      {s.fullName
                        .split(' ')
                        .slice(0, 2)
                        .map((w) => w[0])
                        .join('')}
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onViewDetail(s, e.currentTarget.getBoundingClientRect());
                        }}
                        title={`Klik untuk lihat detail ${s.fullName}`}
                        className="entity-name-link text-xs truncate"
                      >
                        {s.fullName}
                      </button>
                      {isArchived && (
                        <span className="shrink-0 rounded-md bg-[var(--accent-amber-soft)] px-1.5 py-0.5 text-[9px] font-bold uppercase text-[var(--accent-amber)]">
                          {s.status}
                        </span>
                      )}
                    </div>
                    <div className="font-mono text-[10px] text-[var(--text-muted)] truncate">
                      {s.nis} · {classMap.get(s.classId) ?? '-'}
                    </div>
                    <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 font-mono text-[10px] leading-tight text-[var(--text-secondary)] mt-0.5">
                      <span>Deposit {formatIDR(s.depositBalance)}</span>
                      {unpaidCnt > 0 && (
                        <span className="text-[var(--accent-primary)] font-semibold">
                          · {unpaidCnt} belum lunas
                        </span>
                      )}
                    </div>
                  </div>
                  {active && (
                    <CheckCircle2
                      className="h-4 w-4 shrink-0 text-[var(--accent-primary)]"
                      aria-hidden="true"
                    />
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>

      {showSelectedCard && selectedStudent && (() => {
        const unpaidCnt = unpaidCountByStudent.get(selectedStudent.id) ?? 0;
        const isArchived = selectedStudent.status !== 'aktif';
        return (
          <div className="space-y-1.5 animate-fade-rise">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-[var(--text-secondary)]">{selectedLabel}</span>
              <button
                type="button"
                onClick={() => onSelect('')}
                className="inline-flex items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--surface-solid)] px-2.5 py-0.5 text-[10px] font-semibold text-[var(--text-secondary)] hover:border-[var(--accent-danger)] hover:text-[var(--accent-danger)] cursor-pointer transition-colors"
              >
                <X className="h-3 w-3" /> Ganti
              </button>
            </div>
            <div
              role="button"
              tabIndex={0}
              onClick={(e) => onViewDetail(selectedStudent, e.currentTarget.getBoundingClientRect())}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onViewDetail(selectedStudent, e.currentTarget.getBoundingClientRect());
                }
              }}
              title="Klik baris untuk melihat detail santri"
              className="w-full rounded-2xl border border-[var(--accent-primary)]/45 bg-[var(--accent-primary-soft)]/50 p-3 text-left transition-colors hover:border-[var(--accent-primary)] cursor-pointer flex items-center gap-3"
            >
              {selectedStudent.photoUrl ? (
                <img
                  src={selectedStudent.photoUrl}
                  alt={selectedStudent.fullName}
                  className="h-10 w-10 shrink-0 rounded-xl object-cover border border-[var(--border)]"
                />
              ) : (
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-plum-soft)] font-display text-xs font-bold text-[var(--accent-plum)]">
                  {selectedStudent.fullName
                    .split(' ')
                    .slice(0, 2)
                    .map((w) => w[0])
                    .join('')}
                </div>
              )}
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="text-xs font-bold text-[var(--text-primary)] truncate">
                    {selectedStudent.fullName}
                  </span>
                  {isArchived && (
                    <span className="shrink-0 rounded-md bg-[var(--accent-amber-soft)] px-1.5 py-0.5 text-[9px] font-bold uppercase text-[var(--accent-amber)]">
                      {selectedStudent.status}
                    </span>
                  )}
                </div>
                <div className="font-mono text-[10.5px] text-[var(--text-muted)] truncate">
                  {selectedStudent.nis} · {classMap.get(selectedStudent.classId) ?? '-'}
                </div>
                <div className="flex flex-wrap items-center gap-x-1.5 font-mono text-[10.5px] text-[var(--text-secondary)] mt-0.5">
                  <span>Deposit {formatIDR(selectedStudent.depositBalance)}</span>
                  {unpaidCnt > 0 && (
                    <span className="text-[var(--accent-primary)] font-semibold">
                      · {unpaidCnt} belum lunas
                    </span>
                  )}
                </div>
              </div>
              <span className="text-[10px] font-semibold text-[var(--accent-primary)] shrink-0">
                Detail
              </span>
            </div>
            {selectedExtra}
          </div>
        );
      })()}
    </div>
  );
};
