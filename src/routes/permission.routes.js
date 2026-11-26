const express = require("express");
const router = express.Router();
const {
  getPermissionMatrix,
  updatePermissionMatrix,
  getMyPermission,
} = require("../controllers");
const {
  authMiddleware,
  authorizeRole,
} = require("../middlewares/auth.middleware");

// Izin milik sendiri — semua role yang sudah login boleh baca.
router.get("/me", authMiddleware, getMyPermission);

// Pengaturan matriks: SUPER_ADMIN saja, dan sengaja TIDAK memakai
// authorize() dari tabel permission. Lihat alasannya di permission.controller.js.
router.get("/", authMiddleware, authorizeRole("SUPER_ADMIN"), getPermissionMatrix);
router.put("/", authMiddleware, authorizeRole("SUPER_ADMIN"), updatePermissionMatrix);

module.exports = router;
