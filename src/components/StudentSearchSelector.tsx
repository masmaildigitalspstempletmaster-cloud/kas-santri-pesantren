import React, {useMemo, useState} from 'react';
import {Eye, Search} from 'lucide-react';
import type {AppStateSnapshot, Student} from '../types';
import {formatIDR, getBillRemaining} from '../lib/format';

interface StudentSearchSelectorProps {
  state: AppStateSnapshot;
  selectedId: string;
  onSelect: (studentId: string) => void;
  onViewDetail: (student: Student) => void;
  activeOnly?: boolean;
  emptyLabel?: string;
  maxHeightClass?: string;
  gridColsClass?: string;
}

/**
 * Pemilih santri dengan format kartu seragam seperti halaman Catat Pembayaran:
 * - Pencarian berdasarkan Nama, NIK, atau NIS (ikon kaca pembesar & placeholder
 *   hilang otomatis saat fokus atau terisi agar tidak saling menimpa).
 * - Kartu menampilkan foto (atau inisial), nama, badge status bila arsip,
 *   NIS · Kelas, saldo Deposit, jumlah tagihan belum lunas, dan tombol ikon mata.
 */
export const StudentSearchSelector: React.FC<StudentSearchSelectorProps> = ({
  state,
  selectedId,
  onSelect,
  onViewDetail,
  activeOnly = false,
  emptyLabel = 'Tidak ada santri yang sesuai pencarian.',
  maxHeightClass = 'max-h-72',
  gridColsClass = 'grid-cols-1 sm:grid-cols-2',
}) => {
  const [query, setQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);

  const classMap = useMemo(
    () => new Map(state.classes.map((c) => [c.id, c.name])),
    [state.classes]
  );

  const unpaidCountByStudent = useMemo(() => {
    const map = new Map<string, number>();
    for (const b of state.bills) {
      if (getBillRemaining(b) > 0) {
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

  const hideSearchChrome = searchFocused || query.length > 0;

  return (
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
          className={`input-pill ${hideSearchChrome ? 'pl-4' : 'pl-10'}`}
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
                className={`rounded-2xl border p-2.5 text-left transition-all cursor-pointer flex items-center gap-2.5 ${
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
                    <span className="text-xs font-semibold text-[var(--text-primary)] truncate">
                      {s.fullName}
                    </span>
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
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onViewDetail(s);
                  }}
                  title={`Lihat detail ${s.fullName}`}
                  aria-label={`Lihat detail ${s.fullName}`}
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--surface)] text-[var(--text-secondary)] hover:text-[var(--accent-primary)] hover:border-[var(--accent-primary)] cursor-pointer transition-colors"
                >
                  <Eye className="h-3.5 w-3.5" />
                </button>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
