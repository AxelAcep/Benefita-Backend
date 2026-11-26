/** tabdaily -> DailyActivity. Idempotent, tidak menimpa suntingan daily yang sudah diimpor.
 * node migration-script/daily-migrate.js [--dry-run]
 * Waktu DATETIME MySQL adalah WIB, bukan UTC. SumberId menjaga identitas baris asli.
 */
process.env.TZ = 'Asia/Jakarta';
require('dotenv').config({ quiet: true });
const path = require('node:path');
process.env.MYSQL_DUMP ||= path.join(__dirname, '..', 'old_production.sql');
const { readTable } = require('./lib/mysql-dump');
const { buildPegawaiResolver } = require('./lib/pegawai');
const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();
const text = value => String(value ?? '');
const localDate = date => [date.getFullYear(), String(date.getMonth()+1).padStart(2,'0'), String(date.getDate()).padStart(2,'0')].join('-');
async function main() {
  const source = readTable('tabdaily');
  const companies = new Set((await prisma.tabPerusahaan.findMany({ select: { noInduk: true } })).map(r => r.noInduk));
  const existing = new Set((await prisma.dailyActivity.findMany({ where: { sumberId: { not: null } }, select: { sumberId: true } })).map(r => r.sumberId));
  const resolver = await buildPegawaiResolver(prisma);
  const pending = [];
  const summary = { source: source.length, existing: 0, pending: 0, inserted: 0, missingCompany: 0, invalidDate: 0, unresolvedEmployee: 0 };
  const missingCompanies = {};
  for (const row of source) {
    if (existing.has(row.no)) { summary.existing++; continue; }
    const perusahaanId = text(row['0NO_INDUK']).trim();
    if (!companies.has(perusahaanId)) { summary.missingCompany++; missingCompanies[perusahaanId] = (missingCompanies[perusahaanId] || 0)+1; continue; }
    if (!(row.time instanceof Date) || !Number.isFinite(row.time.getTime())) { summary.invalidDate++; continue; }
    const pegawaiId = resolver.resolve(row.followup);
    if (!pegawaiId) summary.unresolvedEmployee++;
    pending.push({
      id: `mysql-daily-${row.no}`, sumberId: row.no, perusahaanId, pegawaiId,
      nama: text(row.Nama), kontak: text(row.Kontak), followUp: text(row.followup),
      jenisTraining: text(row.jenis_training), keterangan: text(row.Ket), kategori: text(row.category),
      inout: text(row.InOut1), tanggal: localDate(row.time), perusahaan: text(row.Instansi),
      createdAt: row.time, updatedAt: row.time,
    });
  }
  summary.pending = pending.length;
  if (!process.argv.includes('--dry-run')) {
    for (let i=0; i<pending.length; i+=1000) {
      const result = await prisma.dailyActivity.createMany({ data: pending.slice(i,i+1000), skipDuplicates: true });
      summary.inserted += result.count;
    }
  }
  console.log(JSON.stringify({ ...summary, missingCompanies }, null, 2));
}
main().catch(error => { console.error(error); process.exitCode = 1; }).finally(() => prisma.$disconnect());
