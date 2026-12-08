-- =====================================================================
-- Kediri Land — login (email + kata sandi, hash scrypt)
-- Akun demo: kata sandi demo1234. Ganti sebelum dipakai sungguhan.
-- =====================================================================

ALTER TABLE app_users ADD COLUMN IF NOT EXISTS password_hash text;

UPDATE app_users SET email = 'direktur@kediriland.demo', password_hash = 'scrypt$gPA3tRHZcd1YORaK75vT4g$O_iLn_T_l9ce-yNadQOuQ6sKWzbpXZ9YKyyJSPy9Mu0-MDwd7I8gFLKktSAHSC6042COp77NbaAdqUwN1_9Zog' WHERE id = 'demo-direktur';
UPDATE app_users SET email = 'keuangan@kediriland.demo', password_hash = 'scrypt$ge8x00mYDAdl1oqgFKoiHw$VMzFJaVSv4Ss9ymyi26yv-29JIsjZ1aJ0HJpNaPPJWmkF1TSwvs-TwxcjX6xNlC_dFHLQNSbL00z2OiZ9lvanA' WHERE id = 'demo-manager';
UPDATE app_users SET email = 'staff@kediriland.demo', password_hash = 'scrypt$ltwSAkHTtWkJWwoTfZGYbw$4kw6iZqSyKBDj1rQby0bLnD3LgDNRVqMIRZJWhEc6zBN8DOv4YK41tN-mDoYcJuWRHrYYelz1YVtBmKeBPUM5w' WHERE id = 'demo-staff';
UPDATE app_users SET email = 'penjualan@kediriland.demo', password_hash = 'scrypt$zitHgBRqjl42DTQ3tnlDlA$1Vlg9KPpAo7Jk1gk0QyU53OYeeQ_8XXTNjrg3qDf523dSQ9-QkoiCTrJHYQ1iG4_Xo2sKX21HXFamqxt7QYhtw' WHERE id = 'demo-admin';
UPDATE app_users SET email = 'pm@kediriland.demo', password_hash = 'scrypt$cqtyxpPswh1v5c8UVEAgUg$aAfTIzPB8MVTb85bwaWqvTEIvbhvc5E8oBD2U9xogVxCG0tx33ClTB-6YSZbCjOeXaheEBqwlJ5vkll3Sykg8w' WHERE id = 'demo-pm';
