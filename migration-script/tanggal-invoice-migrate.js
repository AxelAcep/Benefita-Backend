/**
 * Isi tanggal invoice peserta dari tabadm.tglinput pada dump MySQL.
 * Ikuti IDpeserta ke tabpeserta, lalu cocokkan nama, invoice dan jadwal
 * ke peserta hasil migrasi. Jalankan setelah pesertaMigrate.js.
 * node migration-script/tanggal-invoice-migrate.js --dry-run
 * node migration-script/tanggal-invoice-migrate.js
 *
 * Hanya mengisi tanggal yang masih kosong. SQL tidak mengubah tglUpdate peserta.
 */
require("dotenv").config({ quiet: true });
const path = require("node:path");
const { PrismaClient, Prisma } = require("@prisma/client");
process.env.MYSQL_DUMP ||= path.join(__dirname, "..", "old_production.sql");
const { readTable } = require("./lib/mysql-dump");
const prisma = new PrismaClient();

const months = new Map();
for (let month = 0; month < 12; month++) {
  for (const locale of ["id-ID", "en-US"]) {
    const label = new Intl.DateTimeFormat(locale, { month: "long", timeZone: "UTC" })
      .format(new Date(Date.UTC(2026, month, 1))).toLowerCase();
    months.set(label, month + 1);
  }
}

function parseInvoiceDate(value) {
  const text = String(value ?? "").trim();
  const named = text.match(/^(\d{1,2})\s*([a-z]+)\s+(\d{4})$/i);
  const slash = text.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  let day, month, year;
  if (named) {
    day = Number(named[1]);
    month = months.get(named[2].toLowerCase());
    year = Number(named[3]);
  } else if (slash) {
    // Format ekspor lama memakai M/D/YYYY, misalnya 3/13/2013.
    month = Number(slash[1]);
    day = Number(slash[2]);
    year = Number(slash[3]);
  } else {
    return null;
  }
  const date = new Date(Date.UTC(year, month - 1, day));
  if (year < 1900 || year > 2100 || date.getUTCFullYear() !== year ||
      date.getUTCMonth() + 1 !== month || date.getUTCDate() !== day) return null;
  return date.toISOString().slice(0, 10);
}

async function main() {
  if (process.argv.slice(2).some((arg) => arg !== "--dry-run")) {
    throw new Error("Argumen yang didukung hanya --dry-run.");
  }
  const dryRun = process.argv.includes("--dry-run");
  const invoices = new Map();
  const conflicts = new Set();
  const invalid = [];
  const sourceParticipants = new Map(readTable("tabpeserta").map((row) => [String(row.ID), row]));
  let unmatched = 0;
  for (const row of readTable("tabadm")) {
    const noInvoice = String(row.noinv ?? "").trim();
    const noJadwal = String(row.admNoJadwal ?? "").trim();
    if (!noInvoice || !noJadwal) continue;
    const tanggal = parseInvoiceDate(row.tglinput);
    if (!tanggal) {
      invalid.push({ id: row.id1, noInvoice, tanggal: row.tglinput });
      continue;
    }
    const participant = sourceParticipants.get(String(row.IDpeserta ?? "").trim());
    if (!participant || String(participant.PesNoJadwal).trim() !== noJadwal ||
        String(participant.Pesinvoice ?? "").trim() !== noInvoice) {
      unmatched++;
      continue;
    }
    const nama = String(participant.PesNama ?? "");
    const key = JSON.stringify([noJadwal, noInvoice, nama]);
    if (invoices.has(key) && invoices.get(key).tanggal !== tanggal) conflicts.add(key);
    invoices.set(key, { noJadwal, noInvoice, nama, tanggal });
  }
  const plans = [...invoices].filter(([key]) => !conflicts.has(key)).map(([, row]) => row);
  let participants = 0;
  // Batasi jumlah parameter per kueri. Setiap batch bisa diulang setelah gagal.
  for (let offset = 0; offset < plans.length; offset += 500) {
    const values = Prisma.join(plans.slice(offset, offset + 500).map((row) =>
      Prisma.sql`(${row.noJadwal}::text, ${row.noInvoice}::text, ${row.nama}::text, ${row.tanggal}::date)`));
    if (dryRun) {
      const rows = await prisma.$queryRaw`
        SELECT COUNT(*)::int AS total FROM "benefita"."peserta_training" AS peserta
        JOIN (VALUES ${values}) AS sumber(jadwal, invoice, nama, tanggal)
          ON peserta."noJadwal" = sumber.jadwal AND peserta."noInvoice" = sumber.invoice
          AND peserta.nama = sumber.nama
        WHERE peserta."tanggalInvoice" IS NULL`;
      participants += rows[0].total;
    } else {
      participants += await prisma.$executeRaw`
        UPDATE "benefita"."peserta_training" AS peserta
        SET "tanggalInvoice" = sumber.tanggal
        FROM (VALUES ${values}) AS sumber(jadwal, invoice, nama, tanggal)
        WHERE peserta."noJadwal" = sumber.jadwal AND peserta."noInvoice" = sumber.invoice
          AND peserta.nama = sumber.nama
          AND peserta."tanggalInvoice" IS NULL`;
    }
  }
  console.log(JSON.stringify({ mode: dryRun ? "dry-run" : "apply", invoiceValid: plans.length, peserta: participants, tanggalTidakValid: invalid.length, relasiTidakCocok: unmatched, konflik: conflicts.size }, null, 2));
  if (invalid.length) console.table(invalid);
  if (conflicts.size) console.log("Tanggal invoice bentrok, dilewati:", [...conflicts]);
}

if (require.main === module) {
  main().catch((error) => {
    console.error("Migrasi tanggal invoice gagal:", error.message);
    process.exitCode = 1;
  }).finally(() => prisma.$disconnect());
}

module.exports = { parseInvoiceDate };
