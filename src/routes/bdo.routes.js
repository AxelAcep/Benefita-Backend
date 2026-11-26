const express = require("express");
const router = express.Router();

const {
  getAsap,
  createAsap,
  updateAsap,
  deleteAsap,
  getTugas,
  createTugas,
  updateTugas,
  deleteTugas,
  getPengingat,
  getPegawaiOpsi,
} = require("../controllers/bdo.controller");

const { authMiddleware } = require("../middlewares/auth.middleware");
const { authorize } = require("../middlewares/permission.middleware");
const laporan = require("../controllers/bdo-laporan.controller");

router.get("/akun-perusahaan/opsi", authMiddleware, authorize("bdo", "read"), laporan.getAkunOpsi);
router.get("/akun-perusahaan", authMiddleware, authorize("bdo", "read"), laporan.getAkunPerusahaan);
router.get("/pengiriman-brosur", authMiddleware, authorize("bdo", "read"), laporan.getPengirimanBrosur);
router.get("/rekap-harian", authMiddleware, authorize("bdo", "read"), laporan.getRekapHarian);
router.get("/rekap-bulanan", authMiddleware, authorize("bdo", "read"), laporan.getRekapBulanan);

// Pengingat dashboard. Hanya butuh login: isinya pekerjaan pengguna itu
// sendiri, dan menuntut izin baca modul bdo akan menyembunyikan tugas
// orang yang memang tidak membuka menu BDO.
router.get("/pengingat", authMiddleware, getPengingat);

router.get("/pegawai-opsi", authMiddleware, authorize("bdo", "read"), getPegawaiOpsi);

router.get("/asap", authMiddleware, authorize("bdo", "read"), getAsap);
router.post("/asap", authMiddleware, authorize("bdo", "create"), createAsap);
router.put("/asap/:id", authMiddleware, authorize("bdo", "update"), updateAsap);
router.delete("/asap/:id", authMiddleware, authorize("bdo", "delete"), deleteAsap);

router.get("/tugas", authMiddleware, authorize("bdo", "read"), getTugas);
router.post("/tugas", authMiddleware, authorize("bdo", "create"), createTugas);
router.put("/tugas/:id", authMiddleware, authorize("bdo", "update"), updateTugas);
router.delete("/tugas/:id", authMiddleware, authorize("bdo", "delete"), deleteTugas);

module.exports = router;
