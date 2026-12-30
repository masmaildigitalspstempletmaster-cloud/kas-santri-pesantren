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
  beginSaving: (label?: string) => void;
  endSaving: () => void;
  overlayMessage: string | null;
  busy: boolean;
}

const ActionFeedbackContext = createContext<ActionFeedbackContextValue | null>(null);

export const ActionFeedbackProvider: React.FC<{children: React.ReactNode}> = ({children}) => {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [overlayMessage, setOverlayMessage] = useState<string | null>(null);
  const [pendingCount, setPendingCount] = useState(0);
  const [savingCount, setSavingCount] = useState(0);
  const counterRef = useRef(0);

  const notify = useCallback((message: string, tone: ToastTone = 'success') => {
    const id = `toast-${Date.now()}-${++counterRef.current}`;
    setToasts((prev) => [...prev.slice(-2), {id, message, tone}]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, tone === 'error' ? 4800 : 3400);
  }, []);

  const beginSaving = useCallback((label = 'Menyimpan perubahan...') => {
    setSavingCount((c) => c + 1);
    setOverlayMessage(label);
  }, []);

  const endSaving = useCallback(() => {
    setSavingCount((c) => {
      const next = Math.max(0, c - 1);
      if (next === 0) setOverlayMessage(null);
      return next;
    });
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
      if (opts?.overlay) beginSaving(label);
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
        if (opts?.overlay) endSaving();
      }
    },
    [notify, beginSaving, endSaving]
  );

  const activeOverlay = savingCount > 0 ? overlayMessage || 'Menyimpan perubahan...' : overlayMessage;

  return (
    <ActionFeedbackContext.Provider
      value={{
        notify,
        runAction,
        beginSaving,
        endSaving,
        overlayMessage: activeOverlay,
        busy: pendingCount > 0 || savingCount > 0,
      }}
    >
      {children}

      {/* Global Translucent Blurred Saving / Processing Overlay */}
      {activeOverlay && (
        <div
          role="status"
          aria-live="assertive"
          aria-busy="true"
          className="fixed inset-0 z-[90] flex items-center justify-center bg-[var(--canvas)]/60 backdrop-blur-md animate-backdrop no-print"
        >
          <div className="page-glass-hero px-6 py-5 flex flex-col items-center text-center gap-3 max-w-xs w-[86vw] shadow-2xl border border-[var(--border-strong)]">
            <div className="relative flex h-12 w-12 items-center justify-center">
              <div
                aria-hidden="true"
                className="absolute inset-0 rounded-2xl opacity-30 blur-sm"
                style={{background: 'linear-gradient(135deg, var(--accent-primary), var(--accent-mint))'}}
              />
              <div className="relative flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--accent-primary-soft)] text-[var(--accent-primary)] border border-[var(--glass-tile-border)]">
                <Loader2 className="h-6 w-6 animate-spin" />
              </div>
            </div>
            <div className="min-w-0 space-y-1">
              <div className="font-display text-sm font-bold text-[var(--text-primary)]">{activeOverlay}</div>
              <div className="text-[11px] text-[var(--text-muted)]">
                Mohon tunggu sebentar, data sedang diproses.
              </div>
            </div>
            <div className="h-1.5 w-40 overflow-hidden rounded-full bg-[var(--surface-muted)] border border-[var(--border)]">
              <div
                className="h-full w-1/2 rounded-full animate-loader-shimmer"
                style={{background: 'linear-gradient(90deg, var(--accent-primary), var(--accent-mint))'}}
              />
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
              onClick={() => setToasts((prev) => prev.filter((item) => item.id !== t.id))}
              role="status"
              className={`pointer-events-auto cursor-pointer flex items-center gap-2.5 rounded-2xl px-4 py-3 text-xs font-semibold shadow-xl toast-enter ${styles}`}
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
      beginSaving: () => {},
      endSaving: () => {},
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
