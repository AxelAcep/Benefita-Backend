ALTER TABLE "benefita"."sertifikat_pelatihan"
  ALTER COLUMN "noJadwal" DROP NOT NULL,
  ADD COLUMN "noJadwalLama" TEXT,
  ADD COLUMN "noIndukPerusahaan" VARCHAR(50),
  ADD COLUMN "noIndukPerusahaanLama" TEXT,
  ADD COLUMN "jabatan" TEXT,
  ADD COLUMN "statusKaryawan" TEXT,
  ADD COLUMN "kodePelatihan" TEXT,
  ADD COLUMN "periodePelatihan" TEXT;

ALTER TABLE "benefita"."sertifikat_pelatihan"
  DROP CONSTRAINT "sertifikat_pelatihan_noJadwal_fkey",
  ADD CONSTRAINT "sertifikat_pelatihan_noJadwal_fkey"
  FOREIGN KEY ("noJadwal") REFERENCES "benefita"."jadwal_training"("noJadwal")
  ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "benefita"."sertifikat_pelatihan"
  ADD CONSTRAINT "sertifikat_pelatihan_noIndukPerusahaan_fkey"
  FOREIGN KEY ("noIndukPerusahaan") REFERENCES "benefita"."TabPerusahaan"("0NO_INDUK")
  ON DELETE SET NULL ON UPDATE CASCADE;

CREATE INDEX "sertifikat_pelatihan_noIndukPerusahaan_idx"
ON "benefita"."sertifikat_pelatihan"("noIndukPerusahaan");
