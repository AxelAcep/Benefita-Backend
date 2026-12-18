const prisma = require("./prisma");

/**
 * Pencabutan hak akses yang basi, dan aturan status mana yang boleh diambil
 * tanpa persetujuan.
 *
 * Aturan (ditetapkan pemilik produk, 15 Desember 2026):
 *
 *   AM        bidang bebas, pegawai boleh mengambilnya langsung.
 *   MA / MU   harus mengajukan permohonan dan menunggu admin.
 *   dipegang  tidak ditawarkan sama sekali.
 *
 * Pemegang yang hitungannya melewati 190 hari kehilangan aksesnya sendiri,
 * dan bidangnya menjadi AM.
 *
 * Hitungan dibaca dari TabPerusahaan.tglRecord<Bidang> ("YYMMDD-NAMA"),
 * kolom yang sama dengan sistem lama, satu per bidang (permintaan 18 Desember
 * 2026; sebelumnya dihitung dari daily). Kolom itu diisi hari ini oleh
 * catatRecord pada setiap pemicu:
 *
 *   - daily di perusahaan itu: bidang kategori daily-nya, ditambah semua
 *     bidang yang dipegang penulisnya. Surat konfirmasi termasuk, karena
 *     selalu membuat daily;
 *   - pegawai mulai memegang bidang (approve, ambil langsung, atau diisi
 *     admin);
 *   - data perusahaan diinput (semua bidang) atau diubah (bidang yang
 *     dipegang pengubahnya).
 *
 * Halaman Akun Perusahaan (BDO) menampilkan hitungan yang sama.
 */

const ATURAN_HARI = 190;
/** Status yang ditulis saat akses dicabut karena tidak ada daily. */
const STATUS_BASI = "AM";
/** Status yang boleh diambil tanpa persetujuan admin. MA, bukan AM. */
const STATUS_AMBIL_LANGSUNG = "MA";

const SEHARI = 24 * 60 * 60 * 1000;

/** Tanggal (UTC tengah malam) dari string "YYYY-MM-DD"; null bila bukan itu. */
const dariIso = (teks) =>
  /^\d{4}-\d{2}-\d{2}$/.test(String(teks ?? "")) ? new Date(`${teks}T00:00:00Z`) : null;

const selisihHari = (sejak, sampai) =>
  Math.floor((sampai.getTime() - sejak.getTime()) / SEHARI);

/** Tanggal kalender WIB dari sebuah waktu, sebagai UTC tengah malam. */
const tanggalWib = (waktu) =>
  dariIso(new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Jakarta" }).format(waktu));

/**
 * Tanggal hitungan dimulai: kejadian terbaru dari daftar, menurut kalender
 * WIB. Tanggal di masa depan (salah ketik pada data lama) diabaikan. Null
 * bila tidak ada satu pun yang diketahui.
 */
const tanggalDasar = (kejadian, sekarang = new Date()) => {
  const hariIni = tanggalWib(sekarang);
  const sah = kejadian.filter(Boolean).map(tanggalWib).filter((t) => t <= hariIni);
  return sah.length ? new Date(Math.max(...sah)) : null;
};

/** Hari kalender WIB sejak kejadian terbaru; 0 berarti baru direset hari ini. */
const hariTanpaDaily = (kejadian, sekarang = new Date()) => {
  const dasar = tanggalDasar(kejadian, sekarang);
  return dasar ? selisihHari(dasar, tanggalWib(sekarang)) : null;
};

const BIDANG = ["ENV", "CSR", "TSM", "EPM"];
const KOLOM_RECORD = { ENV: "tglRecordEnv", CSR: "tglRecordCsr", TSM: "tglRecordTsm", EPM: "tglRecordEpm" };

/**
 * Tanggal dari isi tglRecord ("261203-ENI", "101101"); null bila bukan
 * tanggal, misalnya "0000-00-00". Tahun dua digit selalu 20xx.
 */
const dariRecord = (teks) => {
  const m = /^(\d{2})(\d{2})(\d{2})/.exec(String(teks ?? ""));
  if (!m) return null;
  const t = new Date(Date.UTC(2000 + Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return t.getUTCMonth() === Number(m[2]) - 1 && t.getUTCDate() === Number(m[3]) ? t : null;
};

/** Hari sejak isi tglRecord; null bila kosong atau tanggalnya di masa depan. */
const hariRecord = (teks, sekarang = new Date()) => hariTanpaDaily([dariRecord(teks)], sekarang);

/**
 * Label penulis di tglRecord: prefix pegawai (Pegawai.userData, mis. "NW").
 * Sistem lama menulis nama panggilan ("WULAN"); pemetaannya ke prefix ada di
 * migration-script/asap-tugas-migrate.js (ALIAS). Prefix kosong atau bukan
 * kode orang ("ALL", "...") jatuh ke kata pertama nama.
 */
const labelPenulis = (penulis) => {
  const kode = String(penulis?.userData ?? "").trim().toUpperCase();
  if (/^[A-Z]{2,3}$/.test(kode) && kode !== "ALL") return kode;
  const nama = typeof penulis === "string" ? penulis : penulis?.nama;
  return String(nama ?? "").trim().split(/\s+/)[0].toUpperCase();
};

/** Isi tglRecord untuk hari ini: "YYMMDD-PREFIX", maks 20 karakter. `penulis`: { nama, userData } atau nama. */
const isiRecord = (penulis, sekarang = new Date()) => {
  const tgl = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Jakarta" }).format(sekarang).replaceAll("-", "").slice(2);
  const label = labelPenulis(penulis);
  return (label ? `${tgl}-${label}` : tgl).slice(0, 20);
};

/** Bidang yang sedang dipegang pegawai di satu perusahaan. */
const bidangDipegang = async (db, perusahaanId, pegawaiId) => {
  if (!perusahaanId || !pegawaiId) return [];
  const rows = await db.hakAksesKaryawan.findMany({
    where: { perusahaanId, pegawaiId, urutan: 0 },
    select: { jenisAkses: true },
  });
  return rows.map((r) => r.jenisAkses);
};

/** Reset hitungan Hari bidang-bidang ini ke hari ini. Bidang tak dikenal diabaikan. */
const catatRecord = async (db, perusahaanId, bidang, penulis, sekarang = new Date()) => {
  const kolom = [...new Set(bidang)].map((b) => KOLOM_RECORD[String(b ?? "").toUpperCase()]).filter(Boolean);
  if (!perusahaanId || kolom.length === 0) return;
  const isi = isiRecord(penulis, sekarang);
  await db.tabPerusahaan.updateMany({
    where: { noInduk: perusahaanId },
    data: Object.fromEntries(kolom.map((k) => [k, isi])),
  });
};

/** Pemicu daily: kategori daily-nya ditambah bidang yang dipegang penulis. */
const catatRecordDaily = async (db, perusahaanId, pegawaiId, kategori, penulis) =>
  catatRecord(db, perusahaanId, [kategori, ...(await bidangDipegang(db, perusahaanId, pegawaiId))], penulis);

/**
 * Cabut hak akses basi di satu perusahaan. Mengembalikan daftar yang dicabut
 * (kosong kalau tidak ada). `dryRun` hanya menghitung, tidak menulis.
 *
 * Riwayat tidak pernah ditimpa: tiap pencabutan menambah langkah baru di
 * urutan 0 dan menggeser yang lama, sama seperti approve dan lepas akses.
 */
// Saklar pencabutan otomatis. Dimatikan atas permintaan, 15 Desember 2026.
// Hidupkan dengan CABUT_AKSES_BASI=on di .env. Mode dryRun tetap jalan
// walau saklarnya mati, supaya scripts/cabut-akses-basi.js --dry-run tetap
// bisa dipakai menghitung dampaknya.
const AKTIF = (process.env.CABUT_AKSES_BASI || "").trim().toLowerCase() === "on";

const cabutAksesBasi = async (perusahaanId, { dryRun = false, sekarang = new Date() } = {}) => {
  if (!perusahaanId) return [];
  if (!AKTIF && !dryRun) return [];

  const pemegang = await prisma.hakAksesKaryawan.findMany({
    where: { perusahaanId, urutan: 0, pegawaiId: { not: null } },
    select: {
      jenisAkses: true,
      pegawaiId: true,
      pegawai: { select: { nama: true } },
      perusahaan: { select: Object.fromEntries(Object.values(KOLOM_RECORD).map((k) => [k, true])) },
    },
  });
  if (pemegang.length === 0) return [];

  const basi = [];
  for (const akses of pemegang) {
    const record = akses.perusahaan?.[KOLOM_RECORD[akses.jenisAkses]];
    // tglRecord kosong: dilewati, bukan ditebak. Mencabut atas dasar tanggal
    // karangan lebih buruk daripada membiarkannya.
    const hari = hariRecord(record, sekarang);
    if (hari === null || hari <= ATURAN_HARI) continue;

    basi.push({
      jenisAkses: akses.jenisAkses,
      pegawaiId: akses.pegawaiId,
      nama: akses.pegawai?.nama ?? null,
      record,
      hari,
    });
  }

  if (dryRun || basi.length === 0) return basi;

  for (const item of basi) {
    await prisma.$transaction(async (tx) => {
      // Pastikan pemegangnya belum berubah sejak pemeriksaan di atas.
      const kini = await tx.hakAksesKaryawan.findFirst({
        where: { perusahaanId, jenisAkses: item.jenisAkses, urutan: 0 },
        select: { pegawaiId: true },
      });
      if (kini?.pegawaiId !== item.pegawaiId) return;

      await tx.hakAksesKaryawan.updateMany({
        where: { perusahaanId, jenisAkses: item.jenisAkses },
        data: { urutan: { increment: 1 } },
      });
      await tx.hakAksesKaryawan.create({
        data: {
          perusahaanId,
          jenisAkses: item.jenisAkses,
          pegawaiId: null,
          status: STATUS_BASI,
          tanggalDibuat: sekarang,
          urutan: 0,
        },
      });
      await tx.logPerubahanPerusahaan.create({
        data: {
          perusahaanId,
          field: `AKSES_${item.jenisAkses}`,
          dataLama: item.nama ?? "KOSONG",
          dataBaru: STATUS_BASI,
          diubahOleh: `sistem (${item.hari} hari sejak ${item.record})`,
        },
      });
    });
  }

  return basi;
};

module.exports = {
  cabutAksesBasi,
  ATURAN_HARI,
  STATUS_BASI,
  STATUS_AMBIL_LANGSUNG,
  dariIso,
  selisihHari,
  tanggalDasar,
  hariTanpaDaily,
  BIDANG,
  KOLOM_RECORD,
  dariRecord,
  hariRecord,
  isiRecord,
  bidangDipegang,
  catatRecord,
  catatRecordDaily,
};
