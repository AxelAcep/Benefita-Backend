const express = require("express");
const router = express.Router();
const { authMiddleware, authorizeRole } = require("../middlewares/auth.middleware");
const { authorize } = require("../middlewares/permission.middleware");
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
router.post("/", authMiddleware, authorize("accounting", "create"), authorizeRole(...FINANCE_ROLES), createJurnal);
router.get("/", authMiddleware, authorize("accounting", "read"), getJurnalList);
router.put("/:id", authMiddleware, authorize("accounting", "update"), authorizeRole(...FINANCE_ROLES), updateJurnal);

// PENTING: semua route literal 1-segmen (kas-bank, dst) WAJIB didaftarin
// SEBELUM "/:id" — kalau kebalik, Express bakal treat "kas-bank" sebagai
// value :id (match pattern-nya sama, 1 segmen) dan salah manggil
// getJurnalById. Ini akar masalah "Kas & Bank kosong" yang dilaporkan user.

// Fitur 3 — Buku Besar (real-time, gak ada tutup buku)
router.get("/buku-besar/ringkasan", authMiddleware, authorize("accounting", "read"), getBukuBesarRingkasan);
router.get("/buku-besar/akun/:akunId", authMiddleware, authorize("accounting", "read"), getBukuBesarAkun);
router.get("/buku-besar/akun/:akunId/excel", authMiddleware, authorize("accounting", "read"), exportBukuBesarAkunExcel);

// Fitur 4 — Laba Rugi
router.get("/laporan/laba-rugi", authMiddleware, authorize("accounting", "read"), getLaporanLabaRugi);
router.get("/laporan/laba-rugi-rinci", authMiddleware, authorize("accounting", "read"), getLaporanLabaRugiRinci);
router.get("/laporan/laba-rugi/excel", authMiddleware, authorize("accounting", "read"), exportLabaRugiExcel);

// Fitur 5 — Neraca
router.get("/laporan/neraca", authMiddleware, authorize("accounting", "read"), getNeracaSnapshot);

// Neraca Saldo (padanan sheet "TB") & Arus Kas (padanan sheet "CF")
router.get("/laporan/neraca-saldo", authMiddleware, authorize("accounting", "read"), getNeracaSaldo);
router.get("/laporan/arus-kas", authMiddleware, authorize("accounting", "read"), getArusKas);

// Import Jurnal Keuangan dari Excel — preview dulu (gak nulis DB), baru commit.
router.post(
  "/import/preview",
  authMiddleware, authorize("accounting", "create"),
  authorizeRole(...FINANCE_ROLES),
  uploadImportJurnal.single("file"),
  previewImportJurnal,
);
router.post("/import/commit", authMiddleware, authorize("accounting", "create"), authorizeRole(...FINANCE_ROLES), commitImportJurnal);
router.get("/laporan/neraca/excel", authMiddleware, authorize("accounting", "read"), exportNeracaExcel);

// Fitur 6 — Kas & Bank
router.get("/kas-bank", authMiddleware, authorize("accounting", "read"), getKasBank);
router.get("/kas-bank/excel", authMiddleware, authorize("accounting", "read"), exportKasBankExcel);

// Fitur 2 detail — WAJIB PALING BAWAH (single-segment catch-all by id)
router.get("/:id", authMiddleware, authorize("accounting", "read"), getJurnalById);

module.exports = router;
