import React, {useEffect, useMemo, useState} from 'react';
import {ChevronLeft, ChevronRight, ImagePlus, Quote, Shuffle} from 'lucide-react';
import type {HeroRotationMode, MotivationQuote, UserRole} from '../types';
import {supabase, isSupabaseConfigured} from '../lib/supabase';
import defaultHeroBgAsset from '../assets/images/pesantren_hero_bg_1798382703384.jpg';

export const DEFAULT_HERO_BG = defaultHeroBgAsset;

/**
 * Mengatasi URL foto hero lama yang masih mengarah ke path mentah `/src/assets/...`
 * agar tetap tampil tajam di localhost maupun GitHub Pages production build.
 */
export function resolveHeroBgUrl(url?: string): string {
  const trimmed = url?.trim();
  if (!trimmed) return DEFAULT_HERO_BG;
  if (trimmed.includes('pesantren_hero_bg_1798382703384.jpg')) {
    return DEFAULT_HERO_BG;
  }
  return trimmed;
}

const MAX_IMAGE_BYTES = 3 * 1024 * 1024; // 3 MB
const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

/**
 * Unggah foto banner hero secara nyata:
 * - Memvalidasi format (JPG/PNG/WEBP) & ukuran maksimal 3 MB.
 * - Jika Supabase terhubung: upload ke bucket Storage `santri-private/hero-banners/...`.
 * - Jika mode pratinjau lokal: kompres ke JPEG via canvas lalu simpan permanen ke localStorage bersama settings.
 */
export async function uploadHeroBannerFile(file: File): Promise<string> {
  if (!ALLOWED_TYPES.includes(file.type)) {
    throw new Error('Format gambar harus JPG, PNG, atau WEBP.');
  }
  if (file.size > MAX_IMAGE_BYTES) {
    throw new Error('Ukuran foto maksimal 3 MB agar pemuatan tetap cepat.');
  }

  if (isSupabaseConfigured && supabase) {
    const ext = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg';
    const path = `hero-banners/banner-${Date.now()}.${ext}`;
    const {error} = await supabase.storage.from('santri-private').upload(path, file, {
      upsert: true,
      contentType: file.type,
    });
    if (error) {
      throw new Error(`Gagal mengunggah gambar ke Storage: ${error.message}`);
    }
    const {data} = await supabase.storage.from('santri-private').createSignedUrl(path, 60 * 60 * 24 * 365);
    if (!data?.signedUrl) {
      throw new Error('Gagal membuat tautan gambar yang tersimpan.');
    }
    return data.signedUrl;
  }

  // Fallback lokal yang benar-benar terkompresi & tersimpan di localStorage (bukan object URL sementara)
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Gagal membaca berkas gambar.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Berkas bukan gambar yang valid.'));
      img.onload = () => {
        const maxW = 1440;
        const scale = img.width > maxW ? maxW / img.width : 1;
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Gagal memproses gambar di browser.'));
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
        resolve(dataUrl);
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

interface HeroMotivationBannerProps {
  imageUrl?: string;
  institutionName: string;
  quotes: MotivationQuote[];
  rotationMode?: HeroRotationMode;
  role: UserRole;
  userName: string;
  onManageBanner?: () => void;
}

export const HeroMotivationBanner: React.FC<HeroMotivationBannerProps> = ({
  imageUrl,
  institutionName,
  quotes,
  rotationMode = 'sequential',
  role,
  userName,
  onManageBanner,
}) => {
  const activeQuotes = useMemo(() => quotes.filter((q) => q.isActive), [quotes]);
  const fallbackList = useMemo(
    () =>
      activeQuotes.length > 0
        ? activeQuotes
        : [
            {
              id: 'default-quote-1',
              quoteText: 'Amanah dalam mencatat, berkah dalam melayani setiap langkah pendidikan santri.',
              author: institutionName,
              isActive: true,
            },
            {
              id: 'default-quote-2',
              quoteText: 'Ketelitian hari ini memudahkan pertanggungjawaban dan menenangkan hati di akhir bulan.',
              author: 'Bendahara Amanah',
              isActive: true,
            },
            {
              id: 'default-quote-3',
              quoteText: 'Ilmu yang bermanfaat lahir dari niat tulus, adab yang mulia, dan pengelolaan yang jujur.',
              author: 'Mutiara Pesantren',
              isActive: true,
            },
            {
              id: 'default-quote-4',
              quoteText: 'Pelayanan yang ramah dan transparan menumbuhkan kepercayaan wali santri.',
              author: 'Khidmah Lembaga',
              isActive: true,
            },
          ],
    [activeQuotes, institutionName]
  );

  const [idx, setIdx] = useState(0);

  useEffect(() => {
    setIdx(0);
  }, [fallbackList.length, rotationMode]);

  useEffect(() => {
    if (fallbackList.length <= 1) return;
    const timer = window.setInterval(() => {
      setIdx((cur) => {
        if (rotationMode === 'random') {
          let next = Math.floor(Math.random() * fallbackList.length);
          if (next === cur) next = (cur + 1) % fallbackList.length;
          return next;
        }
        return (cur + 1) % fallbackList.length;
      });
    }, 7000);
    return () => window.clearInterval(timer);
  }, [fallbackList.length, rotationMode]);

  const current = fallbackList[idx % fallbackList.length];
  const bgSrc = resolveHeroBgUrl(imageUrl);

  const stepQuote = (dir: -1 | 1) => {
    setIdx((cur) => (cur + dir + fallbackList.length) % fallbackList.length);
  };

  return (
    <section
      aria-label="Banner motivasi pesantren"
      className="relative overflow-hidden rounded-[1.5rem] border border-[var(--border-strong)] shadow-[var(--shadow-hero)] min-h-[190px] sm:min-h-[215px] flex flex-col justify-between p-5 sm:p-7 lg:p-8"
    >
      {/* Foto latar belakang */}
      <img
        src={bgSrc}
        alt={institutionName}
        className="absolute inset-0 h-full w-full object-cover object-center scale-[1.02]"
      />
      {/* Overlay gradasi gelap agar tipografi selalu terbaca tajam di tema Light/Dim/Dark */}
      <div
        aria-hidden="true"
        className="absolute inset-0"
        style={{
          background:
            'linear-gradient(115deg, rgba(26, 9, 25, 0.88) 0%, rgba(52, 18, 48, 0.72) 52%, rgba(18, 8, 20, 0.62) 100%)',
        }}
      />
      {/* Ambient accent light */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-12 -top-12 h-52 w-52 rounded-full opacity-25 blur-3xl"
        style={{background: 'var(--accent-primary)'}}
      />

      {/* Top row: greeting & controls */}
      <div className="relative z-10 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs text-white/85">
          <span className="inline-flex h-7 w-7 items-center justify-center rounded-xl bg-white/15 backdrop-blur-sm">
            <Quote className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
          </span>
          <span className="font-semibold tracking-wide">
            Assalamu&apos;alaikum, {userName.split(' ')[0]}
          </span>
          <span className="text-white/50">·</span>
          <span className="text-white/75 truncate max-w-[200px] sm:max-w-xs">{institutionName}</span>
        </div>

        <div className="flex items-center gap-2">
          {rotationMode === 'random' && fallbackList.length > 1 && (
            <span className="inline-flex items-center gap-1 rounded-full bg-white/12 px-2.5 py-1 text-[10px] font-medium text-white/85 backdrop-blur-sm">
              <Shuffle className="h-3 w-3" /> Acak
            </span>
          )}
          {role === 'admin' && onManageBanner && (
            <button
              type="button"
              onClick={onManageBanner}
              className="inline-flex items-center gap-1.5 rounded-full bg-white/15 hover:bg-white/25 border border-white/20 px-3 py-1.5 text-[11px] font-semibold text-white backdrop-blur-sm cursor-pointer"
            >
              <ImagePlus className="h-3.5 w-3.5" />
              <span>Atur Banner</span>
            </button>
          )}
        </div>
      </div>

      {/* Main Quote with crossfade animation */}
      <div className="relative z-10 my-4 max-w-3xl">
        <blockquote
          key={current.id + '-' + idx}
          className="animate-quote-fade space-y-2"
        >
          <p className="font-display text-lg sm:text-xl lg:text-2xl font-bold leading-snug text-white text-balance">
            &ldquo;{current.quoteText}&rdquo;
          </p>
          {current.author && (
            <footer className="text-xs sm:text-sm font-medium text-[#F7C6B9]">
              — {current.author}
            </footer>
          )}
        </blockquote>
      </div>

      {/* Bottom indicator & prev/next controls */}
      <div className="relative z-10 flex items-center justify-between gap-3">
        <div className="flex items-center gap-1.5">
          {fallbackList.length > 1 &&
            fallbackList.map((q, i) => (
              <button
                key={q.id}
                type="button"
                aria-label={`Tampilkan kutipan ${i + 1}`}
                onClick={() => setIdx(i)}
                className={`h-1.5 rounded-full transition-all cursor-pointer ${
                  i === idx % fallbackList.length
                    ? 'w-7 bg-[var(--accent-primary)]'
                    : 'w-2 bg-white/35 hover:bg-white/60'
                }`}
              />
            ))}
        </div>

        {fallbackList.length > 1 && (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => stepQuote(-1)}
              aria-label="Kutipan sebelumnya"
              className="flex h-8 w-8 items-center justify-center rounded-full bg-white/12 hover:bg-white/25 text-white cursor-pointer backdrop-blur-sm"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => stepQuote(1)}
              aria-label="Kutipan berikutnya"
              className="flex h-8 w-8 items-center justify-center rounded-full bg-white/12 hover:bg-white/25 text-white cursor-pointer backdrop-blur-sm"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        )}
      </div>
    </section>
  );
};
