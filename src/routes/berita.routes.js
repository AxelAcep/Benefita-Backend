const express = require("express");
const router = express.Router();

const {
  createBerita,
  getBeritaAktif,
  getAllBerita,
  updateBerita,
  getBeritaById,
} = require("../controllers");
const { authMiddleware } = require("../middlewares/auth.middleware");
const { authorize } = require("../middlewares/permission.middleware");

// Sebelumnya kelima rute ini tidak memakai authMiddleware sama pun, jadi
// berita bisa dibaca dan diubah siapa saja tanpa login. Halaman publik
// /pengumuman tidak memakai endpoint ini — ia memakai informasi link
// jadwal — sehingga penutupan ini tidak memutus akses publik mana pun.
router.post("/", authMiddleware, authorize("training", "create"), createBerita);
router.get("/", authMiddleware, authorize("training", "read"), getBeritaAktif);
router.get(
  "/riwayat",
  authMiddleware,
  authorize("training", "read"),
  getAllBerita,
);
router.get(
  "/riwayat/:id",
  authMiddleware,
  authorize("training", "read"),
  getBeritaById,
);
router.patch(
  "/:id",
  authMiddleware,
  authorize("training", "update"),
  updateBerita,
);

module.exports = router;
