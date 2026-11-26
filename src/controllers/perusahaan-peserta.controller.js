const { PrismaClient } = require("@prisma/client");
const prisma = new PrismaClient();

const getPesertaLengkapPerusahaan = async (req, res) => {
  try {
    const { noInduk } = req.params;
    const page = Number(req.query.page ?? 1);
    const limit = Number(req.query.limit ?? 10);
    const search = req.query.search ?? "";
    if (!Number.isSafeInteger(page) || page < 1 || !Number.isSafeInteger(limit) || limit < 1 || limit > 100 ||
        !Number.isSafeInteger((page - 1) * limit) || typeof search !== "string") {
      return res.status(400).json({ message: "Parameter halaman, batas data, atau pencarian tidak valid." });
    }
    const perusahaan = await prisma.tabPerusahaan.findUnique({ where: { noInduk }, select: { noInduk: true } });
    if (!perusahaan) return res.status(404).json({ message: "Perusahaan tidak ditemukan." });
    const query = search.trim();
    const where = {
      noIndukPerusahaan: noInduk,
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

module.exports = { getPesertaLengkapPerusahaan };
