import type {NavPageId} from '../types';

export interface BackOverlayEntry {
  id: string;
  close: () => void;
}

export interface BackNavHistoryState {
  __ksBack: 'guard' | 'page' | 'overlay';
  page?: NavPageId;
  id?: string;
}

export interface PureNavStack {
  rootPage: NavPageId;
  stack: NavPageId[];
}

export function createNavStack(rootPage: NavPageId = 'dashboard', initialPage?: NavPageId): PureNavStack {
  if (initialPage && initialPage !== rootPage) {
    return {rootPage, stack: [rootPage, initialPage]};
  }
  return {rootPage, stack: [rootPage]};
}

export function currentNavPage(nav: PureNavStack): NavPageId {
  return nav.stack[nav.stack.length - 1] ?? nav.rootPage;
}

export function pushNavStack(nav: PureNavStack, target: NavPageId): PureNavStack {
  const current = currentNavPage(nav);
  if (target === current) return nav;
  if (target === nav.rootPage) {
    return {rootPage: nav.rootPage, stack: [nav.rootPage]};
  }
  return {rootPage: nav.rootPage, stack: [...nav.stack, target]};
}

export function popNavStack(nav: PureNavStack): {
  next: PureNavStack;
  page: NavPageId;
  reachedRootExit: boolean;
} {
  if (nav.stack.length <= 1) {
    return {next: nav, page: nav.rootPage, reachedRootExit: true};
  }
  const nextStack = nav.stack.slice(0, -1);
  return {
    next: {rootPage: nav.rootPage, stack: nextStack},
    page: nextStack[nextStack.length - 1] ?? nav.rootPage,
    reachedRootExit: false,
  };
}

export function resolveBackAction(params: {
  openOverlayCount: number;
  currentPage: NavPageId;
  rootPage?: NavPageId;
  hasPreviousPage: boolean;
}): 'close_overlay' | 'navigate_back' | 'confirm_exit' {
  const root = params.rootPage ?? 'dashboard';
  if (params.openOverlayCount > 0) return 'close_overlay';
  if (params.hasPreviousPage || params.currentPage !== root) return 'navigate_back';
  return 'confirm_exit';
}

/* --------------------------------------------------------------------------
   Global Overlay Stack & History API Coordinator (Android Back + PWA Exit)
   -------------------------------------------------------------------------- */
const overlayStack: BackOverlayEntry[] = [];
let overlaySeq = 0;
let suppressPopCount = 0;
let exitingApp = false;
let closedByPopIds = new Set<string>();

function readHistoryState(): Partial<BackNavHistoryState> | null {
  if (typeof window === 'undefined') return null;
  const st = window.history.state;
  return st && typeof st === 'object' ? (st as Partial<BackNavHistoryState>) : null;
}

export function getOpenOverlayCount(): number {
  return overlayStack.length;
}

export function consumeSuppressPop(): boolean {
  if (suppressPopCount > 0) {
    suppressPopCount -= 1;
    return true;
  }
  return false;
}

export function isExitingApp(): boolean {
  return exitingApp;
}

export function resetExitFlag(): void {
  exitingApp = false;
}

/**
 * Mendaftarkan overlay (BottomSheet, modal, drawer, konfirmasi) ke tumpukan
 * tombol Back global. Mengembalikan fungsi cleanup untuk dilepas saat tutup.
 */
export function registerBackOverlay(close: () => void, customId?: string): () => void {
  if (typeof window === 'undefined') return () => {};

  const id = customId ?? `ov-${++overlaySeq}`;
  const entry: BackOverlayEntry = {id, close};
  overlayStack.push(entry);

  try {
    const nextState: BackNavHistoryState = {__ksBack: 'overlay', id};
    window.history.pushState(nextState, '');
  } catch {
    // ignore history errors
  }

  return () => {
    const idx = overlayStack.findIndex((item) => item.id === id);
    if (idx !== -1) {
      overlayStack.splice(idx, 1);
    }

    if (closedByPopIds.has(id)) {
      closedByPopIds.delete(id);
      return;
    }

    // Jika overlay ditutup manual (klik X/backdrop/Escape) dan entry teratas
    // di history memang milik overlay ini, sinkronkan balik 1 langkah.
    const st = readHistoryState();
    if (!exitingApp && st?.__ksBack === 'overlay' && st.id === id) {
      suppressPopCount += 1;
      try {
        window.history.back();
      } catch {
        suppressPopCount = Math.max(0, suppressPopCount - 1);
      }
    }
  };
}

/**
 * Dipanggil oleh handler `popstate` saat tombol Back ditekan dan masih ada
 * overlay yang terbuka. Mengembalikan `true` jika sebuah overlay telah ditutup.
 */
export function popTopOverlayFromBack(): boolean {
  const top = overlayStack.pop();
  if (!top) return false;
  closedByPopIds.add(top.id);
  top.close();
  return true;
}

/**
 * Membersihkan entri history overlay yang sedang terbuka saat pengguna memilih
 * berpindah halaman dari dalam overlay (mis. Menu Aplikasi / Detail Santri).
 */
export function commitPageHistory(page: NavPageId, options: {replace?: boolean} = {}): void {
  if (typeof window === 'undefined') return;
  const st = readHistoryState();
  const nextState: BackNavHistoryState = {__ksBack: 'page', page};
  try {
    if (options.replace || st?.__ksBack === 'overlay') {
      window.history.replaceState(nextState, '');
    } else {
      window.history.pushState(nextState, '');
    }
  } catch {
    // ignore history errors
  }
}

/**
 * Memasang penanda `guard` di belakang halaman utama (`dashboard`) sekali saja
 * agar tombol Back Android di halaman utama dapat memicu dialog konfirmasi keluar.
 */
export function ensureRootHistoryGuard(initialPage: NavPageId): void {
  if (typeof window === 'undefined') return;
  const st = readHistoryState();
  if (st?.__ksBack === 'page' || st?.__ksBack === 'overlay' || st?.__ksBack === 'guard') {
    return;
  }
  try {
    window.history.replaceState({__ksBack: 'guard'} satisfies BackNavHistoryState, '');
    window.history.pushState({__ksBack: 'page', page: initialPage} satisfies BackNavHistoryState, '');
  } catch {
    // ignore history errors
  }
}

/**
 * Mengembalikan entri halaman utama di atas `guard` (dipakai saat pengguna
 * memilih "BATAL" atau saat `guard` tertangkap oleh `popstate`).
 */
export function rearmRootPageHistory(page: NavPageId = 'dashboard'): void {
  if (typeof window === 'undefined') return;
  const st = readHistoryState();
  if (st?.__ksBack === 'page' && st.page === page) return;
  try {
    window.history.pushState({__ksBack: 'page', page} satisfies BackNavHistoryState, '');
  } catch {
    // ignore history errors
  }
}

/**
 * Dipanggil ketika pengguna menekan "YA, KELUAR" pada dialog konfirmasi keluar PWA.
 * Melakukan navigasi keluar melewati guard dan mencoba `window.close()`.
 */
export function performAppExit(): void {
  if (typeof window === 'undefined') return;
  exitingApp = true;
  try {
    window.close();
  } catch {
    // Beberapa browser membatasi window.close()
  }
  try {
    const st = readHistoryState();
    if (st?.__ksBack === 'guard') {
      window.history.back();
    } else {
      window.history.go(-2);
    }
  } catch {
    // ignore
  }
  window.setTimeout(() => {
    exitingApp = false;
  }, 600);
}
