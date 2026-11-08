const express = require("express");
const router = express.Router();
const { authMiddleware, authorizeRole } = require("../middlewares/auth.middleware");
const { uploadImportJurnal } = require("../middlewares/upload.middleware");
const {
  createJurnal,
  updateJurnal,
  getJurnalList,
  getJurnalById,

  getBukuBesarAkun,
  getBukuBesarRingkasan,

  getLaporanLabaRugi,
  getLaporanLabaRugiRinci,

  getNeracaSnapshot,
  getNeracaSaldo,

  getArusKas,

  previewImportJurnal,
  commitImportJurnal,

  getKasBank,

  exportLabaRugiExcel,
  exportNeracaExcel,
  exportBukuBesarAkunExcel,
  exportKasBankExcel,
} = require("../controllers");

// Role yang boleh input jurnal — sama kayak approver RequestKeuangan
// (FINANCE, SUPER_ADMIN), gak bikin role baru.
const FINANCE_ROLES = ["FINANCE", "SUPER_ADMIN"];

// Fitur 2 — Jurnal Keuangan
router.post("/", authMiddleware, authorizeRole(...FINANCE_ROLES), createJurnal);
router.get("/", authMiddleware, getJurnalList);
router.put("/:id", authMiddleware, authorizeRole(...FINANCE_ROLES), updateJurnal);

// PENTING: semua route literal 1-segmen (kas-bank, dst) WAJIB didaftarin
// SEBELUM "/:id" — kalau kebalik, Express bakal treat "kas-bank" sebagai
// value :id (match pattern-nya sama, 1 segmen) dan salah manggil
// getJurnalById. Ini akar masalah "Kas & Bank kosong" yang dilaporkan user.

// Fitur 3 — Buku Besar (real-time, gak ada tutup buku)
router.get("/buku-besar/ringkasan", authMiddleware, getBukuBesarRingkasan);
router.get("/buku-besar/akun/:akunId", authMiddleware, getBukuBesarAkun);
router.get("/buku-besar/akun/:akunId/excel", authMiddleware, exportBukuBesarAkunExcel);

// Fitur 4 — Laba Rugi
router.get("/laporan/laba-rugi", authMiddleware, getLaporanLabaRugi);
router.get("/laporan/laba-rugi-rinci", authMiddleware, getLaporanLabaRugiRinci);
router.get("/laporan/laba-rugi/excel", authMiddleware, exportLabaRugiExcel);

// Fitur 5 — Neraca
router.get("/laporan/neraca", authMiddleware, getNeracaSnapshot);

// Neraca Saldo (padanan sheet "TB") & Arus Kas (padanan sheet "CF")
router.get("/laporan/neraca-saldo", authMiddleware, getNeracaSaldo);
router.get("/laporan/arus-kas", authMiddleware, getArusKas);

// Import Jurnal Keuangan dari Excel — preview dulu (gak nulis DB), baru commit.
router.post(
  "/import/preview",
  authMiddleware,
  authorizeRole(...FINANCE_ROLES),
  uploadImportJurnal.single("file"),
  previewImportJurnal,
);
router.post("/import/commit", authMiddleware, authorizeRole(...FINANCE_ROLES), commitImportJurnal);
router.get("/laporan/neraca/excel", authMiddleware, exportNeracaExcel);

// Fitur 6 — Kas & Bank
router.get("/kas-bank", authMiddleware, getKasBank);
router.get("/kas-bank/excel", authMiddleware, exportKasBankExcel);

// Fitur 2 detail — WAJIB PALING BAWAH (single-segment catch-all by id)
router.get("/:id", authMiddleware, getJurnalById);

module.exports = router;
