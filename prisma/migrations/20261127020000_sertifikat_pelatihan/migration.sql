CREATE TABLE "benefita"."sertifikat_pelatihan" (
  "id" SERIAL PRIMARY KEY,
  "sumberId" INTEGER UNIQUE,
  "noJadwal" TEXT NOT NULL REFERENCES "benefita"."jadwal_training"("noJadwal"),
  "pesertaTrainingId" INTEGER REFERENCES "benefita"."peserta_training"("id"),
  "nama" TEXT NOT NULL,
  "instansi" TEXT,
  "noSertifikat" TEXT,
  "noReg" TEXT,
  "ujian" TEXT,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "sertifikat_pelatihan_noJadwal_idx" ON "benefita"."sertifikat_pelatihan"("noJadwal");
CREATE INDEX "sertifikat_pelatihan_pesertaTrainingId_idx" ON "benefita"."sertifikat_pelatihan"("pesertaTrainingId");
