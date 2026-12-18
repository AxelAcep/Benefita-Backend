/**
 * Self-check lib/hak-akses-basi: ambang 190 hari dan dasar hitungnya.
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
  hariTanpaDaily,
  dariRecord,
  hariRecord,
  isiRecord,
} = require("../src/lib/hak-akses-basi");

assert.strictEqual(ATURAN_HARI, 190);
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
// Tepat 190 hari belum dicabut; 191 hari dicabut.
assert.strictEqual(selisihHari(new Date("2026-06-08T00:00:00Z"), acuan), 190);
assert.ok(!(selisihHari(new Date("2026-06-08T00:00:00Z"), acuan) > ATURAN_HARI));
assert.ok(selisihHari(new Date("2026-06-07T00:00:00Z"), acuan) > ATURAN_HARI);
// Daily hari ini jelas aman.
assert.strictEqual(selisihHari(acuan, acuan), 0);

// Kejadian terbaru yang menang, apa pun urutannya: daily lama tidak boleh
// mengalahkan tanggal mulai memegang yang lebih baru, dan sebaliknya.
const lama = new Date("2026-01-01T00:00:00Z");
const baru = new Date("2026-12-10T00:00:00Z");
assert.strictEqual(hariTanpaDaily([lama, baru, null], acuan), 5);
assert.strictEqual(hariTanpaDaily([baru, lama, null], acuan), 5);
assert.strictEqual(hariTanpaDaily([null, null, acuan], acuan), 0);
assert.strictEqual(hariTanpaDaily([null, undefined], acuan), null);
// Tanggal salah ketik di masa depan diabaikan.
assert.strictEqual(hariTanpaDaily([baru, new Date("2027-07-31T17:00:00Z")], acuan), 5);
// Hari berganti pukul 00.00 WIB (17.00 UTC), bukan 00.00 UTC.
assert.strictEqual(
  hariTanpaDaily([new Date("2026-12-14T16:59:00Z")], new Date("2026-12-14T17:00:00Z")), 1);

// tglRecord "YYMMDD-NAMA": tahun 20xx, nama diabaikan, sampah jadi null.
assert.strictEqual(dariRecord("261203-ENI").toISOString(), "2026-12-03T00:00:00.000Z");
assert.strictEqual(dariRecord("101101").toISOString(), "2010-11-01T00:00:00.000Z");
assert.strictEqual(dariRecord("0000-00-00"), null);
assert.strictEqual(dariRecord("261340-X"), null);
assert.strictEqual(dariRecord(null), null);
assert.strictEqual(hariRecord("261210-WULAN", acuan), 5);
assert.strictEqual(hariRecord("270101-X", acuan), null);
// Ditulis menurut kalender WIB: 17.00 UTC sudah hari berikutnya.
assert.strictEqual(isiRecord({ nama: "Nuriyah Wulandari", userData: "NW" }, new Date("2026-12-14T17:00:00Z")), "261215-NW");
// Prefix kosong atau "ALL" bukan kode orang: pakai kata pertama nama.
assert.strictEqual(isiRecord({ nama: "Siti Nazirah", userData: "ALL" }, acuan), "261215-SITI");
assert.strictEqual(isiRecord({ nama: "Axel Sebayang", userData: null }, acuan), "261215-AXEL");
assert.strictEqual(isiRecord("Nuriyah Wulandari", acuan), "261215-NURIYAH");
assert.strictEqual(isiRecord("", acuan), "261215");
assert.strictEqual(isiRecord("Muhammad Salman Musyaffa Panjang", acuan).length <= 20, true);

console.log("OK: ambang 190 hari dan status AM sesuai aturan.");
