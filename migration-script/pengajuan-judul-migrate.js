/** tabrequestjudultraining -> PengajuanJudulTraining; insert-only per sumberId.
 * node migration-script/pengajuan-judul-migrate.js [--dry-run]
 * Respons MA berupa catatan, tidak menjadi bukti keputusan approval formal.
 */
process.env.TZ = "Asia/Jakarta";
require("dotenv").config({ quiet: true });
process.env.MYSQL_DUMP ||= require("node:path").join(__dirname, "..", "old_production.sql");
const { readTable } = require("./lib/mysql-dump");
const { buildPegawaiResolver } = require("./lib/pegawai");
const { PrismaClient } = require("@prisma/client");
const prisma = new PrismaClient();
const clean = (v) => String(v ?? "").trim();

async function main() {
  if (process.argv.slice(2).some((v) => v !== "--dry-run")) throw Error("Argumen tidak valid.");
  const source = readTable("tabrequestjudultraining"), resolver = await buildPegawaiResolver(prisma);
  const companies = new Set((await prisma.tabPerusahaan.findMany({ select: { noInduk: true } })).map((r) => r.noInduk));
  const existing = new Set((await prisma.pengajuanJudulTraining.findMany({ select: { sumberId: true } })).map((r) => r.sumberId));
  const pending = [], seen = new Set();
  let manualCompany = 0, textCounts = 0, notes = 0;
  for (const row of source) {
    const sumberId = Number(row.id_REQ), inputOlehId = resolver.resolve(row.inpby);
    if (!Number.isSafeInteger(sumberId) || sumberId < 1 || seen.has(sumberId)) throw Error("ID sumber tidak valid/berulang.");
    seen.add(sumberId);
    if (!inputOlehId) throw Error(`Pengaju belum terpetakan untuk sumber ${sumberId}; tidak memakai pemilik cadangan.`);
    if (!(row.tglUpd instanceof Date) || !Number.isFinite(row.tglUpd.getTime())) throw Error(`Tanggal sumber ${sumberId} tidak valid.`);
    const company = clean(row["0NO_INDUK"]), jumlah = clean(row.jumlahpeserta);
    const numeric = /^\d+$/.test(jumlah) && Number.isSafeInteger(Number(jumlah)) && Number(jumlah) <= 2147483647;
    const catatanMA = clean(row.respon_MA) || null;
    if (!companies.has(company)) manualCompany++;
    if (jumlah && !numeric) textCounts++;
    if (catatanMA) notes++;
    if (existing.has(sumberId)) continue;
    pending.push({ sumberId, sumber: JSON.parse(JSON.stringify(row)),
      judulTraining: clean(row.JudulTraining), jumlahHari: Number(row.jumlah_hari),
      perusahaanId: companies.has(company) ? company : null,
      namaPerusahaanManual: clean(row.instansi) || null,
      namaKontak: clean(row.namakontak) || null, kontak: clean(row.kontak) || null,
      jumlahPeserta: numeric ? Number(jumlah) : null, jumlahPesertaTeks: jumlah && !numeric ? jumlah : null,
      inputOlehId, catatanMA, responMA: "PENDING", tanggalPengajuan: row.tglUpd,
      createdAt: row.tglUpd, updatedAt: row.tglUpd,
    });
  }
  const dryRun = process.argv.includes("--dry-run");
  const result = !dryRun && pending.length ? await prisma.pengajuanJudulTraining.createMany({ data: pending, skipDuplicates: true }) : { count: 0 };
  console.log(JSON.stringify({ dryRun, source: source.length, pending: pending.length, inserted: result.count, manualCompany, textCounts, notes }));
}
main().catch((error) => { console.error(error.message); process.exitCode = 1; }).finally(() => prisma.$disconnect());
