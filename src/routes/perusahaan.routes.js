const express = require("express");
const router = express.Router();
const {
  getTabPerusahaanList,
  searchDatabaseSuggestions,
  createTabPerusahaan,
  updatePerusahaan,
  getOnePerusahaan,
  getPesertaLengkapPerusahaan,
  getPesertaLengkapDetail,
  lepasHakAksesSaya,
  getContactPersonList,
  createContactPerson,
  updateContactPerson,
  deleteContactPerson,
  getOneContactPerson,
  getDailyActivityList,
  getDailyActivityRekap,
  getDailyActivitySaya,
  getOneDailyActivity,
  createDailyActivity,
  updateDailyActivity,
  deleteDailyActivity,
  getHakAksesPerusahaan,
  editHakAksesPerusahaan,
  getLogPerusahaan,
  createPosPerusahaan,
  getPosPerusahaan,
  updatePosPerusahaan,
  deletePosPerusahaan,
  createPenawaran,
  updatePenawaran,
  deletePenawaran,
  getPenawaranById,
  getPenawaran,
  createPermohonanHakAkses,
  updateStatusPermohonan,
  getPermohonanHakAkses,
  getLogPerubahanSummary,
  getProperByTahun,
  getLiniBisnis,
  getPerusahaanTbkList,
  getPerusahaanProperList,
  getPerusahaanIsoList,
  getPerusahaanPrioritasList,
  getPerusahaanVendorList,
  getPerusahaanByAlamatList,
  getPelatihanTahunOptions,
  getPerusahaanCustomerList,
  getPerusahaanBnspList,
  getPerusahaanKantorPusatList,
  getPerusahaanEnvMaList,
  getPerusahaanJabatanTeknisList,
  getPerusahaanKebutuhanTraining,
  getPerusahaanKodeTraining,
} = require("../controllers");
const { authMiddleware, authorizeRole } = require("../middlewares/auth.middleware");
const { authorize } = require("../middlewares/permission.middleware");
const { upload } = require("../middlewares/upload.middleware");

router.get("/perusahaan-bnsp", authMiddleware, authorize("perusahaan", "read"), getPerusahaanBnspList);
router.get("/perusahaan-kantor-pusat", authMiddleware, authorize("perusahaan", "read"), getPerusahaanKantorPusatList);
router.get("/perusahaan-env-ma", authMiddleware, authorize("perusahaan", "read"), getPerusahaanEnvMaList);
router.get("/perusahaan-jabatan-teknis", authMiddleware, authorize("perusahaan", "read"), getPerusahaanJabatanTeknisList);
router.get("/perusahaan-kebutuhan-training/kode", authMiddleware, authorize("perusahaan", "read"), getPerusahaanKodeTraining);
router.get("/perusahaan-kebutuhan-training", authMiddleware, authorize("perusahaan", "read"), getPerusahaanKebutuhanTraining);

// Route tanpa parameter
router.get("/perusahaan/suggestions", authMiddleware, authorize("database", "read"), searchDatabaseSuggestions);
router.get("/perusahaan", authMiddleware, authorize("database", "read"), getTabPerusahaanList);
router.post("/perusahaan", authMiddleware, authorize("database", "create"), createTabPerusahaan);

// Daftar perusahaan Tbk (kategoriCpn mengandung "Tbk")
router.get("/perusahaan-tbk", authMiddleware, authorize("database", "read"), getPerusahaanTbkList);

// Daftar perusahaan yang punya riwayat rating PROPER
router.get("/perusahaan-proper", authMiddleware, authorize("database", "read"), getPerusahaanProperList);

// Daftar perusahaan yang kategoriCpn-nya mengandung "ISO"
router.get("/perusahaan-iso", authMiddleware, authorize("database", "read"), getPerusahaanIsoList);

// Daftar perusahaan by Prioritas MA / Prioritas AE (rentang huruf A–E)
router.get("/perusahaan-prioritas", authMiddleware, authorize("database", "read"), getPerusahaanPrioritasList);

// Daftar perusahaan yang field vendor-nya keisi (bukan null/kosong)
router.get("/perusahaan-vendor", authMiddleware, authorize("database", "read"), getPerusahaanVendorList);

// Daftar semua perusahaan diurutkan berdasarkan alamat
router.get(
  "/perusahaan-by-alamat",
  authMiddleware, authorize("database", "read"),
  getPerusahaanByAlamatList,
);

// Daftar semua perusahaan (Customer) — riwayat pelatihan pertama/terakhir,
// PROPER, PIC ENV/CSR/TSM/EPM
router.get(
  "/pelatihan-tahun-options",
  authMiddleware, authorize("database", "read"),
  getPelatihanTahunOptions,
);
router.get(
  "/perusahaan-customer",
  authMiddleware, authorize("database", "read"),
  getPerusahaanCustomerList,
);

// Route spesifik harus didefinisikan sebelum route dengan parameter dinamis
router.get(
  "/perusahaan/:perusahaanId/hak-akses",
  authMiddleware, authorize("database", "read"),
  getHakAksesPerusahaan,
);
// Mengubah pemilik ENV/CSR/TSM/EPM langsung: hanya admin (BUG-005).
// Dulu cukup database.update, yang juga dipegang Marketing karena dipakai
// untuk contact person dan daily. Role lain mengajukan lewat
// /permohonan-hak-akses dan menunggu persetujuan.
// Edit langsung hak akses: mutlak ADMIN/SUPER_ADMIN, sengaja tidak mengikuti
// matriks izin. Role lain memakai Request Posisi atau Lepas Hak Akses.
router.put("/perusahaan/hak-akses", authMiddleware, authorizeRole("SUPER_ADMIN", "ADMIN"), editHakAksesPerusahaan);
// Lepas hak akses milik sendiri, tanpa persetujuan.
router.delete("/perusahaan/:noInduk/hak-akses/saya/:jenisAkses", authMiddleware, authorize("hak_akses_perusahaan", "read"), lepasHakAksesSaya);

// Route dengan parameter dinamis
router.get("/perusahaan/:noInduk", authMiddleware, authorize("database", "read"), getOnePerusahaan);
router.put("/perusahaan/:noInduk", authMiddleware, authorize("database", "update"), updatePerusahaan);

router.get("/perusahaan/:noInduk/peserta-lengkap", authMiddleware, authorize("database", "read"), getPesertaLengkapPerusahaan);
router.get("/perusahaan/:noInduk/peserta-lengkap/:id", authMiddleware, authorize("database", "read"), getPesertaLengkapDetail);

router.get(
  "/perusahaan/:noInduk/contact-person",
  authMiddleware, authorize("database", "read"),
  getContactPersonList,
);
router.get(
  "/perusahaan/:noInduk/contact-person/:kode",
  authMiddleware, authorize("database", "read"),
  getOneContactPerson,
);
router.post(
  "/perusahaan/:noInduk/contact-person",
  authMiddleware, authorize("database", "create"),
  createContactPerson,
);
router.put(
  "/perusahaan/:noInduk/contact-person/:kode",
  authMiddleware, authorize("database", "update"),
  updateContactPerson,
);
router.delete(
  "/perusahaan/:noInduk/contact-person/:kode",
  authMiddleware, authorize("database", "delete"),
  deleteContactPerson,
);

// Rekap daily semua perusahaan (BUG-004). Modul izinnya sendiri supaya
// cakupannya bisa diatur dari halaman Pengaturan tanpa melebarkan izin
// "database" ke role lain.
router.get("/daily-activity", authMiddleware, authorize("rekap_daily", "read"), getDailyActivityRekap);
// Daily pribadi: siapa pun yang login, hanya data pegawainya sendiri.
router.get("/daily-activity/saya", authMiddleware, getDailyActivitySaya);

router.get(
  "/perusahaan/:noInduk/daily-activity",
  authMiddleware, authorize("database", "read"),
  getDailyActivityList,
);
router.get(
  "/perusahaan/:noInduk/daily-activity/:id",
  authMiddleware, authorize("database", "read"),
  getOneDailyActivity,
);
router.post(
  "/perusahaan/:noInduk/daily-activity",
  authMiddleware, authorize("database", "create"),
  createDailyActivity,
);
router.put(
  "/perusahaan/:noInduk/daily-activity/:id",
  authMiddleware, authorize("database", "update"),
  updateDailyActivity,
);
router.delete(
  "/perusahaan/:noInduk/daily-activity/:id",
  authMiddleware, authorize("database", "delete"),
  deleteDailyActivity,
);
router.get("/perusahaan/:perusahaanId/logs", authMiddleware, authorize("database", "read"), getLogPerusahaan);

router.post("/perusahaan/pos", authMiddleware, authorize("database", "create"), createPosPerusahaan);
router.get("/perusahaan/pos/:idPerusahaan", authMiddleware, authorize("database", "read"), getPosPerusahaan);
router.put(
  "/perusahaan/pos/:idPerusahaan",
  authMiddleware, authorize("database", "update"),
  updatePosPerusahaan,
);
router.delete("/perusahaan/pos", authMiddleware, authorize("database", "delete"), deletePosPerusahaan);

router.post(
  "/penawaran",
  authMiddleware, authorize("database", "create"),
  upload.single("file"),
  createPenawaran,
);
// Kedua jalur di bawah ini dulu berpola sama, "/penawaran/:sesuatu", jadi
// Express selalu memilih yang pertama dan getPenawaranById tidak pernah
// terpanggil. Yang per-id dipindah ke jalur sendiri.
router.get("/penawaran/detail/:id", authMiddleware, authorize("database", "read"), getPenawaranById);
router.get("/penawaran/:id/surat", authMiddleware, authorize("database", "read"), require("../controllers/surat-penawaran.controller").getSuratPenawaran);
router.get("/penawaran/:perusahaanId", authMiddleware, authorize("database", "read"), getPenawaran);
router.put(
  "/penawaran/:id",
  authMiddleware, authorize("database", "update"),
  upload.single("file"),
  updatePenawaran,
);
router.delete("/penawaran/:id", authMiddleware, authorize("database", "delete"), deletePenawaran);

router.post("/permohonan-hak-akses", authMiddleware, authorize("hak_akses_perusahaan", "create"), createPermohonanHakAkses);
router.get("/permohonan-hak-akses", authMiddleware, authorize("hak_akses_perusahaan", "read"), getPermohonanHakAkses);
// Menyetujui/menolak: hanya admin. Dulu database.update, sehingga Marketing
// bisa menyetujui permohonan aksesnya sendiri.
router.patch(
  "/permohonan-hak-akses/:id/status",
  authMiddleware, authorize("hak_akses_perusahaan", "update"),
  updateStatusPermohonan,
);

router.get("/perubahan-summary", authMiddleware, authorize("database", "read"), getLogPerubahanSummary);

router.get("/proper-list", authMiddleware, authorize("database", "read"), getProperByTahun);

router.get("/lini-bisnis", authMiddleware, authorize("database", "read"), getLiniBisnis);

module.exports = router;
