import React from 'react';
import type {Student} from '../types';

interface StudentIdentityCellProps {
  student?: Student;
  fallbackName: string;
  subtitle?: string;
  onInspect?: (rect: DOMRect) => void;
  size?: 'sm' | 'md';
}

/**
 * Sel identitas santri standar untuk seluruh tabel (Data Santri, Tagihan,
 * Deposit, Keringanan, Riwayat Transaksi/Pembatalan, Laporan):
 * - Foto santri (atau inisial bulat)
 * - Baris 1: Nama santri (bisa diklik langsung untuk detail, tanpa ikon mata)
 * - Baris 2: NIS · Kelas (atau subtitle kustom)
 */
export const StudentIdentityCell: React.FC<StudentIdentityCellProps> = ({
  student,
  fallbackName,
  subtitle,
  onInspect,
  size = 'sm',
}) => {
  const displayName = student?.fullName || fallbackName || '-';
  const initials = displayName
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0])
    .join('')
    .toUpperCase();
  const dimClass = size === 'md' ? 'h-10 w-10 rounded-2xl' : 'h-8 w-8 rounded-xl';

  return (
    <div className="flex items-center gap-2.5 min-w-0">
      {student?.photoUrl ? (
        <img
          src={student.photoUrl}
          alt={displayName}
          className={`${dimClass} shrink-0 object-cover border border-[var(--border)]`}
        />
      ) : (
        <div
          className={`flex ${dimClass} shrink-0 items-center justify-center bg-[var(--accent-plum-soft)] font-display text-[11px] font-bold text-[var(--accent-plum)]`}
        >
          {initials || '?'}
        </div>
      )}
      <div className="min-w-0 flex-1">
        {onInspect ? (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onInspect(e.currentTarget.getBoundingClientRect());
            }}
            title={`Klik untuk lihat detail ${displayName}`}
            className="entity-name-link text-xs truncate block"
          >
            {displayName}
          </button>
        ) : (
          <div className="font-medium text-xs text-[var(--text-primary)] truncate">
            {displayName}
          </div>
        )}
        {subtitle && (
          <div className="font-mono text-[10px] text-[var(--text-muted)] truncate mt-0.5">
            {subtitle}
          </div>
        )}
      </div>
    </div>
  );
};
