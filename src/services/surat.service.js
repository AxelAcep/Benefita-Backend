// Bagian bersama surat PDF (konfirmasi, penawaran): logo, footer, tanggal,
// dan tanda tangan pegawai (Pegawai.ttdUrl).
const path = require("path");
const fs = require("fs");

const LOGO = path.join(__dirname, "../assets/logo-benefita.png");
const WIB = 7 * 60 * 60 * 1000;
const BULAN_ID = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];
const BULAN_EN = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

const wib = (d) => new Date(new Date(d).getTime() + WIB);
const dd = (n) => String(n).padStart(2, "0");
const tglEn = (d) => { const w = wib(d); return `${w.getUTCDate()} ${BULAN_EN[w.getUTCMonth()]} ${w.getUTCFullYear()}`; };
const tglId = (d) => { const w = wib(d); return `${w.getUTCDate()} ${BULAN_ID[w.getUTCMonth()]} ${w.getUTCFullYear()}`; };

/** "02-04 November 2026", "30 Oktober - 01 November 2026", atau satu hari. */
function rentangId(mulai, selesai) {
  const a = wib(mulai);
  const b = selesai ? wib(selesai) : a;
  if (a.getTime() >= b.getTime()) return `${dd(a.getUTCDate())} ${BULAN_ID[a.getUTCMonth()]} ${a.getUTCFullYear()}`;
  if (a.getUTCMonth() === b.getUTCMonth() && a.getUTCFullYear() === b.getUTCFullYear())
    return `${dd(a.getUTCDate())}-${dd(b.getUTCDate())} ${BULAN_ID[b.getUTCMonth()]} ${b.getUTCFullYear()}`;
  return `${dd(a.getUTCDate())} ${BULAN_ID[a.getUTCMonth()]} - ${dd(b.getUTCDate())} ${BULAN_ID[b.getUTCMonth()]} ${b.getUTCFullYear()}`;
}

/** Gambar tanda tangan: URL http(s) atau path file di server. Null bila tidak ada/gagal. */
async function muatTtd(src) {
  if (!src) return null;
  try {
    if (/^https?:\/\//i.test(src)) {
      const r = await fetch(src);
      return r.ok ? Buffer.from(await r.arrayBuffer()) : null;
    }
    const file = path.resolve(src.replace(/^\//, ""));
    return fs.existsSync(file) ? fs.readFileSync(file) : null;
  } catch {
    return null;
  }
}

/** Pasang header unduhan PDF. */
function headerPdf(res, namaFile) {
  const nama = namaFile.replace(/[\\/:*?"<>|]/g, "-");
  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", `attachment; filename*=UTF-8''${encodeURIComponent(nama)}`);
}

/** Garis + alamat kantor di bawah halaman (y 790). */
function footer(doc) {
  doc.moveTo(42, 790).lineTo(553, 790).lineWidth(0.6).strokeColor("#333333").stroke();
  doc.font("Helvetica-Bold").fontSize(7.5).fillColor("#000").text("PT Benefita Indonesia", 0, 795, { width: 595, align: "center", lineBreak: false });
  doc.font("Helvetica").text("Jababeka Education Park, Jl. Ki Hajar Dewantara No.159 Blok 2A, Cikarang, Bekasi - Jawa Barat 17550", 0, 804, { width: 595, align: "center", lineBreak: false });
  doc.text("Telp: 021-8911-1660 | Email: info@benefita.com | Website: www.benefita.com", 0, 813, { width: 595, align: "center", lineBreak: false });
}

/**
 * Blok "Hormat kami" + tanda tangan + nama/jabatan/HP, mulai di doc.y.
 * Selalu selesai di atas footer; ruang ttd mengecil bila halaman penuh.
 */
function blokTtd(doc, { x, ttd, nama, jabatan, phone, namaTebal = false }) {
  const BAWAH = 780;
  const BARIS = 13;
  const bawahNama = (phone ? 3 : 2) * BARIS;
  const atas = doc.y + 14;
  const ruang = Math.max(24, Math.min(70, BAWAH - bawahNama - BARIS - atas));
  doc.font("Helvetica").fontSize(10.5).fillColor("#000").text("Hormat kami,", x, atas);
  if (ttd) {
    try {
      doc.image(ttd, x, atas + BARIS, { fit: [130, ruang - 4] });
    } catch {
      // Format gambar tidak didukung pdfkit (hanya PNG/JPEG): lewati.
    }
  }
  doc.font(namaTebal ? "Helvetica-Bold" : "Helvetica").text(nama || "", x, atas + BARIS + ruang);
  doc.font("Helvetica").text(jabatan);
  if (phone) doc.text(phone);
}

module.exports = { LOGO, BULAN_ID, wib, dd, tglEn, tglId, rentangId, muatTtd, headerPdf, footer, blokTtd };
