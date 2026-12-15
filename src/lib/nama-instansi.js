/**
 * Nama instansi peserta untuk cetak dan formulir.
 *
 * Yang ditulis peserta sendiri di formulir biodata menang: penulisan AE
 * sering berbeda dengan tempat peserta benar-benar bekerja, dan sertifikat
 * mengikuti versi peserta. Ikatan datanya tetap noIndukPerusahaan; nama
 * perusahaan di database hanya dipakai kalau peserta belum menulis apa pun.
 */
const namaInstansiPeserta = (p) =>
  p?.namaPerusahaanBiodata?.trim() ||
  p?.perusahaan?.company ||
  p?.namaPerusahaan ||
  p?.instansi ||
  null;

module.exports = { namaInstansiPeserta };
