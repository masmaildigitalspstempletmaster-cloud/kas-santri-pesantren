import React, {useEffect} from 'react';
import {createPortal} from 'react-dom';
import {
  CalendarPlus,
  Edit3,
  FilePlus2,
  FolderPlus,
  Plus,
  Send,
} from 'lucide-react';

export type TagihanFabActionId =
  | 'manual'
  | 'bulanan'
  | 'terbit_bulanan'
  | 'katalog'
  | 'terbit_nonbulanan'
  | 'ubah_nominal';

interface FabOption {
  id: TagihanFabActionId;
  label: string;
  description: string;
  icon: React.ReactNode;
  accentClass: string;
}

const FAB_OPTIONS: FabOption[] = [
  {
    id: 'manual',
    label: 'Tagihan Satuan',
    description: 'Catat denda atau tagihan khusus satu santri',
    icon: <FilePlus2 className="h-4 w-4" />,
    accentClass: 'bg-[var(--accent-primary-soft)] text-[var(--accent-primary)]',
  },
  {
    id: 'bulanan',
    label: 'Aturan Bulanan',
    description: 'Atur SPP, uang makan, atau iuran rutin',
    icon: <CalendarPlus className="h-4 w-4" />,
    accentClass: 'bg-[var(--accent-mint)]/15 text-[var(--accent-mint)]',
  },
  {
    id: 'terbit_bulanan',
    label: 'Terbitkan Tagihan Bulanan',
    description: 'Terbitkan iuran bulanan resmi ke santri sasaran',
    icon: <Send className="h-4 w-4" />,
    accentClass: 'bg-[var(--accent-mint-soft)] text-[var(--accent-mint)]',
  },
  {
    id: 'katalog',
    label: 'Katalog Nonbulanan',
    description: 'Tambah jenis biaya sekali bayar',
    icon: <FolderPlus className="h-4 w-4" />,
    accentClass: 'bg-[var(--accent-plum-soft)] text-[var(--accent-plum)]',
  },
  {
    id: 'terbit_nonbulanan',
    label: 'Terbitkan Nonbulanan',
    description: 'Tugaskan biaya katalog ke banyak santri',
    icon: <Send className="h-4 w-4" />,
    accentClass: 'bg-[var(--accent-amber-soft)] text-[var(--accent-amber)]',
  },
  {
    id: 'ubah_nominal',
    label: 'Ubah Nominal',
    description: 'Sesuaikan tarif bulanan atau nonbulanan',
    icon: <Edit3 className="h-4 w-4" />,
    accentClass: 'bg-[var(--accent-danger-soft)] text-[var(--accent-danger)]',
  },
];

interface TagihanFabMenuProps {
  open: boolean;
  onToggle: () => void;
  onClose: () => void;
  onSelect: (action: TagihanFabActionId) => void;
}

export const TagihanFabMenu: React.FC<TagihanFabMenuProps> = ({
  open,
  onToggle,
  onClose,
  onSelect,
}) => {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (typeof document === 'undefined') return null;

  return createPortal(
    <>
      {open && (
        <div
          aria-hidden="true"
          onClick={onClose}
          className="fixed inset-0 z-40 bg-black/35 backdrop-blur-[2px] animate-backdrop no-print"
        />
      )}

      <div className="fixed bottom-[calc(5.25rem+env(safe-area-inset-bottom))] right-4 md:bottom-6 md:right-6 z-50 flex flex-col items-end gap-2.5 no-print">
        {open && (
          <div
            role="menu"
            aria-label="Pilihan formulir tagihan"
            className="flex flex-col items-end gap-2 pb-1"
          >
            {FAB_OPTIONS.map((opt, idx) => (
              <button
                key={opt.id}
                role="menuitem"
                type="button"
                onClick={() => {
                  onClose();
                  onSelect(opt.id);
                }}
                style={{animationDelay: `${(FAB_OPTIONS.length - 1 - idx) * 35}ms`}}
                className="fab-item-enter group flex items-center gap-3 rounded-2xl border border-[var(--border-strong)] bg-[var(--sheet-bg)] px-3.5 py-2.5 text-left shadow-xl backdrop-blur-xl transition-transform duration-150 hover:-translate-x-1 active:scale-[0.98] cursor-pointer max-w-[calc(100vw-2.5rem)]"
              >
                <div className="min-w-0">
                  <div className="text-xs font-bold text-[var(--text-primary)] whitespace-nowrap">
                    {opt.label}
                  </div>
                  <div className="text-[10px] text-[var(--text-muted)] whitespace-nowrap hidden sm:block">
                    {opt.description}
                  </div>
                </div>
                <span
                  className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl transition-transform duration-200 group-hover:scale-110 ${opt.accentClass}`}
                >
                  {opt.icon}
                </span>
              </button>
            ))}
          </div>
        )}

        <button
          type="button"
          onClick={onToggle}
          aria-expanded={open}
          aria-haspopup="menu"
          aria-label={open ? 'Tutup menu kelola tagihan' : 'Buka menu tambah dan kelola tagihan'}
          className={`fab-trigger relative flex h-14 w-14 items-center justify-center rounded-full shadow-xl border cursor-pointer transition-all duration-200 ${
            open
              ? 'bg-[var(--surface-solid)] text-[var(--text-primary)] border-[var(--border-strong)] scale-105'
              : 'bg-[var(--nav-active-bg)] text-[var(--nav-active-text)] border-white/20 hover:scale-105 active:scale-95'
          }`}
        >
          <Plus
            className={`h-6 w-6 transition-transform duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] ${
              open ? 'rotate-45' : 'rotate-0'
            }`}
          />
        </button>
      </div>
    </>,
    document.body
  );
};
