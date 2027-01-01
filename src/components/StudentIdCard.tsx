import React, {useId} from 'react';
import {QRCodeSVG} from 'qrcode.react';
import {Home, IdCard, UserRound} from 'lucide-react';
import type {InstitutionSettings, Student} from '../types';
import {
  CARD_HEIGHT_MM,
  CARD_PALETTES,
  CARD_WIDTH_MM,
  getStudentQrPayload,
  parseInstitutionLabel,
  type CardColorPalette,
} from '../lib/studentCardPdf';

interface CommonCardProps {
  palette?: CardColorPalette;
  showBleedGuides?: boolean;
  className?: string;
}

export interface StudentIdCardFrontProps extends CommonCardProps {
  settings: Pick<InstitutionSettings, 'institutionName'>;
}

export interface StudentIdCardBackProps extends CommonCardProps {
  student: Pick<Student, 'fullName' | 'nis' | 'address' | 'photoUrl' | 'qrToken'>;
  isSticker?: boolean;
}

/**
 * Ornamen Masjid Vektor (dipakai bersama di sisi depan kiri-bawah & belakang kanan-bawah)
 */
const MosqueArtwork: React.FC<{
  color: string;
  cutColor: string;
  x: number;
  y: number;
  scale?: number;
  opacity?: number;
  withTrees?: boolean;
}> = ({color, cutColor, x, y, scale = 1, opacity = 0.28, withTrees = false}) => (
  <g transform={`translate(${x}, ${y}) scale(${scale})`} opacity={opacity}>
    {/* Menara kiri belakang */}
    <rect x="-132" y="-176" width="22" height="176" fill={color} opacity="0.72" />
    <rect x="-137" y="-142" width="32" height="8" rx="2" fill={color} opacity="0.82" />
    <path d="M-135,-176 L-121,-214 L-107,-176 Z" fill={color} opacity="0.72" />
    <line x1="-121" y1="-214" x2="-121" y2="-228" stroke={color} strokeWidth="2.4" />

    {/* Kubah kecil samping kanan */}
    <rect x="46" y="-86" width="76" height="86" fill={color} opacity="0.76" />
    <path d="M52,-86 C52,-124 84,-138 84,-138 C84,-138 116,-124 116,-86 Z" fill={color} opacity="0.76" />
    <line x1="84" y1="-138" x2="84" y2="-154" stroke={color} strokeWidth="2.2" />

    {/* Menara tinggi kanan */}
    <rect x="128" y="-208" width="24" height="208" fill={color} />
    <rect x="122" y="-174" width="36" height="9" rx="2" fill={color} />
    <rect x="124" y="-124" width="32" height="7" rx="2" fill={color} />
    <path d="M125,-208 L140,-248 L155,-208 Z" fill={color} />
    <circle cx="140" cy="-252" r="3.5" fill={color} />
    <line x1="140" y1="-248" x2="140" y2="-264" stroke={color} strokeWidth="2.4" />

    {/* Badan utama masjid */}
    <rect x="-98" y="-100" width="166" height="100" fill={color} />
    {/* Kubah utama runcing */}
    <path
      d="M-78,-98 C-78,-156 -42,-182 -15,-196 C12,-182 48,-156 48,-98 Z"
      fill={color}
    />
    <line x1="-15" y1="-196" x2="-15" y2="-218" stroke={color} strokeWidth="3" />
    <circle cx="-15" cy="-208" r="4" fill={color} />

    {/* Jendela melengkung putih */}
    {[-68, -32, 4, 40].map((wx) => (
      <path
        key={wx}
        d={`M${wx},-22 L${wx},-52 C${wx},-64 ${wx + 18},-64 ${wx + 18},-52 L${wx + 18},-22 Z`}
        fill={cutColor}
        opacity="0.88"
      />
    ))}
    {/* Jendela kecil kubah samping */}
    <path d="M76,-30 L76,-52 C76,-60 92,-60 92,-52 L92,-30 Z" fill={cutColor} opacity="0.82" />

    {/* Pohon-pohon halus di kaki masjid (depan) */}
    {withTrees && (
      <g opacity="0.92">
        <circle cx="-106" cy="-16" r="24" fill={color} />
        <circle cx="-72" cy="-12" r="18" fill={color} />
        <circle cx="-38" cy="-8" r="15" fill={color} />
        <circle cx="8" cy="-10" r="16" fill={color} />
        <circle cx="52" cy="-14" r="22" fill={color} />
        <circle cx="96" cy="-12" r="20" fill={color} />
        <circle cx="132" cy="-16" r="26" fill={color} />
        <circle cx="166" cy="-8" r="18" fill={color} />
      </g>
    )}

    {/* 3 Burung terbang anggun */}
    <g fill="none" stroke={color} strokeWidth="2.8" strokeLinecap="round" opacity="0.9">
      <path d="M-4,-226 Q4,-236 12,-224 Q20,-236 28,-226" />
      <path d="M36,-196 Q43,-204 50,-194 Q57,-204 64,-196" />
      <path d="M-64,-238 Q-58,-245 -52,-237 Q-46,-245 -40,-238" />
    </g>
  </g>
);

/**
 * Ornamen Geometri Islami Bintang-8 halus di sudut kanan atas bagian depan
 */
const IslamicLatticePattern: React.FC<{id: string; color: string; maskId: string}> = ({
  id,
  color,
  maskId,
}) => (
  <g>
    <defs>
      <pattern id={id} width="54" height="54" patternUnits="userSpaceOnUse">
        <g fill="none" stroke={color} strokeWidth="1.6" strokeLinejoin="round">
          <rect x="13" y="13" width="28" height="28" />
          <rect x="13" y="13" width="28" height="28" transform="rotate(45 27 27)" />
          <circle cx="27" cy="27" r="7" />
          <path d="M0,27 L10,27 M44,27 L54,27 M27,0 L27,10 M27,44 L27,54" />
        </g>
      </pattern>
      <radialGradient id={maskId} cx="92%" cy="10%" r="54%">
        <stop offset="0%" stopColor="white" stopOpacity="0.48" />
        <stop offset="60%" stopColor="white" stopOpacity="0.18" />
        <stop offset="100%" stopColor="white" stopOpacity="0" />
      </radialGradient>
      <mask id={`${maskId}-m`}>
        <rect x="460" y="0" width="396" height="290" fill={`url(#${maskId})`} />
      </mask>
    </defs>
    <rect
      x="460"
      y="0"
      width="396"
      height="290"
      fill={`url(#${id})`}
      mask={`url(#${maskId}-m)`}
    />
  </g>
);

/**
 * Logo Lembaga (Kubah Islami + Bintang Emas + Al-Qur'an / Buku Terbuka)
 */
const AlHudaLogoMark: React.FC<{
  primary: string;
  primaryLight: string;
  gold: string;
  goldLight: string;
  bgCream: string;
}> = ({primary, primaryLight, gold, goldLight, bgCream}) => (
  <g>
    {/* Bintang Emas di atas kubah */}
    <polygon
      points="0,-78 3.2,-68.5 13.2,-68.5 5.1,-62.6 8.2,-53.2 0,-59 -8.2,-53.2 -5.1,-62.6 -13.2,-68.5 -3.2,-68.5"
      fill={gold}
    />
    {/* Kubah luar */}
    <path
      d="M-47,12 C-52,-22 -28,-44 0,-60 C28,-44 52,-22 47,12 C34,10 18,8 0,14 C-18,8 -34,10 -47,12 Z"
      fill={primary}
    />
    {/* Lengkungan krem dalam */}
    <path
      d="M-32,9 C-34,-14 -19,-31 0,-43 C19,-31 34,-14 32,9 C21,7 10,6 0,11 C-10,6 -21,7 -32,9 Z"
      fill={bgCream}
    />
    {/* Mihrab hijau dalam */}
    <path
      d="M-16,8 C-17,-9 -8,-20 0,-28 C8,-20 17,-9 16,8 Z"
      fill={primaryLight}
    />
    {/* Pintu putih kecil */}
    <path d="M-5.5,9 L-5.5,-5 C-5.5,-11 5.5,-11 5.5,-5 L5.5,9 Z" fill={bgCream} />
    {/* Buku terbuka / Al-Qur'an — halaman atas hijau */}
    <path
      d="M-2,16 C-22,4 -46,6 -66,14 L-58,28 C-38,20 -18,19 -2,32 Z"
      fill={primary}
    />
    <path
      d="M2,16 C22,4 46,6 66,14 L58,28 C38,20 18,19 2,32 Z"
      fill={primary}
    />
    {/* Halaman bawah emas */}
    <path
      d="M-2,36 C-22,23 -44,24 -62,33 L-55,42 C-36,33 -17,33 0,49 Z"
      fill={gold}
    />
    <path
      d="M2,36 C22,23 44,24 62,33 L55,42 C36,33 17,33 0,49 Z"
      fill={goldLight}
    />
  </g>
);

/**
 * Overlay garis potong (Trim / Bleed / Safe Area) saat mode preview cetak diaktifkan
 */
const BleedOverlay: React.FC = () => (
  <div
    aria-hidden="true"
    className="pointer-events-none absolute inset-0"
  >
    <div
      className="absolute border border-dashed border-rose-500/75 rounded-[2.6%]"
      style={{inset: '3.8%'}}
    />
    <span
      className="absolute rounded bg-rose-600/90 px-1.5 py-0.5 text-[8px] font-bold uppercase tracking-wider text-white shadow-sm"
      style={{top: '1.6%', right: '2.4%'}}
    >
      Safe Area 3mm
    </span>
  </div>
);

/* ==========================================================================
   1. KARTU BAGIAN DEPAN — Identitas Lembaga Only
      (TIDAK ada foto santri, informasi pribadi, ataupun QR Code)
   ========================================================================== */
export const StudentIdCardFront: React.FC<StudentIdCardFrontProps> = ({
  settings,
  palette = CARD_PALETTES[0],
  showBleedGuides = false,
  className = '',
}) => {
  const rawId = useId().replace(/[:]/g, '');
  const {prefix, main} = parseInstitutionLabel(settings.institutionName);

  const bgGradId = `f-bg-${rawId}`;
  const primaryGradId = `f-pg-${rawId}`;
  const primaryDarkGradId = `f-pdg-${rawId}`;
  const goldGradId = `f-gg-${rawId}`;
  const bannerGradId = `f-bng-${rawId}`;
  const latticeId = `f-lat-${rawId}`;
  const maskId = `f-msk-${rawId}`;

  return (
    <div
      className={`relative w-full select-none overflow-hidden rounded-[3.72%/5.89%] shadow-[0_14px_34px_-12px_rgba(0,0,0,0.34)] ${className}`}
      style={{
        aspectRatio: `${CARD_WIDTH_MM} / ${CARD_HEIGHT_MM}`,
        containerType: 'inline-size',
      }}
    >
      <svg
        viewBox="0 0 856 540"
        className="block h-full w-full"
        xmlns="http://www.w3.org/2000/svg"
        role="img"
        aria-label={`Kartu Identitas Santri Bagian Depan - ${settings.institutionName}`}
      >
        <defs>
          <linearGradient id={bgGradId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor={palette.bgCream} />
            <stop offset="68%" stopColor={palette.bgCream} />
            <stop offset="100%" stopColor={palette.bgWarm} />
          </linearGradient>
          <linearGradient id={primaryGradId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor={palette.primaryLight} />
            <stop offset="52%" stopColor={palette.primary} />
            <stop offset="100%" stopColor={palette.primaryDark} />
          </linearGradient>
          <linearGradient id={primaryDarkGradId} x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor={palette.primary} />
            <stop offset="100%" stopColor={palette.primaryDark} />
          </linearGradient>
          <linearGradient id={goldGradId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor={palette.goldDark} />
            <stop offset="32%" stopColor={palette.goldLight} />
            <stop offset="60%" stopColor={palette.gold} />
            <stop offset="100%" stopColor={palette.goldDark} />
          </linearGradient>
          <linearGradient id={bannerGradId} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor={palette.primaryLight} />
            <stop offset="48%" stopColor={palette.primary} />
            <stop offset="100%" stopColor={palette.primaryDark} />
          </linearGradient>
        </defs>

        {/* Latar Krem Elegan */}
        <rect width="856" height="540" fill={`url(#${bgGradId})`} />

        {/* Ornamen Geometri Islami Halus Kanan Atas */}
        <IslamicLatticePattern id={latticeId} color={palette.mosqueTint} maskId={maskId} />

        {/* Siluet Masjid Kiri Bawah + Pohon + Burung */}
        <MosqueArtwork
          color={palette.mosqueTint}
          cutColor={palette.bgCream}
          x={148}
          y={496}
          scale={1.06}
          opacity={0.44}
          withTrees
        />

        {/* Pita Sudut Kiri Atas */}
        <path d="M0,0 L282,0 C198,28 84,82 0,178 Z" fill={`url(#${goldGradId})`} />
        <path d="M0,0 L256,0 C178,24 72,72 0,158 Z" fill={palette.goldLight} opacity="0.7" />
        <path d="M0,0 L226,0 C158,20 62,64 0,138 Z" fill={`url(#${primaryGradId})`} />

        {/* Ombak lembut dasar kiri */}
        <path d="M0,470 Q192,456 392,516 L392,540 L0,540 Z" fill={palette.primaryLight} opacity="0.88" />
        <path d="M0,492 Q186,472 426,540 L0,540 Z" fill={`url(#${primaryGradId})`} />

        {/* Pita Ombak Hijau & Emas Kanan Bawah */}
        <path d="M312,540 C460,516 660,444 856,282 L856,540 Z" fill={palette.primaryLight} opacity="0.92" />
        <path d="M398,540 C524,508 690,452 856,334 L856,540 Z" fill={`url(#${goldGradId})`} />
        <path d="M424,540 C544,512 702,462 856,356 L856,540 Z" fill={palette.goldLight} opacity="0.65" />
        <path d="M442,540 C556,512 714,474 856,374 L856,540 Z" fill={`url(#${primaryGradId})`} />
        <path d="M518,540 C624,516 748,488 856,436 L856,540 Z" fill={`url(#${primaryDarkGradId})`} />

        {/* Lockup Logo + Nama Lembaga (Tengah Atas) */}
        <g transform="translate(292, 128)">
          <AlHudaLogoMark
            primary={palette.primary}
            primaryLight={palette.primaryLight}
            gold={palette.gold}
            goldLight={palette.goldLight}
            bgCream={palette.bgCream}
          />
        </g>

        {/* Garis Vertikal Pemisah */}
        <line
          x1="386"
          y1="44"
          x2="386"
          y2="184"
          stroke={palette.primary}
          strokeWidth="3.2"
          strokeLinecap="round"
        />

        {/* Tipografi Nama Lembaga */}
        <text
          x="412"
          y="96"
          fill={palette.primary}
          fontFamily="var(--font-display), 'Plus Jakarta Sans', sans-serif"
          fontSize="30"
          fontWeight="700"
          letterSpacing="-0.3"
        >
          {prefix}
        </text>
        <text
          x="410"
          y="162"
          fill={palette.primary}
          fontFamily="var(--font-display), 'Plus Jakarta Sans', sans-serif"
          fontSize={main.length > 14 ? 52 : main.length > 10 ? 64 : 76}
          fontWeight="800"
          letterSpacing="-1.4"
        >
          {main}
        </text>

        {/* Banner Cartouche Runcing Emas + Hijau Tua */}
        <g>
          {/* Shadow halus di bawah banner */}
          <path
            d="M178,242 L678,242 C718,242 722,272 752,306 C722,340 718,370 678,370 L178,370 C138,370 134,340 104,306 C134,272 138,242 178,242 Z"
            fill={palette.primaryDark}
            opacity="0.18"
          />
          {/* Border emas luar */}
          <path
            d="M178,232 L678,232 C718,232 722,262 752,296 C722,330 718,360 678,360 L178,360 C138,360 134,330 104,296 C134,262 138,232 178,232 Z"
            fill={`url(#${goldGradId})`}
          />
          {/* Isi banner hijau tua */}
          <path
            d="M181,238 L675,238 C712,238 716,266 742,296 C716,326 712,354 675,354 L181,354 C144,354 140,326 114,296 C140,266 144,238 181,238 Z"
            fill={`url(#${bannerGradId})`}
          />
          {/* Highlight tipis emas bagian dalam */}
          <path
            d="M188,243 L668,243 C703,243 707,269 730,296 C707,323 703,349 668,349 L188,349 C153,349 149,323 126,296 C149,269 153,243 188,243 Z"
            fill="none"
            stroke={palette.goldLight}
            strokeWidth="1.2"
            opacity="0.45"
          />

          {/* Ikon Dompet Putih + Koin Emas Rp */}
          <g transform="translate(178, 248)">
            {/* Bagian atas uang/flap dompet */}
            <path d="M12,20 L60,6 C65,5 70,8 71,14 L73,22 Z" fill="#E8F2EC" />
            {/* Badan dompet putih */}
            <rect x="0" y="18" width="84" height="66" rx="13" fill="#FFFFFF" />
            <path
              d="M52,41 L84,41 L84,61 L52,61 C47,61 43,56.5 43,51 C43,45.5 47,41 52,41 Z"
              fill={palette.bgWarm}
              opacity="0.7"
            />
            {/* Koin emas Rp */}
            <circle cx="80" cy="68" r="28" fill={palette.goldDark} />
            <circle cx="80" cy="68" r="25" fill={`url(#${goldGradId})`} />
            <circle
              cx="80"
              cy="68"
              r="20.5"
              fill="none"
              stroke={palette.primaryDark}
              strokeWidth="1.4"
              opacity="0.32"
            />
            <text
              x="80"
              y="76"
              textAnchor="middle"
              fill={palette.primaryDark}
              fontFamily="var(--font-display), 'Plus Jakarta Sans', sans-serif"
              fontSize="21"
              fontWeight="800"
            >
              Rp
            </text>
          </g>

          {/* Pemisah putih vertikal */}
          <line
            x1="312"
            y1="258"
            x2="312"
            y2="336"
            stroke="#FFFFFF"
            strokeWidth="2.8"
            strokeLinecap="round"
            opacity="0.9"
          />

          {/* Judul Utama Banner */}
          <text
            x="336"
            y="290"
            fill="#FFFFFF"
            fontFamily="var(--font-display), 'Plus Jakarta Sans', sans-serif"
            fontSize="35"
            fontWeight="800"
            letterSpacing="-0.5"
          >
            Sistem Pembayaran
          </text>
          <text
            x="336"
            y="329"
            fill="#FFFFFF"
            fontFamily="var(--font-display), 'Plus Jakarta Sans', sans-serif"
            fontSize="35"
            fontWeight="800"
            letterSpacing="-0.5"
          >
            Santri
          </text>
        </g>

        {/* Slogan Miring & Garis Lengkung Emas */}
        <text
          x="428"
          y="412"
          textAnchor="middle"
          fill={palette.textDark}
          fontFamily="var(--font-display), 'Plus Jakarta Sans', sans-serif"
          fontSize="25"
          fontWeight="600"
          fontStyle="italic"
          letterSpacing="-0.2"
        >
          “Mudah, Transparan, dan Terpercaya”
        </text>
        <path
          d="M298,442 Q434,418 574,428 Q434,426 298,442 Z"
          fill={`url(#${goldGradId})`}
        />
      </svg>
      {showBleedGuides && <BleedOverlay />}
    </div>
  );
};

/* ==========================================================================
   2. KARTU BAGIAN BELAKANG / STIKER IDENTITAS SANTRI
      (Foto + QR Asli di kiri, Hanya Nama / NIS / Alamat di kanan)
   ========================================================================== */
export const StudentIdCardBack: React.FC<StudentIdCardBackProps> = ({
  student,
  palette = CARD_PALETTES[0],
  showBleedGuides = false,
  isSticker = false,
  className = '',
}) => {
  const rawId = useId().replace(/[:]/g, '');
  const bgGradId = `b-bg-${rawId}`;
  const primaryGradId = `b-pg-${rawId}`;
  const primaryDarkGradId = `b-pdg-${rawId}`;
  const goldGradId = `b-gg-${rawId}`;
  const photoBgId = `b-ph-${rawId}`;

  const qrPayload = getStudentQrPayload(student);
  const initials = (student.fullName || 'S')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? '')
    .join('');

  return (
    <div
      className={`relative w-full select-none overflow-hidden rounded-[3.72%/5.89%] shadow-[0_14px_34px_-12px_rgba(0,0,0,0.34)] ${className}`}
      style={{
        aspectRatio: `${CARD_WIDTH_MM} / ${CARD_HEIGHT_MM}`,
        containerType: 'inline-size',
      }}
    >
      {/* Layer Latar & Ornamen Vektor Murni */}
      <svg
        viewBox="0 0 856 540"
        className="absolute inset-0 block h-full w-full"
        xmlns="http://www.w3.org/2000/svg"
        role="img"
        aria-label={`${isSticker ? 'Stiker' : 'Kartu'} Identitas Santri - ${student.fullName}`}
      >
        <defs>
          <linearGradient id={bgGradId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor={palette.bgCream} />
            <stop offset="70%" stopColor={palette.bgCream} />
            <stop offset="100%" stopColor={palette.bgWarm} />
          </linearGradient>
          <linearGradient id={primaryGradId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor={palette.primaryLight} />
            <stop offset="50%" stopColor={palette.primary} />
            <stop offset="100%" stopColor={palette.primaryDark} />
          </linearGradient>
          <linearGradient id={primaryDarkGradId} x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor={palette.primary} />
            <stop offset="100%" stopColor={palette.primaryDark} />
          </linearGradient>
          <linearGradient id={goldGradId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor={palette.goldDark} />
            <stop offset="32%" stopColor={palette.goldLight} />
            <stop offset="60%" stopColor={palette.gold} />
            <stop offset="100%" stopColor={palette.goldDark} />
          </linearGradient>
          <linearGradient id={photoBgId} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor={palette.primaryLight} />
            <stop offset="100%" stopColor={palette.primaryDark} />
          </linearGradient>
        </defs>

        {/* Latar Krem Elegan */}
        <rect width="856" height="540" fill={`url(#${bgGradId})`} />

        {/* Siluet Masjid Kanan Bawah + 3 Burung */}
        <MosqueArtwork
          color={palette.mosqueTint}
          cutColor={palette.bgCream}
          x={678}
          y={432}
          scale={1.02}
          opacity={0.44}
        />

        {/* Pita Lengkung Kiri (Mengelilingi Area Foto & QR) */}
        <path d="M0,0 L122,0 C-18,176 -26,356 146,540 L0,540 Z" fill={palette.goldLight} opacity="0.6" />
        <path d="M0,0 L96,0 C-40,174 -46,354 116,540 L0,540 Z" fill={`url(#${goldGradId})`} />
        <path d="M0,0 L62,0 C-62,172 -62,350 76,540 L0,540 Z" fill={`url(#${primaryGradId})`} />

        {/* Pita Sudut Kanan Atas */}
        <path d="M518,0 L856,0 L856,174 C822,102 746,32 518,0 Z" fill={`url(#${goldGradId})`} />
        <path d="M566,0 L856,0 L856,152 C824,84 756,24 566,0 Z" fill={palette.goldLight} opacity="0.65" />
        <path d="M626,0 L856,0 L856,126 C830,68 776,18 626,0 Z" fill={`url(#${primaryGradId})`} />

        {/* Pita Ombak Emas & Hijau Bawah */}
        <path d="M0,480 C248,546 530,458 856,314 L856,540 L0,540 Z" fill={`url(#${goldGradId})`} />
        <path d="M0,498 C258,554 544,470 856,338 L856,540 L0,540 Z" fill={palette.goldLight} opacity="0.72" />
        <path d="M0,506 C276,554 554,478 856,358 L856,540 L0,540 Z" fill={palette.primaryLight} />
        <path d="M138,540 C362,516 572,448 856,380 L856,540 Z" fill={`url(#${primaryGradId})`} />
        <path d="M408,540 C556,506 704,460 856,416 L856,540 Z" fill={`url(#${primaryDarkGradId})`} />

        {/* Tab Pita Kiri Atas: Kartu Identitas Santri + Garis Tipis Meruncing */}
        <path
          d="M60,26 L422,26 C440,26 444,44 456,58 C444,72 440,90 422,90 L60,90 C42,90 36,76 36,58 C36,40 42,26 60,26 Z"
          fill={`url(#${primaryGradId})`}
        />
        <polygon points="452,55.5 686,58 452,60.5" fill={palette.primary} />

        {/* Ikon ID Badge Putih di dalam Tab */}
        <g transform="translate(64, 41)">
          <rect x="0" y="0" width="44" height="34" rx="5" fill="#FFFFFF" />
          <circle cx="15" cy="14" r="6" fill={palette.primary} />
          <path d="M6,28 C6,22 24,22 24,28 Z" fill={palette.primary} />
          <rect x="28" y="10" width="11" height="3.2" rx="1.6" fill={palette.primary} />
          <rect x="28" y="17" width="11" height="3.2" rx="1.6" fill={palette.primary} />
          <rect x="28" y="24" width="8" height="3.2" rx="1.6" fill={palette.primary} />
        </g>

        {/* Teks Tab */}
        <text
          x="122"
          y="67"
          fill="#FFFFFF"
          fontFamily="var(--font-display), 'Plus Jakarta Sans', sans-serif"
          fontSize="26"
          fontWeight="700"
          letterSpacing="-0.2"
        >
          Kartu Identitas Santri
        </text>

        {/* Garis Vertikal Pemisah Foto/QR & Data */}
        <line
          x1="280"
          y1="128"
          x2="280"
          y2="444"
          stroke={palette.primary}
          strokeWidth="2.8"
          strokeLinecap="round"
        />

        {/* Slogan Kaligrafi Kanan Bawah di dalam Ombak Hijau Tua */}
        <text
          x="714"
          y="468"
          textAnchor="middle"
          fill="#FFFFFF"
          fontFamily="'Dancing Script', 'Times New Roman', serif"
          fontSize="30"
          fontWeight="700"
        >
          Bersama Membangun
        </text>
        <text
          x="714"
          y="499"
          textAnchor="middle"
          fill="#FFFFFF"
          fontFamily="'Dancing Script', 'Times New Roman', serif"
          fontSize="30"
          fontWeight="700"
        >
          Generasi Islami
        </text>
        <path
          d="M598,512 Q714,501 820,507 Q714,505 598,512 Z"
          fill={`url(#${goldGradId})`}
        />
      </svg>

      {/* Layer HTML Presisi (Foto Tajam + Real QR SVG + Teks Mudah Dibaca) */}
      <div className="relative h-full w-full">
        {/* Foto Santri Persegi Panjang Sudut Membulat (Border Ganda) */}
        <div
          className="absolute overflow-hidden shadow-md"
          style={{
            left: '5.6%',
            top: '21.8%',
            width: '23.1%',
            height: '39.2%',
            borderRadius: '2.6cqw',
            padding: '0.6cqw',
            backgroundColor: '#FFFFFF',
            border: `0.42cqw solid ${palette.primary}`,
          }}
        >
          <div
            className="h-full w-full overflow-hidden flex items-center justify-center"
            style={{
              borderRadius: '1.9cqw',
              background: `linear-gradient(180deg, ${palette.primaryLight} 0%, ${palette.primaryDark} 100%)`,
            }}
          >
            {student.photoUrl ? (
              <img
                src={student.photoUrl}
                alt={student.fullName}
                className="h-full w-full object-cover object-top"
              />
            ) : (
              <span
                className="font-display font-extrabold text-white tracking-tight"
                style={{fontSize: '6.8cqw'}}
              >
                {initials || 'S'}
              </span>
            )}
          </div>
        </div>

        {/* QR Code Asli dengan Quiet Zone Putih & Emblem Kecil di Tengah */}
        <div
          className="absolute bg-white shadow-md flex items-center justify-center"
          style={{
            left: '8.4%',
            top: '64.6%',
            width: '17.6%',
            aspectRatio: '1 / 1',
            borderRadius: '1.5cqw',
            padding: '1.2cqw',
            border: `0.2cqw solid ${palette.primary}33`,
          }}
        >
          <div className="relative h-full w-full">
            <QRCodeSVG
              value={qrPayload}
              level="H"
              includeMargin={false}
              bgColor="#FFFFFF"
              fgColor="#0A1812"
              className="h-full w-full block"
              style={{width: '100%', height: '100%'}}
            />
            {/* Emblem kecil kubah di tengah QR (~18% lebar, aman dengan EC Level H 30%) */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 flex items-center justify-center bg-white"
              style={{
                width: '21%',
                height: '21%',
                borderRadius: '0.5cqw',
                boxShadow: '0 0 0 0.25cqw #FFFFFF',
              }}
            >
              <svg viewBox="0 0 24 24" className="h-full w-full">
                <polygon
                  points="12,1.5 13.4,4.8 17,4.8 14.1,6.8 15.2,10.2 12,8.1 8.8,10.2 9.9,6.8 7,4.8 10.6,4.8"
                  fill={palette.gold}
                />
                <path
                  d="M4,20 C4,14 8,10 12,8 C16,10 20,14 20,20 Z"
                  fill={palette.primary}
                />
                <path d="M10,20 L10,15 C10,13.5 14,13.5 14,15 L14,20 Z" fill="#FFFFFF" />
              </svg>
            </div>
          </div>
        </div>

        {/* Kolom Kanan — HANYA 3 INFORMASI: Nama, NIS, Alamat */}
        <div
          className="absolute flex flex-col justify-start"
          style={{
            left: '35.8%',
            top: '26.6%',
            width: '49%',
            gap: '3.2cqw',
          }}
        >
          {/* 1. Nama Lengkap */}
          <div className="flex items-start" style={{gap: '2cqw'}}>
            <span
              className="shrink-0 rounded-full flex items-center justify-center text-white shadow-sm"
              style={{
                width: '5.1cqw',
                height: '5.1cqw',
                backgroundColor: palette.primary,
                marginTop: '0.4cqw',
              }}
            >
              <UserRound style={{width: '2.9cqw', height: '2.9cqw'}} />
            </span>
            <div className="min-w-0 flex-1 leading-tight">
              <div
                className="font-medium"
                style={{fontSize: '2.15cqw', color: palette.textMuted}}
              >
                Nama
              </div>
              <div
                className="font-display font-extrabold break-words line-clamp-2"
                style={{
                  fontSize: (student.fullName || '').length > 26 ? '2.75cqw' : '3.25cqw',
                  color: palette.textDark,
                  lineHeight: 1.15,
                  marginTop: '0.25cqw',
                }}
              >
                {student.fullName || '-'}
              </div>
            </div>
          </div>

          {/* 2. NIS */}
          <div className="flex items-start" style={{gap: '2cqw'}}>
            <span
              className="shrink-0 rounded-full flex items-center justify-center text-white shadow-sm"
              style={{
                width: '5.1cqw',
                height: '5.1cqw',
                backgroundColor: palette.primary,
                marginTop: '0.4cqw',
              }}
            >
              <IdCard style={{width: '2.9cqw', height: '2.9cqw'}} />
            </span>
            <div className="min-w-0 flex-1 leading-tight">
              <div
                className="font-medium"
                style={{fontSize: '2.15cqw', color: palette.textMuted}}
              >
                NIS
              </div>
              <div
                className="font-display font-extrabold tracking-wide tabular-nums"
                style={{
                  fontSize: '3.15cqw',
                  color: palette.textDark,
                  lineHeight: 1.15,
                  marginTop: '0.25cqw',
                }}
              >
                {student.nis || '-'}
              </div>
            </div>
          </div>

          {/* 3. Alamat */}
          <div className="flex items-start" style={{gap: '2cqw'}}>
            <span
              className="shrink-0 rounded-full flex items-center justify-center text-white shadow-sm"
              style={{
                width: '5.1cqw',
                height: '5.1cqw',
                backgroundColor: palette.primary,
                marginTop: '0.4cqw',
              }}
            >
              <Home style={{width: '2.9cqw', height: '2.9cqw'}} />
            </span>
            <div className="min-w-0 flex-1 leading-tight">
              <div
                className="font-medium"
                style={{fontSize: '2.15cqw', color: palette.textMuted}}
              >
                Alamat
              </div>
              <div
                className="font-display font-bold break-words line-clamp-2"
                style={{
                  fontSize: '2.45cqw',
                  color: palette.textDark,
                  lineHeight: 1.24,
                  marginTop: '0.25cqw',
                }}
              >
                {student.address || '-'}
              </div>
            </div>
          </div>
        </div>
      </div>

      {showBleedGuides && <BleedOverlay />}
    </div>
  );
};
