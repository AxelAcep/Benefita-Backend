-- Pembuat penawaran (pegawai). Dipakai surat penawaran: nama, tanda tangan,
-- dan kontak pengirim. Penawaran lama tetap kosong (pakai kolom pengirim).
ALTER TABLE "benefita"."penawaran" ADD COLUMN IF NOT EXISTS "pembuat_id" TEXT;
DO $$ BEGIN
  ALTER TABLE "benefita"."penawaran"
    ADD CONSTRAINT "penawaran_pembuat_id_fkey" FOREIGN KEY ("pembuat_id")
    REFERENCES "benefita"."Pegawai"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
