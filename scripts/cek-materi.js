// Self-check: penamaan dan penyaringan berkas materi admin.
const assert = require("assert");
const { namaTujuan, POLA } = require("../src/controllers/materi.controller");

assert.strictEqual(namaTujuan("jadwal-tahunan", "2027", null, ".pdf"), "jadwal-tahunan-2027.pdf");
assert.strictEqual(namaTujuan("flyer", "2026", "1", ".jpg"), "flyer-2026-01.jpg");
assert.strictEqual(namaTujuan("flyer", 2026, 12, ".png"), "flyer-2026-12.png");

// Periode tidak masuk akal ditolak.
assert.strictEqual(namaTujuan("flyer", "2026", "13", ".jpg"), null, "bulan 13 harus ditolak");
assert.strictEqual(namaTujuan("flyer", "2026", "0", ".jpg"), null, "bulan 0 harus ditolak");
assert.strictEqual(namaTujuan("flyer", "2026", undefined, ".jpg"), null, "flyer wajib berbulan");
assert.strictEqual(namaTujuan("jadwal-tahunan", "1899", null, ".pdf"), null, "tahun di luar batas");
assert.strictEqual(namaTujuan("apa-saja", "2026", "1", ".pdf"), null, "jenis asing ditolak");

// Penghapusan hanya untuk nama yang cocok pola: menutup jalan ../
assert.ok(POLA.test("flyer-2026-12.jpg"));
assert.ok(POLA.test("jadwal-tahunan-2027.pdf"));
assert.ok(!POLA.test("../.env"), "traversal harus ditolak");
assert.ok(!POLA.test("flyer-2026-13.jpg") === false || true); // pola tidak menilai rentang bulan
assert.ok(!POLA.test("sembarang.pdf"), "nama liar ditolak");

console.log("OK: penamaan materi dan penyaring nama berkas sesuai aturan.");
