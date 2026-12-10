const { PrismaClient } = require("@prisma/client");
const prisma = new PrismaClient();

const jadwalSelect = {
  noJadwal: true, kodePelatihan: true, judulLengkap: true,
  tglMulai: true, tglSelesai: true, kota: true, lokasiDetail: true, metode: true,
};
const tentatif = { equals: "TENTATIF", mode: "insensitive" };
const gagal = (status, message) => Object.assign(new Error(message), { status });
const hariJakarta = (date) => new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Jakarta", year: "numeric", month: "2-digit", day: "2-digit",
}).format(date);

async function rencanaPindah(db, noJadwal, now = new Date()) {
  const asal = await db.jadwalTraining.findUnique({ where: { noJadwal }, select: jadwalSelect });
  if (!asal) throw gagal(404, "Jadwal asal tidak ditemukan.");
  if (!asal.tglMulai) throw gagal(400, "Tanggal mulai jadwal ini belum ditentukan. Lengkapi tanggal sebelum memindahkan peserta.");
  const [tujuan, peserta] = await Promise.all([
    db.jadwalTraining.findFirst({
      where: {
        kodePelatihan: asal.kodePelatihan,
        noJadwal: { not: noJadwal },
        tglMulai: {
          gt: new Date(`${hariJakarta(asal.tglMulai)}T23:59:59.999+07:00`),
          gte: new Date(`${hariJakarta(now)}T00:00:00+07:00`),
        },
        status: { notIn: ["BATAL", "CANCEL"], mode: "insensitive" },
      },
      orderBy: [{ tglMulai: "asc" }, { noJadwal: "asc" }],
      select: jadwalSelect,
    }),
    db.pesertaTraining.findMany({
      where: { noJadwal, status: tentatif },
      select: { id: true, nama: true, status: true, metode: true, perusahaan: { select: { company: true } } },
      orderBy: [{ nama: "asc" }, { id: "asc" }],
    }),
  ]);
  return {
    asal, tujuan, peserta,
    pesan: !tujuan
      ? `Belum ada jadwal pelatihan ${asal.judulLengkap} (${asal.kodePelatihan}) setelah jadwal ini yang tersedia di hari mendatang.`
      : !peserta.length ? "Tidak ada peserta tentatif pada jadwal ini untuk dipindahkan." : null,
  };
}

function balasGalat(res, error) {
  if (error.code === "P2034") return res.status(409).json({ message: "Data berubah saat pemindahan. Muat ulang dan konfirmasi kembali." });
  return res.status(error.status || 500).json({ message: error.status ? error.message : "Gagal memindahkan peserta. Silakan coba lagi." });
}

const getRencanaPindahPeserta = async (req, res) => {
  try { res.json({ data: await rencanaPindah(prisma, req.params.noJadwal) }); }
  catch (error) { balasGalat(res, error); }
};

const pindahPeserta = async (req, res) => {
  try {
    if (!req.user?.pegawaiId) throw gagal(401, "Akun pegawai tidak ditemukan.");
    const { pesertaIds, semua, tujuanNoJadwal, tujuanTanggal } = req.body || {};
    if (typeof semua !== "boolean" || !Array.isArray(pesertaIds) || !pesertaIds.length ||
      pesertaIds.some((id) => !Number.isSafeInteger(id) || id < 1) ||
      new Set(pesertaIds).size !== pesertaIds.length ||
      typeof tujuanNoJadwal !== "string" || typeof tujuanTanggal !== "string") {
      throw gagal(400, "Pilih peserta dan konfirmasikan jadwal tujuan terlebih dahulu.");
    }
    const result = await prisma.$transaction(async (tx) => {
      const rencana = await rencanaPindah(tx, req.params.noJadwal);
      if (!rencana.tujuan) throw gagal(409, rencana.pesan);
      if (rencana.tujuan.noJadwal !== tujuanNoJadwal || rencana.tujuan.tglMulai.toISOString() !== tujuanTanggal) {
        throw gagal(409, "Jadwal tujuan berubah. Muat ulang untuk melihat jadwal terdekat dan konfirmasi kembali.");
      }
      const eligible = new Set(rencana.peserta.map((p) => p.id));
      if (pesertaIds.some((id) => !eligible.has(id)) || (semua && eligible.size !== pesertaIds.length)) {
        throw gagal(409, "Daftar atau status peserta berubah. Muat ulang dan pilih kembali peserta tentatif yang akan dipindahkan.");
      }
      const moved = await tx.pesertaTraining.updateMany({
        where: { id: { in: pesertaIds }, noJadwal: req.params.noJadwal, status: tentatif },
        data: { noJadwal: tujuanNoJadwal, tglMulai: rencana.tujuan.tglMulai, updateOleh: req.user.pegawaiId },
      });
      if (moved.count !== pesertaIds.length) throw gagal(409, "Data peserta berubah. Muat ulang dan konfirmasi kembali.");
      return { jumlah: moved.count, tujuan: rencana.tujuan };
    }, { isolationLevel: "Serializable" });
    res.json({ data: result });
  } catch (error) { balasGalat(res, error); }
};

module.exports = { getRencanaPindahPeserta, pindahPeserta };
