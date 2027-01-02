export type TextScaleMode = 'compact' | 'normal' | 'large';
export type DensityMode = 'comfortable' | 'compact';

export interface UiPreferences {
  textScale: TextScaleMode;
  density: DensityMode;
}

export const DEFAULT_UI_PREFS: UiPreferences = {
  textScale: 'normal',
  density: 'comfortable',
};

export const TEXT_SCALE_PX: Record<TextScaleMode, number> = {
  compact: 14.5,
  normal: 16,
  large: 17.5,
};

export const VALID_TEXT_SCALES: readonly TextScaleMode[] = ['compact', 'normal', 'large'];
export const VALID_DENSITIES: readonly DensityMode[] = ['comfortable', 'compact'];

export function uiPrefsStorageKey(userId: string): string {
  return `kassantri_ui_prefs_${userId || 'default'}`;
}

export function normalizeUiPrefs(raw: Partial<UiPreferences> | null | undefined): UiPreferences {
  if (!raw || typeof raw !== 'object') return {...DEFAULT_UI_PREFS};
  const textScale = VALID_TEXT_SCALES.includes(raw.textScale as TextScaleMode)
    ? (raw.textScale as TextScaleMode)
    : DEFAULT_UI_PREFS.textScale;
  const density = VALID_DENSITIES.includes(raw.density as DensityMode)
    ? (raw.density as DensityMode)
    : DEFAULT_UI_PREFS.density;
  return {textScale, density};
}

export function loadUiPrefs(userId: string): UiPreferences {
  if (typeof window === 'undefined') return {...DEFAULT_UI_PREFS};
  try {
    const raw = window.localStorage.getItem(uiPrefsStorageKey(userId));
    if (!raw) return {...DEFAULT_UI_PREFS};
    return normalizeUiPrefs(JSON.parse(raw) as Partial<UiPreferences>);
  } catch {
    return {...DEFAULT_UI_PREFS};
  }
}

export function saveUiPrefs(userId: string, prefs: UiPreferences): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(uiPrefsStorageKey(userId), JSON.stringify(prefs));
  } catch {
    // Abaikan jika penyimpanan browser penuh / diblokir
  }
}

export function applyUiPrefsToDocument(prefs: UiPreferences): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.dataset.textScale = prefs.textScale;
  root.dataset.density = prefs.density;
  root.style.fontSize = `${TEXT_SCALE_PX[prefs.textScale]}px`;
}
