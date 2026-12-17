const express = require("express");
const router = express.Router();
const {
  getMarketingActivity,
  getMarketingActivityPeserta,
  getMarketingActivityDaily,
  getKehadiran,
  getJadwalFix,
  getFlyerJadwal,
  getKalenderTraining,
  setPrioritasJadwal,
  getJadwalTahunan,
  getPesertaBulanan,
} = require("../controllers");
const { authenticate } = require("../middlewares/auth.middleware");
const { authorize } = require("../middlewares/permission.middleware");
const { authMiddleware, authorizeRole } = require("../middlewares/auth.middleware");

router.get("/marketing-activity", authMiddleware, authorize("dashboard", "read"), getMarketingActivity);
router.get("/marketing-activity/peserta", authMiddleware, authorize("dashboard", "read"), getMarketingActivityPeserta);
// Isi daily dijaga izin yang sama dengan tab Database -> Daily.
router.get("/marketing-activity/daily", authMiddleware, authorize("rekap_daily", "read"), getMarketingActivityDaily);
router.get("/kehadiran", authMiddleware, authorize("dashboard", "read"), getKehadiran);
router.get("/jadwal-fix", authMiddleware, authorize("dashboard", "read"), getJadwalFix);
router.get("/peserta-bulanan", authMiddleware, authorize("dashboard", "read"), getPesertaBulanan);
router.get("/jadwal-tahunan", authMiddleware, authorize("dashboard", "read"), getJadwalTahunan);
router.get("/flyer-jadwal", authMiddleware, authorize("dashboard", "read"), getFlyerJadwal);
router.get("/kalender-training", authMiddleware, authorize("dashboard", "read"), getKalenderTraining);
router.patch("/kalender-training/:noJadwal/prioritas", authMiddleware, authorizeRole("SUPER_ADMIN", "ADMIN"), setPrioritasJadwal);

module.exports = router;
