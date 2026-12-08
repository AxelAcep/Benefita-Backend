-- BUG-004: Marketing tidak bisa melihat rekap Daily keseluruhan.
--
-- Tab Database -> Daily dikunci keras ke SUPER_ADMIN/ADMIN di frontend, dan di
-- baliknya endpoint-nya selalu 404 karena memakai nomor induk "daily". Rekap
-- itu kini punya endpoint sendiri (GET /api/database/daily-activity) dan modul
-- izin sendiri, supaya cakupannya bisa diubah dari halaman Pengaturan tanpa
-- melebarkan izin "database".
--
-- Bawaan: baca untuk peran yang memang mengerjakan follow-up (Marketing) dan
-- pengelolanya. FINANCE dan TEKNIS tidak — isi daily berupa catatan kontak
-- Marketing. Ubah lewat Pengaturan -> Hak Akses bila aturannya berbeda.
--
-- ON CONFLICT DO NOTHING: aman diulang dan tidak menimpa pengaturan manual.

INSERT INTO "benefita"."permission" ("id", "role", "modul", "create", "read", "update", "delete", "createdAt", "updatedAt")
SELECT gen_random_uuid()::text, r.kode, 'rekap_daily',
       false,
       r.kode IN ('SUPER_ADMIN', 'ADMIN', 'DAILY_ADMIN', 'MARKETING_STAFF', 'MARKETING_SEMENTARA'),
       false,
       false,
       CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "benefita"."role" r
ON CONFLICT ("role", "modul") DO NOTHING;
