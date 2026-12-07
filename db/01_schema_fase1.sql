-- =====================================================================
-- DFMS Fase 1 — Skema database untuk Neon PostgreSQL
-- Lingkup: master minimum, kas-bank, penerimaan konsumen per kavling,
--          pengeluaran per proyek/kavling, jurnal, laporan (view).
-- Nama tabel mengikuti skema DFMS penuh agar fase berikutnya hanya menambah.
-- Target: branch Neon kosong (dev / preview). Uji dulu sebelum ke produksi.
-- Status: starter v1 — perlu ditinjau akuntan untuk kebijakan akun.
-- =====================================================================

BEGIN;

CREATE EXTENSION IF NOT EXISTS pgcrypto;   -- gen_random_uuid()

-- ---------------------------------------------------------------------
-- 0. ENUM
-- ---------------------------------------------------------------------
CREATE TYPE member_role      AS ENUM ('direktur','manager_keuangan','staff_keuangan',
                                      'admin_penjualan','project_manager','auditor');
CREATE TYPE account_type     AS ENUM ('aset','liabilitas','ekuitas','pendapatan','beban');
CREATE TYPE normal_side      AS ENUM ('debit','kredit');
CREATE TYPE cash_kind        AS ENUM ('kas','bank');
CREATE TYPE unit_sale_status AS ENUM ('tersedia','dipesan','terjual','serah_terima','batal');
CREATE TYPE sale_method      AS ENUM ('kpr','tunai','cicilan');
CREATE TYPE sale_status      AS ENUM ('aktif','serah_terima','batal');
CREATE TYPE receipt_kind     AS ENUM ('booking_fee','dp','cicilan','pelunasan','pencairan_kpr','lainnya');
CREATE TYPE cost_scope       AS ENUM ('kavling','proyek','perusahaan');
CREATE TYPE doc_status       AS ENUM ('draft','disetujui','diposting','batal');
CREATE TYPE journal_status   AS ENUM ('draft','diposting','dibalik');
CREATE TYPE journal_source   AS ENUM ('manual','penerimaan','pengeluaran','transfer','serah_terima',
                                      'saldo_awal','pembalik');
CREATE TYPE period_status    AS ENUM ('buka','tutup');

-- ---------------------------------------------------------------------
-- 1. Helper: updated_at
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION set_updated_at() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN NEW.updated_at := now(); RETURN NEW; END $$;

-- ---------------------------------------------------------------------
-- 2. Perusahaan & akses
--    Login ditangani Neon Auth. app_users.id = id pengguna dari Neon Auth.
--    Hak akses dicek di server Next.js memakai company_members & project_members.
-- ---------------------------------------------------------------------
CREATE TABLE companies (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name        text NOT NULL,
  npwp        text,
  address     text,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE app_users (
  id          text PRIMARY KEY,                 -- id dari Neon Auth
  email       text NOT NULL UNIQUE,
  full_name   text NOT NULL,
  is_active   boolean NOT NULL DEFAULT true,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE company_members (
  company_id  uuid NOT NULL REFERENCES companies(id),
  user_id     text NOT NULL REFERENCES app_users(id),
  role        member_role NOT NULL,
  all_projects boolean NOT NULL DEFAULT false,  -- true: boleh lihat semua proyek
  is_active   boolean NOT NULL DEFAULT true,
  created_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (company_id, user_id)
);

-- ---------------------------------------------------------------------
-- 3. Proyek & kavling
-- ---------------------------------------------------------------------
CREATE TABLE projects (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id  uuid NOT NULL REFERENCES companies(id),
  code        text NOT NULL,
  name        text NOT NULL,
  location    text,
  shared_cost_basis text NOT NULL DEFAULT 'jumlah_unit'
              CHECK (shared_cost_basis IN ('jumlah_unit','luas_tanah')),
  is_active   boolean NOT NULL DEFAULT true,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, code),
  UNIQUE (id, company_id)
);

CREATE TABLE project_members (
  project_id  uuid NOT NULL REFERENCES projects(id),
  user_id     text NOT NULL REFERENCES app_users(id),
  created_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (project_id, user_id)
);

CREATE TABLE blocks (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id  uuid NOT NULL REFERENCES projects(id),
  code        text NOT NULL,
  UNIQUE (project_id, code)
);

CREATE TABLE house_types (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id    uuid NOT NULL REFERENCES companies(id),
  name          text NOT NULL,                 -- mis. "Tipe 36/72"
  building_area numeric(10,2) CHECK (building_area >= 0),
  UNIQUE (company_id, name)
);

-- units = kavling
CREATE TABLE units (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id    uuid NOT NULL REFERENCES companies(id),
  project_id    uuid NOT NULL,
  block_id      uuid REFERENCES blocks(id),
  house_type_id uuid REFERENCES house_types(id),
  unit_no       text NOT NULL,                 -- mis. "A-07"
  land_area     numeric(10,2) CHECK (land_area >= 0),
  building_area numeric(10,2) CHECK (building_area >= 0),
  list_price    numeric(18,2) NOT NULL DEFAULT 0 CHECK (list_price >= 0),
  sale_status   unit_sale_status NOT NULL DEFAULT 'tersedia',
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (project_id, company_id) REFERENCES projects(id, company_id),
  UNIQUE (project_id, unit_no),
  UNIQUE (id, project_id)
);

-- ---------------------------------------------------------------------
-- 4. Bagan akun & periode
-- ---------------------------------------------------------------------
CREATE TABLE accounts (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id  uuid NOT NULL REFERENCES companies(id),
  code        text NOT NULL,
  name        text NOT NULL,
  type        account_type NOT NULL,
  normal      normal_side NOT NULL,
  parent_id   uuid REFERENCES accounts(id),
  is_postable boolean NOT NULL DEFAULT true,   -- false = akun induk/header
  is_active   boolean NOT NULL DEFAULT true,
  UNIQUE (company_id, code)
);

CREATE TABLE accounting_periods (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id  uuid NOT NULL REFERENCES companies(id),
  period      date NOT NULL CHECK (extract(day FROM period) = 1),  -- tgl 1 tiap bulan
  status      period_status NOT NULL DEFAULT 'buka',
  closed_by   text REFERENCES app_users(id),
  closed_at   timestamptz,
  UNIQUE (company_id, period)
);

-- Penomoran dokumen per perusahaan, per jenis, per tahun (mis. KM-2026-00012)
CREATE TABLE doc_sequences (
  company_id  uuid NOT NULL REFERENCES companies(id),
  doc_type    text NOT NULL,
  year        int  NOT NULL,
  last_no     int  NOT NULL DEFAULT 0,
  PRIMARY KEY (company_id, doc_type, year)
);

CREATE OR REPLACE FUNCTION next_doc_no(p_company uuid, p_type text, p_date date)
RETURNS text LANGUAGE plpgsql AS $$
DECLARE v_year int := extract(year FROM p_date); v_no int;
BEGIN
  INSERT INTO doc_sequences(company_id, doc_type, year, last_no)
  VALUES (p_company, p_type, v_year, 1)
  ON CONFLICT (company_id, doc_type, year)
  DO UPDATE SET last_no = doc_sequences.last_no + 1
  RETURNING last_no INTO v_no;
  RETURN p_type || '-' || v_year || '-' || lpad(v_no::text, 5, '0');
END $$;

-- ---------------------------------------------------------------------
-- 5. Kas & bank
-- ---------------------------------------------------------------------
CREATE TABLE cash_accounts (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id     uuid NOT NULL REFERENCES companies(id),
  kind           cash_kind NOT NULL,
  name           text NOT NULL,                -- mis. "BTN Giro Operasional"
  bank_name      text,
  account_no     text,
  account_id     uuid NOT NULL REFERENCES accounts(id),  -- akun buku besar
  opening_date   date,
  opening_balance numeric(18,2) NOT NULL DEFAULT 0,
  is_active      boolean NOT NULL DEFAULT true,
  UNIQUE (company_id, name)
);

-- Mutasi kas-bank: satu baris per uang masuk/keluar.
-- Dibuat otomatis oleh penerimaan, pengeluaran, transfer; atau manual (lain-lain).
CREATE TABLE cash_transactions (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id      uuid NOT NULL REFERENCES companies(id),
  cash_account_id uuid NOT NULL REFERENCES cash_accounts(id),
  trx_date        date NOT NULL,
  amount_in       numeric(18,2) NOT NULL DEFAULT 0 CHECK (amount_in  >= 0),
  amount_out      numeric(18,2) NOT NULL DEFAULT 0 CHECK (amount_out >= 0),
  source_type     journal_source NOT NULL,
  source_id       uuid,
  project_id      uuid REFERENCES projects(id),
  description     text,
  created_by      text REFERENCES app_users(id),
  created_at      timestamptz NOT NULL DEFAULT now(),
  CHECK ((amount_in > 0) <> (amount_out > 0))   -- tepat satu sisi
);

CREATE TABLE cash_transfers (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id    uuid NOT NULL REFERENCES companies(id),
  doc_no        text NOT NULL,
  trx_date      date NOT NULL,
  from_account  uuid NOT NULL REFERENCES cash_accounts(id),
  to_account    uuid NOT NULL REFERENCES cash_accounts(id),
  amount        numeric(18,2) NOT NULL CHECK (amount > 0),
  status        doc_status NOT NULL DEFAULT 'draft',
  note          text,
  created_by    text REFERENCES app_users(id),
  created_at    timestamptz NOT NULL DEFAULT now(),
  CHECK (from_account <> to_account),
  UNIQUE (company_id, doc_no)
);

-- ---------------------------------------------------------------------
-- 6. Konsumen, penjualan per kavling, penerimaan
-- ---------------------------------------------------------------------
CREATE TABLE customers (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id  uuid NOT NULL REFERENCES companies(id),
  full_name   text NOT NULL,
  nik         text,
  phone       text,
  address     text,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE sales (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id    uuid NOT NULL REFERENCES companies(id),
  project_id    uuid NOT NULL,
  unit_id       uuid NOT NULL,
  customer_id   uuid NOT NULL REFERENCES customers(id),
  doc_no        text NOT NULL,
  sale_date     date NOT NULL,
  method        sale_method NOT NULL,
  price         numeric(18,2) NOT NULL CHECK (price > 0),
  discount      numeric(18,2) NOT NULL DEFAULT 0 CHECK (discount >= 0),
  net_price     numeric(18,2) GENERATED ALWAYS AS (price - discount) STORED,
  kpr_bank      text,
  kpr_plafond   numeric(18,2) CHECK (kpr_plafond >= 0),
  status        sale_status NOT NULL DEFAULT 'aktif',
  handover_date date,                           -- tanggal serah terima
  created_by    text REFERENCES app_users(id),
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (unit_id, project_id) REFERENCES units(id, project_id),
  CHECK (discount <= price),
  CHECK (status <> 'serah_terima' OR handover_date IS NOT NULL),
  UNIQUE (company_id, doc_no)
);
-- Satu kavling hanya boleh punya satu penjualan yang tidak batal
CREATE UNIQUE INDEX uq_sales_one_active_per_unit ON sales(unit_id) WHERE status <> 'batal';

CREATE TABLE sales_payments (                   -- penerimaan konsumen
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id      uuid NOT NULL REFERENCES companies(id),
  sale_id         uuid NOT NULL REFERENCES sales(id),
  doc_no          text NOT NULL,
  pay_date        date NOT NULL,
  kind            receipt_kind NOT NULL,
  amount          numeric(18,2) NOT NULL CHECK (amount > 0),
  cash_account_id uuid NOT NULL REFERENCES cash_accounts(id),
  reference       text,                          -- no. transfer / kuitansi
  attachment_url  text,                          -- Vercel Blob
  status          doc_status NOT NULL DEFAULT 'draft',
  created_by      text REFERENCES app_users(id),
  approved_by     text REFERENCES app_users(id),
  created_at      timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, doc_no)
);

-- ---------------------------------------------------------------------
-- 7. Pengeluaran per proyek / kavling / perusahaan
-- ---------------------------------------------------------------------
CREATE TABLE suppliers (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id  uuid NOT NULL REFERENCES companies(id),
  name        text NOT NULL,
  phone       text,
  bank_info   text,
  UNIQUE (company_id, name)
);

CREATE TABLE cost_categories (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id  uuid NOT NULL REFERENCES companies(id),
  name        text NOT NULL,                     -- mis. "Material struktur"
  default_scope cost_scope NOT NULL,
  account_id  uuid NOT NULL REFERENCES accounts(id),  -- akun debit default
  UNIQUE (company_id, name)
);

CREATE TABLE expenses (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id      uuid NOT NULL REFERENCES companies(id),
  doc_no          text NOT NULL,
  exp_date        date NOT NULL,
  supplier_id     uuid REFERENCES suppliers(id),
  cash_account_id uuid NOT NULL REFERENCES cash_accounts(id),
  description     text,
  attachment_url  text,
  status          doc_status NOT NULL DEFAULT 'draft',
  created_by      text REFERENCES app_users(id),
  approved_by     text REFERENCES app_users(id),
  approved_at     timestamptz,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  CHECK (approved_by IS NULL OR approved_by <> created_by),  -- pembuat ≠ penyetuju
  UNIQUE (company_id, doc_no)
);

CREATE TABLE expense_lines (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  expense_id   uuid NOT NULL REFERENCES expenses(id) ON DELETE CASCADE,
  scope        cost_scope NOT NULL,
  project_id   uuid REFERENCES projects(id),
  unit_id      uuid,
  category_id  uuid NOT NULL REFERENCES cost_categories(id),
  account_id   uuid NOT NULL REFERENCES accounts(id),
  description  text,
  qty          numeric(14,3) NOT NULL DEFAULT 1 CHECK (qty > 0),
  unit_price   numeric(18,2) NOT NULL CHECK (unit_price >= 0),
  amount       numeric(18,2) GENERATED ALWAYS AS (round(qty * unit_price, 2)) STORED,
  FOREIGN KEY (unit_id, project_id) REFERENCES units(id, project_id),
  CHECK (
    (scope = 'kavling'    AND unit_id IS NOT NULL AND project_id IS NOT NULL) OR
    (scope = 'proyek'     AND unit_id IS NULL     AND project_id IS NOT NULL) OR
    (scope = 'perusahaan' AND unit_id IS NULL     AND project_id IS NULL)
  )
);

-- ---------------------------------------------------------------------
-- 8. Jurnal
-- ---------------------------------------------------------------------
CREATE TABLE journal_entries (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id   uuid NOT NULL REFERENCES companies(id),
  doc_no       text NOT NULL,
  entry_date   date NOT NULL,
  source_type  journal_source NOT NULL,
  source_id    uuid,
  memo         text,
  status       journal_status NOT NULL DEFAULT 'draft',
  reversal_of  uuid REFERENCES journal_entries(id),
  created_by   text REFERENCES app_users(id),
  posted_by    text REFERENCES app_users(id),
  posted_at    timestamptz,
  created_at   timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, doc_no)
);
-- Satu dokumen sumber hanya boleh punya satu jurnal aktif (cegah posting ganda)
CREATE UNIQUE INDEX uq_journal_one_per_source
  ON journal_entries(source_type, source_id)
  WHERE source_id IS NOT NULL AND status <> 'dibalik' AND source_type <> 'pembalik';

CREATE TABLE journal_lines (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  entry_id    uuid NOT NULL REFERENCES journal_entries(id) ON DELETE CASCADE,
  line_no     int  NOT NULL,
  account_id  uuid NOT NULL REFERENCES accounts(id),
  debit       numeric(18,2) NOT NULL DEFAULT 0 CHECK (debit  >= 0),
  credit      numeric(18,2) NOT NULL DEFAULT 0 CHECK (credit >= 0),
  project_id  uuid REFERENCES projects(id),
  unit_id     uuid REFERENCES units(id),
  memo        text,
  CHECK ((debit > 0) <> (credit > 0)),        -- tepat satu sisi
  UNIQUE (entry_id, line_no)
);

-- Validasi saat posting: seimbang, minimal 2 baris, periode terbuka
CREATE OR REPLACE FUNCTION validate_journal_before_post() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE v_d numeric; v_c numeric; v_n int; v_closed boolean;
BEGIN
  IF NEW.status = 'diposting' AND OLD.status = 'draft' THEN
    SELECT coalesce(sum(debit),0), coalesce(sum(credit),0), count(*)
      INTO v_d, v_c, v_n FROM journal_lines WHERE entry_id = NEW.id;
    IF v_n < 2 THEN RAISE EXCEPTION 'Jurnal % minimal 2 baris', NEW.doc_no; END IF;
    IF v_d <> v_c THEN
      RAISE EXCEPTION 'Jurnal % tidak seimbang: debit % kredit %', NEW.doc_no, v_d, v_c;
    END IF;
    SELECT EXISTS (SELECT 1 FROM accounting_periods
                   WHERE company_id = NEW.company_id
                     AND period = date_trunc('month', NEW.entry_date)::date
                     AND status = 'tutup') INTO v_closed;
    IF v_closed THEN RAISE EXCEPTION 'Periode % sudah ditutup', to_char(NEW.entry_date,'YYYY-MM'); END IF;
    NEW.posted_at := now();
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_journal_post BEFORE UPDATE OF status ON journal_entries
  FOR EACH ROW EXECUTE FUNCTION validate_journal_before_post();

-- Jurnal yang sudah diposting tidak boleh diubah/dihapus (koreksi = jurnal pembalik)
CREATE OR REPLACE FUNCTION protect_posted_journal() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE v_status journal_status;
BEGIN
  IF TG_TABLE_NAME = 'journal_entries' THEN
    IF TG_OP = 'DELETE' AND OLD.status <> 'draft' THEN
      RAISE EXCEPTION 'Jurnal % sudah diposting, tidak boleh dihapus', OLD.doc_no;
    END IF;
    IF TG_OP = 'UPDATE' AND OLD.status = 'diposting' AND NOT
       (NEW.status = 'dibalik' AND (NEW.entry_date, NEW.memo, NEW.company_id) IS NOT DISTINCT FROM
                                   (OLD.entry_date, OLD.memo, OLD.company_id)) THEN
      RAISE EXCEPTION 'Jurnal % sudah diposting; buat jurnal pembalik', OLD.doc_no;
    END IF;
    IF TG_OP = 'UPDATE' AND OLD.status = 'dibalik' THEN
      RAISE EXCEPTION 'Jurnal % sudah dibalik', OLD.doc_no;
    END IF;
    RETURN COALESCE(NEW, OLD);
  ELSE  -- journal_lines
    SELECT status INTO v_status FROM journal_entries
     WHERE id = COALESCE(NEW.entry_id, OLD.entry_id);
    IF v_status IS DISTINCT FROM 'draft' THEN
      RAISE EXCEPTION 'Baris jurnal yang sudah diposting tidak boleh diubah';
    END IF;
    RETURN COALESCE(NEW, OLD);
  END IF;
END $$;
CREATE TRIGGER trg_protect_je BEFORE UPDATE OR DELETE ON journal_entries
  FOR EACH ROW EXECUTE FUNCTION protect_posted_journal();
CREATE TRIGGER trg_protect_jl BEFORE INSERT OR UPDATE OR DELETE ON journal_lines
  FOR EACH ROW EXECUTE FUNCTION protect_posted_journal();

-- Membalik jurnal: membuat jurnal baru dengan debit/kredit ditukar, lalu posting
CREATE OR REPLACE FUNCTION reverse_journal(p_entry uuid, p_date date, p_user text)
RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE v_old journal_entries; v_new uuid;
BEGIN
  SELECT * INTO v_old FROM journal_entries WHERE id = p_entry FOR UPDATE;
  IF v_old.status <> 'diposting' THEN RAISE EXCEPTION 'Hanya jurnal diposting yang bisa dibalik'; END IF;
  INSERT INTO journal_entries(company_id, doc_no, entry_date, source_type, source_id,
                              memo, reversal_of, created_by)
  VALUES (v_old.company_id, next_doc_no(v_old.company_id,'JP',p_date), p_date, 'pembalik',
          v_old.id, 'Pembalik ' || v_old.doc_no, v_old.id, p_user)
  RETURNING id INTO v_new;
  INSERT INTO journal_lines(entry_id, line_no, account_id, debit, credit, project_id, unit_id, memo)
  SELECT v_new, line_no, account_id, credit, debit, project_id, unit_id, memo
    FROM journal_lines WHERE entry_id = v_old.id;
  UPDATE journal_entries SET status = 'diposting', posted_by = p_user WHERE id = v_new;
  UPDATE journal_entries SET status = 'dibalik' WHERE id = v_old.id;
  RETURN v_new;
END $$;

-- ---------------------------------------------------------------------
-- 9. Audit log
-- ---------------------------------------------------------------------
CREATE TABLE audit_logs (
  id          bigserial PRIMARY KEY,
  company_id  uuid,
  actor_id    text,                 -- diisi lewat set_config('app.user_id', ...)
  table_name  text NOT NULL,
  record_id   text,
  action      text NOT NULL,
  old_data    jsonb,
  new_data    jsonb,
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE OR REPLACE FUNCTION audit_row() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO audit_logs(company_id, actor_id, table_name, record_id, action, old_data, new_data)
  VALUES (
    COALESCE((to_jsonb(NEW)->>'company_id')::uuid, (to_jsonb(OLD)->>'company_id')::uuid),
    nullif(current_setting('app.user_id', true), ''),
    TG_TABLE_NAME,
    COALESCE(to_jsonb(NEW)->>'id', to_jsonb(OLD)->>'id'),
    TG_OP,
    CASE WHEN TG_OP <> 'INSERT' THEN to_jsonb(OLD) END,
    CASE WHEN TG_OP <> 'DELETE' THEN to_jsonb(NEW) END);
  RETURN COALESCE(NEW, OLD);
END $$;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['sales','sales_payments','expenses','expense_lines',
                           'cash_transfers','cash_transactions','journal_entries',
                           'accounts','cash_accounts','units','company_members']
  LOOP
    EXECUTE format('CREATE TRIGGER trg_audit_%1$s AFTER INSERT OR UPDATE OR DELETE ON %1$I
                    FOR EACH ROW EXECUTE FUNCTION audit_row()', t);
  END LOOP;
  FOREACH t IN ARRAY ARRAY['companies','app_users','projects','units','customers','sales','expenses']
  LOOP
    EXECUTE format('CREATE TRIGGER trg_upd_%1$s BEFORE UPDATE ON %1$I
                    FOR EACH ROW EXECUTE FUNCTION set_updated_at()', t);
  END LOOP;
END $$;

-- ---------------------------------------------------------------------
-- 10. Indeks
-- ---------------------------------------------------------------------
CREATE INDEX ix_units_project        ON units(project_id);
CREATE INDEX ix_sales_project        ON sales(project_id);
CREATE INDEX ix_payments_sale        ON sales_payments(sale_id);
CREATE INDEX ix_payments_date        ON sales_payments(company_id, pay_date);
CREATE INDEX ix_exp_date             ON expenses(company_id, exp_date);
CREATE INDEX ix_exp_lines_project    ON expense_lines(project_id);
CREATE INDEX ix_exp_lines_unit       ON expense_lines(unit_id);
CREATE INDEX ix_cash_trx_account     ON cash_transactions(cash_account_id, trx_date);
CREATE INDEX ix_je_date              ON journal_entries(company_id, entry_date);
CREATE INDEX ix_jl_account           ON journal_lines(account_id);
CREATE INDEX ix_jl_project_unit      ON journal_lines(project_id, unit_id);

-- ---------------------------------------------------------------------
-- 11. View laporan
-- ---------------------------------------------------------------------
-- Kartu kavling: harga, diterima (yang sudah diposting), sisa piutang
CREATE VIEW v_unit_card AS
SELECT u.company_id, u.project_id, u.id AS unit_id, u.unit_no, u.sale_status,
       s.id AS sale_id, s.doc_no AS sale_no, c.full_name AS customer, s.method,
       s.net_price,
       coalesce(sum(p.amount) FILTER (WHERE p.status = 'diposting'), 0) AS received,
       s.net_price - coalesce(sum(p.amount) FILTER (WHERE p.status = 'diposting'), 0) AS receivable
FROM units u
LEFT JOIN sales s     ON s.unit_id = u.id AND s.status <> 'batal'
LEFT JOIN customers c ON c.id = s.customer_id
LEFT JOIN sales_payments p ON p.sale_id = s.id
GROUP BY u.company_id, u.project_id, u.id, u.unit_no, u.sale_status,
         s.id, s.doc_no, c.full_name, s.method, s.net_price;

-- Saldo kas-bank berjalan
CREATE VIEW v_cash_balance AS
SELECT ca.company_id, ca.id AS cash_account_id, ca.name, ca.kind,
       ca.opening_balance + coalesce(sum(t.amount_in - t.amount_out), 0) AS balance
FROM cash_accounts ca
LEFT JOIN cash_transactions t ON t.cash_account_id = ca.id
GROUP BY ca.id;

-- Biaya per kavling: langsung + porsi biaya bersama proyek (aktual s.d. hari ini)
CREATE VIEW v_unit_cost AS
WITH direct AS (
  SELECT el.unit_id, sum(el.amount) AS direct_cost
  FROM expense_lines el JOIN expenses e ON e.id = el.expense_id
  WHERE e.status = 'diposting' AND el.scope = 'kavling'
  GROUP BY el.unit_id
), shared AS (
  SELECT el.project_id, sum(el.amount) AS shared_cost
  FROM expense_lines el JOIN expenses e ON e.id = el.expense_id
  WHERE e.status = 'diposting' AND el.scope = 'proyek'
  GROUP BY el.project_id
), basis AS (
  SELECT project_id, count(*) AS n_units, sum(coalesce(land_area,0)) AS total_land
  FROM units GROUP BY project_id
)
SELECT u.company_id, u.project_id, u.id AS unit_id, u.unit_no,
       coalesce(d.direct_cost, 0) AS direct_cost,
       round(coalesce(s.shared_cost, 0) *
             CASE WHEN p.shared_cost_basis = 'luas_tanah' AND b.total_land > 0
                  THEN coalesce(u.land_area,0) / b.total_land
                  ELSE 1.0 / b.n_units END, 2) AS shared_cost_alloc
FROM units u
JOIN projects p ON p.id = u.project_id
JOIN basis b    ON b.project_id = u.project_id
LEFT JOIN direct d ON d.unit_id = u.id
LEFT JOIN shared s ON s.project_id = u.project_id;

-- Neraca saldo (jurnal diposting dan dibalik ikut dihitung; pembaliknya menetralkan)
CREATE VIEW v_trial_balance AS
SELECT je.company_id, a.id AS account_id, a.code, a.name, a.type,
       date_trunc('month', je.entry_date)::date AS period,
       sum(jl.debit) AS debit, sum(jl.credit) AS credit
FROM journal_lines jl
JOIN journal_entries je ON je.id = jl.entry_id AND je.status IN ('diposting','dibalik')
JOIN accounts a ON a.id = jl.account_id
GROUP BY je.company_id, a.id, a.code, a.name, a.type, date_trunc('month', je.entry_date);

COMMIT;

-- =====================================================================
-- 12. Seed bagan akun (jalankan setelah membuat baris companies).
--     Ganti :company_id dengan id perusahaan. Kode akun final ditetapkan akuntan.
-- =====================================================================
-- INSERT INTO accounts(company_id, code, name, type, normal, is_postable) VALUES
--  (:company_id,'1-1100','Kas',                                   'aset','debit',true),
--  (:company_id,'1-1200','Bank',                                  'aset','debit',true),
--  (:company_id,'1-1300','Piutang usaha',                         'aset','debit',true),
--  (:company_id,'1-1400','Persediaan tanah untuk pengembangan',   'aset','debit',true),
--  (:company_id,'1-1500','Persediaan rumah dalam pembangunan',    'aset','debit',true),
--  (:company_id,'1-1510','Biaya bersama proyek (belum dialokasi)','aset','debit',true),
--  (:company_id,'1-1900','Uang muka dan biaya dibayar di muka',   'aset','debit',true),
--  (:company_id,'1-2100','Aset tetap',                            'aset','debit',true),
--  (:company_id,'2-1100','Utang usaha',                           'liabilitas','kredit',true),
--  (:company_id,'2-1200','Uang muka penjualan (konsumen)',        'liabilitas','kredit',true),
--  (:company_id,'2-1300','Utang pajak',                           'liabilitas','kredit',true),
--  (:company_id,'3-1000','Modal disetor',                         'ekuitas','kredit',true),
--  (:company_id,'3-2000','Laba ditahan',                          'ekuitas','kredit',true),
--  (:company_id,'3-9000','Saldo awal (penyeimbang migrasi)',      'ekuitas','kredit',true),
--  (:company_id,'4-1000','Pendapatan penjualan rumah',            'pendapatan','kredit',true),
--  (:company_id,'4-9000','Pendapatan lain-lain',                  'pendapatan','kredit',true),
--  (:company_id,'5-1000','Harga pokok penjualan rumah',           'beban','debit',true),
--  (:company_id,'6-1000','Beban gaji kantor',                     'beban','debit',true),
--  (:company_id,'6-2000','Beban administrasi dan umum',           'beban','debit',true),
--  (:company_id,'6-3000','Beban pemasaran',                       'beban','debit',true),
--  (:company_id,'6-9000','Beban bank dan lain-lain',              'beban','debit',true);
