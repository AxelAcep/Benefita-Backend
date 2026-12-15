const prisma = require("./prisma");

/**
 * Siapa yang memiliki dan boleh mengubah seorang peserta training.
 *
 * Pemilik peserta bukan orang yang menginput, melainkan pemegang hak akses
 * perusahaan peserta pada bidang yang sama dengan tipe pelatihannya
 * (JudulTraining.tipe: ENV/CSR/TSM/EPM). Pemegang sekarang adalah baris
 * HakAksesKaryawan dengan urutan 0 yang tidak berstatus; baris berstatus
 * (MA/MU/AM) berarti bidangnya sedang tidak dipegang siapa pun.
 */

const JENIS_AKSES = new Set(["ENV", "CSR", "TSM", "EPM"]);
/** Boleh segalanya, termasuk mengganti perusahaan peserta. */
const ROLE_PENUH = ["SUPER_ADMIN", "ADMIN"];
/** Boleh mengedit peserta siapa pun, tapi tidak mengganti perusahaannya. */
const ROLE_EDIT = ["SUPER_ADMIN", "ADMIN", "FINANCE"];

const samaKode = (a, b) =>
  Boolean(a) && String(a).trim().toUpperCase() === String(b ?? "").trim().toUpperCase();

/** Pemegang hak akses perusahaan untuk tipe pelatihan peserta ini. */
const pemilikPeserta = async ({ noJadwal, noIndukPerusahaan }) => {
  const kosong = { jenisAkses: null, pegawaiId: null, kode: null };
  if (!noJadwal || !noIndukPerusahaan) return kosong;

  const jadwal = await prisma.jadwalTraining.findUnique({
    where: { noJadwal },
    select: { judulTraining: { select: { tipe: true } } },
  });
  const jenisAkses = String(jadwal?.judulTraining?.tipe ?? "").trim().toUpperCase();
  if (!JENIS_AKSES.has(jenisAkses)) return kosong;

  const akses = await prisma.hakAksesKaryawan.findFirst({
    where: {
      perusahaanId: noIndukPerusahaan,
      jenisAkses,
      urutan: 0,
      status: null,
      pegawaiId: { not: null },
    },
    select: { pegawaiId: true, pegawai: { select: { userData: true } } },
  });

  return {
    jenisAkses,
    pegawaiId: akses?.pegawaiId ?? null,
    kode: akses?.pegawai?.userData ?? null,
  };
};

/**
 * Hak pengguna atas satu peserta. `peserta` cukup membawa noJadwal,
 * noIndukPerusahaan dan accExecutive.
 */
const izinPeserta = async (user, peserta) => {
  const pemilik = await pemilikPeserta(peserta);
  const role = user?.role;
  const pegawaiId = user?.pegawaiId ?? null;
  const penuh = ROLE_PENUH.includes(role);
  const pemegang = Boolean(pegawaiId) && pemilik.pegawaiId === pegawaiId;

  let accExecutive = false;
  if (!pemegang && pegawaiId && peserta?.accExecutive) {
    const pegawai = await prisma.pegawai.findUnique({
      where: { id: pegawaiId },
      select: { userData: true },
    });
    accExecutive = samaKode(pegawai?.userData, peserta.accExecutive);
  }

  return {
    ...pemilik,
    bolehEdit: ROLE_EDIT.includes(role) || pemegang || accExecutive,
    bolehUbahPerusahaan: penuh,
    // Konfirmasi lebih sempit dari edit: Finance dan Acc. Executive tidak ikut.
    bolehKonfirmasi: penuh || pemegang,
  };
};

module.exports = { pemilikPeserta, izinPeserta, ROLE_PENUH, ROLE_EDIT };
