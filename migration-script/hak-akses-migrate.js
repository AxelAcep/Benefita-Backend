/**
 * Migrasi pemegang hak akses ENV/CSR/TSM/EPM dari kolom riwayat TabPerusahaan
 * ke tabel HakAksesKaryawan.
 *
 * Sumbernya empat kolom teks di TabPerusahaan, hasil migrasi MySQL:
 *
 *   acc     -> ENV      accTsm  -> TSM
 *   accCsr  -> CSR      accEpm  -> EPM
 *
 * Isinya riwayat alih tangan, dipisah ";", token terbaru di paling kiri:
 *
 *   "EE240315;MA240315-;IQ200917"
 *
 * Satu token adalah <KODE 2 huruf><yymmdd>, kadang berakhiran "-". Kode itu
 * sama dengan Pegawai.userData. Tanggalnya saat pegawai itu memegang.
 *
 * SEMUA token yang bukan status diambil, sampai batas 4 pemegang per bidang.
 *
 * Versi sebelumnya hanya mengambil token posisi 0 dengan anggapan kolom itu
 * riwayat alih tangan. Itu keliru: kolomnya daftar pemegang yang berlaku
 * bersamaan, masing-masing dengan tanggal mulai memegang. Buktinya ada dua.
 * Pertama, updateHakAkses di perusahaan.controller.js:1146 membolehkan sampai
 * 4 pegawai per jenis akses, dan kartu detail perusahaan menampilkan empat
 * nama sekaligus. Kedua, sebaran jumlah token bukan status menukik tepat di
 * angka 4: 1.088 kolom berisi 4 token, lalu jatuh ke 111 di angka 5. Riwayat
 * yang terus bertambah tidak akan punya tebing di situ.
 *
 * Token kelima dan seterusnya dibuang, karena melewati batas bisnis. Yang
 * dipertahankan yang paling kiri, yaitu yang paling baru. Kode yang sama
 * muncul dua kali dalam satu kolom dihitung sekali, memakai tanggal
 * kemunculan pertama.
 *
 * Arti tanda "-" belum diketahui, jadi tidak dipakai menyaring apa pun.
 * PermohonanHakAkses tidak diisi sama sekali: kolom `terima` tidak punya
 * sumber yang bisa dipercaya.
 *
 * Batas yang diwarisi dari updateHakAkses di perusahaan.controller.js:
 *
 *   - maksimal 4 pegawai per jenis akses per perusahaan. Tidak mungkin
 *     dilanggar di sini, karena hanya satu token per bidang yang diambil.
 *   - satu pegawai maksimal 2 jenis akses per perusahaan. Ini BISA dilanggar
 *     data lama. Kalau terjadi, yang disimpan 2 bidang dengan tanggal
 *     terbaru, sisanya dilewati dan dilaporkan.
 *
 * Kode yang cocok ke lebih dari satu pegawai diselesaikan dengan memilih
 * yang statusAktif. Kalau masih lebih dari satu, barisnya dilewati, supaya
 * tidak ada perusahaan yang diberikan ke orang yang salah.
 *
 * Idempoten: pasangan perusahaan+jenisAkses yang sudah punya pegawai
 * dilewati, jadi penyuntingan lewat UI tidak tertimpa.
 *
 * Jalankan:
 *   DATABASE_URL=... node migration-script/hak-akses-migrate.js [--dry-run]
 */
require("dotenv").config({ quiet: true });
const { PrismaClient } = require("@prisma/client");

const prisma = new PrismaClient();
const DRY_RUN = process.argv.includes("--dry-run");
/**
 * --kode-tanpa-pegawai: hanya menambah pemegang yang kodenya tidak ada di
 * Pegawai (mis. RA, NR — pegawai lama yang sudah dihapus dari tabuser).
 * Disimpan sebagai teks di kodePegawai (pegawaiId kosong) beserta tanggal
 * dari token. Pasangan perusahaan+bidang yang sudah punya baris apa pun
 * dilewati, jadi aman dijalankan di atas hasil migrasi biasa.
 */
const HANYA_KODE = process.argv.includes("--kode-tanpa-pegawai");
const UKURAN_BATCH = 2000;

/** Kolom riwayat -> nilai jenisAkses yang dipakai controller. */
const BIDANG = { acc: "ENV", accCsr: "CSR", accTsm: "TSM", accEpm: "EPM" };

/** Satu pegawai maksimal sekian jenis akses di satu perusahaan. */
const MAKS_AKSES_PER_PEGAWAI = 2;

/**
 * Satu bidang maksimal sekian pemegang di satu perusahaan. Sama dengan batas
 * yang ditegakkan updateHakAkses di perusahaan.controller.js:1146.
 */
const MAKS_PEMEGANG_PER_BIDANG = 4;

const TOKEN = /^([A-Za-z]{2}|-)\s*-?\s*(\d{6})?\s*-?$/;

/**
 * MA, MU dan AM bukan kode pegawai, melainkan status akun. Nilainya sama
 * persis dengan tipe AkunStatus di frontend, "MA" | "MU" | "AM" | "-", dan
 * dengan kolom HakAksesKaryawan.status.
 *
 * Buktinya ada pada token tanpa tanggal: dari 53.380 token posisi 0 yang
 * telanjang, 53.361 berkode MA. Setiap kode pegawai sungguhan selalu
 * membawa tanggal (NW 0, SL 0, EE 1). Pemilik repositori juga memastikan
 * ketiganya bukan nama orang.
 *
 * Kebetulan yang berbahaya: ada pegawai ber-userData MA (Mulyadi Afmar,
 * Director) dan AM (Affan Marwan). Memperlakukan token ini sebagai kode
 * pegawai memberikan puluhan ribu perusahaan kepada orang yang salah.
 */
const STATUS_AKUN = new Set(["MA", "MU", "AM", "-"]);

/**
 * Hak akses dicabut bila pemegangnya tidak punya daily activity di
 * perusahaan itu selama sekian hari. Nilainya dugaan dari data: jarak
 * antara daily terakhir pemegang lama dan tanggal pemegang berikutnya
 * mengambil alih memuncak di 190-192 hari, dan 60% sampel jatuh di
 * rentang 181-365 hari. Jadi batasnya kira-kira 6 bulan.
 *
 * Ini BUKAN aturan yang terbaca dari kode atau dokumen lama, hanya pola
 * yang terukur. Ubah lewat ATURAN_HARI kalau angka sebenarnya ketemu.
 */
const ATURAN_HARI = Number(process.env.ATURAN_HARI ?? 180);

/**
 * Pasangan yang tidak punya daily sama sekali tidak dicabut secara bawaan.
 * Alasannya: token posisi 0 adalah pemegang yang masih tercatat di MySQL.
 * Kalau sistem lama memang mencabut mereka, kolomnya tentu sudah berganti
 * nama atau kosong. Mencabutnya di sini akan membuang 94.022 dari 104.885
 * hak akses atas dasar aturan yang masih dugaan.
 *
 * Jalankan dengan CABUT_TANPA_DAILY=1 untuk memberlakukan versi ketatnya.
 */
const CABUT_TANPA_DAILY = process.env.CABUT_TANPA_DAILY === "1";

/**
 * Tanggal acuan aturan di atas. Dipakai daily terakhir di database, bukan
 * hari ini, karena datanya potret lama: memakai hari ini akan mencabut
 * akses hanya karena migrasinya dijalankan belakangan.
 */
async function tanggalAcuan() {
  const r = await prisma.dailyActivity.aggregate({ _max: { createdAt: true } });
  return r._max.createdAt;
}

/** perusahaanId\0pegawaiId -> daily terakhir. */
async function dailyTerakhir() {
  const rows = await prisma.$queryRawUnsafe(
    `SELECT "PERUSAHAAN_ID" AS perusahaan, "PEGAWAI_ID" AS pegawai,
            max(created_at) AS terakhir
       FROM "daily_activity"
      WHERE "PEGAWAI_ID" IS NOT NULL
      GROUP BY 1, 2`,
  );
  return new Map(rows.map((r) => [`${r.perusahaan}\u0000${r.pegawai}`, r.terakhir]));
}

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
 * Baca satu kolom riwayat menjadi pemegang sekarang dan status akunnya.
 *
 * Isi kolom, terbaru di paling kiri:  "EE240315;MA240315-;IQ200917"
 *
 * Pemegang adalah SEMUA token yang kodenya bukan status, urut dari yang
 * paling baru, paling banyak MAKS_PEMEGANG_PER_BIDANG. Status adalah token
 * status pertama. Keduanya dicari terpisah, karena status bisa berada di
 * depan pemegang, di belakangnya, atau sendirian.
 */
function bacaKolom(nilai) {
  const token = String(nilai ?? "")
    .split(";")
    .map((s) => s.trim())
    .filter(Boolean);

  const pemegang = [];
  const sudahAda = new Set();
  let status = null;
  let rusak = 0;

  for (const t of token) {
    const m = t.match(TOKEN);
    if (!m) {
      rusak++;
      continue;
    }

    const kode = m[1].toUpperCase();
    if (STATUS_AKUN.has(kode)) {
      status ??= kode;
      continue;
    }

    // Token tanggal yang tidak masuk akal, misalnya bulan 13.
    const tanggal = m[2] ? dariYymmdd(m[2]) : null;
    if (m[2] && !tanggal) {
      rusak++;
      continue;
    }

    // Kode kembar dalam satu kolom dihitung sekali, memakai kemunculan
    // pertama yang berarti tanggal terbaru.
    if (sudahAda.has(kode)) continue;
    sudahAda.add(kode);
    if (pemegang.length < MAKS_PEMEGANG_PER_BIDANG) pemegang.push({ kode, tanggal });
  }

  return { pemegang, status, rusak };
}

/**
 * kode userData -> satu id pegawai, atau null kalau tidak bisa dipastikan.
 * Pegawai nonaktif tetap dipakai bila dia satu-satunya pemilik kode itu:
 * dia memang pemegang terakhir perusahaan tersebut.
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
  if (bentrok.length) console.log(`  kode bentrok, tidak dipakai: ${bentrok.join(" ")}`);

  const perusahaan = await prisma.tabPerusahaan.findMany({
    select: { noInduk: true, acc: true, accCsr: true, accTsm: true, accEpm: true },
  });
  console.log(`${perusahaan.length} perusahaan dibaca.`);

  const sudahTerisi = new Set(
    (
      await prisma.hakAksesKaryawan.findMany({
        where: HANYA_KODE ? {} : { pegawaiId: { not: null } },
        select: { perusahaanId: true, jenisAkses: true },
      })
    ).map((r) => `${r.perusahaanId}\u0000${r.jenisAkses}`),
  );
  console.log(`${sudahTerisi.size} pasangan sudah punya pemegang, akan dilewati.`);

  const acuan = await tanggalAcuan();
  const daily = await dailyTerakhir();
  console.log(
    `Aturan ${ATURAN_HARI} hari, diukur dari ${acuan ? acuan.toISOString().slice(0, 10) : "?"}, ` +
      `${daily.size} pasangan punya daily.`,
  );

  const siap = [];
  let kosong = 0;
  let rusak = 0;
  let kodeTakDikenal = 0;
  let lewatiAda = 0;
  let lewatiBatas = 0;
  let tanpaDaily = 0;
  let dailyBasi = 0;
  let hanyaStatus = 0;
  const contohTakDikenal = new Map();

  for (const p of perusahaan) {
    // Kandidat per perusahaan dulu, supaya batas 2 jenis akses per pegawai
    // bisa ditegakkan sebelum apa pun masuk daftar.
    const kandidat = [];

    for (const [kolom, jenisAkses] of Object.entries(BIDANG)) {
      if (sudahTerisi.has(`${p.noInduk}\u0000${jenisAkses}`)) {
        lewatiAda++;
        continue;
      }

      const { pemegang, status, rusak: n } = bacaKolom(p[kolom]);
      rusak += n;

      // Tidak ada pemegang, tapi statusnya tercatat. Barisnya tetap dibuat
      // tanpa pegawai, sama seperti baris awal yang dibuat createPerusahaan.
      if (pemegang.length === 0) {
        if (status && !HANYA_KODE) {
          hanyaStatus++;
          siap.push({
            perusahaanId: p.noInduk,
            pegawaiId: null,
            jenisAkses,
            status,
          });
        } else {
          kosong++;
        }
        continue;
      }

      // Semua pemegang bidang ini, bukan cuma yang paling baru.
      for (const orang of pemegang) {
        const pegawaiId = kodeKe.get(orang.kode);
        if (HANYA_KODE) {
          if (!pegawaiId) kandidat.push({ kodePegawai: orang.kode, jenisAkses, status, tanggal: orang.tanggal });
          continue;
        }
        if (!pegawaiId) {
          kodeTakDikenal++;
          contohTakDikenal.set(
            orang.kode,
            (contohTakDikenal.get(orang.kode) ?? 0) + 1,
          );
          continue;
        }

        // Aturan hari: tanpa daily yang cukup baru, akses dianggap sudah
        // lepas. Tidak punya daily sama sekali juga berarti lepas.
        const terakhir = daily.get(`${p.noInduk}\u0000${pegawaiId}`);
        if (acuan) {
          if (!terakhir) {
            tanpaDaily++;
            if (CABUT_TANPA_DAILY) continue;
          } else {
            const umur = Math.round((acuan - terakhir) / 86400000);
            if (umur > ATURAN_HARI) {
              dailyBasi++;
              continue;
            }
          }
        }

        kandidat.push({ pegawaiId, jenisAkses, status, tanggal: orang.tanggal });
      }
    }

    // Terbaru menang saat seorang pegawai melewati batas di perusahaan ini.
    kandidat.sort((a, b) => (b.tanggal ?? 0) - (a.tanggal ?? 0));
    const jumlahPerPegawai = new Map();

    for (const k of kandidat) {
      const pemilik = k.pegawaiId ?? `kode:${k.kodePegawai}`;
      const n = jumlahPerPegawai.get(pemilik) ?? 0;
      if (n >= MAKS_AKSES_PER_PEGAWAI) {
        lewatiBatas++;
        continue;
      }
      jumlahPerPegawai.set(pemilik, n + 1);
      siap.push({
        perusahaanId: p.noInduk,
        pegawaiId: k.pegawaiId ?? null,
        ...(k.kodePegawai ? { kodePegawai: k.kodePegawai } : {}),
        jenisAkses: k.jenisAkses,
        status: k.status,
        // Kolomnya wajib. Token tanpa tanggal dibiarkan memakai default
        // now(), bukan tanggal karangan.
        ...(k.tanggal ? { tanggalDibuat: k.tanggal } : {}),
      });
    }
  }

  const teratas = [...contohTakDikenal.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10)
    .map(([k, n]) => `${k}=${n}`)
    .join(" ");

  console.log("");
  console.log(`  akan dimasukkan        : ${siap.length}`);
  console.log(`  kolom kosong           : ${kosong}`);
  console.log(`  status tanpa pemegang  : ${hanyaStatus}`);
  console.log(`  token tak terbaca      : ${rusak}`);
  console.log(`  kode tanpa pegawai     : ${kodeTakDikenal}`);
  if (teratas) console.log(`    terbanyak            : ${teratas}`);
  console.log(`  dilewati, sudah terisi : ${lewatiAda}`);
  console.log(`  dilewati, batas 2 akses: ${lewatiBatas}`);
  console.log(
    `  tanpa daily            : ${tanpaDaily}` +
      (CABUT_TANPA_DAILY ? " (dicabut)" : " (dibiarkan)"),
  );
  console.log(`  dicabut, daily > ${String(ATURAN_HARI).padEnd(3)}hari: ${dailyBasi}`);

  if (DRY_RUN) {
    console.log("\n--dry-run: tidak ada yang ditulis.");
    return;
  }

  console.log("\nMenulis...");
  let masuk = 0;
  for (let i = 0; i < siap.length; i += UKURAN_BATCH) {
    const r = await prisma.hakAksesKaryawan.createMany({
      data: siap.slice(i, i + UKURAN_BATCH),
    });
    masuk += r.count;
    process.stdout.write(`\r  ${masuk}/${siap.length}`);
  }

  console.log(`\n\nSelesai. ${masuk} baris hak akses dimasukkan.`);
  console.log(`Total di database: ${await prisma.hakAksesKaryawan.count()}`);
}

main()
  .catch((e) => {
    console.error("Gagal:", e.message);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
