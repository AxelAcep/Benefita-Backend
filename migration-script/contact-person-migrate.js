/**
 * Migrasi tblmanager (MySQL) -> ContactPersonPerusahaan (PostgreSQL).
 *
 * tblmanager adalah sumber fitur Contact Person pada detail perusahaan.
 * Dipastikan lewat contoh nyata: PR01550 / Feiby / asst. General manager /
 * 085341985172 / 261125 hanya ada di tabel ini, mjnid 46576.
 *
 * Pemetaan:
 *
 *   0NO_INDUK   -> kodePerusahaan   (FK ke TabPerusahaan.noInduk)
 *   mjnid       -> sumberId         (kunci idempotensi)
 *   mjnama      -> nama             kosong jadi "belum ada nama"
 *   mjjabatan   -> jabatan
 *   mjteknis    -> teknisTertinggi  "tertinggi" jadi true
 *   mjhp        -> hp
 *   mjemail     -> email
 *   mjposisi    -> posisi           P jadi alamat-pusat, F jadi alamat-factory
 *   mjprioritas -> keuangan         "penagihan" jadi "Penagihan"
 *                  prioritas        nilai selain itu, misal "1", "2c", "3"
 *   mjminat     -> minta
 *   mjket       -> ket
 *   mjdivisi    -> divisi
 *   input       -> tanggalCatat     cadangan: mjtanggal berformat yymmdd
 *
 * mjkirimpos sengaja tidak dipetakan: itu milik fitur Pos, bukan Contact
 * Person.
 *
 * Nilai posisi ditulis sebagai slug (alamat-pusat), bukan "Alamat Pusat",
 * karena itu yang ditulis dan dibaca modal-cp.tsx di frontend. Memakai
 * bentuk lain membuat data hasil migrasi tidak terpilih di dropdown.
 *
 * Idempoten lewat sumberId: baris yang sudah ada dilewati, bukan ditimpa,
 * supaya suntingan pengguna tidak hilang.
 *
 * Jalankan:
 *   DATABASE_URL=... MYSQL_DUMP=/path/ke/old_production.sql \
 *   node migration-script/contact-person-migrate.js [--dry-run]
 */
const { PrismaClient } = require("@prisma/client");
const { createConnection } = require("./lib/mysql-dump");

const prisma = new PrismaClient();
const DRY_RUN = process.argv.includes("--dry-run");
const UKURAN_BATCH = 2000;

const NAMA_KOSONG = "belum ada nama";

const teks = (v) => {
  const t = String(v ?? "").trim();
  return t === "" ? null : t;
};

const POSISI = { P: "alamat-pusat", F: "alamat-factory" };

/** "P"/"F" apa adanya dari sumber, termasuk huruf kecil. */
const petakanPosisi = (v) => POSISI[String(v ?? "").trim().toUpperCase()] ?? null;

/**
 * mjtanggal berformat yymmdd, contoh "261125" = 25 November 2026.
 * Dibaca sebagai tengah malam WIB (UTC+7), sama seperti kolom `input`
 * yang tersimpan sebagai 17:00 UTC hari sebelumnya.
 */
function dariYymmdd(v) {
  const t = String(v ?? "").trim();
  if (!/^\d{6}$/.test(t)) return null;

  const th = 2000 + Number(t.slice(0, 2));
  const bl = Number(t.slice(2, 4));
  const tg = Number(t.slice(4, 6));
  if (bl < 1 || bl > 12 || tg < 1 || tg > 31) return null;

  const d = new Date(Date.UTC(th, bl - 1, tg, -7, 0, 0));
  return Number.isNaN(d.getTime()) ? null : d;
}

function tanggalCatat(row) {
  if (row.input instanceof Date && !Number.isNaN(row.input.getTime())) {
    return row.input;
  }
  return dariYymmdd(row.mjtanggal);
}

async function main() {
  const conn = await createConnection();

  console.log("Membaca tblmanager dari dump...");
  const [rows] = await conn.execute("SELECT * FROM tblmanager");
  console.log(`  ${rows.length} baris sumber.`);

  const indukAda = new Set(
    (await prisma.tabPerusahaan.findMany({ select: { noInduk: true } })).map(
      (x) => x.noInduk,
    ),
  );
  const sudahAda = new Set(
    (
      await prisma.contactPersonPerusahaan.findMany({
        where: { sumberId: { not: null } },
        select: { sumberId: true },
      })
    ).map((x) => x.sumberId),
  );

  console.log(`  ${indukAda.size} perusahaan, ${sudahAda.size} contact person sudah ada.`);

  const siap = [];
  let lewatiIduk = 0;
  let lewatiAda = 0;
  let lewatiNid = 0;
  let namaDiisi = 0;
  let tanpaTanggal = 0;

  for (const r of rows) {
    const nid = Number(r.mjnid);
    if (!Number.isInteger(nid)) {
      lewatiNid++;
      continue;
    }
    if (sudahAda.has(nid)) {
      lewatiAda++;
      continue;
    }

    const induk = String(r["0NO_INDUK"] ?? "").trim();
    if (!indukAda.has(induk)) {
      lewatiIduk++;
      continue;
    }

    const nama = teks(r.mjnama);
    if (!nama) namaDiisi++;

    const prioritasMentah = teks(r.mjprioritas);
    const isPenagihan =
      prioritasMentah && prioritasMentah.toLowerCase() === "penagihan";

    const tgl = tanggalCatat(r);
    if (!tgl) tanpaTanggal++;

    siap.push({
      kodePerusahaan: induk,
      sumberId: nid,
      nama: nama ?? NAMA_KOSONG,
      jabatan: teks(r.mjjabatan),
      teknisTertinggi:
        String(r.mjteknis ?? "").trim().toLowerCase() === "tertinggi",
      hp: teks(r.mjhp),
      email: teks(r.mjemail),
      posisi: petakanPosisi(r.mjposisi),
      keuangan: isPenagihan ? "Penagihan" : null,
      prioritas: isPenagihan ? null : prioritasMentah,
      minta: teks(r.mjminat),
      ket: teks(r.mjket),
      divisi: teks(r.mjdivisi),
      tanggalCatat: tgl,
    });
  }

  console.log("");
  console.log(`  akan dimasukkan       : ${siap.length}`);
  console.log(`  nama diisi penanda    : ${namaDiisi}`);
  console.log(`  tanpa tanggal         : ${tanpaTanggal}`);
  console.log(`  dilewati, sudah ada   : ${lewatiAda}`);
  console.log(`  dilewati, induk hilang: ${lewatiIduk}`);
  console.log(`  dilewati, mjnid salah : ${lewatiNid}`);

  if (DRY_RUN) {
    console.log("\n--dry-run: tidak ada yang ditulis.");
    return;
  }

  console.log("\nMenulis...");
  let masuk = 0;
  for (let i = 0; i < siap.length; i += UKURAN_BATCH) {
    const batch = siap.slice(i, i + UKURAN_BATCH);
    const r = await prisma.contactPersonPerusahaan.createMany({
      data: batch,
      skipDuplicates: true,
    });
    masuk += r.count;
    process.stdout.write(`\r  ${masuk}/${siap.length}`);
  }

  console.log(`\n\nSelesai. ${masuk} contact person dimasukkan.`);
  console.log(`Total di database: ${await prisma.contactPersonPerusahaan.count()}`);
}

main()
  .catch((e) => {
    console.error("Gagal:", e.message);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
