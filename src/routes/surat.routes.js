// routes/permintaanSurat.js
const express = require("express");
const router = express.Router();
const {
  createPermintaanSurat,
  updatePermintaanSurat,
  getListPermintaanSurat,
  getPermintaanSurat,
  deletePermintaanSurat,
} = require("../controllers");
const { authMiddleware } = require("../middlewares/auth.middleware");
const { authorize } = require("../middlewares/permission.middleware");

// Sebelumnya tanpa authMiddleware sama sekali, termasuk rute hapus.

router.post(
  "/",
  authMiddleware,
  authorize("dokumen", "create"),
  createPermintaanSurat
);
router.get(
  "/",
  authMiddleware,
  authorize("dokumen", "read"),
  getListPermintaanSurat
);
router.get(
  "/:id",
  authMiddleware,
  authorize("dokumen", "read"),
  getPermintaanSurat
);
router.put(
  "/:id",
  authMiddleware,
  authorize("dokumen", "update"),
  updatePermintaanSurat
);
router.delete(
  "/:id",
  authMiddleware,
  authorize("dokumen", "delete"),
  deletePermintaanSurat
);

module.exports = router;
