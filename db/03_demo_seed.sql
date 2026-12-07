-- =====================================================================
-- DFMS — Data demo (fiktif) untuk penawaran
-- PT Griya Mandiri Sejahtera: 2 proyek, 60 kavling, Sep–7 Des 2026
-- Jalankan sekali pada database yang sudah berisi skema Fase 1.
-- =====================================================================

-- ---------- helper sementara ----------
CREATE FUNCTION demo_acc(c uuid, k text) RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT id FROM accounts WHERE company_id = c AND code = k $$;

CREATE FUNCTION demo_expense(c uuid, d date, sup text, ca uuid, descr text, sc cost_scope,
                             prj uuid, unt uuid, cat text, amt numeric, st doc_status)
RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE e uuid; cat_id uuid; acc uuid;
BEGIN
  SELECT id, account_id INTO cat_id, acc FROM cost_categories WHERE company_id = c AND name = cat;
  INSERT INTO expenses(company_id, doc_no, exp_date, supplier_id, cash_account_id, description,
                       status, created_by, approved_by, approved_at)
  VALUES (c, 'TMP-' || gen_random_uuid(), d, (SELECT id FROM suppliers WHERE company_id = c AND name = sup),
          ca, descr, st, 'demo-staff',
          CASE WHEN st <> 'draft' THEN 'demo-manager' END,
          CASE WHEN st <> 'draft' THEN d + time '15:00' END)
  RETURNING id INTO e;
  INSERT INTO expense_lines(expense_id, scope, project_id, unit_id, category_id, account_id,
                            description, qty, unit_price)
  VALUES (e, sc, prj, unt, cat_id, acc, descr, 1, amt);
  RETURN e;
END $$;

CREATE FUNCTION demo_receipt(c uuid, s uuid, d date, k receipt_kind, amt numeric, ca uuid, st doc_status)
RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE r uuid;
BEGIN
  INSERT INTO sales_payments(company_id, sale_id, doc_no, pay_date, kind, amount, cash_account_id,
                             reference, status, created_by, approved_by)
  VALUES (c, s, 'TMP-' || gen_random_uuid(), d, k, amt, ca,
          'TRF-' || to_char(d, 'YYMMDD') || '-' || lpad((floor(random() * 9000) + 1000)::text, 4, '0'),
          st, 'demo-admin', CASE WHEN st <> 'draft' THEN 'demo-staff' END)
  RETURNING id INTO r;
  RETURN r;
END $$;

CREATE FUNCTION demo_journal(c uuid, d date, src journal_source, sid uuid, memo text, lines jsonb)
RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE j uuid; ln jsonb; n int := 0;
BEGIN
  INSERT INTO journal_entries(company_id, doc_no, entry_date, source_type, source_id, memo, created_by)
  VALUES (c, next_doc_no(c, 'JU', d), d, src, sid, memo, 'demo-staff') RETURNING id INTO j;
  FOR ln IN SELECT * FROM jsonb_array_elements(lines) LOOP
    IF coalesce((ln->>'d')::numeric, 0) = 0 AND coalesce((ln->>'k')::numeric, 0) = 0 THEN CONTINUE; END IF;
    n := n + 1;
    INSERT INTO journal_lines(entry_id, line_no, account_id, debit, credit, project_id, unit_id)
    VALUES (j, n, (ln->>'a')::uuid, coalesce((ln->>'d')::numeric, 0), coalesce((ln->>'k')::numeric, 0),
            nullif(ln->>'p', '')::uuid, nullif(ln->>'u', '')::uuid);
  END LOOP;
  UPDATE journal_entries SET status = 'diposting', posted_by = 'demo-manager' WHERE id = j;
  RETURN j;
END $$;

-- ---------- 1. Master data & dokumen sumber ----------
DO $$
DECLARE
  c uuid; p1 uuid; p2 uuid; t36 uuid; t45 uuid; t54 uuid;
  bA uuid; bB uuid; bC uuid; bD uuid;
  ca_kas uuid; ca_bri uuid; ca_btn uuid;
  u record; s uuid; cust uuid; i int; k int; m int;
  cutoff date := date '2026-12-07';
  sdate date; st0 date; fin date; pdate date; last_pay date; hdate date;
  net numeric; disc numeric; amt numeric; meth sale_method;
  fn text[] := ARRAY['Budi','Siti','Agus','Dewi','Rudi','Rina','Eko','Sri','Andi','Nur','Hendra','Wati',
                     'Joko','Lestari','Bambang','Yuni','Fajar','Indah','Teguh','Ratna','Arif','Fitri',
                     'Dimas','Ayu','Wahyu','Novi','Hadi','Endang','Rizal','Tuti','Bayu','Maya'];
  ln text[] := ARRAY['Santoso','Wulandari','Prasetyo','Kurniawan','Rahayu','Saputra','Hidayat','Lestari',
                     'Setiawan','Purnomo','Utami','Nugroho','Susanto','Handayani','Wibowo','Pratama'];
  p2_sold int[]  := ARRAY[1,2,3,4,5,6,7,9,10,13,14,15,16];
  p2_meth text[] := ARRAY['tunai','kpr','cicilan','tunai','kpr','cicilan','tunai','cicilan','kpr',
                          'tunai','kpr','cicilan','tunai'];
  p2_built int[] := ARRAY[1,2,3,4,5,6,7,8,13,14,15,16];
  ncust int := 0;
BEGIN
  PERFORM set_config('app.user_id', 'demo-staff', true);
  PERFORM setseed(0.42);

  INSERT INTO companies(name, npwp, address)
  VALUES ('PT Griya Mandiri Sejahtera (Demo)', '00.000.000.0-000.000', 'Jl. Contoh Raya No. 1, Malang')
  RETURNING id INTO c;

  INSERT INTO app_users(id, email, full_name) VALUES
    ('demo-direktur', 'direktur@demo.example.com', 'Direktur (Demo)'),
    ('demo-manager',  'keuangan@demo.example.com', 'Manager Keuangan (Demo)'),
    ('demo-staff',    'staff@demo.example.com',    'Staff Keuangan (Demo)'),
    ('demo-admin',    'penjualan@demo.example.com','Admin Penjualan (Demo)'),
    ('demo-pm',       'pm@demo.example.com',       'Project Manager (Demo)');
  INSERT INTO company_members(company_id, user_id, role, all_projects) VALUES
    (c,'demo-direktur','direktur',true), (c,'demo-manager','manager_keuangan',true),
    (c,'demo-staff','staff_keuangan',false), (c,'demo-admin','admin_penjualan',false),
    (c,'demo-pm','project_manager',false);

  -- Bagan akun
  INSERT INTO accounts(company_id, code, name, type, normal, is_postable) VALUES
    (c,'1-1100','Kas kecil kantor','aset','debit',true),
    (c,'1-1200','Bank','aset','debit',false),
    (c,'1-1201','Bank BRI giro operasional','aset','debit',true),
    (c,'1-1202','Bank BTN penampungan KPR','aset','debit',true),
    (c,'1-1300','Piutang usaha','aset','debit',true),
    (c,'1-1400','Persediaan tanah untuk pengembangan','aset','debit',true),
    (c,'1-1500','Persediaan rumah dalam pembangunan','aset','debit',true),
    (c,'1-1510','Biaya bersama proyek (belum dialokasi)','aset','debit',true),
    (c,'1-1900','Uang muka dan biaya dibayar di muka','aset','debit',true),
    (c,'1-2100','Aset tetap','aset','debit',true),
    (c,'2-1100','Utang usaha','liabilitas','kredit',true),
    (c,'2-1200','Uang muka penjualan (konsumen)','liabilitas','kredit',true),
    (c,'2-1300','Utang pajak','liabilitas','kredit',true),
    (c,'3-1000','Modal disetor','ekuitas','kredit',true),
    (c,'3-2000','Laba ditahan','ekuitas','kredit',true),
    (c,'3-9000','Saldo awal (penyeimbang migrasi)','ekuitas','kredit',true),
    (c,'4-1000','Pendapatan penjualan rumah','pendapatan','kredit',true),
    (c,'4-9000','Pendapatan lain-lain','pendapatan','kredit',true),
    (c,'5-1000','Harga pokok penjualan rumah','beban','debit',true),
    (c,'6-1000','Beban gaji kantor','beban','debit',true),
    (c,'6-2000','Beban administrasi dan umum','beban','debit',true),
    (c,'6-3000','Beban pemasaran','beban','debit',true),
    (c,'6-9000','Beban bank dan lain-lain','beban','debit',true);
  UPDATE accounts SET parent_id = demo_acc(c,'1-1200') WHERE company_id = c AND code IN ('1-1201','1-1202');

  INSERT INTO cash_accounts(company_id, kind, name, bank_name, account_no, account_id, opening_date)
  VALUES (c,'kas','Kas Kecil Kantor',NULL,NULL,demo_acc(c,'1-1100'),'2026-09-01') RETURNING id INTO ca_kas;
  INSERT INTO cash_accounts(company_id, kind, name, bank_name, account_no, account_id, opening_date)
  VALUES (c,'bank','BRI Giro Operasional','BRI','0000-01-000000-30-0',demo_acc(c,'1-1201'),'2026-09-01') RETURNING id INTO ca_bri;
  INSERT INTO cash_accounts(company_id, kind, name, bank_name, account_no, account_id, opening_date)
  VALUES (c,'bank','BTN Penampungan KPR','BTN','0000000000000',demo_acc(c,'1-1202'),'2026-09-01') RETURNING id INTO ca_btn;

  -- Proyek, blok, tipe, kavling
  INSERT INTO projects(company_id, code, name, location, shared_cost_basis)
  VALUES (c,'GAL','Griya Asri Lawang','Lawang, Kab. Malang','jumlah_unit') RETURNING id INTO p1;
  INSERT INTO projects(company_id, code, name, location, shared_cost_basis)
  VALUES (c,'TSR','Taman Sentosa Residence','Singosari, Kab. Malang','luas_tanah') RETURNING id INTO p2;
  INSERT INTO blocks(project_id, code) VALUES (p1,'A') RETURNING id INTO bA;
  INSERT INTO blocks(project_id, code) VALUES (p1,'B') RETURNING id INTO bB;
  INSERT INTO blocks(project_id, code) VALUES (p2,'C') RETURNING id INTO bC;
  INSERT INTO blocks(project_id, code) VALUES (p2,'D') RETURNING id INTO bD;
  INSERT INTO house_types(company_id, name, building_area) VALUES (c,'Tipe 36/72 (subsidi)',36) RETURNING id INTO t36;
  INSERT INTO house_types(company_id, name, building_area) VALUES (c,'Tipe 45/90',45) RETURNING id INTO t45;
  INSERT INTO house_types(company_id, name, building_area) VALUES (c,'Tipe 54/105',54) RETURNING id INTO t54;

  FOR i IN 1..40 LOOP
    INSERT INTO units(company_id, project_id, block_id, house_type_id, unit_no, land_area, building_area, list_price)
    VALUES (c, p1, CASE WHEN i <= 20 THEN bA ELSE bB END, t36,
            CASE WHEN i <= 20 THEN 'A-' || lpad(i::text,2,'0') ELSE 'B-' || lpad((i-20)::text,2,'0') END,
            72, 36, 166000000);
  END LOOP;
  FOR i IN 1..20 LOOP
    INSERT INTO units(company_id, project_id, block_id, house_type_id, unit_no, land_area, building_area, list_price)
    VALUES (c, p2, CASE WHEN i <= 12 THEN bC ELSE bD END, CASE WHEN i <= 12 THEN t45 ELSE t54 END,
            CASE WHEN i <= 12 THEN 'C-' || lpad(i::text,2,'0') ELSE 'D-' || lpad((i-12)::text,2,'0') END,
            CASE WHEN i <= 12 THEN 90 ELSE 105 END, CASE WHEN i <= 12 THEN 45 ELSE 54 END,
            CASE WHEN i <= 12 THEN 385000000 ELSE 465000000 END);
  END LOOP;

  INSERT INTO cost_categories(company_id, name, default_scope, account_id) VALUES
    (c,'Pekerjaan pondasi','kavling',demo_acc(c,'1-1500')),
    (c,'Struktur dan dinding','kavling',demo_acc(c,'1-1500')),
    (c,'Pekerjaan atap','kavling',demo_acc(c,'1-1500')),
    (c,'Finishing dan instalasi','kavling',demo_acc(c,'1-1500')),
    (c,'Jalan dan drainase','proyek',demo_acc(c,'1-1510')),
    (c,'Jaringan listrik dan air','proyek',demo_acc(c,'1-1510')),
    (c,'Fasilitas umum','proyek',demo_acc(c,'1-1510')),
    (c,'Perizinan dan sertifikat','proyek',demo_acc(c,'1-1510')),
    (c,'Gaji kantor','perusahaan',demo_acc(c,'6-1000')),
    (c,'Administrasi kantor','perusahaan',demo_acc(c,'6-2000')),
    (c,'Pemasaran','perusahaan',demo_acc(c,'6-3000'));

  INSERT INTO suppliers(company_id, name, phone) VALUES
    (c,'TB Sumber Rejeki','0341-000001'), (c,'CV Karya Beton','0341-000002'),
    (c,'UD Genteng Jaya','0341-000003'), (c,'Mandor Slamet (upah borongan)','0812-0000-0004'),
    (c,'CV Aspal Prima','0341-000005'), (c,'CV Mitra Instalasi','0341-000006'),
    (c,'Biro Jasa Notaris dan Perizinan','0341-000007'), (c,'Percetakan Kreasi','0341-000008'),
    (c,'Toko ATK Sejahtera','0341-000009');

  -- ===== Proyek 1: Griya Asri Lawang (subsidi, KPR) =====
  FOR u IN SELECT row_number() OVER (ORDER BY unit_no)::int AS idx, id, unit_no
           FROM units WHERE project_id = p1 ORDER BY unit_no LOOP
    fin := NULL;
    -- pembangunan 30 kavling pertama
    IF u.idx <= 30 THEN
      st0 := date '2026-09-05' + (u.idx - 1) * 2;
      IF st0 <= cutoff THEN
        PERFORM demo_expense(c, st0, 'CV Karya Beton', ca_bri, 'Pondasi ' || u.unit_no, 'kavling', p1, u.id,
                             'Pekerjaan pondasi', round(14000000 * (0.95 + random() * 0.1)::numeric, -4), 'diposting');
      END IF;
      IF st0 + 18 <= cutoff THEN
        PERFORM demo_expense(c, st0 + 18, 'Mandor Slamet (upah borongan)', ca_bri, 'Struktur dan dinding ' || u.unit_no,
                             'kavling', p1, u.id, 'Struktur dan dinding', round(38000000 * (0.95 + random() * 0.1)::numeric, -4), 'diposting');
      END IF;
      IF st0 + 36 <= cutoff THEN
        PERFORM demo_expense(c, st0 + 36, 'UD Genteng Jaya', ca_bri, 'Rangka atap dan genteng ' || u.unit_no,
                             'kavling', p1, u.id, 'Pekerjaan atap', round(18000000 * (0.95 + random() * 0.1)::numeric, -4), 'diposting');
      END IF;
      IF st0 + 52 <= cutoff THEN
        fin := st0 + 52;
        PERFORM demo_expense(c, fin, 'TB Sumber Rejeki', ca_bri, 'Finishing, listrik, sanitasi ' || u.unit_no,
                             'kavling', p1, u.id, 'Finishing dan instalasi', round(22000000 * (0.95 + random() * 0.1)::numeric, -4), 'diposting');
      END IF;
    END IF;

    -- penjualan 34 kavling pertama
    IF u.idx <= 34 THEN
      ncust := ncust + 1;
      INSERT INTO customers(company_id, full_name, phone, address)
      VALUES (c, fn[1 + (ncust * 7) % array_length(fn,1)] || ' ' || ln[1 + (ncust * 5) % array_length(ln,1)],
              '0813-' || lpad((1000 + ncust * 37)::text, 4, '0') || '-' || lpad((2000 + ncust * 53)::text, 4, '0'),
              'Kab. Malang') RETURNING id INTO cust;
      sdate := date '2026-09-03' + ((u.idx - 1) * 25 / 10);
      INSERT INTO sales(company_id, project_id, unit_id, customer_id, doc_no, sale_date, method, price,
                        kpr_bank, kpr_plafond, created_by)
      VALUES (c, p1, u.id, cust, 'TMP-' || gen_random_uuid(), sdate, 'kpr', 166000000, 'BTN', 160000000, 'demo-admin')
      RETURNING id INTO s;
      UPDATE units SET sale_status = 'terjual' WHERE id = u.id;
      PERFORM demo_receipt(c, s, sdate, 'booking_fee', 1000000, ca_bri, 'diposting');
      IF sdate + 10 <= cutoff THEN
        PERFORM demo_receipt(c, s, sdate + 10, 'dp', 5000000, ca_bri, 'diposting');
      END IF;
      IF fin IS NOT NULL THEN
        pdate := greatest(sdate + 50, fin + 12);
        IF pdate <= cutoff THEN
          PERFORM demo_receipt(c, s, pdate, 'pencairan_kpr', 160000000, ca_btn, 'diposting');
          hdate := pdate + 10;
          IF hdate <= cutoff THEN
            UPDATE sales SET status = 'serah_terima', handover_date = hdate WHERE id = s;
            UPDATE units SET sale_status = 'serah_terima' WHERE id = u.id;
          END IF;
        END IF;
      END IF;
    END IF;
  END LOOP;

  -- ===== Proyek 2: Taman Sentosa Residence (komersial) =====
  k := 0;
  FOR u IN SELECT row_number() OVER (ORDER BY unit_no)::int AS idx, id, unit_no, list_price
           FROM units WHERE project_id = p2 ORDER BY unit_no LOOP
    fin := NULL;
    IF u.idx = ANY (p2_built) THEN
      st0 := date '2026-09-10' + k * 5;
      k := k + 1;
      PERFORM demo_expense(c, st0, 'CV Karya Beton', ca_bri, 'Pondasi ' || u.unit_no, 'kavling', p2, u.id,
                           'Pekerjaan pondasi', round(CASE WHEN u.idx <= 12 THEN 22000000 ELSE 28000000 END * (0.95 + random() * 0.1)::numeric, -4), 'diposting');
      IF st0 + 20 <= cutoff THEN
        PERFORM demo_expense(c, st0 + 20, 'Mandor Slamet (upah borongan)', ca_bri, 'Struktur dan dinding ' || u.unit_no,
                             'kavling', p2, u.id, 'Struktur dan dinding',
                             round(CASE WHEN u.idx <= 12 THEN 70000000 ELSE 88000000 END * (0.95 + random() * 0.1)::numeric, -4), 'diposting');
      END IF;
      IF st0 + 45 <= cutoff THEN
        PERFORM demo_expense(c, st0 + 45, 'UD Genteng Jaya', ca_bri, 'Rangka atap dan genteng ' || u.unit_no,
                             'kavling', p2, u.id, 'Pekerjaan atap',
                             round(CASE WHEN u.idx <= 12 THEN 30000000 ELSE 38000000 END * (0.95 + random() * 0.1)::numeric, -4), 'diposting');
      END IF;
      IF st0 + 70 <= cutoff THEN
        fin := st0 + 70;
        PERFORM demo_expense(c, fin, 'TB Sumber Rejeki', ca_bri, 'Finishing, listrik, sanitasi ' || u.unit_no,
                             'kavling', p2, u.id, 'Finishing dan instalasi',
                             round(CASE WHEN u.idx <= 12 THEN 63000000 ELSE 76000000 END * (0.95 + random() * 0.1)::numeric, -4), 'diposting');
      END IF;
    END IF;

    m := array_position(p2_sold, u.idx::int);
    IF m IS NOT NULL THEN
      ncust := ncust + 1;
      INSERT INTO customers(company_id, full_name, phone, address)
      VALUES (c, fn[1 + (ncust * 7) % array_length(fn,1)] || ' ' || ln[1 + (ncust * 3) % array_length(ln,1)],
              '0812-' || lpad((3000 + ncust * 41)::text, 4, '0') || '-' || lpad((4000 + ncust * 29)::text, 4, '0'),
              'Kota Malang') RETURNING id INTO cust;
      meth := p2_meth[m]::sale_method;
      sdate := date '2026-09-06' + (m - 1) * 6;
      disc := CASE WHEN m % 3 = 0 THEN 10000000 WHEN m % 3 = 1 THEN 5000000 ELSE 0 END;
      INSERT INTO sales(company_id, project_id, unit_id, customer_id, doc_no, sale_date, method, price, discount,
                        kpr_bank, kpr_plafond, created_by)
      VALUES (c, p2, u.id, cust, 'TMP-' || gen_random_uuid(), sdate, meth, u.list_price, disc,
              CASE WHEN meth = 'kpr' THEN 'BTN' END,
              CASE WHEN meth = 'kpr' THEN round((u.list_price - disc) * 0.8, -3) END, 'demo-admin')
      RETURNING id INTO s;
      UPDATE units SET sale_status = 'terjual' WHERE id = u.id;
      net := u.list_price - disc;
      PERFORM demo_receipt(c, s, sdate, 'booking_fee', 5000000, ca_bri, 'diposting');
      last_pay := NULL;

      IF meth = 'tunai' THEN
        IF sdate + 14 <= cutoff THEN
          PERFORM demo_receipt(c, s, sdate + 14, 'dp', round(net * 0.3, -3) - 5000000, ca_bri, 'diposting');
        END IF;
        IF sdate + 45 <= cutoff THEN
          PERFORM demo_receipt(c, s, sdate + 45, 'pelunasan', net - round(net * 0.3, -3), ca_bri, 'diposting');
          last_pay := sdate + 45;
        END IF;
      ELSIF meth = 'kpr' THEN
        IF sdate + 14 <= cutoff THEN
          PERFORM demo_receipt(c, s, sdate + 14, 'dp', net - round(net * 0.8, -3) - 5000000, ca_bri, 'diposting');
        END IF;
        IF fin IS NOT NULL AND greatest(sdate + 60, fin + 14) <= cutoff THEN
          last_pay := greatest(sdate + 60, fin + 14);
          PERFORM demo_receipt(c, s, last_pay, 'pencairan_kpr', round(net * 0.8, -3), ca_btn, 'diposting');
        END IF;
      ELSE  -- cicilan 12x setelah DP 20%
        IF sdate + 14 <= cutoff THEN
          PERFORM demo_receipt(c, s, sdate + 14, 'dp', round(net * 0.2, -3) - 5000000, ca_bri, 'diposting');
        END IF;
        amt := round((net - round(net * 0.2, -3)) / 12, -3);
        i := 1;
        WHILE sdate + 30 * i <= cutoff LOOP
          PERFORM demo_receipt(c, s, sdate + 30 * i, 'cicilan', amt, ca_bri,
                               CASE WHEN sdate + 30 * i >= cutoff - 1 THEN 'draft'::doc_status ELSE 'diposting' END);
          i := i + 1;
        END LOOP;
      END IF;

      IF last_pay IS NOT NULL AND fin IS NOT NULL AND greatest(last_pay, fin) + 7 <= cutoff THEN
        UPDATE sales SET status = 'serah_terima', handover_date = greatest(last_pay, fin) + 7 WHERE id = s;
        UPDATE units SET sale_status = 'serah_terima' WHERE id = u.id;
      END IF;
    END IF;
  END LOOP;

  -- ===== Biaya bersama proyek =====
  PERFORM demo_expense(c,'2026-09-08','Biro Jasa Notaris dan Perizinan',ca_bri,'Pengurusan PBG dan pemecahan sertifikat GAL','proyek',p1,NULL,'Perizinan dan sertifikat',35000000,'diposting');
  PERFORM demo_expense(c,'2026-09-15','CV Aspal Prima',ca_bri,'Jalan lingkungan dan saluran tahap 1 GAL','proyek',p1,NULL,'Jalan dan drainase',70000000,'diposting');
  PERFORM demo_expense(c,'2026-10-10','CV Mitra Instalasi',ca_bri,'Jaringan listrik dan air bersih GAL','proyek',p1,NULL,'Jaringan listrik dan air',85000000,'diposting');
  PERFORM demo_expense(c,'2026-10-20','CV Aspal Prima',ca_bri,'Jalan lingkungan dan saluran tahap 2 GAL','proyek',p1,NULL,'Jalan dan drainase',70000000,'diposting');
  PERFORM demo_expense(c,'2026-11-15','TB Sumber Rejeki',ca_bri,'Taman bermain dan pos jaga GAL','proyek',p1,NULL,'Fasilitas umum',40000000,'diposting');
  PERFORM demo_expense(c,'2026-11-25','CV Aspal Prima',ca_bri,'Jalan lingkungan dan saluran tahap 3 GAL','proyek',p1,NULL,'Jalan dan drainase',70000000,'diposting');
  PERFORM demo_expense(c,'2026-12-07','CV Aspal Prima',ca_bri,'Pengaspalan jalan utama GAL (menunggu persetujuan)','proyek',p1,NULL,'Jalan dan drainase',48500000,'draft');
  PERFORM demo_expense(c,'2026-09-12','Biro Jasa Notaris dan Perizinan',ca_bri,'Pengurusan PBG dan pemecahan sertifikat TSR','proyek',p2,NULL,'Perizinan dan sertifikat',30000000,'diposting');
  PERFORM demo_expense(c,'2026-09-25','CV Aspal Prima',ca_bri,'Jalan paving dan saluran TSR tahap 1','proyek',p2,NULL,'Jalan dan drainase',75000000,'diposting');
  PERFORM demo_expense(c,'2026-10-28','CV Mitra Instalasi',ca_bri,'Jaringan listrik bawah tanah dan air TSR','proyek',p2,NULL,'Jaringan listrik dan air',60000000,'diposting');
  PERFORM demo_expense(c,'2026-11-18','CV Aspal Prima',ca_bri,'Jalan paving dan saluran TSR tahap 2','proyek',p2,NULL,'Jalan dan drainase',75000000,'diposting');
  PERFORM demo_expense(c,'2026-11-30','TB Sumber Rejeki',ca_bri,'Taman dan gerbang TSR','proyek',p2,NULL,'Fasilitas umum',25000000,'diposting');
  PERFORM demo_expense(c,'2026-12-06','TB Sumber Rejeki',ca_bri,'Material finishing C-05 dan C-06 (menunggu persetujuan)','proyek',p2,NULL,'Fasilitas umum',12750000,'draft');

  -- ===== Biaya kantor =====
  FOR m IN 9..11 LOOP
    PERFORM demo_expense(c, make_date(2026,m,25), NULL, ca_bri, 'Gaji staf kantor ' || to_char(make_date(2026,m,1),'MM/YYYY'),
                         'perusahaan', NULL, NULL, 'Gaji kantor', 38500000, 'diposting');
    PERFORM demo_expense(c, make_date(2026,m,15), 'Percetakan Kreasi', ca_bri, 'Brosur, spanduk, iklan online',
                         'perusahaan', NULL, NULL, 'Pemasaran', round(6000000 * (0.9 + random() * 0.2)::numeric, -4), 'diposting');
    FOR i IN 1..4 LOOP
      PERFORM demo_expense(c, make_date(2026,m,1) + i * 6, 'Toko ATK Sejahtera', ca_kas,
                           (ARRAY['ATK dan fotokopi','Konsumsi rapat','BBM operasional','Pulsa dan internet'])[i],
                           'perusahaan', NULL, NULL, 'Administrasi kantor', round((800000 + random() * 1400000)::numeric, -4), 'diposting');
    END LOOP;
  END LOOP;
  PERFORM demo_expense(c, '2026-12-03', 'Toko ATK Sejahtera', ca_kas, 'ATK dan fotokopi', 'perusahaan', NULL, NULL,
                       'Administrasi kantor', 1150000, 'diposting');
END $$;

-- ---------- 2. Transfer, nomor dokumen, mutasi kas, jurnal ----------
DO $$
DECLARE
  c uuid := (SELECT id FROM companies WHERE name LIKE 'PT Griya Mandiri Sejahtera%');
  ca_kas uuid; ca_bri uuid; ca_btn uuid; a_kas uuid; a_bri uuid; a_btn uuid;
  d date; amt numeric; moved numeric := 0; t uuid;
  ev record; r record; l jsonb; tot numeric; recv numeric; dcost numeric; shared numeric; land numeric;
  share numeric; j uuid;
BEGIN
  PERFORM set_config('app.user_id', 'demo-staff', true);
  SELECT id, account_id INTO ca_kas, a_kas FROM cash_accounts WHERE company_id = c AND kind = 'kas';
  SELECT id, account_id INTO ca_bri, a_bri FROM cash_accounts WHERE company_id = c AND bank_name = 'BRI';
  SELECT id, account_id INTO ca_btn, a_btn FROM cash_accounts WHERE company_id = c AND bank_name = 'BTN';

  -- Pengisian kas kecil tiap awal bulan
  FOREACH d IN ARRAY ARRAY[date '2026-09-01', '2026-10-01', '2026-11-01', '2026-12-01'] LOOP
    INSERT INTO cash_transfers(company_id, doc_no, trx_date, from_account, to_account, amount, status, note, created_by)
    VALUES (c, 'TMP-' || gen_random_uuid(), d, ca_bri, ca_kas, 10000000, 'diposting', 'Pengisian kas kecil', 'demo-staff');
  END LOOP;
  -- Pemindahan dana pencairan KPR dari BTN ke BRI
  FOREACH d IN ARRAY ARRAY[date '2026-10-15', '2026-11-02', '2026-11-16', '2026-12-02'] LOOP
    SELECT coalesce(sum(amount), 0) - moved INTO amt FROM sales_payments
     WHERE company_id = c AND cash_account_id = ca_btn AND status = 'diposting' AND pay_date < d;
    IF amt > 0 THEN
      INSERT INTO cash_transfers(company_id, doc_no, trx_date, from_account, to_account, amount, status, note, created_by)
      VALUES (c, 'TMP-' || gen_random_uuid(), d, ca_btn, ca_bri, amt, 'diposting', 'Pemindahan dana pencairan KPR', 'demo-staff');
      moved := moved + amt;
    END IF;
  END LOOP;

  -- Penomoran dokumen urut tanggal
  UPDATE sales x SET doc_no = 'PJ-2026-' || lpad(n::text, 5, '0')
    FROM (SELECT id, row_number() OVER (ORDER BY sale_date, id) n FROM sales WHERE company_id = c) q WHERE x.id = q.id;
  UPDATE sales_payments x SET doc_no = 'KM-2026-' || lpad(n::text, 5, '0')
    FROM (SELECT id, row_number() OVER (ORDER BY pay_date, id) n FROM sales_payments WHERE company_id = c) q WHERE x.id = q.id;
  UPDATE expenses x SET doc_no = 'KK-2026-' || lpad(n::text, 5, '0')
    FROM (SELECT id, row_number() OVER (ORDER BY exp_date, id) n FROM expenses WHERE company_id = c) q WHERE x.id = q.id;
  UPDATE cash_transfers x SET doc_no = 'TF-2026-' || lpad(n::text, 5, '0')
    FROM (SELECT id, row_number() OVER (ORDER BY trx_date, id) n FROM cash_transfers WHERE company_id = c) q WHERE x.id = q.id;
  INSERT INTO doc_sequences(company_id, doc_type, year, last_no)
  SELECT c, 'PJ', 2026, count(*) FROM sales WHERE company_id = c
  UNION ALL SELECT c, 'KM', 2026, count(*) FROM sales_payments WHERE company_id = c
  UNION ALL SELECT c, 'KK', 2026, count(*) FROM expenses WHERE company_id = c
  UNION ALL SELECT c, 'TF', 2026, count(*) FROM cash_transfers WHERE company_id = c;

  -- Saldo awal per 1 Sep 2026
  INSERT INTO cash_transactions(company_id, cash_account_id, trx_date, amount_in, source_type, description, created_by)
  VALUES (c, ca_bri, '2026-09-01', 2600000000, 'saldo_awal', 'Saldo awal', 'demo-staff'),
         (c, ca_kas, '2026-09-01', 5000000, 'saldo_awal', 'Saldo awal', 'demo-staff');
  PERFORM demo_journal(c, '2026-09-01', 'saldo_awal', NULL, 'Saldo awal per 1 September 2026', jsonb_build_array(
    jsonb_build_object('a', a_bri, 'd', 2600000000),
    jsonb_build_object('a', a_kas, 'd', 5000000),
    jsonb_build_object('a', demo_acc(c,'1-1400'), 'd', 900000000,  'p', (SELECT id FROM projects WHERE code='GAL')),
    jsonb_build_object('a', demo_acc(c,'1-1400'), 'd', 1100000000, 'p', (SELECT id FROM projects WHERE code='TSR')),
    jsonb_build_object('a', demo_acc(c,'3-1000'), 'k', 4605000000)));

  -- Semua peristiwa diposting, urut tanggal
  FOR ev IN
    SELECT * FROM (
      SELECT pay_date AS d, 1 AS o, 'penerimaan'::text AS kind, id FROM sales_payments WHERE company_id = c AND status = 'diposting'
      UNION ALL SELECT trx_date, 2, 'transfer', id FROM cash_transfers WHERE company_id = c AND status = 'diposting'
      UNION ALL SELECT exp_date, 3, 'pengeluaran', id FROM expenses WHERE company_id = c AND status = 'diposting'
      UNION ALL SELECT handover_date, 4, 'serah_terima', id FROM sales WHERE company_id = c AND status = 'serah_terima'
    ) z ORDER BY d, o, id
  LOOP
    IF ev.kind = 'penerimaan' THEN
      SELECT p.*, s.project_id, s.unit_id, ca.account_id AS cash_acc, un.unit_no INTO r
        FROM sales_payments p JOIN sales s ON s.id = p.sale_id JOIN cash_accounts ca ON ca.id = p.cash_account_id
        JOIN units un ON un.id = s.unit_id WHERE p.id = ev.id;
      INSERT INTO cash_transactions(company_id, cash_account_id, trx_date, amount_in, source_type, source_id, project_id, description, created_by)
      VALUES (c, r.cash_account_id, r.pay_date, r.amount, 'penerimaan', r.id, r.project_id,
              initcap(replace(r.kind::text, '_', ' ')) || ' ' || r.unit_no, 'demo-staff');
      PERFORM demo_journal(c, r.pay_date, 'penerimaan', r.id, r.doc_no || ' ' || replace(r.kind::text, '_', ' ') || ' ' || r.unit_no,
        jsonb_build_array(jsonb_build_object('a', r.cash_acc, 'd', r.amount, 'p', r.project_id, 'u', r.unit_id),
                          jsonb_build_object('a', demo_acc(c,'2-1200'), 'k', r.amount, 'p', r.project_id, 'u', r.unit_id)));

    ELSIF ev.kind = 'transfer' THEN
      SELECT x.*, fa.account_id AS fa, ta.account_id AS ta INTO r FROM cash_transfers x
        JOIN cash_accounts fa ON fa.id = x.from_account JOIN cash_accounts ta ON ta.id = x.to_account WHERE x.id = ev.id;
      INSERT INTO cash_transactions(company_id, cash_account_id, trx_date, amount_out, source_type, source_id, description, created_by)
      VALUES (c, r.from_account, r.trx_date, r.amount, 'transfer', r.id, r.note, 'demo-staff');
      INSERT INTO cash_transactions(company_id, cash_account_id, trx_date, amount_in, source_type, source_id, description, created_by)
      VALUES (c, r.to_account, r.trx_date, r.amount, 'transfer', r.id, r.note, 'demo-staff');
      PERFORM demo_journal(c, r.trx_date, 'transfer', r.id, r.doc_no || ' ' || r.note,
        jsonb_build_array(jsonb_build_object('a', r.ta, 'd', r.amount), jsonb_build_object('a', r.fa, 'k', r.amount)));

    ELSIF ev.kind = 'pengeluaran' THEN
      SELECT e.*, ca.account_id AS cash_acc INTO r FROM expenses e JOIN cash_accounts ca ON ca.id = e.cash_account_id WHERE e.id = ev.id;
      SELECT jsonb_agg(jsonb_build_object('a', account_id, 'd', amount, 'p', project_id, 'u', unit_id)), sum(amount),
             max(project_id::text)::uuid
        INTO l, tot, t FROM expense_lines WHERE expense_id = r.id;
      INSERT INTO cash_transactions(company_id, cash_account_id, trx_date, amount_out, source_type, source_id, project_id, description, created_by)
      VALUES (c, r.cash_account_id, r.exp_date, tot, 'pengeluaran', r.id, t, r.description, 'demo-staff');
      PERFORM demo_journal(c, r.exp_date, 'pengeluaran', r.id, r.doc_no || ' ' || r.description,
        l || jsonb_build_array(jsonb_build_object('a', r.cash_acc, 'k', tot, 'p', t)));

    ELSE  -- serah terima: pengakuan pendapatan + HPP
      SELECT s.*, un.unit_no, un.land_area, pr.shared_cost_basis, pr.code AS pcode INTO r
        FROM sales s JOIN units un ON un.id = s.unit_id JOIN projects pr ON pr.id = s.project_id WHERE s.id = ev.id;
      SELECT coalesce(sum(amount), 0) INTO recv FROM sales_payments
       WHERE sale_id = r.id AND status = 'diposting' AND pay_date <= r.handover_date;
      SELECT coalesce(sum(el.amount), 0) INTO dcost FROM expense_lines el JOIN expenses e ON e.id = el.expense_id
       WHERE el.unit_id = r.unit_id AND e.status = 'diposting' AND e.exp_date <= r.handover_date;
      SELECT coalesce(sum(el.amount), 0) INTO shared FROM expense_lines el JOIN expenses e ON e.id = el.expense_id
       WHERE el.project_id = r.project_id AND el.scope = 'proyek' AND e.status = 'diposting' AND e.exp_date <= r.handover_date;
      IF r.shared_cost_basis = 'luas_tanah' THEN
        share := r.land_area / (SELECT sum(land_area) FROM units WHERE project_id = r.project_id);
      ELSE
        share := 1.0 / (SELECT count(*) FROM units WHERE project_id = r.project_id);
      END IF;
      land := round(CASE WHEN r.pcode = 'GAL' THEN 900000000 ELSE 1100000000 END * share, 0);
      shared := round(shared * share, 0);
      PERFORM demo_journal(c, r.handover_date, 'serah_terima', r.id, 'Serah terima ' || r.unit_no || ' (' || r.doc_no || ')',
        jsonb_build_array(
          jsonb_build_object('a', demo_acc(c,'2-1200'), 'd', least(recv, r.net_price), 'p', r.project_id, 'u', r.unit_id),
          jsonb_build_object('a', demo_acc(c,'1-1300'), 'd', greatest(r.net_price - recv, 0), 'p', r.project_id, 'u', r.unit_id),
          jsonb_build_object('a', demo_acc(c,'4-1000'), 'k', r.net_price, 'p', r.project_id, 'u', r.unit_id),
          jsonb_build_object('a', demo_acc(c,'5-1000'), 'd', dcost + shared + land, 'p', r.project_id, 'u', r.unit_id),
          jsonb_build_object('a', demo_acc(c,'1-1500'), 'k', dcost, 'p', r.project_id, 'u', r.unit_id),
          jsonb_build_object('a', demo_acc(c,'1-1510'), 'k', shared, 'p', r.project_id, 'u', r.unit_id),
          jsonb_build_object('a', demo_acc(c,'1-1400'), 'k', land, 'p', r.project_id, 'u', r.unit_id)));
    END IF;
  END LOOP;

  -- Satu jurnal manual menunggu pemeriksaan
  INSERT INTO journal_entries(company_id, doc_no, entry_date, source_type, memo, created_by)
  VALUES (c, next_doc_no(c, 'JU', '2026-12-05'), '2026-12-05', 'manual', 'Biaya administrasi bank BRI November (menunggu pemeriksaan)', 'demo-staff')
  RETURNING id INTO j;
  INSERT INTO journal_lines(entry_id, line_no, account_id, debit, credit) VALUES
    (j, 1, demo_acc(c,'6-9000'), 125000, 0), (j, 2, a_bri, 0, 125000);

  -- Periode: Sep & Okt sudah ditutup
  INSERT INTO accounting_periods(company_id, period, status, closed_by, closed_at) VALUES
    (c, '2026-09-01', 'tutup', 'demo-manager', '2026-10-05 10:00+07'),
    (c, '2026-10-01', 'tutup', 'demo-manager', '2026-11-05 10:00+07'),
    (c, '2026-11-01', 'buka', NULL, NULL),
    (c, '2026-12-01', 'buka', NULL, NULL);

  INSERT INTO project_members(project_id, user_id)
  SELECT p.id, u FROM projects p CROSS JOIN unnest(ARRAY['demo-staff','demo-admin','demo-pm']) u WHERE p.company_id = c;
END $$;

DROP FUNCTION demo_journal(uuid, date, journal_source, uuid, text, jsonb);
DROP FUNCTION demo_receipt(uuid, uuid, date, receipt_kind, numeric, uuid, doc_status);
DROP FUNCTION demo_expense(uuid, date, text, uuid, text, cost_scope, uuid, uuid, text, numeric, doc_status);
DROP FUNCTION demo_acc(uuid, text);
