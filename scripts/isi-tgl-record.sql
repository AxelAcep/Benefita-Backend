-- Isi TabPerusahaan.tglRecord<Bidang> dari kejadian di sistem baru sejak
-- 11 Desember 2026. Versi SQL dari scripts/isi-tgl-record.js, untuk server
-- yang tidak boleh menjalankan proses Node tambahan. Dihitung langsung di
-- database yang menjalankannya. Idempoten: kolom hanya ditimpa bila
-- kejadiannya lebih baru.
--
-- Jalankan SETELAH backend baru ter-deploy. Satu transaksi; bagian akhir
-- mencetak jumlah baris yang berubah. Ganti COMMIT dengan ROLLBACK untuk
-- melihat hasilnya tanpa menyimpan.

BEGIN;

-- Cadangan isi lama, sekali saja.
CREATE TABLE IF NOT EXISTS benefita.bak_tgl_record_20261218 AS
SELECT "0NO_INDUK", "tglRecordEnv", "tglRecordCsr", "tglRecordTsm", "tglRecordEpm"
FROM benefita."TabPerusahaan";

CREATE TEMP TABLE isi_record ON COMMIT DROP AS
WITH
dari AS (SELECT TIMESTAMP '2026-12-10 17:00:00' AS t),            -- 11 Des 00.00 WIB, dalam UTC
pemegang AS (
  SELECT "perusahaanId" AS pid, "pegawaiId" AS gid, "jenisAkses" AS bidang
  FROM benefita."HakAksesKaryawan" WHERE urutan = 0 AND "pegawaiId" IS NOT NULL
),
kejadian AS (
  -- Daily: bidang kategorinya ...
  SELECT d."PERUSAHAAN_ID" AS pid, UPPER(BTRIM(d."KATEGORI")) AS bidang, d.created_at AS waktu, d."PEGAWAI_ID" AS gid, NULL::text AS nama
  FROM benefita.daily_activity d, dari WHERE d.created_at >= dari.t AND d."PEGAWAI_ID" IS NOT NULL
  UNION ALL
  -- ... ditambah bidang yang dipegang penulisnya.
  SELECT d."PERUSAHAAN_ID", h.bidang, d.created_at, d."PEGAWAI_ID", NULL
  FROM benefita.daily_activity d JOIN pemegang h ON h.pid = d."PERUSAHAAN_ID" AND h.gid = d."PEGAWAI_ID", dari
  WHERE d.created_at >= dari.t
  UNION ALL
  -- Mulai memegang bidang.
  SELECT h."perusahaanId", h."jenisAkses", h."tanggalDibuat", h."pegawaiId", NULL
  FROM benefita."HakAksesKaryawan" h, dari WHERE h."tanggalDibuat" >= dari.t AND h."pegawaiId" IS NOT NULL
  UNION ALL
  -- Ubah data perusahaan: bidang yang dipegang pengubahnya.
  SELECT l.perusahaan_id, h.bidang, l.tanggal, g.id, l.diubah_oleh
  FROM benefita.log_perubahan_perusahaan l
  JOIN benefita."Pegawai" g ON g.nama = l.diubah_oleh
  JOIN pemegang h ON h.pid = l.perusahaan_id AND h.gid = g.id, dari
  WHERE l.tanggal >= dari.t AND l.field NOT LIKE 'AKSES\_%'
  UNION ALL
  -- Input perusahaan: keempat bidang.
  SELECT p."0NO_INDUK", b.bidang, p."dateInput", NULL, p.inputter
  FROM benefita."TabPerusahaan" p CROSS JOIN (VALUES ('ENV'), ('CSR'), ('TSM'), ('EPM')) b(bidang), dari
  WHERE p."dateInput" >= dari.t
),
terbaru AS (
  -- Tanggal di masa depan (salah ketik) diabaikan.
  SELECT DISTINCT ON (pid, bidang) pid, bidang, waktu, gid, nama
  FROM kejadian WHERE bidang IN ('ENV', 'CSR', 'TSM', 'EPM') AND waktu <= NOW() AT TIME ZONE 'UTC'
  ORDER BY pid, bidang, waktu DESC
)
SELECT t.pid, t.bidang,
  -- "YYMMDD-PREFIX": prefix = Pegawai.userData; kosong/ALL/... jatuh ke kata pertama nama.
  LEFT(
    TO_CHAR(t.waktu AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Jakarta', 'YYMMDD') || COALESCE('-' || NULLIF(
      CASE WHEN UPPER(BTRIM(g."userData")) ~ '^[A-Z]{2,3}$' AND UPPER(BTRIM(g."userData")) <> 'ALL'
           THEN UPPER(BTRIM(g."userData"))
           ELSE UPPER(SPLIT_PART(BTRIM(COALESCE(g.nama, t.nama, '')), ' ', 1)) END, ''), ''),
    20) AS isi
FROM terbaru t
LEFT JOIN benefita."Pegawai" g ON g.id = COALESCE(t.gid, (SELECT id FROM benefita."Pegawai" WHERE nama = t.nama LIMIT 1));

-- Tulis hanya bila isi lama bukan tanggal, atau tanggalnya lebih lama.
UPDATE benefita."TabPerusahaan" p SET "tglRecordEnv" = i.isi
FROM isi_record i
WHERE i.pid = p."0NO_INDUK" AND i.bidang = 'ENV'
  AND NOT COALESCE(p."tglRecordEnv" ~ '^[0-9]{2}(0[1-9]|1[0-2])(0[1-9]|[12][0-9]|3[01])'
                   AND LEFT(p."tglRecordEnv", 6) >= LEFT(i.isi, 6), FALSE);
UPDATE benefita."TabPerusahaan" p SET "tglRecordCsr" = i.isi
FROM isi_record i
WHERE i.pid = p."0NO_INDUK" AND i.bidang = 'CSR'
  AND NOT COALESCE(p."tglRecordCsr" ~ '^[0-9]{2}(0[1-9]|1[0-2])(0[1-9]|[12][0-9]|3[01])'
                   AND LEFT(p."tglRecordCsr", 6) >= LEFT(i.isi, 6), FALSE);
UPDATE benefita."TabPerusahaan" p SET "tglRecordTsm" = i.isi
FROM isi_record i
WHERE i.pid = p."0NO_INDUK" AND i.bidang = 'TSM'
  AND NOT COALESCE(p."tglRecordTsm" ~ '^[0-9]{2}(0[1-9]|1[0-2])(0[1-9]|[12][0-9]|3[01])'
                   AND LEFT(p."tglRecordTsm", 6) >= LEFT(i.isi, 6), FALSE);
UPDATE benefita."TabPerusahaan" p SET "tglRecordEpm" = i.isi
FROM isi_record i
WHERE i.pid = p."0NO_INDUK" AND i.bidang = 'EPM'
  AND NOT COALESCE(p."tglRecordEpm" ~ '^[0-9]{2}(0[1-9]|1[0-2])(0[1-9]|[12][0-9]|3[01])'
                   AND LEFT(p."tglRecordEpm", 6) >= LEFT(i.isi, 6), FALSE);

COMMIT;
