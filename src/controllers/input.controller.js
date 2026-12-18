
const prisma = require("../lib/prisma");
const { izinPeserta, pemilikPeserta } = require("../lib/peserta-akses");
const { namaInstansiPeserta } = require("../lib/nama-instansi");
const { intipNomor, terbitkanSertifikat } = require("../lib/nomor-sertifikat");

// ─────────────────────────────────────────────
// GET LIST PESERTA BY JADWAL
// ─────────────────────────────────────────────

/**
 * Urutan baris rekap peserta FIX. Jenis di luar daftar ini ikut di belakang,
 * urut abjad, jadi jenis baru muncul sendiri tanpa perlu ubah kode.
 */
const URUTAN_JENIS = [
  "Pelatihan",
  "Pel & Ujian",
  "Refresh",
  "Refresh & Ujian",
  "Ujian",
];
const TANPA_JENIS = "Tidak diisi";

/** Hanya "Online" dan "Offline" yang sah; sisanya (mis. "202602") diabaikan. */
function bacaMetode(nilai) {
  const v = String(nilai ?? "").trim().toLowerCase();
  if (v === "online") return "online";
  if (v === "offline") return "offline";
  return null;
}

/**
 * Rekap peserta FIX per jenis ujian, dipecah Online/Offline.
 *
 * PesertaTraining.metode kosong pada 65% peserta FIX, diwarisi dari MySQL
 * lama (PesMetode kosong di 16.335 dari 23.631 baris). Yang kosong diambil
 * dari metode jadwal, KECUALI jadwal Hybrid: di situ tiap peserta memilih
 * sendiri, jadi kosong berarti benar-benar belum ditentukan.
 *
 * Dasarnya data: pada jadwal Offline dan Online, di antara peserta yang
 * metodenya terisi, 95% sama persis dengan metode jadwal (2.217 dari 2.342
 * dan 1.717 dari 1.810). Pada jadwal Hybrid justru terbalik, 1.649 dari
 * 1.851 berbeda dari jadwal.
 *
 * Tidak ada yang ditulis ke database; ini hanya cara menghitung.
 */
function rekapPesertaFix(peserta, metodeJadwal) {
  const bawaan = bacaMetode(metodeJadwal); // null untuk Hybrid dan yang kosong
  const perJenis = new Map();

  for (const p of peserta) {
    const jenis = String(p.ujian ?? "").trim() || TANPA_JENIS;
    if (!perJenis.has(jenis)) {
      perJenis.set(jenis, { jenis, online: 0, offline: 0, tanpaMetode: 0, total: 0 });
    }
    const baris = perJenis.get(jenis);
    const metode = bacaMetode(p.metode) ?? bawaan;
    if (metode === "online") baris.online++;
    else if (metode === "offline") baris.offline++;
    else baris.tanpaMetode++;
    baris.total++;
  }

  const posisi = (j) => {
    if (j === TANPA_JENIS) return URUTAN_JENIS.length + 1;
    const i = URUTAN_JENIS.indexOf(j);
    return i === -1 ? URUTAN_JENIS.length : i;
  };
  const pesertaFix = [...perJenis.values()].sort(
    (a, b) => posisi(a.jenis) - posisi(b.jenis) || a.jenis.localeCompare(b.jenis, "id"),
  );

  return {
    pesertaFix,
    pesertaFixOnline: pesertaFix.reduce((n, b) => n + b.online, 0),
    pesertaFixOffline: pesertaFix.reduce((n, b) => n + b.offline, 0),
  };
}

const getPesertaTraining = async (req, res) => {
  try {
    const { noJadwal } = req.params;
    const { page = 1, limit = 10, search = "", status, final } = req.query;

    if (!noJadwal) {
      return res.status(400).json({ message: "noJadwal wajib diisi." });
    }

    const jadwal = await prisma.jadwalTraining.findUnique({
      where: { noJadwal },
      select: {
        noJadwal: true,
        metode: true,
        biaya: true,
        status: true,
        jenisTraining: true,
        kodePelatihan: true,
        lokasiDetail: true,
        judulLengkap: true,
        catatan: true,
        tglMulai: true,
        tglSelesai: true,
        kota: true,
        batch: true,
        trainer: true,
        judulTraining: {
          select: {
            biayaOnline: true, biayaOffline: true, biayaSertifikasi: true,
            brosur: true, brosurJpg: true, brosurPdf: true, flyerWa: true,
            tipe: true,
          },
        },
        peserta: {
          where: { status: "FIX" },
          select: {
            metode: true, // untuk hitung fix offline / online
            ujian: true, // untuk memecah per jenis: Pelatihan, Refresh, Ujian
          },
        },
      },
    });

    if (!jadwal) {
      return res
        .status(404)
        .json({ message: "Jadwal Training tidak ditemukan." });
    }

    const { pesertaFix, pesertaFixOnline, pesertaFixOffline } = rekapPesertaFix(
      jadwal.peserta,
      jadwal.metode,
    );

    const pageNum = parseInt(page);
    const limitNum = parseInt(limit);
    const skip = (pageNum - 1) * limitNum;

    const where = {
      noJadwal,
      AND: [
        ...(status
          ? [{ status: { equals: status, mode: "insensitive" } }]
          : []),
        ...(final !== undefined
          ? [{ statusFinal: final === "true" }]
          : []),
        ...(search
          ? [
              {
                OR: [
                  { nama: { contains: search, mode: "insensitive" } },
                  { accExecutive: { contains: search, mode: "insensitive" } },
                  {
                    perusahaan: {
                      company: { contains: search, mode: "insensitive" },
                    },
                  },
                ],
              },
            ]
          : []),
      ],
    };

    // Urutkan sebelum paginasi; ambil hanya ID dan status untuk menentukan halaman.
    const urutanStatus = { FIX: 0, TENTATIF: 1, CANCEL: 2, BATAL: 2 };
    const kandidat = await prisma.pesertaTraining.findMany({
      where,
      select: { id: true, status: true },
      orderBy: [{ tglInput: "desc" }, { id: "desc" }],
    });
    kandidat.sort((a, b) =>
      (urutanStatus[a.status?.trim().toUpperCase()] ?? 3) -
      (urutanStatus[b.status?.trim().toUpperCase()] ?? 3),
    );
    const total = kandidat.length;
    const halaman = kandidat.slice(skip, skip + limitNum);
    const posisi = new Map(halaman.map((row, index) => [row.id, index]));
    const peserta = await prisma.pesertaTraining.findMany({
      where: { ...where, id: { in: halaman.map((row) => row.id) } },
      select: {
        id: true,
        nama: true,
        noHp: true,
        perusahaan: { select: { noInduk: true, company: true, jenisInstansi: true } },
        accExecutive: true,
        ownEnv: true,
        metode: true,
        status: true,
        ujian: true,
        konfirmasiOleh: true,
        konTgl: true,
        noInvoice: true,
        noKwitansi: true,
        statusFinal: true,
        finalTgl: true,
        hargaTotal: true,
        diskon: true,
        ppn: true,
        bayar: true,
        cashback: true,
        infoPembayaran: true,
        catatan: true,
        tglInput: true,
        tglUpdate: true,
        namaPerusahaanBiodata: true,
        biodataTglIsi: true,
        pegawaiInput: { select: { id: true, nama: true } },
        pegawaiUpdate: { select: { id: true, nama: true } },
        pegawaiKonfirmasi: { select: { id: true, nama: true } },
        pegawaiFinal: { select: { id: true, nama: true } },
      },
    });
    peserta.sort((a, b) => posisi.get(a.id) - posisi.get(b.id));

    // hitung sisa per peserta
    const pesertaWithSisa = peserta.map((p) => ({
      ...p,
      sisa: (p.hargaTotal ?? 0) - (p.bayar ?? 0),
    }));

    res.status(200).json({
      jadwal: {
        noJadwal: jadwal.noJadwal,
        metode: jadwal.metode,
        biaya: jadwal.biaya,
        status: jadwal.status,
        jenisTraining: jadwal.jenisTraining,
        kodePelatihan: jadwal.kodePelatihan,
        lokasiDetail: jadwal.lokasiDetail,
        judulLengkap: jadwal.judulLengkap,
        catatan: jadwal.catatan,
        tglMulai: jadwal.tglMulai,
        tglSelesai: jadwal.tglSelesai,
        kota: jadwal.kota,
        batch: jadwal.batch,
        trainer: jadwal.trainer,
        tipe: jadwal.judulTraining.tipe,
        biayaOnline: jadwal.judulTraining.biayaOnline,
        biayaOffline: jadwal.judulTraining.biayaOffline,
        biayaSertifikasi: jadwal.judulTraining.biayaSertifikasi,
        // Berkas di server sendiri lebih dulu; tautan Drive lama jadi cadangan.
        brosur:
          jadwal.judulTraining.brosurPdf ??
          jadwal.judulTraining.brosurJpg ??
          jadwal.judulTraining.brosur,
        brosurJpg: jadwal.judulTraining.brosurJpg,
        brosurPdf: jadwal.judulTraining.brosurPdf,
        flyerWa: jadwal.judulTraining.flyerWa,
        pesertaFixOffline,
        pesertaFixOnline,
        pesertaFix,
      },
      data: pesertaWithSisa,
      meta: {
        total,
        page: pageNum,
        limit: limitNum,
        totalPages: Math.ceil(total / limitNum),
      },
    });
  } catch (error) {
    res
      .status(500)
      .json({ message: "Internal server error.", error: error.message });
  }
};

// ─────────────────────────────────────────────
// CREATE PESERTA TRAINING
// ─────────────────────────────────────────────

const createPesertaTraining = async (req, res) => {
  try {
    const { noJadwal } = req.params;
    const {
      nama,
      jabatan,
      alamat,
      noTelp,
      noHp,
      noFax,
      email,
      alamatPengirimanSertifikat,
      catatan,
      industri,
      status,
      metode,
      noIndukPerusahaan,
      accExecutive,
      ujian,
      noInvUjian,
      noKwtUjian,
      diskon,
      ppn,
      cashback,
      hargaTotal,
      bayar,
      infoPembayaran,
      infoPenagihan,
      tglBayar,
      noInvoice,
      noKwitansi,
    } = req.body;

    // Own Env tidak pernah diterima dari form: diturunkan dari pemegang hak
    // akses perusahaan pada bidang yang sama dengan tipe pelatihannya.

    const fileBuktiPembayaran =
      req.files?.fileBuktiPembayaran?.[0]?.path ?? null;
    const filePendaftaran = req.files?.filePendaftaran?.[0]?.path ?? null;

    const inputOleh = req.user?.userId;
    if (!inputOleh) {
      return res.status(401).json({ message: "Unauthorized." });
    }

    const user = await prisma.user.findUnique({
      where: { id: inputOleh },
      select: { pegawaiId: true },
    });

    if (!user?.pegawaiId) {
      return res.status(401).json({ message: "User tidak ditemukan." });
    }

    if (!noJadwal) {
      return res.status(400).json({ message: "noJadwal wajib diisi." });
    }

    const jadwal = await prisma.jadwalTraining.findUnique({
      where: { noJadwal },
    });
    if (!jadwal) {
      return res
        .status(404)
        .json({ message: "Jadwal Training tidak ditemukan." });
    }

    if (!noIndukPerusahaan) {
      return res
        .status(400)
        .json({ message: "noIndukPerusahaan wajib diisi." });
    }

    const perusahaan = await prisma.tabPerusahaan.findUnique({
      where: { noInduk: noIndukPerusahaan },
    });
    if (!perusahaan) {
      return res.status(404).json({ message: "Perusahaan tidak ditemukan." });
    }

    if (!nama) {
      return res.status(400).json({ message: "Nama peserta wajib diisi." });
    }

    const ownEnv = (await pemilikPeserta({ noJadwal, noIndukPerusahaan })).kode;

    const data = await prisma.pesertaTraining.create({
      data: {
        nama,
        jabatan,
        alamat,
        noTelp,
        noHp,
        noFax,
        email,
        alamatPengirimanSertifikat,
        catatan,
        industri,
        status,
        ownEnv,
        metode,
        accExecutive,
        noIndukPerusahaan,
        noJadwal,
        ujian: ujian ?? null,
        noInvUjian,
        noKwtUjian,
        diskon: diskon ? parseInt(diskon) : null,
        ppn: ppn ? parseInt(ppn) : null,
        cashback: cashback ? parseInt(cashback) : null,
        hargaTotal: hargaTotal ? parseInt(hargaTotal) : null,
        bayar: bayar ? parseInt(bayar) : null,
        infoPembayaran,
        infoPenagihan,
        tglBayar: tglBayar ? new Date(tglBayar) : null,
        noInvoice,
        noKwitansi,
        inputOleh: user.pegawaiId,
        fileBuktiPembayaran,
        filePendaftaran,
      },
      include: {
        perusahaan: { select: { noInduk: true, company: true } },
        pegawaiInput: { select: { id: true, nama: true } },
        jadwalTraining: { select: { noJadwal: true, judulLengkap: true } },
      },
    });

    res
      .status(201)
      .json({ message: "Peserta Training berhasil ditambahkan.", data });
  } catch (error) {
    res
      .status(500)
      .json({ message: "Internal server error.", error: error.message });
  }
};

// ─────────────────────────────────────────────
// UPDATE PESERTA TRAINING
// ─────────────────────────────────────────────

/** Role yang boleh mengganti PesertaTraining.accExecutive. */
const BOLEH_UBAH_ACC_EXECUTIVE = ["SUPER_ADMIN", "ADMIN"];

/**
 * True bila permintaan ini mencoba mengganti accExecutive tanpa hak.
 * Mengirim nilai yang sama persis dengan yang tersimpan bukan penggantian,
 * supaya form yang mengirim seluruh field tidak ikut gagal.
 */
const tolakUbahAccExecutive = ({ role, kirim, tersimpan }) => {
  if (kirim === undefined) return false;
  if (String(kirim ?? "").trim() === String(tersimpan ?? "").trim()) return false;
  return !BOLEH_UBAH_ACC_EXECUTIVE.includes(role);
};

const updatePesertaTraining = async (req, res) => {
  try {
    const { id } = req.params;

    const parsedId = parseInt(id);
    if (!id || isNaN(parsedId)) {
      return res.status(400).json({ message: "ID tidak valid." });
    }

    const {
      nama,
      jabatan,
      alamat,
      noTelp,
      noHp,
      noFax,
      email,
      alamatPengirimanSertifikat,
      catatan,
      industri,
      status,
      metode,
      noIndukPerusahaan,
      accExecutive,
      ujian,
      noInvUjian,
      noKwtUjian,
      diskon,
      ppn,
      cashback,
      hargaTotal,
      bayar,
      infoPembayaran,
      infoPenagihan,
      tglBayar,
      noInvoice,
      noKwitansi,
      konfirmasiOleh,
    } = req.body;

    const updateOlehId = req.user?.userId;
    if (!updateOlehId) {
      return res.status(401).json({ message: "Unauthorized." });
    }

    const user = await prisma.user.findUnique({
      where: { id: updateOlehId },
      select: { pegawaiId: true },
    });

    if (!user?.pegawaiId) {
      return res.status(401).json({ message: "User tidak ditemukan." });
    }

    const existing = await prisma.pesertaTraining.findUnique({
      where: { id: parsedId },
    });
    if (!existing) {
      return res
        .status(404)
        .json({ message: "Peserta Training tidak ditemukan." });
    }

    if (noInvoice !== undefined || noKwitansi !== undefined) {
      const documents = await prisma.dokumenPembayaran.findMany({ where: { pesertaTrainingId: parsedId }, select: { jenis:true,nomor:true } });
      for (const doc of documents) {
        const value = doc.jenis === "invoice" ? noInvoice : noKwitansi;
        if (value !== undefined && String(value || "") !== doc.nomor) {
          return res.status(409).json({ message: "Nomor dokumen tersimpan tidak dapat diganti melalui form peserta." });
        }
      }
    }
    const fileBuktiPembayaran =
      req.files?.fileBuktiPembayaran?.[0]?.path ?? existing.fileBuktiPembayaran;
    const filePendaftaran =
      req.files?.filePendaftaran?.[0]?.path ?? existing.filePendaftaran;

    // Siapa yang boleh mengubah peserta ini: Admin, Super Admin, Finance,
    // Acc. Executive-nya, dan pemegang hak akses perusahaan pada bidang yang
    // sama dengan tipe pelatihan (Own Env). Selain itu baca-saja.
    const izin = await izinPeserta(req.user, existing);
    if (!izin.bolehEdit) {
      return res.status(403).json({
        message:
          "Peserta ini hanya dapat diubah oleh pemiliknya, Acc. Executive, Finance, Admin atau Super Admin.",
      });
    }

    // Validasi perusahaan jika diganti
    const gantiPerusahaan =
      Boolean(noIndukPerusahaan) && noIndukPerusahaan !== existing.noIndukPerusahaan;
    if (gantiPerusahaan) {
      if (!izin.bolehUbahPerusahaan) {
        return res.status(403).json({
          message:
            "Perusahaan / Instansi peserta hanya dapat diubah oleh Admin atau Super Admin.",
        });
      }
      const perusahaan = await prisma.tabPerusahaan.findUnique({
        where: { noInduk: noIndukPerusahaan },
      });
      if (!perusahaan) {
        return res.status(404).json({ message: "Perusahaan tidak ditemukan." });
      }
    }

    // Own Env selalu diturunkan ulang, tidak pernah dari form.
    const ownEnv = (
      await pemilikPeserta({
        noJadwal: existing.noJadwal,
        noIndukPerusahaan: noIndukPerusahaan ?? existing.noIndukPerusahaan,
      })
    ).kode;

    // accExecutive menentukan sales mana yang dikreditkan atas peserta ini.
    // Tanpa penjagaan, siapa pun yang punya izin input:update bisa menimpanya
    // dengan kodenya sendiri dan mengambil peserta milik sales lain. Hanya
    // ADMIN dan SUPER_ADMIN yang boleh mengubahnya; pengguna lain tetap boleh
    // mengirim nilai yang sama persis, supaya form yang mengirim seluruh
    // field tidak ikut gagal.
    const bolehUbahAccExecutive = BOLEH_UBAH_ACC_EXECUTIVE.includes(
      req.user?.role,
    );
    if (tolakUbahAccExecutive({
      role: req.user?.role,
      kirim: accExecutive,
      tersimpan: existing.accExecutive,
    })) {
      return res.status(403).json({
        message:
          "Acc. Executive hanya dapat diubah oleh Admin atau Super Admin.",
      });
    }

    // Validasi konfirmasiOleh jika diisi
    if (konfirmasiOleh) {
      const pegawaiKonf = await prisma.pegawai.findUnique({
        where: { id: konfirmasiOleh },
      });
      if (!pegawaiKonf) {
        return res
          .status(404)
          .json({ message: "Pegawai konfirmasi tidak ditemukan." });
      }
    }

    const data = await prisma.pesertaTraining.update({
      where: { id: parsedId },
      data: {
        nama: nama ?? existing.nama,
        jabatan: jabatan ?? existing.jabatan,
        alamat: alamat ?? existing.alamat,
        noTelp: noTelp ?? existing.noTelp,
        noHp: noHp ?? existing.noHp,
        noFax: noFax ?? existing.noFax,
        email: email ?? existing.email,
        alamatPengirimanSertifikat:
          alamatPengirimanSertifikat ?? existing.alamatPengirimanSertifikat,
        catatan: catatan ?? existing.catatan,
        industri: industri ?? existing.industri,
        status: status ?? existing.status,
        ownEnv,
        metode: metode ?? existing.metode,
        accExecutive: bolehUbahAccExecutive
          ? (accExecutive ?? existing.accExecutive)
          : existing.accExecutive,
        noIndukPerusahaan: noIndukPerusahaan ?? existing.noIndukPerusahaan,
        ujian: ujian ?? existing.ujian,
        noInvUjian: noInvUjian ?? existing.noInvUjian,
        noKwtUjian: noKwtUjian ?? existing.noKwtUjian,
        diskon: diskon ? parseInt(diskon) : existing.diskon,
        ppn: ppn ? parseInt(ppn) : existing.ppn,
        cashback: cashback ? parseInt(cashback) : existing.cashback,
        hargaTotal: hargaTotal ? parseInt(hargaTotal) : existing.hargaTotal,
        bayar: bayar ? parseInt(bayar) : existing.bayar,
        infoPembayaran: infoPembayaran ?? existing.infoPembayaran,
        infoPenagihan: infoPenagihan ?? existing.infoPenagihan,
        tglBayar: tglBayar ? new Date(tglBayar) : existing.tglBayar,
        noInvoice: noInvoice ?? existing.noInvoice,
        tanggalInvoice: noInvoice != null && noInvoice !== existing.noInvoice
          ? null : existing.tanggalInvoice,
        noKwitansi: noKwitansi ?? existing.noKwitansi,
        updateOleh: user.pegawaiId,
        konfirmasiOleh:
          konfirmasiOleh && konfirmasiOleh !== ""
            ? konfirmasiOleh
            : existing.konfirmasiOleh,
        // masuk ke data update:
        fileBuktiPembayaran,
        filePendaftaran,
      },
      include: {
        perusahaan: { select: { noInduk: true, company: true } },
        pegawaiInput: { select: { id: true, nama: true } },
        pegawaiUpdate: { select: { id: true, nama: true } },
        pegawaiKonfirmasi: { select: { id: true, nama: true } },
        jadwalTraining: { select: { noJadwal: true, judulLengkap: true } },
      },
    });

    res
      .status(200)
      .json({ message: "Peserta Training berhasil diupdate.", data });
  } catch (error) {
    res
      .status(500)
      .json({ message: "Internal server error.", error: error.message });
  }
};

// ─────────────────────────────────────────────
// UPDATE STATUS FINAL PESERTA
// Peserta yang statusnya Final = udah nyelesain training & berhak
// didaftarkan ke uji kompetensi (buat sertifikat LSP). Nomor sertifikat
// pelatihan terbit di saat yang sama, lihat lib/nomor-sertifikat.js.
// ─────────────────────────────────────────────

/** Nomor yang akan terbit, untuk ditampilkan di modal sebelum disimpan. */
const getNomorSertifikatPeserta = async (req, res) => {
  try {
    const id = Number(req.params.id);
    const { ujian } = req.query;
    if (!Number.isSafeInteger(id) || id < 1 || (ujian !== undefined && typeof ujian !== "string"))
      return res.status(400).json({ message: "ID atau jenis ujian tidak valid." });
    const peserta = await prisma.pesertaTraining.findUnique({
      where: { id },
      include: { jadwalTraining: true },
    });
    if (!peserta) return res.status(404).json({ message: "Peserta Training tidak ditemukan." });
    res.json({ data: await intipNomor(prisma, peserta, ujian) });
  } catch (error) {
    console.error("[input:nomor-sertifikat]", error);
    res.status(500).json({ message: "Gagal mengambil nomor sertifikat." });
  }
};

const updateStatusFinalPeserta = async (req, res) => {
  try {
    const { id } = req.params;
    const parsedId = parseInt(id);
    if (!id || isNaN(parsedId)) {
      return res.status(400).json({ message: "ID tidak valid." });
    }

    // Default true — tombol "Peserta Final" di tabel manggil endpoint ini
    // tanpa body, tapi tetep bisa di-un-final-in dengan kirim { statusFinal: false }.
    const statusFinal =
      req.body?.statusFinal === undefined ? true : !!req.body.statusFinal;

    const userId = req.user?.userId;
    if (!userId) {
      return res.status(401).json({ message: "Unauthorized." });
    }

    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { pegawaiId: true },
    });
    if (!user?.pegawaiId) {
      return res.status(401).json({ message: "User tidak ditemukan." });
    }

    const existing = await prisma.pesertaTraining.findUnique({
      where: { id: parsedId },
    });
    if (!existing) {
      return res
        .status(404)
        .json({ message: "Peserta Training tidak ditemukan." });
    }

    // Satu transaksi: kalau nomor gagal terbit, status Final ikut batal.
    const data = await prisma.$transaction(async (tx) => {
      const { jadwalTraining, ...peserta } = await tx.pesertaTraining.update({
        where: { id: parsedId },
        data: statusFinal
          ? {
              statusFinal: true,
              finalTgl: new Date(),
              finalOleh: user.pegawaiId,
            }
          : {
              statusFinal: false,
              finalTgl: null,
              finalOleh: null,
            },
        include: {
          perusahaan: { select: { noInduk: true, company: true } },
          pegawaiFinal: { select: { id: true, nama: true } },
          jadwalTraining: true,
        },
      });
      const nomorSertifikat = statusFinal
        ? await terbitkanSertifikat(tx, { ...peserta, jadwalTraining })
        : null;
      return { ...peserta, nomorSertifikat };
    });

    res.status(200).json({
      message: statusFinal
        ? "Peserta berhasil ditandai Final."
        : "Status Final peserta dibatalkan.",
      data,
    });
  } catch (error) {
    res
      .status(500)
      .json({ message: "Internal server error.", error: error.message });
  }
};

// ─────────────────────────────────────────────
// BRIDGE: DAFTARKAN PESERTA (FINAL) KE UJI KOMPETENSI (LSP)
// Dipanggil dari tombol "Daftarkan ke Uji" di JadwalTraining yang jenisnya "UJI".
// ─────────────────────────────────────────────

const getSkemaKualifikasiOptions = async (req, res) => {
  try {
    const data = await prisma.skemaKualifikasi.findMany({
      orderBy: { kode: "asc" },
      select: { id: true, kode: true, nama: true },
    });
    res.status(200).json({ data });
  } catch (error) {
    res
      .status(500)
      .json({ message: "Internal server error.", error: error.message });
  }
};

const createPesertaUjiFromTraining = async (req, res) => {
  try {
    const { pesertaTrainingId, skemaId } = req.body;

    const parsedPesertaId = parseInt(pesertaTrainingId);
    if (!pesertaTrainingId || isNaN(parsedPesertaId)) {
      return res
        .status(400)
        .json({ message: "pesertaTrainingId wajib diisi." });
    }

    const parsedSkemaId = parseInt(skemaId);
    if (!skemaId || isNaN(parsedSkemaId)) {
      return res.status(400).json({ message: "skemaId wajib diisi." });
    }

    const peserta = await prisma.pesertaTraining.findUnique({
      where: { id: parsedPesertaId },
      include: {
        perusahaan: { select: { company: true } },
      },
    });
    if (!peserta) {
      return res
        .status(404)
        .json({ message: "Peserta Training tidak ditemukan." });
    }

    if (!peserta.statusFinal) {
      return res.status(400).json({
        message:
          "Peserta belum berstatus Final, belum bisa didaftarkan ke uji kompetensi.",
      });
    }

    const skema = await prisma.skemaKualifikasi.findUnique({
      where: { id: parsedSkemaId },
    });
    if (!skema) {
      return res
        .status(404)
        .json({ message: "Skema kualifikasi tidak ditemukan." });
    }

    const data = await prisma.pesertaUji.create({
      data: {
        pesertaTrainingId: peserta.id,
        nama: peserta.nama,
        instansi: namaInstansiPeserta(peserta),
        email: peserta.email,
        wa: peserta.noHp ?? peserta.noTelp ?? null,
        skemaId: parsedSkemaId,
        status: "CALON",
      },
      include: {
        skema: { select: { id: true, kode: true, nama: true } },
        pesertaTraining: { select: { id: true, nama: true, noJadwal: true } },
      },
    });

    res.status(201).json({
      message: "Peserta berhasil didaftarkan ke uji kompetensi.",
      data,
    });
  } catch (error) {
    res
      .status(500)
      .json({ message: "Internal server error.", error: error.message });
  }
};

const getPesertaTrainingById = async (req, res) => {
  try {
    const { id } = req.params;

    const parsedId = parseInt(id);
    if (!id || isNaN(parsedId)) {
      return res.status(400).json({ message: "ID tidak valid." });
    }

    const data = await prisma.pesertaTraining.findUnique({
      where: { id: parsedId },
      include: {
        perusahaan: {
          select: { noInduk: true, company: true, alamat: true, telp: true },
        },
        jadwalTraining: {
          select: {
            noJadwal: true,
            judulLengkap: true,
            judulPendek: true,
            metode: true,
            biaya: true,
            status: true,
            kodePelatihan: true,
            lokasiDetail: true,
            kota: true,
            tglMulai: true,
            tglSelesai: true,
            catatan: true,
          },
        },
        pegawaiInput: { select: { id: true, nama: true } },
        pegawaiUpdate: { select: { id: true, nama: true } },
        pegawaiKonfirmasi: { select: { id: true, nama: true } },
        pegawaiFinal: { select: { id: true, nama: true } },
      },
    });

    if (!data) {
      return res
        .status(404)
        .json({ message: "Peserta Training tidak ditemukan." });
    }

    // Dipakai form peserta untuk menentukan field mana yang baca-saja.
    // Penegakannya tetap di updatePesertaTraining, bukan di sini.
    const izin = await izinPeserta(req.user, data);

    const result = {
      ...data,
      sisa: (data.hargaTotal ?? 0) - (data.bayar ?? 0),
      bolehEdit: izin.bolehEdit,
      bolehUbahPerusahaan: izin.bolehUbahPerusahaan,
      bolehKonfirmasi: izin.bolehKonfirmasi,
    };

    res.status(200).json({ data: result });
  } catch (error) {
    res
      .status(500)
      .json({ message: "Internal server error.", error: error.message });
  }
};

/**
 * Pilihan Acc. Executive: marketing yang masih aktif. Nilainya kode dua huruf
 * (Pegawai.userData), sama dengan yang tersimpan di PesertaTraining.
 */
const getAccExecutiveOptions = async (_req, res) => {
  try {
    const data = await prisma.pegawai.findMany({
      where: {
        statusAktif: true,
        departemen: { equals: "Marketing", mode: "insensitive" },
        NOT: { userData: null },
      },
      select: { id: true, nama: true, userData: true, jabatan: true },
      orderBy: { nama: "asc" },
    });
    res.status(200).json({ data });
  } catch (error) {
    res
      .status(500)
      .json({ message: "Internal server error.", error: error.message });
  }
};

const updateBiodataPeserta = async (req, res) => {
  try {
    const { id } = req.params;

    const parsedId = parseInt(id);
    if (!id || isNaN(parsedId)) {
      return res.status(400).json({ message: "ID tidak valid." });
    }

    const {
      nama,
      tempatLahir,
      tanggalLahir,
      jenisKelamin,
      namaPerusahaanBiodata,
      alamat,
      jabatan,
      bidang,
      email,
      noHp,
    } = req.body;

    const existing = await prisma.pesertaTraining.findUnique({
      where: { id: parsedId },
    });

    if (!existing) {
      return res
        .status(404)
        .json({ message: "Peserta Training tidak ditemukan." });
    }

    // Satu kali isi. Formulir ini terbuka tanpa login, jadi penguncian harus
    // di sini, bukan hanya di halamannya.
    if (existing.biodataTglIsi) {
      return res.status(409).json({
        message: "Biodata sudah pernah diisi dan tidak dapat diubah lagi.",
      });
    }

    const dataUpdate = {
      // Peserta tidak pernah mengganti perusahaan yang terikat di database;
      // yang ia tulis hanya dipakai untuk cetak dan formulir.
      biodataTglIsi: new Date(),
      // "Update oleh" kosong berarti perubahan terakhir datang dari peserta,
      // bukan pegawai. Halaman input menampilkannya sebagai "peserta".
      updateOleh: null,
    };

    if (namaPerusahaanBiodata !== undefined)
      dataUpdate.namaPerusahaanBiodata =
        String(namaPerusahaanBiodata).trim() || null;
    // Alamat yang ditulis peserta menimpa alamat lama pada barisnya.
    if (alamat !== undefined) dataUpdate.alamat = alamat;
    if (nama !== undefined) dataUpdate.nama = nama;
    if (tempatLahir !== undefined) dataUpdate.tempatLahir = tempatLahir;
    if (tanggalLahir !== undefined)
      dataUpdate.tanggalLahir = tanggalLahir ? new Date(tanggalLahir) : null;
    if (jenisKelamin !== undefined) dataUpdate.jenisKelamin = jenisKelamin;
    if (jabatan !== undefined) dataUpdate.jabatan = jabatan;
    if (bidang !== undefined) dataUpdate.bidang = bidang;
    if (email !== undefined) dataUpdate.email = email;
    if (noHp !== undefined) dataUpdate.noHp = noHp;

    const updated = await prisma.pesertaTraining.update({
      where: { id: parsedId },
      data: dataUpdate,
      include: {
        perusahaan: {
          select: { noInduk: true, company: true, alamat: true, telp: true },
        },
        jadwalTraining: {
          select: {
            noJadwal: true,
            judulLengkap: true,
            judulPendek: true,
          },
        },
      },
    });

    res
      .status(200)
      .json({ message: "Biodata berhasil diperbarui.", data: updated });
  } catch (error) {
    res
      .status(500)
      .json({ message: "Internal server error.", error: error.message });
  }
};

const getBiodataPeserta = async (req, res) => {
  try {
    const { id } = req.params;

    const parsedId = parseInt(id);
    if (!id || isNaN(parsedId)) {
      return res.status(400).json({ message: "ID tidak valid." });
    }

    const data = await prisma.pesertaTraining.findUnique({
      where: { id: parsedId },
      select: {
        id: true,
        nama: true,
        tempatLahir: true,
        tanggalLahir: true,
        jenisKelamin: true,
        jabatan: true,
        bidang: true,
        email: true,
        noHp: true,
        alamat: true,
        noIndukPerusahaan: true,
        namaPerusahaanBiodata: true,
        biodataTglIsi: true,
        perusahaan: {
          select: {
            noInduk: true,
            company: true,
            alamat: true,
            telp: true,
          },
        },
      },
    });

    if (!data) {
      return res
        .status(404)
        .json({ message: "Peserta Training tidak ditemukan." });
    }

    // Formulir hanya boleh diisi satu kali; halaman memakai penanda ini untuk
    // menampilkan keadaan terkunci alih-alih formulir kosong.
    res.status(200).json({ data: { ...data, sudahIsi: data.biodataTglIsi !== null } });
  } catch (error) {
    res
      .status(500)
      .json({ message: "Internal server error.", error: error.message });
  }
};

const getEvaluasiContext = async (req, res) => {
  try {
    const { id } = req.params;

    const parsedId = parseInt(id);
    if (!id || isNaN(parsedId)) {
      return res.status(400).json({ message: "ID tidak valid." });
    }

    const peserta = await prisma.pesertaTraining.findUnique({
      where: { id: parsedId },
      select: {
        id: true,
        nama: true,
        noJadwal: true,
        jadwalTraining: {
          select: {
            noJadwal: true,
            judulLengkap: true,
            judulPendek: true,
            tglMulai: true,
            tglSelesai: true,
          },
        },
        evaluasi: {
          select: { id: true },
        },
        evaluasiPelaksanaan: { take: 1, select: { id: true } },
      },
    });

    if (!peserta) {
      return res
        .status(404)
        .json({ message: "Peserta Training tidak ditemukan." });
    }

    res.status(200).json({
      data: {
        pesertaTrainingId: peserta.id,
        nama: peserta.nama,
        jadwalTraining: peserta.jadwalTraining,
        sudahMengisi: !!peserta.evaluasi || peserta.evaluasiPelaksanaan.length > 0,
      },
    });
  } catch (error) {
    res
      .status(500)
      .json({ message: "Internal server error.", error: error.message });
  }
};

/**
 * GET LIST JUDUL TRAINING (public)
 * Opsi checkbox "Pelatihan lain yang diminati"
 */
const getJudulTrainingOptions = async (req, res) => {
  try {
    const data = await prisma.judulTraining.findMany({
      select: {
        id: true,
        kode: true,
        judulTraining: true,
        tipe: true,
      },
      orderBy: { kode: "asc" },
    });

    res.status(200).json({ data });
  } catch (error) {
    res
      .status(500)
      .json({ message: "Internal server error.", error: error.message });
  }
};

/**
 * CREATE EVALUASI PELATIHAN
 */
const createEvaluasiPelatihan = async (req, res) => {
  try {
    const { id } = req.params;

    const parsedId = parseInt(id);
    if (!id || isNaN(parsedId)) {
      return res.status(400).json({ message: "ID tidak valid." });
    }

    const {
      nilaiSistematikaMateri,
      nilaiTampilanSlide,
      nilaiAlokasiWaktu,
      nilaiPenerapanMateri,
      nilaiPeningkatanKompetensi,
      nilaiTrainer,
      manfaatUntukPeserta,
      manfaatUntukPerusahaan,
      divisiDisarankan,
      prosedurPengajuan,
      pelatihanDiminatiIds, // array of JudulTraining.id, misal [3, 15, 42]
    } = req.body;

    const peserta = await prisma.pesertaTraining.findUnique({
      where: { id: parsedId },
      include: { evaluasi: true, evaluasiPelaksanaan: { take: 1 } },
    });

    if (!peserta) {
      return res
        .status(404)
        .json({ message: "Peserta Training tidak ditemukan." });
    }

    if (peserta.evaluasi || peserta.evaluasiPelaksanaan.length > 0) {
      return res
        .status(409)
        .json({ message: "Evaluasi untuk peserta ini sudah pernah diisi." });
    }

    const nilaiFields = {
      nilaiSistematikaMateri,
      nilaiTampilanSlide,
      nilaiAlokasiWaktu,
      nilaiPenerapanMateri,
      nilaiPeningkatanKompetensi,
      nilaiTrainer,
    };

    for (const [key, val] of Object.entries(nilaiFields)) {
      const num = Number(val);
      if (!Number.isInteger(num) || num < 1 || num > 5) {
        return res.status(400).json({
          message: `Field ${key} harus berupa angka 1-5.`,
        });
      }
    }

    let judulTrainingIds = [];
    if (Array.isArray(pelatihanDiminatiIds)) {
      judulTrainingIds = pelatihanDiminatiIds
        .map((v) => parseInt(v))
        .filter((v) => !isNaN(v));
    }

    const created = await prisma.evaluasiPelatihan.create({
      data: {
        pesertaTrainingId: parsedId,
        nilaiSistematikaMateri: Number(nilaiSistematikaMateri),
        nilaiTampilanSlide: Number(nilaiTampilanSlide),
        nilaiAlokasiWaktu: Number(nilaiAlokasiWaktu),
        nilaiPenerapanMateri: Number(nilaiPenerapanMateri),
        nilaiPeningkatanKompetensi: Number(nilaiPeningkatanKompetensi),
        nilaiTrainer: Number(nilaiTrainer),
        manfaatUntukPeserta: manfaatUntukPeserta || null,
        manfaatUntukPerusahaan: manfaatUntukPerusahaan || null,
        divisiDisarankan: divisiDisarankan || null,
        prosedurPengajuan: prosedurPengajuan || null,
        pelatihanDiminati: {
          create: judulTrainingIds.map((judulTrainingId) => ({
            judulTraining: { connect: { id: judulTrainingId } },
          })),
        },
      },
      include: {
        pelatihanDiminati: {
          include: { judulTraining: true },
        },
      },
    });

    res
      .status(201)
      .json({ message: "Evaluasi berhasil disimpan.", data: created });
  } catch (error) {
    if (error.code === "P2002") {
      return res
        .status(409)
        .json({ message: "Evaluasi untuk peserta ini sudah pernah diisi." });
    }
    res
      .status(500)
      .json({ message: "Internal server error.", error: error.message });
  }
};

module.exports = {
  tolakUbahAccExecutive,
  getPesertaTraining,
  updatePesertaTraining,
  createPesertaTraining,
  getPesertaTrainingById,
  getAccExecutiveOptions,
  updateStatusFinalPeserta,
  getNomorSertifikatPeserta,
  getSkemaKualifikasiOptions,
  createPesertaUjiFromTraining,
  updateBiodataPeserta,
  getBiodataPeserta,
  getEvaluasiContext,
  getJudulTrainingOptions,
  createEvaluasiPelatihan,
};
