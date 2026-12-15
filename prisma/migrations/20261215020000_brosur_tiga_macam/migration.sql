-- Tiga macam materi per judul pelatihan: brosur JPG, brosur PDF, flyer WA.
-- Berkasnya dilayani dari server sendiri (uploads/brosur/...). Kolom lama
-- "brosur" dibiarkan apa adanya supaya tautan Drive yang sudah ada tidak hilang.
ALTER TABLE "judul_training"
  ADD COLUMN IF NOT EXISTS "brosurJpg" TEXT,
  ADD COLUMN IF NOT EXISTS "brosurPdf" TEXT,
  ADD COLUMN IF NOT EXISTS "flyerWa" TEXT;
