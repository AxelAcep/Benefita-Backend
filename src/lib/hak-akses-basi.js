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
 * Pemegang yang tidak membuat daily activity di perusahaan itu selama 180
 * hari kehilangan aksesnya sendiri, dan bidangnya menjadi AM supaya orang
 * lain bisa langsung mengambilnya. Hitungannya dari daily terakhir pemegang
 * di perusahaan tersebut; kalau ia belum pernah membuat daily sama sekali,
 * dari tanggal ia mulai memegang.
 */

const ATURAN_HARI = 180;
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
    },
  });
  if (pemegang.length === 0) return [];

  const basi = [];
  for (const akses of pemegang) {
    const terakhir = await prisma.dailyActivity.findFirst({
      where: { perusahaanId, pegawaiId: akses.pegawaiId },
      orderBy: { tanggal: "desc" },
      select: { tanggal: true },
    });

    // Belum pernah daily: dihitung sejak ia mulai memegang. Tanggal mulai
    // yang tidak diketahui (riwayat lama tanpa tanggal) dilewati, bukan
    // ditebak: mencabut atas dasar tanggal karangan lebih buruk daripada
    // membiarkannya.
    const dasar = dariIso(terakhir?.tanggal) ?? akses.tanggalDibuat ?? null;
    if (!dasar) continue;

    const hari = selisihHari(dasar, sekarang);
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
};
