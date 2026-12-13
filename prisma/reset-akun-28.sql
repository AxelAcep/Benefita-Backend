-- ============================================================
-- Set password 27 akun karyawan + nonaktifkan pegawai di luar daftar.
--
-- TIDAK menghapus atau membuat ulang baris User/Pegawai: hanya UPDATE,
-- jadi pegawaiId dan seluruh relasi (penawaran, cuti, jurnal) tetap utuh.
--
-- Catatan daftar:
--   - "Eni" (081223424) tidak dibuat: emailnya eni@benefita.com sama dengan
--     "Eni Endri Yeni", dan kolom email UNIQUE. Dipakai baris yang sudah
--     ada datanya, yaitu Eni Endri Yeni (081310138048).
--   - 27 email sisanya sudah ada di DB; password-nya ditimpa.
--
-- Hash bcrypt cost 10, sama dengan pegawai.controller.js.
--
-- Jalankan:
--   psql -U <user> -d <db> -f prisma/reset-akun-28.sql
-- ============================================================

BEGIN;

CREATE TEMP TABLE akun_baru (email text PRIMARY KEY, hash text NOT NULL) ON COMMIT DROP;

INSERT INTO akun_baru (email, hash) VALUES
  ('arief@benefita.com', '$2b$10$NJNzX4o45.kzpdpEW5LS2.UWt2Bg8lSTX.lxdHuDElHjSc3rBhZZe'),
  ('axelsebayang456@gmail.com', '$2b$10$WjttbBWGjKfAWZZnpcO0G.7MqAaBLWntj0r/7Le92rEYrdH7VDage'),
  ('calvin@benefita.com', '$2b$10$LDJa90xP4N5VJebNSlkrfu/NzjTUBn1E2IGLaDUWLXv/AyKnyjzSu'),
  ('nanang_s@benefita.com', '$2b$10$reUWv1wNMxsiZCg7.3GEWO3qFmi7GeHo5S/jtGCYkAeE6V4mhpuHa'),
  ('eni@benefita.com', '$2b$10$CMTPrBNlnkoqpDW0/x5hZe42fwy1ZT7N1bSXSpWV0W/GZJt7kYsHi'),
  ('user_cec72e1b@placeholder.com', '$2b$10$KjM4zXa1G/A/mNnUnNqu5uc0w4I/C3ZM5p3qJPsd.SW6dbCRmG0qS'),
  ('user_5e654c81@placeholder.com', '$2b$10$Gs5.7CdWSChJAT9iaXw9ieRlYwGKbV2QGYuYtkK9z.0t07mfsmhlC'),
  ('gempita@benefita.com', '$2b$10$ASUpDG3aoNVqyFEbzZGLv.odHA4cyfj9nvbPVplgpvjS/79fkXxLm'),
  ('ghifari@gmail.com', '$2b$10$E0YNBX.qhMBPH5XjGbRvDOLCMhAYV5c0O1pH0CaNSx5reZiaVGhYK'),
  ('habibiemusy@benefita.com', '$2b$10$xjZ2GmSCDeoG70b2JEVjL.7D2uAqTxN0z1FVAOtvAtwVs1exw2idC'),
  ('herlina.s@benefita.com', '$2b$10$lfnSlafnK1gMuDNxOYgEweq/wWM8WnWcvccPn5KbjZxfWUimMefCm'),
  ('jeane@benefita.com', '$2b$10$pnma8ftTpKhsrbOf76t51.1rMy6o5I7jkWociz6KNMxYiEUjcoLMy'),
  ('milda@benefita.com', '$2b$10$1rz4nkkUX4NTRsNlvjPTnOTVNwwRcjPZzqRbqyR5QEccPN8XrbfLS'),
  ('nurfaza@benefita.com', '$2b$10$2qmUalFpZiuh90DIvVFtH.YYOCFguJow/31EwlS0gIynwi.INzFe6'),
  ('ghifari@benefita.com', '$2b$10$dnFsTIVR3vHS7ihP7QhDd.DE7MPA3siBqzfZSoIpqz6VCMEAxEd8q'),
  ('rifqi@benefita.com', '$2b$10$xK7c8a7giBnxAgTyb2LKme1FpmDNXC4OkF6izapka4xwlogTKXrta'),
  ('salmanmusy@benefita.com', '$2b$10$YrqdDD5ArIr4lWyfEm133O.110FwIm4zprGB8HnhDc15vF2CzfDFS'),
  ('mulyadia@benefita.com', '$2b$10$Lie56YD0y4NJzgxTUp/CseAr7PjkwLJIGS0DyYlgitXZrsKsJKLvu'),
  ('nanang@benefita.com', '$2b$10$rNTZ0pMdB76XIFCVGsmEPeenTtoeQs8SnW3DJ97ob9Fuhat1CK32K'),
  ('nofliyani@benefita.com', '$2b$10$SQ1lFQe1cCTb8optjp0jHOm9qgAtKqMUnMseaTmksX/zah5494AgK'),
  ('wulan@benefita.com', '$2b$10$fKm41yiNxQkcbgwxTDeQ6e69lVegjKw/mZvvm9STPwqE6TGBCjuaG'),
  ('arista@benefita.com', '$2b$10$CJRHcv7bYzv4WTLj8E6pBOnlysPpzIyAWD5m3r4SC.8wdaRblaFa6'),
  ('dian@benefita.com', '$2b$10$CSfjAKog7KeDQTvKZUd8hORTgpvJ52zVh9gW9a4oz9UzumD1GuRgG'),
  ('user_c26c1227@placeholder.com', '$2b$10$1ZZq668lfYbi5gHjAADRyew0jY2bCAiWIrgPr5FNBUXENiFHaCYXe'),
  ('zirah@benefita.com', '$2b$10$VgAe7.wywwjOD4stFZy0ceW8FnDvVhEwgFmZywldxRmE.3AhErkqy'),
  ('sylva@benefita.com', '$2b$10$ldDgMmtIiyebgF.H7ITnhOjleU.PWabEK1/Cl20v9YkNhMo.4OTvC'),
  ('syukraini@benefita.com', '$2b$10$NW1Qzr6zIvpPuQKcRWNtIukqJ72QGcXSA9B.fN4e7Byr7v72leVpO');

-- 1. Timpa password. Match lewat email, baris tidak diganti.
UPDATE benefita."User" u
SET password = a.hash
FROM akun_baru a
WHERE u.email = a.email;

-- 2. Pastikan 27 pegawai itu aktif (login menolak statusAktif = false).
UPDATE benefita."Pegawai" p
SET "statusAktif" = true
FROM benefita."User" u
JOIN akun_baru a ON a.email = u.email
WHERE p.id = u."pegawaiId" AND p."statusAktif" IS DISTINCT FROM true;

-- 3. Nonaktifkan semua pegawai lain. Data tetap ada, cuma tidak bisa login
--    dan tidak muncul di dropdown/dashboard.
UPDATE benefita."Pegawai" p
SET "statusAktif" = false
WHERE p."statusAktif" = true
  AND NOT EXISTS (
    SELECT 1 FROM benefita."User" u
    JOIN akun_baru a ON a.email = u.email
    WHERE u."pegawaiId" = p.id
  );

-- 4. Verifikasi. Harus: cocok = 27, aktif = 27, yatim = 0.
SELECT
  (SELECT count(*) FROM benefita."User" u JOIN akun_baru a ON a.email = u.email) AS cocok,
  (SELECT count(*) FROM benefita."Pegawai" WHERE "statusAktif") AS aktif,
  (SELECT count(*) FROM akun_baru a
     WHERE NOT EXISTS (SELECT 1 FROM benefita."User" u WHERE u.email = a.email)) AS yatim;

COMMIT;
