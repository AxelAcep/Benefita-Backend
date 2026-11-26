/**
 * Migrasi dua fitur yang sudah jadi tapi datanya belum pernah diisi:
 *
 *   tabpos             -> TabPosPerusahaan   (Pos perusahaan)
 *   tabSurat_Marketing -> Penawaran          (Request penawaran)
 *
 * ── Pos ──────────────────────────────────────────────────────────────
 *
 *   id     -> sumberId      kunci idempotensi
 *   induk  -> noInduk       FK, seluruh 2.434 baris cocok
 *   nama   -> nama          kosong jadi "belum ada nama"
 *   jabatan-> jabatan       kosong jadi "-"
 *   Ket    -> followUp      isinya "kirim" untuk semua baris
 *   posisi -> posisi        P jadi alamat-pusat, F jadi alamat-factory
 *   tgl    -> tanggalKirim  berformat yyyymmdd
 *
 * Kolom acc dibiarkan kosong. tabpos tidak punya padanannya, dan kolom itu
 * sudah dibuat nullable lewat migrasi 20261127080000.
 *
 * mjID menunjuk ke tblmanager.mjnid, yaitu ContactPersonPerusahaan.sumberId
 * (2.393 dari 2.434 ketemu). Tidak dipetakan karena TabPosPerusahaan tidak
 * punya relasi ke contact person, dan nama serta jabatannya sudah disalin.
 *
 * ── Penawaran ────────────────────────────────────────────────────────
 *
 *   id_Surat         -> sumberId
 *   NO_INDUK         -> perusahaanId
 *   kodePelatihan    -> kodePelatihan   dipisah ";" dan ",", dibuat huruf besar
 *   date_Surat       -> tanggal
 *   no_Surat         -> noSurat
 *   keterangan_Surat -> keterangan
 *   tujuan_Surat     -> tujuan
 *   pengirim_Surat   -> pengirim
 *
 * 165 dari 855 baris punya NO_INDUK kosong. Dua belas di antaranya bisa
 * dipulihkan dengan mencocokkan tujuan_Surat ke nama perusahaan; sisanya
 * dilewati, karena Penawaran wajib menempel pada satu perusahaan dan
 * halaman pemakainya memang per perusahaan.
 *
 * Jalankan:
 *   DATABASE_URL=... MYSQL_DUMP=/path/ke/old_production.sql \
 *   node migration-script/pos-penawaran-migrate.js [--dry-run]
 */
require("dotenv").config({ quiet: true });
const { PrismaClient } = require("@prisma/client");
const { createConnection } = require("./lib/mysql-dump");

const prisma = new PrismaClient();
const DRY_RUN = process.argv.includes("--dry-run");
const UKURAN_BATCH = 1000;

const NAMA_KOSONG = "belum ada nama";
const POSISI = { P: "alamat-pusat", F: "alamat-factory" };

const teks = (v) => {
  const t = String(v ?? "").trim();
  return t === "" ? null : t;
};

/** tgl pada tabpos berformat yyyymmdd, dibaca sebagai tengah malam WIB. */
function dariYyyymmdd(v) {
  const t = String(v ?? "").trim();
  if (!/^\d{8}$/.test(t)) return null;

  const th = Number(t.slice(0, 4));
  const bl = Number(t.slice(4, 6));
  const tg = Number(t.slice(6, 8));
  if (bl < 1 || bl > 12 || tg < 1 || tg > 31) return null;

  const d = new Date(Date.UTC(th, bl - 1, tg, -7, 0, 0));
  return Number.isNaN(d.getTime()) ? null : d;
}

/**
 * "WM-01;WM-02;WM-08,EM-05;em-06" -> ["WM-01","WM-02","WM-08","EM-05","EM-06"]
 * Dua pemisah dipakai bercampur di sumbernya, dan huruf kecil muncul
 * sesekali.
 */
function pecahKode(v) {
  return [
    ...new Set(
      String(v ?? "")
        .split(/[;,]/)
        .map((s) => s.trim().toUpperCase())
        .filter(Boolean),
    ),
  ];
}

async function migrasiPos(conn, indukAda) {
  const [rows] = await conn.execute("SELECT * FROM tabpos");

  const sudahAda = new Set(
    (
      await prisma.tabPosPerusahaan.findMany({
        where: { sumberId: { not: null } },
        select: { sumberId: true },
      })
    ).map((x) => x.sumberId),
  );

  const siap = [];
  let lewatiAda = 0;
  let lewatiInduk = 0;
  let namaDiisi = 0;
  let tanpaTanggal = 0;

  for (const r of rows) {
    const sid = Number(r.id);
    if (sudahAda.has(sid)) {
      lewatiAda++;
      continue;
    }

    const induk = String(r.induk ?? "").trim();
    if (!indukAda.has(induk)) {
      lewatiInduk++;
      continue;
    }

    const nama = teks(r.nama);
    if (!nama) namaDiisi++;

    const tgl = dariYyyymmdd(r.tgl);
    if (!tgl) tanpaTanggal++;

    siap.push({
      sumberId: sid,
      noInduk: induk,
      nama: nama ?? NAMA_KOSONG,
      jabatan: teks(r.jabatan) ?? "-",
      followUp: teks(r.Ket),
      posisi: POSISI[String(r.posisi ?? "").trim().toUpperCase()] ?? null,
      tanggalKirim: tgl,
      acc: null,
    });
  }

  console.log(`\nPos  — ${rows.length} baris sumber`);
  console.log(`  akan dimasukkan       : ${siap.length}`);
  console.log(`  nama diisi penanda    : ${namaDiisi}`);
  console.log(`  tanpa tanggal kirim   : ${tanpaTanggal}`);
  console.log(`  dilewati, sudah ada   : ${lewatiAda}`);
  console.log(`  dilewati, induk hilang: ${lewatiInduk}`);
  return siap;
}

async function migrasiPenawaran(conn, indukAda, indukDariNama) {
  const [rows] = await conn.execute("SELECT * FROM tabSurat_Marketing");

  const sudahAda = new Set(
    (
      await prisma.penawaran.findMany({
        where: { sumberId: { not: null } },
        select: { sumberId: true },
      })
    ).map((x) => x.sumberId),
  );

  const siap = [];
  let lewatiAda = 0;
  let lewatiTanpaInduk = 0;
  let pulihDariNama = 0;
  let tanpaKode = 0;

  for (const r of rows) {
    const sid = Number(r.id_Surat);
    if (sudahAda.has(sid)) {
      lewatiAda++;
      continue;
    }

    let induk = String(r.NO_INDUK ?? "").trim();
    if (!indukAda.has(induk)) {
      // NO_INDUK kosong. Nama tujuan surat kadang sama persis dengan nama
      // perusahaan, jadi masih bisa disambungkan.
      const dariNama = indukDariNama.get(
        String(r.tujuan_Surat ?? "").trim().toLowerCase(),
      );
      if (!dariNama) {
        lewatiTanpaInduk++;
        continue;
      }
      induk = dariNama;
      pulihDariNama++;
    }

    const kode = pecahKode(r.kodePelatihan);
    if (kode.length === 0) tanpaKode++;

    const tanggal =
      r.date_Surat instanceof Date && !Number.isNaN(r.date_Surat.getTime())
        ? r.date_Surat
        : null;

    siap.push({
      sumberId: sid,
      perusahaanId: induk,
      kodePelatihan: kode,
      noSurat: teks(r.no_Surat),
      keterangan: teks(r.keterangan_Surat),
      tujuan: teks(r.tujuan_Surat),
      pengirim: teks(r.pengirim_Surat),
      ...(tanggal ? { tanggal } : {}),
    });
  }

  console.log(`\nPenawaran — ${rows.length} baris sumber`);
  console.log(`  akan dimasukkan       : ${siap.length}`);
  console.log(`  induk pulih dari nama : ${pulihDariNama}`);
  console.log(`  tanpa kode pelatihan  : ${tanpaKode}`);
  console.log(`  dilewati, sudah ada   : ${lewatiAda}`);
  console.log(`  dilewati, tanpa induk : ${lewatiTanpaInduk}`);
  return siap;
}

async function tulis(nama, model, siap) {
  if (siap.length === 0) return;
  let masuk = 0;
  for (let i = 0; i < siap.length; i += UKURAN_BATCH) {
    const r = await model.createMany({
      data: siap.slice(i, i + UKURAN_BATCH),
      skipDuplicates: true,
    });
    masuk += r.count;
  }
  console.log(`  ${nama}: ${masuk} baris ditulis.`);
}

async function main() {
  const conn = await createConnection();

  const perusahaan = await prisma.tabPerusahaan.findMany({
    select: { noInduk: true, company: true },
  });
  const indukAda = new Set(perusahaan.map((x) => x.noInduk));
  const indukDariNama = new Map(
    perusahaan.map((x) => [String(x.company ?? "").trim().toLowerCase(), x.noInduk]),
  );

  const pos = await migrasiPos(conn, indukAda);
  const penawaran = await migrasiPenawaran(conn, indukAda, indukDariNama);

  if (DRY_RUN) {
    console.log("\n--dry-run: tidak ada yang ditulis.");
    return;
  }

  console.log("\nMenulis...");
  await tulis("Pos", prisma.tabPosPerusahaan, pos);
  await tulis("Penawaran", prisma.penawaran, penawaran);

  console.log(
    `\nTotal di database — Pos: ${await prisma.tabPosPerusahaan.count()}, ` +
      `Penawaran: ${await prisma.penawaran.count()}`,
  );
}

main()
  .catch((e) => {
    console.error("Gagal:", e.message);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
