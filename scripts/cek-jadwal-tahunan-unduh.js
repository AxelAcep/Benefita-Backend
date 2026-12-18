/**
 * Tempel kontak contoh ke template jadwal tahunan, untuk dicek dengan mata.
 *
 *   node scripts/cek-jadwal-tahunan-unduh.js <template.pdf> <hasil.pdf>
 */
const fs = require("fs");
const assert = require("assert");
const { PDFDocument } = require("pdf-lib");
const { tempelKontak } = require("../src/controllers/materi.controller");

const [masuk, keluar] = process.argv.slice(2);
if (!masuk || !keluar) throw new Error("Pakai: node scripts/cek-jadwal-tahunan-unduh.js <template.pdf> <hasil.pdf>");

(async () => {
  const asli = fs.readFileSync(masuk);
  const hasil = await tempelKontak(asli, { phone: "081234567890", nama: "Wulan" });
  const [a, b] = await Promise.all([PDFDocument.load(asli), PDFDocument.load(hasil)]);
  assert.strictEqual(b.getPageCount(), a.getPageCount());
  fs.writeFileSync(keluar, hasil);
  console.log(`OK: ${b.getPageCount()} halaman ditulis ke ${keluar}. Periksa blok kontak halaman 1 dan terakhir.`);
})();
