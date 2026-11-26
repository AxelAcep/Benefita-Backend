const express = require("express");
const router = express.Router();
const {
  createUser,
  login,
  verifyOtp,
  refresh,
  logout,
  getPegawaiDropdown,
  getUser,
  getPegawaiLogin,
} = require("../controllers/user.controller");
const { authMiddleware } = require("../middlewares/auth.middleware");
const { authorize } = require("../middlewares/permission.middleware");

// Existing routes — tidak berubah
// Membuat akun adalah tindakan admin, bukan daftar mandiri: frontend tidak
// punya alur pendaftaran sama sekali. Sebelumnya rute ini terbuka, dan
// controllernya mengambil `role` langsung dari body — artinya siapa pun
// bisa membuat akun SUPER_ADMIN untuk dirinya sendiri.
router.post(
  "/register",
  authMiddleware,
  authorize("karyawan", "create"),
  createUser,
);
router.post("/login", login);
router.post("/verify-otp", verifyOtp);

// Endpoint baru
router.post("/refresh", refresh); // baca httpOnly cookie
router.post("/logout", logout); // hapus cookie + DB

// Dipakai dropdown di halaman detail database, bukan halaman publik.
router.get(
  "/dropdown/sales",
  authMiddleware,
  authorize("karyawan", "read"),
  getPegawaiDropdown,
);
router.get("/detail/:id", authMiddleware, getUser);

router.get(
  "/pegawai-login",
  authMiddleware,
  authorize("karyawan", "read"),
  getPegawaiLogin,
);

module.exports = router;
