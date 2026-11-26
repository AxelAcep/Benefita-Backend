-- Kolom tambahan supaya tabpos dan tabSurat_Marketing punya tempat.
--
-- sumber_id menyimpan kunci primer tabel asalnya, supaya kedua migrasi
-- bisa dijalankan ulang tanpa menggandakan baris.

-- tabpos tidak punya kolom ACC, sedangkan kolom ini sebelumnya NOT NULL.
ALTER TABLE "benefita"."tabposperusahaan"
  ALTER COLUMN "ACC" DROP NOT NULL,
  ADD COLUMN IF NOT EXISTS "sumber_id"     INTEGER,
  ADD COLUMN IF NOT EXISTS "posisi"        TEXT,
  ADD COLUMN IF NOT EXISTS "tanggal_kirim" TIMESTAMP(3);

CREATE UNIQUE INDEX IF NOT EXISTS "tabposperusahaan_sumber_id_key"
  ON "benefita"."tabposperusahaan" ("sumber_id");

ALTER TABLE "benefita"."penawaran"
  ADD COLUMN IF NOT EXISTS "sumber_id"  INTEGER,
  ADD COLUMN IF NOT EXISTS "no_surat"   TEXT,
  ADD COLUMN IF NOT EXISTS "keterangan" TEXT,
  ADD COLUMN IF NOT EXISTS "tujuan"     TEXT,
  ADD COLUMN IF NOT EXISTS "pengirim"   TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS "penawaran_sumber_id_key"
  ON "benefita"."penawaran" ("sumber_id");
