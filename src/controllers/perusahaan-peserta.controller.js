const prisma = require("../lib/prisma");
const { SERTIFIKAT_BERLAKU } = require("../lib/nomor-sertifikat");

const getPesertaLengkapPerusahaan = async (req, res) => {
  try {
    const { noInduk } = req.params;
    const page = Number(req.query.page ?? 1);
    const limit = Number(req.query.limit ?? 200);
    const search = req.query.search ?? "";
    if (!Number.isSafeInteger(page) || page < 1 || !Number.isSafeInteger(limit) || limit < 1 || limit > 1000 ||
        !Number.isSafeInteger((page - 1) * limit) || typeof search !== "string") {
      return res.status(400).json({ message: "Parameter halaman, batas data, atau pencarian tidak valid." });
    }
    const perusahaan = await prisma.tabPerusahaan.findUnique({ where: { noInduk }, select: { noInduk: true } });
    if (!perusahaan) return res.status(404).json({ message: "Perusahaan tidak ditemukan." });
    const query = search.trim();
    const where = {
      noIndukPerusahaan: noInduk,
      AND: SERTIFIKAT_BERLAKU,
      ...(query && { OR: [
        { nama: { contains: query, mode: "insensitive" } },
        { jabatan: { contains: query, mode: "insensitive" } },
        { kodePelatihan: { contains: query, mode: "insensitive" } },
        { periodePelatihan: { contains: query, mode: "insensitive" } },
      ] }),
    };
    const [total, data] = await prisma.$transaction([
      prisma.sertifikatPelatihan.count({ where }),
      prisma.sertifikatPelatihan.findMany({
        where,
        select: {
          id: true, nama: true, jabatan: true, statusKaryawan: true,
          kodePelatihan: true, periodePelatihan: true, noJadwal: true,
        },
        orderBy: [{ nama: "asc" }, { periodePelatihan: "asc" }, { id: "asc" }],
        skip: (page - 1) * limit,
        take: limit,
      }),
    ], { isolationLevel: "RepeatableRead" });
    res.json({ data, meta: { total, page, limit, totalPages: Math.max(1, Math.ceil(total / limit)) } });
  } catch (error) {
    res.status(500).json({ message: "Gagal mengambil peserta perusahaan.", error: error.message });
  }
};

/**
 * Detail satu peserta untuk modal di tab Peserta. Data kontak ada di
 * PesertaTraining; tidak semua sertifikat terhubung ke sana (data lama),
 * jadi `peserta` bisa null. Kolom pembayaran sengaja tidak dikirim.
 */
const getPesertaLengkapDetail = async (req, res) => {
  try {
    const { noInduk } = req.params;
    const id = Number(req.params.id);
    if (!Number.isSafeInteger(id) || id < 1) return res.status(400).json({ message: "ID peserta tidak valid." });
    const row = await prisma.sertifikatPelatihan.findFirst({
      where: { id, noIndukPerusahaan: noInduk },
      select: {
        id: true, nama: true, jabatan: true, statusKaryawan: true, kodePelatihan: true,
        periodePelatihan: true, tanggalPelatihan: true, noJadwal: true, instansi: true,
        noSertifikat: true, noReg: true, ujian: true,
        jadwalTraining: { select: { judulLengkap: true, tglMulai: true, tglSelesai: true, metode: true, kota: true } },
        pesertaTraining: {
          select: {
            noHp: true, noTelp: true, email: true, alamat: true, dep: true,
            tempatLahir: true, tanggalLahir: true, jenisKelamin: true, gender: true,
            alamatPengirimanSertifikat: true, catatan: true,
          },
        },
      },
    });
    if (!row) return res.status(404).json({ message: "Peserta tidak ditemukan." });
    const { jadwalTraining, pesertaTraining, ...sertifikat } = row;
    res.json({ data: { ...sertifikat, jadwal: jadwalTraining, peserta: pesertaTraining } });
  } catch (error) {
    res.status(500).json({ message: "Gagal mengambil detail peserta.", error: error.message });
  }
};

module.exports = { getPesertaLengkapPerusahaan, getPesertaLengkapDetail };
