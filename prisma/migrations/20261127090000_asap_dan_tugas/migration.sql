-- Menu BDO & Aktivitas > ASAP dan Tugas. Halamannya sudah ada di frontend
-- tapi masih memakai data contoh; kedua tabel ini yang menggantikannya.
--
-- sumber_id menyimpan kunci primer tabel MySQL asalnya (tabASAP.id_ASAP,
-- tabReminder.ID) supaya migrasi bisa diulang tanpa menggandakan baris.

CREATE TABLE IF NOT EXISTS "benefita"."asap" (
  "id"            TEXT NOT NULL,
  "sumber_id"     INTEGER,
  "perusahaan_id" VARCHAR(50),
  "saran"         TEXT NOT NULL,
  "kategori"      VARCHAR(10),
  "kirim_ke_id"   TEXT,
  "kirim_ke_nama" TEXT,
  "sambung_id"    INTEGER,
  "tanggal"       TIMESTAMP(3) NOT NULL,
  "dibuat_oleh"   TEXT,
  "selesai"       BOOLEAN NOT NULL DEFAULT false,
  "created_at"    TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at"    TIMESTAMP(3) NOT NULL,
  CONSTRAINT "asap_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "benefita"."tugas" (
  "id"            TEXT NOT NULL,
  "sumber_id"     INTEGER,
  "perusahaan_id" VARCHAR(50),
  "kategori"      VARCHAR(10),
  "kegiatan"      TEXT NOT NULL,
  "pic_id"        TEXT,
  "pic_nama"      TEXT,
  "penerima_id"   TEXT,
  "penerima_nama" TEXT,
  "sambung_id"    INTEGER,
  "tanggal_input" TIMESTAMP(3) NOT NULL,
  "due_date"      TIMESTAMP(3),
  "selesai"       BOOLEAN NOT NULL DEFAULT false,
  "created_at"    TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at"    TIMESTAMP(3) NOT NULL,
  CONSTRAINT "tugas_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "asap_sumber_id_key"  ON "benefita"."asap" ("sumber_id");
CREATE UNIQUE INDEX IF NOT EXISTS "tugas_sumber_id_key" ON "benefita"."tugas" ("sumber_id");
CREATE INDEX IF NOT EXISTS "asap_kirim_ke_id_idx"   ON "benefita"."asap" ("kirim_ke_id");
CREATE INDEX IF NOT EXISTS "asap_perusahaan_id_idx" ON "benefita"."asap" ("perusahaan_id");
CREATE INDEX IF NOT EXISTS "tugas_pic_id_idx"       ON "benefita"."tugas" ("pic_id");
CREATE INDEX IF NOT EXISTS "tugas_penerima_id_idx"  ON "benefita"."tugas" ("penerima_id");
CREATE INDEX IF NOT EXISTS "tugas_selesai_idx"      ON "benefita"."tugas" ("selesai");

ALTER TABLE "benefita"."asap"
  ADD CONSTRAINT "asap_perusahaan_id_fkey" FOREIGN KEY ("perusahaan_id")
    REFERENCES "benefita"."TabPerusahaan"("0NO_INDUK") ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT "asap_kirim_ke_id_fkey" FOREIGN KEY ("kirim_ke_id")
    REFERENCES "benefita"."Pegawai"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT "asap_dibuat_oleh_fkey" FOREIGN KEY ("dibuat_oleh")
    REFERENCES "benefita"."Pegawai"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "benefita"."tugas"
  ADD CONSTRAINT "tugas_perusahaan_id_fkey" FOREIGN KEY ("perusahaan_id")
    REFERENCES "benefita"."TabPerusahaan"("0NO_INDUK") ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT "tugas_pic_id_fkey" FOREIGN KEY ("pic_id")
    REFERENCES "benefita"."Pegawai"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT "tugas_penerima_id_fkey" FOREIGN KEY ("penerima_id")
    REFERENCES "benefita"."Pegawai"("id") ON DELETE SET NULL ON UPDATE CASCADE;
