ALTER TABLE "benefita"."konfirmasi"
  ADD COLUMN IF NOT EXISTS "lokasiTraining" TEXT,
  ADD COLUMN IF NOT EXISTS "alamatLokasi" TEXT,
  ADD COLUMN IF NOT EXISTS "kotaTraining" TEXT,
  ADD COLUMN IF NOT EXISTS "nomorUnik" TEXT,
  ADD COLUMN IF NOT EXISTS "sumberId" INTEGER,
  ADD COLUMN IF NOT EXISTS "sumber" JSONB;

-- Nomor lama bisa berulang. Nomor yang dibuat aplikasi tetap unik.
UPDATE "benefita"."konfirmasi" SET "nomorUnik" = "noKonfirmasi"
WHERE "nomorUnik" IS NULL AND "sumberId" IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS "konfirmasi_nomorUnik_key" ON "benefita"."konfirmasi"("nomorUnik");
CREATE UNIQUE INDEX IF NOT EXISTS "konfirmasi_sumberId_key" ON "benefita"."konfirmasi"("sumberId");
DROP INDEX IF EXISTS "benefita"."konfirmasi_noKonfirmasi_key";
ALTER TABLE "benefita"."konfirmasi" ALTER COLUMN "dibuatOlehId" DROP NOT NULL;
