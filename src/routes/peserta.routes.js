const router = require("express").Router();
const { authMiddleware } = require("../middlewares/auth.middleware");
const { authorize } = require("../middlewares/permission.middleware");
const { getPesertaLaporan, getPesertaOpsi } = require("../controllers/peserta-laporan.controller");

router.get("/opsi", authMiddleware, authorize("peserta", "read"), getPesertaOpsi);
router.get("/:mode", authMiddleware, authorize("peserta", "read"), getPesertaLaporan);
module.exports = router;
