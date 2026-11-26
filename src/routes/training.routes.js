const express = require("express");
const router = express.Router();
const { approvePengajuan } = require("../controllers/pengajuan-judul.controller");
const {
  createHotel,
  getAllHotels,
  getHotelKotaList,
  getHotelById,
  updateHotel,
  deleteHotel,

  createTrainer,
  updateTrainer,
  getTrainerById,
  getTrainers,

  createPengajuanJudulTraining,
  updatePengajuan,
  getPengajuanById,
  getPengajuan,
  getListPerusahaan,

  createJudulTraining,
  getJudulTrainingById,
  updateJudulTraining,
  getJudulTraining,
  getJudulTrainingTipeList,

  createJadwalTraining,
  updateJadwalTraining,
  getJadwalTraining,
  getJadwalTrainingOpsi,
  getCustomerTraining,
  getJadwalTrainingById,
  deleteJadwalTraining,

  getJudulTrainingOptions,
  getTrainerOptions,
  getRekapEvaluasi,
  getNextNoJadwal,

  getJadwalTrainingHari,
  updateJadwalTrainingHari,
} = require("../controllers");
const { authMiddleware } = require("../middlewares/auth.middleware");
const { authorize } = require("../middlewares/permission.middleware");
const { upload } = require("../middlewares/upload.middleware");

// Keduanya harus di atas "/:id" supaya "list" tidak tertangkap sebagai id.
// Dipakai JudulTrainingSelect dan TrainerSelect, yang hanya muncul di
// halaman ber-login — bukan di halaman publik. Halaman publik /evaluasi
// memakai /api/public/evaluasi/judul-training yang terpisah.
router.get("/judul-training/list", authMiddleware, authorize("training", "read"), getJudulTrainingOptions);
router.get("/trainer/list", authMiddleware, authorize("training", "read"), getTrainerOptions);

// Existing routes — tidak berubah
router.post("/hotel", authMiddleware, authorize("training", "create"), createHotel);
router.put("/hotel/:id", authMiddleware, authorize("training", "update"), updateHotel);
router.get("/hotel", authMiddleware, authorize("training", "read"), getAllHotels);
// Harus didaftarkan SEBELUM "/hotel/:id", kalau tidak "kota" ikut tertangkap
// sebagai nilai :id dan permintaannya nyasar ke getHotelById.
router.get("/hotel/kota", authMiddleware, authorize("training", "read"), getHotelKotaList);
router.get("/hotel/:id", authMiddleware, authorize("training", "read"), getHotelById);
// :id adalah kodeHotel, sama seperti route hotel lainnya.
router.delete(
  "/hotel/:id",
  authMiddleware,
  authorize("training", "delete"),
  deleteHotel,
);

router.post("/trainer", authMiddleware, authorize("training", "create"), createTrainer);
router.put("/trainer/:id", authMiddleware, authorize("training", "update"), updateTrainer);
router.get("/trainer", authMiddleware, authorize("training", "read"), getTrainers);
router.get("/trainer/:id", authMiddleware, authorize("training", "read"), getTrainerById);

router.post("/pengajuan-judul", authMiddleware, authorize("training", "create"), createPengajuanJudulTraining);
router.put("/pengajuan-judul/:id", authMiddleware, authorize("training", "update"), updatePengajuan);
router.put("/pengajuan-judul/:id/approval", authMiddleware, authorize("training", "update"), approvePengajuan);
router.get("/pengajuan-judul", authMiddleware, authorize("training", "read"), getPengajuan);
router.get("/pengajuan-judul/:id", authMiddleware, authorize("training", "read"), getPengajuanById);

router.get("/perusahaan", authMiddleware, authorize("training", "read"), getListPerusahaan);

router.post(
  "/judul-training",
  authMiddleware, authorize("training", "create"),
  upload.single("brosur"),
  createJudulTraining,
);
router.put(
  "/judul-training/:id",
  authMiddleware, authorize("training", "update"),
  upload.single("brosur"),
  updateJudulTraining,
);
router.get("/judul-training", authMiddleware, authorize("training", "read"), getJudulTraining);
// Harus didaftarkan SEBELUM "/judul-training/:id", kalau tidak "tipe"
// tertangkap sebagai nilai :id.
router.get(
  "/judul-training/tipe",
  authMiddleware, authorize("training", "read"),
  getJudulTrainingTipeList,
);
router.get("/judul-training/:id", authMiddleware, authorize("training", "read"), getJudulTrainingById);

// Rekap kebutuhan training per perusahaan.
router.get("/customer", authMiddleware, authorize("training", "read"), getCustomerTraining);

router.get("/jadwal-training", authMiddleware, authorize("training", "read"), getJadwalTraining);
// ⚠️ harus di atas /jadwal-training/:id biar gak ketangkep sebagai :id
router.get(
  "/jadwal-training/next-no-jadwal",
  authMiddleware, authorize("training", "read"),
  getNextNoJadwal,
);
// Harus di atas "/jadwal-training/:id" supaya "opsi" tidak tertangkap
// sebagai nilai :id.
router.get("/jadwal-training/opsi", authMiddleware, authorize("training", "read"), getJadwalTrainingOpsi);
router.get("/jadwal-training/:id", authMiddleware, authorize("training", "read"), getJadwalTrainingById);
router.post(
  "/jadwal-training",
  authMiddleware, authorize("training", "create"),
  upload.single("fileAgenda"),
  createJadwalTraining,
);
router.put(
  "/jadwal-training/:noJadwal",
  authMiddleware, authorize("training", "update"),
  upload.single("fileAgenda"),
  updateJadwalTraining,
);
router.delete(
  "/jadwal-training/:noJadwal",
  authMiddleware, authorize("training", "delete"),
  deleteJadwalTraining,
);

// Assign trainer per hari — rentang tglMulai–tglSelesai dibongkar per hari,
// tiap hari bisa diisi lebih dari 1 trainer.
router.get(
  "/jadwal-training/:noJadwal/hari-trainer",
  authMiddleware, authorize("training", "read"),
  getJadwalTrainingHari,
);
router.put(
  "/jadwal-training/:noJadwal/hari-trainer",
  authMiddleware, authorize("training", "update"),
  updateJadwalTrainingHari,
);

// Rekap evaluasi pelatihan per jadwal — admin, protected
router.get("/jadwal/:noJadwal/rekap-evaluasi", authMiddleware, authorize("training", "read"), getRekapEvaluasi);

module.exports = router;
