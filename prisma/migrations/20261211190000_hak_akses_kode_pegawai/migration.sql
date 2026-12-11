-- Kode pemegang akun dari sistem lama (mis. "RA") untuk pegawai yang sudah
-- tidak ada di tabuser, sehingga tidak bisa dihubungkan ke Pegawai.
-- Hanya diisi bila pegawaiId kosong; aplikasi menampilkannya sebagai nama.
ALTER TABLE "benefita"."HakAksesKaryawan" ADD COLUMN IF NOT EXISTS "kodePegawai" TEXT;
