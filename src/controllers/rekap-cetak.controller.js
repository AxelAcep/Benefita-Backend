// Dua cetakan per jadwal training, meniru sistem lama:
//   printAbsensi.php      -> DAFTAR ABSENSI PESERTA PELATIHAN (formulir FR-TEK-01-04)
//   printBiodataPeserta.php -> DATA PESERTA PELATIHAN
// Keduanya A4 potret, urut nomor sesuai urutan peserta di jadwal.
const PDFDocument = require("pdfkit");
const { LOGO, rentangId, headerPdf, footer } = require("../services/surat.service");

const prisma = require("../lib/prisma");

const NO_DOKUMEN_ABSENSI = "FR-TEK-01-04";
const REVISI_ABSENSI = "01";
const BERLAKU_ABSENSI = "5 Maret 2024";
/** Batas kolom "Hari n" pada absensi; lebih dari ini kolomnya terlalu sempit. */
const MAKS_HARI = 6;

const KIRI = 42;
const KANAN = 553;
const LEBAR = KANAN - KIRI;
const BAWAH = 780;

const teks = (v) => String(v ?? "").replace(/\r\n|\r/g, "\n").trim();

/** Jumlah hari pelatihan dari rentang tanggal, minimal 1. */
function jumlahHari(tglMulai, tglSelesai) {
  if (!tglMulai || !tglSelesai) return 1;
  const hari = Math.round((new Date(tglSelesai) - new Date(tglMulai)) / 86400000) + 1;
  return Math.min(MAKS_HARI, Math.max(1, hari));
}

/** Nama instansi peserta: master perusahaan dulu, lalu teks manual. */
const { namaInstansiPeserta } = require("../lib/nama-instansi");
// Nama yang ditulis peserta di biodata menang atas nama di database.
const namaInstansi = (p) => teks(namaInstansiPeserta(p)) || "-";

async function ambilJadwal(noJadwal) {
  return prisma.jadwalTraining.findUnique({
    where: { noJadwal },
    select: {
      noJadwal: true, judulLengkap: true, judulPendek: true, kodePelatihan: true,
      tglMulai: true, tglSelesai: true, kota: true, lokasiDetail: true,
    },
  });
}

/** Hanya peserta FIX; tentatif, cancel, dan status kosong tidak dicetak. */
async function ambilPeserta(noJadwal) {
  return prisma.pesertaTraining.findMany({
    where: { noJadwal, status: { equals: "FIX", mode: "insensitive" } },
    orderBy: [{ noUrut: "asc" }, { id: "asc" }],
    select: {
      id: true, nama: true, jabatan: true, alamat: true, email: true,
      noTelp: true, noFax: true, noHp: true, namaPerusahaan: true, instansi: true,
      namaPerusahaanBiodata: true,
      perusahaan: { select: { company: true } },
    },
  });
}

/**
 * Tabel bergaris sederhana. `kolom` = [{ label, lebar, align }], `baris` =
 * array of array string. Tinggi tiap baris mengikuti sel terpanjang, dan
 * halaman baru dibuka beserta kepala tabelnya bila sisa ruang habis.
 */
function tabel(doc, { x, y, kolom, baris, fontSize = 9, padding = 5, tinggiMin = 18, onHalamanBaru }) {
  const total = kolom.reduce((n, k) => n + k.lebar, 0);
  const garis = (gy, tinggi) => {
    let gx = x;
    for (const k of kolom) {
      doc.rect(gx, gy, k.lebar, tinggi).lineWidth(0.8).strokeColor("#333333").stroke();
      gx += k.lebar;
    }
  };

  const kepala = (ky) => {
    doc.font("Helvetica-Bold").fontSize(fontSize);
    const tinggi = Math.max(tinggiMin, ...kolom.map((k) => doc.heightOfString(k.label, { width: k.lebar - padding * 2 }) + padding * 2));
    garis(ky, tinggi);
    let kx = x;
    for (const k of kolom) {
      doc.text(k.label, kx + padding, ky + padding, { width: k.lebar - padding * 2, align: "center" });
      kx += k.lebar;
    }
    return ky + tinggi;
  };

  let cy = kepala(y);
  doc.font("Helvetica").fontSize(fontSize);

  for (const isi of baris) {
    const tinggi = Math.max(
      tinggiMin,
      ...kolom.map((k, i) => doc.heightOfString(isi[i] ?? "", { width: k.lebar - padding * 2 }) + padding * 2),
    );
    if (cy + tinggi > BAWAH) {
      doc.addPage();
      cy = onHalamanBaru ? onHalamanBaru(doc) : 50;
      cy = kepala(cy);
      doc.font("Helvetica").fontSize(fontSize);
    }
    garis(cy, tinggi);
    let bx = x;
    kolom.forEach((k, i) => {
      doc.text(isi[i] ?? "", bx + padding, cy + padding, { width: k.lebar - padding * 2, align: k.align ?? "left" });
      bx += k.lebar;
    });
    cy += tinggi;
  }
  return { y: cy, lebar: total };
}

/** Judul training + kota & tanggal, dipakai kedua cetakan. */
function judulKegiatan(doc, j, y, align = "left") {
  doc.font("Helvetica-Bold").fontSize(16).fillColor("#000")
    .text(teks(j.judulLengkap) || teks(j.judulPendek), KIRI, y, { width: LEBAR, align });
  const tempat = [teks(j.kota), j.tglMulai ? rentangId(j.tglMulai, j.tglSelesai) : null].filter(Boolean).join(", ");
  doc.font("Helvetica-Bold").fontSize(11).text(tempat, KIRI, doc.y + 2, { width: LEBAR, align });
  return doc.y;
}

// ─────────────────────────────────────────────
// 1. DAFTAR ABSENSI PESERTA PELATIHAN
// ─────────────────────────────────────────────
const getAbsensiJadwal = async (req, res) => {
  try {
    const { noJadwal } = req.params;
    const j = await ambilJadwal(noJadwal);
    if (!j) return res.status(404).json({ message: "Jadwal training tidak ditemukan." });
    const peserta = await ambilPeserta(noJadwal);

    const hari = jumlahHari(j.tglMulai, j.tglSelesai);
    // bufferPages: jumlah halaman baru diketahui setelah tabel selesai.
    const doc = new PDFDocument({ size: "A4", margin: 0, bufferPages: true });
    headerPdf(res, `Absensi_${j.kodePelatihan}_${teks(j.kota)}.pdf`);
    doc.pipe(res);

    // Kop formulir: logo | judul perusahaan & FORMULIR | kotak nomor dokumen.
    const kopY = 40;
    const kolomLogo = 190;
    const kolomInfo = 170;
    const kolomJudul = LEBAR - kolomLogo - kolomInfo;
    const barisInfo = ["No. Dokumen", "Revisi", "Tanggal Berlaku", "Jumlah Halaman"];
    const isiInfo = [NO_DOKUMEN_ABSENSI, REVISI_ABSENSI, BERLAKU_ABSENSI, null];
    const tinggiAtas = 46;
    const tinggiTengah = 42;
    const tinggiBawah = 34;
    const tinggiKop = tinggiAtas + tinggiTengah + tinggiBawah;

    const kotak = (x, y, w, h) => doc.rect(x, y, w, h).lineWidth(0.8).strokeColor("#333333").stroke();
    kotak(KIRI, kopY, kolomLogo, tinggiAtas + tinggiTengah);
    doc.image(LOGO, KIRI + 12, kopY + 24, { fit: [kolomLogo - 24, 34] });

    kotak(KIRI + kolomLogo, kopY, kolomJudul, tinggiAtas);
    doc.font("Helvetica-Bold").fontSize(12).fillColor("#000")
      .text("PT BENEFITA INDONESIA", KIRI + kolomLogo, kopY + 16, { width: kolomJudul, align: "center" });
    kotak(KIRI + kolomLogo, kopY + tinggiAtas, kolomJudul, tinggiTengah);
    doc.fontSize(11).text("FORMULIR", KIRI + kolomLogo, kopY + tinggiAtas + 14, { width: kolomJudul, align: "center" });

    kotak(KIRI, kopY + tinggiAtas + tinggiTengah, kolomLogo + kolomJudul, tinggiBawah);
    doc.fontSize(11).text("DAFTAR ABSENSI PESERTA PELATIHAN", KIRI, kopY + tinggiAtas + tinggiTengah + 11, {
      width: kolomLogo + kolomJudul, align: "center",
    });

    // Kotak info dokumen: label : isi, 4 baris sejajar tinggi kop.
    const tinggiInfoBaris = tinggiKop / 4;
    const xInfo = KIRI + kolomLogo + kolomJudul;
    const lebarLabel = 86;
    const lebarTitik = 12;
    barisInfo.forEach((label, i) => {
      const y = kopY + i * tinggiInfoBaris;
      kotak(xInfo, y, lebarLabel, tinggiInfoBaris);
      kotak(xInfo + lebarLabel, y, lebarTitik, tinggiInfoBaris);
      kotak(xInfo + lebarLabel + lebarTitik, y, kolomInfo - lebarLabel - lebarTitik, tinggiInfoBaris);
      const ty = y + tinggiInfoBaris / 2 - 4;
      doc.font("Helvetica").fontSize(8).text(label, xInfo + 4, ty, { width: lebarLabel - 8 });
      doc.text(":", xInfo + lebarLabel, ty, { width: lebarTitik, align: "center" });
      if (isiInfo[i]) doc.text(isiInfo[i], xInfo + lebarLabel + lebarTitik + 4, ty, { width: kolomInfo - lebarLabel - lebarTitik - 8 });
    });
    const posJumlahHalaman = {
      x: xInfo + lebarLabel + lebarTitik + 4,
      y: kopY + 3 * tinggiInfoBaris + tinggiInfoBaris / 2 - 4,
      w: kolomInfo - lebarLabel - lebarTitik - 8,
    };

    let y = judulKegiatan(doc, j, kopY + tinggiKop + 26) + 14;

    // Tabel absensi: No | Nama | Instansi | Hari n… | Keterangan.
    const lebarHari = 48;
    const lebarKeterangan = 78;
    const lebarNo = 28;
    const sisa = LEBAR - lebarNo - lebarHari * hari - lebarKeterangan;
    const kolom = [
      { label: "No", lebar: lebarNo, align: "center" },
      { label: "Nama", lebar: Math.round(sisa * 0.42) },
      { label: "Instansi", lebar: sisa - Math.round(sisa * 0.42) },
      ...Array.from({ length: hari }, (_, i) => ({ label: `Hari ${i + 1}`, lebar: lebarHari, align: "center" })),
      { label: "Keterangan", lebar: lebarKeterangan, align: "center" },
    ];
    const baris = peserta.map((p, i) => [
      String(i + 1), teks(p.nama), namaInstansi(p), ...Array.from({ length: hari }, () => ""), "",
    ]);
    if (baris.length === 0) baris.push(["", "Belum ada peserta", "", ...Array.from({ length: hari }, () => ""), ""]);

    const hasil = tabel(doc, { x: KIRI, y, kolom, baris, tinggiMin: 30, onHalamanBaru: (d) => judulKegiatan(d, j, 44) + 14 });

    // Kotak tanda tangan instruktur, rata kanan di bawah tabel.
    const lebarTtd = Math.min(LEBAR, hari * 130);
    const xTtd = KANAN - lebarTtd;
    let yTtd = hasil.y + 34;
    if (yTtd + 110 > BAWAH) {
      doc.addPage();
      yTtd = 60;
    }
    doc.font("Helvetica-Bold").fontSize(9).text("Instruktur", xTtd, yTtd - 13, { width: lebarTtd, align: "right" });
    const lebarSel = lebarTtd / hari;
    for (let i = 0; i < hari; i++) {
      const x = xTtd + i * lebarSel;
      doc.rect(x, yTtd, lebarSel, 22).lineWidth(0.8).strokeColor("#333333").stroke();
      doc.font("Helvetica-Bold").fontSize(9).text(`Hari ${i + 1}`, x, yTtd + 7, { width: lebarSel, align: "center" });
      doc.rect(x, yTtd + 22, lebarSel, 76).stroke();
      // lineBreak: false supaya titik-titiknya tidak pindah baris di kolom sempit.
      doc.font("Helvetica").fontSize(10)
        .text(".".repeat(Math.max(8, Math.floor((lebarSel - 18) / 4))), x + 6, yTtd + 76, { width: lebarSel - 12, align: "center", lineBreak: false });
    }

    // "1 dari N" baru bisa diisi sekarang, saat jumlah halaman sudah pasti.
    const halaman = doc.bufferedPageRange();
    doc.switchToPage(halaman.start);
    doc.font("Helvetica").fontSize(8).fillColor("#000")
      .text(`1 dari ${halaman.count}`, posJumlahHalaman.x, posJumlahHalaman.y, { width: posJumlahHalaman.w });

    doc.end();
  } catch (err) {
    console.error("[input:absensi]", err);
    if (!res.headersSent) res.status(500).json({ message: "Gagal membuat daftar absensi." });
  }
};

// ─────────────────────────────────────────────
// 2. DATA PESERTA PELATIHAN
// ─────────────────────────────────────────────
const getDataPesertaJadwal = async (req, res) => {
  try {
    const { noJadwal } = req.params;
    const j = await ambilJadwal(noJadwal);
    if (!j) return res.status(404).json({ message: "Jadwal training tidak ditemukan." });
    const peserta = await ambilPeserta(noJadwal);

    // bufferPages: footer dipasang ke semua halaman setelah tabel selesai.
    const doc = new PDFDocument({ size: "A4", margin: 0, bufferPages: true });
    headerPdf(res, `Data_Peserta_${j.kodePelatihan}_${teks(j.kota)}.pdf`);
    doc.pipe(res);

    const kepalaHalaman = (d) => {
      d.image(LOGO, KIRI, 40, { fit: [200, 40] });
      d.font("Helvetica-Bold").fontSize(13).fillColor("#000")
        .text("DATA PESERTA PELATIHAN", KIRI, 104, { width: LEBAR, align: "center" });
      return judulKegiatan(d, j, d.y + 2, "center") + 12;
    };

    const y = kepalaHalaman(doc);

    const kolom = [
      { label: "NO", lebar: 26, align: "center" },
      { label: "Nama Lengkap", lebar: 78 },
      { label: "Instansi", lebar: 80 },
      { label: "Jabatan", lebar: 78 },
      { label: "Alamat Kantor", lebar: 94 },
      { label: "Telp/Fax kantor", lebar: 90 },
      { label: "HP", lebar: LEBAR - 26 - 78 - 80 - 78 - 94 - 90 },
    ];
    const baris = peserta.map((p, i) => [
      String(i + 1),
      teks(p.nama),
      namaInstansi(p),
      teks(p.jabatan),
      teks(p.alamat),
      teks(p.email) || [teks(p.noTelp), teks(p.noFax)].filter(Boolean).join(" / "),
      teks(p.noHp) || teks(p.noTelp),
    ]);
    if (baris.length === 0) baris.push(["", "Belum ada peserta", "", "", "", "", ""]);

    tabel(doc, { x: KIRI, y, kolom, baris, fontSize: 8, padding: 4, tinggiMin: 26, onHalamanBaru: kepalaHalaman });

    const akhir = doc.bufferedPageRange();
    for (let i = 0; i < akhir.count; i++) {
      doc.switchToPage(akhir.start + i);
      footer(doc);
    }

    doc.end();
  } catch (err) {
    console.error("[input:data-peserta]", err);
    if (!res.headersSent) res.status(500).json({ message: "Gagal membuat data peserta." });
  }
};

module.exports = { getAbsensiJadwal, getDataPesertaJadwal };
