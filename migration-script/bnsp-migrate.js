/** tabel_RekapPesertaUji -> arsip rekap uji. Insert-only, aman diulang.
 * node migration-script/bnsp-migrate.js [--dry-run]
 * id MySQL tidak unik (1172 muncul dua kali): gabungkan id + ID_pesUji.
 * Relasi perusahaan hanya kode persis setelah trim, tanpa menebak nama.
 */
process.env.TZ = "Asia/Jakarta";
require("dotenv").config({ quiet: true });
const path = require("node:path");
process.env.MYSQL_DUMP ||= path.join(__dirname, "..", "old_production.sql");
const { readTable } = require("./lib/mysql-dump");
const { PrismaClient } = require("@prisma/client");
const prisma = new PrismaClient();
const clean = (value) => String(value ?? "").trim();

async function main() {
  if (process.argv.slice(2).some((arg) => arg !== "--dry-run")) throw new Error("Argumen tidak dikenal.");
  const dryRun = process.argv.includes("--dry-run");
  const source = readTable("tabel_RekapPesertaUji");
  const companies = new Set((await prisma.tabPerusahaan.findMany({ select: { noInduk: true } })).map((r) => r.noInduk));
  const existing = new Set((await prisma.rekapPesertaUji.findMany({ select: { sumberKey: true } })).map((r) => r.sumberKey));
  const seen = new Set();
  const missingCompanies = {};
  const pending = [];
  for (const row of source) {
    const sumberId = Number(row.id);
    if (!Number.isSafeInteger(sumberId) || sumberId < 1) throw new Error("ID sumber tidak valid.");
    const sumberKey = `${sumberId}:${clean(row.ID_pesUji)}`;
    if (seen.has(sumberKey)) throw new Error(`Kunci sumber berulang: ${sumberKey}`);
    seen.add(sumberKey);
    const noIndukLama = clean(row["0NO_INDUK"]) || null;
    const perusahaanId = companies.has(noIndukLama) ? noIndukLama : null;
    if (!perusahaanId) missingCompanies[noIndukLama ?? "(kosong)"] = (missingCompanies[noIndukLama ?? "(kosong)"] || 0) + 1;
    if (existing.has(sumberKey)) continue;
    pending.push({
      sumberKey, sumberId, perusahaanId, noIndukLama,
      pesertaPelatihanLama: clean(row.ID_pesPel) || null,
      kodePelatihan: clean(row.KodePel).toUpperCase(),
      statusSertifikat: clean(row.sertifikat) || null,
      sumber: JSON.parse(JSON.stringify(row)),
    });
  }
  let inserted = 0;
  if (!dryRun) {
    await prisma.$transaction(async (tx) => {
      for (let offset = 0; offset < pending.length; offset += 500) {
        const result = await tx.rekapPesertaUji.createMany({ data: pending.slice(offset, offset + 500), skipDuplicates: true });
        inserted += result.count;
      }
    }, { timeout: 30000 });
  }
  console.log(JSON.stringify({ dryRun, source: source.length, existing: source.length - pending.length, pending: pending.length, inserted, missingCompanies }, null, 2));
}
main().catch((error) => { console.error(error.message); process.exitCode = 1; }).finally(() => prisma.$disconnect());
