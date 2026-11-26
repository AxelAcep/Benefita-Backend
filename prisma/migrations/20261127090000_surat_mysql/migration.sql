ALTER TABLE "benefita"."permintaan_nomor_surat"
  ADD COLUMN IF NOT EXISTS "nomorUnik" VARCHAR(100),
  ADD COLUMN IF NOT EXISTS "sumberKey" TEXT,
  ADD COLUMN IF NOT EXISTS "sumber" JSONB,
  ADD COLUMN IF NOT EXISTS "pengirimNama" TEXT,
  ADD COLUMN IF NOT EXISTS "deletedAt" TIMESTAMP(3),
  ALTER COLUMN "pengirim_id" DROP NOT NULL;
UPDATE "benefita"."permintaan_nomor_surat" SET "nomorUnik"="noSurat" WHERE "nomorUnik" IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS "permintaan_nomor_surat_nomorUnik_key" ON "benefita"."permintaan_nomor_surat"("nomorUnik");
CREATE UNIQUE INDEX IF NOT EXISTS "permintaan_nomor_surat_sumberKey_key" ON "benefita"."permintaan_nomor_surat"("sumberKey");
DROP INDEX IF EXISTS "benefita"."permintaan_nomor_surat_noSurat_key";
DROP INDEX IF EXISTS "benefita"."permintaan_nomor_surat_tujuan_no_induk_pengirim_id_tanggal__key";
CREATE INDEX IF NOT EXISTS "permintaan_nomor_surat_noSurat_idx" ON "benefita"."permintaan_nomor_surat"("noSurat");
CREATE INDEX IF NOT EXISTS "permintaan_nomor_surat_tipe_tanggal_kirim_idx" ON "benefita"."permintaan_nomor_surat"("tipe", "tanggal_kirim");
