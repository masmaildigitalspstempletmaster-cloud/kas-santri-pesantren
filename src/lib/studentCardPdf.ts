import {jsPDF} from 'jspdf';
import QRCode from 'qrcode';
import type {InstitutionSettings, Student} from '../types';

/* ==========================================================================
   SPS AL-HUDA — KONFIGURASI & MESIN CETAK PDF KARTU IDENTITAS SANTRI
   Ukuran standar ISO/IEC 7810 ID-1 (KTP): 85.60 × 53.98 mm
   Seluruh grafik, teks, ornamen, dan QR Code digambar sebagai VEKTOR murni
   pada koordinat milimeter fisik asli — tajam tanpa pecah saat dicetak.
   ========================================================================== */

export const CARD_WIDTH_MM = 85.6;
export const CARD_HEIGHT_MM = 53.98;
export const CARD_ASPECT_RATIO = CARD_HEIGHT_MM / CARD_WIDTH_MM;
export const CARD_CORNER_RADIUS_MM = 3.18;
export const DEFAULT_BLEED_MM = 3;
export const A4_WIDTH_MM = 210;
export const A4_HEIGHT_MM = 297;

export interface CardColorPalette {
  id: string;
  name: string;
  primary: string;
  primaryDark: string;
  primaryLight: string;
  gold: string;
  goldLight: string;
  goldDark: string;
  bgCream: string;
  bgWarm: string;
  mosqueTint: string;
  textDark: string;
  textMuted: string;
}

export const CARD_PALETTES: CardColorPalette[] = [
  {
    id: 'al-huda-emerald',
    name: 'Emerald & Emas (Al-Huda)',
    primary: '#065532',
    primaryDark: '#03351F',
    primaryLight: '#147A4C',
    gold: '#D4A238',
    goldLight: '#F3D98B',
    goldDark: '#A6781E',
    bgCream: '#FCFDF8',
    bgWarm: '#F2F4E8',
    mosqueTint: '#9EC2AD',
    textDark: '#0A2E1D',
    textMuted: '#3E5E4E',
  },
  {
    id: 'sapphire-gold',
    name: 'Sapphire & Emas',
    primary: '#0F4478',
    primaryDark: '#08274A',
    primaryLight: '#1E64A8',
    gold: '#D4A43C',
    goldLight: '#F5DE96',
    goldDark: '#A3771D',
    bgCream: '#FAFBFD',
    bgWarm: '#EDF2F7',
    mosqueTint: '#9BB7D4',
    textDark: '#0C2440',
    textMuted: '#425E7A',
  },
  {
    id: 'maroon-gold',
    name: 'Maroon & Emas',
    primary: '#6B1836',
    primaryDark: '#420B20',
    primaryLight: '#94284E',
    gold: '#D9A744',
    goldLight: '#F6E09E',
    goldDark: '#A67920',
    bgCream: '#FDFBF8',
    bgWarm: '#F6EFEA',
    mosqueTint: '#CCA4B0',
    textDark: '#380C1C',
    textMuted: '#6D4351',
  },
  {
    id: 'teal-bronze',
    name: 'Toska & Perunggu',
    primary: '#0C5E5C',
    primaryDark: '#063B3A',
    primaryLight: '#17827F',
    gold: '#C9953C',
    goldLight: '#EED28C',
    goldDark: '#966A20',
    bgCream: '#FAFCFB',
    bgWarm: '#ECF3F1',
    mosqueTint: '#96C0BE',
    textDark: '#083332',
    textMuted: '#3D6261',
  },
  {
    id: 'indigo-silver',
    name: 'Indigo & Perak',
    primary: '#2A2B74',
    primaryDark: '#161746',
    primaryLight: '#4345A3',
    gold: '#C99B3B',
    goldLight: '#F0D589',
    goldDark: '#946C1D',
    bgCream: '#FBFAFD',
    bgWarm: '#EFEEF7',
    mosqueTint: '#AAAAD1',
    textDark: '#191A47',
    textMuted: '#4A4B78',
  },
  {
    id: 'charcoal-gold',
    name: 'Hitam Elegan & Emas',
    primary: '#1E2926',
    primaryDark: '#0E1513',
    primaryLight: '#334540',
    gold: '#D9A842',
    goldLight: '#F5DE96',
    goldDark: '#A3771D',
    bgCream: '#FDFCF9',
    bgWarm: '#F3F1EA',
    mosqueTint: '#A9B5B0',
    textDark: '#121C19',
    textMuted: '#4A5753',
  },
];

export interface StickerSizePreset {
  id: string;
  label: string;
  widthMm: number;
  heightMm: number;
  desc: string;
}

export const STICKER_SIZE_PRESETS: StickerSizePreset[] = [
  {
    id: 'mini',
    label: 'Mini',
    widthMm: 60,
    heightMm: Number((60 * CARD_ASPECT_RATIO).toFixed(2)),
    desc: 'Buku saku / sampul kecil',
  },
  {
    id: 'sedang',
    label: 'Sedang',
    widthMm: 72,
    heightMm: Number((72 * CARD_ASPECT_RATIO).toFixed(2)),
    desc: 'Buku pembayaran standar',
  },
  {
    id: 'standar',
    label: 'Standar KTP',
    widthMm: CARD_WIDTH_MM,
    heightMm: CARD_HEIGHT_MM,
    desc: 'Sama persis ukuran kartu',
  },
  {
    id: 'besar',
    label: 'Besar',
    widthMm: 95,
    heightMm: Number((95 * CARD_ASPECT_RATIO).toFixed(2)),
    desc: 'Map arsip / binder besar',
  },
];

export function computeProportionalHeightMm(widthMm: number): number {
  const safeW = Math.max(30, Math.min(180, Number.isFinite(widthMm) ? widthMm : CARD_WIDTH_MM));
  return Number((safeW * CARD_ASPECT_RATIO).toFixed(2));
}

export function buildCustomCardPalette(
  basePalette: CardColorPalette,
  overrides: {primary?: string; gold?: string}
): CardColorPalette {
  const primary = normalizeHex(overrides.primary, basePalette.primary);
  const gold = normalizeHex(overrides.gold, basePalette.gold);
  return {
    ...basePalette,
    id: `${basePalette.id}-custom`,
    primary,
    primaryDark: adjustHexLuminance(primary, -0.35),
    primaryLight: adjustHexLuminance(primary, 0.25),
    mosqueTint: mixHex(primary, '#FFFFFF', 0.62),
    textDark: adjustHexLuminance(primary, -0.45),
    gold,
    goldLight: mixHex(gold, '#FFFFFF', 0.45),
    goldDark: adjustHexLuminance(gold, -0.25),
  };
}

export function parseInstitutionLabel(fullName: string): {prefix: string; main: string} {
  const cleaned = (fullName || 'Pondok Pesantren Al-Huda').trim();
  const prefixes = [
    'Pondok Pesantren Modern',
    'Pondok Pesantren Salafiyah',
    'Pondok Pesantren Terpadu',
    'Pondok Pesantren',
    'Ponpes',
    'Pesantren',
    'Madrasah',
    'Yayasan',
  ];
  for (const p of prefixes) {
    if (cleaned.toLowerCase().startsWith(p.toLowerCase() + ' ')) {
      const rest = cleaned.slice(p.length).trim();
      if (rest) return {prefix: p, main: rest};
    }
  }
  return {prefix: 'Pondok Pesantren', main: cleaned || 'Al-Huda'};
}

export function getStudentQrPayload(student: Pick<Student, 'qrToken'>): string {
  return `SANTRI:${student.qrToken}`;
}

export interface A4GridOptions {
  itemWidthMm: number;
  itemHeightMm: number;
  gapMm?: number;
  marginMm?: number;
  pageWidthMm?: number;
  pageHeightMm?: number;
}

export interface A4GridCell {
  row: number;
  col: number;
  xMm: number;
  yMm: number;
}

export interface A4GridResult {
  cols: number;
  rows: number;
  perPage: number;
  gapMm: number;
  gridWidthMm: number;
  gridHeightMm: number;
  startXMm: number;
  startYMm: number;
  cells: A4GridCell[];
}

export function computeA4Grid(opts: A4GridOptions): A4GridResult {
  const pageW = opts.pageWidthMm ?? A4_WIDTH_MM;
  const pageH = opts.pageHeightMm ?? A4_HEIGHT_MM;
  const margin = Math.max(4, opts.marginMm ?? 8);
  const gap = Math.max(0, Math.min(20, opts.gapMm ?? 6));
  const w = Math.max(10, opts.itemWidthMm);
  const h = Math.max(10, opts.itemHeightMm);

  const usableW = Math.max(w, pageW - margin * 2);
  const usableH = Math.max(h, pageH - margin * 2);

  const cols = Math.max(1, Math.floor((usableW + gap) / (w + gap)));
  const rows = Math.max(1, Math.floor((usableH + gap) / (h + gap)));

  const gridWidthMm = cols * w + (cols - 1) * gap;
  const gridHeightMm = rows * h + (rows - 1) * gap;
  const startXMm = Number(((pageW - gridWidthMm) / 2).toFixed(3));
  const startYMm = Number(((pageH - gridHeightMm) / 2).toFixed(3));

  const cells: A4GridCell[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      cells.push({
        row: r,
        col: c,
        xMm: Number((startXMm + c * (w + gap)).toFixed(3)),
        yMm: Number((startYMm + r * (h + gap)).toFixed(3)),
      });
    }
  }

  return {
    cols,
    rows,
    perPage: cols * rows,
    gapMm: gap,
    gridWidthMm: Number(gridWidthMm.toFixed(3)),
    gridHeightMm: Number(gridHeightMm.toFixed(3)),
    startXMm,
    startYMm,
    cells,
  };
}

export function getCardPageSizeMm(
  baseWidthMm: number,
  baseHeightMm: number,
  includeBleed: boolean,
  bleedMm = DEFAULT_BLEED_MM
): {widthMm: number; heightMm: number; bleedMm: number} {
  const b = includeBleed ? Math.max(0, Math.min(6, bleedMm)) : 0;
  return {
    widthMm: Number((baseWidthMm + b * 2).toFixed(2)),
    heightMm: Number((baseHeightMm + b * 2).toFixed(2)),
    bleedMm: b,
  };
}

export function hexToRgb(hex: string): [number, number, number] {
  const clean = normalizeHex(hex, '#065532').slice(1);
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function normalizeHex(input: string | undefined, fallback: string): string {
  if (!input) return fallback;
  const trimmed = input.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(trimmed)) return trimmed.toUpperCase();
  if (/^#[0-9a-fA-F]{3}$/.test(trimmed)) {
    return `#${trimmed[1]}${trimmed[1]}${trimmed[2]}${trimmed[2]}${trimmed[3]}${trimmed[3]}`.toUpperCase();
  }
  return fallback;
}

function adjustHexLuminance(hex: string, factor: number): string {
  const [r, g, b] = hexToRgb(hex);
  const fn = (c: number) =>
    Math.max(0, Math.min(255, Math.round(factor < 0 ? c * (1 + factor) : c + (255 - c) * factor)));
  return rgbToHex(fn(r), fn(g), fn(b));
}

function mixHex(a: string, b: string, ratioB: number): string {
  const [r1, g1, b1] = hexToRgb(a);
  const [r2, g2, b2] = hexToRgb(b);
  const t = Math.max(0, Math.min(1, ratioB));
  return rgbToHex(
    Math.round(r1 * (1 - t) + r2 * t),
    Math.round(g1 * (1 - t) + g2 * t),
    Math.round(b1 * (1 - t) + b2 * t)
  );
}

function rgbToHex(r: number, g: number, b: number): string {
  return (
    '#' +
    [r, g, b]
      .map((x) => Math.max(0, Math.min(255, x)).toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase()
  );
}

/* ==========================================================================
   QR MATRIX (True Vector — Error Correction Level H untuk scan cepat)
   ========================================================================== */
export interface QrMatrix {
  size: number;
  data: Uint8Array;
}

export function buildQrMatrix(payload: string): QrMatrix {
  const qr = QRCode.create(payload, {errorCorrectionLevel: 'H'});
  return {
    size: qr.modules.size,
    data: qr.modules.data,
  };
}

/* ==========================================================================
   PHOTO LOADER (300 DPI crop-to-cover dataURL untuk embed tajam ke PDF)
   ========================================================================== */
async function loadPhotoAsDataUrl(
  photoUrl: string | undefined,
  targetAspect = 196 / 210,
  targetWidthPx = 600
): Promise<string | null> {
  if (!photoUrl || typeof window === 'undefined' || typeof document === 'undefined') {
    return null;
  }
  return new Promise((resolve) => {
    const img = new window.Image();
    img.crossOrigin = 'anonymous';
    const timeout = window.setTimeout(() => resolve(null), 5000);
    img.onload = () => {
      window.clearTimeout(timeout);
      try {
        const outW = targetWidthPx;
        const outH = Math.round(targetWidthPx / targetAspect);
        const canvas = document.createElement('canvas');
        canvas.width = outW;
        canvas.height = outH;
        const ctx = canvas.getContext('2d');
        if (!ctx) return resolve(null);
        // Crop center-top agar wajah santri selalu proporsional
        const srcRatio = img.naturalWidth / Math.max(1, img.naturalHeight);
        let sx = 0;
        let sy = 0;
        let sw = img.naturalWidth;
        let sh = img.naturalHeight;
        if (srcRatio > targetAspect) {
          sw = img.naturalHeight * targetAspect;
          sx = (img.naturalWidth - sw) / 2;
        } else {
          sh = img.naturalWidth / targetAspect;
          sy = Math.max(0, (img.naturalHeight - sh) * 0.12);
        }
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, outW, outH);
        ctx.drawImage(img, sx, sy, sw, sh, 0, 0, outW, outH);
        resolve(canvas.toDataURL('image/jpeg', 0.94));
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => {
      window.clearTimeout(timeout);
      resolve(null);
    };
    img.src = photoUrl;
  });
}

/* ==========================================================================
   VECTOR DRAWING PRIMITIVES (Coordinate space: 856 × 540 scaled to w × h mm)
   ========================================================================== */
interface DrawCtx {
  doc: jsPDF;
  ox: number; // origin X in mm
  oy: number; // origin Y in mm
  sx: number; // scale factor widthMm / 856
  sy: number; // scale factor heightMm / 540
  w: number;
  h: number;
  p: CardColorPalette;
}

function tx(ctx: DrawCtx, x: number): number {
  return ctx.ox + x * ctx.sx;
}
function ty(ctx: DrawCtx, y: number): number {
  return ctx.oy + y * ctx.sy;
}
function sw(ctx: DrawCtx, v: number): number {
  return v * ctx.sx;
}
function sh(ctx: DrawCtx, v: number): number {
  return v * ctx.sy;
}
function setFill(doc: jsPDF, hex: string) {
  const [r, g, b] = hexToRgb(hex);
  doc.setFillColor(r, g, b);
}
function setStroke(doc: jsPDF, hex: string) {
  const [r, g, b] = hexToRgb(hex);
  doc.setDrawColor(r, g, b);
}
function setText(doc: jsPDF, hex: string) {
  const [r, g, b] = hexToRgb(hex);
  doc.setTextColor(r, g, b);
}

/** Clip drawing inside the card (or full bleed area if bleed > 0) */
function drawCardBaseBackground(ctx: DrawCtx, bleedMm = 0) {
  const {doc, ox, oy, w, h, p} = ctx;
  const x0 = ox - bleedMm;
  const y0 = oy - bleedMm;
  const fw = w + bleedMm * 2;
  const fh = h + bleedMm * 2;
  setFill(doc, p.bgCream);
  doc.rect(x0, y0, fw, fh, 'F');
  // Subtle warm edge band
  setFill(doc, p.bgWarm);
  doc.rect(x0, y0 + fh * 0.72, fw, fh * 0.28, 'F');
}

/** Helper drawing smooth filled polygon from 856×540 coords */
function drawPoly(ctx: DrawCtx, pts: Array<[number, number]>, color: string) {
  if (pts.length < 3) return;
  const {doc} = ctx;
  setFill(doc, color);
  const start = pts[0];
  const rel: Array<[number, number]> = [];
  for (let i = 1; i < pts.length; i++) {
    rel.push([sw(ctx, pts[i][0] - pts[i - 1][0]), sh(ctx, pts[i][1] - pts[i - 1][1])]);
  }
  doc.lines(rel, tx(ctx, start[0]), ty(ctx, start[1]), [1, 1], 'F', true);
}

/** Sample quadratic bezier into smooth polygon segments for vector jsPDF fill */
function qPoints(
  x0: number,
  y0: number,
  cx: number,
  cy: number,
  x1: number,
  y1: number,
  steps = 18
): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const mt = 1 - t;
    out.push([
      mt * mt * x0 + 2 * mt * t * cx + t * t * x1,
      mt * mt * y0 + 2 * mt * t * cy + t * t * y1,
    ]);
  }
  return out;
}

/** Subtle Islamic geometric octagonal lattice in upper-right corner (Front) */
function drawGeometricLattice(ctx: DrawCtx) {
  const {doc, p} = ctx;
  const tileColor = mixHex(p.mosqueTint, p.bgCream, 0.55);
  setStroke(doc, tileColor);
  doc.setLineWidth(Math.max(0.12, sw(ctx, 1.4)));
  const size = 56;
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 5; col++) {
      const cx = 612 + col * size + (row % 2 === 0 ? 0 : size / 2);
      const cy = 12 + row * (size * 0.86);
      const r = size * 0.42;
      if (cx < 585 && cy > 110) continue;
      if (cy > 215) continue;
      // 8-point star (two rotated squares)
      const pts1: Array<[number, number]> = [];
      const pts2: Array<[number, number]> = [];
      for (let i = 0; i < 4; i++) {
        const a1 = (Math.PI / 2) * i;
        const a2 = a1 + Math.PI / 4;
        pts1.push([cx + Math.cos(a1) * r, cy + Math.sin(a1) * r]);
        pts2.push([cx + Math.cos(a2) * r, cy + Math.sin(a2) * r]);
      }
      for (const poly of [pts1, pts2]) {
        const rel: Array<[number, number]> = [];
        for (let i = 1; i < poly.length; i++) {
          rel.push([sw(ctx, poly[i][0] - poly[i - 1][0]), sh(ctx, poly[i][1] - poly[i - 1][1])]);
        }
        doc.lines(rel, tx(ctx, poly[0][0]), ty(ctx, poly[0][1]), [1, 1], 'S', true);
      }
      doc.circle(tx(ctx, cx), ty(ctx, cy), sw(ctx, r * 0.25), 'S');
    }
  }
}

/** Draw clean vector mosque silhouette */
function drawMosqueSilhouette(ctx: DrawCtx, anchorX: number, anchorY: number, scale: number, mirror = false) {
  const {doc, p} = ctx;
  const mx = (x: number) => anchorX + (mirror ? -x : x) * scale;
  const my = (y: number) => anchorY + y * scale;
  const tintMain = mixHex(p.mosqueTint, p.bgCream, 0.22);
  const tintBack = mixHex(p.mosqueTint, p.bgCream, 0.42);
  const winColor = p.bgCream;

  // Back minaret left
  setFill(doc, tintBack);
  doc.rect(tx(ctx, Math.min(mx(-128), mx(-108))), ty(ctx, my(-170)), sw(ctx, 20 * scale), sh(ctx, 170 * scale), 'F');
  doc.triangle(
    tx(ctx, mx(-130)),
    ty(ctx, my(-170)),
    tx(ctx, mx(-106)),
    ty(ctx, my(-170)),
    tx(ctx, mx(-118)),
    ty(ctx, my(-206)),
    'F'
  );
  // Small balcony
  doc.rect(tx(ctx, Math.min(mx(-133), mx(-103))), ty(ctx, my(-138)), sw(ctx, 30 * scale), sh(ctx, 7 * scale), 'F');

  // Side dome right
  setFill(doc, tintBack);
  doc.ellipse(tx(ctx, mx(88)), ty(ctx, my(-76)), sw(ctx, 34 * scale), sh(ctx, 36 * scale), 'F');
  doc.rect(tx(ctx, Math.min(mx(54), mx(122))), ty(ctx, my(-76)), sw(ctx, 68 * scale), sh(ctx, 76 * scale), 'F');
  doc.triangle(
    tx(ctx, mx(84)),
    ty(ctx, my(-110)),
    tx(ctx, mx(92)),
    ty(ctx, my(-110)),
    tx(ctx, mx(88)),
    ty(ctx, my(-126)),
    'F'
  );

  // Tall minaret right
  setFill(doc, tintMain);
  doc.rect(tx(ctx, Math.min(mx(128), mx(150))), ty(ctx, my(-196)), sw(ctx, 22 * scale), sh(ctx, 196 * scale), 'F');
  doc.rect(tx(ctx, Math.min(mx(123), mx(155))), ty(ctx, my(-166)), sw(ctx, 32 * scale), sh(ctx, 8 * scale), 'F');
  doc.rect(tx(ctx, Math.min(mx(125), mx(153))), ty(ctx, my(-120)), sw(ctx, 28 * scale), sh(ctx, 6 * scale), 'F');
  doc.triangle(
    tx(ctx, mx(125)),
    ty(ctx, my(-196)),
    tx(ctx, mx(153)),
    ty(ctx, my(-196)),
    tx(ctx, mx(139)),
    ty(ctx, my(-234)),
    'F'
  );

  // Main central building
  setFill(doc, tintMain);
  doc.rect(tx(ctx, Math.min(mx(-94), mx(68))), ty(ctx, my(-94)), sw(ctx, 162 * scale), sh(ctx, 94 * scale), 'F');
  // Main pointed dome
  const domePts: Array<[number, number]> = [
    [mx(-74), my(-92)],
    ...qPoints(mx(-74), my(-92), mx(-68), my(-166), mx(-13), my(-186), 14),
    ...qPoints(mx(-13), my(-186), mx(42), my(-166), mx(48), my(-92), 14),
  ];
  drawPoly(ctx, domePts, tintMain);
  // Dome spire
  setStroke(doc, tintMain);
  doc.setLineWidth(Math.max(0.2, sw(ctx, 2.2 * scale)));
  doc.line(tx(ctx, mx(-13)), ty(ctx, my(-186)), tx(ctx, mx(-13)), ty(ctx, my(-206)));

  // Arched white windows
  setFill(doc, winColor);
  for (let i = 0; i < 4; i++) {
    const wx = -64 + i * 33;
    const xLeft = Math.min(mx(wx), mx(wx + 16));
    doc.roundedRect(
      tx(ctx, xLeft),
      ty(ctx, my(-58)),
      sw(ctx, 16 * scale),
      sh(ctx, 36 * scale),
      sw(ctx, 8 * scale),
      sh(ctx, 8 * scale),
      'F'
    );
  }

  // Soaring birds (3 minimal strokes)
  setStroke(doc, tintMain);
  doc.setLineWidth(Math.max(0.18, sw(ctx, 2 * scale)));
  const birds: Array<[number, number, number]> = [
    [mx(26), my(-212), 10 * scale],
    [mx(62), my(-184), 8 * scale],
    [mx(-42), my(-226), 7 * scale],
  ];
  for (const [bx, by, bs] of birds) {
    doc.line(tx(ctx, bx - bs), ty(ctx, by - bs * 0.2), tx(ctx, bx), ty(ctx, by + bs * 0.25));
    doc.line(tx(ctx, bx), ty(ctx, by + bs * 0.25), tx(ctx, bx + bs), ty(ctx, by - bs * 0.2));
  }
}

/** Draw Front Side Vector Logo (Dome + Open Book + Gold Star) */
function drawAlHudaLogo(ctx: DrawCtx, cx: number, cy: number) {
  const {doc, p} = ctx;
  // Dome outer
  const outerDome: Array<[number, number]> = [
    [cx - 46, cy + 8],
    ...qPoints(cx - 46, cy + 8, cx - 50, cy - 30, cx, cy - 58, 12),
    ...qPoints(cx, cy - 58, cx + 50, cy - 30, cx + 46, cy + 8, 12),
  ];
  drawPoly(ctx, outerDome, p.primary);
  // Inner cream cutout dome
  const innerDome: Array<[number, number]> = [
    [cx - 30, cy + 8],
    ...qPoints(cx - 30, cy + 8, cx - 32, cy - 20, cx, cy - 42, 10),
    ...qPoints(cx, cy - 42, cx + 32, cy - 20, cx + 30, cy + 8, 10),
  ];
  drawPoly(ctx, innerDome, p.bgCream);
  // Inner emerald minaret arch
  const coreArch: Array<[number, number]> = [
    [cx - 14, cy + 8],
    ...qPoints(cx - 14, cy + 8, cx - 14, cy - 12, cx, cy - 28, 8),
    ...qPoints(cx, cy - 28, cx + 14, cy - 12, cx + 14, cy + 8, 8),
  ];
  drawPoly(ctx, coreArch, p.primaryLight);
  setFill(doc, p.bgCream);
  doc.roundedRect(tx(ctx, cx - 4.5), ty(ctx, cy - 10), sw(ctx, 9), sh(ctx, 18), sw(ctx, 4.5), sh(ctx, 4.5), 'F');

  // Gold 5-point star above dome
  const starPts: Array<[number, number]> = [];
  for (let i = 0; i < 10; i++) {
    const rad = i % 2 === 0 ? 11 : 4.8;
    const angle = -Math.PI / 2 + (Math.PI / 5) * i;
    starPts.push([cx + Math.cos(angle) * rad, cy - 70 + Math.sin(angle) * rad]);
  }
  drawPoly(ctx, starPts, p.gold);

  // Open Book — Left & Right emerald pages
  const leftPage: Array<[number, number]> = [
    [cx - 2, cy + 16],
    ...qPoints(cx - 2, cy + 16, cx - 32, cy + 4, cx - 64, cy + 14, 10),
    [cx - 56, cy + 28],
    ...qPoints(cx - 56, cy + 28, cx - 28, cy + 18, cx - 2, cy + 32, 10),
  ];
  const rightPage: Array<[number, number]> = [
    [cx + 2, cy + 16],
    ...qPoints(cx + 2, cy + 16, cx + 32, cy + 4, cx + 64, cy + 14, 10),
    [cx + 56, cy + 28],
    ...qPoints(cx + 56, cy + 28, cx + 28, cy + 18, cx + 2, cy + 32, 10),
  ];
  drawPoly(ctx, leftPage, p.primary);
  drawPoly(ctx, rightPage, p.primary);

  // Open Book — Gold lower ribbon pages
  const leftGold: Array<[number, number]> = [
    [cx - 2, cy + 35],
    ...qPoints(cx - 2, cy + 35, cx - 30, cy + 22, cx - 60, cy + 32, 10),
    [cx - 54, cy + 41],
    ...qPoints(cx - 54, cy + 41, cx - 26, cy + 32, cx, cy + 48, 10),
  ];
  const rightGold: Array<[number, number]> = [
    [cx + 2, cy + 35],
    ...qPoints(cx + 2, cy + 35, cx + 30, cy + 22, cx + 60, cy + 32, 10),
    [cx + 54, cy + 41],
    ...qPoints(cx + 54, cy + 41, cx + 26, cy + 32, cx, cy + 48, 10),
  ];
  drawPoly(ctx, leftGold, p.gold);
  drawPoly(ctx, rightGold, p.gold);
}

/** Pointed Islamic Cartouche Pill for Front Center Banner */
function buildCartouchePoints(
  x: number,
  y: number,
  w: number,
  h: number
): Array<[number, number]> {
  const r = h * 0.42;
  const pt = 22;
  return [
    [x + r, y],
    [x + w - r, y],
    ...qPoints(x + w - r, y, x + w - 4, y, x + w + pt, y + h / 2, 10),
    ...qPoints(x + w + pt, y + h / 2, x + w - 4, y + h, x + w - r, y + h, 10),
    [x + r, y + h],
    ...qPoints(x + r, y + h, x + 4, y + h, x - pt, y + h / 2, 10),
    ...qPoints(x - pt, y + h / 2, x + 4, y, x + r, y, 10),
  ];
}

/** Draw Front Face of the ID Card in pure vector */
function drawCardFront(
  ctx: DrawCtx,
  settings: Pick<InstitutionSettings, 'institutionName'>,
  bleedMm = 0
) {
  const {doc, p} = ctx;
  const {prefix, main} = parseInstitutionLabel(settings.institutionName);

  // Save clip to card + bleed area
  doc.saveGraphicsState();
  drawCardBaseBackground(ctx, bleedMm);

  // Subtle geometric Islamic lattice upper-right
  drawGeometricLattice(ctx);

  // Mosque silhouette lower-left
  drawMosqueSilhouette(ctx, 148, 496, 1.05, false);

  // Top-left gold wave + deep emerald wave
  drawPoly(
    ctx,
    [
      [-30, -30],
      [300, -30],
      ...qPoints(270, 0, 125, 58, -30, 178, 18),
    ],
    p.gold
  );
  drawPoly(
    ctx,
    [
      [-30, -30],
      [256, -30],
      ...qPoints(236, 0, 110, 44, -30, 152, 18),
    ],
    p.goldLight
  );
  drawPoly(
    ctx,
    [
      [-30, -30],
      [226, -30],
      ...qPoints(212, 0, 96, 36, -30, 134, 18),
    ],
    p.primary
  );

  // Bottom-left low sage wave
  drawPoly(
    ctx,
    [
      [-30, 468],
      ...qPoints(-30, 468, 190, 456, 385, 512, 16),
      [385, 570],
      [-30, 570],
    ],
    p.primaryLight
  );
  drawPoly(
    ctx,
    [
      [-30, 488],
      ...qPoints(-30, 488, 170, 470, 410, 536, 16),
      [410, 570],
      [-30, 570],
    ],
    p.primary
  );

  // Bottom-right flowing emerald & metallic gold wave ribbons
  drawPoly(
    ctx,
    [
      [320, 570],
      ...qPoints(370, 535, 650, 445, 886, 286, 18),
      [886, 570],
    ],
    p.primaryLight
  );
  drawPoly(
    ctx,
    [
      [405, 570],
      ...qPoints(455, 526, 680, 458, 886, 336, 18),
      [886, 570],
    ],
    p.gold
  );
  drawPoly(
    ctx,
    [
      [430, 570],
      ...qPoints(470, 534, 695, 468, 886, 356, 18),
      [886, 570],
    ],
    p.goldLight
  );
  drawPoly(
    ctx,
    [
      [446, 570],
      ...qPoints(500, 528, 710, 478, 886, 378, 18),
      [886, 570],
    ],
    p.primary
  );
  drawPoly(
    ctx,
    [
      [518, 570],
      ...qPoints(580, 522, 745, 492, 886, 434, 16),
      [886, 570],
    ],
    p.primaryDark
  );

  // Top Center Logo Lockup
  drawAlHudaLogo(ctx, 294, 128);

  // Vertical Divider
  setStroke(doc, p.primary);
  doc.setLineWidth(Math.max(0.28, sw(ctx, 2.8)));
  doc.line(tx(ctx, 386), ty(ctx, 48), tx(ctx, 386), ty(ctx, 184));

  // Institution Name Typography
  setText(doc, p.primary);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(Math.max(5.5, sw(ctx, 30)));
  doc.text(prefix, tx(ctx, 412), ty(ctx, 96));
  const mainFontSize = main.length > 14 ? 54 : main.length > 10 ? 64 : 74;
  doc.setFontSize(Math.max(8.5, sw(ctx, mainFontSize)));
  doc.text(main, tx(ctx, 410), ty(ctx, 162), {maxWidth: sw(ctx, 340)});

  // Center Pointed Ornamental Cartouche Banner
  const outerCart = buildCartouchePoints(132, 232, 592, 130);
  drawPoly(ctx, outerCart, p.gold);
  const innerCart = buildCartouchePoints(138, 238, 580, 118);
  drawPoly(ctx, innerCart, p.primary);

  // Subtle top sheen band inside cartouche
  setStroke(doc, p.goldLight);
  doc.setLineWidth(Math.max(0.18, sw(ctx, 1.6)));
  doc.line(tx(ctx, 200), ty(ctx, 240), tx(ctx, 656), ty(ctx, 240));

  // Wallet + Gold Coin Rp icon inside left of cartouche
  setFill(doc, '#FFFFFF');
  doc.roundedRect(tx(ctx, 182), ty(ctx, 266), sw(ctx, 78), sh(ctx, 62), sw(ctx, 10), sh(ctx, 10), 'F');
  // Wallet flap
  drawPoly(
    ctx,
    [
      [188, 266],
      [244, 248],
      [254, 266],
    ],
    '#E8F2EC'
  );
  // Gold coin Rp overlapping wallet
  setFill(doc, p.goldDark);
  doc.circle(tx(ctx, 262), ty(ctx, 314), sw(ctx, 26), 'F');
  setFill(doc, p.goldLight);
  doc.circle(tx(ctx, 262), ty(ctx, 314), sw(ctx, 22), 'F');
  setFill(doc, p.gold);
  doc.circle(tx(ctx, 262), ty(ctx, 314), sw(ctx, 18.5), 'F');
  setText(doc, p.primaryDark);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(Math.max(4.5, sw(ctx, 19)));
  doc.text('Rp', tx(ctx, 262), ty(ctx, 321), {align: 'center'});

  // Inner vertical white divider inside cartouche
  setStroke(doc, '#FFFFFF');
  doc.setLineWidth(Math.max(0.24, sw(ctx, 2.2)));
  doc.line(tx(ctx, 312), ty(ctx, 258), tx(ctx, 312), ty(ctx, 338));

  // Cartouche Title
  setText(doc, '#FFFFFF');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(Math.max(7.0, sw(ctx, 35)));
  doc.text('Sistem Pembayaran', tx(ctx, 336), ty(ctx, 289));
  doc.text('Santri', tx(ctx, 336), ty(ctx, 326));

  // Italic Slogan Below Banner
  setText(doc, p.textDark);
  doc.setFont('times', 'bolditalic');
  doc.setFontSize(Math.max(5.2, sw(ctx, 28)));
  doc.text('\u201CMudah, Transparan, dan Terpercaya\u201D', tx(ctx, 428), ty(ctx, 412), {
    align: 'center',
  });

  // Tapered Gold Curved Swoosh under slogan
  drawPoly(
    ctx,
    [
      [304, 444],
      ...qPoints(304, 444, 428, 424, 560, 428, 12),
      ...qPoints(560, 428, 428, 430, 304, 444, 12),
    ],
    p.gold
  );

  doc.restoreGraphicsState();
}

/** Draw Back Face of the ID Card (and Sticker) in pure vector */
function drawCardBack(
  ctx: DrawCtx,
  student: Student,
  photoDataUrl: string | null,
  bleedMm = 0
) {
  const {doc, p} = ctx;

  doc.saveGraphicsState();
  drawCardBaseBackground(ctx, bleedMm);

  // Lower-right mosque silhouette (behind bottom wave)
  drawMosqueSilhouette(ctx, 680, 438, 1.0, false);

  // Left flowing emerald + gold ribbons
  drawPoly(
    ctx,
    [
      [-30, -30],
      [130, -30],
      ...qPoints(124, 0, -28, 220, 152, 570, 22),
      [-30, 570],
    ],
    p.goldLight
  );
  drawPoly(
    ctx,
    [
      [-30, -30],
      [102, -30],
      ...qPoints(96, 0, -48, 220, 122, 570, 22),
      [-30, 570],
    ],
    p.gold
  );
  drawPoly(
    ctx,
    [
      [-30, -30],
      [68, -30],
      ...qPoints(64, 0, -60, 210, 82, 570, 22),
      [-30, 570],
    ],
    p.primary
  );

  // Top-right gold + emerald corner accent wave
  drawPoly(
    ctx,
    [
      [530, -30],
      [886, -30],
      [886, 178],
      ...qPoints(856, 150, 770, 28, 530, -30, 18),
    ],
    p.gold
  );
  drawPoly(
    ctx,
    [
      [575, -30],
      [886, -30],
      [886, 154],
      ...qPoints(856, 128, 780, 22, 575, -30, 18),
    ],
    p.goldLight
  );
  drawPoly(
    ctx,
    [
      [635, -30],
      [886, -30],
      [886, 126],
      ...qPoints(856, 102, 795, 18, 635, -30, 18),
    ],
    p.primary
  );

  // Bottom sweeping gold & emerald wave ribbons
  drawPoly(
    ctx,
    [
      [-30, 480],
      ...qPoints(-30, 480, 260, 540, 886, 314, 20),
      [886, 570],
      [-30, 570],
    ],
    p.gold
  );
  drawPoly(
    ctx,
    [
      [-30, 496],
      ...qPoints(-30, 496, 260, 550, 886, 338, 20),
      [886, 570],
      [-30, 570],
    ],
    p.goldLight
  );
  drawPoly(
    ctx,
    [
      [-30, 504],
      ...qPoints(-30, 504, 280, 552, 886, 358, 20),
      [886, 570],
      [-30, 570],
    ],
    p.primaryLight
  );
  drawPoly(
    ctx,
    [
      [140, 570],
      ...qPoints(250, 540, 560, 460, 886, 380, 18),
      [886, 570],
    ],
    p.primary
  );
  drawPoly(
    ctx,
    [
      [408, 570],
      ...qPoints(520, 520, 704, 460, 886, 416, 16),
      [886, 570],
    ],
    p.primaryDark
  );

  // Top-Left Pointed Ribbon Tab: "Kartu Identitas Santri"
  const tabPts: Array<[number, number]> = [
    [62, 26],
    [422, 26],
    ...qPoints(422, 26, 442, 26, 456, 58, 8),
    ...qPoints(456, 58, 442, 90, 422, 90, 8),
    [62, 90],
    ...qPoints(62, 90, 36, 90, 36, 58, 8),
    ...qPoints(36, 58, 36, 26, 62, 26, 8),
  ];
  drawPoly(ctx, tabPts, p.primary);
  // Tapered horizontal line extending right from tab
  drawPoly(
    ctx,
    [
      [452, 55],
      [682, 58],
      [452, 61],
    ],
    p.primary
  );

  // Small white ID badge icon inside tab
  setFill(doc, '#FFFFFF');
  doc.roundedRect(tx(ctx, 64), ty(ctx, 41), sw(ctx, 44), sh(ctx, 34), sw(ctx, 5), sh(ctx, 5), 'F');
  setFill(doc, p.primary);
  doc.circle(tx(ctx, 86), ty(ctx, 53), sw(ctx, 6.5), 'F');
  doc.roundedRect(tx(ctx, 74), ty(ctx, 61), sw(ctx, 24), sh(ctx, 10), sw(ctx, 4), sh(ctx, 4), 'F');

  // Tab text
  setText(doc, '#FFFFFF');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(Math.max(5.5, sw(ctx, 27)));
  doc.text('Kartu Identitas Santri', tx(ctx, 124), ty(ctx, 67));

  // Student Photo Frame (double rounded border, left column)
  setFill(doc, '#FFFFFF');
  setStroke(doc, p.primary);
  doc.setLineWidth(Math.max(0.35, sw(ctx, 3.6)));
  doc.roundedRect(tx(ctx, 48), ty(ctx, 118), sw(ctx, 198), sh(ctx, 212), sw(ctx, 22), sh(ctx, 22), 'FD');
  setFill(doc, p.primary);
  doc.roundedRect(tx(ctx, 56), ty(ctx, 126), sw(ctx, 182), sh(ctx, 196), sw(ctx, 16), sh(ctx, 16), 'F');

  if (photoDataUrl) {
    doc.addImage(
      photoDataUrl,
      'JPEG',
      tx(ctx, 57),
      ty(ctx, 127),
      sw(ctx, 180),
      sh(ctx, 194),
      undefined,
      'FAST'
    );
    // Crisp inner border mask overlay around photo corners
    setStroke(doc, '#FFFFFF');
    doc.setLineWidth(Math.max(0.4, sw(ctx, 4)));
    doc.roundedRect(tx(ctx, 55), ty(ctx, 125), sw(ctx, 184), sh(ctx, 198), sw(ctx, 16), sh(ctx, 16), 'S');
    setStroke(doc, p.primary);
    doc.setLineWidth(Math.max(0.3, sw(ctx, 3.2)));
    doc.roundedRect(tx(ctx, 49), ty(ctx, 119), sw(ctx, 196), sh(ctx, 210), sw(ctx, 22), sh(ctx, 22), 'S');
  } else {
    // Clean stylized monogram placeholder inside photo frame
    const initials = student.fullName
      .split(' ')
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? '')
      .join('');
    setText(doc, '#FFFFFF');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(Math.max(10, sw(ctx, 64)));
    doc.text(initials || 'S', tx(ctx, 147), ty(ctx, 244), {align: 'center'});
  }

  // Real Vector QR Code directly below photo (White quiet zone, EC Level H)
  const qrBoxX = 72;
  const qrBoxY = 350;
  const qrBoxSize = 150;
  setFill(doc, '#FFFFFF');
  setStroke(doc, mixHex(p.primary, '#FFFFFF', 0.72));
  doc.setLineWidth(Math.max(0.18, sw(ctx, 1.5)));
  doc.roundedRect(
    tx(ctx, qrBoxX),
    ty(ctx, qrBoxY),
    sw(ctx, qrBoxSize),
    sh(ctx, qrBoxSize),
    sw(ctx, 12),
    sh(ctx, 12),
    'FD'
  );

  const payload = getStudentQrPayload(student);
  const qr = buildQrMatrix(payload);
  const quietZone = 11;
  const innerSize = qrBoxSize - quietZone * 2;
  const modW = sw(ctx, innerSize / qr.size);
  const modH = sh(ctx, innerSize / qr.size);
  const qrOriginX = tx(ctx, qrBoxX + quietZone);
  const qrOriginY = ty(ctx, qrBoxY + quietZone);

  setFill(doc, '#0A1812');
  for (let r = 0; r < qr.size; r++) {
    for (let c = 0; c < qr.size; c++) {
      if (qr.data[r * qr.size + c]) {
        doc.rect(qrOriginX + c * modW, qrOriginY + r * modH, modW + 0.015, modH + 0.015, 'F');
      }
    }
  }
  // Tiny subtle center dome emblem (~16% width, safe inside EC Level H 30% recovery)
  const qCenterX = tx(ctx, qrBoxX + qrBoxSize / 2);
  const qCenterY = ty(ctx, qrBoxY + qrBoxSize / 2);
  setFill(doc, '#FFFFFF');
  doc.roundedRect(qCenterX - sw(ctx, 13), qCenterY - sh(ctx, 13), sw(ctx, 26), sh(ctx, 26), sw(ctx, 4), sh(ctx, 4), 'F');
  setFill(doc, p.primary);
  doc.circle(qCenterX, qCenterY, sw(ctx, 7.5), 'F');
  setFill(doc, p.gold);
  doc.circle(qCenterX, qCenterY - sh(ctx, 6), sw(ctx, 2.2), 'F');

  // Vertical Divider separating Photo/QR and Identity Data
  setStroke(doc, p.primary);
  doc.setLineWidth(Math.max(0.28, sw(ctx, 2.6)));
  doc.line(tx(ctx, 280), ty(ctx, 128), tx(ctx, 280), ty(ctx, 444));

  // Right Column — ONLY 3 Items (Nama, NIS, Alamat)
  const drawInfoItem = (
    yCenter: number,
    icon: 'user' | 'nis' | 'home',
    label: string,
    value: string,
    maxLines = 2
  ) => {
    const cx = 328;
    setFill(doc, p.primary);
    doc.circle(tx(ctx, cx), ty(ctx, yCenter), sw(ctx, 22), 'F');
    setFill(doc, '#FFFFFF');
    if (icon === 'user') {
      doc.circle(tx(ctx, cx), ty(ctx, yCenter - 6), sw(ctx, 6.8), 'F');
      doc.roundedRect(tx(ctx, cx - 11.5), ty(ctx, yCenter + 2), sw(ctx, 23), sh(ctx, 12), sw(ctx, 6), sh(ctx, 6), 'F');
    } else if (icon === 'nis') {
      doc.roundedRect(tx(ctx, cx - 12), ty(ctx, yCenter - 9), sw(ctx, 24), sh(ctx, 18), sw(ctx, 3), sh(ctx, 3), 'F');
      setFill(doc, p.primary);
      doc.rect(tx(ctx, cx - 8), ty(ctx, yCenter - 5), sw(ctx, 6), sh(ctx, 6), 'F');
      doc.rect(tx(ctx, cx), ty(ctx, yCenter - 5), sw(ctx, 8), sh(ctx, 2.5), 'F');
      doc.rect(tx(ctx, cx), ty(ctx, yCenter), sw(ctx, 8), sh(ctx, 2.5), 'F');
      doc.rect(tx(ctx, cx - 8), ty(ctx, yCenter + 4), sw(ctx, 16), sh(ctx, 2.2), 'F');
    } else {
      doc.triangle(
        tx(ctx, cx - 13),
        ty(ctx, yCenter - 1),
        tx(ctx, cx + 13),
        ty(ctx, yCenter - 1),
        tx(ctx, cx),
        ty(ctx, yCenter - 13),
        'F'
      );
      doc.rect(tx(ctx, cx - 9), ty(ctx, yCenter - 2), sw(ctx, 18), sh(ctx, 13), 'F');
      setFill(doc, p.primary);
      doc.rect(tx(ctx, cx - 3), ty(ctx, yCenter + 4), sw(ctx, 6), sh(ctx, 7), 'F');
    }

    // Label
    setText(doc, p.textMuted);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(Math.max(4.4, sw(ctx, 18.5)));
    doc.text(label, tx(ctx, 366), ty(ctx, yCenter - 12));

    // Value (wrapped cleanly)
    setText(doc, p.textDark);
    doc.setFont('helvetica', 'bold');
    const valFontSize = value.length > 26 && icon === 'user' ? 23 : icon === 'home' ? 21 : 27;
    doc.setFontSize(Math.max(5.0, sw(ctx, valFontSize)));
    const lines = doc.splitTextToSize(value || '-', sw(ctx, 360)) as string[];
    const clamped = lines.slice(0, maxLines);
    doc.text(clamped, tx(ctx, 366), ty(ctx, yCenter + 14));
  };

  drawInfoItem(178, 'user', 'Nama', student.fullName || '-', 2);
  drawInfoItem(274, 'nis', 'NIS', student.nis || '-', 1);
  drawInfoItem(368, 'home', 'Alamat', student.address || '-', 2);

  // Bottom-Right Italic Script Slogan (squarely inside dark wave)
  setText(doc, '#FFFFFF');
  doc.setFont('times', 'bolditalic');
  doc.setFontSize(Math.max(5.0, sw(ctx, 27)));
  doc.text('Bersama Membangun', tx(ctx, 714), ty(ctx, 468), {align: 'center'});
  doc.text('Generasi Islami', tx(ctx, 714), ty(ctx, 499), {align: 'center'});
  // Delicate tapered gold underline
  drawPoly(
    ctx,
    [
      [598, 512],
      ...qPoints(598, 512, 714, 501, 820, 507, 12),
      ...qPoints(820, 507, 714, 505, 598, 512, 12),
    ],
    p.gold
  );

  doc.restoreGraphicsState();
}

/** Draw subtle thin border for stickers/cards on A4 sheets */
function drawTrimOutline(doc: jsPDF, x: number, y: number, w: number, h: number, radius: number) {
  setStroke(doc, '#C4CCC6');
  doc.setLineWidth(0.15);
  doc.roundedRect(x, y, w, h, radius, radius, 'S');
}

/** Draw professional print-shop crop/cut marks around card trim box */
function drawCropMarks(doc: jsPDF, x: number, y: number, w: number, h: number, markLen = 2.6, offset = 0.8) {
  setStroke(doc, '#1A1A1A');
  doc.setLineWidth(0.18);
  // Top-left
  doc.line(x - offset - markLen, y, x - offset, y);
  doc.line(x, y - offset - markLen, x, y - offset);
  // Top-right
  doc.line(x + w + offset, y, x + w + offset + markLen, y);
  doc.line(x + w, y - offset - markLen, x + w, y - offset);
  // Bottom-left
  doc.line(x - offset - markLen, y + h, x - offset, y + h);
  doc.line(x, y + h + offset, x, y + h + offset + markLen);
  // Bottom-right
  doc.line(x + w + offset, y + h, x + w + offset + markLen, y + h);
  doc.line(x + w, y + h + offset, x + w, y + h + offset + markLen);
}

function makeCtx(
  doc: jsPDF,
  ox: number,
  oy: number,
  w: number,
  h: number,
  p: CardColorPalette
): DrawCtx {
  return {doc, ox, oy, sx: w / 856, sy: h / 540, w, h, p};
}

function safeFileSlug(text: string): string {
  return (text || 'santri')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 32);
}

/* ==========================================================================
   EXPORT 1: PDF KARTU DUA SISI (Halaman 1 Depan, Halaman 2 Belakang)
   Ukuran fisik mm persis ISO ID-1 (85.60 × 53.98 mm) + opsional bleed 3 mm
   ========================================================================== */
export async function exportCardTwoSidedPdf(params: {
  student: Student;
  settings: Pick<InstitutionSettings, 'institutionName'>;
  palette: CardColorPalette;
  includeBleed?: boolean;
  bleedMm?: number;
  returnBlobOnly?: boolean;
}): Promise<Blob> {
  const {student, settings, palette, includeBleed = false, bleedMm = DEFAULT_BLEED_MM} = params;
  const pageSize = getCardPageSizeMm(CARD_WIDTH_MM, CARD_HEIGHT_MM, includeBleed, bleedMm);
  const photoDataUrl = await loadPhotoAsDataUrl(student.photoUrl);

  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: [pageSize.widthMm, pageSize.heightMm],
    compress: true,
  });

  // Page 1: Front
  const frontCtx = makeCtx(doc, pageSize.bleedMm, pageSize.bleedMm, CARD_WIDTH_MM, CARD_HEIGHT_MM, palette);
  drawCardFront(frontCtx, settings, pageSize.bleedMm);
  if (includeBleed) {
    drawCropMarks(doc, pageSize.bleedMm, pageSize.bleedMm, CARD_WIDTH_MM, CARD_HEIGHT_MM, 2.2, 0.5);
  }

  // Page 2: Back
  doc.addPage([pageSize.widthMm, pageSize.heightMm], 'landscape');
  const backCtx = makeCtx(doc, pageSize.bleedMm, pageSize.bleedMm, CARD_WIDTH_MM, CARD_HEIGHT_MM, palette);
  drawCardBack(backCtx, student, photoDataUrl, pageSize.bleedMm);
  if (includeBleed) {
    drawCropMarks(doc, pageSize.bleedMm, pageSize.bleedMm, CARD_WIDTH_MM, CARD_HEIGHT_MM, 2.2, 0.5);
  }

  if (!params.returnBlobOnly) {
    doc.save(`kartu-${safeFileSlug(student.nis)}-${safeFileSlug(student.fullName)}.pdf`);
  }
  return doc.output('blob');
}

/* ==========================================================================
   EXPORT 2: PDF STIKER IDENTITAS (Bagian Belakang Saja, Ukuran Proporsional)
   ========================================================================== */
export async function exportStickerPdf(params: {
  student: Student;
  palette: CardColorPalette;
  widthMm?: number;
  includeBleed?: boolean;
  bleedMm?: number;
  returnBlobOnly?: boolean;
}): Promise<Blob> {
  const {
    student,
    palette,
    widthMm = CARD_WIDTH_MM,
    includeBleed = false,
    bleedMm = DEFAULT_BLEED_MM,
  } = params;
  const itemW = Math.max(30, Math.min(180, widthMm));
  const itemH = computeProportionalHeightMm(itemW);
  const pageSize = getCardPageSizeMm(itemW, itemH, includeBleed, bleedMm);
  const photoDataUrl = await loadPhotoAsDataUrl(student.photoUrl);

  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: [pageSize.widthMm, pageSize.heightMm],
    compress: true,
  });

  const ctx = makeCtx(doc, pageSize.bleedMm, pageSize.bleedMm, itemW, itemH, palette);
  drawCardBack(ctx, student, photoDataUrl, pageSize.bleedMm);
  if (includeBleed) {
    drawCropMarks(doc, pageSize.bleedMm, pageSize.bleedMm, itemW, itemH, 2.2, 0.5);
  }

  if (!params.returnBlobOnly) {
    doc.save(`stiker-${safeFileSlug(student.nis)}-${Math.round(itemW)}mm.pdf`);
  }
  return doc.output('blob');
}

/* ==========================================================================
   EXPORT 3: PDF LEMBAR CETAK A4 (Multi-Up Kartu / Stiker + Garis Potong)
   ========================================================================== */
export type A4SheetMode = 'kartu_dua_sisi' | 'kartu_depan' | 'kartu_belakang' | 'stiker';

export async function exportA4SheetPdf(params: {
  students: Student[];
  settings: Pick<InstitutionSettings, 'institutionName'>;
  palette: CardColorPalette;
  mode: A4SheetMode;
  stickerWidthMm?: number;
  gapMm?: number;
  showCropMarks?: boolean;
  returnBlobOnly?: boolean;
}): Promise<Blob> {
  const {
    students,
    settings,
    palette,
    mode,
    stickerWidthMm = CARD_WIDTH_MM,
    gapMm = 6,
    showCropMarks = true,
  } = params;

  const isSticker = mode === 'stiker';
  const itemW = isSticker ? Math.max(30, Math.min(180, stickerWidthMm)) : CARD_WIDTH_MM;
  const itemH = isSticker ? computeProportionalHeightMm(itemW) : CARD_HEIGHT_MM;
  const radius = isSticker ? CARD_CORNER_RADIUS_MM * (itemW / CARD_WIDTH_MM) : CARD_CORNER_RADIUS_MM;
  const grid = computeA4Grid({itemWidthMm: itemW, itemHeightMm: itemH, gapMm, marginMm: 10});

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  // Preload all student photos once (avoid duplicate decoding)
  const photoCache = new Map<string, string | null>();
  if (mode !== 'kartu_depan') {
    await Promise.all(
      students.map(async (st) => {
        if (!photoCache.has(st.id)) {
          photoCache.set(st.id, await loadPhotoAsDataUrl(st.photoUrl));
        }
      })
    );
  }

  const drawSheetHeader = (label: string, sheetNo: number, totalSheets: number) => {
    setText(doc, '#5A6360');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    doc.text(
      `${settings.institutionName || 'Pondok Pesantren Al-Huda'} · ${label} · Ukuran asli ${itemW.toFixed(2)}×${itemH.toFixed(2)} mm (Cetak 100% / Actual Size) · Hal ${sheetNo}/${totalSheets}`,
      A4_WIDTH_MM / 2,
      6.5,
      {align: 'center'}
    );
  };

  const list = students.length > 0 ? students : [];
  const totalChunks = Math.max(1, Math.ceil(list.length / grid.perPage));
  let isFirstPage = true;

  for (let chunkIdx = 0; chunkIdx < totalChunks; chunkIdx++) {
    const slice = list.slice(chunkIdx * grid.perPage, (chunkIdx + 1) * grid.perPage);
    if (slice.length === 0) break;

    if (mode === 'kartu_depan' || mode === 'kartu_dua_sisi') {
      if (!isFirstPage) doc.addPage('a4', 'portrait');
      isFirstPage = false;
      drawSheetHeader(
        mode === 'kartu_dua_sisi' ? 'Lembar Kartu — Sisi Depan' : 'Lembar Kartu Depan',
        chunkIdx + 1,
        totalChunks
      );
      slice.forEach((st, idx) => {
        const cell = grid.cells[idx];
        if (!cell) return;
        const ctx = makeCtx(doc, cell.xMm, cell.yMm, itemW, itemH, palette);
        drawCardFront(ctx, settings, 0);
        drawTrimOutline(doc, cell.xMm, cell.yMm, itemW, itemH, radius);
        if (showCropMarks) drawCropMarks(doc, cell.xMm, cell.yMm, itemW, itemH);
      });
    }

    if (mode === 'kartu_belakang' || mode === 'stiker' || mode === 'kartu_dua_sisi') {
      if (!isFirstPage) doc.addPage('a4', 'portrait');
      isFirstPage = false;
      drawSheetHeader(
        mode === 'stiker'
          ? 'Lembar Stiker Identitas Santri'
          : mode === 'kartu_dua_sisi'
            ? 'Lembar Kartu — Sisi Belakang (Flip horizontal)'
            : 'Lembar Kartu Belakang',
        chunkIdx + 1,
        totalChunks
      );
      slice.forEach((st, idx) => {
        const baseCell = grid.cells[idx];
        if (!baseCell) return;
        // Mirror kolom pada duplex agar sisi belakang sejajar tepat saat dibalik panjang kertas!
        const mirroredCol = mode === 'kartu_dua_sisi' ? grid.cols - 1 - baseCell.col : baseCell.col;
        const cellX = Number((grid.startXMm + mirroredCol * (itemW + grid.gapMm)).toFixed(3));
        const cellY = baseCell.yMm;
        const ctx = makeCtx(doc, cellX, cellY, itemW, itemH, palette);
        drawCardBack(ctx, st, photoCache.get(st.id) ?? null, 0);
        drawTrimOutline(doc, cellX, cellY, itemW, itemH, radius);
        if (showCropMarks) drawCropMarks(doc, cellX, cellY, itemW, itemH);
      });
    }
  }

  if (!params.returnBlobOnly) {
    const labelMap: Record<A4SheetMode, string> = {
      kartu_dua_sisi: 'kartu-dua-sisi',
      kartu_depan: 'kartu-depan',
      kartu_belakang: 'kartu-belakang',
      stiker: `stiker-${Math.round(itemW)}mm`,
    };
    doc.save(`lembar-a4-${labelMap[mode]}-${list.length}santri.pdf`);
  }
  return doc.output('blob');
}
