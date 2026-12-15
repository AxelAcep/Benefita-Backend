// Self-check: daftar AE dashboard = 9 kode yang diminta, hitungan hanya PR.
const { PrismaClient } = require("@prisma/client");
const assert = require("assert");
const p = new PrismaClient();
const KODE = ["MA","EE","SL","NW","RQ","GE","FA","CF","RN"];
(async () => {
  const u = await p.user.findMany({
    where: { pegawai: { statusAktif: true, userData: { in: KODE } } },
    include: { pegawai: true },
  });
  u.sort((a,b)=>KODE.indexOf(a.pegawai.userData)-KODE.indexOf(b.pegawai.userData));
  assert.strictEqual(u.length, 9, "harus 9 AE, dapat " + u.length);
  assert.deepStrictEqual(u.map(x=>x.pegawai.userData), KODE);
  u.forEach(x => console.log(" ", x.pegawai.userData, "|", x.pegawai.nama));

  const semua = await p.$queryRawUnsafe(`SELECT count(*)::int n FROM "benefita"."HakAksesKaryawan" h JOIN "benefita"."Pegawai" g ON g.id=h."pegawaiId" WHERE h.urutan=0 AND NULLIF(trim(g."userData"),'') IS NOT NULL`);
  const hanyaPr = await p.$queryRawUnsafe(`SELECT count(*)::int n FROM "benefita"."HakAksesKaryawan" h JOIN "benefita"."Pegawai" g ON g.id=h."pegawaiId" WHERE h.urutan=0 AND NULLIF(trim(g."userData"),'') IS NOT NULL AND h."perusahaanId" LIKE 'PR%'`);
  console.log("baris portofolio semua:", semua[0].n, "-> hanya PR:", hanyaPr[0].n);
  assert.ok(hanyaPr[0].n < semua[0].n, "filter PR harus mengurangi");
  console.log("OK");
  await p.$disconnect();
})();
