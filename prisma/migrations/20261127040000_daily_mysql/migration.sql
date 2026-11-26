ALTER TABLE "benefita"."daily_activity"
  ADD COLUMN IF NOT EXISTS "sumberId" INTEGER,
  ADD COLUMN IF NOT EXISTS "NAMA" TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS "FOLLOW_UP" TEXT,
  ALTER COLUMN "PEGAWAI_ID" DROP NOT NULL,
  ALTER COLUMN "KETERANGAN" TYPE TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS "daily_activity_sumberId_key" ON "benefita"."daily_activity"("sumberId");
ALTER TABLE "benefita"."daily_activity" DROP CONSTRAINT IF EXISTS "daily_activity_PEGAWAI_ID_fkey";
ALTER TABLE "benefita"."daily_activity" ADD CONSTRAINT "daily_activity_PEGAWAI_ID_fkey"
  FOREIGN KEY ("PEGAWAI_ID") REFERENCES "benefita"."Pegawai"("id") ON DELETE SET NULL ON UPDATE CASCADE;
