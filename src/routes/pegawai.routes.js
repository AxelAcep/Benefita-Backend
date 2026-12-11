// routes/pegawai.js
const express = require("express");
const router = express.Router();
const { uploadPegawai } = require("../middlewares/upload.middleware");
const {
  createPegawai,
  getPegawai,
  updatePegawai,
  getListPegawai,
  getPrefixPegawai,
  deletePegawai,
  resetPassword,
  resetDevice,
  deleteDokumen,
} = require("../controllers");
const { authMiddleware } = require("../middlewares/auth.middleware");
const { authorize } = require("../middlewares/permission.middleware");

// Sebelumnya kelima belas rute ini tanpa authMiddleware sama sekali: data
// karyawan bisa dibaca, diubah, dihapus, bahkan kata sandinya direset oleh
// siapa pun tanpa login. Frontend sudah mengirim token lewat fetchWithAuth,
// dan tidak ada halaman publik yang memakainya.

const multiUpload = uploadPegawai.fields([
  { name: "foto", maxCount: 1 },
  { name: "dokumen", maxCount: 10 },
]);

router.get(
  "/",
  authMiddleware,
  authorize("karyawan", "read"),
  getListPegawai
);
// Sebelum "/:id" supaya "prefix" tidak dibaca sebagai id.
router.get("/prefix", authMiddleware, getPrefixPegawai);
router.get(
  "/:id",
  authMiddleware,
  authorize("karyawan", "read"),
  getPegawai
);
router.post(
  "/",
  authMiddleware,
  authorize("karyawan", "create"),
  multiUpload, createPegawai
);
router.put(
  "/:id",
  authMiddleware,
  authorize("karyawan", "update"),
  multiUpload, updatePegawai
);
router.delete(
  "/dokumen/:dokumenId",
  authMiddleware,
  authorize("karyawan", "delete"),
  deleteDokumen
); // ✅ duluan
router.patch(
  "/:id/reset-password",
  authMiddleware,
  authorize("karyawan", "update"),
  resetPassword
);
router.patch(
  "/:id/reset-device",
  authMiddleware,
  authorize("karyawan", "update"),
  resetDevice
);
router.delete(
  "/:id",
  authMiddleware,
  authorize("karyawan", "delete"),
  deletePegawai
);

module.exports = router;
