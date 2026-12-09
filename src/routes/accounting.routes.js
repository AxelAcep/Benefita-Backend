// routes/izin.js
const express = require("express");
const router = express.Router();
const { authMiddleware, authorizeRole } = require("../middlewares/auth.middleware");
const { authorize } = require("../middlewares/permission.middleware");
const { uploadRequestKeuangan } = require("../middlewares/upload.middleware");

const {
  getPendapatan,
  getPiutang,
  getDetailPiutang,
  createNeraca,
  getNeracaPagination,
  updateNeraca,
  deleteNeraca,
  getJenisBiaya,
  getLaporanHasilUsaha,
  getUmk,
  createUmk,
  updateUmk,
  getUmkById,
  getPegawaiUmk,

  createAkun,
  getAkunList,
  getAkunById,
  updateAkun,
  toggleAkunStatus,

  createRequestKeuangan,
  updateRequestKeuangan,
  getRequestKeuanganList,
  getRequestKeuanganById,
  approveRequestKeuangan,
  rejectRequestKeuangan,

  getInvoicePelatihan,
  getRekapPengiriman,
  getPengiriman,
  upsertPengiriman,
} = require("../controllers");

// Role yang boleh approve/reject request keuangan — pakai role existing
// (FINANCE, SUPER_ADMIN), gak bikin role baru.
const APPROVER_ROLES = ["FINANCE", "SUPER_ADMIN"];

router.get("/pendapatan", authMiddleware, authorize("accounting", "read"), getPendapatan);
router.get("/piutang", authMiddleware, authorize("accounting", "read"), getPiutang);
router.get("/piutang/:noJadwal/detail", authMiddleware, authorize("accounting", "read"), getDetailPiutang);

router.post("/neraca", authMiddleware, authorize("accounting", "create"), createNeraca);
router.get("/neraca", authMiddleware, authorize("accounting", "read"), getNeracaPagination);
router.put("/neraca/:id", authMiddleware, authorize("accounting", "update"), updateNeraca);
router.delete("/neraca/:id", authMiddleware, authorize("accounting", "delete"), deleteNeraca);

// routes/jenisBiaya.js
router.get("/jenis-biaya", authMiddleware, authorize("accounting", "read"), getJenisBiaya);

router.get("/laporan-hasil", authMiddleware, authorize("accounting", "read"), getLaporanHasilUsaha);

router.get("/umk", authMiddleware, authorize("accounting", "read"), getUmk);
router.post("/umk", authMiddleware, authorize("accounting", "create"), createUmk);
router.put("/umk/:id", authMiddleware, authorize("accounting", "update"), updateUmk);
router.get("/umk/:id", authMiddleware, authorize("accounting", "read"), getUmkById);
router.get("/pegawai", authMiddleware, authorize("accounting", "read"), getPegawaiUmk);

// Master Akun
router.post("/akun", authMiddleware, authorize("accounting", "create"), createAkun);
router.get("/akun", authMiddleware, authorize("accounting", "read"), getAkunList);
router.get("/akun/:id", authMiddleware, authorize("accounting", "read"), getAkunById);
router.put("/akun/:id", authMiddleware, authorize("accounting", "update"), updateAkun);
router.patch("/akun/:id/status", authMiddleware, authorize("accounting", "update"), toggleAkunStatus);

// Invoice/kwitansi pelatihan + rekap pengiriman & bupot pajak
router.get("/invoice-pelatihan", authMiddleware, authorize("accounting", "read"), getInvoicePelatihan);
router.get("/rekap-pengiriman", authMiddleware, authorize("accounting", "read"), getRekapPengiriman);
router.get("/rekap-pengiriman/:pesertaId", authMiddleware, authorize("accounting", "read"), getPengiriman);
router.put("/rekap-pengiriman/:pesertaId", authMiddleware, authorize("accounting", "update"), upsertPengiriman);

// Pengeluaran & Pemasukan
router.post(
  "/request-keuangan",
  authMiddleware, authorize("accounting", "create"),
  uploadRequestKeuangan.single("buktiFile"),
  createRequestKeuangan,
);
router.get("/request-keuangan", authMiddleware, authorize("accounting", "read"), getRequestKeuanganList);
router.get("/request-keuangan/:id", authMiddleware, authorize("accounting", "read"), getRequestKeuanganById);
router.put(
  "/request-keuangan/:id",
  authMiddleware, authorize("accounting", "update"),
  uploadRequestKeuangan.single("buktiFile"),
  updateRequestKeuangan,
);
router.patch(
  "/request-keuangan/:id/approve",
  authMiddleware, authorize("accounting", "update"),
  authorizeRole(...APPROVER_ROLES),
  approveRequestKeuangan,
);
router.patch(
  "/request-keuangan/:id/reject",
  authMiddleware, authorize("accounting", "update"),
  authorizeRole(...APPROVER_ROLES),
  rejectRequestKeuangan,
);

module.exports = router;
