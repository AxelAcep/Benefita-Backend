/**
 * tabpesfinal -> rekap sertifikat seluruh jadwal.
 * Jalankan setelah migrasi master untuk melengkapi relasi jadwal/perusahaan.
 * node migration-script/sertifikat-migrate.js --dry-run
 * node migration-script/sertifikat-migrate.js
 *
 * Mempertahankan snapshot nama/instansi dari peserta final. SumberId unik
 * membuat pengulangan aman dan mempertahankan suntingan nomor sertifikat.
 * Metadata peserta yang kosong dilengkapi tanpa mengubah updatedAt. Riwayat
 * tanpa jadwal yang cocok tetap diarsipkan dengan kode/periode sumber.
 */
require("dotenv").config({ quiet: true });
const path = require("node:path");
const { PrismaClient, Prisma } = require("@prisma/client");
process.env.MYSQL_DUMP ||= path.join(__dirname, "..", "old_production.sql");
const { readTable } = require("./lib/mysql-dump");
const prisma = new PrismaClient();
const clean = (value) => String(value ?? "").trim();
const METADATA_FIELDS = [
  "noJadwal", "noJadwalLama", "noIndukPerusahaan", "noIndukPerusahaanLama",
  "pesertaTrainingId", "jabatan", "statusKaryawan", "kodePelatihan", "periodePelatihan", "tanggalPelatihan",
];

async function main() {
  if (process.argv.slice(2).some((arg) => arg !== "--dry-run")) throw new Error("Argumen yang didukung hanya --dry-run.");
  const dryRun = process.argv.includes("--dry-run");
  const source = readTable("tabpesfinal");
  const sourceParticipants = new Map(readTable("tabpeserta").map((row) => [String(row.ID), row]));
  const [schedules, participants, existing, companies] = await Promise.all([
    prisma.jadwalTraining.findMany({ select: { noJadwal: true } }),
    prisma.pesertaTraining.findMany({ select: { id: true, nama: true, noJadwal: true, noIndukPerusahaan: true } }),
    prisma.sertifikatPelatihan.findMany({
      select: { id: true, sumberId: true, ...Object.fromEntries(METADATA_FIELDS.map((field) => [field, true])) },
    }),
    prisma.tabPerusahaan.findMany({ select: { noInduk: true } }),
  ]);
  const scheduleNumbers = new Set(schedules.map((row) => row.noJadwal));
  const companyNumbers = new Set(companies.map((row) => row.noInduk));
  const existingBySource = new Map(existing.filter((row) => row.sumberId != null).map((row) => [row.sumberId, row]));
  const byName = new Map();
  for (const row of participants) {
    const key = JSON.stringify([row.noJadwal, clean(row.nama)]);
    if (!byName.has(key)) byName.set(key, []);
    byName.get(key).push(row);
  }
  function participantId(row, noJadwal) {
    const sourceParticipant = sourceParticipants.get(clean(row.PefNopeserta));
    const sameSchedule = sourceParticipant && clean(sourceParticipant.PesNoJadwal) === noJadwal;
    const nama = sameSchedule ? sourceParticipant.PesNama : row.PefNama;
    const noInduk = sameSchedule ? sourceParticipant.PesNoInduk : row["0NO_INDUK"];
    const candidates = byName.get(JSON.stringify([noJadwal, clean(nama)])) || [];
    const sameCompany = candidates.filter((item) => item.noIndukPerusahaan === clean(noInduk));
    if (sameCompany.length === 1) return sameCompany[0].id;
    return candidates.length === 1 ? candidates[0].id : null;
  }
  const plans = [];
  const updates = [];
  const issues = [];
  for (const row of source) {
    const noJadwalLama = clean(row.PefNoJadwal) || null;
    const noJadwal = scheduleNumbers.has(noJadwalLama) ? noJadwalLama : null;
    const noIndukPerusahaanLama = clean(row["0NO_INDUK"]) || null;
    const noIndukPerusahaan = companyNumbers.has(noIndukPerusahaanLama) ? noIndukPerusahaanLama : null;
    const sumberId = Number(row.PefID);
    if (!Number.isSafeInteger(sumberId) || sumberId < 1) throw new Error("ID peserta final pada dump tidak valid.");
    if (!clean(row.PefNama)) {
      issues.push({ sumberId, noJadwalLama, reason: "Nama kosong" });
      continue;
    }
    if (!noJadwal) issues.push({ sumberId, noJadwalLama, reason: "Jadwal lama belum tersedia; riwayat tetap diarsipkan" });
    if (!noIndukPerusahaan) issues.push({ sumberId, noIndukPerusahaanLama, reason: "Perusahaan belum cocok; kode asal tetap disimpan" });
    const pesertaTrainingId = noJadwal ? participantId(row, noJadwal) : null;
    if (noJadwal && pesertaTrainingId == null) {
      issues.push({ sumberId, noJadwal, reason: "Peserta belum cocok; sertifikat tetap disimpan pada jadwal" });
    }
    const metadata = {
      noJadwal, noJadwalLama, noIndukPerusahaan, noIndukPerusahaanLama, pesertaTrainingId,
      jabatan: clean(row.PefJabatan) || null,
      statusKaryawan: clean(row.StatusKaryawan) || null,
      kodePelatihan: clean(row.PefKode) || null,
      periodePelatihan: clean(row.PefTanggal) || null,
      tanggalPelatihan: clean(row.PefTglPelatihan) || null,
    };
    const current = existingBySource.get(sumberId);
    if (current) {
      if (METADATA_FIELDS.some((field) => current[field] == null && metadata[field] != null)) {
        updates.push({ id: current.id, ...metadata });
      }
      continue;
    }
    plans.push({
      sumberId, ...metadata,
      nama: clean(row.PefNama), instansi: clean(row.PefInstansi) || null,
      noSertifikat: clean(row.PefNoSertif2) || null,
      noReg: clean(row.no_Reg_Uji) || null,
      ujian: clean(row.PefStatUji) || null,
    });
  }
  let inserted = 0;
  let updated = 0;
  if (!dryRun) {
    await prisma.$transaction(async (tx) => {
      for (let offset = 0; offset < plans.length; offset += 500) {
        const result = await tx.sertifikatPelatihan.createMany({ data: plans.slice(offset, offset + 500), skipDuplicates: true });
        inserted += result.count;
      }
      for (let offset = 0; offset < updates.length; offset += 500) {
        const values = Prisma.join(updates.slice(offset, offset + 500).map((row) => Prisma.sql`(
          ${row.id}::integer, ${row.noJadwal}::text, ${row.noJadwalLama}::text,
          ${row.noIndukPerusahaan}::text, ${row.noIndukPerusahaanLama}::text,
          ${row.pesertaTrainingId}::integer, ${row.jabatan}::text,
          ${row.statusKaryawan}::text, ${row.kodePelatihan}::text, ${row.periodePelatihan}::text,
          ${row.tanggalPelatihan}::text
        )`));
        updated += await tx.$executeRaw`
          UPDATE "benefita"."sertifikat_pelatihan" AS target SET
            "noJadwal" = COALESCE(target."noJadwal", sumber.jadwal),
            "noJadwalLama" = COALESCE(target."noJadwalLama", sumber.jadwal_lama),
            "noIndukPerusahaan" = COALESCE(target."noIndukPerusahaan", sumber.perusahaan),
            "noIndukPerusahaanLama" = COALESCE(target."noIndukPerusahaanLama", sumber.perusahaan_lama),
            "pesertaTrainingId" = COALESCE(target."pesertaTrainingId", sumber.peserta),
            "jabatan" = COALESCE(target."jabatan", sumber.jabatan),
            "statusKaryawan" = COALESCE(target."statusKaryawan", sumber.status),
            "kodePelatihan" = COALESCE(target."kodePelatihan", sumber.kode),
            "periodePelatihan" = COALESCE(target."periodePelatihan", sumber.periode),
            "tanggalPelatihan" = COALESCE(target."tanggalPelatihan", sumber.tanggal)
          FROM (VALUES ${values}) AS sumber(id, jadwal, jadwal_lama, perusahaan, perusahaan_lama, peserta, jabatan, status, kode, periode, tanggal)
          WHERE target.id = sumber.id`;
      }
    }, { timeout: 60000 });
  }
  const reasons = {};
  for (const issue of issues) reasons[issue.reason] = (reasons[issue.reason] || 0) + 1;
  console.log(JSON.stringify({ mode: dryRun ? "dry-run" : "apply", sumber: source.length, pending: plans.length, pendingMetadata: updates.length, inserted, updated, temuan: reasons }, null, 2));
  if (issues.length) {
    console.table(issues.slice(0, 20));
    if (issues.length > 20) console.log(`Ditampilkan 20 dari ${issues.length} temuan; seluruh jumlah tercantum pada ringkasan.`);
  }
}

if (require.main === module) {
  main().catch((error) => {
    console.error("Migrasi sertifikat gagal:", error.message);
    process.exitCode = 1;
  }).finally(() => prisma.$disconnect());
}

module.exports = { main };
