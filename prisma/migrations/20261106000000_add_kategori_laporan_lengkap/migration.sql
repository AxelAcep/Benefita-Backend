-- Nilai KategoriAkun baru supaya layout Neraca & Laba Rugi bisa 1:1 dengan
-- sheet BS / IS / IS-BI pada file "Laporan Keuangan Benefita".
ALTER TYPE "benefita"."KategoriAkun" ADD VALUE IF NOT EXISTS 'PERSEDIAAN';
ALTER TYPE "benefita"."KategoriAkun" ADD VALUE IF NOT EXISTS 'AKTIVA_LANCAR_LAINNYA';
ALTER TYPE "benefita"."KategoriAkun" ADD VALUE IF NOT EXISTS 'AKUMULASI_PENYUSUTAN';
ALTER TYPE "benefita"."KategoriAkun" ADD VALUE IF NOT EXISTS 'AKTIVA_TIDAK_LANCAR_LAINNYA';
ALTER TYPE "benefita"."KategoriAkun" ADD VALUE IF NOT EXISTS 'HUTANG_USAHA';
ALTER TYPE "benefita"."KategoriAkun" ADD VALUE IF NOT EXISTS 'HUTANG_BIAYA';
ALTER TYPE "benefita"."KategoriAkun" ADD VALUE IF NOT EXISTS 'HUTANG_PAJAK';
ALTER TYPE "benefita"."KategoriAkun" ADD VALUE IF NOT EXISTS 'CADANGAN_PROVISI';
ALTER TYPE "benefita"."KategoriAkun" ADD VALUE IF NOT EXISTS 'PENDAPATAN_USAHA';
ALTER TYPE "benefita"."KategoriAkun" ADD VALUE IF NOT EXISTS 'PENDAPATAN_LAIN';
ALTER TYPE "benefita"."KategoriAkun" ADD VALUE IF NOT EXISTS 'BEBAN_LAIN';
ALTER TYPE "benefita"."KategoriAkun" ADD VALUE IF NOT EXISTS 'PAJAK_PENGHASILAN';

-- Lapisan pengelompokan beban buat layout "Laba Rugi Rinci" (sheet IS-BI):
-- beberapa akun digabung jadi satu baris bernama, misal 6.1001+6.1002+6.1003
-- jadi "Gaji, Tunjangan, Bonus, Honorarium, THR, dsb". Nullable: akun yang
-- gak punya grup tampil sebagai barisnya sendiri.
ALTER TABLE "benefita"."akun" ADD COLUMN IF NOT EXISTS "grupBeban" TEXT;
