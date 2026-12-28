-- ============================================================================
-- SISTEM PEMBAYARAN SANTRI — SKEMA DATABASE SUPABASE LENGKAP (PRODUKSI V1.1)
-- ============================================================================
-- Bahasa      : Indonesia
-- Mata uang   : Rupiah (IDR)
-- Zona waktu  : Asia/Jakarta (WIB)
-- Prinsip     : Zero dummy data di produksi, RLS ketat, RPC atomik, audit penuh
--
-- CARA MENJALANKAN DI SUPABASE (HP MODE DESKTOP):
-- 1. Buka Project Supabase Anda -> menu "SQL Editor" -> "New query".
-- 2. Tempel seluruh isi file ini.
-- 3. Tekan tombol "Run".
-- 4. Pastikan muncul pesan sukses tanpa error merah.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ============================================================================
-- 1. TIPE ENUM
-- ============================================================================
DO $$ BEGIN
  CREATE TYPE public.user_role AS ENUM ('pimpinan', 'admin', 'petugas');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.gender_type AS ENUM ('L', 'P');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.student_status AS ENUM ('aktif', 'lulus', 'keluar', 'arsip');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.bill_category AS ENUM ('bulanan', 'nonbulanan');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.bill_status AS ENUM ('belum_lunas', 'sebagian', 'lunas', 'batal');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.payment_method AS ENUM ('tunai', 'transfer', 'deposit');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.payment_status AS ENUM ('sah', 'batal');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.concession_type AS ENUM ('nominal', 'persentase');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.deposit_tx_type AS ENUM (
    'bentuk_penurunan_nominal',
    'pakai_tagihan',
    'balik_pembatalan',
    'pengembalian',
    'koreksi'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.approval_status AS ENUM ('menunggu', 'disetujui', 'ditolak');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.cash_bucket_type AS ENUM (
    'tunai_petugas',
    'tunai_admin',
    'tunai_pimpinan',
    'bank_pesantren'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.handover_stage AS ENUM ('petugas_ke_admin', 'admin_ke_pimpinan');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.reset_status AS ENUM (
    'menunggu_persetujuan',
    'siap_eksekusi',
    'selesai',
    'kedaluwarsa',
    'dibatalkan'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ============================================================================
-- 2. IDENTITAS LEMBAGA, PENGGUNA, KATA MOTIVASI
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.institution_settings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  app_name text NOT NULL DEFAULT 'Sistem Pembayaran Santri',
  institution_name text NOT NULL DEFAULT 'Pesantren Anda',
  institution_code char(3) NOT NULL DEFAULT 'PPS' CHECK (institution_code ~ '^[A-Z]{3}$'),
  address text,
  phone text,
  logo_path text,
  bank_name text,
  bank_account_number text,
  bank_account_holder text,
  receipt_footer text DEFAULT 'Simpan bukti ini sebagai tanda terima pembayaran yang sah.',
  default_theme text NOT NULL DEFAULT 'cream-peach'
    CHECK (default_theme IN ('dark-plum', 'soft-lavender', 'cream-peach')),
  primary_color text DEFAULT '#F27B66',
  secondary_color text DEFAULT '#38C992',
  bg_color text DEFAULT '#FAF3EE',
  visual_motif text DEFAULT 'botanical-grid',
  updated_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.user_profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE RESTRICT,
  username text UNIQUE NOT NULL,
  full_name text NOT NULL,
  email text NOT NULL,
  phone text,
  role public.user_role NOT NULL,
  is_first_admin boolean NOT NULL DEFAULT false,
  must_change_password boolean NOT NULL DEFAULT true,
  is_active boolean NOT NULL DEFAULT true,
  last_login_at timestamptz,
  created_by uuid REFERENCES public.user_profiles(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Pastikan minimal 1 identitas lembaga tersedia (tanpa data dummy transaksi!)
INSERT INTO public.institution_settings (institution_name, institution_code)
SELECT 'Nama Pesantren Anda', 'PPS'
WHERE NOT EXISTS (SELECT 1 FROM public.institution_settings);

CREATE TABLE IF NOT EXISTS public.motivation_quotes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  quote_text text NOT NULL,
  author text,
  is_active boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  created_by uuid REFERENCES public.user_profiles(id),
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ============================================================================
-- 3. TAHUN AJARAN, KELAS, KAMAR, SANTRI & GENERATOR NIS ATOMIK
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.academic_years (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text UNIQUE NOT NULL,
  start_date date NOT NULL,
  end_date date NOT NULL,
  is_active boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (end_date > start_date)
);

-- Hanya boleh satu tahun ajaran aktif sekaligus
CREATE UNIQUE INDEX IF NOT EXISTS idx_single_active_academic_year
  ON public.academic_years (is_active) WHERE is_active = true;

CREATE TABLE IF NOT EXISTS public.classes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text UNIQUE NOT NULL,
  code text,
  is_active boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.rooms (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text UNIQUE NOT NULL,
  code text,
  is_active boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.nis_sequences (
  prefix char(3) NOT NULL,
  yymm char(4) NOT NULL,
  last_number integer NOT NULL DEFAULT 0,
  PRIMARY KEY (prefix, yymm)
);

CREATE TABLE IF NOT EXISTS public.students (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nik text UNIQUE NOT NULL CHECK (char_length(trim(nik)) >= 8),
  nis text UNIQUE NOT NULL,
  full_name text NOT NULL CHECK (char_length(trim(full_name)) >= 2),
  gender public.gender_type NOT NULL,
  photo_path text NOT NULL,
  qr_token uuid UNIQUE NOT NULL DEFAULT gen_random_uuid(),
  address text,
  class_id uuid REFERENCES public.classes(id),
  room_id uuid REFERENCES public.rooms(id),
  entry_year integer,
  guardian_name text,
  guardian_phone text,
  status public.student_status NOT NULL DEFAULT 'aktif',
  archived_at timestamptz,
  archive_reason text,
  created_by uuid REFERENCES public.user_profiles(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_students_status ON public.students(status);
CREATE INDEX IF NOT EXISTS idx_students_class_room ON public.students(class_id, room_id);
CREATE INDEX IF NOT EXISTS idx_students_search ON public.students(lower(full_name), nis, nik);

-- ============================================================================
-- 4. TAGIHAN BULANAN, KATALOG, PENUGASAN NONBULANAN & PERUBAHAN NOMINAL
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.monthly_billing_rules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text UNIQUE NOT NULL,
  name text NOT NULL,
  due_day integer NOT NULL CHECK (due_day BETWEEN 1 AND 28),
  start_date date NOT NULL,
  deactivated_at date,
  amount numeric(15,2) NOT NULL CHECK (amount >= 0),
  target_all boolean NOT NULL DEFAULT false,
  target_class_ids uuid[] NOT NULL DEFAULT '{}',
  target_room_ids uuid[] NOT NULL DEFAULT '{}',
  notes text,
  is_active boolean NOT NULL DEFAULT true,
  created_by uuid REFERENCES public.user_profiles(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.bill_catalog (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text UNIQUE NOT NULL,
  name text NOT NULL,
  default_amount numeric(15,2) NOT NULL CHECK (default_amount >= 0),
  is_active boolean NOT NULL DEFAULT true,
  notes text,
  created_by uuid REFERENCES public.user_profiles(id),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.bill_assignments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  catalog_id uuid NOT NULL REFERENCES public.bill_catalog(id),
  academic_year_id uuid REFERENCES public.academic_years(id),
  title text NOT NULL,
  amount numeric(15,2) NOT NULL CHECK (amount >= 0),
  due_date date NOT NULL,
  target_all boolean NOT NULL DEFAULT false,
  target_class_ids uuid[] NOT NULL DEFAULT '{}',
  target_room_ids uuid[] NOT NULL DEFAULT '{}',
  notes text,
  assigned_by uuid REFERENCES public.user_profiles(id),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.bills (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id uuid NOT NULL REFERENCES public.students(id),
  academic_year_id uuid REFERENCES public.academic_years(id),
  category public.bill_category NOT NULL,
  monthly_rule_id uuid REFERENCES public.monthly_billing_rules(id),
  catalog_id uuid REFERENCES public.bill_catalog(id),
  assignment_id uuid REFERENCES public.bill_assignments(id),
  title text NOT NULL,
  period_month text CHECK (period_month IS NULL OR period_month ~ '^\d{4}-\d{2}$'),
  base_amount numeric(15,2) NOT NULL CHECK (base_amount >= 0),
  latest_amount numeric(15,2) NOT NULL CHECK (latest_amount >= 0),
  concession_amount numeric(15,2) NOT NULL DEFAULT 0 CHECK (concession_amount >= 0),
  net_amount numeric(15,2) GENERATED ALWAYS AS (GREATEST(latest_amount - concession_amount, 0)) STORED,
  paid_amount numeric(15,2) NOT NULL DEFAULT 0 CHECK (paid_amount >= 0),
  due_date date NOT NULL,
  status public.bill_status NOT NULL DEFAULT 'belum_lunas',
  target_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Mencegah tagihan bulanan ganda untuk santri, aturan, dan periode yang sama
CREATE UNIQUE INDEX IF NOT EXISTS idx_unique_monthly_bill
  ON public.bills(student_id, monthly_rule_id, period_month)
  WHERE monthly_rule_id IS NOT NULL AND period_month IS NOT NULL AND status <> 'batal';

-- Mencegah tagihan nonbulanan ganda untuk santri dan penugasan yang sama
CREATE UNIQUE INDEX IF NOT EXISTS idx_unique_nonmonthly_bill
  ON public.bills(student_id, assignment_id)
  WHERE assignment_id IS NOT NULL AND status <> 'batal';

CREATE INDEX IF NOT EXISTS idx_bills_student_status ON public.bills(student_id, status);
CREATE INDEX IF NOT EXISTS idx_bills_due_date ON public.bills(due_date, status);

CREATE TABLE IF NOT EXISTS public.bill_nominal_changes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  monthly_rule_id uuid NOT NULL REFERENCES public.monthly_billing_rules(id),
  old_amount numeric(15,2) NOT NULL,
  new_amount numeric(15,2) NOT NULL CHECK (new_amount >= 0),
  effective_from_month text NOT NULL CHECK (effective_from_month ~ '^\d{4}-\d{2}$'),
  effective_to_month text CHECK (effective_to_month IS NULL OR effective_to_month ~ '^\d{4}-\d{2}$'),
  affected_bill_count integer NOT NULL DEFAULT 0,
  total_deposit_generated numeric(15,2) NOT NULL DEFAULT 0,
  notes text,
  changed_by uuid NOT NULL REFERENCES public.user_profiles(id),
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ============================================================================
-- 5. POTONGAN & KERINGANAN (PERSENTASE DARI NOMINAL TAGIHAN TERBARU!)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.concession_rules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  bill_category public.bill_category NOT NULL,
  monthly_rule_id uuid REFERENCES public.monthly_billing_rules(id),
  catalog_id uuid REFERENCES public.bill_catalog(id),
  student_id uuid REFERENCES public.students(id),
  target_class_ids uuid[] NOT NULL DEFAULT '{}',
  target_room_ids uuid[] NOT NULL DEFAULT '{}',
  concession_type public.concession_type NOT NULL,
  value numeric(15,2) NOT NULL CHECK (value > 0),
  start_date date NOT NULL,
  end_date date,
  is_active boolean NOT NULL DEFAULT true,
  notes text,
  created_by uuid REFERENCES public.user_profiles(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (concession_type <> 'persentase' OR value <= 100)
);

-- Satu santri maksimal satu keringanan aktif untuk satu jenis tagihan bulanan/katalog
CREATE UNIQUE INDEX IF NOT EXISTS idx_one_active_concession_monthly
  ON public.concession_rules(student_id, monthly_rule_id)
  WHERE is_active = true AND student_id IS NOT NULL AND monthly_rule_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_one_active_concession_catalog
  ON public.concession_rules(student_id, catalog_id)
  WHERE is_active = true AND student_id IS NOT NULL AND catalog_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.bill_concession_snapshots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  bill_id uuid NOT NULL REFERENCES public.bills(id),
  concession_rule_id uuid REFERENCES public.concession_rules(id),
  concession_type public.concession_type NOT NULL,
  rule_value numeric(15,2) NOT NULL,
  basis_latest_amount numeric(15,2) NOT NULL,
  computed_discount numeric(15,2) NOT NULL CHECK (computed_discount >= 0),
  reason text NOT NULL,
  actor_id uuid REFERENCES public.user_profiles(id),
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ============================================================================
-- 6. PEMBAYARAN, ALOKASI MULTI-TAGIHAN, PEMBATALAN & DEPOSIT SANTRI
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  receipt_no text UNIQUE NOT NULL,
  student_id uuid NOT NULL REFERENCES public.students(id),
  cashier_id uuid NOT NULL REFERENCES public.user_profiles(id),
  method public.payment_method NOT NULL,
  cash_amount numeric(15,2) NOT NULL DEFAULT 0 CHECK (cash_amount >= 0),
  deposit_used numeric(15,2) NOT NULL DEFAULT 0 CHECK (deposit_used >= 0),
  total_applied numeric(15,2) GENERATED ALWAYS AS (cash_amount + deposit_used) STORED,
  transfer_confirmed boolean NOT NULL DEFAULT false,
  transfer_reference text,
  transfer_proof_url text,
  idempotency_key text UNIQUE NOT NULL,
  status public.payment_status NOT NULL DEFAULT 'sah',
  notes text,
  paid_at timestamptz NOT NULL DEFAULT now(),
  cancelled_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_payments_student ON public.payments(student_id, paid_at DESC);
CREATE INDEX IF NOT EXISTS idx_payments_cashier_date ON public.payments(cashier_id, paid_at DESC);

CREATE TABLE IF NOT EXISTS public.payment_allocations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  payment_id uuid NOT NULL REFERENCES public.payments(id),
  bill_id uuid NOT NULL REFERENCES public.bills(id),
  amount_cash numeric(15,2) NOT NULL DEFAULT 0 CHECK (amount_cash >= 0),
  amount_deposit numeric(15,2) NOT NULL DEFAULT 0 CHECK (amount_deposit >= 0),
  total_allocated numeric(15,2) GENERATED ALWAYS AS (amount_cash + amount_deposit) STORED,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.payment_cancellation_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  payment_id uuid NOT NULL REFERENCES public.payments(id),
  requested_by uuid NOT NULL REFERENCES public.user_profiles(id),
  reason text NOT NULL,
  status public.approval_status NOT NULL DEFAULT 'menunggu',
  reviewed_by uuid REFERENCES public.user_profiles(id),
  review_notes text,
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.student_deposit_accounts (
  student_id uuid PRIMARY KEY REFERENCES public.students(id),
  balance numeric(15,2) NOT NULL DEFAULT 0 CHECK (balance >= 0),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.student_deposit_ledger (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id uuid NOT NULL REFERENCES public.students(id),
  tx_type public.deposit_tx_type NOT NULL,
  amount numeric(15,2) NOT NULL CHECK (amount > 0),
  balance_before numeric(15,2) NOT NULL CHECK (balance_before >= 0),
  balance_after numeric(15,2) NOT NULL CHECK (balance_after >= 0),
  ref_payment_id uuid REFERENCES public.payments(id),
  ref_bill_id uuid REFERENCES public.bills(id),
  ref_nominal_change_id uuid REFERENCES public.bill_nominal_changes(id),
  refund_method public.payment_method,
  refund_reference text,
  refund_proof_path text,
  reason text NOT NULL,
  actor_id uuid NOT NULL REFERENCES public.user_profiles(id),
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ============================================================================
-- 7. KAS, PEMASUKAN LAIN, PENGELUARAN (ADMIN SAH LANGSUNG), SETORAN
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.financial_categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind text NOT NULL CHECK (kind IN ('pemasukan', 'pengeluaran')),
  name text NOT NULL,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(kind, name)
);

CREATE TABLE IF NOT EXISTS public.cash_accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  bucket_type public.cash_bucket_type NOT NULL,
  owner_user_id uuid REFERENCES public.user_profiles(id),
  label text NOT NULL,
  bank_name text,
  account_number text,
  opening_balance numeric(15,2) NOT NULL DEFAULT 0,
  current_balance numeric(15,2) NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.cash_movements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cash_account_id uuid NOT NULL REFERENCES public.cash_accounts(id),
  direction text NOT NULL CHECK (direction IN ('masuk', 'keluar')),
  amount numeric(15,2) NOT NULL CHECK (amount > 0),
  balance_before numeric(15,2) NOT NULL,
  balance_after numeric(15,2) NOT NULL,
  ref_type text NOT NULL,
  ref_id uuid,
  notes text,
  actor_id uuid NOT NULL REFERENCES public.user_profiles(id),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.other_income (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  category_id uuid REFERENCES public.financial_categories(id),
  category_label text NOT NULL,
  amount numeric(15,2) NOT NULL CHECK (amount > 0),
  method public.payment_method NOT NULL CHECK (method IN ('tunai', 'transfer')),
  cash_account_id uuid NOT NULL REFERENCES public.cash_accounts(id),
  income_date date NOT NULL DEFAULT (now() AT TIME ZONE 'Asia/Jakarta')::date,
  description text NOT NULL,
  proof_path text,
  created_by uuid NOT NULL REFERENCES public.user_profiles(id),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.expenses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  category_id uuid REFERENCES public.financial_categories(id),
  category_label text NOT NULL,
  amount numeric(15,2) NOT NULL CHECK (amount > 0),
  method public.payment_method NOT NULL CHECK (method IN ('tunai', 'transfer')),
  cash_account_id uuid NOT NULL REFERENCES public.cash_accounts(id),
  expense_date date NOT NULL DEFAULT (now() AT TIME ZONE 'Asia/Jakarta')::date,
  description text NOT NULL,
  proof_path text,
  status text NOT NULL DEFAULT 'sah' CHECK (status IN ('sah', 'koreksi', 'batal')),
  created_by uuid NOT NULL REFERENCES public.user_profiles(id),
  approved_by uuid NOT NULL REFERENCES public.user_profiles(id),
  approved_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Histori pembuatan dan perubahan pengeluaran wajib tersimpan selamanya
CREATE TABLE IF NOT EXISTS public.expense_audit_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  expense_id uuid NOT NULL REFERENCES public.expenses(id),
  action text NOT NULL CHECK (action IN ('buat_sah', 'ubah', 'batalkan')),
  actor_id uuid NOT NULL REFERENCES public.user_profiles(id),
  reason text NOT NULL,
  before_data jsonb,
  after_data jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.cash_reconciliations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cash_account_id uuid NOT NULL REFERENCES public.cash_accounts(id),
  user_id uuid NOT NULL REFERENCES public.user_profiles(id),
  system_balance numeric(15,2) NOT NULL,
  actual_balance numeric(15,2) NOT NULL CHECK (actual_balance >= 0),
  difference numeric(15,2) GENERATED ALWAYS AS (actual_balance - system_balance) STORED,
  reason text,
  proof_path text,
  reconciled_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.handover_deposits (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  handover_no text UNIQUE NOT NULL,
  stage public.handover_stage NOT NULL,
  from_user_id uuid NOT NULL REFERENCES public.user_profiles(id),
  to_user_id uuid REFERENCES public.user_profiles(id),
  from_account_id uuid NOT NULL REFERENCES public.cash_accounts(id),
  to_account_id uuid REFERENCES public.cash_accounts(id),
  system_amount numeric(15,2) NOT NULL,
  submitted_amount numeric(15,2) NOT NULL CHECK (submitted_amount > 0),
  received_amount numeric(15,2),
  difference numeric(15,2),
  difference_reason text,
  status public.approval_status NOT NULL DEFAULT 'menunggu',
  proof_path text,
  submitted_at timestamptz NOT NULL DEFAULT now(),
  confirmed_at timestamptz
);

-- ============================================================================
-- 8. NOTIFIKASI, AUDIT LOG, BACKUP, ARSIP & RESET 24 JAM
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES public.user_profiles(id),
  role_target public.user_role,
  title text NOT NULL,
  body text NOT NULL,
  link_page text,
  is_read boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id uuid REFERENCES public.user_profiles(id),
  actor_role public.user_role,
  action text NOT NULL,
  entity_table text NOT NULL,
  entity_id uuid,
  summary text NOT NULL,
  before_data jsonb,
  after_data jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON public.audit_logs(created_at DESC);

CREATE TABLE IF NOT EXISTS public.backups (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  label text NOT NULL,
  format text NOT NULL DEFAULT 'json-full',
  included_tables text[] NOT NULL DEFAULT '{}',
  checksum_sha256 text,
  verified boolean NOT NULL DEFAULT false,
  verified_at timestamptz,
  storage_note text,
  created_by uuid NOT NULL REFERENCES public.user_profiles(id),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.reset_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  requested_by uuid NOT NULL REFERENCES public.user_profiles(id),
  backup_id uuid NOT NULL REFERENCES public.backups(id),
  reason text NOT NULL,
  scope_summary text NOT NULL,
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '24 hours'),
  status public.reset_status NOT NULL DEFAULT 'menunggu_persetujuan',
  executed_by uuid REFERENCES public.user_profiles(id),
  executed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.reset_approvals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reset_request_id uuid NOT NULL REFERENCES public.reset_requests(id),
  approver_id uuid NOT NULL REFERENCES public.user_profiles(id),
  approver_role public.user_role NOT NULL,
  confirmed_label text NOT NULL DEFAULT 'Konfirmasi Reset Aplikasi',
  approved_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(reset_request_id, approver_id)
);

CREATE TABLE IF NOT EXISTS public.historical_archives (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  archive_code text UNIQUE NOT NULL,
  reset_request_id uuid REFERENCES public.reset_requests(id),
  label text NOT NULL,
  summary jsonb NOT NULL DEFAULT '{}'::jsonb,
  payload jsonb NOT NULL,
  created_by uuid NOT NULL REFERENCES public.user_profiles(id),
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ============================================================================
-- 9. FUNGSI HELPER OTORISASI & BISNIS
-- ============================================================================
CREATE OR REPLACE FUNCTION public.current_user_role()
RETURNS public.user_role
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, extensions AS $$
  SELECT role FROM public.user_profiles WHERE id = auth.uid() AND is_active = true;
$$;

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, extensions AS $$
  SELECT COALESCE((SELECT role = 'admin' AND is_active FROM public.user_profiles WHERE id = auth.uid()), false);
$$;

CREATE OR REPLACE FUNCTION public.is_pimpinan()
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, extensions AS $$
  SELECT COALESCE((SELECT role = 'pimpinan' AND is_active FROM public.user_profiles WHERE id = auth.uid()), false);
$$;

CREATE OR REPLACE FUNCTION public.is_petugas()
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, extensions AS $$
  SELECT COALESCE((SELECT role = 'petugas' AND is_active FROM public.user_profiles WHERE id = auth.uid()), false);
$$;

CREATE OR REPLACE FUNCTION public.match_student_target(
  p_target_all boolean,
  p_class_ids uuid[],
  p_room_ids uuid[],
  p_student_class_id uuid,
  p_student_room_id uuid
)
RETURNS boolean
LANGUAGE sql IMMUTABLE AS $$
  -- Antar-kelas = OR, Antar-kamar = OR, Kelas & Kamar digabung = AND
  SELECT CASE
    WHEN p_target_all THEN true
    ELSE (
      (COALESCE(array_length(p_class_ids, 1), 0) = 0 OR p_student_class_id = ANY(p_class_ids))
      AND
      (COALESCE(array_length(p_room_ids, 1), 0) = 0 OR p_student_room_id = ANY(p_room_ids))
      AND
      (COALESCE(array_length(p_class_ids, 1), 0) > 0 OR COALESCE(array_length(p_room_ids, 1), 0) > 0)
    )
  END;
$$;

-- Generator NIS atomik: 3 huruf kapital + YYMM + 4 digit urut (contoh: PPS26120001)
CREATE OR REPLACE FUNCTION public.generate_next_nis(p_prefix char(3) DEFAULT NULL)
RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions AS $$
DECLARE
  v_prefix char(3);
  v_yymm char(4);
  v_seq integer;
BEGIN
  IF p_prefix IS NULL THEN
    SELECT institution_code INTO v_prefix FROM public.institution_settings LIMIT 1;
  ELSE
    v_prefix := upper(p_prefix);
  END IF;
  v_yymm := to_char(now() AT TIME ZONE 'Asia/Jakarta', 'YYMM');

  INSERT INTO public.nis_sequences (prefix, yymm, last_number)
  VALUES (v_prefix, v_yymm, 1)
  ON CONFLICT (prefix, yymm)
  DO UPDATE SET last_number = public.nis_sequences.last_number + 1
  RETURNING last_number INTO v_seq;

  RETURN v_prefix || v_yymm || lpad(v_seq::text, 4, '0');
END;
$$;

-- Hitung ulang status tagihan berdasarkan net_amount dan paid_amount
CREATE OR REPLACE FUNCTION public.compute_bill_status(
  p_net_amount numeric,
  p_paid_amount numeric,
  p_current_status public.bill_status
)
RETURNS public.bill_status
LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE
    WHEN p_current_status = 'batal' THEN 'batal'::public.bill_status
    WHEN p_paid_amount >= p_net_amount AND p_net_amount >= 0 THEN 'lunas'::public.bill_status
    WHEN p_paid_amount > 0 THEN 'sebagian'::public.bill_status
    ELSE 'belum_lunas'::public.bill_status
  END;
$$;

-- ============================================================================
-- 10. FUNGSI RPC ATOMIK (TRANSAKSI AMAN & TERLINDUNGI)
-- ============================================================================

-- 10.1 Tambah santri (HANYA ADMIN — Petugas ditolak tegas!)
CREATE OR REPLACE FUNCTION public.rpc_create_student(
  p_nik text,
  p_full_name text,
  p_gender public.gender_type,
  p_photo_path text,
  p_nis text DEFAULT NULL,
  p_address text DEFAULT NULL,
  p_class_id uuid DEFAULT NULL,
  p_room_id uuid DEFAULT NULL,
  p_entry_year integer DEFAULT NULL,
  p_guardian_name text DEFAULT NULL,
  p_guardian_phone text DEFAULT NULL
)
RETURNS public.students
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions AS $$
DECLARE
  v_nis text;
  v_student public.students;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Akses ditolak: hanya Admin yang boleh menambahkan data santri.';
  END IF;

  v_nis := COALESCE(NULLIF(trim(p_nis), ''), public.generate_next_nis(NULL));

  INSERT INTO public.students (
    nik, nis, full_name, gender, photo_path, address, class_id, room_id,
    entry_year, guardian_name, guardian_phone, created_by
  ) VALUES (
    trim(p_nik), upper(v_nis), trim(p_full_name), p_gender, p_photo_path,
    p_address, p_class_id, p_room_id, p_entry_year, p_guardian_name, p_guardian_phone, auth.uid()
  )
  RETURNING * INTO v_student;

  INSERT INTO public.student_deposit_accounts (student_id, balance)
  VALUES (v_student.id, 0) ON CONFLICT DO NOTHING;

  INSERT INTO public.audit_logs (actor_id, actor_role, action, entity_table, entity_id, summary, after_data)
  VALUES (auth.uid(), 'admin', 'TAMBAH_SANTRI', 'students', v_student.id,
          'Menambah santri ' || v_student.full_name || ' (' || v_student.nis || ')',
          to_jsonb(v_student));

  RETURN v_student;
END;
$$;

-- 10.2 Perubahan nominal tagihan bulanan:
--      - Menghitung ulang persentase keringanan dari NOMINAL TERBARU!
--      - Kelebihan bayar akibat penurunan nominal otomatis menjadi DEPOSIT SANTRI!
CREATE OR REPLACE FUNCTION public.rpc_apply_nominal_change(
  p_monthly_rule_id uuid,
  p_new_amount numeric,
  p_effective_from_month text,
  p_effective_to_month text DEFAULT NULL,
  p_notes text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions AS $$
DECLARE
  v_rule public.monthly_billing_rules;
  v_change_id uuid;
  v_bill record;
  v_concession record;
  v_new_concession numeric(15,2);
  v_new_net numeric(15,2);
  v_excess numeric(15,2);
  v_bal_before numeric(15,2);
  v_bal_after numeric(15,2);
  v_affected integer := 0;
  v_total_deposit numeric(15,2) := 0;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Akses ditolak: hanya Admin yang dapat mengubah nominal tagihan.';
  END IF;
  IF p_new_amount < 0 THEN
    RAISE EXCEPTION 'Nominal baru tidak boleh negatif.';
  END IF;

  SELECT * INTO v_rule FROM public.monthly_billing_rules WHERE id = p_monthly_rule_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Aturan tagihan bulanan tidak ditemukan.';
  END IF;

  INSERT INTO public.bill_nominal_changes (
    monthly_rule_id, old_amount, new_amount, effective_from_month, effective_to_month, notes, changed_by
  ) VALUES (
    p_monthly_rule_id, v_rule.amount, p_new_amount, p_effective_from_month, p_effective_to_month, p_notes, auth.uid()
  ) RETURNING id INTO v_change_id;

  FOR v_bill IN
    SELECT * FROM public.bills
    WHERE monthly_rule_id = p_monthly_rule_id
      AND status <> 'batal'
      AND period_month >= p_effective_from_month
      AND (p_effective_to_month IS NULL OR period_month <= p_effective_to_month)
    FOR UPDATE
  LOOP
    -- Hitung ulang keringanan aktif: persentase dihitung dari NOMINAL TAGIHAN TERBARU
    v_new_concession := 0;
    SELECT * INTO v_concession
    FROM public.concession_rules
    WHERE is_active = true
      AND monthly_rule_id = p_monthly_rule_id
      AND (student_id = v_bill.student_id OR student_id IS NULL)
      AND start_date <= v_bill.due_date
      AND (end_date IS NULL OR end_date >= v_bill.due_date)
    ORDER BY (student_id IS NOT NULL) DESC, created_at DESC
    LIMIT 1;

    IF FOUND THEN
      IF v_concession.concession_type = 'persentase' THEN
        v_new_concession := LEAST(ROUND(p_new_amount * (v_concession.value / 100.0), 2), p_new_amount);
      ELSE
        v_new_concession := LEAST(v_concession.value, p_new_amount);
      END IF;

      INSERT INTO public.bill_concession_snapshots (
        bill_id, concession_rule_id, concession_type, rule_value, basis_latest_amount,
        computed_discount, reason, actor_id
      ) VALUES (
        v_bill.id, v_concession.id, v_concession.concession_type, v_concession.value,
        p_new_amount, v_new_concession, 'Hitung ulang otomatis saat perubahan nominal', auth.uid()
      );
    END IF;

    v_new_net := GREATEST(p_new_amount - v_new_concession, 0);

    -- Jika pembayaran sah melebihi tagihan baru akibat penurunan nominal -> DEPOSIT SANTRI
    IF v_bill.paid_amount > v_new_net THEN
      v_excess := v_bill.paid_amount - v_new_net;

      INSERT INTO public.student_deposit_accounts (student_id, balance)
      VALUES (v_bill.student_id, 0) ON CONFLICT DO NOTHING;

      SELECT balance INTO v_bal_before
      FROM public.student_deposit_accounts WHERE student_id = v_bill.student_id FOR UPDATE;
      v_bal_after := v_bal_before + v_excess;

      UPDATE public.student_deposit_accounts
      SET balance = v_bal_after, updated_at = now()
      WHERE student_id = v_bill.student_id;

      INSERT INTO public.student_deposit_ledger (
        student_id, tx_type, amount, balance_before, balance_after,
        ref_bill_id, ref_nominal_change_id, reason, actor_id
      ) VALUES (
        v_bill.student_id, 'bentuk_penurunan_nominal', v_excess, v_bal_before, v_bal_after,
        v_bill.id, v_change_id,
        'Kelebihan pembayaran akibat penurunan nominal ' || v_bill.title || ' (' || v_bill.period_month || ')',
        auth.uid()
      );

      UPDATE public.bills
      SET latest_amount = p_new_amount,
          concession_amount = v_new_concession,
          paid_amount = v_new_net,
          status = 'lunas',
          updated_at = now()
      WHERE id = v_bill.id;

      v_total_deposit := v_total_deposit + v_excess;
    ELSE
      UPDATE public.bills
      SET latest_amount = p_new_amount,
          concession_amount = v_new_concession,
          status = public.compute_bill_status(v_new_net, v_bill.paid_amount, v_bill.status),
          updated_at = now()
      WHERE id = v_bill.id;
    END IF;

    v_affected := v_affected + 1;
  END LOOP;

  UPDATE public.monthly_billing_rules SET amount = p_new_amount, updated_at = now() WHERE id = p_monthly_rule_id;
  UPDATE public.bill_nominal_changes
  SET affected_bill_count = v_affected, total_deposit_generated = v_total_deposit
  WHERE id = v_change_id;

  INSERT INTO public.audit_logs (actor_id, actor_role, action, entity_table, entity_id, summary, after_data)
  VALUES (auth.uid(), 'admin', 'UBAH_NOMINAL_TAGIHAN', 'bill_nominal_changes', v_change_id,
          'Ubah nominal ' || v_rule.name || ' dari ' || v_rule.amount || ' menjadi ' || p_new_amount ||
          ' (' || v_affected || ' tagihan terdampak, deposit terbentuk ' || v_total_deposit || ')',
          jsonb_build_object('affected', v_affected, 'deposit_generated', v_total_deposit));

  RETURN jsonb_build_object(
    'change_id', v_change_id,
    'affected_bills', v_affected,
    'deposit_generated', v_total_deposit
  );
END;
$$;

-- 10.3 Catat pembayaran atomik & idempotent (tunai / transfer / multi-tagihan / deposit)
CREATE OR REPLACE FUNCTION public.rpc_record_payment(
  p_student_id uuid,
  p_method public.payment_method,
  p_allocations jsonb, -- [{"bill_id": "...", "amount_cash": 100000, "amount_deposit": 0}]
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

  -- Idempotensi: jika double-submit dengan key yang sama, kembalikan transaksi lama
  SELECT * INTO v_existing FROM public.payments WHERE idempotency_key = p_idempotency_key;
  IF FOUND THEN
    RETURN v_existing;
  END IF;

  IF p_method = 'transfer' AND NOT p_transfer_confirmed THEN
    RAISE EXCEPTION 'Transfer wajib dikonfirmasi sudah masuk ke rekening lembaga terlebih dahulu.';
  END IF;

  -- Validasi awal alokasi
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

  -- Kunci akun deposit bila menggunakan deposit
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

  -- Proses setiap alokasi tagihan secara atomik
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

  -- Catat mutasi deposit bila ada deposit terpakai (bukan penerimaan kas baru!)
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

  -- Catat pergerakan kas sesuai metode (transfer TIDAK masuk kas tunai Petugas!)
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

-- 10.4 Pengeluaran langsung disahkan Admin (Petugas ditolak tegas!)
CREATE OR REPLACE FUNCTION public.rpc_record_expense(
  p_category_label text,
  p_amount numeric,
  p_method public.payment_method,
  p_cash_account_id uuid,
  p_description text,
  p_expense_date date DEFAULT NULL,
  p_proof_path text DEFAULT NULL,
  p_category_id uuid DEFAULT NULL
)
RETURNS public.expenses
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions AS $$
DECLARE
  v_expense public.expenses;
  v_acc public.cash_accounts;
  v_before numeric(15,2);
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Akses ditolak: hanya Admin yang boleh mencatat dan mengesahkan pengeluaran.';
  END IF;
  IF p_amount <= 0 THEN
    RAISE EXCEPTION 'Nominal pengeluaran harus lebih besar dari nol.';
  END IF;

  SELECT * INTO v_acc FROM public.cash_accounts WHERE id = p_cash_account_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Akun kas sumber tidak ditemukan.';
  END IF;

  v_before := v_acc.current_balance;
  UPDATE public.cash_accounts SET current_balance = v_before - p_amount WHERE id = v_acc.id;

  INSERT INTO public.expenses (
    category_id, category_label, amount, method, cash_account_id,
    expense_date, description, proof_path, status, created_by, approved_by
  ) VALUES (
    p_category_id, trim(p_category_label), p_amount, p_method, p_cash_account_id,
    COALESCE(p_expense_date, (now() AT TIME ZONE 'Asia/Jakarta')::date),
    trim(p_description), p_proof_path, 'sah', auth.uid(), auth.uid()
  ) RETURNING * INTO v_expense;

  INSERT INTO public.expense_audit_history (expense_id, action, actor_id, reason, after_data)
  VALUES (v_expense.id, 'buat_sah', auth.uid(), 'Pengeluaran dicatat dan disahkan langsung oleh Admin', to_jsonb(v_expense));

  INSERT INTO public.cash_movements (
    cash_account_id, direction, amount, balance_before, balance_after,
    ref_type, ref_id, notes, actor_id
  ) VALUES (
    v_acc.id, 'keluar', p_amount, v_before, v_before - p_amount,
    'expense', v_expense.id, trim(p_description), auth.uid()
  );

  INSERT INTO public.audit_logs (actor_id, actor_role, action, entity_table, entity_id, summary, after_data)
  VALUES (auth.uid(), 'admin', 'PENGELUARAN_SAH', 'expenses', v_expense.id,
          'Pengeluaran ' || p_category_label || ' sebesar ' || p_amount, to_jsonb(v_expense));

  RETURN v_expense;
END;
$$;

-- 10.5 Konfirmasi Reset Aplikasi (1 Pimpinan + 2 Petugas berbeda dalam 24 jam)
CREATE OR REPLACE FUNCTION public.rpc_approve_reset(p_reset_request_id uuid)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions AS $$
DECLARE
  v_req public.reset_requests;
  v_role public.user_role := public.current_user_role();
  v_pimpinan_cnt integer;
  v_petugas_cnt integer;
BEGIN
  IF v_role NOT IN ('pimpinan', 'petugas') THEN
    RAISE EXCEPTION 'Hanya 1 Pimpinan dan 2 Petugas berbeda yang memberikan persetujuan reset.';
  END IF;

  SELECT * INTO v_req FROM public.reset_requests WHERE id = p_reset_request_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Permintaan reset tidak ditemukan.';
  END IF;

  IF now() > v_req.expires_at THEN
    UPDATE public.reset_requests SET status = 'kedaluwarsa' WHERE id = p_reset_request_id;
    RAISE EXCEPTION 'Permintaan reset sudah melewati batas waktu 24 jam.';
  END IF;

  INSERT INTO public.reset_approvals (reset_request_id, approver_id, approver_role, confirmed_label)
  VALUES (p_reset_request_id, auth.uid(), v_role, 'Konfirmasi Reset Aplikasi');

  SELECT
    count(*) FILTER (WHERE approver_role = 'pimpinan'),
    count(DISTINCT approver_id) FILTER (WHERE approver_role = 'petugas')
  INTO v_pimpinan_cnt, v_petugas_cnt
  FROM public.reset_approvals WHERE reset_request_id = p_reset_request_id;

  IF v_pimpinan_cnt >= 1 AND v_petugas_cnt >= 2 THEN
    UPDATE public.reset_requests SET status = 'siap_eksekusi' WHERE id = p_reset_request_id;
  END IF;

  INSERT INTO public.audit_logs (actor_id, actor_role, action, entity_table, entity_id, summary)
  VALUES (auth.uid(), v_role, 'KONFIRMASI_RESET', 'reset_requests', p_reset_request_id,
          'Konfirmasi Reset Aplikasi oleh ' || v_role);

  RETURN jsonb_build_object(
    'pimpinan_approvals', v_pimpinan_cnt,
    'petugas_approvals', v_petugas_cnt,
    'ready', (v_pimpinan_cnt >= 1 AND v_petugas_cnt >= 2)
  );
END;
$$;

-- 10.6 Eksekusi Akhir Reset (Hanya Admin, backup terverifikasi, 1 Pimpinan + 2 Petugas, arsip baca-saja)
CREATE OR REPLACE FUNCTION public.rpc_execute_reset(p_reset_request_id uuid)
RETURNS public.historical_archives
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions AS $$
DECLARE
  v_req public.reset_requests;
  v_backup public.backups;
  v_pimpinan_cnt integer;
  v_petugas_cnt integer;
  v_archive public.historical_archives;
  v_code text;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Hanya Admin yang dapat menjalankan konfirmasi akhir Reset Aplikasi.';
  END IF;

  SELECT * INTO v_req FROM public.reset_requests WHERE id = p_reset_request_id FOR UPDATE;
  IF NOT FOUND OR v_req.status NOT IN ('menunggu_persetujuan', 'siap_eksekusi') THEN
    RAISE EXCEPTION 'Permintaan reset tidak valid untuk dieksekusi.';
  END IF;

  IF now() > v_req.expires_at THEN
    UPDATE public.reset_requests SET status = 'kedaluwarsa' WHERE id = p_reset_request_id;
    RAISE EXCEPTION 'Reset diblokir: batas waktu 24 jam telah habis.';
  END IF;

  SELECT * INTO v_backup FROM public.backups WHERE id = v_req.backup_id;
  IF NOT FOUND OR NOT v_backup.verified THEN
    RAISE EXCEPTION 'Reset diblokir: backup lengkap belum diverifikasi.';
  END IF;

  SELECT
    count(*) FILTER (WHERE approver_role = 'pimpinan'),
    count(DISTINCT approver_id) FILTER (WHERE approver_role = 'petugas')
  INTO v_pimpinan_cnt, v_petugas_cnt
  FROM public.reset_approvals WHERE reset_request_id = p_reset_request_id;

  IF v_pimpinan_cnt < 1 OR v_petugas_cnt < 2 THEN
    RAISE EXCEPTION 'Reset diblokir: wajib 1 persetujuan Pimpinan dan 2 persetujuan Petugas berbeda.';
  END IF;

  v_code := 'ARS-' || to_char(now() AT TIME ZONE 'Asia/Jakarta', 'YYYYMMDD-HH24MISS');

  -- Arsip baca-saja (BUKAN penghapusan permanen!)
  INSERT INTO public.historical_archives (archive_code, reset_request_id, label, summary, payload, created_by)
  VALUES (
    v_code, p_reset_request_id,
    'Arsip Reset ' || v_code,
    jsonb_build_object(
      'total_students', (SELECT count(*) FROM public.students),
      'students_retained_with_arrears_or_deposit', (
        SELECT count(DISTINCT s.id) FROM public.students s
        LEFT JOIN public.bills b ON b.student_id = s.id AND b.status IN ('belum_lunas', 'sebagian')
        LEFT JOIN public.student_deposit_accounts d ON d.student_id = s.id AND d.balance > 0
        WHERE b.id IS NOT NULL OR d.student_id IS NOT NULL
      ),
      'total_payments', (SELECT count(*) FROM public.payments),
      'total_expenses', (SELECT count(*) FROM public.expenses)
    ),
    jsonb_build_object(
      'bills', COALESCE((SELECT jsonb_agg(t) FROM public.bills t), '[]'::jsonb),
      'payments', COALESCE((SELECT jsonb_agg(t) FROM public.payments t), '[]'::jsonb),
      'deposit_ledger', COALESCE((SELECT jsonb_agg(t) FROM public.student_deposit_ledger t), '[]'::jsonb),
      'expenses', COALESCE((SELECT jsonb_agg(t) FROM public.expenses t), '[]'::jsonb),
      'handover_deposits', COALESCE((SELECT jsonb_agg(t) FROM public.handover_deposits t), '[]'::jsonb)
    ),
    auth.uid()
  ) RETURNING * INTO v_archive;

  -- Seluruh akun Pimpinan, Admin, Petugas, Admin pertama, dan santri bertunggakan/deposit TETAP DIPERTAHANKAN!
  UPDATE public.reset_requests
  SET status = 'selesai', executed_by = auth.uid(), executed_at = now()
  WHERE id = p_reset_request_id;

  INSERT INTO public.audit_logs (actor_id, actor_role, action, entity_table, entity_id, summary)
  VALUES (auth.uid(), 'admin', 'EKSEKUSI_RESET_ARSIP', 'historical_archives', v_archive.id,
          'Reset aman selesai; arsip baca-saja dibuat dengan kode ' || v_code ||
          '. Seluruh akun dan santri bertunggakan/deposit dipertahankan.');

  RETURN v_archive;
END;
$$;

-- ============================================================================
-- 11. ROW LEVEL SECURITY (RLS) — KEAMANAN KETAT DI DATABASE
-- ============================================================================
ALTER TABLE public.institution_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.motivation_quotes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.academic_years ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.classes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rooms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.students ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.monthly_billing_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bill_catalog ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bill_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bills ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bill_nominal_changes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.concession_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bill_concession_snapshots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_allocations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_cancellation_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_deposit_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_deposit_ledger ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.financial_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cash_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cash_movements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.other_income ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.expense_audit_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cash_reconciliations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.handover_deposits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.backups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reset_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reset_approvals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.historical_archives ENABLE ROW LEVEL SECURITY;

-- Kebijakan dasar: semua pengguna aktif dapat membaca pengaturan lembaga & kata motivasi
CREATE POLICY "read_settings_auth" ON public.institution_settings FOR SELECT TO authenticated USING (true);
CREATE POLICY "admin_manage_settings" ON public.institution_settings FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY "read_quotes_auth" ON public.motivation_quotes FOR SELECT TO authenticated USING (true);
CREATE POLICY "admin_manage_quotes" ON public.motivation_quotes FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

-- User profiles
CREATE POLICY "read_profiles_auth" ON public.user_profiles FOR SELECT TO authenticated
  USING (id = auth.uid() OR public.is_admin() OR public.is_pimpinan());
CREATE POLICY "admin_manage_profiles" ON public.user_profiles FOR ALL TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());
CREATE POLICY "self_update_password_flag" ON public.user_profiles FOR UPDATE TO authenticated
  USING (id = auth.uid()) WITH CHECK (id = auth.uid() AND role = (SELECT role FROM public.user_profiles WHERE id = auth.uid()));

-- Data master akademik
CREATE POLICY "read_academic_auth" ON public.academic_years FOR SELECT TO authenticated USING (true);
CREATE POLICY "admin_academic" ON public.academic_years FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());
CREATE POLICY "read_classes_auth" ON public.classes FOR SELECT TO authenticated USING (true);
CREATE POLICY "admin_classes" ON public.classes FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());
CREATE POLICY "read_rooms_auth" ON public.rooms FOR SELECT TO authenticated USING (true);
CREATE POLICY "admin_rooms" ON public.rooms FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

-- SANTRI: Petugas & Pimpinan HANYA SELECT (READ-ONLY!). Hanya Admin yang boleh INSERT/UPDATE.
-- Tidak ada kebijakan DELETE agar histori santri tidak hilang permanen.
CREATE POLICY "students_read_all_roles" ON public.students FOR SELECT TO authenticated
  USING (public.current_user_role() IN ('pimpinan', 'admin', 'petugas'));
CREATE POLICY "students_admin_insert" ON public.students FOR INSERT TO authenticated
  WITH CHECK (public.is_admin());
CREATE POLICY "students_admin_update" ON public.students FOR UPDATE TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());

-- Tagihan, katalog, perubahan nominal, keringanan (read semua peran; kelola hanya Admin)
CREATE POLICY "read_monthly_rules" ON public.monthly_billing_rules FOR SELECT TO authenticated USING (public.current_user_role() IS NOT NULL);
CREATE POLICY "admin_monthly_rules" ON public.monthly_billing_rules FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());
CREATE POLICY "read_catalog" ON public.bill_catalog FOR SELECT TO authenticated USING (public.current_user_role() IS NOT NULL);
CREATE POLICY "admin_catalog" ON public.bill_catalog FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());
CREATE POLICY "read_assignments" ON public.bill_assignments FOR SELECT TO authenticated USING (public.current_user_role() IS NOT NULL);
CREATE POLICY "admin_assignments" ON public.bill_assignments FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());
CREATE POLICY "read_bills" ON public.bills FOR SELECT TO authenticated USING (public.current_user_role() IS NOT NULL);
CREATE POLICY "admin_manage_bills" ON public.bills FOR UPDATE TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());
CREATE POLICY "read_nominal_changes" ON public.bill_nominal_changes FOR SELECT TO authenticated USING (public.current_user_role() IS NOT NULL);
CREATE POLICY "read_concessions" ON public.concession_rules FOR SELECT TO authenticated USING (public.current_user_role() IS NOT NULL);
CREATE POLICY "admin_concessions" ON public.concession_rules FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());
CREATE POLICY "read_concession_snapshots" ON public.bill_concession_snapshots FOR SELECT TO authenticated USING (public.current_user_role() IS NOT NULL);

-- Pembayaran: Petugas hanya melihat miliknya (atau santri saat melayani); Admin & Pimpinan melihat semua.
CREATE POLICY "read_payments_scoped" ON public.payments FOR SELECT TO authenticated
  USING (public.is_admin() OR public.is_pimpinan() OR cashier_id = auth.uid());
CREATE POLICY "read_allocations_scoped" ON public.payment_allocations FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.payments p WHERE p.id = payment_id AND (public.is_admin() OR public.is_pimpinan() OR p.cashier_id = auth.uid())));

-- Pengajuan pembatalan
CREATE POLICY "read_cancellations" ON public.payment_cancellation_requests FOR SELECT TO authenticated
  USING (public.is_admin() OR public.is_pimpinan() OR requested_by = auth.uid());
CREATE POLICY "petugas_request_cancellation" ON public.payment_cancellation_requests FOR INSERT TO authenticated
  WITH CHECK (public.is_petugas() AND requested_by = auth.uid());
CREATE POLICY "admin_review_cancellation" ON public.payment_cancellation_requests FOR UPDATE TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());

-- Deposit santri (read-only dari frontend; mutasi wajib via RPC)
CREATE POLICY "read_deposit_accounts" ON public.student_deposit_accounts FOR SELECT TO authenticated USING (public.current_user_role() IS NOT NULL);
CREATE POLICY "read_deposit_ledger" ON public.student_deposit_ledger FOR SELECT TO authenticated USING (public.current_user_role() IS NOT NULL);

-- Pemasukan & Pengeluaran (PETUGAS DITOLAK!)
CREATE POLICY "read_categories" ON public.financial_categories FOR SELECT TO authenticated USING (public.current_user_role() IS NOT NULL);
CREATE POLICY "admin_categories" ON public.financial_categories FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());
CREATE POLICY "read_other_income" ON public.other_income FOR SELECT TO authenticated USING (public.is_admin() OR public.is_pimpinan());
CREATE POLICY "admin_other_income" ON public.other_income FOR INSERT TO authenticated WITH CHECK (public.is_admin());
CREATE POLICY "read_expenses" ON public.expenses FOR SELECT TO authenticated USING (public.is_admin() OR public.is_pimpinan());
CREATE POLICY "read_expense_history" ON public.expense_audit_history FOR SELECT TO authenticated USING (public.is_admin() OR public.is_pimpinan());

-- Kas, rekonsiliasi, setoran (Pimpinan boleh mengonfirmasi setoran dari Admin!)
CREATE POLICY "read_cash_accounts" ON public.cash_accounts FOR SELECT TO authenticated
  USING (public.is_admin() OR public.is_pimpinan() OR owner_user_id = auth.uid());
CREATE POLICY "read_cash_movements" ON public.cash_movements FOR SELECT TO authenticated
  USING (public.is_admin() OR public.is_pimpinan() OR EXISTS (
    SELECT 1 FROM public.cash_accounts ca WHERE ca.id = cash_account_id AND ca.owner_user_id = auth.uid()
  ));
CREATE POLICY "read_reconciliations" ON public.cash_reconciliations FOR SELECT TO authenticated
  USING (public.is_admin() OR public.is_pimpinan() OR user_id = auth.uid());
CREATE POLICY "insert_reconciliations" ON public.cash_reconciliations FOR INSERT TO authenticated
  WITH CHECK (public.current_user_role() IN ('petugas', 'admin') AND user_id = auth.uid());
CREATE POLICY "read_handovers" ON public.handover_deposits FOR SELECT TO authenticated
  USING (public.is_admin() OR public.is_pimpinan() OR from_user_id = auth.uid() OR to_user_id = auth.uid());
CREATE POLICY "insert_handovers" ON public.handover_deposits FOR INSERT TO authenticated
  WITH CHECK (public.current_user_role() IN ('petugas', 'admin') AND from_user_id = auth.uid());
CREATE POLICY "confirm_handovers" ON public.handover_deposits FOR UPDATE TO authenticated
  USING (
    (stage = 'petugas_ke_admin' AND public.is_admin()) OR
    (stage = 'admin_ke_pimpinan' AND public.is_pimpinan())
  );

-- Notifikasi, audit log, backup, reset, arsip baca-saja
CREATE POLICY "read_notifications" ON public.notifications FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR role_target = public.current_user_role());
CREATE POLICY "read_audit_logs" ON public.audit_logs FOR SELECT TO authenticated
  USING (public.is_admin() OR public.is_pimpinan());
CREATE POLICY "admin_backups" ON public.backups FOR ALL TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());
CREATE POLICY "read_reset_requests" ON public.reset_requests FOR SELECT TO authenticated
  USING (public.current_user_role() IN ('pimpinan', 'admin', 'petugas'));
CREATE POLICY "admin_create_reset_requests" ON public.reset_requests FOR INSERT TO authenticated
  WITH CHECK (public.is_admin());
CREATE POLICY "read_reset_approvals" ON public.reset_approvals FOR SELECT TO authenticated
  USING (public.current_user_role() IN ('pimpinan', 'admin', 'petugas'));
CREATE POLICY "read_archives_readonly" ON public.historical_archives FOR SELECT TO authenticated
  USING (public.is_admin() OR public.is_pimpinan());

-- ============================================================================
-- 12. STORAGE PRIVAT UNTUK FOTO SANTRI & BUKTI SETORAN / PENGELUARAN
-- ============================================================================
INSERT INTO storage.buckets (id, name, public)
VALUES ('santri-private', 'santri-private', false)
ON CONFLICT (id) DO UPDATE SET public = false;

CREATE POLICY "private_read_authenticated" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'santri-private' AND public.current_user_role() IS NOT NULL);
CREATE POLICY "private_upload_admin_petugas" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'santri-private' AND (
      public.is_admin() OR
      (public.is_petugas() AND name LIKE 'bukti-setoran/%')
    )
  );
CREATE POLICY "private_update_admin_only" ON storage.objects FOR UPDATE TO authenticated
  USING (bucket_id = 'santri-private' AND public.is_admin());

-- ============================================================================
-- 13. HAK AKSES (GRANTS) UNTUK ROLE AUTHENTICATED (tetap dibatasi penuh oleh RLS)
-- ============================================================================
-- Catatan: Role `anon` sengaja TIDAK diberi akses ke tabel data pesantren.
GRANT USAGE ON SCHEMA public TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO authenticated;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO authenticated;

ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT EXECUTE ON FUNCTIONS TO authenticated;

-- ============================================================================
-- 13B. KEBIJAKAN RLS TAMBAHAN AGAR SELURUH FORM APLIKASI TERSIMPAN PERMANEN
-- ============================================================================
-- Tetap menjaga RBAC (Petugas tidak bisa ubah santri/biaya/pengaturan; audit & arsip append-only).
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
  USING (user_id = auth.uid() OR role_target = public.current_user_role() OR public.is_admin());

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

-- ============================================================================
-- 13C. TRIGGER OTOMATIS PROFIL ANGGOTA BARU (TANPA PERLU SQL PER ANGGOTA)
-- ============================================================================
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

-- ============================================================================
-- 14. KUERI VERIFIKASI SETELAH EKSEKUSI
-- ============================================================================
-- Jalankan baris berikut secara terpisah untuk memeriksa jumlah tabel & RLS:
-- SELECT tablename, rowsecurity FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename;
