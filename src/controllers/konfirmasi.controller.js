
const prisma = require("../lib/prisma");
const { izinPeserta } = require("../lib/peserta-akses");
const { rentangId } = require("../services/surat.service");
const { catatRecordDaily } = require("../lib/hak-akses-basi");

// Daily otomatis saat surat konfirmasi disimpan, meniru sistem lama: satu
// baris per surat, aktivitas keluar atas nama pembuat, untuk perusahaan
// peserta. Kategori dipatok "ENV" — di data lama nilainya murni ikut tahun
// (BTE 2017-2020, ENV sejak 2021), bukan dari training atau pegawai.
const DAILY_KATEGORI = "ENV";

/**
 * Catat daily untuk satu surat konfirmasi. Dilewati tanpa error bila
 * konfirmasi tidak punya instansi master, karena daily_activity.PERUSAHAAN_ID
 * wajib isi dan ber-FK ke TabPerusahaan.
 */
async function catatDailyKonfirmasi(tx, konfirmasi, jadwal, pegawaiId) {
  if (!konfirmasi.noIndukInstansi) return null;
  const tanggal = rentangId(jadwal.tglMulai ?? konfirmasi.tanggalPelatihan, jadwal.tglSelesai);
  const hariIni = new Date(Date.now() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const pegawai = await tx.pegawai.findUnique({ where: { id: pegawaiId }, select: { nama: true, userData: true } });
  await catatRecordDaily(tx, konfirmasi.noIndukInstansi, pegawaiId, DAILY_KATEGORI, pegawai);
  return tx.dailyActivity.create({
    data: {
      perusahaanId: konfirmasi.noIndukInstansi,
      perusahaan: konfirmasi.instansiNama ?? konfirmasi.instansi?.company ?? "",
      pegawaiId,
      keterangan: `membuat surat konfirmasi pelatihan ${konfirmasi.kodePelatihan ?? ""} tanggal ${tanggal} an. ${konfirmasi.namaPeserta}`,
      kategori: DAILY_KATEGORI,
      inout: "O",
      jenisTraining: "REG",
      tanggal: hariIni,
      kontak: "",
      followUp: "",
    },
  });
}

// ─────────────────────────────────────────────
// HELPER: generate NoKonfirmasi
// Format: 0734/BNFT_K/HAX/0222  →  {urut 4 digit}/BNFT_K/HAX/{MMYY}
// ─────────────────────────────────────────────

const KONFIRMASI_KODE = "BNFT_K";
const KONFIRMASI_SUB = "HAX";

const generateNoKonfirmasi = async () => {
  const now = new Date();
  const mm = String(now.getMonth() + 1).padStart(2, "0");
  const yy = String(now.getFullYear()).slice(-2);
  const suffix = `${mm}${yy}`;

  const last = await prisma.konfirmasi.findFirst({
    where: {
      noKonfirmasi: { endsWith: `/${KONFIRMASI_KODE}/${KONFIRMASI_SUB}/${suffix}` },
    },
    orderBy: { noKonfirmasi: "desc" },
  });

  let num = 1;
  if (last) {
    const match = last.noKonfirmasi.match(/^(\d+)/);
    if (match) num = parseInt(match[1], 10) + 1;
  }

  return `${num.toString().padStart(4, "0")}/${KONFIRMASI_KODE}/${KONFIRMASI_SUB}/${suffix}`;
};

// ─────────────────────────────────────────────
// HELPER: resolve instansi dari 1 input noInduk
// Kalau cocok ke TabPerusahaan → simpan sebagai relasi.
// Kalau tidak cocok → simpan sebagai teks manual di instansiNama.
// ─────────────────────────────────────────────

const resolveInstansi = async (inputValue) => {
  if (!inputValue) {
    return { noIndukInstansi: null, instansiNama: null };
  }

  const perusahaan = await prisma.tabPerusahaan.findUnique({
    where: { noInduk: inputValue },
    select: { noInduk: true },
  });

  if (perusahaan) {
    return { noIndukInstansi: perusahaan.noInduk, instansiNama: null };
  }

  return { noIndukInstansi: null, instansiNama: inputValue };
};

const KONFIRMASI_INCLUDE = {
  instansi: { select: { noInduk: true, company: true } },
  jadwalTraining: {
    select: {
      noJadwal: true,
      judulLengkap: true,
      judulPendek: true,
      kodePelatihan: true,
      metode: true,
      tglMulai: true,
      tglSelesai: true,
    },
  },
  pesertaTraining: { select: { id: true, nama: true, jabatan: true } },
  dibuatOleh: { select: { id: true, nama: true } },
};

// ─────────────────────────────────────────────
// HELPER: bentuk response, gabungkan noIndukInstansi/instansiNama jadi 1 field
// ─────────────────────────────────────────────

const formatKonfirmasiResponse = (konfirmasi) => {
  const result = { ...konfirmasi };
  result.instansi = result.instansi?.company ?? result.instansiNama ?? null;
  result.noIndukInstansi = result.noIndukInstansi ?? null;
  delete result.instansiNama;
  return result;
};

// ─────────────────────────────────────────────
// CREATE KONFIRMASI
// ─────────────────────────────────────────────

/**
 * Biaya, diskon, dan cashback diisi AE di surat konfirmasi lalu disimpan ke
 * PesertaTraining (biaya/diskon/cashback), sumber yang dipakai invoice, supaya
 * harga di invoice tidak diketik ulang. Kosong = tidak diubah.
 */
function bacaHarga(body) {
  const hasil = {};
  for (const field of ["biaya", "diskon", "cashback"]) {
    const v = body?.[field];
    if (v === undefined || v === null || String(v).trim() === "") continue;
    const n = Number(v);
    if (!Number.isSafeInteger(n) || n < 0 || n > 2147483647) {
      const e = new Error(`Nominal ${field} harus rupiah bulat, 0–2.147.483.647.`);
      e.status = 400;
      throw e;
    }
    hasil[field] = n;
  }
  return hasil;
}

/**
 * Peserta lain yang ikut satu surat konfirmasi (perusahaan yang mau
 * konfirmasi sekali untuk beberapa peserta). Multipart mengirim field
 * berulang sebagai array, satu nilai sebagai string.
 */
function bacaPesertaLain(body, utamaId) {
  const mentah = body?.pesertaLainIds;
  if (mentah === undefined || mentah === "") return [];
  const ids = [...new Set((Array.isArray(mentah) ? mentah : [mentah]).map(Number))];
  if (ids.length > 200 || ids.some((n) => !Number.isSafeInteger(n) || n < 1 || n === utamaId)) {
    const e = new Error("Daftar peserta lain tidak valid.");
    e.status = 400;
    throw e;
  }
  return ids;
}

function bacaLokasi(body) {
  const hasil = {};
  for (const field of ["lokasiTraining", "alamatLokasi", "kotaTraining"]) {
    const value = body[field];
    if (value === undefined) continue;
    if (value !== null && (typeof value !== "string" || value.length > 2000)) {
      throw new Error(`${field} harus berupa teks maksimal 2000 karakter.`);
    }
    hasil[field] = value?.trim() || null;
  }
  return hasil;
}

const createKonfirmasi = async (req, res) => {
  try {
    const {
      pesertaTrainingId,
      metode,
      tanggalPelatihan,
      kepada,
      namaPeserta,
      jabatan,
      kontak,
      noIndukInstansi,
    } = req.body;

    // authMiddleware sudah resolve token → user → pegawaiId
    const pegawaiId = req.user?.pegawaiId;
    if (!pegawaiId) {
      return res.status(401).json({ message: "User tidak ditemukan." });
    }

    const parsedPesertaId = parseInt(pesertaTrainingId);
    if (!pesertaTrainingId || isNaN(parsedPesertaId)) {
      return res
        .status(400)
        .json({ message: "pesertaTrainingId wajib diisi." });
    }

    let harga, lokasi, pesertaLainIds;
    try {
      harga = bacaHarga(req.body);
      lokasi = bacaLokasi(req.body);
      pesertaLainIds = bacaPesertaLain(req.body, parsedPesertaId);
    } catch (e) { return res.status(400).json({ message: e.message }); }

    if (!metode) {
      return res
        .status(400)
        .json({ message: "Metode (Offline/Online) wajib diisi." });
    }

    const peserta = await prisma.pesertaTraining.findUnique({
      where: { id: parsedPesertaId },
      include: { jadwalTraining: true },
    });
    if (!peserta) {
      return res
        .status(404)
        .json({ message: "Peserta Training tidak ditemukan." });
    }

    // Konfirmasi hanya oleh pemilik peserta (pemegang hak akses perusahaan
    // pada bidang yang sama dengan tipe pelatihan), Admin, atau Super Admin.
    const izin = await izinPeserta(req.user, peserta);
    if (!izin.bolehKonfirmasi) {
      return res.status(403).json({
        message:
          "Konfirmasi hanya dapat dibuat oleh pemilik peserta, Admin, atau Super Admin.",
      });
    }

    // Peserta lain: satu jadwal, boleh dikonfirmasi pengguna ini, dan belum
    // punya konfirmasi sendiri. Status mereka ikut berubah lewat surat ini.
    const pesertaLain = pesertaLainIds.length
      ? await prisma.pesertaTraining.findMany({
          where: { id: { in: pesertaLainIds } },
          include: { _count: { select: { konfirmasi: true } } },
        })
      : [];
    for (const id of pesertaLainIds) {
      const lain = pesertaLain.find((p) => p.id === id);
      if (!lain || lain.noJadwal !== peserta.noJadwal) {
        return res.status(400).json({ message: `Peserta ${id} tidak terdaftar pada jadwal ini.` });
      }
      if (lain._count.konfirmasi > 0) {
        return res.status(409).json({ message: `${lain.nama} sudah punya konfirmasi sendiri.` });
      }
      if (!(await izinPeserta(req.user, lain)).bolehKonfirmasi) {
        return res.status(403).json({ message: `Anda tidak berhak mengonfirmasi ${lain.nama}.` });
      }
    }

    const resolvedInstansi = await resolveInstansi(
      noIndukInstansi ?? peserta.noIndukPerusahaan ?? peserta.instansi,
    );

    const filePath = req.file?.path ?? null;

    const tanggalPelatihanValue = tanggalPelatihan
      ? new Date(tanggalPelatihan)
      : (peserta.jadwalTraining.tglMulai ?? null);

    // Retry beberapa kali kalau kebetulan ada request lain yang generate nomor
    // yang sama persis di waktu bersamaan (race antara baca nomor terakhir & insert).
    let result;
    for (let attempt = 0; attempt < 5; attempt++) {
      const noKonfirmasi = await generateNoKonfirmasi();
      try {
        result = await prisma.$transaction(async (tx) => {
          const created = await tx.konfirmasi.create({
            data: {
              noKonfirmasi,
              nomorUnik: noKonfirmasi,
              tanggalPelatihan: tanggalPelatihanValue,
              metode,
              lokasiTraining: peserta.jadwalTraining.lokasiDetail?.trim().toLowerCase() === peserta.jadwalTraining.kota?.trim().toLowerCase()
                ? null : peserta.jadwalTraining.lokasiDetail,
              kotaTraining: peserta.jadwalTraining.kota,
              ...lokasi,
              kepada: kepada ?? null,
              kodePelatihan: peserta.jadwalTraining.kodePelatihan,
              namaPeserta: namaPeserta ?? peserta.nama,
              jabatan: jabatan ?? peserta.jabatan ?? null,
              kontak: kontak ?? peserta.noHp ?? peserta.noTelp ?? null,
              filePath,
              ...resolvedInstansi,
              noJadwal: peserta.noJadwal,
              pesertaTrainingId: peserta.id,
              dibuatOlehId: pegawaiId,
            },
            include: KONFIRMASI_INCLUDE,
          });

          // Sinkronkan ke PesertaTraining: siapa & kapan terakhir dikonfirmasi
          await tx.pesertaTraining.update({
            where: { id: peserta.id },
            data: {
              konfirmasiOleh: pegawaiId,
              konTgl: created.tanggalKonfirmasi,
              ...harga,
            },
          });

          // Satu nomor dan satu berkas untuk semua: tiap peserta lain dapat
          // baris konfirmasi sendiri bernomor sama (nomorUnik hanya milik
          // baris utama), supaya status dan riwayatnya tetap per peserta.
          for (const lain of pesertaLain) {
            await tx.konfirmasi.create({
              data: {
                noKonfirmasi,
                tanggalKonfirmasi: created.tanggalKonfirmasi,
                tanggalPelatihan: created.tanggalPelatihan,
                metode: created.metode,
                lokasiTraining: created.lokasiTraining,
                alamatLokasi: created.alamatLokasi,
                kotaTraining: created.kotaTraining,
                kepada: created.kepada,
                kodePelatihan: created.kodePelatihan,
                namaPeserta: lain.nama,
                jabatan: lain.jabatan ?? null,
                kontak: lain.noHp ?? lain.noTelp ?? null,
                filePath,
                ...(await resolveInstansi(lain.noIndukPerusahaan ?? lain.instansi)),
                noJadwal: lain.noJadwal,
                pesertaTrainingId: lain.id,
                dibuatOlehId: pegawaiId,
              },
            });
            await tx.pesertaTraining.update({
              where: { id: lain.id },
              data: { konfirmasiOleh: pegawaiId, konTgl: created.tanggalKonfirmasi, ...harga },
            });
          }

          // Daily tetap satu per surat.
          await catatDailyKonfirmasi(tx, created, peserta.jadwalTraining, pegawaiId);

          return created;
        });
        break;
      } catch (err) {
        const isDuplicateNoKonfirmasi =
          err.code === "P2002" && err.meta?.target?.includes("nomorUnik");
        if (!isDuplicateNoKonfirmasi || attempt === 4) throw err;
      }
    }

    res.status(201).json({
      message: "Konfirmasi berhasil dibuat.",
      data: formatKonfirmasiResponse(result),
    });
  } catch (error) {
    res
      .status(500)
      .json({ message: "Internal server error.", error: error.message });
  }
};

// ─────────────────────────────────────────────
// GET LIST KONFIRMASI
// ─────────────────────────────────────────────

const getListKonfirmasi = async (req, res) => {
  try {
    const {
      page = 1,
      limit = 10,
      search = "",
      noJadwal,
      pesertaTrainingId,
    } = req.query;

    const pageNum = parseInt(page);
    const limitNum = parseInt(limit);
    const skip = (pageNum - 1) * limitNum;

    const where = {
      ...(noJadwal ? { noJadwal } : {}),
      ...(pesertaTrainingId
        ? { pesertaTrainingId: parseInt(pesertaTrainingId) }
        : {}),
      ...(search
        ? {
            OR: [
              { noKonfirmasi: { contains: search, mode: "insensitive" } },
              { namaPeserta: { contains: search, mode: "insensitive" } },
              { kodePelatihan: { contains: search, mode: "insensitive" } },
              {
                instansi: {
                  company: { contains: search, mode: "insensitive" },
                },
              },
              { instansiNama: { contains: search, mode: "insensitive" } },
            ],
          }
        : {}),
    };

    const [total, data] = await Promise.all([
      prisma.konfirmasi.count({ where }),
      prisma.konfirmasi.findMany({
        where,
        skip,
        take: limitNum,
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        include: KONFIRMASI_INCLUDE,
      }),
    ]);

    res.status(200).json({
      data: data.map(formatKonfirmasiResponse),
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
// GET KONFIRMASI BY ID
// ─────────────────────────────────────────────

const getKonfirmasiById = async (req, res) => {
  try {
    const { id } = req.params;
    const parsedId = parseInt(id);
    if (!id || isNaN(parsedId)) {
      return res.status(400).json({ message: "ID tidak valid." });
    }

    const data = await prisma.konfirmasi.findUnique({
      where: { id: parsedId },
      include: KONFIRMASI_INCLUDE,
    });

    if (!data) {
      return res.status(404).json({ message: "Konfirmasi tidak ditemukan." });
    }

    res.status(200).json({ data: formatKonfirmasiResponse(data) });
  } catch (error) {
    res
      .status(500)
      .json({ message: "Internal server error.", error: error.message });
  }
};

// ─────────────────────────────────────────────
// UPDATE KONFIRMASI
// ─────────────────────────────────────────────

const updateKonfirmasi = async (req, res) => {
  try {
    const { id } = req.params;
    const parsedId = parseInt(id);
    if (!id || isNaN(parsedId)) {
      return res.status(400).json({ message: "ID tidak valid." });
    }

    const existing = await prisma.konfirmasi.findUnique({
      where: { id: parsedId },
    });
    if (!existing) {
      return res.status(404).json({ message: "Konfirmasi tidak ditemukan." });
    }

    const {
      metode,
      tanggalPelatihan,
      kepada,
      namaPeserta,
      jabatan,
      kontak,
      noIndukInstansi,
    } = req.body;

    // Penjagaan sama dengan createKonfirmasi: pemilik peserta, Admin,
    // Super Admin. Surat ini mengubah harga peserta juga.
    const pesertaKonf = await prisma.pesertaTraining.findUnique({
      where: { id: existing.pesertaTrainingId },
      select: { noJadwal: true, noIndukPerusahaan: true, accExecutive: true },
    });
    if (pesertaKonf && !(await izinPeserta(req.user, pesertaKonf)).bolehKonfirmasi) {
      return res.status(403).json({
        message:
          "Konfirmasi hanya dapat diubah oleh pemilik peserta, Admin, atau Super Admin.",
      });
    }

    let harga, lokasi;
    try { harga = bacaHarga(req.body); lokasi = bacaLokasi(req.body); } catch (e) { return res.status(400).json({ message: e.message }); }

    const resolvedInstansi =
      noIndukInstansi !== undefined
        ? await resolveInstansi(noIndukInstansi)
        : {};

    const filePath = req.file?.path ?? existing.filePath;

    // Surat bersama (peserta lain bernomor sama): metode, lokasi, tanggal,
    // kepada, berkas, dan harga ikut diubah untuk semuanya.
    const saudara = await prisma.konfirmasi.findMany({
      where: { noKonfirmasi: existing.noKonfirmasi, noJadwal: existing.noJadwal, id: { not: parsedId } },
      select: { id: true, pesertaTrainingId: true },
    });

    if (Object.keys(harga).length) {
      await prisma.pesertaTraining.updateMany({
        where: { id: { in: [existing.pesertaTrainingId, ...saudara.map((k) => k.pesertaTrainingId)] } },
        data: harga,
      });
    }

    if (saudara.length) {
      await prisma.konfirmasi.updateMany({
        where: { id: { in: saudara.map((k) => k.id) } },
        data: {
          metode: metode ?? existing.metode,
          ...lokasi,
          tanggalPelatihan: tanggalPelatihan ? new Date(tanggalPelatihan) : existing.tanggalPelatihan,
          kepada: kepada ?? existing.kepada,
          filePath,
        },
      });
    }

    const data = await prisma.konfirmasi.update({
      where: { id: parsedId },
      data: {
        metode: metode ?? existing.metode,
        ...lokasi,
        tanggalPelatihan: tanggalPelatihan
          ? new Date(tanggalPelatihan)
          : existing.tanggalPelatihan,
        kepada: kepada ?? existing.kepada,
        namaPeserta: namaPeserta ?? existing.namaPeserta,
        jabatan: jabatan ?? existing.jabatan,
        kontak: kontak ?? existing.kontak,
        filePath,
        ...resolvedInstansi,
      },
      include: KONFIRMASI_INCLUDE,
    });

    res.status(200).json({
      message: "Konfirmasi berhasil diupdate.",
      data: formatKonfirmasiResponse(data),
    });
  } catch (error) {
    res
      .status(500)
      .json({ message: "Internal server error.", error: error.message });
  }
};

// ─────────────────────────────────────────────
// DELETE KONFIRMASI
// ─────────────────────────────────────────────

const deleteKonfirmasi = async (req, res) => {
  try {
    const { id } = req.params;
    const parsedId = parseInt(id);
    if (!id || isNaN(parsedId)) {
      return res.status(400).json({ message: "ID tidak valid." });
    }

    const existing = await prisma.konfirmasi.findUnique({
      where: { id: parsedId },
    });
    if (!existing) {
      return res.status(404).json({ message: "Konfirmasi tidak ditemukan." });
    }

    await prisma.$transaction(async (tx) => {
      await tx.konfirmasi.delete({ where: { id: parsedId } });

      // Kalau yang dihapus adalah konfirmasi terakhir peserta ini,
      // sinkron ulang PesertaTraining.konfirmasiOleh/konTgl ke konfirmasi
      // tersisa yang paling baru (atau kosongkan kalau tidak ada lagi).
      const peserta = await tx.pesertaTraining.findUnique({
        where: { id: existing.pesertaTrainingId },
        select: { konfirmasiOleh: true, konTgl: true },
      });

      const isLastActiveKonfirmasi =
        peserta &&
        peserta.konfirmasiOleh === existing.dibuatOlehId &&
        peserta.konTgl?.getTime() === existing.tanggalKonfirmasi.getTime();

      if (isLastActiveKonfirmasi) {
        const latest = await tx.konfirmasi.findFirst({
          where: { pesertaTrainingId: existing.pesertaTrainingId },
          orderBy: { tanggalKonfirmasi: "desc" },
        });

        await tx.pesertaTraining.update({
          where: { id: existing.pesertaTrainingId },
          data: {
            konfirmasiOleh: latest?.dibuatOlehId ?? null,
            konTgl: latest?.tanggalKonfirmasi ?? null,
          },
        });
      }
    });

    res.status(200).json({ message: "Konfirmasi berhasil dihapus." });
  } catch (error) {
    res
      .status(500)
      .json({ message: "Internal server error.", error: error.message });
  }
};

module.exports = {
  createKonfirmasi,
  getListKonfirmasi,
  getKonfirmasiById,
  updateKonfirmasi,
  deleteKonfirmasi,
};
