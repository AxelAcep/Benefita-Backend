/**
 * Cabut hak akses yang sudah 180 hari tanpa daily di SELURUH perusahaan.
 * Halaman detail perusahaan sudah melakukannya sendiri saat dibuka; skrip
 * ini untuk menyapu sekaligus.
 *
 *   node scripts/cabut-akses-basi.js --dry-run   # hitung saja, tidak menulis
 *   node scripts/cabut-akses-basi.js             # cabut
 */
const prisma = require("../src/lib/prisma");
const { cabutAksesBasi, ATURAN_HARI } = require("../src/lib/hak-akses-basi");

const DRY_RUN = process.argv.includes("--dry-run");

(async () => {
  const perusahaan = await prisma.hakAksesKaryawan.findMany({
    where: { urutan: 0, pegawaiId: { not: null } },
    distinct: ["perusahaanId"],
    select: { perusahaanId: true },
  });
  console.log(
    `${perusahaan.length} perusahaan punya pemegang aktif. Ambang ${ATURAN_HARI} hari.` +
      (DRY_RUN ? " MODE HITUNG, tidak menulis." : ""),
  );

  let dicabut = 0;
  let dariDaily = 0;
  for (const { perusahaanId } of perusahaan) {
    const basi = await cabutAksesBasi(perusahaanId, { dryRun: DRY_RUN });
    dicabut += basi.length;
    dariDaily += basi.filter((b) => b.dariDaily).length;
  }

  console.log(`${dicabut} bidang ${DRY_RUN ? "akan dicabut" : "dicabut"}.`);
  console.log(`  dari daily terakhir      : ${dariDaily}`);
  console.log(`  belum pernah daily       : ${dicabut - dariDaily}`);
  await prisma.$disconnect();
})().catch(async (err) => {
  console.error(err);
  await prisma.$disconnect();
  process.exit(1);
});
