/**
 * Self-check lib/hak-akses-basi: ambang 180 hari dan dasar hitungnya.
 *
 *   node scripts/cek-hak-akses-basi.js
 */
const assert = require("assert");
const {
  ATURAN_HARI,
  STATUS_BASI,
  STATUS_AMBIL_LANGSUNG,
  dariIso,
  selisihHari,
} = require("../src/lib/hak-akses-basi");

assert.strictEqual(ATURAN_HARI, 180);
// Dicabut menjadi AM, dan AM pula yang boleh diambil tanpa persetujuan.
// MA boleh diambil langsung; MU dan AM harus lewat persetujuan admin.
assert.strictEqual(STATUS_AMBIL_LANGSUNG, "MA");
// Bidang yang dicabut karena basi tidak boleh langsung diambil.
assert.strictEqual(STATUS_BASI, "AM");
assert.notStrictEqual(STATUS_BASI, STATUS_AMBIL_LANGSUNG);

// Hanya "YYYY-MM-DD" yang dibaca; format lain dianggap tidak diketahui.
assert.strictEqual(dariIso("2026-06-01").toISOString(), "2026-06-01T00:00:00.000Z");
assert.strictEqual(dariIso("01/06/2026"), null);
assert.strictEqual(dariIso(""), null);
assert.strictEqual(dariIso(null), null);

const acuan = new Date("2026-12-15T00:00:00Z");
// Tepat 180 hari belum dicabut; 181 hari dicabut.
assert.strictEqual(selisihHari(new Date("2026-06-18T00:00:00Z"), acuan), 180);
assert.ok(!(selisihHari(new Date("2026-06-18T00:00:00Z"), acuan) > ATURAN_HARI));
assert.ok(selisihHari(new Date("2026-06-17T00:00:00Z"), acuan) > ATURAN_HARI);
// Daily hari ini jelas aman.
assert.strictEqual(selisihHari(acuan, acuan), 0);

console.log("OK: ambang 180 hari dan status AM sesuai aturan.");
