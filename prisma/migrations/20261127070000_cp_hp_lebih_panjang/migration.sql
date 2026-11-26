-- Sebagian baris tblmanager.mjhp memuat beberapa nomor sekaligus, dipisah
-- titik koma; yang terpanjang 73 karakter. VarChar(50) memotongnya.
ALTER TABLE "benefita"."contact_person_perusahaan"
  ALTER COLUMN "HP" TYPE VARCHAR(100);
