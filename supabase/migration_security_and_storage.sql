-- ============================================================================
-- MIGRASI KEAMANAN DATABASE (RLS HARDENING) & METRIK KAPASITAS PENYIMPANAN
-- Jalankan aman di SQL Editor Supabase (idempotent: boleh dijalankan ulang).
-- ============================================================================

-- 1. Amankan trigger pengguna baru agar akun hasil pendaftaran asing
--    tidak langsung aktif sebelum disetujui Admin (tetap pastikan
--    Authentication -> Providers -> Email -> Disable Signups aktif di Supabase).
CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions AS $$
DECLARE
  v_raw_username text;
  v_username text;
  v_full_name text;
BEGIN
  v_raw_username := lower(regexp_replace(
    COALESCE(
      NULLIF(trim(NEW.raw_user_meta_data->>'username'), ''),
      split_part(COALESCE(NEW.email, ''), '@', 1),
      'user'
    ),
    '[^a-z0-9._-]', '', 'g'
  ));
  IF v_raw_username = '' THEN
    v_raw_username := 'user';
  END IF;
  v_username := left(v_raw_username, 24);
  IF EXISTS (SELECT 1 FROM public.user_profiles WHERE username = v_username AND id <> NEW.id) THEN
    v_username := left(v_raw_username, 17) || '.' || substr(NEW.id::text, 1, 6);
  END IF;
  v_full_name := COALESCE(
    NULLIF(trim(NEW.raw_user_meta_data->>'full_name'), ''),
    initcap(replace(replace(split_part(COALESCE(NEW.email, 'Pengguna Baru'), '@', 1), '.', ' '), '_', ' '))
  );
  INSERT INTO public.user_profiles (
    id, username, full_name, email, role, is_first_admin, must_change_password, is_active
  ) VALUES (
    NEW.id,
    v_username,
    v_full_name,
    COALESCE(NEW.email, v_username || '@pesantren.id'),
    'petugas'::public.user_role,
    false,
    true,
    false -- Default nonaktif sampai Admin mengaktifkan secara manual
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

-- 2. Pastikan data master hanya bisa dibaca oleh pengguna aktif (bukan user nonaktif)
DROP POLICY IF EXISTS "read_settings_auth" ON public.institution_settings;
CREATE POLICY "read_settings_auth" ON public.institution_settings
  FOR SELECT TO authenticated
  USING (public.current_user_role() IS NOT NULL);

DROP POLICY IF EXISTS "read_quotes_auth" ON public.motivation_quotes;
CREATE POLICY "read_quotes_auth" ON public.motivation_quotes
  FOR SELECT TO authenticated
  USING (public.current_user_role() IS NOT NULL);

DROP POLICY IF EXISTS "read_academic_auth" ON public.academic_years;
CREATE POLICY "read_academic_auth" ON public.academic_years
  FOR SELECT TO authenticated
  USING (public.current_user_role() IS NOT NULL);

DROP POLICY IF EXISTS "read_classes_auth" ON public.classes;
CREATE POLICY "read_classes_auth" ON public.classes
  FOR SELECT TO authenticated
  USING (public.current_user_role() IS NOT NULL);

DROP POLICY IF EXISTS "read_rooms_auth" ON public.rooms;
CREATE POLICY "read_rooms_auth" ON public.rooms
  FOR SELECT TO authenticated
  USING (public.current_user_role() IS NOT NULL);

-- 3. Cegah pengguna biasa menaikkan role / is_active / is_first_admin milik sendiri
CREATE OR REPLACE FUNCTION public.user_profile_immutable_check(
  p_user_id uuid,
  p_role public.user_role,
  p_is_active boolean,
  p_is_first_admin boolean
)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, extensions AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_profiles up
    WHERE up.id = p_user_id
      AND up.role = p_role
      AND up.is_active = p_is_active
      AND up.is_first_admin = p_is_first_admin
  );
$$;

DROP POLICY IF EXISTS "self_update_password_flag" ON public.user_profiles;
CREATE POLICY "self_update_password_flag" ON public.user_profiles
  FOR UPDATE TO authenticated
  USING (id = auth.uid() AND public.current_user_role() IS NOT NULL)
  WITH CHECK (
    id = auth.uid()
    AND public.user_profile_immutable_check(id, role, is_active, is_first_admin)
  );

-- 4. Perketat penulisan audit log & notifikasi agar tidak bisa dipalsukan
DROP POLICY IF EXISTS "insert_audit_logs_auth" ON public.audit_logs;
CREATE POLICY "insert_audit_logs_auth" ON public.audit_logs
  FOR INSERT TO authenticated
  WITH CHECK (
    public.current_user_role() IS NOT NULL
    AND (actor_id IS NULL OR actor_id = auth.uid())
    AND actor_role = public.current_user_role()
  );

DROP POLICY IF EXISTS "insert_notifications_auth" ON public.notifications;
CREATE POLICY "insert_notifications_auth" ON public.notifications
  FOR INSERT TO authenticated
  WITH CHECK (public.current_user_role() IN ('admin', 'pimpinan', 'petugas'));

-- 5. Tambahkan WITH CHECK eksplisit pada konfirmasi setoran
DROP POLICY IF EXISTS "confirm_handovers" ON public.handover_deposits;
CREATE POLICY "confirm_handovers" ON public.handover_deposits
  FOR UPDATE TO authenticated
  USING (
    (stage = 'petugas_ke_admin' AND public.is_admin()) OR
    (stage = 'admin_ke_pimpinan' AND public.is_pimpinan())
  )
  WITH CHECK (
    (stage = 'petugas_ke_admin' AND public.is_admin()) OR
    (stage = 'admin_ke_pimpinan' AND public.is_pimpinan())
  );

-- 6. Pastikan role anon tidak memiliki hak akses sama sekali pada skema public
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM anon;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA public FROM anon;

-- 7. Pastikan bucket santri-private tetap privat
UPDATE storage.buckets SET public = false WHERE id = 'santri-private';

-- 8. Fungsi metrik kapasitas penyimpanan nyata (khusus Admin)
CREATE OR REPLACE FUNCTION public.get_app_storage_metrics()
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, storage, extensions AS $$
DECLARE
  v_db_bytes bigint;
  v_bucket_bytes bigint;
  v_bucket_files bigint;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Akses ditolak: hanya Admin yang dapat melihat metrik kapasitas database.';
  END IF;

  SELECT pg_database_size(current_database()) INTO v_db_bytes;

  SELECT
    COALESCE(SUM(NULLIF(metadata->>'size', '')::bigint), 0),
    COUNT(*)
  INTO v_bucket_bytes, v_bucket_files
  FROM storage.objects
  WHERE bucket_id = 'santri-private';

  RETURN jsonb_build_object(
    'db_size_bytes', COALESCE(v_db_bytes, 0),
    'bucket_size_bytes', COALESCE(v_bucket_bytes, 0),
    'bucket_file_count', COALESCE(v_bucket_files, 0),
    'measured_at', now()
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_app_storage_metrics() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_app_storage_metrics() TO authenticated;

-- 9. Pastikan fungsi helper keamanan juga hanya bisa dipanggil user login
REVOKE EXECUTE ON FUNCTION public.user_profile_immutable_check(uuid, public.user_role, boolean, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.user_profile_immutable_check(uuid, public.user_role, boolean, boolean) TO authenticated;

-- Verifikasi akhir (jalankan terpisah bila ingin melihat hasilnya):
-- SELECT tablename, rowsecurity FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename;
-- SELECT public.get_app_storage_metrics(); -- jalankan saat login sebagai Admin
