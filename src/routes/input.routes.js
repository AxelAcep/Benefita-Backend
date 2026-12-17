const express = require("express");
const router = express.Router();
const {
  getPesertaTraining,
  getRencanaPindahPeserta,
  pindahPeserta,
  updatePesertaTraining,
  createPesertaTraining,
  getPesertaTrainingById,
  getAccExecutiveOptions,
  updateStatusFinalPeserta,
  getNomorSertifikatPeserta,
  getSkemaKualifikasiOptions,
  createPesertaUjiFromTraining,
  getBiodataPeserta,
  updateBiodataPeserta,
  getRekapSertifikat,
  updateRekapSertifikat,
} = require("../controllers");
const { authMiddleware } = require("../middlewares/auth.middleware");
const { authorize } = require("../middlewares/permission.middleware");
const { upload } = require("../middlewares/upload.middleware");
const { getDokumenPembayaran, saveDokumenPembayaran } = require("../controllers/dokumen-pembayaran.controller");
const { getAbsensiJadwal, getDataPesertaJadwal } = require("../controllers/rekap-cetak.controller");

router.get("/jadwal/:noJadwal/absensi", authMiddleware, authorize("input", "read"), getAbsensiJadwal);
router.get("/jadwal/:noJadwal/data-peserta", authMiddleware, authorize("input", "read"), getDataPesertaJadwal);

router.get("/jadwal/:noJadwal/peserta/:id/dokumen/:jenis", authMiddleware, authorize("input", "read"), getDokumenPembayaran);
router.put("/jadwal/:noJadwal/peserta/:id/dokumen/:jenis", authMiddleware, authorize("input", "update"), saveDokumenPembayaran);

router.get("/jadwal/:noJadwal/rekap-sertifikat", authMiddleware, authorize("input", "read"), getRekapSertifikat);
router.put("/jadwal/:noJadwal/rekap-sertifikat/:id", authMiddleware, authorize("input", "update"), updateRekapSertifikat);

router.get("/jadwal/:noJadwal/peserta", authMiddleware, authorize("input", "read"), getPesertaTraining);
router.get("/jadwal/:noJadwal/pindah-peserta", authMiddleware, authorize("input", "read"), getRencanaPindahPeserta);
router.post("/jadwal/:noJadwal/pindah-peserta", authMiddleware, authorize("input", "update"), pindahPeserta);
router.get("/acc-executive/list", authMiddleware, authorize("input", "read"), getAccExecutiveOptions);
router.get("/peserta/:id", authMiddleware, authorize("input", "read"), getPesertaTrainingById);
router.post(
  "/jadwal/:noJadwal/peserta",
  authMiddleware, authorize("input", "create"),
  upload.fields([
    { name: "fileBuktiPembayaran", maxCount: 1 },
    { name: "filePendaftaran", maxCount: 1 },
  ]),
  createPesertaTraining,
);
router.put(
  "/peserta/:id",
  authMiddleware, authorize("input", "update"),
  upload.fields([
    { name: "fileBuktiPembayaran", maxCount: 1 },
    { name: "filePendaftaran", maxCount: 1 },
  ]),
  updatePesertaTraining,
);

router.get("/peserta/:id/biodata", getBiodataPeserta);
router.patch("/peserta/:id/biodata", updateBiodataPeserta);

// Peserta Final — prasyarat buat didaftarkan ke uji kompetensi (LSP)
router.patch(
  "/peserta/:id/final",
  authMiddleware, authorize("input", "update"),
  updateStatusFinalPeserta,
);

router.get(
  "/peserta/:id/nomor-sertifikat",
  authMiddleware, authorize("input", "read"),
  getNomorSertifikatPeserta,
);

// Bridge ke LSP: daftarkan peserta (Final) ke uji kompetensi
router.get(
  "/skema-kualifikasi/list",
  authMiddleware, authorize("input", "read"),
  getSkemaKualifikasiOptions,
);
router.post(
  "/peserta-uji/dari-training",
  authMiddleware, authorize("input", "create"),
  createPesertaUjiFromTraining,
);

module.exports = router;
