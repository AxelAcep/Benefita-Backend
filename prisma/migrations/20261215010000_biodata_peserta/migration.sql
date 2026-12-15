-- Nama perusahaan versi peserta (dari formulir biodata) dan penanda bahwa
-- formulir biodata sudah diisi. Keduanya nullable: baris lama tidak berubah.
ALTER TABLE "peserta_training"
  ADD COLUMN IF NOT EXISTS "namaPerusahaanBiodata" TEXT,
  ADD COLUMN IF NOT EXISTS "biodataTglIsi" TIMESTAMP(3);
