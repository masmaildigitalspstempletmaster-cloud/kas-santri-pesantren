import React, {createContext, useCallback, useContext, useEffect, useRef, useState} from 'react';
import jsQR from 'jsqr';
import {
  Camera,
  CameraOff,
  Flashlight,
  FlashlightOff,
  ImageUp,
  Keyboard,
  Loader2,
  QrCode,
  ScanLine,
  SwitchCamera,
} from 'lucide-react';
import type {Student} from '../types';
import {describeQrMatch, resolveStudentFromQr, type QrMatchField} from '../lib/qrScanner';
import {BottomSheet} from './MotionUI';

export interface QrScanOptions {
  /** Judul panel pemindai (mis. "Scan QR untuk Pembayaran") */
  title?: string;
  /** Keterangan singkat di bawah judul */
  subtitle?: string;
  /** Callback saat santri berhasil dikenali */
  onDetected: (student: Student, matchedBy: QrMatchField) => void;
}

interface QrScannerContextValue {
  openScanner: (options: QrScanOptions) => void;
  closeScanner: () => void;
}

const QrScannerContext = createContext<QrScannerContextValue | null>(null);

export function useQrScanner(): QrScannerContextValue {
  const ctx = useContext(QrScannerContext);
  if (!ctx) {
    return {
      openScanner: () => undefined,
      closeScanner: () => undefined,
    };
  }
  return ctx;
}

/** Bunyi beep singkat & halus saat QR berhasil terbaca (tanpa aset eksternal) */
function playScanSuccessChime() {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as {webkitAudioContext?: typeof AudioContext}).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(880, ctx.currentTime);
    osc.frequency.setValueAtTime(1174.66, ctx.currentTime + 0.06);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.18);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.19);
    window.setTimeout(() => void ctx.close(), 300);
  } catch {
    // Abaikan jika browser memblokir AudioContext
  }
}

interface NativeBarcodeDetector {
  detect: (source: ImageBitmapSource) => Promise<Array<{rawValue?: string}>>;
}

interface NativeBarcodeDetectorCtor {
  new (opts?: {formats?: string[]}): NativeBarcodeDetector;
}

export const QrScannerProvider: React.FC<{
  students: readonly Student[];
  notify?: (message: string, tone?: 'info' | 'success' | 'error') => void;
  children: React.ReactNode;
}> = ({students, notify, children}) => {
  const [activeOptions, setActiveOptions] = useState<QrScanOptions | null>(null);
  const studentsRef = useRef<readonly Student[]>(students);
  studentsRef.current = students;

  const openScanner = useCallback((options: QrScanOptions) => {
    setActiveOptions(options);
  }, []);

  const closeScanner = useCallback(() => {
    setActiveOptions(null);
  }, []);

  const handleResolved = useCallback(
    (student: Student, matchedBy: QrMatchField) => {
      playScanSuccessChime();
      try {
        navigator.vibrate?.(60);
      } catch {
        // ignore
      }
      notify?.(
        `Santri ditemukan via ${describeQrMatch(matchedBy)}: ${student.fullName} (${student.nis}).`,
        'success'
      );
      const cb = activeOptions?.onDetected;
      setActiveOptions(null);
      cb?.(student, matchedBy);
    },
    [activeOptions, notify]
  );

  return (
    <QrScannerContext.Provider value={{openScanner, closeScanner}}>
      {children}
      <QrScannerModal
        open={Boolean(activeOptions)}
        title={activeOptions?.title ?? 'Scan QR Kartu Santri'}
        subtitle={
          activeOptions?.subtitle ??
          'Arahkan kamera ke kode QR pada kartu/stiker santri, unggah foto QR, atau ketik NIS.'
        }
        studentsRef={studentsRef}
        onClose={closeScanner}
        onResolved={handleResolved}
      />
    </QrScannerContext.Provider>
  );
};

interface QrScannerModalProps {
  open: boolean;
  title: string;
  subtitle: string;
  studentsRef: React.MutableRefObject<readonly Student[]>;
  onClose: () => void;
  onResolved: (student: Student, matchedBy: QrMatchField) => void;
}

const QrScannerModal: React.FC<QrScannerModalProps> = ({
  open,
  title,
  subtitle,
  studentsRef,
  onClose,
  onResolved,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const handledRef = useRef(false);
  const rafTimerRef = useRef<number | null>(null);
  const onResolvedRef = useRef(onResolved);
  onResolvedRef.current = onResolved;

  const [cameraState, setCameraState] = useState<'idle' | 'starting' | 'active' | 'error'>('idle');
  const [cameraError, setCameraError] = useState('');
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [retryNonce, setRetryNonce] = useState(0);
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [manualInput, setManualInput] = useState('');
  const [feedback, setFeedback] = useState<{tone: 'error' | 'info'; text: string} | null>(null);
  const [decodingImage, setDecodingImage] = useState(false);

  const stopCamera = useCallback(() => {
    if (rafTimerRef.current !== null) {
      window.clearInterval(rafTimerRef.current);
      rafTimerRef.current = null;
    }
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setTorchSupported(false);
    setTorchOn(false);
  }, []);

  const tryMatchRaw = useCallback((rawValue: string, sourceLabel: string) => {
    if (!rawValue || handledRef.current) return false;
    const result = resolveStudentFromQr(rawValue, studentsRef.current);
    if (result) {
      handledRef.current = true;
      setFeedback(null);
      stopCamera();
      onResolvedRef.current(result.student, result.matchedBy);
      return true;
    }
    setFeedback({
      tone: 'error',
      text: `Kode "${rawValue.slice(0, 42)}${rawValue.length > 42 ? '…' : ''}" dari ${sourceLabel} tidak cocok dengan data santri mana pun.`,
    });
    return false;
  }, [stopCamera, studentsRef]);

  useEffect(() => {
    if (!open) {
      stopCamera();
      setCameraState('idle');
      setCameraError('');
      setFeedback(null);
      setManualInput('');
      handledRef.current = false;
      return;
    }

    handledRef.current = false;
    setFeedback(null);

    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setCameraState('error');
      setCameraError('Browser ini tidak mendukung akses kamera langsung. Gunakan tombol Pilih Foto QR atau ketik NIS di bawah.');
      return;
    }

    let cancelled = false;
    setCameraState('starting');
    setCameraError('');

    (async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: {ideal: facingMode},
            width: {ideal: 1280},
            height: {ideal: 720},
          },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;

        const videoTrack = stream.getVideoTracks()[0];
        if (videoTrack && typeof videoTrack.getCapabilities === 'function') {
          const caps = videoTrack.getCapabilities() as MediaTrackCapabilities & {torch?: boolean};
          setTorchSupported(Boolean(caps.torch));
        }

        const video = videoRef.current;
        if (!video) return;
        video.srcObject = stream;
        await video.play();
        if (cancelled) return;
        setCameraState('active');

        const DetectorCtor = (window as unknown as {BarcodeDetector?: NativeBarcodeDetectorCtor}).BarcodeDetector;
        let nativeDetector: NativeBarcodeDetector | null = null;
        if (DetectorCtor) {
          try {
            nativeDetector = new DetectorCtor({formats: ['qr_code']});
          } catch {
            nativeDetector = null;
          }
        }

        let lastUnknownRaw = '';
        let scanning = false;

        rafTimerRef.current = window.setInterval(async () => {
          if (cancelled || handledRef.current || scanning) return;
          const v = videoRef.current;
          const c = canvasRef.current;
          if (!v || v.readyState < 2 || v.videoWidth === 0 || v.videoHeight === 0) return;

          scanning = true;
          try {
            let decoded: string | null = null;

            if (nativeDetector) {
              try {
                const hits = await nativeDetector.detect(v);
                if (hits && hits.length > 0 && hits[0].rawValue) {
                  decoded = hits[0].rawValue;
                }
              } catch {
                nativeDetector = null;
              }
            }

            if (!decoded && c) {
              const targetW = Math.min(640, v.videoWidth);
              const scale = targetW / v.videoWidth;
              const targetH = Math.round(v.videoHeight * scale);
              c.width = targetW;
              c.height = targetH;
              const ctx = c.getContext('2d', {willReadFrequently: true});
              if (ctx) {
                ctx.drawImage(v, 0, 0, targetW, targetH);
                const imgData = ctx.getImageData(0, 0, targetW, targetH);
                const hit = jsQR(imgData.data, imgData.width, imgData.height, {
                  inversionAttempts: 'attemptBoth',
                });
                if (hit?.data) {
                  decoded = hit.data;
                }
              }
            }

            if (decoded && decoded !== lastUnknownRaw) {
              const matched = tryMatchRaw(decoded, 'kamera');
              if (!matched) {
                lastUnknownRaw = decoded;
              }
            }
          } finally {
            scanning = false;
          }
        }, 180);
      } catch (err) {
        if (cancelled) return;
        setCameraState('error');
        const name = err instanceof DOMException ? err.name : '';
        if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
          setCameraError('Izin kamera ditolak. Aktifkan izin kamera di browser, atau gunakan Pilih Foto QR / ketik NIS.');
        } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
          setCameraError('Kamera tidak ditemukan di perangkat ini. Gunakan Pilih Foto QR atau ketik NIS.');
        } else {
          setCameraError('Kamera tidak bisa dibuka saat ini. Pastikan halaman dibuka via HTTPS atau gunakan Pilih Foto QR.');
        }
      }
    })();

    return () => {
      cancelled = true;
      stopCamera();
    };
  }, [open, facingMode, retryNonce, stopCamera, tryMatchRaw]);

  const toggleTorch = async () => {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track) return;
    const next = !torchOn;
    try {
      await track.applyConstraints({
        advanced: [{torch: next} as MediaTrackConstraintSet],
      });
      setTorchOn(next);
    } catch {
      setFeedback({tone: 'info', text: 'Lampu kilat tidak didukung oleh kamera ini.'});
    }
  };

  const handleImageFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setDecodingImage(true);
    setFeedback(null);
    try {
      const bitmapUrl = URL.createObjectURL(file);
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('Gagal membaca file gambar.'));
        el.src = bitmapUrl;
      });
      try {
        const canvas = document.createElement('canvas');
        const maxSide = 1400;
        const scale = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
        canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
        canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
        const ctx = canvas.getContext('2d', {willReadFrequently: true});
        if (!ctx) throw new Error('Kanvas gambar tidak tersedia.');
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const hit = jsQR(imgData.data, imgData.width, imgData.height, {
          inversionAttempts: 'attemptBoth',
        });
        if (!hit?.data) {
          setFeedback({
            tone: 'error',
            text: 'Kode QR tidak terdeteksi di gambar. Pastikan foto cukup terang, fokus, dan tidak terpotong.',
          });
        } else {
          tryMatchRaw(hit.data, 'foto QR');
        }
      } finally {
        URL.revokeObjectURL(bitmapUrl);
      }
    } catch (err) {
      setFeedback({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Gagal memproses gambar QR.',
      });
    } finally {
      setDecodingImage(false);
    }
  };

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const raw = manualInput.trim();
    if (!raw) {
      setFeedback({tone: 'info', text: 'Masukkan kode QR, NIS, atau nama lengkap santri.'});
      return;
    }
    tryMatchRaw(raw, 'input manual');
  };

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title={title}
      subtitle={subtitle}
      maxWidthClass="max-w-lg"
    >
      <div className="space-y-4">
        {/* AREA KAMERA */}
        <div className="relative aspect-[4/3] w-full overflow-hidden rounded-2xl border border-[var(--border-strong)] bg-[#0f0b12]">
          <video
            ref={videoRef}
            playsInline
            muted
            autoPlay
            className={`h-full w-full object-cover ${cameraState === 'active' ? 'opacity-100' : 'opacity-0'}`}
          />
          <canvas ref={canvasRef} className="hidden" aria-hidden="true" />

          {/* Reticle / bingkai scan saat kamera aktif */}
          {cameraState === 'active' && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <div className="relative h-52 w-52 max-w-[68%] max-h-[72%] rounded-3xl border-2 border-white/40 shadow-[0_0_0_9999px_rgba(0,0,0,0.42)]">
                <span className="absolute -left-0.5 -top-0.5 h-6 w-6 rounded-tl-2xl border-l-4 border-t-4 border-[var(--accent-primary)]" />
                <span className="absolute -right-0.5 -top-0.5 h-6 w-6 rounded-tr-2xl border-r-4 border-t-4 border-[var(--accent-primary)]" />
                <span className="absolute -bottom-0.5 -left-0.5 h-6 w-6 rounded-bl-2xl border-b-4 border-l-4 border-[var(--accent-primary)]" />
                <span className="absolute -bottom-0.5 -right-0.5 h-6 w-6 rounded-br-2xl border-b-4 border-r-4 border-[var(--accent-primary)]" />
                <span className="absolute inset-x-3 top-1/2 h-0.5 -translate-y-1/2 bg-[var(--accent-primary)] shadow-[0_0_12px_var(--accent-primary)] animate-pulse" />
              </div>
              <div className="absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full bg-black/65 px-3 py-1 text-[11px] font-medium text-white backdrop-blur-sm whitespace-nowrap">
                Posisikan QR kartu di dalam kotak
              </div>
            </div>
          )}

          {/* Kontrol kamera di pojok kanan atas */}
          {cameraState === 'active' && (
            <div className="absolute right-2.5 top-2.5 flex items-center gap-1.5">
              {torchSupported && (
                <button
                  type="button"
                  onClick={() => void toggleTorch()}
                  aria-label={torchOn ? 'Matikan lampu' : 'Nyalakan lampu'}
                  title={torchOn ? 'Matikan lampu' : 'Nyalakan lampu'}
                  className="flex h-9 w-9 items-center justify-center rounded-full bg-black/55 text-white border border-white/20 backdrop-blur-sm cursor-pointer hover:bg-black/75"
                >
                  {torchOn ? <FlashlightOff className="h-4 w-4" /> : <Flashlight className="h-4 w-4" />}
                </button>
              )}
              <button
                type="button"
                onClick={() => setFacingMode((m) => (m === 'environment' ? 'user' : 'environment'))}
                aria-label="Ganti kamera depan/belakang"
                title="Ganti kamera"
                className="flex h-9 w-9 items-center justify-center rounded-full bg-black/55 text-white border border-white/20 backdrop-blur-sm cursor-pointer hover:bg-black/75"
              >
                <SwitchCamera className="h-4 w-4" />
              </button>
            </div>
          )}

          {cameraState === 'starting' && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 p-6 text-center text-white/85">
              <Loader2 className="h-7 w-7 animate-spin text-[var(--accent-primary)]" />
              <p className="text-xs font-medium">Menyiapkan kamera...</p>
            </div>
          )}

          {cameraState === 'error' && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2.5 p-6 text-center text-white/90">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white/10 text-[var(--accent-amber)]">
                <CameraOff className="h-6 w-6" />
              </div>
              <p className="text-xs leading-relaxed max-w-xs">{cameraError}</p>
              <button
                type="button"
                onClick={() => setRetryNonce((n) => n + 1)}
                className="inline-flex items-center gap-1.5 rounded-full border border-white/25 bg-white/12 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-white/20 cursor-pointer"
              >
                <Camera className="h-3.5 w-3.5" /> Coba Lagi
              </button>
            </div>
          )}
        </div>

        {/* Feedback hasil scan gagal / info */}
        {feedback && (
          <div
            role="alert"
            className={`rounded-xl border px-3 py-2 text-xs ${
              feedback.tone === 'error'
                ? 'border-[var(--accent-danger)]/40 bg-[var(--accent-danger)]/10 text-[var(--accent-danger)]'
                : 'border-[var(--border-strong)] bg-[var(--surface-muted)] text-[var(--text-secondary)]'
            }`}
          >
            {feedback.text}
          </div>
        )}

        {/* Opsi cepat: unggah foto QR */}
        <div className="flex items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={(e) => void handleImageFile(e)}
            className="hidden"
          />
          <button
            type="button"
            disabled={decodingImage}
            onClick={() => fileInputRef.current?.click()}
            className="flex flex-1 min-h-[42px] items-center justify-center gap-2 rounded-xl border border-[var(--border-strong)] bg-[var(--surface-muted)] px-3 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--accent-primary)] hover:bg-[var(--accent-primary-soft)] cursor-pointer transition-colors disabled:opacity-60"
          >
            {decodingImage ? (
              <Loader2 className="h-4 w-4 animate-spin text-[var(--accent-primary)]" />
            ) : (
              <ImageUp className="h-4 w-4 text-[var(--accent-primary)]" />
            )}
            <span>{decodingImage ? 'Membaca gambar QR...' : 'Pilih / Foto Gambar QR'}</span>
          </button>
        </div>

        {/* Input manual / Scanner USB */}
        <form onSubmit={handleManualSubmit} className="space-y-2 border-t border-[var(--border)] pt-3">
          <label className="flex items-center gap-1.5 text-[11px] font-semibold text-[var(--text-secondary)]">
            <Keyboard className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
            <span>Atau ketik / tempel kode QR, NIS, atau scanner USB</span>
          </label>
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={manualInput}
              onChange={(e) => setManualInput(e.target.value)}
              placeholder="Contoh: SANTRI:... atau ALH26120001"
              className="input-pill flex-1 min-h-[40px] text-xs font-mono"
            />
            <button
              type="submit"
              className="inline-flex h-[40px] shrink-0 items-center gap-1.5 rounded-xl bg-[var(--accent-primary)] px-3.5 text-xs font-bold text-[var(--accent-primary-text)] hover:bg-[var(--accent-primary-hover)] cursor-pointer"
            >
              <ScanLine className="h-3.5 w-3.5" /> Cari
            </button>
          </div>
        </form>
      </div>
    </BottomSheet>
  );
};

/**
 * Tombol ikon Scan QR ringkas untuk diletakkan di dalam kolom pencarian.
 */
export const QrScanIconButton: React.FC<{
  onClick: () => void;
  title?: string;
  size?: 'sm' | 'md';
  className?: string;
}> = ({onClick, title = 'Scan QR Kartu Santri', size = 'sm', className = ''}) => (
  <button
    type="button"
    onClick={onClick}
    title={title}
    aria-label={title}
    className={`submenu-icon-btn inline-flex items-center justify-center rounded-lg text-[var(--accent-primary)] hover:bg-[var(--accent-primary-soft)] active:scale-95 transition-all cursor-pointer ${
      size === 'md' ? 'h-8 w-8' : 'h-7 w-7'
    } ${className}`}
  >
    <QrCode className={size === 'md' ? 'h-4 w-4' : 'h-4 w-4'} />
  </button>
);
