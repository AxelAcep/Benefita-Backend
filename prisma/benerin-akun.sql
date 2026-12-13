-- ============================================================
-- Samakan akun dengan list karyawan: nama, email, no HP, role, sandi.
-- Dibuat dari isi DB server apa adanya, bukan tebakan.
--
-- Yang dilakukan:
--   1. Hapus akun Exel lama (user_aac0c443@placeholder.com). Baris Pegawai-nya
--      TIDAK dihapus, cuma dinonaktifkan, supaya FK penawaran/cuti tidak putus.
--   2. Razif: email placeholder server diganti jadi yang di list.
--   3. No HP di list yang dipegang akun luar list dilepas jadi 'lama-<id>'.
--   4. Akun yang ada: nama, email, no HP, role, sandi ditimpa ikut list.
--   5. Akun yang belum ada dibuat (Axel, Exel kedua, Ghifari, Nanang).
--   6. Pegawai di luar list dinonaktifkan.
--
-- "Eni" (081223424) tidak dibuat: emailnya eni@benefita.com sama persis
-- dengan "Eni Endri Yeni" dan kolom email UNIQUE. Dipakai Eni Endri Yeni.
--
-- Hash bcrypt cost 10. Jalankan: psql -U <user> -d <db> -f benerin-akun.sql
-- ============================================================

BEGIN;

CREATE TEMP TABLE daftar (
  no    int  PRIMARY KEY,
  nama  text NOT NULL,
  email text UNIQUE NOT NULL,
  phone text UNIQUE NOT NULL,
  role  text NOT NULL,
  hash  text NOT NULL
) ON COMMIT DROP;

INSERT INTO daftar (no, nama, email, phone, role, hash) VALUES
  (1, 'Ahmad Arief D.', 'arief@benefita.com', '085220928595', 'ADMIN', '$2b$10$nwx3BCGj2USQ3fzyu8rZcOdvdLK67yux/8fPdeHOBoSlmlN65sUoi'),
  (2, 'Axel Sebayang', 'axelsebayang456@gmail.com', '081398125030', 'SUPER_ADMIN', '$2b$10$Whdjh/UzI0hRcxQYGBj87eivb/qVzaV51SpT3PwQr7eZ5k5hFIZpq'),
  (3, 'Calvin Vadhya Fajar', 'calvin@benefita.com', '081111088804', 'MARKETING_STAFF', '$2b$10$Oy0jhnmYJHJawkJbfAkeq.X27tl0GazUs/QnoELFonK5G3HjpTzqe'),
  (4, 'Endang', 'nanang_s@benefita.com', '081113803604', 'TEKNIS', '$2b$10$Y4njTBKfvhI.Bve7yczLoeikF3zlS1zwY8vBROd.0rzheBBGR6i6G'),
  (5, 'Eni Endri Yeni', 'eni@benefita.com', '081310138048', 'MARKETING_STAFF', '$2b$10$LaJdoi.sa9CeInN8gbQIZOcMfuFdBHBjaWGwSKip9cbYFac.7SuJ6'),
  (6, 'Exel', 'user_cec72e1b@placeholder.com', '088185859453', 'ADMIN', '$2b$10$/rUv0fewRaRfI/dEyFF.ZeiWTahxyIoLu33HjC8lQXihpG0qCUxbW'),
  (7, 'Exel', 'user_5e654c81@placeholder.com', '087888653552', 'ADMIN', '$2b$10$s1Cmi5nl70D2.Wc4Ip7wuuwIj28kYllC8muF0k8DO/UTtP2Ayxo/S'),
  (8, 'Gempita Erlintiana', 'gempita@benefita.com', '081111156647', 'MARKETING_STAFF', '$2b$10$jtKSckwFE2bSMVsh5O7lX.kWVJu8CZyMZoDLO3/MPjEYd8Marz6vK'),
  (9, 'Ghifari', 'ghifari@gmail.com', '08932842213', 'TEKNIS', '$2b$10$CKolMHtOXOXFexwzv7wv2.57iC/UL91ojmCP7/v8OA2nJL0y5z/Im'),
  (10, 'Habibie', 'habibiemusy@benefita.com', '082112597455', 'SUPER_ADMIN', '$2b$10$S5F1jLK2W64Zpxf4tYXcze/lRu58xU/JIj2FiZE01JDtETcuekjg2'),
  (11, 'Herlina Susilowati', 'herlina.s@benefita.com', '08172316351', 'TEKNIS', '$2b$10$vm0hKHShVBE/jleQBLsBMOHSqDkrmhIX4GXrvb9HHxIBjJ3vdkn2y'),
  (12, 'Jeane Geraldine', 'jeane@benefita.com', '081111156867', 'MARKETING_STAFF', '$2b$10$mhqs8qIkHXd67JykAYEa2u0TvbCZv2kzcukEs29MYbx1Ax9nSIr/W'),
  (13, 'Milda Ayu El Rahmah', 'milda@benefita.com', '08131983524', 'MARKETING_STAFF', '$2b$10$qHQzI6i9D3oTj4XOstpfu.Dg9fXD2Q.yagZsf05rkIG2HNtdDbYXK'),
  (14, 'Moch Rifqy Nurfaza', 'nurfaza@benefita.com', '081111088044', 'MARKETING_STAFF', '$2b$10$jW5vycdZYrFn.LHKnOlEceWQoIrp0t/jG6.pAmfYnkbFl1FPXR0dO'),
  (15, 'Muhammad Ghifari', 'ghifari@benefita.com', '081292493882', 'TEKNIS', '$2b$10$sntfd5T5ZwOmrZVjJDdmIO2Iv2VTNjhzzX9dw.GRM2feuxzEXNV2q'),
  (16, 'Muhammad Rifqi Pambudi', 'rifqi@benefita.com', '081112004692', 'MARKETING_STAFF', '$2b$10$zruXUMMmA1LEKXAX12rbV.Z.geX51DQ6sGWhpwVknN4FOAaTZqM/W'),
  (17, 'Muhammad Salman Musy', 'salmanmusy@benefita.com', '089501740248', 'ADMIN', '$2b$10$0nH2hCw83Q0XRnHdbVgeMOzAxqEQTFm2DYhEsNOap5wIIxc4PuAwu'),
  (18, 'Mulyadi Afmar', 'mulyadia@benefita.com', '081219734045', 'SUPER_ADMIN', '$2b$10$NwTGBv5Ng1BE4n12l4cOR.o1iT399vGUGS5dkfbfu8.i1CemMGngm'),
  (19, 'Nanang', 'nanang@benefita.com', '082311834322', 'SUPER_ADMIN', '$2b$10$z4Bkgk856NAvGPYPdjm1aeMt5ChsIPRqDRcYOKpYnYLvbJ/iIHp4G'),
  (20, 'Nofliyani', 'nofliyani@benefita.com', '08119153152', 'TEKNIS', '$2b$10$kIHHt2luwgmH60PgrYuCEOaROXx0fqMzvZUuLBOXAGip2EOz/tadu'),
  (21, 'Nuriyah Wulandari', 'wulan@benefita.com', '081112004683', 'MARKETING_STAFF', '$2b$10$NQh1QG2wm9e4sFE/rTOpTu4frm1E..FoZDAXjUU4FBxD34B8pjwvG'),
  (22, 'Nurul Fadila Arista', 'arista@benefita.com', '081111060044', 'MARKETING_STAFF', '$2b$10$6OtCNq.CQkbxXieSpIrQvO.C6Gg4cwYRVAvj5lzswcYKI0nD8nFYa'),
  (23, 'Radian', 'dian@benefita.com', '082213079278', 'FINANCE', '$2b$10$5WtgB3a6yMKb8NAXRZTSeOE.63pub9rlPAiYMnXUqJhiBlctz/JMy'),
  (24, 'Razif', 'user_c26c1227@placeholder.com', '081999744442', 'MARKETING_STAFF', '$2b$10$j4k07xiuRhILXPXl1NPOh.N8qYNbdTU2AaHa3Xa8vJr/o2Ehk0NlK'),
  (25, 'Siti Nazirah', 'zirah@benefita.com', '081286133873', 'ADMIN', '$2b$10$btwKosOrfWFUZcu6v1NlG.UA7H0k/ijzTZrQqnv5LlVb4Ipxj8QEG'),
  (26, 'Sylvania Permata Sari', 'sylva@benefita.com', '081213311160', 'MARKETING_STAFF', '$2b$10$lpj9A.OFlfefDFuK8bYJyeGBiWZodRkO10SdmKdG1YQBwCmVKIKXi'),
  (27, 'Syukraini', 'syukraini@benefita.com', '08128021477', 'SUPER_ADMIN', '$2b$10$amhHIANKqzgW8q59fM6WZOdaBvWn1hEfmean.YK0afUGM5raMG94m');

-- Role di list harus ada di tabel role (User.role punya FK ke role.kode).
DO $$
DECLARE hilang text;
BEGIN
  SELECT string_agg(DISTINCT d.role, ', ') INTO hilang
  FROM daftar d WHERE NOT EXISTS (SELECT 1 FROM benefita.role r WHERE r.kode = d.role);
  IF hilang IS NOT NULL THEN RAISE EXCEPTION 'Role belum ada di tabel role: %', hilang; END IF;
END $$;

-- ------------------------------------------------------------
-- 1. Hapus akun Exel lama. Pegawai-nya dibiarkan, cuma dinonaktifkan.
-- ------------------------------------------------------------
CREATE TEMP TABLE exel_lama ON COMMIT DROP AS
SELECT id, "pegawaiId" FROM benefita."User" WHERE email = 'user_aac0c443@placeholder.com';

DELETE FROM benefita."DeviceTrusted" WHERE "userId" IN (SELECT id FROM exel_lama);
DELETE FROM benefita."OtpCode"       WHERE "userId" IN (SELECT id FROM exel_lama);
DELETE FROM benefita."RefreshToken"  WHERE "userId" IN (SELECT id FROM exel_lama);
DELETE FROM benefita."User"          WHERE id      IN (SELECT id FROM exel_lama);

UPDATE benefita."Pegawai" SET "statusAktif" = false
WHERE id IN (SELECT "pegawaiId" FROM exel_lama);

-- ------------------------------------------------------------
-- 2. Razif: email server diganti jadi yang di list.
-- ------------------------------------------------------------
UPDATE benefita."User" SET email = 'user_c26c1227@placeholder.com'
WHERE email = 'user_3bf69604@placeholder.com'
  AND NOT EXISTS (SELECT 1 FROM benefita."User" x WHERE x.email = 'user_c26c1227@placeholder.com');

-- ------------------------------------------------------------
-- 3. Cocokkan baris lama: email dulu, kalau tidak ada baru no HP.
-- ------------------------------------------------------------
CREATE TEMP TABLE cocok ON COMMIT DROP AS
SELECT d.no, COALESCE(ue.id, up.id) AS user_id
FROM daftar d
LEFT JOIN benefita."User" ue ON ue.email = d.email
LEFT JOIN benefita."User" up ON up.phone = d.phone;

DO $$
DECLARE n int;
BEGIN
  SELECT count(*) INTO n FROM (
    SELECT user_id FROM cocok WHERE user_id IS NOT NULL GROUP BY user_id HAVING count(*) > 1
  ) x;
  IF n > 0 THEN RAISE EXCEPTION 'Ada % akun lama diklaim lebih dari satu baris list. Batal.', n; END IF;
END $$;

-- Lepas no HP dan email milik akun DI LUAR list yang bentrok. Akun tidak dihapus.
UPDATE benefita."User" u SET phone = 'lama-' || u.id
WHERE EXISTS (SELECT 1 FROM daftar d WHERE d.phone = u.phone)
  AND u.id NOT IN (SELECT user_id FROM cocok WHERE user_id IS NOT NULL);

UPDATE benefita."User" u SET email = 'lama-' || u.id || '@placeholder.invalid'
WHERE EXISTS (SELECT 1 FROM daftar d WHERE d.email = u.email)
  AND u.id NOT IN (SELECT user_id FROM cocok WHERE user_id IS NOT NULL);

-- ------------------------------------------------------------
-- 4. Akun yang sudah ada: timpa ikut list. Baris tidak diganti,
--    jadi pegawaiId dan semua relasi tetap utuh.
-- ------------------------------------------------------------
UPDATE benefita."User" u
SET email = d.email, phone = d.phone, role = d.role, password = d.hash
FROM cocok c JOIN daftar d ON d.no = c.no
WHERE u.id = c.user_id;

UPDATE benefita."Pegawai" p
SET nama = d.nama, "statusAktif" = true
FROM cocok c JOIN daftar d ON d.no = c.no
JOIN benefita."User" u ON u.id = c.user_id
WHERE p.id = u."pegawaiId";

-- ------------------------------------------------------------
-- 5. Belum ada akunnya. Pakai pegawai senama yang belum punya User,
--    satu lawan satu. Sisanya dibuatkan Pegawai baru.
-- ------------------------------------------------------------
CREATE TEMP TABLE perlu_akun ON COMMIT DROP AS
SELECT d.*, row_number() OVER (PARTITION BY lower(btrim(d.nama)) ORDER BY d.no) AS rn,
       NULL::text AS pegawai_id
FROM daftar d JOIN cocok c ON c.no = d.no
WHERE c.user_id IS NULL;

CREATE TEMP TABLE pegawai_bebas ON COMMIT DROP AS
SELECT p.id,
       lower(btrim(regexp_replace(p.nama, '\s+', ' ', 'g'))) AS nama_n,
       row_number() OVER (
         PARTITION BY lower(btrim(regexp_replace(p.nama, '\s+', ' ', 'g'))) ORDER BY p.id
       ) AS rn
FROM benefita."Pegawai" p
WHERE NOT EXISTS (SELECT 1 FROM benefita."User" u WHERE u."pegawaiId" = p.id);

UPDATE perlu_akun pa SET pegawai_id = pb.id
FROM pegawai_bebas pb
WHERE pb.nama_n = lower(btrim(pa.nama)) AND pb.rn = pa.rn;

-- Sisanya dapat id sendiri lebih dulu, supaya tidak ada dua baris berbagi Pegawai.
UPDATE perlu_akun SET pegawai_id = gen_random_uuid()::text WHERE pegawai_id IS NULL;

INSERT INTO benefita."Pegawai" (id, nama, "statusAktif")
SELECT pa.pegawai_id, pa.nama, true FROM perlu_akun pa
WHERE NOT EXISTS (SELECT 1 FROM benefita."Pegawai" p WHERE p.id = pa.pegawai_id);

UPDATE benefita."Pegawai" p SET nama = pa.nama, "statusAktif" = true
FROM perlu_akun pa WHERE p.id = pa.pegawai_id;

INSERT INTO benefita."User" (id, "pegawaiId", email, phone, password, role, "createdAt")
SELECT gen_random_uuid()::text, pa.pegawai_id, pa.email, pa.phone, pa.hash, pa.role, now()
FROM perlu_akun pa;

-- ------------------------------------------------------------
-- 6. Pegawai di luar list dinonaktifkan. Tidak ada yang dihapus.
-- ------------------------------------------------------------
UPDATE benefita."Pegawai" p SET "statusAktif" = false
WHERE p."statusAktif" = true
  AND NOT EXISTS (
    SELECT 1 FROM benefita."User" u JOIN daftar d ON d.email = u.email
    WHERE u."pegawaiId" = p.id
  );

-- ------------------------------------------------------------
-- 7. Verifikasi. Harus: cocok=27 sama_persis=27 aktif=27 kurang=0
-- ------------------------------------------------------------
SELECT
  (SELECT count(*) FROM benefita."User" u JOIN daftar d ON d.email = u.email) AS cocok,
  (SELECT count(*) FROM benefita."User" u
     JOIN daftar d ON d.email = u.email
     JOIN benefita."Pegawai" p ON p.id = u."pegawaiId"
   WHERE u.password = d.hash AND u.phone = d.phone AND u.role = d.role
     AND p.nama = d.nama AND p."statusAktif") AS sama_persis,
  (SELECT count(*) FROM benefita."Pegawai" WHERE "statusAktif") AS aktif,
  (SELECT count(*) FROM daftar d
     WHERE NOT EXISTS (SELECT 1 FROM benefita."User" u WHERE u.email = d.email)) AS kurang;

COMMIT;
