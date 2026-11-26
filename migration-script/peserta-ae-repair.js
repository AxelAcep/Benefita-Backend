/**
 * Perbaiki PesertaTraining.accExecutive pada baris yang sudah terlanjur
 * dimigrasi.
 *
 * pesertaMigrate.js dulu mengisi kolom itu dari `PesRegisBy`, yang nilainya
 * "." untuk hampir semua baris. Kode Account Executive yang sebenarnya ada
 * di `PesAccRep` (SL, EE, NW, RQ, ...), sama dengan Pegawai.userData.
 * Akibatnya kolom Fix dan Ten pada Monitoring Aktivitas Marketing tidak
 * pernah bisa dihitung per AE.
 *
 * pesertaMigrate.js sudah dibetulkan, jadi migrasi baru dari nol tidak
 * memerlukan skrip ini. Skrip ini hanya untuk database yang sudah berisi.
 *
 * Baris sumber dan baris tujuan dicocokkan dengan noJadwal + nama + noUrut,
 * karena pesertaMigrate.js tidak menyimpan ID MySQL. Kombinasi itu tidak
 * unik untuk sebagian kecil baris; kelompok yang kembar hanya diperbaiki
 * bila seluruh baris sumbernya punya kode AE yang sama. Selain itu
 * dilewati, supaya tidak ada baris yang diberi AE yang salah.
 *
 * Jalankan:
 *   DATABASE_URL=... MYSQL_DUMP=/path/ke/old_production.sql \
 *   node migration-script/peserta-ae-repair.js [--dry-run]
 */
const { PrismaClient } = require("@prisma/client");
const { createConnection } = require("./lib/mysql-dump");

const prisma = new PrismaClient();
const DRY_RUN = process.argv.includes("--dry-run");

/** Nilai yang artinya "tidak diisi" pada kolom sumber. */
const KOSONG = new Set(["", ".", "-", "0"]);

const bersih = (v) => {
  const t = String(v ?? "").trim();
  return KOSONG.has(t) ? null : t.toUpperCase();
};

const kunci = (noJadwal, nama, noUrut) =>
  [
    String(noJadwal ?? "").trim(),
    String(nama ?? "").trim().toLowerCase(),
    String(noUrut ?? "").trim(),
  ].join("\u0000");

async function main() {
  const conn = await createConnection();

  console.log("Membaca tabpeserta dari dump...");
  const [rows] = await conn.execute("SELECT * FROM tabpeserta");
  console.log(`  ${rows.length} baris sumber.`);

  // kunci -> Set kode AE. Lebih dari satu kode berarti ambigu.
  const sumber = new Map();
  for (const r of rows) {
    const k = kunci(r.PesNoJadwal, r.PesNama, r.PesNoUrut);
    const kode = bersih(r.PesAccRep);
    if (!sumber.has(k)) sumber.set(k, new Set());
    if (kode) sumber.get(k).add(kode);
  }

  console.log("Membaca PesertaTraining...");
  const tujuan = await prisma.pesertaTraining.findMany({
    select: { id: true, noJadwal: true, nama: true, noUrut: true, accExecutive: true },
  });
  console.log(`  ${tujuan.length} baris tujuan.`);

  let cocok = 0;
  let ambigu = 0;
  let takAdaSumber = 0;
  let sudahBenar = 0;
  const perubahan = [];

  for (const t of tujuan) {
    const set = sumber.get(kunci(t.noJadwal, t.nama, t.noUrut));

    if (!set) {
      takAdaSumber++;
      continue;
    }
    if (set.size === 0) {
      // Sumber ada tapi kode AE-nya memang kosong.
      continue;
    }
    if (set.size > 1) {
      ambigu++;
      continue;
    }

    const kode = [...set][0];
    cocok++;

    if (bersih(t.accExecutive) === kode) {
      sudahBenar++;
      continue;
    }
    perubahan.push({ id: t.id, kode });
  }

  console.log("");
  console.log(`  cocok ke satu kode AE : ${cocok}`);
  console.log(`  sudah benar           : ${sudahBenar}`);
  console.log(`  akan diubah           : ${perubahan.length}`);
  console.log(`  ambigu, dilewati      : ${ambigu}`);
  console.log(`  tanpa baris sumber    : ${takAdaSumber}`);

  if (DRY_RUN) {
    console.log("\n--dry-run: tidak ada yang ditulis.");
    return;
  }

  console.log("\nMenulis perubahan...");
  // Dikelompokkan per kode supaya satu updateMany menangani ribuan baris,
  // bukan satu query per baris.
  const perKode = new Map();
  for (const u of perubahan) {
    if (!perKode.has(u.kode)) perKode.set(u.kode, []);
    perKode.get(u.kode).push(u.id);
  }

  let ditulis = 0;
  for (const [kode, ids] of perKode) {
    // updatedAt sengaja tidak disentuh: ini pembetulan hasil migrasi,
    // bukan suntingan pengguna.
    const r = await prisma.$executeRawUnsafe(
      `UPDATE "peserta_training" SET "accExecutive" = $1 WHERE id = ANY($2::int[])`,
      kode,
      ids,
    );
    ditulis += r;
    console.log(`  ${kode.padEnd(6)} ${r} baris`);
  }

  console.log(`\nSelesai. ${ditulis} baris diperbarui.`);

  const sisa = await prisma.pesertaTraining.count({
    where: { OR: [{ accExecutive: null }, { accExecutive: "." }] },
  });
  console.log(`Baris yang masih tanpa kode AE: ${sisa}`);
}

main()
  .catch((e) => {
    console.error("Gagal:", e.message);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
