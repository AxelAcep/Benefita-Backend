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

module.exports = { getMateri, uploadMateri, hapusMateri, bacaDaftar, namaTujuan, POLA };
