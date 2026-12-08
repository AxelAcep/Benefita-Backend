-- BUG-005: Marketing bisa mengubah hak akses perusahaan secara langsung.
--
-- Penyebab: PUT /perusahaan/hak-akses dan PATCH /permohonan-hak-akses/:id/status
-- hanya dijaga izin database.update, dan MARKETING_STAFF memegang izin itu
-- karena butuh untuk contact person, daily, dan data perusahaan lain. Akibatnya
-- Marketing bisa assign/unassign langsung, dan bahkan menyetujui permohonan
-- aksesnya sendiri.
--
-- Perbaikan: modul izin tersendiri, hak_akses_perusahaan.
--   SUPER_ADMIN, ADMIN  -> create, read, update, delete
--   role lain           -> create (= mengajukan permohonan), read
--
-- Baris yang sudah ada tidak ditimpa (ON CONFLICT DO NOTHING), jadi aman
-- dijalankan ulang dan tidak membatalkan pengaturan yang dibuat lewat halaman
-- Pengaturan -> Hak Akses.

INSERT INTO "benefita"."permission" ("id", "role", "modul", "create", "read", "update", "delete", "createdAt", "updatedAt")
SELECT gen_random_uuid()::text, r.kode, 'hak_akses_perusahaan',
       true,
       true,
       r.kode IN ('SUPER_ADMIN', 'ADMIN'),
       r.kode IN ('SUPER_ADMIN', 'ADMIN'),
       CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "benefita"."role" r
ON CONFLICT ("role", "modul") DO NOTHING;

-- Jejak pemrosesan permohonan: siapa admin yang memutuskan dan kapan.
ALTER TABLE "benefita"."permohonan_hak_akses"
  ADD COLUMN IF NOT EXISTS "diproses_oleh"     TEXT,
  ADD COLUMN IF NOT EXISTS "tanggal_keputusan" TIMESTAMP(3);

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'permohonan_hak_akses_diproses_oleh_fkey') THEN
    ALTER TABLE "benefita"."permohonan_hak_akses"
      ADD CONSTRAINT "permohonan_hak_akses_diproses_oleh_fkey"
      FOREIGN KEY ("diproses_oleh") REFERENCES "benefita"."Pegawai"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
