// Surat Konfirmasi Pelatihan (PDF), meniru surat dari sistem lama
// ("Surat_Konfirmasi_<kode>_<instansi>.pdf"). Dibuat dari data konfirmasi
// yang sudah tersimpan; pengirim & tanda tangan = pegawai yang konfirmasi
// (Konfirmasi.dibuatOleh). Pegawai.ttdUrl kosong = tanpa gambar tanda tangan.
const PDFDocument = require("pdfkit");
const { LOGO, tglEn, tglId, rentangId, muatTtd, headerPdf, footer, blokTtd } = require("../services/surat.service");

const prisma = require("../lib/prisma");

/** Nama peserta untuk kalimat surat: "A", "A dan B", "A, B dan C". */
const gabungNama = (nama) =>
  nama.length <= 1 ? nama[0] ?? "" : `${nama.slice(0, -1).join(", ")} dan ${nama[nama.length - 1]}`;

const getSuratKonfirmasi = async (req, res) => {
  try {
    const k = await prisma.konfirmasi.findUnique({
      where: { id: Number(req.params.id) },
      include: {
        instansi: { select: { company: true, telp: true, fax: true } },
        jadwalTraining: {
          select: {
            judulLengkap: true, kodePelatihan: true, tglMulai: true, tglSelesai: true,
            kota: true, lokasiDetail: true, biaya: true,
          },
        },
        pesertaTraining: { select: { nama: true, biaya: true, diskon: true, ujian: true } },
        dibuatOleh: { select: { nama: true, ttdUrl: true, user: { select: { phone: true } } } },
      },
    });
    if (!k) return res.status(404).json({ message: "Konfirmasi tidak ditemukan." });

    const j = k.jadwalTraining;
    const p = k.pesertaTraining;
    const instansi = k.instansi?.company || k.instansiNama || "-";
    // Surat bersama: peserta lain bernomor sama di jadwal yang sama ikut disebut.
    const saudara = await prisma.konfirmasi.findMany({
      where: { noKonfirmasi: k.noKonfirmasi, noJadwal: k.noJadwal, id: { not: k.id } },
      orderBy: { id: "asc" },
      select: { namaPeserta: true },
    });
    const nama = gabungNama([k.namaPeserta || p.nama, ...saudara.map((s) => s.namaPeserta)]);
    const pengirim = k.dibuatOleh?.nama || "";
    const ujian = (p.ujian || "").trim().toLowerCase();
    const denganUji = ujian.includes("ujian");
    const hanyaUji = ujian === "ujian";
    const harga = (p.biaya ?? j.biaya ?? 0) - (p.diskon ?? 0);
    const tglUji = j.tglSelesai ? new Date(j.tglSelesai.getTime() + 86400000) : null;
    const kota = (k.kotaTraining || j.kota || "").trim();
    const online = /online/i.test(k.metode || "");
    const ttd = await muatTtd(k.dibuatOleh?.ttdUrl);

    const doc = new PDFDocument({ size: "A4", margin: 0 });
    headerPdf(res, `Surat_Konfirmasi_${k.kodePelatihan || j.kodePelatihan}_${instansi}.pdf`);
    doc.pipe(res);

    const KIRI = 51;
    const KANAN = 544;
    const LEBAR = KANAN - KIRI;
    const TENGAH = 327;

    doc.image(LOGO, KIRI, 26, { width: 210 });

    // Kop: tabel dua kolom bergaris.
    const garis = (y) => doc.moveTo(KIRI, y).lineTo(KANAN + 6, y).lineWidth(1.2).strokeColor("#555555").stroke();
    const sel = (x, y, label, isi) => {
      doc.font("Helvetica-BoldOblique").fontSize(10).fillColor("#000").text(label, x, y);
      if (isi) doc.font("Helvetica-Bold").text(isi, x, y + 13, { width: 240 });
    };
    garis(86);
    const kop = [
      ["To:", k.kepada || "Pimpinan", "From:", pengirim],
      ["Company:", instansi, "Date:", tglEn(k.tanggalKonfirmasi)],
      ["Telp/Fax:", [k.instansi?.telp, k.instansi?.fax].filter(Boolean).join(" / "), "Total Number Of Page:", "1"],
      ["Re:", "Konfirmasi Pelatihan", "Sender’s Reference Number:", k.noKonfirmasi],
    ];
    kop.forEach(([l1, i1, l2, i2], n) => {
      const y = 99 + n * 52;
      sel(KIRI + 4, y + (i1 ? 0 : 7), l1, i1);
      sel(TENGAH, y, l2, i2);
      garis(y + 39);
    });

    // Isi surat.
    let y = 318;
    doc.font("Helvetica").fontSize(10.5).fillColor("#000").text("Dengan hormat,", KIRI, y);
    y += 14;
    const kegiatan = hanyaUji ? "peserta Uji Kompetensi" : "peserta pelatihan";
    const tanggal = rentangId(j.tglMulai, j.tglSelesai);
    const paragraf = [
      ["Bersama surat ini kami konfirmasikan keikutsertaan ", "Helvetica"],
      [nama, "Helvetica-Bold"],
      [" dari ", "Helvetica"],
      [instansi, "Helvetica-Bold"],
      [` untuk ${kegiatan} `, "Helvetica"],
      [j.judulLengkap.replace(/\s+/g, " ").trim(), "Helvetica-Oblique"],
      [" yang dilaksanakan pada ", "Helvetica"],
      [tanggal, "Helvetica-Bold"],
      ...(denganUji && !hanyaUji && tglUji
        ? [[" dan dilanjutkan dengan Uji Kompetensi pada tanggal ", "Helvetica"], [tglId(tglUji), "Helvetica-Bold"]]
        : []),
      [` di ${[...new Set([kota, k.metode].filter(Boolean))].join(" ")}. ${denganUji && !hanyaUji ? "Pelatihan dan Uji Kompetensi" : hanyaUji ? "Uji Kompetensi" : "Pelatihan"} akan dilaksanakan di:`, "Helvetica"],
    ];
    doc.text("", KIRI, y);
    paragraf.forEach(([t, f], i) =>
      // justify + font campuran di pdfkit membuat celah lebar; rata kiri saja.
      doc.font(f).text(t, { width: LEBAR, continued: i < paragraf.length - 1, lineGap: 2 }),
    );

    // Lokasi.
    y = doc.y + 12;
    const lokasi = k.lokasiTraining || (online ? "Online (Zoom Meeting)" : j.lokasiDetail || kota);
    doc.font("Helvetica-Bold").text(lokasi, KIRI, y, { width: LEBAR, align: "center" });
    if (k.alamatLokasi) doc.font("Helvetica").text(k.alamatLokasi, KIRI + LEBAR / 2 - 160, doc.y + 4, { width: 320, align: "center", lineGap: 1.5 });
    doc.font("Helvetica").text("08.30 - 16.00 WIB", KIRI, doc.y + 2, { width: LEBAR, align: "center" });

    // Biaya & pembayaran.
    y = doc.y + 18;
    const termasuk = denganUji
      ? "materi & kit pelatihan, sertifikat pelatihan, sertifikat BNSP, alat tulis, lunch dan 2 kali coffee break (jika Offline) serta uji sertifikasi kompetensi"
      : "materi & kit pelatihan, sertifikat pelatihan, alat tulis, lunch dan 2 kali coffee break (jika Offline)";
    doc.text(`Biaya ${denganUji ? "pelatihan dan uji sertifikasi BNSP" : "pelatihan"} sebesar `, KIRI, y, { width: LEBAR, continued: true, lineGap: 2 })
      .font("Helvetica-Bold").text(`Rp. ${harga.toLocaleString("en-US")}`, { continued: true })
      .font("Helvetica").text(`\u00a0per peserta, biaya tersebut sudah termasuk ${termasuk}`);
    doc.text("Pembayaran bisa dibayar tunai pada saat pelatihan atau ditransfer ke rekening :", KIRI, doc.y, { width: LEBAR, lineGap: 2 });

    y = doc.y + 14;
    doc.font("Helvetica-Bold").text("PT. Benefita Indonesia", KIRI, y, { width: LEBAR, align: "center" });
    doc.text("Bank Mandiri", { width: LEBAR, align: "center" });
    doc.font("Helvetica").text("Cabang Pancoran", { width: LEBAR, align: "center" });
    doc.text("A.n : PT Benefita Indonesia", { width: LEBAR, align: "center" });
    doc.text("Acc : 124-00-0651863-4", { width: LEBAR, align: "center" });

    y = doc.y + 14;
    doc.text("Bukti pembayaran bisa di kirim melalui fax : 021-89111662 atau email ke ", KIRI, y, { continued: true })
      .fillColor("#1155cc").text("billing@benefita.com", { link: "mailto:billing@benefita.com", underline: true, continued: true })
      .fillColor("#000").text(".", { underline: false });
    doc.text("Demikian, atas perhatian dan kerjasama yang baik kami ucapkan terima kasih.", KIRI, doc.y + 3);

    blokTtd(doc, { x: KIRI, ttd, nama: pengirim, jabatan: "Training & Event", phone: k.dibuatOleh?.user?.phone });
    footer(doc);

    doc.end();
  } catch (err) {
    console.error("[konfirmasi:surat]", err);
    if (!res.headersSent) res.status(500).json({ message: "Gagal membuat surat konfirmasi." });
  }
};

module.exports = { getSuratKonfirmasi, gabungNama };
