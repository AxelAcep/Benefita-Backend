/** tabSurat + tabSurat_Marketing -> register surat. Insert-only sumberKey.
 * node migration-script/surat-migrate.js [--dry-run]
 * Sender tak cocok tetap nama sumber, tidak diberi identitas cadangan.
 */
process.env.TZ = "Asia/Jakarta";
require("dotenv").config({ quiet: true });
process.env.MYSQL_DUMP ||= require("node:path").join(__dirname,"..","old_production.sql");
const { readTable } = require("./lib/mysql-dump");
const { buildPegawaiResolver } = require("./lib/pegawai");
const { PrismaClient } = require("@prisma/client");
const prisma = new PrismaClient();
const clean = (v) => String(v ?? "").trim();
async function main() {
  if (process.argv.slice(2).some((x) => x !== "--dry-run")) throw Error("Argumen tidak valid.");
  const resolver = await buildPegawaiResolver(prisma);
  const companies = new Set((await prisma.tabPerusahaan.findMany({ select: { noInduk:true } })).map((r)=>r.noInduk));
  const current = await prisma.permintaanNomorSurat.findMany({ select: { sumberKey:true, noSurat:true } });
  const existing = new Set(current.map((r)=>r.sumberKey)), numbers = new Set(current.map((r)=>r.noSurat));
  const rows = [], stats = { source:0, existing:0, inserted:0, unmappedSender:0, duplicateNumber:0, umum:0, marketing:0, lsp:0 };
  for (const [table, defaultType] of [["tabSurat","umum"],["tabSurat_Marketing","marketing"]]) {
    for (const r of readTable(table)) {
      stats.source++;
      const sumberKey = `${table}:${r.id_Surat}`, noSurat = clean(r.no_Surat);
      const tipe = /LSP/i.test(noSurat) ? "lsp" : defaultType;
      stats[tipe]++;
      if (existing.has(sumberKey)) { stats.existing++; continue; }
      if (!noSurat || noSurat.length>100 || !(r.date_Surat instanceof Date) || !Number.isFinite(r.date_Surat.getTime())) throw Error(`Data sumber ${sumberKey} tidak valid.`);
      const pengirimId = resolver.resolve(r.pengirim_Surat), noInduk = clean(r.NO_INDUK);
      if (!pengirimId) stats.unmappedSender++;
      const duplicate = numbers.has(noSurat);
      if (duplicate) stats.duplicateNumber++;
      numbers.add(noSurat);
      rows.push({ sumberKey, sumber:JSON.parse(JSON.stringify(r)), noSurat, nomorUnik:duplicate ? null : noSurat,
        tipe, keterangan:clean(r.keterangan_Surat)||null, tanggalKirim:r.date_Surat,
        tujuanNoInduk:companies.has(noInduk)?noInduk:null, tujuanNama:clean(r.tujuan_Surat)||null,
        pengirimId, pengirimNama:clean(r.pengirim_Surat)||null, createdAt:r.date_Surat, updatedAt:r.date_Surat });
    }
  }
  const dryRun = process.argv.includes("--dry-run");
  if (!dryRun && rows.length) stats.inserted=(await prisma.permintaanNomorSurat.createMany({data:rows})).count;
  console.log(JSON.stringify({ dryRun,...stats,pending:rows.length }));
}
main().catch((e)=>{console.error(e.message);process.exitCode=1;}).finally(()=>prisma.$disconnect());
