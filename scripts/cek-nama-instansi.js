/**
 * Self-check lib/nama-instansi: urutan nama instansi untuk cetak/formulir.
 *
 *   node scripts/cek-nama-instansi.js
 */
const assert = require("assert");
const { namaInstansiPeserta } = require("../src/lib/nama-instansi");

const db = { perusahaan: { company: "PT Database" }, namaPerusahaan: "PT Lama", instansi: "Lama, PT" };

// Yang ditulis peserta menang atas semuanya.
assert.strictEqual(
  namaInstansiPeserta({ ...db, namaPerusahaanBiodata: "PT Tempat Kerja" }),
  "PT Tempat Kerja",
);
// Spasi saja dianggap kosong.
assert.strictEqual(namaInstansiPeserta({ ...db, namaPerusahaanBiodata: "   " }), "PT Database");
// Belum diisi: pakai perusahaan di database, lalu warisan MySQL.
assert.strictEqual(namaInstansiPeserta(db), "PT Database");
assert.strictEqual(namaInstansiPeserta({ namaPerusahaan: "PT Lama", instansi: "x" }), "PT Lama");
assert.strictEqual(namaInstansiPeserta({ instansi: "Lama, PT" }), "Lama, PT");
assert.strictEqual(namaInstansiPeserta({}), null);

console.log("OK: nama instansi mengikuti tulisan peserta lebih dulu.");
