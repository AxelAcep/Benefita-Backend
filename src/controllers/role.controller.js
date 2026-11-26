/**
 * CRUD role.
 *
 * Role dulunya enum Prisma, jadi menambah satu role berarti migrasi baru.
 * Sekarang tabel, supaya bisa dibuat dari halaman pengaturan.
 *
 * Kelola role dijaga modul "pengaturan" pada matriks izin, lihat
 * role.routes.js. Itu aman karena role baru dibuat dengan seluruh izinnya
 * false: ia tidak punya kuasa apa pun sampai matriksnya dicentang, dan
 * pencentangan itu sendiri tetap SUPER_ADMIN saja.
 */
const { PrismaClient } = require("@prisma/client");
const { resetCachePermission } = require("../middlewares/permission.middleware");

const prisma = new PrismaClient();

/** Modul yang dipakai matriks izin; role baru dibuatkan barisnya untuk semua. */
const ambilDaftarModul = async () => {
  const rows = await prisma.permission.findMany({
    distinct: ["modul"],
    select: { modul: true },
    orderBy: { modul: "asc" },
  });
  return rows.map((r) => r.modul);
};

/** Kode role dibakukan: huruf besar, spasi dan tanda jadi garis bawah. */
const bakukanKode = (teks) =>
  String(teks)
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");

/** GET /api/role */
const getRoleList = async (req, res) => {
  try {
    const roles = await prisma.role.findMany({ orderBy: { kode: "asc" } });

    // Jumlah pengguna per role, supaya halaman bisa memperingatkan sebelum
    // menghapus role yang masih dipakai.
    const jumlah = await prisma.user.groupBy({ by: ["role"], _count: true });
    const peta = Object.fromEntries(jumlah.map((j) => [j.role, j._count]));

    return res.json({
      data: roles.map((r) => ({ ...r, jumlahPengguna: peta[r.kode] ?? 0 })),
    });
  } catch (err) {
    console.error("Gagal mengambil daftar role:", err);
    return res.status(500).json({ message: "Gagal mengambil daftar role." });
  }
};

/**
 * POST /api/role
 * Body: { kode, nama, deskripsi? }
 * Role baru langsung dibuatkan baris izin untuk semua modul, semuanya
 * false — supaya tidak ada modul yang diam-diam terbuka.
 */
const createRole = async (req, res) => {
  try {
    const { nama, deskripsi } = req.body;
    const kode = bakukanKode(req.body?.kode ?? nama ?? "");

    if (!kode) {
      return res.status(400).json({ message: "Kode role wajib diisi." });
    }
    if (!nama || !String(nama).trim()) {
      return res.status(400).json({ message: "Nama role wajib diisi." });
    }

    const sudahAda = await prisma.role.findUnique({ where: { kode } });
    if (sudahAda) {
      return res
        .status(409)
        .json({ message: `Role dengan kode ${kode} sudah ada.` });
    }

    const modul = await ambilDaftarModul();

    const role = await prisma.$transaction(async (tx) => {
      const dibuat = await tx.role.create({
        data: {
          kode,
          nama: String(nama).trim(),
          deskripsi: deskripsi ? String(deskripsi).trim() : null,
          bawaan: false,
        },
      });

      if (modul.length > 0) {
        await tx.permission.createMany({
          data: modul.map((m) => ({ role: kode, modul: m })),
          skipDuplicates: true,
        });
      }

      return dibuat;
    });

    resetCachePermission();

    return res.status(201).json({
      message: "Role berhasil dibuat.",
      data: { ...role, jumlahPengguna: 0 },
      modulDibuat: modul.length,
    });
  } catch (err) {
    console.error("Gagal membuat role:", err);
    return res.status(500).json({ message: "Gagal membuat role." });
  }
};

/**
 * PUT /api/role/:kode
 * Hanya nama dan deskripsi yang bisa diubah. Kode tidak: ia dipakai
 * sebagai nilai pada User.role, Permission.role, dan di dalam JWT yang
 * sudah beredar.
 */
const updateRole = async (req, res) => {
  try {
    const { kode } = req.params;
    const { nama, deskripsi } = req.body;

    const role = await prisma.role.findUnique({ where: { kode } });
    if (!role) {
      return res.status(404).json({ message: "Role tidak ditemukan." });
    }

    if (nama !== undefined && !String(nama).trim()) {
      return res.status(400).json({ message: "Nama role tidak boleh kosong." });
    }

    const diubah = await prisma.role.update({
      where: { kode },
      data: {
        nama: nama === undefined ? role.nama : String(nama).trim(),
        deskripsi:
          deskripsi === undefined
            ? role.deskripsi
            : deskripsi
              ? String(deskripsi).trim()
              : null,
      },
    });

    return res.json({ message: "Role berhasil diperbarui.", data: diubah });
  } catch (err) {
    console.error("Gagal memperbarui role:", err);
    return res.status(500).json({ message: "Gagal memperbarui role." });
  }
};

/**
 * DELETE /api/role/:kode
 * Ditolak kalau role bawaan atau masih dipakai pengguna. Baris izinnya
 * ikut terhapus lewat ON DELETE CASCADE.
 */
const deleteRole = async (req, res) => {
  try {
    const { kode } = req.params;

    const role = await prisma.role.findUnique({ where: { kode } });
    if (!role) {
      return res.status(404).json({ message: "Role tidak ditemukan." });
    }
    if (role.bawaan) {
      return res.status(409).json({
        message: `Role ${kode} adalah role bawaan sistem dan tidak bisa dihapus.`,
      });
    }

    const dipakai = await prisma.user.count({ where: { role: kode } });
    if (dipakai > 0) {
      return res.status(409).json({
        message: `Role ${kode} masih dipakai ${dipakai} pengguna. Pindahkan dulu pengguna itu ke role lain.`,
      });
    }

    await prisma.role.delete({ where: { kode } });
    resetCachePermission();

    return res.json({ message: "Role berhasil dihapus." });
  } catch (err) {
    console.error("Gagal menghapus role:", err);
    return res.status(500).json({ message: "Gagal menghapus role." });
  }
};

module.exports = { getRoleList, createRole, updateRole, deleteRole };
