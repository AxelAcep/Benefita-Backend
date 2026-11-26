CREATE INDEX IF NOT EXISTS "peserta_training_noIndukPerusahaan_noJadwal_idx"
  ON "benefita"."peserta_training"("noIndukPerusahaan", "noJadwal");
CREATE INDEX IF NOT EXISTS "Proper_noIndukPerusahaan_tahun_idx"
  ON "benefita"."Proper"("noIndukPerusahaan", "tahun");
CREATE INDEX IF NOT EXISTS "Proper_peringkat_noIndukPerusahaan_idx"
  ON "benefita"."Proper"("peringkat", "noIndukPerusahaan");
CREATE INDEX IF NOT EXISTS "HakAksesKaryawan_perusahaanId_jenisAkses_tanggalDibuat_idx"
  ON "benefita"."HakAksesKaryawan"("perusahaanId", "jenisAkses", "tanggalDibuat");
ANALYZE "benefita"."peserta_training";
ANALYZE "benefita"."Proper";
ANALYZE "benefita"."HakAksesKaryawan";
