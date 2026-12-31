import React, {useEffect} from 'react';
import {createPortal} from 'react-dom';
import {Plus} from 'lucide-react';

export interface FloatingFabOption {
  id: string;
  label: string;
  description?: string;
  icon: React.ReactNode;
  accentClass?: string;
}

interface FloatingActionButtonProps {
  /** Jika options kosong/tidak diberikan, tombol + langsung memicu onSingleClick */
  onSingleClick?: () => void;
  /** Jika options diisi, klik tombol + membuka menu pilihan dengan animasi seperti TagihanFabMenu */
  options?: FloatingFabOption[];
  open?: boolean;
  onToggle?: () => void;
  onClose?: () => void;
  onSelect?: (optionId: string) => void;
  ariaLabel?: string;
  icon?: React.ReactNode;
  className?: string;
}

/**
 * Tombol aksi mengambang (+) seragam di seluruh halaman (sama persis desain &
 * animasinya dengan TagihanFabMenu).
 * Menggunakan createPortal(..., document.body) agar posisi fixed tidak ikut
 * tergulir oleh nested scroll container.
 */
export const FloatingActionButton: React.FC<FloatingActionButtonProps> = ({
  onSingleClick,
  options,
  open = false,
  onToggle,
  onClose,
  onSelect,
  ariaLabel = 'Tambah data baru',
  icon,
  className = '',
}) => {
  const hasMenu = Boolean(options && options.length > 0);

  useEffect(() => {
    if (!hasMenu || !open || !onClose) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [hasMenu, open, onClose]);

  if (typeof document === 'undefined') return null;

  return createPortal(
    <>
      {hasMenu && open && (
        <div
          aria-hidden="true"
          onClick={onClose}
          className="fixed inset-0 z-40 bg-black/35 backdrop-blur-[2px] animate-backdrop no-print"
        />
      )}

      <div
        className={`fixed bottom-[calc(5.25rem+env(safe-area-inset-bottom))] right-4 md:bottom-6 md:right-6 z-50 flex flex-col items-end gap-2.5 no-print ${className}`}
      >
        {hasMenu && open && options && (
          <div
            role="menu"
            aria-label={ariaLabel}
            className="flex flex-col items-end gap-2 pb-1"
          >
            {options.map((opt, idx) => (
              <button
                key={opt.id}
                role="menuitem"
                type="button"
                onClick={() => {
                  onClose?.();
                  onSelect?.(opt.id);
                }}
                style={{animationDelay: `${(options.length - 1 - idx) * 35}ms`}}
                className="fab-item-enter group flex items-center gap-3 rounded-2xl border border-[var(--border-strong)] bg-[var(--sheet-bg)] px-3.5 py-2.5 text-left shadow-xl backdrop-blur-xl transition-transform duration-150 hover:-translate-x-1 active:scale-[0.98] cursor-pointer max-w-[calc(100vw-2.5rem)]"
              >
                <div className="min-w-0">
                  <div className="text-xs font-bold text-[var(--text-primary)] whitespace-nowrap">
                    {opt.label}
                  </div>
                  {opt.description && (
                    <div className="text-[10px] text-[var(--text-muted)] whitespace-nowrap hidden sm:block">
                      {opt.description}
                    </div>
                  )}
                </div>
                <span
                  className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl transition-transform duration-200 group-hover:scale-110 ${
                    opt.accentClass ?? 'bg-[var(--accent-primary-soft)] text-[var(--accent-primary)]'
                  }`}
                >
                  {opt.icon}
                </span>
              </button>
            ))}
          </div>
        )}

        <button
          type="button"
          onClick={() => {
            if (hasMenu) onToggle?.();
            else onSingleClick?.();
          }}
          aria-expanded={hasMenu ? open : undefined}
          aria-haspopup={hasMenu ? 'menu' : undefined}
          aria-label={ariaLabel}
          title={ariaLabel}
          className={`fab-trigger relative flex h-14 w-14 items-center justify-center rounded-full shadow-xl border cursor-pointer transition-all duration-200 ${
            hasMenu && open
              ? 'bg-[var(--surface-solid)] text-[var(--text-primary)] border-[var(--border-strong)] scale-105'
              : 'bg-[var(--nav-active-bg)] text-[var(--nav-active-text)] border-white/20 hover:scale-105 active:scale-95'
          }`}
        >
          {icon ?? (
            <Plus
              className={`h-6 w-6 transition-transform duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] ${
                hasMenu && open ? 'rotate-45' : 'rotate-0'
              }`}
            />
          )}
        </button>
      </div>
    </>,
    document.body
  );
};
