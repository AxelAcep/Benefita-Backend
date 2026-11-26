/** Isi metadata yang kosong saja; tidak menimpa unggahan/edit pengguna.
 * node migration-script/judul-metadata-repair.js [--dry-run]
 * Batch = nomor terbesar yang tercatat di tabBatch/tabjadwal per kode.
 * Brosur = Judjpg, cadangan JudjpgWA. File_Pel bukan sumber brosur.
 */
require("dotenv").config({ quiet:true });
process.env.MYSQL_DUMP ||= require("node:path").join(__dirname,"..","old_production.sql");
const { readTable } = require("./lib/mysql-dump");
const { getJudulMetadata,key } = require("./lib/judul-metadata");
const { PrismaClient } = require("@prisma/client");
const prisma = new PrismaClient();
async function main() {
  if (process.argv.slice(2).some((v) => v !== "--dry-run")) throw Error("Argumen tidak valid.");
  const source = getJudulMetadata(readTable), rows = await prisma.judulTraining.findMany();
  const changes = [], summary = { judul:rows.length,batchFilled:0,brosurFilled:0,placeholderCleared:0,updated:0,concurrentSkipped:0 };
  for (const row of rows) {
    const metadata = source.get(key(row.kode));
    if (!metadata) continue;
    const batch = row.batch === 0 ? metadata.batch : row.batch;
    // Satu-satunya File_Pel berisi YOGI: teks nama, bukan path berkas.
    const oldPlaceholder = Boolean(row.brosur && row.brosur === metadata.filePelLama && !/[/.]/.test(row.brosur));
    const brosur = !row.brosur || oldPlaceholder ? metadata.brosur : row.brosur;
    if (batch !== row.batch) summary.batchFilled++;
    if (brosur !== row.brosur && brosur) summary.brosurFilled++;
    if (oldPlaceholder && !brosur) summary.placeholderCleared++;
    if (batch !== row.batch || brosur !== row.brosur) changes.push({row,batch,brosur});
  }
  const dryRun = process.argv.includes("--dry-run");
  if (!dryRun) await prisma.$transaction(async(tx) => {
    for (const {row,batch,brosur} of changes) {
      const count = await tx.$executeRaw`UPDATE "benefita"."judul_training" SET batch=${batch}, brosur=${brosur}
        WHERE id=${row.id} AND batch=${row.batch} AND brosur IS NOT DISTINCT FROM ${row.brosur}::text`;
      summary.updated+=count;
      if (!count) summary.concurrentSkipped++;
    }
  });
  console.log(JSON.stringify({dryRun,pending:changes.length,...summary}));
}
main().catch((e) => { console.error(e.message);process.exitCode=1; }).finally(() => prisma.$disconnect());
