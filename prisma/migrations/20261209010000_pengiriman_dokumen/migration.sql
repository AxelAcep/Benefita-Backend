CREATE TABLE "benefita"."pengiriman_dokumen" (
  id SERIAL PRIMARY KEY, "pesertaTrainingId" INTEGER NOT NULL,
  berkas TEXT, ditujukan TEXT, penerima TEXT, "namaPerusahaan" TEXT, alamat TEXT,
  "noTelp" TEXT, dokumen TEXT, kurir TEXT, "noResi" TEXT, "tanggalKirim" DATE,
  bupot BOOLEAN NOT NULL DEFAULT false, "tanggalBupot" DATE, catatan TEXT, "diubahOlehId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "pengiriman_dokumen_pesertaTrainingId_fkey" FOREIGN KEY ("pesertaTrainingId")
    REFERENCES "benefita"."peserta_training"(id) ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "pengiriman_dokumen_pesertaTrainingId_key" ON "benefita"."pengiriman_dokumen"("pesertaTrainingId");
