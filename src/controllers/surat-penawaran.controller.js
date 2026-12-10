// Surat Penawaran Pelatihan (PDF), meniru "Surat_Penawaran Harga <instansi>.pdf"
// dari sistem lama. Isi tabel diambil dari judul pelatihan (harga) dan jadwal
// REG terdekat setelah tanggal penawaran. Pengirim & tanda tangan = pembuat
// penawaran; penawaran lama (tanpa pembuat) dicocokkan lewat kolom pengirim
// ("WULAN") ke awalan email user ("wulan@...").
const PDFDocument = require("pdfkit");
const { PrismaClient } = require("@prisma/client");
const { LOGO, wib, tglId, rentangId, muatTtd, headerPdf, footer, blokTtd } = require("../services/surat.service");

const prisma = new PrismaClient();

const KIRI = 51;
const LEBAR = 493;
const KOLOM = [25, 150, 115, 119, 84]; // No, Judul, Pelaksanaan, Biaya, Keterangan
const rp = (n) => `Rp. ${Number(n || 0).toLocaleString("id-ID")},-`;
const satuHari = 86400000;

async function cariPembuat(p) {
  const pilih = { nama: true, ttdUrl: true, user: { select: { phone: true, email: true } } };
  if (p.pembuatId) return prisma.pegawai.findUnique({ where: { id: p.pembuatId }, select: pilih });
  if (!p.pengirim) return null;
  const user = await prisma.user.findFirst({
    where: { email: { startsWith: `${p.pengirim.trim().toLowerCase()}@`, mode: "insensitive" } },
    select: { pegawai: { select: pilih } },
  });
  return user?.pegawai ?? null;
}

/** Satu baris teks berlabel miring, mis. "Online: 14-16 Desember 2026". */
function labelMiring(doc, label, isi, x, y, w) {
  doc.font("Helvetica-Oblique").text(`${label}: `, x, y, { width: w, continued: true }).font("Helvetica").text(isi);
}

const getSuratPenawaran = async (req, res) => {
  try {
    const p = await prisma.penawaran.findUnique({
      where: { id: req.params.id },
      include: { perusahaan: { select: { company: true } } },
    });
    if (!p) return res.status(404).json({ message: "Penawaran tidak ditemukan." });

    const instansi = (p.tujuan || p.perusahaan?.company || "-").replace(/\s+/g, " ").trim();
    const awalHari = new Date(wib(p.tanggal).setUTCHours(0, 0, 0, 0) - 7 * 3600_000);
    const [judulList, jadwalList, pembuat] = await Promise.all([
      prisma.judulTraining.findMany({
        where: { kode: { in: p.kodePelatihan } },
        select: { kode: true, judulTraining: true, biayaOnline: true, biayaOffline: true, biayaSertifikasi: true },
      }),
      prisma.jadwalTraining.findMany({
        where: {
          kodePelatihan: { in: p.kodePelatihan },
          tglMulai: { gte: awalHari },
          NOT: { status: "BATAL" },
          jenisTraining: { in: ["REG", "Regular"] },
        },
        select: { kodePelatihan: true, tglMulai: true, tglSelesai: true, metode: true, kota: true },
        orderBy: { tglMulai: "asc" },
      }),
      cariPembuat(p),
    ]);

    const items = p.kodePelatihan
      .map((kode) => judulList.find((t) => t.kode === kode))
      .filter(Boolean)
      .map((t) => {
        const j = jadwalList.find((x) => x.kodePelatihan === t.kode);
        const m = (j?.metode || "").toLowerCase();
        const online = !j || m.includes("online") || m.includes("hybrid");
        const offline = !j || !m.includes("online");
        return { t, j, online, offline, uji: (t.biayaSertifikasi || 0) > 0 };
      });
    const adaUji = items.some((i) => i.uji);
    const layanan = adaUji ? "Pelatihan dan Sertifikasi BNSP" : "Pelatihan";
    const ttd = await muatTtd(pembuat?.ttdUrl);
    const email = pembuat?.user?.email || "info@benefita.com";

    const doc = new PDFDocument({ size: "A4", margin: 0, bufferPages: true });
    headerPdf(res, `Surat_Penawaran Harga ${instansi}.pdf`);
    doc.pipe(res);
    doc.image(LOGO, KIRI, 26, { width: 210 });

    // Selalu mulai dari margin kiri: doc.list & teks lanjutan menggeser doc.x.
    const teks = (t, opsi = {}) => doc.text(t, KIRI, doc.y, { width: LEBAR, lineGap: 1.5, ...opsi });
    doc.font("Helvetica").fontSize(10).fillColor("#000");
    doc.text(`Bekasi, ${tglId(p.tanggal)}`, KIRI, 96);
    teks(`No. : ${p.noSurat || "-"}`);
    teks(`Hal : Penawaran ${layanan}`);
    doc.moveDown(1.2);
    teks("Kepada Yth.");
    teks("Pimpinan");
    teks(instansi);
    doc.moveDown(1.2);
    teks("Dengan hormat,");
    doc.moveDown(0.8);
    teks("Melalui surat ini, kami menyampaikan terima kasih atas kepercayaan yang diberikan kepada ", { continued: true })
      .font("Helvetica-Bold").text("PT Benefita Indonesia", { continued: true })
      .font("Helvetica").text(` untuk menyampaikan penawaran ${layanan}.`);
    doc.moveDown(0.8);
    teks(
      "PT Benefita Indonesia merupakan perusahaan pelatihan dan konsultasi di bidang lingkungan hidup yang menyediakan " +
        "layanan uji kompetensi BNSP serta pendampingan pemenuhan kriteria PROPER bagi perusahaan di seluruh Indonesia " +
        "secara profesional, kredibel, dan terpercaya.",
      { align: "justify" },
    );
    doc.moveDown(0.8);
    teks(`Sehubungan dengan hal tersebut, berikut kami sampaikan rincian ${layanan.toLowerCase()} yang kami tawarkan:`);

    // Tabel.
    const xs = KOLOM.reduce((a, w) => [...a, a[a.length - 1] + w], [KIRI]);
    const kotak = (x, y, w, h, isi = null) => {
      if (isi) doc.rect(x, y, w, h).fill(isi).fillColor("#000");
      doc.rect(x, y, w, h).lineWidth(0.8).strokeColor("#000").stroke();
    };
    let y = doc.y + 4;
    doc.font("Helvetica-Bold").fontSize(9.5);
    ["No.", "Judul", "Pelaksanaan", "Biaya", "Keterangan"].forEach((h, i) => {
      kotak(xs[i], y, KOLOM[i], 18, "#eeeeee");
      doc.text(h, xs[i], y + 5, { width: KOLOM[i], align: "center" });
    });
    y += 18;

    items.forEach(({ t, j, online, offline, uji }, n) => {
      const pad = 3;
      // Perkiraan tinggi baris untuk pindah halaman sebelum digambar.
      doc.font("Helvetica-Bold").fontSize(9.5);
      const tJudul = doc.heightOfString(t.judulTraining, { width: KOLOM[1] - 2 * pad });
      if (y + Math.max(tJudul, 70) > 770) {
        doc.addPage({ size: "A4", margin: 0 });
        y = 50;
      }

      // Sub-baris Pelatihan.
      const atas = y;
      const tanggal = j ? rentangId(j.tglMulai, j.tglSelesai) : "Menyesuaikan permintaan";
      doc.font("Helvetica-Bold").text("Pelatihan", xs[2] + pad, y + pad, { width: KOLOM[2] - 2 * pad });
      if (online) labelMiring(doc, "Online", tanggal, xs[2] + pad, doc.y, KOLOM[2] - 2 * pad);
      if (offline) labelMiring(doc, "Offline", tanggal, xs[2] + pad, doc.y, KOLOM[2] - 2 * pad);
      const bawahPel = doc.y;
      doc.font("Helvetica-Bold").text("Pelatihan", xs[3] + pad, y + pad, { width: KOLOM[3] - 2 * pad });
      if (online) labelMiring(doc, "Online", rp(t.biayaOnline), xs[3] + pad, doc.y, KOLOM[3] - 2 * pad);
      if (offline) labelMiring(doc, "Offline", rp(t.biayaOffline), xs[3] + pad, doc.y, KOLOM[3] - 2 * pad);
      const tinggiPel = Math.max(bawahPel, doc.y) - y + pad;

      // Sub-baris Uji Sertifikasi.
      let tinggiUji = 0;
      if (uji) {
        const yu = y + tinggiPel;
        doc.font("Helvetica-Bold").text("Uji Sertifikasi:", xs[2] + pad, yu + pad, { width: KOLOM[2] - 2 * pad });
        doc.font("Helvetica").text(j?.tglSelesai ? tglId(new Date(j.tglSelesai.getTime() + satuHari)) : "Menyesuaikan jadwal", { width: KOLOM[2] - 2 * pad });
        const b1 = doc.y;
        doc.font("Helvetica-Bold").text("Uji Sertifikasi:", xs[3] + pad, yu + pad, { width: KOLOM[3] - 2 * pad });
        doc.font("Helvetica").text(rp(t.biayaSertifikasi), { width: KOLOM[3] - 2 * pad });
        tinggiUji = Math.max(b1, doc.y) - yu + pad;
      }

      const ket = offline && j ? `Pelaksanaan Offline di ${(j.kota || "").trim()}` : online && j ? "Pelaksanaan Online" : "";
      doc.font("Helvetica").fontSize(9.5);
      const tKet = ket ? doc.heightOfString(ket, { width: KOLOM[4] - 2 * pad }) : 0;
      const tinggi = Math.max(tinggiPel + tinggiUji, tJudul + 2 * pad, tKet + 2 * pad);

      // Kolom yang membentang penuh (No, Judul, Keterangan), rata tengah vertikal.
      doc.text(String(n + 1), xs[0], atas + tinggi / 2 - 5, { width: KOLOM[0], align: "center" });
      doc.font("Helvetica-Bold").text(t.judulTraining, xs[1] + pad, atas + (tinggi - tJudul) / 2, { width: KOLOM[1] - 2 * pad });
      if (ket) doc.font("Helvetica").text(ket, xs[4] + pad, atas + (tinggi - tKet) / 2, { width: KOLOM[4] - 2 * pad });

      [0, 1, 4].forEach((i) => kotak(xs[i], atas, KOLOM[i], tinggi));
      const hPel = uji ? tinggiPel : tinggi;
      kotak(xs[2], atas, KOLOM[2], hPel);
      kotak(xs[3], atas, KOLOM[3], hPel);
      if (uji) {
        kotak(xs[2], atas + hPel, KOLOM[2], tinggi - hPel);
        kotak(xs[3], atas + hPel, KOLOM[3], tinggi - hPel);
      }
      y = atas + tinggi;
    });

    // Catatan & penutup.
    doc.font("Helvetica").fontSize(10);
    if (y > 600) {
      doc.addPage({ size: "A4", margin: 0 });
      y = 40;
    }
    doc.font("Helvetica-Bold").text("Catatan:", KIRI, y + 14);
    doc.font("Helvetica").fontSize(9.5);
    const catatan = [
      ...(adaUji
        ? ["Sertifikat BNSP akan diterbitkan paling cepat 1 bulan setelah tanggal uji sertifikasi. Namun, kami akan memberikan surat keterangan hasil asesmen yang dapat digunakan sebagai pengganti sementara."]
        : []),
      "Pembayaran dapat dilakukan melalui invoice.",
      "Biaya di atas tidak termasuk PPN PT Benefita Indonesia adalah perusahaan non-PKP",
      "PPH 23 dapat dipotong dari nominal invoice.",
    ];
    doc.moveDown(0.5);
    doc.list(catatan, KIRI + 20, doc.y, { width: LEBAR - 20, bulletRadius: 1.6, textIndent: 8, lineGap: 1 });

    doc.fontSize(10).moveDown(0.8);
    teks("Kami berharap pelatihan ini dapat mendukung peningkatan kompetensi SDM di ", { continued: true, align: "left" })
      .font("Helvetica-Bold").text(`${instansi}.`);
    doc.font("Helvetica");
    teks("Apabila diperlukan informasi lebih lanjut atau konfirmasi keikutsertaan, silakan menghubungi kami melalui email ", { continued: true })
      .fillColor("#1155cc").text(email, { link: `mailto:${email}`, underline: true, continued: true })
      .fillColor("#000").text(".", { underline: false });
    teks("Atas perhatian dan kerja sama yang baik, kami ucapkan terima kasih.");

    blokTtd(doc, {
      x: KIRI,
      ttd,
      nama: pembuat?.nama || p.pengirim || "",
      jabatan: "Marketing & CRM",
      phone: pembuat?.user?.phone,
      namaTebal: true,
    });

    const { start, count } = doc.bufferedPageRange();
    for (let i = start; i < start + count; i++) {
      doc.switchToPage(i);
      footer(doc);
    }
    doc.end();
  } catch (err) {
    console.error("[penawaran:surat]", err);
    if (!res.headersSent) res.status(500).json({ message: "Gagal membuat surat penawaran." });
  }
};

module.exports = { getSuratPenawaran };
