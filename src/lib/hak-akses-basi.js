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
 * Pemegang yang tidak membuat daily activity di perusahaan itu selama 190
 * hari kehilangan aksesnya sendiri, dan bidangnya menjadi AM. Hitungannya
 * kembali ke 0 pada kejadian TERBARU di antara tiga ini (lihat tanggalDasar):
 *
 *   - pemegang membuat daily di perusahaan itu, kategori apa pun. Surat
 *     konfirmasi termasuk, karena selalu membuat daily;
 *   - pemegang mulai memegang bidangnya;
 *   - data perusahaan diinput.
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

/** Hari kalender WIB sejak tanggalDasar; 0 berarti baru direset hari ini. */
const hariTanpaDaily = (kejadian, sekarang = new Date()) => {
  const dasar = tanggalDasar(kejadian, sekarang);
  return dasar ? selisihHari(dasar, tanggalWib(sekarang)) : null;
};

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
      tanggalDibuat: true,
      pegawai: { select: { nama: true } },
      perusahaan: { select: { dateInput: true } },
    },
  });
  if (pemegang.length === 0) return [];

  const basi = [];
  for (const akses of pemegang) {
    const terakhir = await prisma.dailyActivity.findFirst({
      where: { perusahaanId, pegawaiId: akses.pegawaiId },
      orderBy: { createdAt: "desc" },
      select: { createdAt: true },
    });

    // Belum pernah daily dan tanggal mulainya tidak diketahui (riwayat lama):
    // dilewati, bukan ditebak. Mencabut atas dasar tanggal karangan lebih
    // buruk daripada membiarkannya.
    if (!terakhir && !akses.tanggalDibuat) continue;
    const kejadian = [terakhir?.createdAt, akses.tanggalDibuat, akses.perusahaan?.dateInput];
    const dasar = tanggalDasar(kejadian, sekarang);
    if (!dasar) continue;

    const hari = hariTanpaDaily(kejadian, sekarang);
    if (hari <= ATURAN_HARI) continue;

    basi.push({
      jenisAkses: akses.jenisAkses,
      pegawaiId: akses.pegawaiId,
      nama: akses.pegawai?.nama ?? null,
      dariDaily: Boolean(terakhir),
      tanggalDasar: dasar,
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
          diubahOleh: `sistem (${item.hari} hari tanpa daily)`,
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
};
