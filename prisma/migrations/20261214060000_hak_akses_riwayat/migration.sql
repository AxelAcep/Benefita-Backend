-- HakAksesKaryawan berubah dari "pemegang saat ini" menjadi riwayat penuh.
--
-- Satu baris = satu token di kolom riwayat TabPerusahaan (acc, accCsr,
-- accTsm, accEpm). Token berkode pegawai jadi baris pemegang, token status
-- MA/MU/AM/- jadi baris kekosongan. Pemegang saat ini adalah baris dengan
-- urutan = 0; kalau baris itu baris kekosongan, bidangnya sedang kosong.
--
-- "urutan" dipakai sebagai sumber kebenaran pengurutan, bukan tanggalDibuat,
-- karena dua alasan: token paling tua sering tidak membawa tanggal sama
-- sekali, dan 50 kolom punya tanggal salah ketik (mis. "MA280808") yang akan
-- menukar posisi kalau diurutkan berdasarkan tanggal.
--
-- 0 = paling baru. NULL untuk baris yang dibuat lewat UI sebelum migrasi ini.
ALTER TABLE "benefita"."HakAksesKaryawan" ADD COLUMN IF NOT EXISTS "urutan" INTEGER;

CREATE INDEX IF NOT EXISTS "HakAksesKaryawan_perusahaanId_jenisAkses_urutan_idx"
  ON "benefita"."HakAksesKaryawan" ("perusahaanId", "jenisAkses", "urutan");

-- Token riwayat tertua sering tidak membawa tanggal sama sekali (mis. "MA"
-- telanjang di ujung kanan kolom). Sebelumnya diisi now() sehingga tampil
-- sebagai tanggal migrasi dijalankan, yang menyesatkan. Sekarang dibiarkan
-- kosong dan frontend menampilkannya sebagai tanggal tidak diketahui.
ALTER TABLE "benefita"."HakAksesKaryawan" ALTER COLUMN "tanggalDibuat" DROP NOT NULL;
