-- ============================================================================
-- MIGRASI ATURAN SETORAN BERJENJANG (BUKTI + LOKASI + SALDO LANGSUNG)
-- DAN SIKLUS HIDUP KERINGANAN / PEMBEBASAN PERMANEN
-- Aman dijalankan berulang kali (idempotent) di SQL Editor Supabase.
-- ============================================================================

-- 1. Tambahan kolom siklus hidup keringanan & pembebasan
ALTER TABLE public.concession_rules
  ADD COLUMN IF NOT EXISTS inactive_reason text CHECK (inactive_reason IN ('manual', 'masa_berakhir', 'lunas_otomatis')),
  ADD COLUMN IF NOT EXISTS locked_permanent boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS is_waiver boolean NOT NULL DEFAULT false;

-- 2. Tambahan kolom bukti serah terima, lokasi GPS, dan penanda perpindahan saldo langsung pada setoran
ALTER TABLE public.handover_deposits
  ADD COLUMN IF NOT EXISTS method text CHECK (method IN ('tunai', 'transfer')) DEFAULT 'tunai',
  ADD COLUMN IF NOT EXISTS proof_url text,
  ADD COLUMN IF NOT EXISTS transfer_reference text,
  ADD COLUMN IF NOT EXISTS gps_lat double precision,
  ADD COLUMN IF NOT EXISTS gps_lng double precision,
  ADD COLUMN IF NOT EXISTS location_label text,
  ADD COLUMN IF NOT EXISTS notes text,
  ADD COLUMN IF NOT EXISTS balance_moved_at_submit boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS rejected_reason text;

-- 3. Izinkan pengirim (Petugas/Admin) mengunggah bukti setoran ke folder bukti-setoran/
--    pada bucket privat santri-private (aman: tetap dibatasi role authenticated).
DROP POLICY IF EXISTS "private_upload_admin_petugas" ON storage.objects;
CREATE POLICY "private_upload_admin_petugas" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'santri-private' AND (
      public.is_admin() OR
      (public.is_petugas() AND name LIKE 'bukti-setoran/%')
    )
  );
