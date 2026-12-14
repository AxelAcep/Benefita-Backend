/**
 * Migrasi riwayat hak akses ENV/CSR/TSM/EPM dari kolom teks TabPerusahaan
 * ke tabel HakAksesKaryawan.
 *
 * Sumbernya empat kolom di TabPerusahaan, hasil migrasi MySQL:
 *
 *   acc     -> ENV      accTsm  -> TSM
 *   accCsr  -> CSR      accEpm  -> EPM
 *
 * Isinya RIWAYAT alih tangan, dipisah ";", token terbaru di paling kiri:
 *
 *   "EE251229;MA251229-;NW250620;MA"
 *
 * dibaca sebagai, dari yang paling baru:
 *
 *   EE251229  Eni memegang sejak 2025-12-29, dan masih memegang sekarang.
 *   MA251229  Sebelum itu kosong, sejak 2025-12-29 ke belakang.
 *   NW250620  Nuriyah memegang sejak 2025-06-20 sampai jadi kosong.
 *   MA        Sebelum itu kosong, tanggal tidak diketahui.
 *
 * Jadi satu bidang hanya boleh punya SATU pemegang pada satu waktu, dan
 * pemegang sekarang adalah token paling kiri. Kalau token paling kiri berupa
 * status (MA/MU/AM/-), bidang itu sedang tidak dipegang siapa pun.
 *
 * Dua versi sebelumnya salah. Versi pertama hanya menyimpan token paling
 * kiri dan membuang riwayatnya. Versi kedua menganggap kolomnya daftar
 * pemegang serentak sampai 4 orang, yang keliru: dari 26.065 kolom yang
 * punya minimal dua token bertanggal, 26.015 tanggalnya menurun rapi dari
 * kiri ke kanan, dan 6.297 kolom memuat kode yang sama lebih dari sekali —
 * mustahil untuk daftar serentak, wajar untuk riwayat.
 *
 * Skrip ini menyimpan SEMUA token, satu token satu baris, dengan kolom
 * "urutan" menandai posisinya (0 = paling baru).
 *
 * Kenapa "urutan" dan bukan tanggalDibuat yang jadi acuan pengurutan:
 * token tertua sering tidak membawa tanggal, dan 50 kolom punya tanggal
 * salah ketik (mis. "MA280808") yang akan menukar posisi.
 *
 * Kode yang cocok ke lebih dari satu pegawai diselesaikan dengan memilih
 * yang statusAktif. Kalau masih lebih dari satu, kodenya disimpan apa adanya
 * di kodePegawai, supaya perusahaan tidak diberikan ke orang yang salah.
 * Kode yang tidak ada pegawainya sama sekali juga disimpan di kodePegawai.
 *
 * TIDAK idempoten: tabel harus dikosongkan dulu. Jalankan --dry-run lebih
 * dulu, dan pastikan sudah ada backup.
 *
 *   DATABASE_URL=... node migration-script/hak-akses-migrate.js --dry-run
 *   DATABASE_URL=... node migration-script/hak-akses-migrate.js
 */
require("dotenv").config({ quiet: true });
const { PrismaClient } = require("@prisma/client");

const prisma = new PrismaClient();
const DRY_RUN = process.argv.includes("--dry-run");
const UKURAN_BATCH = 5000;

/** Kolom riwayat -> nilai jenisAkses yang dipakai controller. */
const BIDANG = { acc: "ENV", accCsr: "CSR", accTsm: "TSM", accEpm: "EPM" };

/**
 * Satu token: kode 2 huruf (atau "-"), lalu angka tanggal, kadang berakhiran
 * "-". Bagian angka sengaja dibiarkan panjang bebas, bukan tepat 6 digit.
 *
 * Alasannya 11.961 dari 12.270 token yang ditolak pola ketat berada di
 * posisi PALING KANAN kolomnya, yaitu ekor riwayat yang terpotong batas
 * panjang kolom MySQL lama: "CF2", "MA18", "SL90204", "EE-91030". Menolak
 * token-token itu membuang langkah riwayat tanpa alasan. Yang panjangnya
 * bukan 6 digit tanggalnya dianggap tidak diketahui, kodenya tetap dipakai.
 */
const TOKEN = /^([A-Za-z]{2}|-)\s*-?\s*(\d*)\s*-?$/;

/**
 * MA, MU dan AM bukan kode pegawai, melainkan status akun. Nilainya sama
 * persis dengan tipe AkunStatus di frontend, "MA" | "MU" | "AM" | "-".
 *
 * Buktinya ada pada token tanpa tanggal: dari 53.380 token posisi 0 yang
 * telanjang, 53.361 berkode MA. Setiap kode pegawai sungguhan hampir selalu
 * membawa tanggal. Pemilik repositori juga memastikan ketiganya bukan nama
 * orang.
 *
 * Kebetulan yang berbahaya: ada pegawai ber-userData MA (Mulyadi Afmar,
 * Director) dan AM (Affan Marwan). Memperlakukan token ini sebagai kode
 * pegawai memberikan puluhan ribu perusahaan kepada orang yang salah.
 */
const STATUS_AKUN = new Set(["MA", "MU", "AM", "-"]);

/** Status yang dipakai kalau sebuah bidang sedang tidak dipegang siapa pun. */
const STATUS_KOSONG = "MA";

/** yymmdd dibaca sebagai tengah malam WIB, sama seperti migrasi lain. */
function dariYymmdd(yymmdd) {
  const th = 2000 + Number(yymmdd.slice(0, 2));
  const bl = Number(yymmdd.slice(2, 4));
  const tg = Number(yymmdd.slice(4, 6));
  if (bl < 1 || bl > 12 || tg < 1 || tg > 31) return null;
  const d = new Date(Date.UTC(th, bl - 1, tg, -7, 0, 0));
  return Number.isNaN(d.getTime()) ? null : d;
}

/**
 * Pecah satu kolom riwayat jadi daftar entri, terbaru lebih dulu.
 *
 * Mengembalikan { entri, rusak }. Satu entri:
 *   { kode, tanggal, kosong }   kosong = true untuk token status.
 *
 * Token yang tidak cocok pola dihitung sebagai rusak dan dilewati, TANPA
 * menggeser urutan entri lain, supaya posisi tetap mencerminkan sumbernya.
 */
function bacaKolom(nilai) {
  const entri = [];
  let rusak = 0;
  let tglTakTerbaca = 0;

  for (const mentah of String(nilai ?? "").split(";")) {
    const t = mentah.trim();
    if (!t) continue;

    const m = t.match(TOKEN);
    if (!m) {
      rusak++;
      continue;
    }

    const kode = m[1].toUpperCase();
    // Hanya angka 6 digit yang dibaca sebagai yymmdd. Yang lain (terpotong,
    // atau bulan 13) entrinya tetap dipakai, tanggalnya saja tidak diketahui.
    const tanggal = m[2].length === 6 ? dariYymmdd(m[2]) : null;
    if (m[2] && !tanggal) tglTakTerbaca++;

    entri.push({ kode, tanggal, kosong: STATUS_AKUN.has(kode) });
  }

  return { entri, rusak, tglTakTerbaca };
}

/**
 * kode userData -> satu id pegawai, atau null kalau tidak bisa dipastikan.
 * Pegawai nonaktif tetap dipakai bila dia satu-satunya pemilik kode itu:
 * dia memang pemegang perusahaan tersebut pada masanya.
 */
function petaKode(pegawai) {
  const perKode = new Map();
  for (const p of pegawai) {
    const k = String(p.userData ?? "").trim().toUpperCase();
    if (!k) continue;
    if (!perKode.has(k)) perKode.set(k, []);
    perKode.get(k).push(p);
  }

  const hasil = new Map();
  const bentrok = [];
  for (const [kode, daftar] of perKode) {
    const pilihan = daftar.length > 1 ? daftar.filter((p) => p.statusAktif) : daftar;
    if (pilihan.length === 1) hasil.set(kode, pilihan[0].id);
    else bentrok.push(`${kode}(${daftar.length})`);
  }
  return { hasil, bentrok };
}

async function main() {
  const pegawai = await prisma.pegawai.findMany({
    where: { userData: { not: null } },
    select: { id: true, userData: true, statusAktif: true },
  });
  const { hasil: kodeKe, bentrok } = petaKode(pegawai);
  console.log(`${kodeKe.size} kode pegawai terpetakan.`);
  if (bentrok.length) console.log(`  kode bentrok, disimpan sebagai teks: ${bentrok.join(" ")}`);

  const perusahaan = await prisma.tabPerusahaan.findMany({
    select: { noInduk: true, acc: true, accCsr: true, accTsm: true, accEpm: true },
  });
  console.log(`${perusahaan.length} perusahaan dibaca.`);

  const sisa = await prisma.hakAksesKaryawan.count();
  if (sisa > 0 && !DRY_RUN) {
    console.error(
      `BERHENTI: HakAksesKaryawan masih berisi ${sisa} baris. ` +
        `Kosongkan dulu, skrip ini tidak idempoten.`,
    );
    process.exitCode = 1;
    return;
  }

  const siap = [];
  let rusak = 0;
  let tanpaTanggal = 0;
  let kodeTakDikenal = 0;
  let barisKosong = 0;
  let barisPemegang = 0;
  let bidangTanpaToken = 0;
  let dipegangSekarang = 0;
  const contohTakDikenal = new Map();

  for (const p of perusahaan) {
    for (const [kolom, jenisAkses] of Object.entries(BIDANG)) {
      const { entri, rusak: n, tglTakTerbaca: t } = bacaKolom(p[kolom]);
      rusak += n;
      tanpaTanggal += t;

      // Kolom tanpa satu pun token sah tetap dapat satu baris kosong, supaya
      // setiap pasangan perusahaan+bidang selalu punya keadaan sekarang.
      if (entri.length === 0) {
        bidangTanpaToken++;
        barisKosong++;
        siap.push({
          perusahaanId: p.noInduk,
          jenisAkses,
          pegawaiId: null,
          kodePegawai: null,
          status: STATUS_KOSONG,
          tanggalDibuat: null,
          urutan: 0,
        });
        continue;
      }

      entri.forEach((e, urutan) => {
        if (e.kosong) {
          barisKosong++;
          siap.push({
            perusahaanId: p.noInduk,
            jenisAkses,
            pegawaiId: null,
            kodePegawai: null,
            status: e.kode,
            tanggalDibuat: e.tanggal,
            urutan,
          });
          return;
        }

        const pegawaiId = kodeKe.get(e.kode) ?? null;
        if (!pegawaiId) {
          kodeTakDikenal++;
          contohTakDikenal.set(e.kode, (contohTakDikenal.get(e.kode) ?? 0) + 1);
        }
        barisPemegang++;
        if (urutan === 0) dipegangSekarang++;
        siap.push({
          perusahaanId: p.noInduk,
          jenisAkses,
          pegawaiId,
          kodePegawai: pegawaiId ? null : e.kode,
          status: null,
          tanggalDibuat: e.tanggal,
          urutan,
        });
      });
    }
  }

  console.log("");
  console.log(`baris akan dimasukkan      : ${siap.length}`);
  console.log(`  baris pemegang           : ${barisPemegang}`);
  console.log(`  baris kosong (status)    : ${barisKosong}`);
  console.log(`bidang dipegang SEKARANG   : ${dipegangSekarang}`);
  console.log(`bidang kosong SEKARANG     : ${perusahaan.length * 4 - dipegangSekarang}`);
  console.log(`bidang tanpa token sah     : ${bidangTanpaToken}`);
  console.log(`token rusak, dilewati      : ${rusak}`);
  console.log(`token tanpa tanggal terbaca: ${tanpaTanggal}`);
  console.log(`baris berkode tanpa pegawai: ${kodeTakDikenal}`);
  if (contohTakDikenal.size) {
    const urut = [...contohTakDikenal].sort((a, b) => b[1] - a[1]).slice(0, 15);
    console.log(`  ${urut.map(([k, n]) => `${k}:${n}`).join(" ")}`);
  }

  if (DRY_RUN) {
    console.log("\n--dry-run, tidak ada yang ditulis.");
    return;
  }

  let masuk = 0;
  for (let i = 0; i < siap.length; i += UKURAN_BATCH) {
    const b = await prisma.hakAksesKaryawan.createMany({ data: siap.slice(i, i + UKURAN_BATCH) });
    masuk += b.count;
  }
  console.log(`\n${masuk} baris dimasukkan.`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
