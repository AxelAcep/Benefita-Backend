/**
 * Seed Master Akun 1:1 dari sheet "TB" (Neraca Saldo) file
 * "2025 Laporan Keuangan Benefita.xlsx". Datanya ada di prisma/akun-tb.json.
 *
 * saldoAwal disimpan dengan tanda normal-balance (sesuai mutasiBersih di
 * src/services/jurnal.service.js): akun kredit-normal (LIABILITAS/MODAL/
 * PENDAPATAN) sudah dibalik tandanya dari kolom "Beginning" di sheet.
 *
 * Jalanin:
 *   node scripts/seed-akun-tb.js                     (upsert 126 akun TB)
 *   node scripts/seed-akun-tb.js deactivate-legacy   (upsert + nonaktifkan akun non-TB)
 *   node scripts/seed-akun-tb.js verify              (cek jumlah & balance)
 */
const { PrismaClient } = require("@prisma/client");
const akunTB = require("../prisma/akun-tb.json");

const prisma = new PrismaClient();
const KREDIT_NORMAL = ["LIABILITAS", "MODAL", "PENDAPATAN"];

async function seed({ deactivateLegacy }) {
  let dibuat = 0;
  let diupdate = 0;

  for (const a of akunTB) {
    const data = {
      nama: a.nama,
      jenis: a.jenis,
      kategori: a.kategori,
      grupBeban: a.grupBeban ?? null,
      isKasBank: a.isKasBank,
      saldoAwal: a.saldoAwal,
      isActive: true,
    };
    const existing = await prisma.akun.findUnique({ where: { kode: a.kode } });
    if (existing) {
      await prisma.akun.update({ where: { kode: a.kode }, data });
      diupdate++;
    } else {
      await prisma.akun.create({ data: { kode: a.kode, ...data } });
      dibuat++;
    }
  }
  console.log(`Akun TB: ${dibuat} dibuat, ${diupdate} diupdate.`);

  if (deactivateLegacy) {
    const kodeTB = akunTB.map((a) => a.kode);
    const { count } = await prisma.akun.updateMany({
      where: { isActive: true, OR: [{ kode: { notIn: kodeTB } }, { kode: null }] },
      data: { isActive: false },
    });
    console.log(`Akun non-TB dinonaktifkan: ${count} (baris tetap ada, jurnal lama aman).`);
  }
}

async function verify() {
  const aktif = await prisma.akun.findMany({ where: { isActive: true } });
  const nonaktif = await prisma.akun.count({ where: { isActive: false } });
  const total = aktif.reduce((acc, a) => {
    const n = Number(a.saldoAwal);
    return acc + (KREDIT_NORMAL.includes(a.jenis) ? -n : n);
  }, 0);
  const perJenis = {};
  for (const a of aktif) perJenis[a.jenis] = (perJenis[a.jenis] || 0) + 1;

  console.log(`Akun aktif: ${aktif.length} (TB: ${akunTB.length}) | nonaktif: ${nonaktif}`);
  console.log("Per jenis:", perJenis);
  console.log(`Total saldoAwal (tanda debit-positif): ${total} ${total === 0 ? "— balance" : "— TIDAK balance"}`);
}

async function main() {
  const arg = process.argv[2] || "";
  if (arg === "verify") await verify();
  else {
    await seed({ deactivateLegacy: arg === "deactivate-legacy" });
    await verify();
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
