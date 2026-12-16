// Cek hitungTrenDaily: hariIni, 4 jendela mingguan, tren 30 hari (kalender WIB).
const assert = require("assert");
const { hitungTrenDaily } = require("../src/controllers/dashboard.controller");

// 16 Des 2026 10:00 WIB = 03:00 UTC.
const sekarang = Date.UTC(2026, 11, 16, 3, 0);
const r = hitungTrenDaily(
  ["2026-12-16", "2026-12-16", "2026-12-10", "2026-12-09", "2026-11-19", "2026-11-17", "2026-11-16"],
  sekarang,
);
assert.strictEqual(r.hariIni, 2);
// Jendela: [19 Nov–25 Nov], [26 Nov–2 Des], [3–9 Des], [10–16 Des]. 17 Nov di luar 4 minggu.
assert.deepStrictEqual(r.mingguan, [1, 0, 1, 3]);
assert.strictEqual(r.tren.length, 30);
assert.deepStrictEqual(r.tren[0], { tanggal: "2026-11-17", val: 1 });
assert.deepStrictEqual(r.tren[29], { tanggal: "2026-12-16", val: 2 });
// 23:30 WIB 16 Des (= 16:30 UTC) masih tanggal 16.
assert.strictEqual(hitungTrenDaily(["2026-12-16"], Date.UTC(2026, 11, 16, 16, 30)).hariIni, 1);
console.log("OK: tren daily harian/mingguan/30 hari sesuai kalender WIB.");
