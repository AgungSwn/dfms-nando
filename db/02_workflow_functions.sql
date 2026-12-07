-- =====================================================================
-- DFMS Fase 1 — Fungsi alur kerja (dipanggil aplikasi)
-- Catat → setujui (mutasi kas + draft jurnal) → posting jurnal
-- =====================================================================

-- Catat pengeluaran (status draft)
CREATE OR REPLACE FUNCTION create_expense(
  p_company uuid, p_user text, p_date date, p_cash uuid, p_supplier uuid, p_desc text,
  p_scope cost_scope, p_project uuid, p_unit uuid, p_category uuid, p_amount numeric)
RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE e uuid; acc uuid;
BEGIN
  PERFORM set_config('app.user_id', p_user, true);
  IF p_amount IS NULL OR p_amount <= 0 THEN RAISE EXCEPTION 'Nominal harus lebih dari 0'; END IF;
  SELECT account_id INTO acc FROM cost_categories WHERE id = p_category AND company_id = p_company;
  IF acc IS NULL THEN RAISE EXCEPTION 'Kategori biaya tidak valid'; END IF;
  INSERT INTO expenses(company_id, doc_no, exp_date, supplier_id, cash_account_id, description, status, created_by)
  VALUES (p_company, next_doc_no(p_company, 'KK', p_date), p_date, p_supplier, p_cash, p_desc, 'draft', p_user)
  RETURNING id INTO e;
  INSERT INTO expense_lines(expense_id, scope, project_id, unit_id, category_id, account_id, description, qty, unit_price)
  VALUES (e, p_scope,
          CASE WHEN p_scope = 'perusahaan' THEN NULL ELSE p_project END,
          CASE WHEN p_scope = 'kavling' THEN p_unit ELSE NULL END,
          p_category, acc, p_desc, 1, p_amount);
  RETURN e;
END $$;

-- Setujui pengeluaran: mutasi kas keluar + draft jurnal
CREATE OR REPLACE FUNCTION approve_expense(p_id uuid, p_user text)
RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE e expenses; acc uuid; tot numeric; prj uuid; j uuid; n int := 0; l record;
BEGIN
  PERFORM set_config('app.user_id', p_user, true);
  SELECT * INTO e FROM expenses WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Pengeluaran tidak ditemukan'; END IF;
  IF e.status <> 'draft' THEN RAISE EXCEPTION 'Pengeluaran % sudah diproses', e.doc_no; END IF;
  IF e.created_by = p_user THEN RAISE EXCEPTION 'Pembuat tidak boleh menyetujui pengeluarannya sendiri'; END IF;
  SELECT account_id INTO acc FROM cash_accounts WHERE id = e.cash_account_id;
  SELECT sum(amount), max(project_id::text)::uuid INTO tot, prj FROM expense_lines WHERE expense_id = p_id;
  UPDATE expenses SET status = 'disetujui', approved_by = p_user, approved_at = now() WHERE id = p_id;
  INSERT INTO cash_transactions(company_id, cash_account_id, trx_date, amount_out, source_type, source_id,
                                project_id, description, created_by)
  VALUES (e.company_id, e.cash_account_id, e.exp_date, tot, 'pengeluaran', p_id, prj, e.description, p_user);
  INSERT INTO journal_entries(company_id, doc_no, entry_date, source_type, source_id, memo, created_by)
  VALUES (e.company_id, next_doc_no(e.company_id, 'JU', e.exp_date), e.exp_date, 'pengeluaran', p_id,
          e.doc_no || ' ' || coalesce(e.description, ''), p_user)
  RETURNING id INTO j;
  FOR l IN SELECT * FROM expense_lines WHERE expense_id = p_id ORDER BY id LOOP
    n := n + 1;
    INSERT INTO journal_lines(entry_id, line_no, account_id, debit, credit, project_id, unit_id)
    VALUES (j, n, l.account_id, l.amount, 0, l.project_id, l.unit_id);
  END LOOP;
  INSERT INTO journal_lines(entry_id, line_no, account_id, debit, credit, project_id)
  VALUES (j, n + 1, acc, 0, tot, prj);
  RETURN j;
END $$;

-- Catat penerimaan konsumen (status draft)
CREATE OR REPLACE FUNCTION create_receipt(
  p_company uuid, p_user text, p_sale uuid, p_date date, p_kind receipt_kind, p_amount numeric,
  p_cash uuid, p_ref text)
RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE r uuid; s sales;
BEGIN
  PERFORM set_config('app.user_id', p_user, true);
  IF p_amount IS NULL OR p_amount <= 0 THEN RAISE EXCEPTION 'Nominal harus lebih dari 0'; END IF;
  SELECT * INTO s FROM sales WHERE id = p_sale AND company_id = p_company;
  IF NOT FOUND OR s.status = 'batal' THEN RAISE EXCEPTION 'Penjualan tidak valid'; END IF;
  INSERT INTO sales_payments(company_id, sale_id, doc_no, pay_date, kind, amount, cash_account_id, reference,
                             status, created_by)
  VALUES (p_company, p_sale, next_doc_no(p_company, 'KM', p_date), p_date, p_kind, p_amount, p_cash, p_ref,
          'draft', p_user)
  RETURNING id INTO r;
  RETURN r;
END $$;

-- Setujui penerimaan: mutasi kas masuk + draft jurnal
CREATE OR REPLACE FUNCTION approve_receipt(p_id uuid, p_user text)
RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE p sales_payments; s sales; acc uuid; cr_acc uuid; j uuid; uno text;
BEGIN
  PERFORM set_config('app.user_id', p_user, true);
  SELECT * INTO p FROM sales_payments WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Penerimaan tidak ditemukan'; END IF;
  IF p.status <> 'draft' THEN RAISE EXCEPTION 'Penerimaan % sudah diproses', p.doc_no; END IF;
  IF p.created_by = p_user THEN RAISE EXCEPTION 'Pembuat tidak boleh menyetujui penerimaannya sendiri'; END IF;
  SELECT * INTO s FROM sales WHERE id = p.sale_id;
  SELECT unit_no INTO uno FROM units WHERE id = s.unit_id;
  SELECT account_id INTO acc FROM cash_accounts WHERE id = p.cash_account_id;
  -- sebelum serah terima: uang muka penjualan; sesudahnya: pelunasan piutang
  SELECT id INTO cr_acc FROM accounts WHERE company_id = p.company_id
     AND code = CASE WHEN s.status = 'serah_terima' THEN '1-1300' ELSE '2-1200' END;
  UPDATE sales_payments SET status = 'disetujui', approved_by = p_user WHERE id = p_id;
  INSERT INTO cash_transactions(company_id, cash_account_id, trx_date, amount_in, source_type, source_id,
                                project_id, description, created_by)
  VALUES (p.company_id, p.cash_account_id, p.pay_date, p.amount, 'penerimaan', p_id, s.project_id,
          initcap(replace(p.kind::text, '_', ' ')) || ' ' || uno, p_user);
  INSERT INTO journal_entries(company_id, doc_no, entry_date, source_type, source_id, memo, created_by)
  VALUES (p.company_id, next_doc_no(p.company_id, 'JU', p.pay_date), p.pay_date, 'penerimaan', p_id,
          p.doc_no || ' ' || replace(p.kind::text, '_', ' ') || ' ' || uno, p_user)
  RETURNING id INTO j;
  INSERT INTO journal_lines(entry_id, line_no, account_id, debit, credit, project_id, unit_id) VALUES
    (j, 1, acc,    p.amount, 0, s.project_id, s.unit_id),
    (j, 2, cr_acc, 0, p.amount, s.project_id, s.unit_id);
  RETURN j;
END $$;

-- Posting jurnal (validasi seimbang & periode oleh trigger)
CREATE OR REPLACE FUNCTION post_journal(p_id uuid, p_user text)
RETURNS void LANGUAGE plpgsql AS $$
DECLARE je journal_entries;
BEGIN
  PERFORM set_config('app.user_id', p_user, true);
  SELECT * INTO je FROM journal_entries WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Jurnal tidak ditemukan'; END IF;
  IF je.status <> 'draft' THEN RAISE EXCEPTION 'Jurnal % sudah diposting', je.doc_no; END IF;
  UPDATE journal_entries SET status = 'diposting', posted_by = p_user WHERE id = p_id;
  IF je.source_type = 'pengeluaran' THEN
    UPDATE expenses SET status = 'diposting' WHERE id = je.source_id AND status = 'disetujui';
  ELSIF je.source_type = 'penerimaan' THEN
    UPDATE sales_payments SET status = 'diposting' WHERE id = je.source_id AND status = 'disetujui';
  END IF;
END $$;
