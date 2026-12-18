// Jadwal tahunan dan flyer bulanan yang diunggah admin.
//
// Sengaja tanpa tabel: berkasnya disimpan di uploads/materi dengan nama yang
// sudah membawa seluruh keterangannya, dan daftarnya dibaca dari direktori.
// Satu jadwal per tahun dan satu flyer per bulan, jadi unggahan baru menimpa
// yang lama alih-alih menumpuk.
//
//   jadwal-tahunan-2027.pdf
//   flyer-2026-12.jpg
const fs = require("fs");
const path = require("path");
const { PDFDocument, StandardFonts, rgb } = require("pdf-lib");
const prisma = require("../lib/prisma");

const FOLDER = path.join("uploads", "materi");
const POLA = /^(jadwal-tahunan-(\d{4})|flyer-(\d{4})-(\d{2}))\.[a-z0-9]+$/i;

const bacaDaftar = () => {
  if (!fs.existsSync(FOLDER)) return [];
  return fs
    .readdirSync(FOLDER)
    .map((nama) => {
      const cocok = POLA.exec(nama);
      if (!cocok) return null;
      const stat = fs.statSync(path.join(FOLDER, nama));
      return {
        nama,
        url: `/uploads/materi/${nama}`,
        jenis: cocok[2] ? "jadwal-tahunan" : "flyer",
        // Jadwal dikenali tahunnya, flyer tahun dan bulannya.
        tahun: Number(cocok[2] ?? cocok[3]),
        bulan: cocok[4] ? Number(cocok[4]) : null,
        ukuran: stat.size,
        diunggah: stat.mtime,
      };
    })
    .filter(Boolean)
    .sort((a, b) =>
      a.jenis !== b.jenis
        ? a.jenis.localeCompare(b.jenis)
        : b.tahun - a.tahun || (b.bulan ?? 0) - (a.bulan ?? 0),
    );
};

const getMateri = async (req, res) => {
  try {
    return res.status(200).json({ data: bacaDaftar() });
  } catch (err) {
    console.error("[getMateri]", err);
    return res.status(500).json({ message: "Gagal membaca daftar materi." });
  }
};

/**
 * Nama berkas tujuan dari jenis + periode. Mengembalikan null bila
 * periodenya tidak masuk akal, supaya tidak ada berkas liar di folder.
 */
const namaTujuan = (jenis, tahun, bulan, ext) => {
  const th = Number(tahun);
  if (!Number.isInteger(th) || th < 2000 || th > 2100) return null;
  if (jenis === "jadwal-tahunan") return `jadwal-tahunan-${th}${ext}`;
  if (jenis === "flyer") {
    const bl = Number(bulan);
    if (!Number.isInteger(bl) || bl < 1 || bl > 12) return null;
    return `flyer-${th}-${String(bl).padStart(2, "0")}${ext}`;
  }
  return null;
};

const uploadMateri = async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ message: "Berkas wajib diunggah." });
    }

    const { jenis, tahun, bulan } = req.body;
    const ext = path.extname(req.file.originalname).toLowerCase();
    const tujuan = namaTujuan(jenis, tahun, bulan, ext);

    if (!tujuan) {
      fs.unlinkSync(req.file.path);
      return res.status(400).json({
        message:
          "Jenis atau periode tidak sah. Jenis: jadwal-tahunan atau flyer; tahun 2000-2100; bulan 1-12 untuk flyer.",
      });
    }

    // Satu berkas per periode: hapus versi lama dengan ekstensi apa pun.
    for (const lama of fs.readdirSync(FOLDER)) {
      if (lama.replace(/\.[a-z0-9]+$/i, "") === tujuan.replace(/\.[a-z0-9]+$/i, "")) {
        fs.unlinkSync(path.join(FOLDER, lama));
      }
    }

    fs.renameSync(req.file.path, path.join(FOLDER, tujuan));
    return res.status(201).json({
      message: "Berkas tersimpan.",
      data: { nama: tujuan, url: `/uploads/materi/${tujuan}` },
    });
  } catch (err) {
    console.error("[uploadMateri]", err);
    return res.status(500).json({ message: "Gagal menyimpan berkas." });
  }
};

const hapusMateri = async (req, res) => {
  try {
    const { nama } = req.params;
    // Hanya nama yang cocok pola yang boleh dihapus: menutup ../ dan nama liar.
    if (!POLA.test(nama)) {
      return res.status(400).json({ message: "Nama berkas tidak sah." });
    }
    const berkas = path.join(FOLDER, nama);
    if (!fs.existsSync(berkas)) {
      return res.status(404).json({ message: "Berkas tidak ditemukan." });
    }
    fs.unlinkSync(berkas);
    return res.status(200).json({ message: "Berkas dihapus." });
  } catch (err) {
    console.error("[hapusMateri]", err);
    return res.status(500).json({ message: "Gagal menghapus berkas." });
  }
};

/*
 * Blok "Telp:" di template jadwal tahunan ditimpa dengan WA dan nama pegawai
 * yang mengunduh, supaya calon peserta menghubungi AE-nya langsung.
 *
 * ponytail: koordinat dipaku sesuai tata letak template 2027 (header halaman
 * pertama dan footer halaman terakhir, satuan pt dari pojok kiri atas). Kalau
 * desain template berubah, sesuaikan KONTAK_PDF; cek hasilnya dengan
 * scripts/cek-jadwal-tahunan-unduh.js.
 */
const KONTAK_PDF = [
  // Header: latar putih, teks gelap. Kolom di antara dua garis tegak.
  { halaman: "pertama", x: 171.7, atas: 146, baris: 8.9, lebar: 74, latar: rgb(1, 1, 1), warna: rgb(0.1, 0.1, 0.1) },
  // Footer: latar hijau-biru, teks putih.
  { halaman: "terakhir", x: 194.4, atas: 784, baris: 8.9, lebar: 76, latar: rgb(3 / 255, 120 / 255, 110 / 255), warna: rgb(1, 1, 1) },
];
const UKURAN_HURUF = 8;

/** Template jadwal tahunan: tahun yang diminta, atau tahun terbaru yang ada. */
const cariTemplate = (tahun) => {
  const daftar = bacaDaftar().filter((m) => m.jenis === "jadwal-tahunan");
  return tahun ? daftar.find((m) => m.tahun === Number(tahun)) : daftar[0];
};

/** Tempel WA + nama di setiap blok kontak. Mengembalikan bytes PDF baru. */
const tempelKontak = async (bytes, { phone, nama }) => {
  const doc = await PDFDocument.load(bytes);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const halaman = doc.getPages();
  const baris = ["WA/Phone:", [phone, nama && `(${nama.toUpperCase()})`].filter(Boolean).join(" ") || "-"];
  for (const k of KONTAK_PDF) {
    const page = k.halaman === "pertama" ? halaman[0] : halaman[halaman.length - 1];
    const tinggi = page.getHeight();
    page.drawRectangle({ x: k.x - 1.5, y: tinggi - (k.atas + k.baris * 2 + 1), width: k.lebar + 3, height: k.baris * 2 + 1, color: k.latar });
    baris.forEach((teks, i) => {
      // Teks yang kepanjangan dikecilkan supaya tidak melewati garis kolom.
      const size = Math.min(UKURAN_HURUF, (UKURAN_HURUF * k.lebar) / font.widthOfTextAtSize(teks, UKURAN_HURUF));
      page.drawText(teks, { x: k.x, y: tinggi - (k.atas + k.baris * (i + 1) - 1.8), size, font, color: k.warna });
    });
  }
  return doc.save();
};

const unduhJadwalTahunan = async (req, res) => {
  try {
    const { tahun } = req.query;
    if (tahun !== undefined && !/^\d{4}$/.test(String(tahun))) {
      return res.status(400).json({ message: "Tahun tidak sah." });
    }
    const template = cariTemplate(tahun);
    if (!template) {
      return res.status(404).json({
        message: "Template jadwal tahunan belum diunggah. Unggah di Pengaturan → Jadwal & Flyer.",
      });
    }
    const berkas = path.join(FOLDER, template.nama);
    const namaUnduh = `Jadwal Training PT Benefita Indonesia ${template.tahun}`;

    // Gambar tidak bisa ditimpa teksnya; dikirim apa adanya.
    if (!/\.pdf$/i.test(template.nama)) {
      return res.download(berkas, `${namaUnduh}${path.extname(template.nama)}`);
    }

    const user = await prisma.user.findUnique({
      where: { id: req.user.userId },
      select: { phone: true, pegawai: { select: { prefix: true, nama: true } } },
    });
    const pdf = await tempelKontak(fs.readFileSync(berkas), {
      phone: user?.phone ?? "",
      nama: user?.pegawai?.prefix || user?.pegawai?.nama || "",
    });
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `attachment; filename="${namaUnduh}.pdf"`);
    return res.send(Buffer.from(pdf));
  } catch (err) {
    console.error("[unduhJadwalTahunan]", err);
    return res.status(500).json({ message: "Gagal menyiapkan jadwal tahunan." });
  }
};

module.exports = { getMateri, uploadMateri, hapusMateri, unduhJadwalTahunan, tempelKontak, bacaDaftar, namaTujuan, POLA };
