const express = require("express");
const {
  getMateri,
  uploadMateri,
  hapusMateri,
  unduhJadwalTahunan,
} = require("../controllers/materi.controller");
const { authMiddleware, authorizeRole } = require("../middlewares/auth.middleware");
const { uploadMateriAdmin } = require("../middlewares/upload.middleware");

const router = express.Router();

// Dibaca siapa saja yang sudah masuk; hanya admin yang boleh mengubah.
router.get("/", authMiddleware, getMateri);
// Template jadwal tahunan dengan WA + nama pengunduh di blok kontaknya.
router.get("/jadwal-tahunan/unduh", authMiddleware, unduhJadwalTahunan);

router.post(
  "/",
  authMiddleware,
  authorizeRole("SUPER_ADMIN", "ADMIN"),
  uploadMateriAdmin.single("file"),
  uploadMateri,
);

router.delete(
  "/:nama",
  authMiddleware,
  authorizeRole("SUPER_ADMIN", "ADMIN"),
  hapusMateri,
);

module.exports = router;
