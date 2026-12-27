import {createClient, SupabaseClient} from '@supabase/supabase-js';

const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL ?? '').trim();
const supabaseAnonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY ?? '').trim();

export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey);

/**
 * Isolasi Sesi Multi-Tab:
 * Menggunakan `window.sessionStorage` (bukan `localStorage`) agar dua tab browser
 * yang dibuka bersamaan dapat memakai akun/peran berbeda (mis. Tab 1 Admin, Tab 2 Petugas)
 * tanpa sesi atau hak akses saling menimpa.
 */
const perTabStorage = {
  getItem: (key: string): string | null => {
    try {
      return typeof window !== 'undefined' ? window.sessionStorage.getItem(key) : null;
    } catch {
      return null;
    }
  },
  setItem: (key: string, value: string): void => {
    try {
      if (typeof window !== 'undefined') window.sessionStorage.setItem(key, value);
    } catch {
      // ignore storage errors
    }
  },
  removeItem: (key: string): void => {
    try {
      if (typeof window !== 'undefined') window.sessionStorage.removeItem(key);
    } catch {
      // ignore storage errors
    }
  },
};

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        storage: perTabStorage,
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    })
  : null;
