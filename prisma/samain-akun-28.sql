-- ============================================================
-- Samakan akun di DB dengan list karyawan: nama, email, no HP, role, sandi.
-- Jalan di DB mana pun: akun yang sudah ada di-UPDATE, yang belum ada dibuat.
-- Tidak menghapus satu baris pun.
--
-- Cara cocokkan baris lama, berurutan:
--   1. lewat email  2. lewat no HP  3. lewat nama pegawai yang belum punya akun
--   kalau tetap tidak ketemu -> Pegawai + User baru.
-- No HP dipakai supaya Exel/Razif yang di server emailnya placeholder lain
-- tetap ketemu dan emailnya ditimpa jadi yang di list, bukan bikin akun dobel.
--
-- "Eni" (081223424) tidak dibuat: emailnya eni@benefita.com sama persis dengan
-- "Eni Endri Yeni" dan kolom email UNIQUE. Dipakai Eni Endri Yeni.
--
-- Hash bcrypt cost 10, sama dengan pegawai.controller.js.
-- Jalankan: psql -U <user> -d <db> -f samain-akun-28.sql
-- ============================================================

BEGIN;

CREATE TEMP TABLE daftar (
  nama  text NOT NULL,
  email text PRIMARY KEY,
  phone text NOT NULL,
  role  text NOT NULL,
  hash  text NOT NULL
) ON COMMIT DROP;

INSERT INTO daftar (nama, email, phone, role, hash) VALUES
  ('Ahmad Arief D.', 'arief@benefita.com', '085220928595', 'ADMIN', '$2b$10$qzeHBaowWxWYq4FSW6LXFuIdietBKFkthPLvWYjS0mJsMf/cAthN6'),
  ('Axel Sebayang', 'axelsebayang456@gmail.com', '081398125030', 'SUPER_ADMIN', '$2b$10$U31hbTwQc3KD3a.h.OZcjeZCW9dwzH6QmuatmJSaWnRhskqhf1VeW'),
  ('Calvin Vadhya Fajar', 'calvin@benefita.com', '081111088804', 'MARKETING_STAFF', '$2b$10$LSj49eDNMXtZuE.IY4w8v.FuG.tIeob3tmj5w4nPGFz2bfWLvD9vy'),
  ('Endang', 'nanang_s@benefita.com', '081113803604', 'TEKNIS', '$2b$10$kJqJvNHTMO4gez9ijGIrXum4F/qTx52CKFbDwhOf8DC0CBhe5yRYW'),
  ('Eni Endri Yeni', 'eni@benefita.com', '081310138048', 'MARKETING_STAFF', '$2b$10$PzIC5HPLohEAHZrtV/u/7uOJsR1lgVd5zhEBw.RvxIg4jSDeebSQu'),
  ('Exel', 'user_cec72e1b@placeholder.com', '088185859453', 'ADMIN', '$2b$10$EMKMr0FJjwiA8rfCp002ZOR7NTjXp4ioUAiKFvRwSX7mCZVPFrWd.'),
  ('Exel', 'user_5e654c81@placeholder.com', '087888653552', 'ADMIN', '$2b$10$wx2g1EEGNi8xvHRZokMnqueGiFObsukQKfu5IXQl0I.HV.kxbDPsS'),
  ('Gempita Erlintiana', 'gempita@benefita.com', '081111156647', 'MARKETING_STAFF', '$2b$10$TdxJfv6q7WYX86jpQHNj1OPD2K0CatWCqba2OdeUwwCW/C3jFr5GG'),
  ('Ghifari', 'ghifari@gmail.com', '08932842213', 'TEKNIS', '$2b$10$EbYZc5GqqmLno6tFVoHVo.nRE8Z3p.IHx4iGs5.1gZz3eZYaAtd1O'),
  ('Habibie', 'habibiemusy@benefita.com', '082112597455', 'SUPER_ADMIN', '$2b$10$ylxXPNRqmcy1xAdJbzFEIeqo1mp/vH3KxUOOs8SYMOgLKQya5yay6'),
  ('Herlina Susilowati', 'herlina.s@benefita.com', '08172316351', 'TEKNIS', '$2b$10$4y9tlFMGCsqlRKzUj2ECm.wGn9WjhM7r6y.nZm3Uu2xWprFQuOXvS'),
  ('Jeane Geraldine', 'jeane@benefita.com', '081111156867', 'MARKETING_STAFF', '$2b$10$Evinj1ZTXyPG1ne2r4lMCebdYIHOyQfiVaMo4GXcqSRLyRgdFPHMi'),
  ('Milda Ayu El Rahmah', 'milda@benefita.com', '08131983524', 'MARKETING_STAFF', '$2b$10$Uv8lMcdelHYNkJ/pQd4KNuEAJTO.iLe9zN0pUHDe1bZICOGaOLWeG'),
  ('Moch Rifqy Nurfaza', 'nurfaza@benefita.com', '081111088044', 'MARKETING_STAFF', '$2b$10$yklHWEBRptrPhQZiKFPngOhmeeJB0FurHF7L3WBrT2BzypGcmTzNC'),
  ('Muhammad Ghifari', 'ghifari@benefita.com', '081292493882', 'TEKNIS', '$2b$10$XdslI1YTS9t2Epy4OVCkh..CIhR7FGEbYzOtB2DKvMiiC6plaE9qe'),
  ('Muhammad Rifqi Pambudi', 'rifqi@benefita.com', '081112004692', 'MARKETING_STAFF', '$2b$10$juD688sov1WL9omV6iIXsOzBFzLZDMw3X6Sd9XgTCS3myHTft0WrK'),
  ('Muhammad Salman Musy', 'salmanmusy@benefita.com', '089501740248', 'ADMIN', '$2b$10$zHxoBXyX7ziugSbGL2rs.eLeKtct.yz9AQ.I4Q/sU4pa3SPUWFb5u'),
  ('Mulyadi Afmar', 'mulyadia@benefita.com', '081219734045', 'SUPER_ADMIN', '$2b$10$zf8iSS4hgJuPaWpVC5hQM.yqLGQJqeaC99okuggeBE6ru39zRzGo2'),
  ('Nanang', 'nanang@benefita.com', '082311834322', 'SUPER_ADMIN', '$2b$10$UTjG6wCMXHdstRpdpPF2zOarblxiHweYk1gLL5CMmawPWh1XYlolS'),
  ('Nofliyani', 'nofliyani@benefita.com', '08119153152', 'TEKNIS', '$2b$10$r0lztC3qg6xkcZupgb6t8.z0b1jlxIPi6tISXiM3dl2/3Q32WGq8.'),
  ('Nuriyah Wulandari', 'wulan@benefita.com', '081112004683', 'MARKETING_STAFF', '$2b$10$YWY7150AM8dqh3vJAyt7EO4/6aNqQ9XK8mQzGAjEaTyHIxYoJtWYG'),
  ('Nurul Fadila Arista', 'arista@benefita.com', '081111060044', 'MARKETING_STAFF', '$2b$10$l7DdPSecd9A3hMoN5JynROx0XqRJRxYqcgg10Yrh5PWfAETJWCnyS'),
  ('Radian', 'dian@benefita.com', '082213079278', 'FINANCE', '$2b$10$UdXBtiHR2KqLzqAx3X0Yb.i.FbEPNWYwz2sNLKbW55V4xYqIAWSaK'),
  ('Razif', 'user_c26c1227@placeholder.com', '081999744442', 'MARKETING_STAFF', '$2b$10$N18V2Fxb.IpgWNFDetJZVess.QiufnEt18HErayuTSqHwtdGh9op6'),
  ('Siti Nazirah', 'zirah@benefita.com', '081286133873', 'ADMIN', '$2b$10$ROHjb45BJnTSR2ozFTCat.bVveVtGtiYIq.7mM//gty5p7hwQSoym'),
  ('Sylvania Permata Sari', 'sylva@benefita.com', '081213311160', 'MARKETING_STAFF', '$2b$10$c1ZX30oHSitgoEtVNchFr.izym7BgViAYD.vGFxjEF3cCp9sJtnfW'),
  ('Syukraini', 'syukraini@benefita.com', '08128021477', 'SUPER_ADMIN', '$2b$10$PFGRNOZ.M20g/H0b5yuige6paY4w.lmgEmAwT/e43ehuva4FY3geO');

-- Role di list harus ada semua di tabel role (User.role punya FK ke role.kode).
DO $$
DECLARE hilang text;
BEGIN
  SELECT string_agg(DISTINCT d.role, ', ') INTO hilang
  FROM daftar d WHERE NOT EXISTS (SELECT 1 FROM benefita.role r WHERE r.kode = d.role);
  IF hilang IS NOT NULL THEN
    RAISE EXCEPTION 'Role belum ada di tabel role: %', hilang;
  END IF;
END $$;

-- ------------------------------------------------------------
-- 1. Cocokkan tiap baris list dengan User yang sudah ada.
--    Email menang; kalau email belum ada, pakai no HP.
-- ------------------------------------------------------------
CREATE TEMP TABLE cocok ON COMMIT DROP AS
SELECT d.email AS key_email, COALESCE(ue.id, up.id) AS user_id
FROM daftar d
LEFT JOIN benefita."User" ue ON ue.email = d.email
LEFT JOIN benefita."User" up ON up.phone = d.phone;

-- Satu baris lama tidak boleh diklaim dua baris list sekaligus.
DO $$
DECLARE n int;
BEGIN
  SELECT count(*) INTO n FROM (
    SELECT user_id FROM cocok WHERE user_id IS NOT NULL
    GROUP BY user_id HAVING count(*) > 1
  ) x;
  IF n > 0 THEN
    RAISE EXCEPTION 'Ada % akun lama yang dicocokkan ke lebih dari satu baris list. Batal.', n;
  END IF;
END $$;

-- ------------------------------------------------------------
-- 1b. Bebaskan no HP / email yang dipakai akun DI LUAR list.
--     Tidak dihapus, cuma diberi awalan supaya tidak bentrok unique.
-- ------------------------------------------------------------
UPDATE benefita."User" u
SET phone = 'lama-' || u.id
WHERE EXISTS (SELECT 1 FROM daftar d WHERE d.phone = u.phone)
  AND u.id NOT IN (SELECT user_id FROM cocok WHERE user_id IS NOT NULL);

UPDATE benefita."User" u
SET email = 'lama-' || u.id || '@placeholder.invalid'
WHERE EXISTS (SELECT 1 FROM daftar d WHERE d.email = u.email)
  AND u.id NOT IN (SELECT user_id FROM cocok WHERE user_id IS NOT NULL);

-- ------------------------------------------------------------
-- 2. Akun yang sudah ada: timpa nama, email, no HP, role, sandi.
--    Baris tidak diganti, jadi pegawaiId dan semua relasi tetap.
-- ------------------------------------------------------------
UPDATE benefita."User" u
SET email = d.email, phone = d.phone, role = d.role, password = d.hash
FROM cocok c
JOIN daftar d ON d.email = c.key_email
WHERE u.id = c.user_id;

UPDATE benefita."Pegawai" p
SET nama = d.nama, "statusAktif" = true
FROM cocok c
JOIN daftar d ON d.email = c.key_email
JOIN benefita."User" u ON u.id = c.user_id
WHERE p.id = u."pegawaiId";

-- ------------------------------------------------------------
-- 3. Belum ada akunnya. Pasangkan dengan pegawai senama yang belum punya
--    User, satu lawan satu (nama kembar seperti "Exel" tidak boleh nyomot
--    pegawai yang sama). Sisanya dibuatkan Pegawai baru.
-- ------------------------------------------------------------
CREATE TEMP TABLE perlu_akun ON COMMIT DROP AS
SELECT d.*,
       row_number() OVER (PARTITION BY lower(btrim(d.nama)) ORDER BY d.email) AS rn,
       NULL::text AS pegawai_id
FROM daftar d
JOIN cocok c ON c.key_email = d.email
WHERE c.user_id IS NULL;

CREATE TEMP TABLE pegawai_bebas ON COMMIT DROP AS
SELECT p.id,
       lower(btrim(regexp_replace(p.nama, '\s+', ' ', 'g'))) AS nama_n,
       row_number() OVER (
         PARTITION BY lower(btrim(regexp_replace(p.nama, '\s+', ' ', 'g')))
         ORDER BY p.id
       ) AS rn
FROM benefita."Pegawai" p
WHERE NOT EXISTS (SELECT 1 FROM benefita."User" u WHERE u."pegawaiId" = p.id);

UPDATE perlu_akun pa
SET pegawai_id = pb.id
FROM pegawai_bebas pb
WHERE pb.nama_n = lower(btrim(pa.nama)) AND pb.rn = pa.rn;

-- Sisanya: id dibuat lebih dulu supaya tiap baris dapat Pegawai sendiri.
UPDATE perlu_akun SET pegawai_id = gen_random_uuid()::text WHERE pegawai_id IS NULL;

INSERT INTO benefita."Pegawai" (id, nama, "statusAktif")
SELECT pa.pegawai_id, pa.nama, true
FROM perlu_akun pa
WHERE NOT EXISTS (SELECT 1 FROM benefita."Pegawai" p WHERE p.id = pa.pegawai_id);

UPDATE benefita."Pegawai" p
SET nama = pa.nama, "statusAktif" = true
FROM perlu_akun pa WHERE p.id = pa.pegawai_id;

INSERT INTO benefita."User" (id, "pegawaiId", email, phone, password, role, "createdAt")
SELECT gen_random_uuid()::text, pa.pegawai_id, pa.email, pa.phone, pa.hash, pa.role, now()
FROM perlu_akun pa;

-- ------------------------------------------------------------
-- 4. Pegawai di luar list dinonaktifkan. Data tetap ada, cuma tidak
--    bisa login dan tidak muncul di dropdown/dashboard.
-- ------------------------------------------------------------
UPDATE benefita."Pegawai" p
SET "statusAktif" = false
WHERE p."statusAktif" = true
  AND NOT EXISTS (
    SELECT 1 FROM benefita."User" u
    JOIN daftar d ON d.email = u.email
    WHERE u."pegawaiId" = p.id
  );

-- ------------------------------------------------------------
-- 5. Verifikasi. Harus: cocok = 27, sandi_ok = 27, aktif = 27, kurang = 0.
-- ------------------------------------------------------------
SELECT
  (SELECT count(*) FROM benefita."User" u JOIN daftar d ON d.email = u.email) AS cocok,
  (SELECT count(*) FROM benefita."User" u JOIN daftar d ON d.email = u.email
     WHERE u.password = d.hash AND u.phone = d.phone AND u.role = d.role) AS sandi_ok,
  (SELECT count(*) FROM benefita."Pegawai" WHERE "statusAktif") AS aktif,
  (SELECT count(*) FROM daftar d
     WHERE NOT EXISTS (SELECT 1 FROM benefita."User" u WHERE u.email = d.email)) AS kurang;

COMMIT;
