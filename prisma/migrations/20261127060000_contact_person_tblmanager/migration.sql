-- Kolom tambahan untuk menampung data tblmanager yang sebelumnya tidak
-- punya tempat di ContactPersonPerusahaan.
--
-- sumber_id menyimpan tblmanager.mjnid supaya migrasi bisa dijalankan ulang
-- tanpa menggandakan baris.
ALTER TABLE "benefita"."contact_person_perusahaan"
  ADD COLUMN IF NOT EXISTS "sumber_id"     INTEGER,
  ADD COLUMN IF NOT EXISTS "tanggal_catat" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "DIVISI"        VARCHAR(255),
  ADD COLUMN IF NOT EXISTS "PRIORITAS"     VARCHAR(50);

CREATE UNIQUE INDEX IF NOT EXISTS "contact_person_perusahaan_sumber_id_key"
  ON "benefita"."contact_person_perusahaan" ("sumber_id");
