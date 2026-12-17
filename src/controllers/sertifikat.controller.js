const prisma = require("../lib/prisma");
const { namaInstansiPeserta } = require("../lib/nama-instansi");
const { SERTIFIKAT_BERLAKU } = require("../lib/nomor-sertifikat");

const getRekapSertifikat = async (req, res) => {
  try {
    const { noJadwal } = req.params;
    const jadwal = await prisma.jadwalTraining.findUnique({
      where: { noJadwal },
      select: { noJadwal: true, judulLengkap: true, kota: true, tglMulai: true, tglSelesai: true },
    });
    if (!jadwal) return res.status(404).json({ message: "Jadwal training tidak ditemukan." });
    const baris = await prisma.sertifikatPelatihan.findMany({
      where: { noJadwal, ...SERTIFIKAT_BERLAKU },
      orderBy: [{ noSertifikat: { sort: "asc", nulls: "last" } }, { id: "asc" }],
      include: {
        pesertaTraining: {
          select: {
            namaPerusahaanBiodata: true,
            namaPerusahaan: true,
            instansi: true,
            perusahaan: { select: { company: true } },
          },
        },
      },
    });

    // Sertifikat memakai nama instansi yang ditulis peserta di biodata, bukan
    // nama perusahaan di database. Baris lama tanpa kaitan peserta tetap
    // memakai instansi yang tersimpan pada sertifikatnya.
    const rows = baris.map(({ pesertaTraining, ...row }) => ({
      ...row,
      instansi: pesertaTraining
        ? (namaInstansiPeserta(pesertaTraining) ?? row.instansi)
        : row.instansi,
    }));

    res.json({ data: {
      jadwal,
      pelatihan: rows.filter((row) => row.ujian !== "Ujian"),
      ujian: rows.filter((row) => row.ujian === "Ujian"),
    } });
  } catch (error) {
    res.status(500).json({ message: "Gagal mengambil rekap sertifikat.", error: error.message });
  }
};

const updateRekapSertifikat = async (req, res) => {
  try {
    const id = Number(req.params.id);
    const { noJadwal } = req.params;
    const { noSertifikat, noReg, updatedAt } = req.body ?? {};
    if (!Number.isInteger(id) || id < 1 || id > 2147483647) {
      return res.status(400).json({ message: "ID sertifikat tidak valid." });
    }
    if (![noSertifikat, noReg].every((value) => typeof value === "string" && value.length <= 200)) {
      return res.status(400).json({ message: "Nomor sertifikat dan registrasi harus berupa teks, maksimal 200 karakter." });
    }
    if (typeof updatedAt !== "string" || Number.isNaN(Date.parse(updatedAt))) {
      return res.status(400).json({ message: "Versi data sertifikat tidak valid. Muat ulang halaman." });
    }
    const result = await prisma.sertifikatPelatihan.updateMany({
      where: { id, noJadwal, updatedAt: new Date(updatedAt) },
      data: {
        noSertifikat: noSertifikat.trim() || null,
        noReg: noReg.trim() || null,
        updatedAt: new Date(Math.max(Date.now(), Date.parse(updatedAt) + 1)),
      },
    });
    if (!result.count) {
      const existing = await prisma.sertifikatPelatihan.findFirst({ where: { id, noJadwal } });
      if (!existing) return res.status(404).json({ message: "Sertifikat tidak ditemukan pada jadwal ini." });
      return res.status(409).json({ message: "Sertifikat sudah diperbarui. Muat ulang data sebelum menyimpan kembali." });
    }
    const data = await prisma.sertifikatPelatihan.findUnique({ where: { id } });
    res.json({ data });
  } catch (error) {
    res.status(500).json({ message: "Gagal memperbarui sertifikat.", error: error.message });
  }
};

module.exports = { getRekapSertifikat, updateRekapSertifikat };
