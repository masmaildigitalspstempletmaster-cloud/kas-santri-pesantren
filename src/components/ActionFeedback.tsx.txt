import React, {createContext, useCallback, useContext, useRef, useState} from 'react';
import {AlertCircle, CheckCircle2, Inbox, Info, Loader2} from 'lucide-react';
import {MagneticButton} from './MotionUI';

export type ToastTone = 'success' | 'error' | 'info';

interface ToastItem {
  id: string;
  message: string;
  tone: ToastTone;
}

interface ActionFeedbackContextValue {
  notify: (message: string, tone?: ToastTone) => void;
  runAction: <T>(
    label: string,
    fn: () => Promise<T> | T,
    opts?: {
      successMessage?: string;
      errorMessage?: string;
      overlay?: boolean;
    }
  ) => Promise<{ok: boolean; data?: T; error?: string}>;
  overlayMessage: string | null;
  busy: boolean;
}

const ActionFeedbackContext = createContext<ActionFeedbackContextValue | null>(null);

export const ActionFeedbackProvider: React.FC<{children: React.ReactNode}> = ({children}) => {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [overlayMessage, setOverlayMessage] = useState<string | null>(null);
  const [pendingCount, setPendingCount] = useState(0);
  const counterRef = useRef(0);

  const notify = useCallback((message: string, tone: ToastTone = 'success') => {
    const id = `toast-${Date.now()}-${++counterRef.current}`;
    setToasts((prev) => [...prev.slice(-2), {id, message, tone}]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, tone === 'error' ? 4500 : 3200);
  }, []);

  const runAction = useCallback(
    async <T,>(
      label: string,
      fn: () => Promise<T> | T,
      opts?: {
        successMessage?: string;
        errorMessage?: string;
        overlay?: boolean;
      }
    ): Promise<{ok: boolean; data?: T; error?: string}> => {
      setPendingCount((c) => c + 1);
      if (opts?.overlay) setOverlayMessage(label);
      try {
        const result = await Promise.resolve(fn());
        if (opts?.successMessage) notify(opts.successMessage, 'success');
        return {ok: true, data: result};
      } catch (err) {
        const msg =
          opts?.errorMessage ||
          (err instanceof Error && err.message ? err.message : 'Terjadi kesalahan saat memproses data.');
        notify(msg, 'error');
        return {ok: false, error: msg};
      } finally {
        setPendingCount((c) => Math.max(0, c - 1));
        if (opts?.overlay) setOverlayMessage(null);
      }
    },
    [notify]
  );

  return (
    <ActionFeedbackContext.Provider
      value={{notify, runAction, overlayMessage, busy: pendingCount > 0}}
    >
      {children}

      {/* Global Loading Overlay (hanya aktif untuk operasi panjang seperti upload / verifikasi) */}
      {overlayMessage && (
        <div
          role="status"
          aria-live="polite"
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/45 backdrop-blur-sm animate-backdrop no-print"
        >
          <div className="bento-card px-6 py-5 flex items-center gap-3.5 max-w-sm mx-4 shadow-2xl">
            <Loader2 className="h-5 w-5 animate-spin text-[var(--accent-primary)] shrink-0" />
            <div className="min-w-0">
              <div className="text-sm font-semibold text-[var(--text-primary)]">{overlayMessage}</div>
              <div className="text-[11px] text-[var(--text-muted)]">Mohon tunggu sebentar...</div>
            </div>
          </div>
        </div>
      )}

      {/* Toast Notification Stack */}
      <div
        aria-live="polite"
        className="fixed top-4 right-4 left-4 sm:left-auto z-[80] flex flex-col gap-2 sm:max-w-sm pointer-events-none no-print"
      >
        {toasts.map((t) => {
          const styles =
            t.tone === 'success'
              ? 'bg-[var(--accent-mint)] text-[var(--accent-mint-text)]'
              : t.tone === 'error'
                ? 'bg-[var(--accent-danger)] text-white'
                : 'bg-[var(--surface-solid)] text-[var(--text-primary)] border border-[var(--border-strong)]';
          const icon =
            t.tone === 'success' ? (
              <CheckCircle2 className="h-4 w-4 shrink-0" />
            ) : t.tone === 'error' ? (
              <AlertCircle className="h-4 w-4 shrink-0" />
            ) : (
              <Info className="h-4 w-4 shrink-0 text-[var(--accent-primary)]" />
            );
          return (
            <div
              key={t.id}
              className={`pointer-events-auto flex items-center gap-2.5 rounded-2xl px-4 py-3 text-xs font-semibold shadow-xl animate-fade-rise ${styles}`}
            >
              {icon}
              <span className="leading-snug">{t.message}</span>
            </div>
          );
        })}
      </div>
    </ActionFeedbackContext.Provider>
  );
};

export function useActionFeedback(): ActionFeedbackContextValue {
  const ctx = useContext(ActionFeedbackContext);
  if (!ctx) {
    return {
      notify: () => {},
      runAction: async (_label, fn) => {
        try {
          const data = await Promise.resolve(fn());
          return {ok: true, data};
        } catch (err) {
          return {ok: false, error: err instanceof Error ? err.message : 'Gagal'};
        }
      },
      overlayMessage: null,
      busy: false,
    };
  }
  return ctx;
}

/* AsyncButton — Tombol dengan spinner loading & pencegahan klik ganda */
interface AsyncButtonProps extends React.ComponentProps<typeof MagneticButton> {
  loading?: boolean;
  loadingText?: string;
}

export const AsyncButton: React.FC<AsyncButtonProps> = ({
  loading = false,
  loadingText = 'Memproses...',
  disabled,
  children,
  ...rest
}) => (
  <MagneticButton disabled={disabled || loading} {...rest}>
    {loading ? (
      <>
        <Loader2 className="h-4 w-4 animate-spin shrink-0" />
        <span>{loadingText}</span>
      </>
    ) : (
      children
    )}
  </MagneticButton>
);

/* Reusable Empty State */
export const EmptyState: React.FC<{
  title: string;
  description?: string;
  icon?: React.ReactNode;
  action?: React.ReactNode;
}> = ({title, description, icon, action}) => (
  <div className="py-10 px-4 text-center flex flex-col items-center justify-center gap-2">
    <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--surface-muted)] text-[var(--text-muted)]">
      {icon ?? <Inbox className="h-6 w-6" />}
    </span>
    <div className="font-display text-sm font-bold text-[var(--text-primary)]">{title}</div>
    {description && (
      <p className="text-xs text-[var(--text-muted)] max-w-sm leading-relaxed">{description}</p>
    )}
    {action && <div className="mt-2">{action}</div>}
  </div>
);

/* Reusable Loading State */
export const LoadingState: React.FC<{label?: string}> = ({label = 'Memuat data...'}) => (
  <div className="py-10 px-4 flex flex-col items-center justify-center gap-2.5 text-xs text-[var(--text-muted)]">
    <Loader2 className="h-5 w-5 animate-spin text-[var(--accent-primary)]" />
    <span>{label}</span>
  </div>
);
