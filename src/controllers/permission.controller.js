/**
 * Pengaturan matriks hak akses (halaman ceklis admin).
 *
 * Semua endpoint di sini SUPER_ADMIN saja — dipasang di permission.routes.js
 * lewat authorizeRole("SUPER_ADMIN"), bukan lewat tabel permission itu
 * sendiri. Alasannya: kalau izin untuk mengubah matriks ikut diatur di dalam
 * matriks, satu ceklis yang salah bisa membuat role lain menaikkan izinnya
 * sendiri, atau membuat semua orang terkunci tanpa jalan balik.
 */
const { PrismaClient } = require("@prisma/client");
const {
  resetCachePermission,
  AKSI_VALID,
} = require("../middlewares/permission.middleware");

const prisma = new PrismaClient();

/**
 * Daftar role dibaca dari tabel, bukan dari enum. Dulu Object.values(
 * RoleStatus): menambah role berarti migrasi baru.
 */
const ambilKodeRole = async () => {
  const rows = await prisma.role.findMany({
    select: { kode: true },
    orderBy: { kode: "asc" },
  });
  return rows.map((r) => r.kode);
};

/**
 * GET /api/permission
 * Matriks penuh untuk halaman ceklis.
 */
const getPermissionMatrix = async (req, res) => {
  try {
    const [rows, roles] = await Promise.all([
      prisma.permission.findMany({
        orderBy: [{ modul: "asc" }, { role: "asc" }],
      }),
      prisma.role.findMany({ orderBy: { kode: "asc" } }),
    ]);

    const modul = [...new Set(rows.map((r) => r.modul))];

    return res.json({
      data: rows,
      meta: { roles, modul, aksi: AKSI_VALID },
    });
  } catch (err) {
    console.error("Gagal mengambil matriks hak akses:", err);
    return res
      .status(500)
      .json({ message: "Gagal mengambil matriks hak akses." });
  }
};

/**
 * PUT /api/permission
 * Body: { items: [{ role, modul, create, read, update, delete }, ...] }
 * Simpan hasil ceklis. Upsert, jadi baris modul baru ikut terbuat.
 */
const updatePermissionMatrix = async (req, res) => {
  try {
    const { items } = req.body;

    if (!Array.isArray(items) || items.length === 0) {
      return res
        .status(400)
        .json({ message: "Body harus berisi array `items` yang tidak kosong." });
    }

    // Validasi dulu seluruh isi, baru tulis. Supaya tidak ada keadaan
    // setengah tersimpan kalau ada satu baris yang bentuknya salah.
    const ROLES = await ambilKodeRole();
    const bersih = [];
    for (const [i, item] of items.entries()) {
      if (!ROLES.includes(item?.role)) {
        return res
          .status(400)
          .json({ message: `items[${i}].role "${item?.role}" tidak dikenal.` });
      }
      if (typeof item?.modul !== "string" || item.modul.trim() === "") {
        return res
          .status(400)
          .json({ message: `items[${i}].modul wajib diisi.` });
      }

      const baris = { role: item.role, modul: item.modul.trim() };
      for (const aksi of AKSI_VALID) {
        baris[aksi] = item[aksi] === true;
      }
      bersih.push(baris);
    }

    await prisma.$transaction(
      bersih.map((b) =>
        prisma.permission.upsert({
          where: { role_modul: { role: b.role, modul: b.modul } },
          create: b,
          update: b,
        }),
      ),
    );

    resetCachePermission();

    return res.json({
      message: "Hak akses berhasil disimpan.",
      tersimpan: bersih.length,
    });
  } catch (err) {
    console.error("Gagal menyimpan matriks hak akses:", err);
    return res
      .status(500)
      .json({ message: "Gagal menyimpan matriks hak akses." });
  }
};

/**
 * GET /api/permission/me
 * Izin milik user yang sedang login. Dipakai frontend untuk menyembunyikan
 * tombol. Boleh diakses semua role — tiap orang hanya melihat izinnya sendiri.
 */
const getMyPermission = async (req, res) => {
  try {
    const role = req.user?.role;
    if (!role) {
      return res.status(401).json({ message: "Sesi tidak valid." });
    }

    const rows = await prisma.permission.findMany({
      where: { role },
      orderBy: { modul: "asc" },
    });

    // Bentuk ringkas supaya enak dipakai di frontend:
    // { training: { create: true, read: true, update: true, delete: false } }
    const data = {};
    for (const r of rows) {
      data[r.modul] = {
        create: r.create,
        read: r.read,
        update: r.update,
        delete: r.delete,
      };
    }

    return res.json({ data, role });
  } catch (err) {
    console.error("Gagal mengambil hak akses user:", err);
    return res.status(500).json({ message: "Gagal mengambil hak akses." });
  }
};

module.exports = {
  getPermissionMatrix,
  updatePermissionMatrix,
  getMyPermission,
};
