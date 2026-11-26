// routes/izin.js
const express = require("express");
const router = express.Router();
const { uploadIzin } = require("../middlewares/upload.middleware");
const {
  createPengajuan,
  getListPengajuan,
  konfirmasiPengajuan,
  getDetailPengajuan,
  getRiwayatByPegawai,
  getRiwayatAll,
  getKaryawanCuti,
} = require("../controllers");
const { authMiddleware } = require("../middlewares/auth.middleware");
const { authorize } = require("../middlewares/permission.middleware");

// Sebelumnya tanpa authMiddleware sama sekali, termasuk rute konfirmasi
// yang menyetujui pengajuan cuti.

const buktiUpload = uploadIzin.array("bukti", 5);

router.post(
  "/",
  authMiddleware,
  authorize("karyawan", "create"),
  buktiUpload, createPengajuan
);
router.get(
  "/",
  authMiddleware,
  authorize("karyawan", "read"),
  getListPengajuan
);
router.get(
  "/riwayat",
  authMiddleware,
  authorize("karyawan", "read"),
  getRiwayatAll
);
router.get(
  "/karyawan-cuti",
  authMiddleware,
  authorize("karyawan", "read"),
  getKaryawanCuti
);
router.get(
  "/riwayat/:pegawaiId",
  authMiddleware,
  authorize("karyawan", "read"),
  getRiwayatByPegawai
);
router.get(
  "/:id",
  authMiddleware,
  authorize("karyawan", "read"),
  getDetailPengajuan
);
router.patch(
  "/:id/konfirmasi",
  authMiddleware,
  authorize("karyawan", "update"),
  konfirmasiPengajuan
);

module.exports = router;
