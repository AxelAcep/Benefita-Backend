const express = require("express");
const router = express.Router();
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
router.get("/judul-training/list", authMiddleware, getJudulTrainingOptions);
router.get("/trainer/list", authMiddleware, getTrainerOptions);

// Existing routes — tidak berubah
router.post("/hotel", authMiddleware, createHotel);
router.put("/hotel/:id", authMiddleware, updateHotel);
router.get("/hotel", authMiddleware, getAllHotels);
// Harus didaftarkan SEBELUM "/hotel/:id", kalau tidak "kota" ikut tertangkap
// sebagai nilai :id dan permintaannya nyasar ke getHotelById.
router.get("/hotel/kota", authMiddleware, getHotelKotaList);
router.get("/hotel/:id", authMiddleware, getHotelById);
// :id adalah kodeHotel, sama seperti route hotel lainnya.
router.delete(
  "/hotel/:id",
  authMiddleware,
  authorize("training", "delete"),
  deleteHotel,
);

router.post("/trainer", authMiddleware, createTrainer);
router.put("/trainer/:id", authMiddleware, updateTrainer);
router.get("/trainer", authMiddleware, getTrainers);
router.get("/trainer/:id", authMiddleware, getTrainerById);

router.post("/pengajuan-judul", authMiddleware, createPengajuanJudulTraining);
router.put("/pengajuan-judul/:id", authMiddleware, updatePengajuan);
router.get("/pengajuan-judul", authMiddleware, getPengajuan);
router.get("/pengajuan-judul/:id", authMiddleware, getPengajuanById);

router.get("/perusahaan", authMiddleware, getListPerusahaan);

router.post(
  "/judul-training",
  authMiddleware,
  upload.single("brosur"),
  createJudulTraining,
);
router.put(
  "/judul-training/:id",
  authMiddleware,
  upload.single("brosur"),
  updateJudulTraining,
);
router.get("/judul-training", authMiddleware, getJudulTraining);
// Harus didaftarkan SEBELUM "/judul-training/:id", kalau tidak "tipe"
// tertangkap sebagai nilai :id.
router.get(
  "/judul-training/tipe",
  authMiddleware,
  getJudulTrainingTipeList,
);
router.get("/judul-training/:id", authMiddleware, getJudulTrainingById);

// Rekap kebutuhan training per perusahaan.
router.get("/customer", authMiddleware, getCustomerTraining);

router.get("/jadwal-training", authMiddleware, getJadwalTraining);
// ⚠️ harus di atas /jadwal-training/:id biar gak ketangkep sebagai :id
router.get(
  "/jadwal-training/next-no-jadwal",
  authMiddleware,
  getNextNoJadwal,
);
// Harus di atas "/jadwal-training/:id" supaya "opsi" tidak tertangkap
// sebagai nilai :id.
router.get("/jadwal-training/opsi", authMiddleware, getJadwalTrainingOpsi);
router.get("/jadwal-training/:id", authMiddleware, getJadwalTrainingById);
router.post(
  "/jadwal-training",
  authMiddleware,
  upload.single("fileAgenda"),
  createJadwalTraining,
);
router.put(
  "/jadwal-training/:noJadwal",
  authMiddleware,
  upload.single("fileAgenda"),
  updateJadwalTraining,
);
router.delete(
  "/jadwal-training/:noJadwal",
  authMiddleware,
  deleteJadwalTraining,
);

// Assign trainer per hari — rentang tglMulai–tglSelesai dibongkar per hari,
// tiap hari bisa diisi lebih dari 1 trainer.
router.get(
  "/jadwal-training/:noJadwal/hari-trainer",
  authMiddleware,
  getJadwalTrainingHari,
);
router.put(
  "/jadwal-training/:noJadwal/hari-trainer",
  authMiddleware,
  updateJadwalTrainingHari,
);

// Rekap evaluasi pelatihan per jadwal — admin, protected
router.get("/jadwal/:noJadwal/rekap-evaluasi", authMiddleware, getRekapEvaluasi);

module.exports = router;
