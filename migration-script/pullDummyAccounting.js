/**
 * Tarik data DUMMY/demo modul Keuangan (Akun, JurnalTransaksi, JurnalBaris,
 * RequestKeuangan) dari DB Postgres lama (`benefita`, hasil seed-finance-lengkap.js
 * — SEMUA ANGKA DUMMY, lihat komentar di file itu) ke DB baru (`benefita_new`),
 * SEBAGAI TAMBAHAN di samping 45 Akun + 4069 JurnalTransaksi hasil migrasi nyata
 * dari TableNeraca (neracaToJurnal.js) — tidak menimpa / menghapus apa pun.
 *
 * Supaya gak bentrok:
 *   - Akun.kode di-prefix "DMY-" + nama disuffix " (Dummy)"
 *   - Pegawai aktor dummy (Budi Santoso, Axel Putra — gak ada di data real)
 *     dibikin sebagai Pegawai baru di benefita_new, nip di-prefix __dummy__
 *     biar jelas bukan pegawai asli.
 *   - noJurnal lama format "JRN/202601/0001" (dicek: tidak bentrok sama sekali
 *     dengan prefix "MIGLM-" punya data real)
 *
 * Guard idempotency: skip kalau udah pernah ditarik sebelumnya (cek kode
 * "DMY-%" di Akun).
 */
const { PrismaClient } = require("@prisma/client");

const OLD_DB_URL = process.env.OLD_DATABASE_URL;
const NEW_DB_URL = process.env.DATABASE_URL;

if (!OLD_DB_URL || !NEW_DB_URL) {
  console.error("❌ Butuh OLD_DATABASE_URL (sumber) dan DATABASE_URL (tujuan).");
  process.exit(1);
}

const oldDb = new PrismaClient({ datasources: { db: { url: OLD_DB_URL } } });
const newDb = new PrismaClient({ datasources: { db: { url: NEW_DB_URL } } });

async function main() {
  const guard = await newDb.akun.count({ where: { kode: { startsWith: "DMY-" } } });
  if (guard > 0) {
    console.error(`❌ Udah ada ${guard} akun "DMY-*" di DB tujuan. Udah pernah ditarik. Stop.`);
    process.exit(1);
  }

  // ── 1. Pegawai aktor dummy ──────────────────────────────────────────
  console.log("📥 Resolving/membuat pegawai aktor dummy...");
  const oldPegawaiIds = new Set();
  for (const row of await oldDb.jurnalTransaksi.findMany({ where: { createdBy: { not: null } }, select: { createdBy: true }, distinct: ["createdBy"] })) {
    oldPegawaiIds.add(row.createdBy);
  }
  for (const row of await oldDb.requestKeuangan.findMany({ select: { requestedBy: true, approvedBy: true } })) {
    if (row.requestedBy) oldPegawaiIds.add(row.requestedBy);
    if (row.approvedBy) oldPegawaiIds.add(row.approvedBy);
  }

  const pegawaiIdMap = new Map(); // old Pegawai.id -> new Pegawai.id
  for (const oldId of oldPegawaiIds) {
    const oldPegawai = await oldDb.pegawai.findUnique({ where: { id: oldId } });
    if (!oldPegawai) continue;

    let newPegawai = await newDb.pegawai.findFirst({ where: { nama: oldPegawai.nama } });
    if (!newPegawai) {
      newPegawai = await newDb.pegawai.create({
        data: {
          nama: oldPegawai.nama,
          nip: `__dummy__${oldId}`,
          jabatan: oldPegawai.jabatan,
          departemen: oldPegawai.departemen,
        },
      });
      console.log(`  + Pegawai dummy dibuat: ${newPegawai.nama}`);
    }
    pegawaiIdMap.set(oldId, newPegawai.id);
  }

  // ── 2. Akun ──────────────────────────────────────────────────────────
  console.log("📥 Copy Akun...");
  const oldAkunList = await oldDb.akun.findMany({ orderBy: { id: "asc" } });
  const akunIdMap = new Map(); // old Akun.id -> new Akun.id
  for (const a of oldAkunList) {
    const created = await newDb.akun.create({
      data: {
        kode: a.kode ? `DMY-${a.kode}` : null,
        nama: `${a.nama} (Dummy)`,
        jenis: a.jenis,
        saldoAwal: a.saldoAwal,
        isActive: a.isActive,
        isKasBank: a.isKasBank,
        kategori: a.kategori,
      },
    });
    akunIdMap.set(a.id, created.id);
  }
  console.log(`✅ ${akunIdMap.size} Akun dummy ter-copy.`);

  // ── 3. JurnalTransaksi + JurnalBaris ────────────────────────────────
  console.log("📥 Copy JurnalTransaksi + JurnalBaris...");
  const oldJurnalList = await oldDb.jurnalTransaksi.findMany({
    orderBy: { id: "asc" },
    include: { baris: true },
  });
  const jurnalIdMap = new Map(); // old JurnalTransaksi.id -> new id
  let jCount = 0;
  let jFail = 0;
  for (const j of oldJurnalList) {
    try {
      const created = await newDb.jurnalTransaksi.create({
        data: {
          noJurnal: j.noJurnal,
          tanggal: j.tanggal,
          deskripsi: j.deskripsi,
          mode: j.mode,
          status: j.status,
          totalNominal: j.totalNominal,
          periode: j.periode,
          sumber: j.sumber,
          createdBy: j.createdBy ? pegawaiIdMap.get(j.createdBy) || null : null,
          closedAt: j.closedAt,
          createdAt: j.createdAt,
        },
      });
      await newDb.jurnalBaris.createMany({
        data: j.baris.map((b) => ({
          transaksiId: created.id,
          akunId: akunIdMap.get(b.akunId),
          debit: b.debit,
          kredit: b.kredit,
          keterangan: b.keterangan,
        })),
      });
      jurnalIdMap.set(j.id, created.id);
      jCount++;
    } catch (err) {
      jFail++;
      console.error(`❌ Gagal JurnalTransaksi lama id=${j.id} (${j.noJurnal}): ${err.message}`);
    }
  }
  console.log(`✅ JurnalTransaksi: ${jCount} ok, ${jFail} gagal.`);

  // ── 4. RequestKeuangan ───────────────────────────────────────────────
  console.log("📥 Copy RequestKeuangan...");
  const oldReqList = await oldDb.requestKeuangan.findMany({ orderBy: { id: "asc" } });
  let rCount = 0;
  let rFail = 0;
  for (const r of oldReqList) {
    try {
      await newDb.requestKeuangan.create({
        data: {
          jenis: r.jenis,
          akunId: r.akunId ? akunIdMap.get(r.akunId) || null : null,
          deskripsi: r.deskripsi,
          nominal: r.nominal,
          tanggal: r.tanggal,
          requestedBy: pegawaiIdMap.get(r.requestedBy), // wajib ada (required field)
          status: r.status,
          approvedBy: r.approvedBy ? pegawaiIdMap.get(r.approvedBy) || null : null,
          approvedAt: r.approvedAt,
          catatan: r.catatan,
          buktiFile: r.buktiFile,
          jurnalTransaksiId: r.jurnalTransaksiId ? jurnalIdMap.get(r.jurnalTransaksiId) || null : null,
          createdAt: r.createdAt,
        },
      });
      rCount++;
    } catch (err) {
      rFail++;
      console.error(`❌ Gagal RequestKeuangan lama id=${r.id}: ${err.message}`);
    }
  }
  console.log(`✅ RequestKeuangan: ${rCount} ok, ${rFail} gagal.`);

  console.log("\n🎉 Selesai. Ringkasan:");
  console.log(`   Pegawai dummy baru : ${pegawaiIdMap.size ? [...new Set(pegawaiIdMap.values())].length : 0}`);
  console.log(`   Akun               : ${akunIdMap.size}`);
  console.log(`   JurnalTransaksi    : ${jCount}`);
  console.log(`   RequestKeuangan    : ${rCount}`);
}

main()
  .catch((err) => {
    console.error("❌ Fatal error:", err);
    process.exit(1);
  })
  .finally(async () => {
    await oldDb.$disconnect();
    await newDb.$disconnect();
  });
