// routes/konfirmasi.js
const express = require("express");
const router = express.Router();
const {
  createKonfirmasi,
  getListKonfirmasi,
  getKonfirmasiById,
  updateKonfirmasi,
  deleteKonfirmasi,
} = require("../controllers");
const { authMiddleware } = require("../middlewares/auth.middleware");
const { authorize } = require("../middlewares/permission.middleware");
const { uploadKonfirmasi } = require("../middlewares/upload.middleware");

router.post(
  "/",
  authMiddleware, authorize("input", "create"),
  uploadKonfirmasi.single("file"),
  createKonfirmasi,
);
router.get("/", authMiddleware, authorize("input", "read"), getListKonfirmasi);
router.get("/:id/surat", authMiddleware, authorize("input", "read"), require("../controllers/surat-konfirmasi.controller").getSuratKonfirmasi);
router.get("/:id", authMiddleware, authorize("input", "read"), getKonfirmasiById);
router.put(
  "/:id",
  authMiddleware, authorize("input", "update"),
  uploadKonfirmasi.single("file"),
  updateKonfirmasi,
);
router.delete("/:id", authMiddleware, authorize("input", "delete"), deleteKonfirmasi);

module.exports = router;
