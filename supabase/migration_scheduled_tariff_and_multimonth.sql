-- ============================================================================
-- MIGRATION: Jadwal Tarif Baru, Riwayat Nominal Nonbulanan,
--            Status Estimasi Dinamis & Pembayaran Multi-Bulan
-- Aman dijalankan berulang (idempotent / non-destructive).
-- Jalankan di Supabase Dashboard -> SQL Editor.
-- ============================================================================

-- 1. Kolom jadwal tarif masa depan pada aturan tagihan bulanan
--    Menjaga agar perubahan nominal setelah bulan terakhir otomatisasi
--    TIDAK mengubah tagihan yang sedang berjalan di dalam masa otomatisasi.
ALTER TABLE public.monthly_billing_rules
  ADD COLUMN IF NOT EXISTS pending_amount numeric(15,2),
  ADD COLUMN IF NOT EXISTS pending_effective_from_month text;

DO $$ BEGIN
  ALTER TABLE public.monthly_billing_rules
    ADD CONSTRAINT chk_monthly_pending_amount
    CHECK (pending_amount IS NULL OR pending_amount >= 0);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE public.monthly_billing_rules
    ADD CONSTRAINT chk_monthly_pending_month
    CHECK (pending_effective_from_month IS NULL OR pending_effective_from_month ~ '^\d{4}-\d{2}$');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- 2. Kolom penanda estimasi & Tahun Ajaran opsional pada tabel bills
ALTER TABLE public.bills
  ADD COLUMN IF NOT EXISTS is_estimate boolean NOT NULL DEFAULT false;

-- Izinkan academic_year_id kosong agar pembayaran estimasi/multi-bulan tetap lancar
-- ketika Tahun Ajaran opsional sedang dinonaktifkan atau belum dibuat.
DO $$ BEGIN
  ALTER TABLE public.bills ALTER COLUMN academic_year_id DROP NOT NULL;
EXCEPTION WHEN OTHERS THEN NULL; END $$;

-- Sinkronkan baris lama yang berjudul "(Estimasi)"
UPDATE public.bills
SET is_estimate = true
WHERE is_estimate = false
  AND title ILIKE '%(Estimasi)%';

-- 3. Perluas bill_nominal_changes agar mendukung riwayat perubahan katalog Nonbulanan
ALTER TABLE public.bill_nominal_changes
  ADD COLUMN IF NOT EXISTS bill_category text NOT NULL DEFAULT 'bulanan',
  ADD COLUMN IF NOT EXISTS catalog_id uuid REFERENCES public.bill_catalog(id),
  ADD COLUMN IF NOT EXISTS effective_reference_label text;

DO $$ BEGIN
  ALTER TABLE public.bill_nominal_changes ALTER COLUMN monthly_rule_id DROP NOT NULL;
EXCEPTION WHEN OTHERS THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE public.bill_nominal_changes
    ADD CONSTRAINT chk_nominal_change_category
    CHECK (bill_category IN ('bulanan', 'nonbulanan'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- 4. Perbarui rpc_record_payment agar:
--    - Tidak gagal bila Tahun Ajaran opsional sedang tidak aktif / kosong
--    - Mendukung pembayaran bulanan banyak (hingga 12 bulan ke depan)
--    - Menghormati status is_estimate (false bila masuk masa otomatisasi terkunci)
CREATE OR REPLACE FUNCTION public.rpc_record_payment(
  p_student_id uuid,
  p_method public.payment_method,
  p_allocations jsonb,
  p_idempotency_key text,
  p_transfer_confirmed boolean DEFAULT false,
  p_transfer_reference text DEFAULT NULL,
  p_cash_account_id uuid DEFAULT NULL,
  p_notes text DEFAULT NULL,
  p_transfer_proof_url text DEFAULT NULL,
  p_estimated_bills jsonb DEFAULT '[]'::jsonb
)
RETURNS public.payments
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions AS $$
DECLARE
  v_role public.user_role := public.current_user_role();
  v_existing public.payments;
  v_payment public.payments;
  v_receipt_no text;
  v_total_cash numeric(15,2) := 0;
  v_total_deposit numeric(15,2) := 0;
  v_item jsonb;
  v_est jsonb;
  v_temp_map jsonb := '{}'::jsonb;
  v_active_year_id uuid;
  v_resolved_bill_id uuid;
  v_raw_bill_id text;
  v_bill public.bills;
  v_alloc_cash numeric(15,2);
  v_alloc_dep numeric(15,2);
  v_remaining numeric(15,2);
  v_dep_before numeric(15,2);
  v_dep_after numeric(15,2);
  v_cash_before numeric(15,2);
  v_cash_after numeric(15,2);
  v_acc public.cash_accounts;
  v_est_is_estimate boolean;
  v_est_discount numeric(15,2);
  v_est_amount numeric(15,2);
BEGIN
  IF v_role NOT IN ('petugas', 'admin') THEN
    RAISE EXCEPTION 'Akses ditolak: peran ini tidak dapat mencatat pembayaran.';
  END IF;

  SELECT * INTO v_existing FROM public.payments WHERE idempotency_key = p_idempotency_key;
  IF FOUND THEN
    RETURN v_existing;
  END IF;

  IF p_method = 'transfer' AND NOT p_transfer_confirmed THEN
    RAISE EXCEPTION 'Transfer wajib dikonfirmasi sudah masuk ke rekening lembaga terlebih dahulu.';
  END IF;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_allocations)
  LOOP
    v_alloc_cash := COALESCE((v_item->>'amount_cash')::numeric, 0);
    v_alloc_dep := COALESCE((v_item->>'amount_deposit')::numeric, 0);
    IF v_alloc_cash < 0 OR v_alloc_dep < 0 OR (v_alloc_cash + v_alloc_dep) <= 0 THEN
      RAISE EXCEPTION 'Nominal alokasi tidak valid.';
    END IF;
    v_total_cash := v_total_cash + v_alloc_cash;
    v_total_deposit := v_total_deposit + v_alloc_dep;
  END LOOP;

  IF v_total_deposit > 0 THEN
    INSERT INTO public.student_deposit_accounts (student_id, balance)
    VALUES (p_student_id, 0) ON CONFLICT DO NOTHING;

    SELECT balance INTO v_dep_before
    FROM public.student_deposit_accounts WHERE student_id = p_student_id FOR UPDATE;
    IF v_dep_before < v_total_deposit THEN
      RAISE EXCEPTION 'Saldo deposit santri tidak mencukupi.';
    END IF;
  END IF;

  -- Terbitkan baris tagihan bulanan pra-terbit / terjadwal otomatis secara atomik jika diminta
  IF p_estimated_bills IS NOT NULL AND jsonb_array_length(p_estimated_bills) > 0 THEN
    SELECT id INTO v_active_year_id
    FROM public.academic_years
    WHERE is_active = true
      AND end_date >= (now() AT TIME ZONE 'Asia/Jakarta')::date
    ORDER BY start_date DESC
    LIMIT 1;

    FOR v_est IN SELECT * FROM jsonb_array_elements(p_estimated_bills)
    LOOP
      SELECT * INTO v_bill FROM public.bills
      WHERE student_id = p_student_id
        AND monthly_rule_id = (v_est->>'monthly_rule_id')::uuid
        AND period_month = (v_est->>'period_month')
        AND status <> 'batal'
      LIMIT 1;

      IF NOT FOUND THEN
        v_est_is_estimate := COALESCE((v_est->>'is_estimate')::boolean, true);
        v_est_amount := GREATEST(0, COALESCE((v_est->>'amount')::numeric, 0));
        v_est_discount := GREATEST(0, LEAST(v_est_amount, COALESCE((v_est->>'concession_amount')::numeric, 0)));

        INSERT INTO public.bills (
          student_id, academic_year_id, category, monthly_rule_id,
          title, period_month, base_amount, latest_amount, concession_amount,
          paid_amount, due_date, status, is_estimate
        ) VALUES (
          p_student_id,
          v_active_year_id,
          'bulanan',
          (v_est->>'monthly_rule_id')::uuid,
          COALESCE(NULLIF(trim(v_est->>'title'), ''), CASE WHEN v_est_is_estimate THEN 'Tagihan Bulanan (Estimasi)' ELSE 'Tagihan Bulanan' END),
          v_est->>'period_month',
          v_est_amount,
          v_est_amount,
          v_est_discount,
          0,
          COALESCE(NULLIF(trim(v_est->>'due_date'), '')::date, current_date),
          'belum_lunas',
          v_est_is_estimate
        ) RETURNING * INTO v_bill;
      END IF;

      v_temp_map := jsonb_set(v_temp_map, ARRAY[v_est->>'temp_id'], to_jsonb(v_bill.id::text));
    END LOOP;
  END IF;

  v_receipt_no := 'TRX-' || to_char(now() AT TIME ZONE 'Asia/Jakarta', 'YYMMDDHH24MISS') ||
                  '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));

  INSERT INTO public.payments (
    receipt_no, student_id, cashier_id, method, cash_amount, deposit_used,
    transfer_confirmed, transfer_reference, transfer_proof_url, idempotency_key, notes
  ) VALUES (
    v_receipt_no, p_student_id, auth.uid(), p_method, v_total_cash, v_total_deposit,
    CASE WHEN p_method = 'transfer' THEN true ELSE false END,
    p_transfer_reference, p_transfer_proof_url, p_idempotency_key, p_notes
  ) RETURNING * INTO v_payment;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_allocations)
  LOOP
    v_raw_bill_id := v_item->>'bill_id';
    IF v_temp_map ? v_raw_bill_id THEN
      v_resolved_bill_id := (v_temp_map->>v_raw_bill_id)::uuid;
    ELSE
      v_resolved_bill_id := v_raw_bill_id::uuid;
    END IF;

    SELECT * INTO v_bill FROM public.bills
    WHERE id = v_resolved_bill_id AND student_id = p_student_id FOR UPDATE;
    IF NOT FOUND OR v_bill.status = 'batal' THEN
      RAISE EXCEPTION 'Tagihan tidak valid atau sudah dibatalkan.';
    END IF;

    v_alloc_cash := COALESCE((v_item->>'amount_cash')::numeric, 0);
    v_alloc_dep := COALESCE((v_item->>'amount_deposit')::numeric, 0);
    v_remaining := v_bill.net_amount - v_bill.paid_amount;

    IF (v_alloc_cash + v_alloc_dep) > v_remaining THEN
      RAISE EXCEPTION 'Alokasi melebihi sisa kewajiban tagihan %', v_bill.title;
    END IF;

    INSERT INTO public.payment_allocations (payment_id, bill_id, amount_cash, amount_deposit)
    VALUES (v_payment.id, v_bill.id, v_alloc_cash, v_alloc_dep);

    UPDATE public.bills
    SET paid_amount = paid_amount + v_alloc_cash + v_alloc_dep,
        status = public.compute_bill_status(net_amount, paid_amount + v_alloc_cash + v_alloc_dep, status),
        updated_at = now()
    WHERE id = v_bill.id;
  END LOOP;

  IF v_total_deposit > 0 THEN
    v_dep_after := v_dep_before - v_total_deposit;
    UPDATE public.student_deposit_accounts SET balance = v_dep_after, updated_at = now()
    WHERE student_id = p_student_id;

    INSERT INTO public.student_deposit_ledger (
      student_id, tx_type, amount, balance_before, balance_after,
      ref_payment_id, reason, actor_id
    ) VALUES (
      p_student_id, 'pakai_tagihan', v_total_deposit, v_dep_before, v_dep_after,
      v_payment.id, 'Penggunaan deposit pada transaksi ' || v_receipt_no, auth.uid()
    );
  END IF;

  IF v_total_cash > 0 THEN
    IF p_cash_account_id IS NOT NULL THEN
      SELECT * INTO v_acc FROM public.cash_accounts WHERE id = p_cash_account_id FOR UPDATE;
    ELSIF p_method = 'transfer' THEN
      SELECT * INTO v_acc FROM public.cash_accounts
      WHERE bucket_type = 'bank_pesantren' AND is_active = true
      ORDER BY created_at ASC LIMIT 1 FOR UPDATE;
    ELSE
      SELECT * INTO v_acc FROM public.cash_accounts
      WHERE owner_user_id = auth.uid()
        AND bucket_type IN ('tunai_petugas', 'tunai_admin')
        AND is_active = true
      ORDER BY created_at ASC LIMIT 1 FOR UPDATE;

      IF NOT FOUND THEN
        INSERT INTO public.cash_accounts (bucket_type, owner_user_id, label, opening_balance, current_balance)
        VALUES (
          CASE WHEN v_role = 'admin' THEN 'tunai_admin'::public.cash_bucket_type ELSE 'tunai_petugas'::public.cash_bucket_type END,
          auth.uid(),
          CASE WHEN v_role = 'admin' THEN 'Kas Tunai Admin' ELSE 'Kas Tunai Petugas' END,
          0,
          0
        ) RETURNING * INTO v_acc;
      END IF;
    END IF;

    IF v_acc.id IS NOT NULL THEN
      IF p_method = 'transfer' AND v_acc.bucket_type <> 'bank_pesantren' THEN
        RAISE EXCEPTION 'Pembayaran transfer wajib diarahkan ke rekening bank pesantren, bukan kas tunai.';
      END IF;
      v_cash_before := v_acc.current_balance;
      v_cash_after := v_cash_before + v_total_cash;
      UPDATE public.cash_accounts SET current_balance = v_cash_after WHERE id = v_acc.id;
      INSERT INTO public.cash_movements (
        cash_account_id, direction, amount, balance_before, balance_after,
        ref_type, ref_id, notes, actor_id
      ) VALUES (
        v_acc.id, 'masuk', v_total_cash, v_cash_before, v_cash_after,
        'payment', v_payment.id, 'Pembayaran santri ' || v_receipt_no, auth.uid()
      );
    END IF;
  END IF;

  INSERT INTO public.audit_logs (actor_id, actor_role, action, entity_table, entity_id, summary, after_data)
  VALUES (auth.uid(), v_role, 'CATAT_PEMBAYARAN', 'payments', v_payment.id,
          'Transaksi ' || v_receipt_no || ' sebesar ' || (v_total_cash + v_total_deposit),
          to_jsonb(v_payment));

  RETURN v_payment;
END;
$$;

-- 5. Perbarui fungsi otomatisasi jam 01:00 WIB agar otomatis menerapkan pending_amount
--    saat bulan efektif tercapai & membersihkan status estimasi pada tagihan resmi.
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
  v_effective_amount numeric(15,2);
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
  SELECT id INTO v_active_year_id
  FROM public.academic_years
  WHERE is_active = true
    AND end_date >= v_today
  LIMIT 1;

  -- Terapkan jadwal tarif baru (A.8) jika bulan efektifnya sudah tiba
  UPDATE public.monthly_billing_rules
  SET amount = pending_amount,
      pending_amount = NULL,
      pending_effective_from_month = NULL,
      updated_at = now()
  WHERE pending_amount IS NOT NULL
    AND pending_effective_from_month IS NOT NULL
    AND v_today_month >= pending_effective_from_month;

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
    v_first_month_start := date_trunc('month', v_rule.start_date)::date;
    v_first_auto_date := (v_first_month_start + (v_rule.auto_publish_day - 1));
    IF v_first_auto_date <= v_rule.start_date THEN
      v_first_auto_date := ((v_first_month_start + interval '1 month')::date + (v_rule.auto_publish_day - 1));
    END IF;
    v_first_period_month := to_char(v_first_auto_date, 'YYYY-MM');

    IF v_today_month < v_first_period_month THEN
      CONTINUE;
    END IF;
    IF v_rule.auto_publish_until_month IS NOT NULL AND v_today_month > v_rule.auto_publish_until_month THEN
      CONTINUE;
    END IF;

    v_effective_amount := v_rule.amount;
    v_due_date := (date_trunc('month', v_today)::date + (v_rule.due_day - 1));

    -- Bersihkan tanda estimasi pada tagihan bulan ini yang sudah terlanjur dibuat
    UPDATE public.bills
    SET is_estimate = false,
        title = regexp_replace(title, '\s*\(Estimasi\)\s*$', '', 'i'),
        updated_at = now()
    WHERE monthly_rule_id = v_rule.id
      AND period_month = v_today_month
      AND status <> 'batal'
      AND (is_estimate = true OR title ILIKE '%(Estimasi)%');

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
          status,
          is_estimate
        ) VALUES (
          v_stu.id,
          v_active_year_id,
          'bulanan',
          v_rule.id,
          v_rule.name,
          v_today_month,
          v_effective_amount,
          v_effective_amount,
          0,
          0,
          v_due_date,
          'belum_lunas',
          false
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
          status,
          is_estimate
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
          'belum_lunas',
          false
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
