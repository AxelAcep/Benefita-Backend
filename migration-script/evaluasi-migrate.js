/**
 * TabEvaluasiPelaksanaan / TabEvaluasiTrainer -> seluruh evaluasi lama.
 * Jalankan setelah jadwal, peserta, dan master trainer selesai dimigrasikan.
 * node migration-script/evaluasi-migrate.js --dry-run
 * node migration-script/evaluasi-migrate.js
 *
 * ID sumber unik membuat pengulangan aman. Respons lama yang berulang tetap
 * disimpan per ID sumber. Nilai kosong/di luar 1–5 menjadi NULL dan dilaporkan.
 */
require("dotenv").config({ quiet: true });
const path = require("node:path");
const { PrismaClient } = require("@prisma/client");
process.env.MYSQL_DUMP ||= path.join(__dirname, "..", "old_production.sql");
const { readTable } = require("./lib/mysql-dump");
const prisma = new PrismaClient();
const clean = (value) => String(value ?? "").trim();

async function main() {
  if (process.argv.slice(2).some((arg) => arg !== "--dry-run")) {
    throw new Error("Argumen yang didukung hanya --dry-run.");
  }
  const dryRun = process.argv.includes("--dry-run");
  const sourcePelaksanaan = readTable("TabEvaluasiPelaksanaan");
  const sourceTrainer = readTable("TabEvaluasiTrainer");
  const sourceParticipants = new Map(readTable("tabpeserta").map((row) => [String(row.ID), row]));
  const [schedules, trainers, participants, existingPelaksanaan, existingTrainer] = await Promise.all([
    prisma.jadwalTraining.findMany({ select: { noJadwal: true } }),
    prisma.trainer.findMany({ select: { kode: true } }),
    prisma.pesertaTraining.findMany({ select: { id: true, noJadwal: true, nama: true, noIndukPerusahaan: true } }),
    prisma.evaluasiPelaksanaan.findMany({ select: { sumberId: true } }),
    prisma.evaluasiTrainer.findMany({ select: { sumberId: true } }),
  ]);
  if (!schedules.length || !trainers.length) throw new Error("Migrasikan jadwal dan master trainer terlebih dahulu.");
  const scheduleNumbers = new Set(schedules.map((row) => row.noJadwal));
  const trainerCodes = new Map(trainers.map((row) => [row.kode.toUpperCase(), row.kode]));
  const participantsByName = new Map();
  for (const row of participants) {
    const key = JSON.stringify([row.noJadwal, row.nama]);
    if (!participantsByName.has(key)) participantsByName.set(key, []);
    participantsByName.get(key).push(row);
  }
  const issues = [];
  function participantId(row) {
    const source = sourceParticipants.get(clean(row.NoIndukPes));
    if (!source || clean(source.PesNoJadwal) !== clean(row.NoJadwal)) return null;
    const candidates = participantsByName.get(JSON.stringify([clean(row.NoJadwal), source.PesNama || ""])) || [];
    const sameCompany = candidates.filter((item) => item.noIndukPerusahaan === clean(source.PesNoInduk));
    if (sameCompany.length === 1) return sameCompany[0].id;
    return candidates.length === 1 ? candidates[0].id : null;
  }
  function score(row, field, table) {
    const value = clean(row[field]);
    if (!value) return null;
    const number = Number(value);
    if (Number.isInteger(number) && number >= 1 && number <= 5) return number;
    issues.push({ table, id: row.ID, noJadwal: row.NoJadwal, reason: "Nilai di luar 1–5", field, value });
    return null;
  }
  function prepare(rows, table) {
    const result = [];
    for (const row of rows) {
      const noJadwal = clean(row.NoJadwal);
      if (!scheduleNumbers.has(noJadwal)) {
        issues.push({ table, id: row.ID, noJadwal, reason: "Jadwal tidak ditemukan" });
        continue;
      }
      const base = {
        sumberId: Number(row.ID), noJadwal, noIndukPesLama: clean(row.NoIndukPes),
        pesertaTrainingId: participantId(row),
      };
      if (!Number.isSafeInteger(base.sumberId) || base.sumberId < 1) throw new Error(`ID sumber tidak sah di ${table}.`);
      if (base.pesertaTrainingId == null) {
        issues.push({ table, id: row.ID, noJadwal, reason: "Peserta belum dapat dicocokkan; evaluasi tetap disimpan pada jadwal" });
      }
      if (table === "TabEvaluasiPelaksanaan") {
        result.push({
          ...base,
          nilaiSistematikaMateri: score(row, "Sistematika_materi", table),
          nilaiTampilanSlide: score(row, "Tampilan_slide", table),
          nilaiPenerapanMateri: score(row, "Penerapan_materi", table),
          nilaiAlokasiWaktu: score(row, "Alokasi_waktu", table),
          nilaiPeningkatanKompetensi: score(row, "meningkatkan_kompetensi", table),
          saranPelaksanaan: clean(row.saranPelaksanaan) || null,
        });
      } else {
        const trainerKode = trainerCodes.get(clean(row.KodeTrainer).toUpperCase());
        if (!trainerKode) {
          issues.push({ table, id: row.ID, noJadwal, reason: "Kode trainer tidak ditemukan", value: row.KodeTrainer });
          continue;
        }
        result.push({
          ...base, trainerKode,
          nilaiPenjelasan: score(row, "Penjelasan", table),
          nilaiPenguasaan: score(row, "Penguasaan", table),
          nilaiSuasana: score(row, "Suasana", table),
          saranTrainer: clean(row.saranTrainer) || null,
        });
      }
    }
    return result;
  }
  const pelaksanaan = prepare(sourcePelaksanaan, "TabEvaluasiPelaksanaan");
  const trainer = prepare(sourceTrainer, "TabEvaluasiTrainer");
  const pelaksanaanIds = new Set(existingPelaksanaan.map((row) => row.sumberId));
  const trainerIds = new Set(existingTrainer.map((row) => row.sumberId));
  const pendingPelaksanaan = pelaksanaan.filter((row) => !pelaksanaanIds.has(row.sumberId));
  const pendingTrainer = trainer.filter((row) => !trainerIds.has(row.sumberId));
  let insertedPelaksanaan = 0;
  let insertedTrainer = 0;
  if (!dryRun) {
    await prisma.$transaction(async (tx) => {
      for (let offset = 0; offset < pendingPelaksanaan.length; offset += 500) {
        const result = await tx.evaluasiPelaksanaan.createMany({ data: pendingPelaksanaan.slice(offset, offset + 500), skipDuplicates: true });
        insertedPelaksanaan += result.count;
      }
      for (let offset = 0; offset < pendingTrainer.length; offset += 500) {
        const result = await tx.evaluasiTrainer.createMany({ data: pendingTrainer.slice(offset, offset + 500), skipDuplicates: true });
        insertedTrainer += result.count;
      }
    }, { timeout: 60000 });
  }
  const reasons = {};
  for (const issue of issues) reasons[issue.reason] = (reasons[issue.reason] || 0) + 1;
  console.log(JSON.stringify({
    mode: dryRun ? "dry-run" : "apply",
    sumberPelaksanaan: sourcePelaksanaan.length, sumberTrainer: sourceTrainer.length,
    pendingPelaksanaan: pendingPelaksanaan.length, pendingTrainer: pendingTrainer.length,
    insertedPelaksanaan, insertedTrainer, temuan: reasons,
  }, null, 2));
  if (issues.length) console.table(issues);
}

if (require.main === module) {
  main().catch((error) => {
    console.error("Migrasi evaluasi gagal:", error.message);
    process.exitCode = 1;
  }).finally(() => prisma.$disconnect());
}

module.exports = { main };
