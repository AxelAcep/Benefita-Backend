const userControllers = require("./user.controller");
const perusahaanControllers = require("./perusahaan.controller");
const trainingControllers = require("./training.controller");
const inputControllers = require("./input.controller");
const pegawaiControllers = require("./pegawai.controller");
const cutiControllers = require("./cuti.controller");
const beritaControllers = require("./berita.controller");
const suratControllers = require("./surat.controller");
const dashboardControllers = require("./dashboard.controller");
const accountingControllers = require("./accounting.controller");
const publicControllers = require("./public.controller");
const konfirmasiControllers = require("./konfirmasi.controller");
const lspControllers = require("./lsp.controller");
const jurnalControllers = require("./jurnal.controller");
const laporanControllers = require("./laporan.controller");
const importJurnalControllers = require("./import-jurnal.controller");
const permissionControllers = require("./permission.controller");
const roleControllers = require("./role.controller");
const sertifikatControllers = require("./sertifikat.controller");
const perusahaanPesertaControllers = require("./perusahaan-peserta.controller");
const perusahaanBnspControllers = require("./perusahaan-bnsp.controller");
const perusahaanKantorPusatControllers = require("./perusahaan-kantor-pusat.controller");
const perusahaanDaftarControllers = require("./perusahaan-daftar.controller");
const bdoLaporanControllers = require("./bdo-laporan.controller");
const pesertaLaporanControllers = require("./peserta-laporan.controller");
const dokumenPembayaranControllers = require("./dokumen-pembayaran.controller");
const invoicePelatihanControllers = require("./invoice-pelatihan.controller");

module.exports = {
  ...require("./pindah-peserta.controller"),
  ...userControllers,
  ...perusahaanControllers,
  ...trainingControllers,
  ...inputControllers,
  ...pegawaiControllers,
  ...cutiControllers,
  ...beritaControllers,
  ...suratControllers,
  ...dashboardControllers,
  ...accountingControllers,
  ...publicControllers,
  ...konfirmasiControllers,
  ...lspControllers,
  ...jurnalControllers,
  ...laporanControllers,
  ...importJurnalControllers,
  ...permissionControllers,
  ...roleControllers,
  ...sertifikatControllers,
  ...perusahaanPesertaControllers,
  ...perusahaanBnspControllers,
  ...perusahaanKantorPusatControllers,
  ...perusahaanDaftarControllers,
  ...bdoLaporanControllers,
  ...pesertaLaporanControllers,
  ...dokumenPembayaranControllers,
  ...invoicePelatihanControllers,
};
