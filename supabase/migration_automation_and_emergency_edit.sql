-- ============================================================================
-- MIGRATION: Otomatisasi Penerbitan Tagihan (01:00 WIB) & Koreksi Darurat
-- Aman dijalankan berulang (idempotent / non-destructive).
-- Jalankan di Supabase Dashboard -> SQL Editor.
-- ============================================================================

-- 1. Kolom otomatisasi pada aturan tagihan bulanan
ALTER TABLE public.monthly_billing_rules
  ADD COLUMN IF NOT EXISTS auto_publish boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS auto_publish_day integer,
  ADD COLUMN IF NOT EXISTS auto_publish_until_month text;

DO $$ BEGIN
  ALTER TABLE public.monthly_billing_rules
    ADD CONSTRAINT chk_monthly_auto_publish_day
    CHECK (auto_publish_day IS NULL OR (auto_publish_day BETWEEN 1 AND 28 AND auto_publish_day < due_day));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE public.monthly_billing_rules
    ADD CONSTRAINT chk_monthly_auto_publish_until_month
    CHECK (auto_publish_until_month IS NULL OR auto_publish_until_month ~ '^\d{4}-\d{2}$');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- 2. Kolom otomatisasi & sasaran pada katalog tagihan nonbulanan
ALTER TABLE public.bill_catalog
  ADD COLUMN IF NOT EXISTS auto_publish boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS auto_publish_date date,
  ADD COLUMN IF NOT EXISTS due_date date,
  ADD COLUMN IF NOT EXISTS target_all boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS target_class_ids uuid[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS target_room_ids uuid[] NOT NULL DEFAULT '{}';

DO $$ BEGIN
  ALTER TABLE public.bill_catalog
    ADD CONSTRAINT chk_catalog_auto_publish_dates
    CHECK (
      auto_publish = false
      OR (auto_publish_date IS NOT NULL AND due_date IS NOT NULL AND auto_publish_date <= due_date)
    );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- 3. Tabel pengajuan Koreksi Darurat aturan otomatis
--    Syarat eksekusi: disetujui SEMUA pimpinan aktif + minimal 2 petugas aktif berbeda.
CREATE TABLE IF NOT EXISTS public.automation_emergency_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  target_type text NOT NULL CHECK (target_type IN ('monthly_rule', 'bill_catalog')),
  target_id uuid NOT NULL,
  target_name text NOT NULL,
  current_amount numeric(15,2) NOT NULL CHECK (current_amount >= 0),
  proposed_amount numeric(15,2) NOT NULL CHECK (proposed_amount >= 0),
  reason text NOT NULL CHECK (char_length(trim(reason)) >= 5),
  status text NOT NULL DEFAULT 'menunggu_persetujuan'
    CHECK (status IN ('menunggu_persetujuan', 'siap_eksekusi', 'selesai', 'dibatalkan')),
  requested_by uuid REFERENCES public.user_profiles(id),
  requested_by_name text NOT NULL,
  executed_by uuid REFERENCES public.user_profiles(id),
  executed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.automation_emergency_approvals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id uuid NOT NULL REFERENCES public.automation_emergency_requests(id) ON DELETE CASCADE,
  approver_id uuid NOT NULL REFERENCES public.user_profiles(id),
  approver_name text NOT NULL,
  approver_role public.user_role NOT NULL,
  approved_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(request_id, approver_id)
);

CREATE INDEX IF NOT EXISTS idx_emergency_req_status
  ON public.automation_emergency_requests(status, created_at DESC);

ALTER TABLE public.automation_emergency_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.automation_emergency_approvals ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "emergency_req_select_all" ON public.automation_emergency_requests;
CREATE POLICY "emergency_req_select_all"
  ON public.automation_emergency_requests FOR SELECT
  TO authenticated
  USING (public.current_user_role() IS NOT NULL);

DROP POLICY IF EXISTS "emergency_req_insert_admin" ON public.automation_emergency_requests;
CREATE POLICY "emergency_req_insert_admin"
  ON public.automation_emergency_requests FOR INSERT
  TO authenticated
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "emergency_req_update_admin" ON public.automation_emergency_requests;
CREATE POLICY "emergency_req_update_admin"
  ON public.automation_emergency_requests FOR UPDATE
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "emergency_approvals_select_all" ON public.automation_emergency_approvals;
CREATE POLICY "emergency_approvals_select_all"
  ON public.automation_emergency_approvals FOR SELECT
  TO authenticated
  USING (public.current_user_role() IS NOT NULL);

DROP POLICY IF EXISTS "emergency_approvals_insert_role" ON public.automation_emergency_approvals;
CREATE POLICY "emergency_approvals_insert_role"
  ON public.automation_emergency_approvals FOR INSERT
  TO authenticated
  WITH CHECK (
    approver_id = auth.uid()
    AND (public.is_pimpinan() OR public.is_petugas())
    AND approver_role = public.current_user_role()
  );

-- 4. Fungsi server-side idempotent untuk penerbitan otomatis (dijalankan jam 01:00 WIB)
CREATE OR REPLACE FUNCTION public.run_scheduled_bill_automation(p_today date DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_today date := COALESCE(p_today, (now() AT TIME ZONE 'Asia/Jakarta')::date);
  v_today_month text := to_char(v_today, 'YYYY-MM');
  v_today_day integer := EXTRACT(DAY FROM v_today)::integer;
  v_active_year_id uuid;
  v_rule record;
  v_cat record;
  v_stu record;
  v_first_month_start date;
  v_first_auto_date date;
  v_first_period_month text;
  v_due_date date;
  v_created_monthly integer := 0;
  v_created_nonmonthly integer := 0;
  v_inserted_id uuid;
BEGIN
  -- Ambil tahun ajaran aktif yang masih berlaku (jika ada)
  SELECT id INTO v_active_year_id
  FROM public.academic_years
  WHERE is_active = true
    AND end_date >= v_today
  LIMIT 1;

  -- A. Proses Tagihan Bulanan Otomatis
  FOR v_rule IN
    SELECT *
    FROM public.monthly_billing_rules
    WHERE is_active = true
      AND auto_publish = true
      AND auto_publish_day IS NOT NULL
      AND auto_publish_day < due_day
      AND v_today_day >= auto_publish_day
  LOOP
    -- Hitung tanggal otomatis pertama: wajib SETELAH start_date
    v_first_month_start := date_trunc('month', v_rule.start_date)::date;
    v_first_auto_date := (v_first_month_start + (v_rule.auto_publish_day - 1));
    IF v_first_auto_date <= v_rule.start_date THEN
      v_first_auto_date := ((v_first_month_start + interval '1 month')::date + (v_rule.auto_publish_day - 1));
    END IF;
    v_first_period_month := to_char(v_first_auto_date, 'YYYY-MM');

    -- Lewati jika bulan ini sebelum bulan pertama atau sesudah bulan batas akhir
    IF v_today_month < v_first_period_month THEN
      CONTINUE;
    END IF;
    IF v_rule.auto_publish_until_month IS NOT NULL AND v_today_month > v_rule.auto_publish_until_month THEN
      CONTINUE;
    END IF;

    v_due_date := (date_trunc('month', v_today)::date + (v_rule.due_day - 1));

    FOR v_stu IN
      SELECT id, class_id, room_id
      FROM public.students
      WHERE status = 'aktif'
        AND public.match_student_target(
          v_rule.target_all,
          v_rule.target_class_ids,
          v_rule.target_room_ids,
          class_id,
          room_id
        )
    LOOP
      IF NOT EXISTS (
        SELECT 1 FROM public.bills b
        WHERE b.student_id = v_stu.id
          AND b.monthly_rule_id = v_rule.id
          AND b.period_month = v_today_month
          AND b.status <> 'batal'
      ) THEN
        v_inserted_id := NULL;
        INSERT INTO public.bills (
          student_id,
          academic_year_id,
          category,
          monthly_rule_id,
          title,
          period_month,
          base_amount,
          latest_amount,
          concession_amount,
          paid_amount,
          due_date,
          status
        ) VALUES (
          v_stu.id,
          v_active_year_id,
          'bulanan',
          v_rule.id,
          v_rule.name,
          v_today_month,
          v_rule.amount,
          v_rule.amount,
          0,
          0,
          v_due_date,
          'belum_lunas'
        )
        ON CONFLICT DO NOTHING
        RETURNING id INTO v_inserted_id;

        IF v_inserted_id IS NOT NULL THEN
          v_created_monthly := v_created_monthly + 1;
        END IF;
      END IF;
    END LOOP;
  END LOOP;

  -- B. Proses Tagihan Nonbulanan Katalog Otomatis
  FOR v_cat IN
    SELECT *
    FROM public.bill_catalog
    WHERE is_active = true
      AND auto_publish = true
      AND auto_publish_date IS NOT NULL
      AND due_date IS NOT NULL
      AND auto_publish_date <= v_today
  LOOP
    FOR v_stu IN
      SELECT id, class_id, room_id
      FROM public.students
      WHERE status = 'aktif'
        AND public.match_student_target(
          COALESCE(v_cat.target_all, true),
          COALESCE(v_cat.target_class_ids, '{}'),
          COALESCE(v_cat.target_room_ids, '{}'),
          class_id,
          room_id
        )
    LOOP
      IF NOT EXISTS (
        SELECT 1 FROM public.bills b
        WHERE b.student_id = v_stu.id
          AND b.catalog_id = v_cat.id
          AND b.status <> 'batal'
      ) THEN
        INSERT INTO public.bills (
          student_id,
          academic_year_id,
          category,
          catalog_id,
          title,
          base_amount,
          latest_amount,
          concession_amount,
          paid_amount,
          due_date,
          status
        ) VALUES (
          v_stu.id,
          v_active_year_id,
          'nonbulanan',
          v_cat.id,
          v_cat.name,
          v_cat.default_amount,
          v_cat.default_amount,
          0,
          0,
          v_cat.due_date,
          'belum_lunas'
        );
        v_created_nonmonthly := v_created_nonmonthly + 1;
      END IF;
    END LOOP;
  END LOOP;

  IF (v_created_monthly + v_created_nonmonthly) > 0 THEN
    INSERT INTO public.audit_logs (action, entity_table, summary)
    VALUES (
      'AUTO_PUBLISH_TAGIHAN',
      'bills',
      format(
        'Otomatisasi 01:00 WIB (%s) menerbitkan %s tagihan bulanan dan %s tagihan nonbulanan.',
        v_today::text,
        v_created_monthly,
        v_created_nonmonthly
      )
    );
  END IF;

  RETURN jsonb_build_object(
    'run_date', v_today,
    'created_monthly', v_created_monthly,
    'created_nonmonthly', v_created_nonmonthly
  );
END;
$$;

-- Izinkan pemanggilan aman oleh cron / service role
REVOKE ALL ON FUNCTION public.run_scheduled_bill_automation(date) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.run_scheduled_bill_automation(date) TO authenticated, service_role;

-- 5. Jadwal pg_cron setiap hari jam 01:00 WIB (18:00 UTC)
--    Dibungkus exception agar migrasi tetap sukses walau pg_cron belum diaktifkan di Dashboard.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_available_extensions WHERE name = 'pg_cron') THEN
    CREATE EXTENSION IF NOT EXISTS pg_cron;
    PERFORM cron.unschedule('auto-publish-tagihan-01-wib')
    WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'auto-publish-tagihan-01-wib');

    PERFORM cron.schedule(
      'auto-publish-tagihan-01-wib',
      '0 18 * * *',
      $cron$SELECT public.run_scheduled_bill_automation();$cron$
    );
  ELSE
    RAISE NOTICE 'Ekstensi pg_cron belum tersedia. Aktifkan di Supabase Dashboard -> Database -> Extensions -> pg_cron, lalu jalankan ulang blok cron.schedule.';
  END IF;
EXCEPTION WHEN OTHERS THEN
  RAISE NOTICE 'Jadwal pg_cron dilewati (%). Fungsi run_scheduled_bill_automation() tetap siap dijalankan.', SQLERRM;
END $$;
