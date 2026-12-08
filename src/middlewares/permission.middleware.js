/**
 * Penegakan hak akses berbasis tabel `permission`.
 *
 * Pakai SETELAH authMiddleware, karena butuh req.user.role dari JWT:
 *   router.delete("/tuk/:id", authMiddleware, authorize("training", "delete"), deleteTUK);
 *
 * Inilah lapisan yang benar-benar mengamankan. Ceklis di frontend hanya
 * menyembunyikan tombol; tanpa middleware ini endpoint tetap bisa dipanggil
 * langsung oleh siapa pun yang punya token.
 */
const { PrismaClient } = require("@prisma/client");

const prisma = new PrismaClient();

const AKSI_VALID = ["create", "read", "update", "delete"];

// ponytail: cache di memori proses. Kalau nanti backend jalan multi-instance,
// satu instance bisa menyimpan izin basi sampai TTL habis. Naikkan ke Redis
// atau turunkan TTL kalau itu terjadi.
const TTL_MS = 60 * 1000;
const cache = new Map(); // "ROLE:modul" -> { izin, kedaluwarsa }

/** Dipanggil setelah matriks diubah, supaya perubahan langsung terasa. */
function resetCachePermission() {
  cache.clear();
}

async function ambilIzin(role, modul) {
  const kunci = `${role}:${modul}`;
  const tersimpan = cache.get(kunci);
  if (tersimpan && tersimpan.kedaluwarsa > Date.now()) {
    return tersimpan.izin;
  }

  const izin = await prisma.permission.findUnique({
    where: { role_modul: { role, modul } },
  });

  cache.set(kunci, { izin, kedaluwarsa: Date.now() + TTL_MS });
  return izin;
}

/**
 * @param {string} modul - contoh: "training", "accounting"
 * @param {"create"|"read"|"update"|"delete"} aksi
 */
const authorize = (modul, aksi) => {
  if (!AKSI_VALID.includes(aksi)) {
    throw new Error(
      `authorize(): aksi "${aksi}" tidak dikenal. Pilih salah satu dari ${AKSI_VALID.join(", ")}.`,
    );
  }

  return async (req, res, next) => {
    const role = req.user?.role;

    if (!role) {
      return res.status(401).json({ message: "Sesi tidak valid." });
    }

    try {
      const izin = await ambilIzin(role, modul);

      // Baris belum ada = belum pernah di-seed untuk modul ini.
      // Tolak, jangan izinkan: lebih baik user lapor tidak bisa akses
      // daripada diam-diam terbuka buat semua role.
      if (!izin || izin[aksi] !== true) {
        return res.status(403).json({
          message: `Akses ditolak. Role ${role} tidak punya izin ${aksi} pada modul ${modul}.`,
        });
      }

      return next();
    } catch (err) {
      console.error("Gagal memeriksa hak akses:", err);
      return res.status(500).json({ message: "Gagal memeriksa hak akses." });
    }
  };
};

module.exports = { authorize, ambilIzin, resetCachePermission, AKSI_VALID };
