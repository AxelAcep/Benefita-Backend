-- Tanda tangan pegawai untuk surat (mis. surat konfirmasi). Diisi manual;
-- kosong = surat dicetak tanpa gambar tanda tangan.
ALTER TABLE "benefita"."Pegawai" ADD COLUMN IF NOT EXISTS "ttdUrl" TEXT;
