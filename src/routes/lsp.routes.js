const express = require("express");
const router = express.Router();
const {
  createTUK,
  getTUKList,
  getTUKById,
  updateTUK,
  deleteTUK,

  createAsesor,
  getAsesorList,
  getAsesorById,
  updateAsesor,
  deleteAsesor,

  getPesertaUjiList,
  getPesertaUjiById,
  updatePesertaUjiChecklist,

  assignPesertaUjiPelaksanaan,
  updatePesertaUjiHasil,

  getLaporanKlhk,
} = require("../controllers");
const { authMiddleware } = require("../middlewares/auth.middleware");
const { authorize } = require("../middlewares/permission.middleware");

router.post("/tuk", authMiddleware, authorize("training", "create"), createTUK);
router.get("/tuk", authMiddleware, authorize("training", "read"), getTUKList);
router.get("/tuk/:id", authMiddleware, authorize("training", "read"), getTUKById);
router.put("/tuk/:id", authMiddleware, authorize("training", "update"), updateTUK);
router.delete(
  "/tuk/:id",
  authMiddleware,
  authorize("training", "delete"),
  deleteTUK,
);

router.post("/asesor", authMiddleware, authorize("training", "create"), createAsesor);
router.get("/asesor", authMiddleware, authorize("training", "read"), getAsesorList);
router.get("/asesor/:id", authMiddleware, authorize("training", "read"), getAsesorById);
router.put("/asesor/:id", authMiddleware, authorize("training", "update"), updateAsesor);
router.delete(
  "/asesor/:id",
  authMiddleware,
  authorize("training", "delete"),
  deleteAsesor,
);

router.get("/peserta-uji", authMiddleware, authorize("training", "read"), getPesertaUjiList);
router.get("/peserta-uji/:id", authMiddleware, authorize("training", "read"), getPesertaUjiById);
router.patch(
  "/peserta-uji/:id/checklist",
  authMiddleware, authorize("training", "update"),
  updatePesertaUjiChecklist,
);
router.patch(
  "/peserta-uji/:id/assign",
  authMiddleware, authorize("training", "update"),
  assignPesertaUjiPelaksanaan,
);
router.patch(
  "/peserta-uji/:id/hasil",
  authMiddleware, authorize("training", "update"),
  updatePesertaUjiHasil,
);

router.get("/laporan/klhk", authMiddleware, authorize("training", "read"), getLaporanKlhk);

module.exports = router;
