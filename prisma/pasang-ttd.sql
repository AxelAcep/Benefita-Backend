-- ============================================================
-- Pasang tanda tangan 13 pegawai ke Pegawai.ttdUrl.
-- Jalankan SETELAH benerin-akun.sql (Nanang termasuk akun yang baru dibuat).
-- File PNG harus sudah ada di uploads/pegawai/ relatif terhadap folder
-- tempat backend dijalankan; muatTtd() membacanya lewat path itu.
--
-- Jalankan: psql -U <user> -d <db> -f pasang-ttd.sql
-- ============================================================

BEGIN;

CREATE TEMP TABLE ttd (email text PRIMARY KEY, path text NOT NULL) ON COMMIT DROP;

INSERT INTO ttd (email, path) VALUES
  ('arief@benefita.com',    'uploads/pegawai/ttd-arief.png'),
  ('arista@benefita.com',   'uploads/pegawai/ttd-arista.png'),
  ('calvin@benefita.com',   'uploads/pegawai/ttd-calvin.png'),
  ('eni@benefita.com',      'uploads/pegawai/ttd-eni.png'),
  ('gempita@benefita.com',  'uploads/pegawai/ttd-gempita.png'),
  ('milda@benefita.com',    'uploads/pegawai/ttd-milda.png'),
  ('mulyadia@benefita.com', 'uploads/pegawai/ttd-mulyadi.png'),
  ('nanang@benefita.com',   'uploads/pegawai/ttd-nanang.png'),
  ('nurfaza@benefita.com',  'uploads/pegawai/ttd-nurfaza.png'),
  ('dian@benefita.com',     'uploads/pegawai/ttd-radian.png'),
  ('rifqi@benefita.com',    'uploads/pegawai/ttd-rifqi.png'),
  ('sylva@benefita.com',    'uploads/pegawai/ttd-sylva.png'),
  ('wulan@benefita.com',    'uploads/pegawai/ttd-wulan.png');

UPDATE benefita."Pegawai" p
SET "ttdUrl" = t.path
FROM ttd t
JOIN benefita."User" u ON u.email = t.email
WHERE p.id = u."pegawaiId";

-- Verifikasi. terpasang harus 13, tidak_ketemu harus 0.
SELECT
  (SELECT count(*) FROM benefita."Pegawai" p JOIN benefita."User" u ON u."pegawaiId" = p.id
     JOIN ttd t ON t.email = u.email WHERE p."ttdUrl" = t.path) AS terpasang,
  (SELECT count(*) FROM ttd t
     WHERE NOT EXISTS (SELECT 1 FROM benefita."User" u WHERE u.email = t.email)) AS tidak_ketemu;

COMMIT;
