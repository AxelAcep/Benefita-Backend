CREATE TABLE "benefita"."dokumen_pembayaran" (
  id SERIAL PRIMARY KEY, "pesertaTrainingId" INTEGER NOT NULL,
  jenis TEXT NOT NULL, nomor TEXT NOT NULL, "nomorUnik" TEXT,
  tanggal DATE NOT NULL, data JSONB NOT NULL, versi INTEGER NOT NULL DEFAULT 1,
  "dibuatOlehId" TEXT NOT NULL, "diubahOlehId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "dokumen_pembayaran_pesertaTrainingId_fkey" FOREIGN KEY ("pesertaTrainingId")
    REFERENCES "benefita"."peserta_training"(id) ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "dokumen_pembayaran_nomorUnik_key" ON "benefita"."dokumen_pembayaran"("nomorUnik");
CREATE UNIQUE INDEX "dokumen_pembayaran_pesertaTrainingId_jenis_key" ON "benefita"."dokumen_pembayaran"("pesertaTrainingId",jenis);
CREATE TABLE "benefita"."counter_dokumen_pembayaran" (
  jenis TEXT NOT NULL, tahun INTEGER NOT NULL, nomor INTEGER NOT NULL,
  PRIMARY KEY (jenis,tahun)
);
