const express = require("express");
const router = express.Router();
const {
  getRoleList,
  createRole,
  updateRole,
  deleteRole,
} = require("../controllers");
const { authMiddleware } = require("../middlewares/auth.middleware");
const { authorize } = require("../middlewares/permission.middleware");

// Daftar role boleh dibaca semua yang sudah login: dipakai dropdown pada
// halaman karyawan untuk memilih role pengguna.
router.get("/", authMiddleware, getRoleList);

// Kelola role diatur lewat modul "pengaturan" pada matriks izin, bukan
// dipaku ke SUPER_ADMIN. Aman karena role baru dibuat dengan seluruh
// izinnya false — ia tidak punya kuasa apa pun sampai matriksnya
// dicentang, dan pencentangan itu tetap SUPER_ADMIN saja.
router.post("/", authMiddleware, authorize("pengaturan", "create"), createRole);
router.put(
  "/:kode",
  authMiddleware,
  authorize("pengaturan", "update"),
  updateRole,
);
router.delete(
  "/:kode",
  authMiddleware,
  authorize("pengaturan", "delete"),
  deleteRole,
);

module.exports = router;
