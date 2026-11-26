CREATE TABLE IF NOT EXISTS "benefita"."rekap_peserta_uji" (
  "sumberKey" TEXT PRIMARY KEY,
  "sumberId" INTEGER NOT NULL,
  "perusahaanId" VARCHAR(50),
  "noIndukLama" TEXT,
  "pesertaPelatihanLama" TEXT,
  "kodePelatihan" TEXT NOT NULL,
  "statusSertifikat" TEXT,
  "sumber" JSONB NOT NULL,
  CONSTRAINT "rekap_peserta_uji_perusahaanId_fkey" FOREIGN KEY ("perusahaanId")
    REFERENCES "benefita"."TabPerusahaan"("0NO_INDUK") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "rekap_peserta_uji_perusahaanId_kodePelatihan_idx"
  ON "benefita"."rekap_peserta_uji"("perusahaanId", "kodePelatihan");
