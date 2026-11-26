ALTER TABLE "benefita"."pengajuan_judul_training"
  ADD COLUMN IF NOT EXISTS "sumberId" INTEGER,
  ADD COLUMN IF NOT EXISTS "sumber" JSONB,
  ADD COLUMN IF NOT EXISTS "jumlahPesertaTeks" TEXT,
  ADD COLUMN IF NOT EXISTS "catatanMA" TEXT,
  ADD COLUMN IF NOT EXISTS "reviewerUserId" TEXT,
  ADD COLUMN IF NOT EXISTS "tanggalKeputusan" TIMESTAMP(3);
CREATE UNIQUE INDEX IF NOT EXISTS "pengajuan_judul_training_sumberId_key"
  ON "benefita"."pengajuan_judul_training"("sumberId");
CREATE INDEX IF NOT EXISTS "pengajuan_judul_training_inputOlehId_tanggalPengajuan_idx"
  ON "benefita"."pengajuan_judul_training"("inputOlehId", "tanggalPengajuan");
-- Pertahankan respons bebas lama sebelum status dipakai sebagai state approval.
UPDATE "benefita"."pengajuan_judul_training"
SET "catatanMA"=COALESCE("catatanMA",NULLIF(BTRIM("responMA"),'')), "responMA"='PENDING'
WHERE "responMA" IS NULL OR "responMA" NOT IN ('PENDING','DISETUJUI','DITOLAK');
