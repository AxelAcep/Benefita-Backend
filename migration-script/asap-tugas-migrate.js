/**
 * Migrasi menu BDO & Aktivitas > ASAP dan Tugas.
 *
 *   tabASAP     -> Asap
 *   tabReminder -> Tugas
 *
 * ── ASAP ─────────────────────────────────────────────────────────────
 *
 *   id_ASAP        -> sumberId
 *   0NO_INDUK_ASAP -> perusahaanId   dikosongkan bila perusahaannya hilang
 *   saran_ASAP     -> saran
 *   kirimke_ASAP   -> kirimKeId + kirimKeNama
 *   Categori_ASAP  -> kategori       hanya ENV/CSR/TSM/EPM yang diterima
 *   date_ASAP      -> tanggal
 *   ID_sambung     -> sambungId
 *
 * ── Tugas ────────────────────────────────────────────────────────────
 *
 *   ID             -> sumberId
 *   0NO_INDUK_ASAP -> perusahaanId
 *   Kegiatan       -> kegiatan
 *   PIC            -> picId + picNama
 *   Penerima       -> penerimaId + penerimaNama
 *   TglInput       -> tanggalInput   berformat yyyymmdd
 *   DueDate        -> dueDate
 *   Status         -> selesai        "Close" berarti selesai
 *   ID_sambung     -> sambungId
 *
 * ── Pencocokan nama ──────────────────────────────────────────────────
 *
 * Sumbernya memakai tiga bentuk nama sekaligus: nama lengkap pada ASAP
 * ("Nandik Sufaryono"), nama panggilan huruf besar pada Tugas ("ALDY"),
 * dan ejaan lama yang sudah tidak ada di tabel pegawai ("Eni Endriyeni").
 *
 * Urutannya: nama lengkap persis, lalu peta ALIAS di bawah, lalu nama
 * depan yang hanya dimiliki satu pegawai. Yang tetap tidak ketemu
 * disimpan namanya saja tanpa relasi, bukan ditebak.
 *
 * ALIAS ditulis tangan dengan sengaja. Pencocokan otomatis lewat potongan
 * nama sempat dicoba dan hasilnya salah orang: "Sylva Permatasari" jatuh
 * ke "Ari Kurniawan" karena sama-sama memuat "ari".
 *
 * Jalankan:
 *   DATABASE_URL=... MYSQL_DUMP=/path/ke/old_production.sql \
 *   node migration-script/asap-tugas-migrate.js [--dry-run]
 */
require("dotenv").config({ quiet: true });
const { PrismaClient } = require("@prisma/client");
const { createConnection } = require("./lib/mysql-dump");

const prisma = new PrismaClient();
const DRY_RUN = process.argv.includes("--dry-run");
const UKURAN_BATCH = 1000;

/** Nama pada sumber -> Pegawai.userData. */
const ALIAS = {
  ALDY: "TA", // Trenaldy Abdafanza
  SYLVA: "SL", // Sylvania Permata Sari
  "SYLVA PERMATASARI": "SL",
  "ENI ENDRIYENI": "EE", // Eni Endri Yeni
  // Tanpa baris ini "ENI" cocok persis ke akun duplikat bernama "Eni" (sudah
  // dihapus 8 Des 2026) dan 45 tugas Eni Endri Yeni nyasar ke sana.
  ENI: "EE",
  WULAN: "NW", // Nuriyah Wulandari
  GEMPI: "GE", // Gempita Erlintiana
  JEANE: "JG", // Jeane Geraldine
  HERU: "HR", // Heru Agung Satrio
  WIDIA: "WD", // Widia Wati
  CALVIN: "CF", // Calvin Vadhya Fajar
  RIFQI: "RQ", // Muhammad Rifqi Pambudi
  ARISTA: "FA", // Nurul Fadila Arista
  AFFAN: "AM", // Affan Marwan
  BIYAN: "SB", // Biyan Shandika
  MULYADI: "MA", // Mulyadi Afmar
};

const KATEGORI_SAH = new Set(["ENV", "CSR", "TSM", "EPM"]);

const teks = (v) => {
  const t = String(v ?? "").trim();
  return t === "" ? null : t;
};

const norm = (v) => String(v ?? "").trim().toLowerCase();

/** TglInput berformat yyyymmdd, dibaca sebagai tengah malam WIB. */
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

const tanggalSah = (v) =>
  v instanceof Date && !Number.isNaN(v.getTime()) ? v : null;

/** Membuat pencari nama -> id pegawai. */
function pencariPegawai(pegawai) {
  const byNama = new Map();
  const byKode = new Map();
  const byDepan = new Map();

  for (const p of pegawai) {
    byNama.set(norm(p.nama), p.id);

    const kode = String(p.userData ?? "").trim().toUpperCase();
    if (kode && !byKode.has(kode)) byKode.set(kode, p.id);

    const depan = norm(p.nama).split(/\s+/)[0];
    if (depan) {
      if (!byDepan.has(depan)) byDepan.set(depan, []);
      byDepan.get(depan).push(p.id);
    }
  }

  const takDikenal = new Map();

  return {
    takDikenal,
    cari(nilai) {
      const mentah = teks(nilai);
      if (!mentah) return null;

      // ALIAS dicek lebih dulu daripada nama persis. Urutan sebaliknya membuat
      // "ENI" jatuh ke akun duplikat bernama "Eni", bukan ke Eni Endri Yeni.
      const kode = ALIAS[mentah.toUpperCase()];
      if (kode && byKode.has(kode)) return byKode.get(kode);

      const n = norm(mentah);
      if (byNama.has(n)) return byNama.get(n);

      // Nama depan hanya dipakai bila tidak ada pegawai lain yang
      // berbagi nama depan itu.
      const kandidat = byDepan.get(n);
      if (kandidat?.length === 1) return kandidat[0];

      takDikenal.set(mentah, (takDikenal.get(mentah) ?? 0) + 1);
      return null;
    },
  };
}

function laporTakDikenal(cari, label) {
  const daftar = [...cari.takDikenal.entries()].sort((a, b) => b[1] - a[1]);
  if (daftar.length === 0) return;
  const total = daftar.reduce((n, [, c]) => n + c, 0);
  console.log(
    `  ${label} tanpa pegawai  : ${total} (${daftar
      .slice(0, 6)
      .map(([k, n]) => `${k}=${n}`)
      .join(" ")})`,
  );
}

async function main() {
  const conn = await createConnection();

  const pegawai = await prisma.pegawai.findMany({
    select: { id: true, nama: true, userData: true },
  });
  const indukAda = new Set(
    (await prisma.tabPerusahaan.findMany({ select: { noInduk: true } })).map(
      (x) => x.noInduk,
    ),
  );

  // ── ASAP ──
  const [barisAsap] = await conn.execute("SELECT * FROM tabASAP");
  const asapAda = new Set(
    (
      await prisma.asap.findMany({
        where: { sumberId: { not: null } },
        select: { sumberId: true },
      })
    ).map((x) => x.sumberId),
  );

  const cariAsap = pencariPegawai(pegawai);
  const asap = [];
  let asapLewatiAda = 0;
  let asapTanpaInduk = 0;
  let asapTanpaTanggal = 0;

  for (const r of barisAsap) {
    const sid = Number(r.id_ASAP);
    if (asapAda.has(sid)) {
      asapLewatiAda++;
      continue;
    }

    const tanggal = tanggalSah(r.date_ASAP);
    if (!tanggal) {
      asapTanpaTanggal++;
      continue;
    }

    const induk = String(r["0NO_INDUK_ASAP"] ?? "").trim();
    if (induk && !indukAda.has(induk)) asapTanpaInduk++;

    const kategori = String(r.Categori_ASAP ?? "").trim().toUpperCase();
    const nama = teks(r.kirimke_ASAP);

    asap.push({
      sumberId: sid,
      perusahaanId: indukAda.has(induk) ? induk : null,
      saran: teks(r.saran_ASAP) ?? "",
      kategori: KATEGORI_SAH.has(kategori) ? kategori : null,
      kirimKeId: cariAsap.cari(nama),
      kirimKeNama: nama,
      sambungId: Number(r.ID_sambung) || null,
      tanggal,
    });
  }

  console.log(`\nASAP — ${barisAsap.length} baris sumber`);
  console.log(`  akan dimasukkan      : ${asap.length}`);
  console.log(`  perusahaan tak ketemu: ${asapTanpaInduk}`);
  console.log(`  tanpa tanggal, batal : ${asapTanpaTanggal}`);
  console.log(`  dilewati, sudah ada  : ${asapLewatiAda}`);
  laporTakDikenal(cariAsap, "kirimke");

  // ── Tugas ──
  const [barisTugas] = await conn.execute("SELECT * FROM tabReminder");
  const tugasAda = new Set(
    (
      await prisma.tugas.findMany({
        where: { sumberId: { not: null } },
        select: { sumberId: true },
      })
    ).map((x) => x.sumberId),
  );

  const cariTugas = pencariPegawai(pegawai);
  const tugas = [];
  let tugasLewatiAda = 0;
  let tugasTanpaTanggal = 0;
  let masihBerjalan = 0;

  for (const r of barisTugas) {
    const sid = Number(r.ID);
    if (tugasAda.has(sid)) {
      tugasLewatiAda++;
      continue;
    }

    const tanggalInput = dariYyyymmdd(r.TglInput);
    if (!tanggalInput) {
      tugasTanpaTanggal++;
      continue;
    }

    const induk = String(r["0NO_INDUK_ASAP"] ?? "").trim();
    const kategori = String(r.Categori_ASAP ?? "").trim().toUpperCase();
    const picNama = teks(r.PIC);
    const penerimaNama = teks(r.Penerima);
    const selesai = String(r.Status ?? "").trim().toLowerCase() === "close";
    if (!selesai) masihBerjalan++;

    tugas.push({
      sumberId: sid,
      perusahaanId: indukAda.has(induk) ? induk : null,
      kategori: KATEGORI_SAH.has(kategori) ? kategori : null,
      kegiatan: teks(r.Kegiatan) ?? "",
      picId: cariTugas.cari(picNama),
      picNama,
      penerimaId: cariTugas.cari(penerimaNama),
      penerimaNama,
      sambungId: Number(r.ID_sambung) || null,
      tanggalInput,
      dueDate: tanggalSah(r.DueDate),
      selesai,
    });
  }

  console.log(`\nTugas — ${barisTugas.length} baris sumber`);
  console.log(`  akan dimasukkan      : ${tugas.length}`);
  console.log(`  masih berjalan       : ${masihBerjalan}`);
  console.log(`  tanpa tanggal, batal : ${tugasTanpaTanggal}`);
  console.log(`  dilewati, sudah ada  : ${tugasLewatiAda}`);
  laporTakDikenal(cariTugas, "PIC/penerima");

  if (DRY_RUN) {
    console.log("\n--dry-run: tidak ada yang ditulis.");
    return;
  }

  console.log("\nMenulis...");
  for (const [nama, model, data] of [
    ["ASAP", prisma.asap, asap],
    ["Tugas", prisma.tugas, tugas],
  ]) {
    let masuk = 0;
    for (let i = 0; i < data.length; i += UKURAN_BATCH) {
      const r = await model.createMany({
        data: data.slice(i, i + UKURAN_BATCH),
        skipDuplicates: true,
      });
      masuk += r.count;
    }
    console.log(`  ${nama}: ${masuk} baris ditulis.`);
  }

  console.log(
    `\nTotal — ASAP: ${await prisma.asap.count()}, Tugas: ${await prisma.tugas.count()}`,
  );
}

main()
  .catch((e) => {
    console.error("Gagal:", e.message);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
