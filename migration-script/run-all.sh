#!/usr/bin/env bash
#
# Jalankan seluruh pipeline migrasi MySQL dump -> Postgres (via Prisma) satu
# kali, berurutan. DATABASE_URL harus sudah di-set ke DB Postgres kosong yang
# schema-nya sudah di-deploy (`npx prisma migrate deploy`).
#
# PENTING: setiap script di sini idempotent-ish tapi migrate.js TIDAK aman
# dijalankan berkali-kali (lihat catatan di dalamnya) — jalankan script ini
# cuma SEKALI per database tujuan. Kalau perlu ulang, drop+recreate DB dulu.
#
# Urutan wajib:
#   1. migrate.js            tabuser -> Pegawai + User
#   2. judul-migrate.js      tabjudul -> JudulTraining
#   3. jadwal-migrate.js     tabjadwal -> JadwalTraining (butuh JudulTraining)
#   4. trainerData.js        tabtrainer -> Trainer
#      kalender-trainer-migrate.js -> trainer jadwal dan penugasan per hari
#   5. perusahaan-rs / pemda / instansi-daerah / sekolah -> TabPerusahaan
#   6. liniBisnis.js         line_bisnis -> LiniBisnis + LiniBisnisTraining (butuh JudulTraining)
#   7. perusahaanFixLini.js  isi TabPerusahaan.liniBisnisId (butuh LiniBisnis + TabPerusahaan)
#   8. pesertaMigrate.js     tabpeserta -> PesertaTraining (butuh JadwalTraining, TabPerusahaan, Pegawai)
#   9. neracaMigration.js    lp_keubiaya/lp_neraca -> TableJenisBiaya/TableNeraca
#  10. umkMigration.js       tab_umk -> Umk (butuh Pegawai)
#  11. proper/proper*.js     proper13..proper25 -> Proper (independen)
set -euo pipefail

if [ -z "${DATABASE_URL:-}" ]; then
  echo "❌ DATABASE_URL belum di-set." >&2
  exit 1
fi

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR/.."

run() {
  echo ""
  echo "════════════════════════════════════════════════════════════"
  echo "▶ $1"
  echo "════════════════════════════════════════════════════════════"
  node "migration-script/$1"
}

run migrate.js
run judul-migrate.js
run judul-metadata-repair.js
run jadwal-migrate.js
run trainerData.js
run kalender-trainer-migrate.js
run perusahaan-rs-migrate.js
run pemda-migrate.js
run instansi-daerah-migrate.js
run sekolah-migrate.js
run liniBisnis.js
run perusahaanFixLini.js
run daily-migrate.js
run pesertaMigrate.js
run tanggal-invoice-migrate.js
run counter-dokumen-migrate.js
run evaluasi-migrate.js
run sertifikat-migrate.js
run bnsp-migrate.js
run pengajuan-judul-migrate.js
run surat-migrate.js
run neracaMigration.js
run umkMigration.js
# Tahun PROPER yang dijalankan. Bisa ditimpa lewat env, misalnya saat satu
# dump tidak memuat semua tabelnya:
#
#   PROPER_TAHUN="13 14 15 16 17 18 19 21 22 23" bash migration-script/run-all.sh
#   MYSQL_DUMP=../otkhneyd_benefita_fixed.sql PROPER_TAHUN="24 25" bash migration-script/run-all.sh
#
# Dump produksi 26 Nov 2026 tidak lagi memuat proper24 dan proper25,
# sementara dump 1 Okt 2026 masih punya keduanya berikut datanya.
for n in ${PROPER_TAHUN:-13 14 15 16 17 18 19 21 22 23 24 25}; do
  run "proper/proper$n.js"
done

echo ""
echo "✅ Semua tahap migrasi selesai dijalankan."
