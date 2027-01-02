import {
  CARD_PALETTES,
  CARD_WIDTH_MM,
  buildCustomCardPalette,
  type CardColorPalette,
} from './studentCardPdf';

export const CARD_DESIGN_STORAGE_KEY = 'kassantri_idcard_design_v1';
export const CARD_DESIGN_UPDATED_EVENT = 'kassantri:card-design-updated';

export interface SavedCardDesign {
  presetId: string;
  customPrimary?: string;
  customGold?: string;
  includeBleed: boolean;
  stickerWidthMm: number;
}

export function getDefaultCardDesign(): SavedCardDesign {
  return {
    presetId: CARD_PALETTES[0].id,
    includeBleed: false,
    stickerWidthMm: CARD_WIDTH_MM,
  };
}

export function normalizeCardDesign(raw: Partial<SavedCardDesign> | null | undefined): SavedCardDesign {
  const def = getDefaultCardDesign();
  if (!raw || typeof raw !== 'object') return def;
  const presetId = CARD_PALETTES.some((p) => p.id === raw.presetId)
    ? String(raw.presetId)
    : def.presetId;
  const isHex = (v: unknown): v is string =>
    typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v.trim());
  return {
    presetId,
    customPrimary: isHex(raw.customPrimary) ? raw.customPrimary.trim() : undefined,
    customGold: isHex(raw.customGold) ? raw.customGold.trim() : undefined,
    includeBleed: Boolean(raw.includeBleed),
    stickerWidthMm:
      typeof raw.stickerWidthMm === 'number' && Number.isFinite(raw.stickerWidthMm) && raw.stickerWidthMm >= 40
        ? Math.min(130, raw.stickerWidthMm)
        : CARD_WIDTH_MM,
  };
}

export function resolveCardPaletteFromDesign(design: SavedCardDesign): CardColorPalette {
  const preset = CARD_PALETTES.find((p) => p.id === design.presetId) ?? CARD_PALETTES[0];
  if (!design.customPrimary && !design.customGold) {
    return preset;
  }
  return buildCustomCardPalette(preset, {
    primary: design.customPrimary,
    gold: design.customGold,
  });
}

export function loadSavedCardDesign(): SavedCardDesign {
  if (typeof window === 'undefined') return getDefaultCardDesign();
  try {
    const raw = window.localStorage.getItem(CARD_DESIGN_STORAGE_KEY);
    if (!raw) return getDefaultCardDesign();
    return normalizeCardDesign(JSON.parse(raw) as Partial<SavedCardDesign>);
  } catch {
    return getDefaultCardDesign();
  }
}

export function saveCardDesign(design: SavedCardDesign): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(CARD_DESIGN_STORAGE_KEY, JSON.stringify(design));
    window.dispatchEvent(new CustomEvent(CARD_DESIGN_UPDATED_EVENT, {detail: design}));
  } catch {
    // Abaikan jika localStorage penuh / diblokir
  }
}
