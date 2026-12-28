-- ============================================================================
-- PERBAIKAN CEPAT RLS, RPC PEMBAYARAN, SINKRONISASI TAGIHAN & PROFIL PETUGAS
-- Jalankan 1x di Supabase -> SQL Editor -> New query -> Run
-- ============================================================================

-- 1. Pastikan kebijakan INSERT tagihan & pembayaran tersedia (aman & idempotent)
DROP POLICY IF EXISTS "admin_insert_bills" ON public.bills;
CREATE POLICY "admin_insert_bills" ON public.bills FOR INSERT TO authenticated
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "admin_insert_nominal_changes" ON public.bill_nominal_changes;
CREATE POLICY "admin_insert_nominal_changes" ON public.bill_nominal_changes FOR INSERT TO authenticated
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "insert_payments_auth" ON public.payments;
CREATE POLICY "insert_payments_auth" ON public.payments FOR INSERT TO authenticated
  WITH CHECK (public.is_admin() OR (public.is_petugas() AND cashier_id = auth.uid()));

DROP POLICY IF EXISTS "admin_update_payments" ON public.payments;
CREATE POLICY "admin_update_payments" ON public.payments FOR UPDATE TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "insert_allocations_auth" ON public.payment_allocations;
CREATE POLICY "insert_allocations_auth" ON public.payment_allocations FOR INSERT TO authenticated
  WITH CHECK (public.current_user_role() IN ('admin', 'petugas'));

DROP POLICY IF EXISTS "upsert_deposit_accounts_auth" ON public.student_deposit_accounts;
CREATE POLICY "upsert_deposit_accounts_auth" ON public.student_deposit_accounts FOR INSERT TO authenticated
  WITH CHECK (public.current_user_role() IN ('admin', 'petugas'));

DROP POLICY IF EXISTS "update_deposit_accounts_auth" ON public.student_deposit_accounts;
CREATE POLICY "update_deposit_accounts_auth" ON public.student_deposit_accounts FOR UPDATE TO authenticated
  USING (public.current_user_role() IN ('admin', 'petugas'))
  WITH CHECK (public.current_user_role() IN ('admin', 'petugas'));

DROP POLICY IF EXISTS "insert_deposit_ledger_auth" ON public.student_deposit_ledger;
CREATE POLICY "insert_deposit_ledger_auth" ON public.student_deposit_ledger FOR INSERT TO authenticated
  WITH CHECK (public.current_user_role() IN ('admin', 'petugas'));

DROP POLICY IF EXISTS "admin_manage_cash_accounts" ON public.cash_accounts;
CREATE POLICY "admin_manage_cash_accounts" ON public.cash_accounts FOR ALL TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "admin_insert_expenses" ON public.expenses;
CREATE POLICY "admin_insert_expenses" ON public.expenses FOR INSERT TO authenticated
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "admin_update_expenses" ON public.expenses;
CREATE POLICY "admin_update_expenses" ON public.expenses FOR UPDATE TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "admin_insert_expense_history" ON public.expense_audit_history;
CREATE POLICY "admin_insert_expense_history" ON public.expense_audit_history FOR INSERT TO authenticated
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "insert_notifications_auth" ON public.notifications;
CREATE POLICY "insert_notifications_auth" ON public.notifications FOR INSERT TO authenticated
  WITH CHECK (public.current_user_role() IS NOT NULL);

DROP POLICY IF EXISTS "update_notifications_auth" ON public.notifications;
CREATE POLICY "update_notifications_auth" ON public.notifications FOR UPDATE TO authenticated
  USING (user_id = auth.uid() OR role_target = public.current_user_role() OR public.is_admin())
  WITH CHECK (user_id = auth.uid() OR role_target = public.current_user_role() OR public.is_admin());

DROP POLICY IF EXISTS "insert_audit_logs_auth" ON public.audit_logs;
CREATE POLICY "insert_audit_logs_auth" ON public.audit_logs FOR INSERT TO authenticated
  WITH CHECK (public.current_user_role() IS NOT NULL);

DROP POLICY IF EXISTS "admin_update_reset_requests" ON public.reset_requests;
CREATE POLICY "admin_update_reset_requests" ON public.reset_requests FOR UPDATE TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "insert_reset_approvals_auth" ON public.reset_approvals;
CREATE POLICY "insert_reset_approvals_auth" ON public.reset_approvals FOR INSERT TO authenticated
  WITH CHECK (public.current_user_role() IN ('pimpinan', 'petugas') AND approver_id = auth.uid());

DROP POLICY IF EXISTS "admin_insert_archives" ON public.historical_archives;
CREATE POLICY "admin_insert_archives" ON public.historical_archives FOR INSERT TO authenticated
  WITH CHECK (public.is_admin());

-- 2. Pastikan kolom bukti transfer tersedia & rpc_record_payment mendukung:
--    - Bukti pembayaran transfer (p_transfer_proof_url)
--    - Pembayaran tagihan bulanan pra-terbit / estimasi (p_estimated_bills) secara atomik
ALTER TABLE public.payments ADD COLUMN IF NOT EXISTS transfer_proof_url text;

DROP FUNCTION IF EXISTS public.rpc_record_payment(
  uuid, public.payment_method, jsonb, text, boolean, text, uuid, text
);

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

  -- Terbitkan baris tagihan bulanan pra-terbit (estimasi) secara atomik jika diminta
  IF p_estimated_bills IS NOT NULL AND jsonb_array_length(p_estimated_bills) > 0 THEN
    SELECT id INTO v_active_year_id
    FROM public.academic_years
    ORDER BY is_active DESC, start_date DESC
    LIMIT 1;

    IF v_active_year_id IS NULL THEN
      RAISE EXCEPTION 'Tahun ajaran aktif belum tersedia untuk membuat tagihan estimasi.';
    END IF;

    FOR v_est IN SELECT * FROM jsonb_array_elements(p_estimated_bills)
    LOOP
      SELECT * INTO v_bill FROM public.bills
      WHERE student_id = p_student_id
        AND monthly_rule_id = (v_est->>'monthly_rule_id')::uuid
        AND period_month = (v_est->>'period_month')
        AND status <> 'batal'
      LIMIT 1;

      IF NOT FOUND THEN
        INSERT INTO public.bills (
          student_id, academic_year_id, category, monthly_rule_id,
          title, period_month, base_amount, latest_amount, concession_amount,
          paid_amount, due_date, status
        ) VALUES (
          p_student_id,
          v_active_year_id,
          'bulanan',
          (v_est->>'monthly_rule_id')::uuid,
          COALESCE(NULLIF(trim(v_est->>'title'), ''), 'Tagihan Bulanan (Estimasi)'),
          v_est->>'period_month',
          GREATEST(0, COALESCE((v_est->>'amount')::numeric, 0)),
          GREATEST(0, COALESCE((v_est->>'amount')::numeric, 0)),
          0,
          0,
          COALESCE(NULLIF(trim(v_est->>'due_date'), '')::date, current_date),
          'belum_lunas'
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

-- 3. Rekonsiliasi tagihan yang terlanjur tidak sinkron (seperti Pendaftaran 650rb)
--    Menghitung ulang paid_amount & status berdasarkan alokasi pembayaran berstatus 'sah'
UPDATE public.bills b
SET paid_amount = LEAST(sub.total_paid, b.net_amount),
    status = public.compute_bill_status(b.net_amount, LEAST(sub.total_paid, b.net_amount), b.status),
    updated_at = now()
FROM (
  SELECT pa.bill_id, SUM(pa.amount_cash + pa.amount_deposit) AS total_paid
  FROM public.payment_allocations pa
  JOIN public.payments p ON p.id = pa.payment_id
  WHERE p.status = 'sah'
  GROUP BY pa.bill_id
) sub
WHERE b.id = sub.bill_id
  AND b.status <> 'batal'
  AND b.paid_amount < LEAST(sub.total_paid, b.net_amount);

-- 4. Trigger otomatis: setiap akun baru di Supabase Authentication otomatis mendapat profil
--    Default peran 'petugas' (hak akses terendah/aman); Admin dapat menaikkan peran ke 'admin'/'pimpinan' di menu Pengguna.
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
    true
  )
  ON CONFLICT (id) DO NOTHING;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_on_auth_user_created ON auth.users;
CREATE TRIGGER trg_on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_auth_user();

-- 5. Daftarkan otomatis SEMUA akun Auth yang sudah ada namun belum memiliki baris di public.user_profiles
--    (Langsung memperbaiki akun seperti liam... / dd6df664... tanpa perlu edit SQL per orang.)
INSERT INTO public.user_profiles (
  id, username, full_name, email, role, is_first_admin, must_change_password, is_active
)
SELECT
  u.id,
  left(COALESCE(NULLIF(lower(regexp_replace(split_part(COALESCE(u.email, ''), '@', 1), '[^a-z0-9._-]', '', 'g')), ''), 'user'), 17)
    || '.' || substr(u.id::text, 1, 6),
  COALESCE(
    NULLIF(trim(u.raw_user_meta_data->>'full_name'), ''),
    initcap(replace(replace(split_part(COALESCE(u.email, 'Anggota Baru'), '@', 1), '.', ' '), '_', ' '))
  ),
  COALESCE(u.email, 'user.' || substr(u.id::text, 1, 6) || '@pesantren.id'),
  'petugas'::public.user_role,
  false,
  false,
  true
FROM auth.users u
WHERE NOT EXISTS (
  SELECT 1 FROM public.user_profiles p WHERE p.id = u.id
)
ON CONFLICT (id) DO NOTHING;
