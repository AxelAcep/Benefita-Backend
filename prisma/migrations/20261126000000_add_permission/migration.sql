-- Matriks hak akses per (role, modul) dengan empat kolom CRUD.
-- Diisi lewat halaman admin berupa ceklis, bukan dihardcode di kode.
-- `modul` sengaja TEXT, bukan enum, supaya granularitasnya bisa dipertajam
-- dari level kelompok ("training") ke level halaman ("training.tuk")
-- tanpa perlu migrasi baru.
CREATE TABLE IF NOT EXISTS "benefita"."permission" (
    "id"        TEXT NOT NULL,
    "role"      "benefita"."RoleStatus" NOT NULL,
    "modul"     TEXT NOT NULL,
    "create"    BOOLEAN NOT NULL DEFAULT false,
    "read"      BOOLEAN NOT NULL DEFAULT false,
    "update"    BOOLEAN NOT NULL DEFAULT false,
    "delete"    BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "permission_pkey" PRIMARY KEY ("id")
);

-- Satu baris per kombinasi role+modul; dipakai juga oleh upsert pada
-- endpoint penyimpanan ceklis.
CREATE UNIQUE INDEX IF NOT EXISTS "permission_role_modul_key"
    ON "benefita"."permission" ("role", "modul");
