/**
 * tabkalendar -> trainer jadwal dan penugasan trainer per hari, semua jadwal.
 * Jalankan setelah jadwal-migrate.js dan trainerData.js.
 *
 * node migration-script/kalender-trainer-migrate.js --dry-run
 * node migration-script/kalender-trainer-migrate.js
 *
 * Membaca .env dan dump November secara default. DATABASE_URL dan MYSQL_DUMP
 * bisa ditimpa lewat environment. Tidak menghapus penugasan yang sudah ada.
 * Setiap jadwal disimpan dalam satu transaksi dan aman diproses ulang.
 */
require("dotenv").config({ quiet: true });
const path = require("node:path");
const { PrismaClient } = require("@prisma/client");

process.env.MYSQL_DUMP ||= path.join(__dirname, "..", "old_production.sql");
const { readTable, DUMP_FILE } = require("./lib/mysql-dump");

const prisma = new PrismaClient();
const DAYS = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];
const DAY_MS = 24 * 60 * 60 * 1000;
const clean = (value) => String(value ?? "").trim();

// Tanggal dari dump dibaca sebagai waktu lokal oleh mysql-dump.js.
function calendarDate(value) {
  if (!(value instanceof Date) || Number.isNaN(value.getTime())) return null;
  return new Date(Date.UTC(value.getFullYear(), value.getMonth(), value.getDate()));
}

// Jadwal hasil migrasi menyimpan tengah malam WIB sebagai 17:00 UTC.
function scheduleDate(value) {
  if (!value) return null;
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta", year: "numeric", month: "2-digit", day: "2-digit",
  }).format(value);
}

async function main() {
  const dryRun = process.argv.includes("--dry-run");
  const unknownArgs = process.argv.slice(2).filter((arg) => arg !== "--dry-run");
  if (unknownArgs.length) throw new Error(`Argumen tidak dikenal: ${unknownArgs.join(" ")}`);

  const source = readTable("tabkalendar");
  const [schedules, trainers] = await Promise.all([
    prisma.jadwalTraining.findMany({
      select: { id: true, noJadwal: true, kodePelatihan: true, tglMulai: true, tglSelesai: true, trainer: true },
    }),
    prisma.trainer.findMany({ select: { kode: true } }),
  ]);
  if (!schedules.length || !trainers.length) {
    throw new Error("Jadwal atau master trainer kosong. Migrasikan keduanya terlebih dahulu.");
  }
  const scheduleByNumber = new Map(schedules.map((row) => [row.noJadwal, row]));
  const trainerByCode = new Map(trainers.map((row) => [row.kode.toUpperCase(), row.kode]));
  const plans = new Map();
  const issues = [];
  let filledDays = 0;

  // Siapkan seluruh data sebelum menulis. Nilai bebas yang belum dikenal tetap
  // dibawa ke field trainer jadwal dan dilaporkan, tanpa membuat master palsu.
  for (const row of source) {
    const assignments = DAYS.filter((day) => clean(row[`KalTnr${day}`]));
    if (!assignments.length) continue;
    filledDays += assignments.length;
    const noJadwal = clean(row.KalNoJadwal);
    const schedule = scheduleByNumber.get(noJadwal);
    if (!schedule || clean(row.KalKode).toUpperCase() !== schedule.kodePelatihan.toUpperCase()) {
      issues.push({ noJadwal, kalId: row.KalID, reason: "Jadwal tidak ada atau kode pelatihan berbeda" });
      continue;
    }
    if (!plans.has(noJadwal)) {
      plans.set(noJadwal, { schedule, raw: new Set(), codes: new Set(), days: new Map() });
    }
    const plan = plans.get(noJadwal);
    const start = calendarDate(row.KalTglMulai);
    const rangeStart = scheduleDate(schedule.tglMulai);
    const rangeEnd = scheduleDate(schedule.tglSelesai);

    for (const day of assignments) {
      const raw = clean(row[`KalTnr${day}`]);
      // Beberapa sel berisi dua kode, misalnya "NK ; MA".
      const values = raw.split(/[,;\/+&]+/).map(clean).filter(Boolean);
      for (const value of values) {
        const code = trainerByCode.get(value.toUpperCase());
        plan.raw.add(code || value);
        if (!code) {
          issues.push({ noJadwal, kalId: row.KalID, day, value, reason: "Kode trainer belum dikenal" });
          continue;
        }
        plan.codes.add(code);
        if (!start || !rangeStart || !rangeEnd) {
          issues.push({ noJadwal, kalId: row.KalID, day, value, reason: "Tanggal jadwal atau kalender kosong" });
          continue;
        }
        const offset = (DAYS.indexOf(day) - start.getUTCDay() + 7) % 7;
        const date = new Date(start.getTime() + offset * DAY_MS).toISOString().slice(0, 10);
        if (date < rangeStart || date > rangeEnd) {
          issues.push({ noJadwal, kalId: row.KalID, day, date, reason: "Tanggal trainer di luar rentang jadwal" });
          continue;
        }
        if (!plan.days.has(date)) plan.days.set(date, new Set());
        plan.days.get(date).add(code);
      }
    }
  }

  const summary = {
    mode: dryRun ? "dry-run" : "apply",
    dump: DUMP_FILE,
    barisKalender: source.length,
    hariBerisiTrainer: filledDays,
    jadwalDiproses: plans.size,
    relasiJadwalDirencanakan: 0,
    relasiHarianDirencanakan: 0,
    fieldTrainerDiisi: 0,
    relasiJadwalDitambah: 0,
    relasiHarianDitambah: 0,
  };

  for (const plan of plans.values()) {
    summary.relasiJadwalDirencanakan += plan.codes.size;
    for (const codes of plan.days.values()) summary.relasiHarianDirencanakan += codes.size;
    if (dryRun) continue;
    const result = await prisma.$transaction(async (tx) => {
      const updated = await tx.jadwalTraining.updateMany({
        where: { id: plan.schedule.id, OR: [{ trainer: null }, { trainer: "" }] },
        data: { trainer: [...plan.raw].join(", ") },
      });
      const linked = await tx.trainerOnJadwal.createMany({
        data: [...plan.codes].map((trainerKode) => ({ jadwalId: plan.schedule.id, trainerKode })),
        skipDuplicates: true,
      });
      let dailyCount = 0;
      for (const [date, codes] of plan.days) {
        const tanggal = new Date(`${date}T00:00:00.000Z`);
        const hari = await tx.jadwalTrainingHari.upsert({
          where: { jadwalId_tanggal: { jadwalId: plan.schedule.id, tanggal } },
          update: {},
          create: { jadwalId: plan.schedule.id, tanggal },
        });
        const daily = await tx.trainerOnJadwalHari.createMany({
          data: [...codes].map((trainerKode) => ({ jadwalHariId: hari.id, trainerKode })),
          skipDuplicates: true,
        });
        dailyCount += daily.count;
      }
      return { updated: updated.count, linked: linked.count, dailyCount };
    });
    summary.fieldTrainerDiisi += result.updated;
    summary.relasiJadwalDitambah += result.linked;
    summary.relasiHarianDitambah += result.dailyCount;
  }

  console.log(JSON.stringify(summary, null, 2));
  console.log(`Temuan yang perlu diperiksa: ${issues.length}`);
  // Cetak semua temuan agar setiap jadwal yang belum lengkap dapat ditelusuri.
  if (issues.length) console.table(issues);
}

if (require.main === module) {
  main().catch((error) => {
    console.error("Migrasi trainer kalender gagal:", error.message);
    process.exitCode = 1;
  }).finally(() => prisma.$disconnect());
}

module.exports = { main };
