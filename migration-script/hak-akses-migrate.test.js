const assert = require("assert");
const src = require("fs").readFileSync("migration-script/hak-akses-migrate.js", "utf8");
const potong = src.slice(src.indexOf("/**\n * Satu token:"), src.indexOf("async function main"));
const { bacaKolom, dariYymmdd } = eval(`(() => { ${potong}; return { bacaKolom, dariYymmdd }; })()`);
const ringkas = (s) => bacaKolom(s).entri.map((e) => `${e.kode}${e.kosong ? "*" : ""}@${e.tanggal ? e.tanggal.toISOString().slice(0, 10) : "-"}`);

assert.deepStrictEqual(ringkas("EE251229;MA251229-;NW250620;MA"),
  ["EE@2025-12-28", "MA*@2025-12-28", "NW@2025-06-19", "MA*@-"]);
assert.strictEqual(bacaKolom("MA261208;RN260106").entri[0].kosong, true);
assert.strictEqual(bacaKolom("RN260106;MA250422-").entri[0].kosong, false);
assert.deepStrictEqual(ringkas("SL260415;MA260415;SL231218"),
  ["SL@2026-04-14", "MA*@2026-04-14", "SL@2023-12-17"]);
assert.deepStrictEqual(ringkas("AB251301"), ["AB@-"]);
assert.deepStrictEqual(ringkas(" EE261020 ; AM240316 ; "), ["EE@2026-10-19", "AM*@2024-03-15"]);
assert.deepStrictEqual(ringkas("SL251223;XYZ123456;EE240119"), ["SL@2025-12-22", "EE@2024-01-18"]);
assert.strictEqual(bacaKolom("SL251223;XYZ123456;EE240119").rusak, 1);
assert.deepStrictEqual(bacaKolom(null).entri, []);
assert.deepStrictEqual(bacaKolom("").entri, []);
assert.strictEqual(bacaKolom("-;EE240119").entri[0].kosong, true);
assert.strictEqual(dariYymmdd("260804").toISOString(), "2026-08-03T17:00:00.000Z");
assert.deepStrictEqual(ringkas("EE251222;MA251212-;NW241128;MA241127;SL"),
  ["EE@2025-12-21", "MA*@2025-12-11", "NW@2024-11-27", "MA*@2024-11-26", "SL@-"]);
// Ekor terpotong: entri tetap ada, tanggal tidak diketahui, urutan tidak bergeser.
assert.deepStrictEqual(ringkas("SL251223;CF2"), ["SL@2025-12-22", "CF@-"]);
assert.deepStrictEqual(ringkas("EE-91030;SL90204;MA18"), ["EE@-", "SL@-", "MA*@-"]);
// Status terpotong di posisi 0 tetap dibaca kosong.
assert.strictEqual(bacaKolom("MU2302225; MA210623-;IQ201214").entri[0].kosong, true);
// Kode 3 huruf tetap ditolak, tidak ditebak.
assert.strictEqual(bacaKolom("IKA100601").entri.length, 0);
console.log("bacaKolom: 17/17 LULUS");
