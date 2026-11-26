-- Role dari enum jadi tabel.
--
-- Sebagai enum, menambah role berarti migrasi baru. Sebagai tabel, role
-- bisa dibuat dari halaman pengaturan dan langsung punya baris izinnya.
--
-- Nilai lama dipertahankan: kolom diubah dengan USING role::text, jadi
-- "SUPER_ADMIN" dan kawan-kawan tetap sama persis, dan JWT yang sudah
-- beredar tetap cocok.

CREATE TABLE IF NOT EXISTS "benefita"."role" (
    "id"        TEXT NOT NULL,
    "kode"      TEXT NOT NULL,
    "nama"      TEXT NOT NULL,
    "deskripsi" TEXT,
    "bawaan"    BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "role_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "role_kode_key" ON "benefita"."role" ("kode");

-- Isi dari nilai enum yang selama ini berlaku. Ditandai bawaan supaya
-- tidak bisa dihapus dari halaman pengaturan.
INSERT INTO "benefita"."role" ("id", "kode", "nama", "deskripsi", "bawaan", "updatedAt")
VALUES
    (gen_random_uuid()::text, 'SUPER_ADMIN',         'Super Admin',         'Akses penuh, termasuk pengaturan hak akses.', true, CURRENT_TIMESTAMP),
    (gen_random_uuid()::text, 'ADMIN',               'Admin',               'Administrator umum.',                         true, CURRENT_TIMESTAMP),
    (gen_random_uuid()::text, 'FINANCE',             'Finance',             'Keuangan dan akuntansi.',                     true, CURRENT_TIMESTAMP),
    (gen_random_uuid()::text, 'DAILY_ADMIN',         'Daily Admin',         'Admin harian.',                               true, CURRENT_TIMESTAMP),
    (gen_random_uuid()::text, 'MARKETING_STAFF',     'Marketing Staff',     'Staf marketing.',                             true, CURRENT_TIMESTAMP),
    (gen_random_uuid()::text, 'MARKETING_SEMENTARA', 'Marketing Sementara', 'Marketing dengan masa kerja sementara.',      true, CURRENT_TIMESTAMP),
    (gen_random_uuid()::text, 'TEKNIS',              'Teknis',              'Tim teknis.',                                 true, CURRENT_TIMESTAMP)
ON CONFLICT ("kode") DO NOTHING;

-- Enum jadi teks. USING menjaga nilainya tetap sama.
ALTER TABLE "benefita"."User"
    ALTER COLUMN "role" TYPE TEXT USING "role"::text;

ALTER TABLE "benefita"."permission"
    ALTER COLUMN "role" TYPE TEXT USING "role"::text;

-- Kunci asing dipasang setelah tabel role terisi, supaya baris yang sudah
-- ada tidak ditolak.
ALTER TABLE "benefita"."User"
    ADD CONSTRAINT "User_role_fkey"
    FOREIGN KEY ("role") REFERENCES "benefita"."role"("kode")
    ON UPDATE CASCADE ON DELETE RESTRICT;

ALTER TABLE "benefita"."permission"
    ADD CONSTRAINT "permission_role_fkey"
    FOREIGN KEY ("role") REFERENCES "benefita"."role"("kode")
    ON UPDATE CASCADE ON DELETE CASCADE;

-- Tipe enum sudah tidak dipakai kolom mana pun.
DROP TYPE IF EXISTS "benefita"."RoleStatus";
