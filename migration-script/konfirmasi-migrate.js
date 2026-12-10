/**
 * tabkonfirmasi -> konfirmasi, termasuk tempat/alamat_tempat/kota yang terpisah.
 * node migration-script/konfirmasi-migrate.js [--dry-run]
 * Insert-only berdasarkan sumberId. Tidak menimpa hasil edit atau data peserta.
 * Peserta dicocokkan lewat tabpeserta asal; ID PostgreSQL bukan ID MySQL.
 * Nomor lama tetap utuh meski berulang. Baris ambigu dicatat, tidak ditebak.
 */
process.env.TZ = "Asia/Jakarta";
require("dotenv").config({ quiet: true });
const path = require("node:path");
const fs = require("node:fs");
process.env.MYSQL_DUMP ||= path.join(__dirname, "..", "old_production.sql");
const { readTable } = require("./lib/mysql-dump");
const { buildPegawaiResolver } = require("./lib/pegawai");
const { PrismaClient } = require("@prisma/client");
const prisma = new PrismaClient();
const clean = (v) => String(v ?? "").trim();
const text = (v) => clean(v).replace(/\\r\\n|\\n|\\r/g, "\n") || null;
const key = (jadwal, nama, perusahaan) => JSON.stringify([clean(jadwal), clean(nama), clean(perusahaan)]);

function date(value) {
  if (!value || !clean(value)) return null;
  const result = new Date(value);
  return Number.isFinite(result.getTime()) && result.getFullYear() >= 1990 && result.getFullYear() <= 2100 ? result : null;
}

async function main() {
  if (process.argv.slice(2).some((arg) => arg !== "--dry-run")) throw new Error("Hanya --dry-run yang didukung.");
  const dryRun = process.argv.includes("--dry-run");
  const source = readTable("tabkonfirmasi");
  const oldParticipants = new Map(readTable("tabpeserta").map((r) => [clean(r.ID), r]));
  const [participants, schedules, existing, resolver] = await Promise.all([
    prisma.pesertaTraining.findMany({ select: { id: true, nama: true, noJadwal: true, noIndukPerusahaan: true, metode: true } }),
    prisma.jadwalTraining.findMany({ select: { noJadwal: true, tglMulai: true, metode: true } }),
    prisma.konfirmasi.findMany({ select: { sumberId: true } }),
    buildPegawaiResolver(prisma),
  ]);
  const scheduleMap = new Map(schedules.map((r) => [r.noJadwal, r]));
  const existingIds = new Set(existing.map((r) => r.sumberId));
  const byIdentity = new Map();
  for (const p of participants) {
    const k = key(p.noJadwal, p.nama, p.noIndukPerusahaan);
    if (!byIdentity.has(k)) byIdentity.set(k, []);
    byIdentity.get(k).push(p);
  }
  const issues = [], pending = [];
  let alreadyExists = 0, unknownAuthor = 0;
  for (const r of source) {
    if (existingIds.has(r.id1)) { alreadyExists++; continue; }
    const reject = (reason) => issues.push({ sumberId: r.id1, reason, sumber: r });
    const old = oldParticipants.get(clean(r.IDPeserta));
    if (!old) { reject("Peserta asal tidak ditemukan"); continue; }
    const noJadwal = clean(r.noJadwal);
    if (noJadwal !== clean(old.PesNoJadwal)) { reject("Jadwal konfirmasi berbeda dari peserta asal"); continue; }
    const matches = byIdentity.get(key(noJadwal, old.PesNama, old.PesNoInduk)) || [];
    if (matches.length !== 1) { reject("Identitas peserta tidak cocok secara unik"); continue; }
    const peserta = matches[0], jadwal = scheduleMap.get(noJadwal);
    if (!jadwal) { reject("Jadwal tidak ditemukan"); continue; }
    const tanggal = date(r.KonTgl) || date(r.tglinput);
    if (!tanggal) { reject("Tanggal konfirmasi tidak valid"); continue; }
    const nomor = clean(r.nokon);
    if (!nomor) { reject("Nomor konfirmasi kosong"); continue; }
    const dibuatOlehId = resolver.resolve(r.KonOleh);
    if (!dibuatOlehId) unknownAuthor++;
    pending.push({
      sumberId: r.id1, sumber: JSON.parse(JSON.stringify(r)),
      noKonfirmasi: nomor, nomorUnik: null,
      tanggalKonfirmasi: tanggal, tanggalPelatihan: jadwal.tglMulai,
      metode: peserta.metode || jadwal.metode,
      lokasiTraining: text(r.tempat), alamatLokasi: text(r.alamat_tempat), kotaTraining: text(r.kota),
      kepada: text(r.kepada), kodePelatihan: text(r.kodepel),
      namaPeserta: text(r.nama) || peserta.nama, jabatan: text(r.jabatan), kontak: text(r.kontak),
      noIndukInstansi: peserta.noIndukPerusahaan, instansiNama: text(r.instansi),
      noJadwal, pesertaTrainingId: peserta.id, dibuatOlehId,
      createdAt: tanggal, updatedAt: tanggal,
    });
  }
  let inserted = 0;
  if (!dryRun) {
    await prisma.$transaction(async (tx) => {
      for (let i = 0; i < pending.length; i += 250) {
        inserted += (await tx.konfirmasi.createMany({ data: pending.slice(i, i + 250) })).count;
      }
    }, { timeout: 60000 });
  }
  const reasons = {};
  for (const issue of issues) reasons[issue.reason] = (reasons[issue.reason] || 0) + 1;
  const report = path.join("/tmp", "benefita-konfirmasi-migration-issues.json");
  fs.writeFileSync(report, JSON.stringify(issues, null, 2), { mode: 0o600 });
  console.log(JSON.stringify({ dryRun, source: source.length, alreadyExists, pending: pending.length, inserted, unknownAuthor, skipped: issues.length, reasons, report }, null, 2));
}

if (require.main === module) main().catch((e) => {
  console.error(e.message); process.exitCode = 1;
}).finally(() => prisma.$disconnect());
