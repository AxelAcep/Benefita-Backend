const { PrismaClient } = require("@prisma/client");

const prisma = new PrismaClient();

/**
 * CREATE HOTEL
 */
const createHotel = async (req, res) => {
  try {
    const {
      kodeHotel,
      namaHotel,
      alamat,
      kota,
      telepon,
      fax,
      pubRate,
      corRate,
    } = req.body;

    if (!kodeHotel || !namaHotel || !alamat || !kota || !telepon) {
      return res.status(400).json({
        message: "Field wajib belum lengkap",
      });
    }

    const existing = await prisma.hotel.findUnique({
      where: { kodeHotel },
    });

    if (existing) {
      return res.status(400).json({
        message: "Kode Hotel sudah digunakan",
      });
    }

    const hotel = await prisma.hotel.create({
      data: {
        kodeHotel,
        namaHotel,
        alamat,
        kota,
        telepon,
        fax: fax || null,
        pubRate: pubRate ? Number(pubRate) : null,
        corRate: corRate ? Number(corRate) : null,
      },
    });

    return res.status(201).json({
      message: "Hotel berhasil dibuat",
      data: hotel,
    });
  } catch (err) {
    return res.status(500).json({
      message: "Internal server error",
      error: err.message,
    });
  }
};

/**
 * GET ALL + PAGINATION + FILTER + SEARCH
 */
/**
 * Daftar kota yang benar-benar ada di tabel hotel, untuk mengisi dropdown
 * filter. Sebelumnya frontend mengambilnya dari file data dummy, jadi hotel
 * di kota yang tidak ada di file itu tidak pernah bisa difilter.
 */
const getHotelKotaList = async (req, res) => {
  try {
    const rows = await prisma.hotel.findMany({
      distinct: ["kota"],
      select: { kota: true },
      orderBy: { kota: "asc" },
    });

    const kota = rows.map((r) => r.kota).filter(Boolean);

    return res.json({ data: kota });
  } catch (err) {
    console.error("Gagal mengambil daftar kota hotel:", err);
    return res.status(500).json({ message: "Gagal mengambil daftar kota." });
  }
};

const getAllHotels = async (req, res) => {
  try {
    let { page = 1, limit = 10, kota, search } = req.query;

    page = Number(page);
    limit = Number(limit);

    const skip = (page - 1) * limit;

    const where = {
      AND: [
        kota ? { kota: { equals: kota, mode: "insensitive" } } : {},
        search
          ? {
              OR: [
                { kodeHotel: { contains: search, mode: "insensitive" } },
                { namaHotel: { contains: search, mode: "insensitive" } },
                { alamat: { contains: search, mode: "insensitive" } },
              ],
            }
          : {},
      ],
    };

    const [data, total] = await Promise.all([
      prisma.hotel.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          kodeHotel: true,
          namaHotel: true,
          alamat: true,
          kota: true,
          telepon: true,
          fax: true,
          pubRate: true,
          corRate: true,
        },
      }),
      prisma.hotel.count({ where }),
    ]);

    return res.json({
      data,
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    });
  } catch (err) {
    return res.status(500).json({
      message: "Internal server error",
      error: err.message,
    });
  }
};

/**
 * GET BY ID
 */
const getHotelById = async (req, res) => {
  try {
    const { id } = req.params;

    const hotel = await prisma.hotel.findUnique({
      where: { id },
    });

    if (!hotel) {
      return res.status(404).json({
        message: "Hotel tidak ditemukan",
      });
    }

    return res.json({ data: hotel });
  } catch (err) {
    return res.status(500).json({
      message: "Internal server error",
      error: err.message,
    });
  }
};

/**
 * UPDATE HOTEL
 */
const updateHotel = async (req, res) => {
  try {
    const { id } = req.params;

    const { namaHotel, alamat, kota, telepon, fax, pubRate, corRate } =
      req.body;

    const hotel = await prisma.hotel.update({
      where: { kodeHotel: id },
      data: {
        namaHotel,
        alamat,
        kota,
        telepon,
        fax,
        pubRate: pubRate ? Number(pubRate) : null,
        corRate: corRate ? Number(corRate) : null,
      },
    });

    return res.json({
      message: "Hotel berhasil diupdate",
      data: hotel,
    });
  } catch (err) {
    return res.status(500).json({
      message: "Internal server error",
      error: err.message,
    });
  }
};

/**
 * DELETE HOTEL
 *
 * :id di sini adalah kodeHotel, sama seperti updateHotel dan getHotelById.
 * Sebelumnya fungsi ini mencari dengan `where: { id }` (cuid), tidak sama
 * dengan route hotel lainnya — tapi tidak pernah ketahuan karena route
 * delete-nya memang belum pernah didaftarkan.
 */
const deleteHotel = async (req, res) => {
  try {
    const { id } = req.params;

    if (!id) {
      return res.status(400).json({ message: "Kode hotel tidak valid." });
    }

    const hotel = await prisma.hotel.findUnique({ where: { kodeHotel: id } });
    if (!hotel) {
      return res.status(404).json({ message: "Hotel tidak ditemukan." });
    }

    await prisma.hotel.delete({ where: { kodeHotel: id } });

    return res.json({ message: "Hotel berhasil dihapus." });
  } catch (err) {
    if (err.code === "P2003") {
      return res.status(409).json({
        message: "Hotel tidak bisa dihapus karena masih dipakai data lain.",
      });
    }
    console.error("Gagal menghapus hotel:", err);
    return res.status(500).json({ message: "Gagal menghapus data hotel." });
  }
};

const createTrainer = async (req, res) => {
  try {
    const {
      kode,
      nama,
      referensi,
      alamat,
      subjekKhusus,
      telp,
      keterangan,
      email,
      tugas,
      kantor,
      alamatKantor,
      noTelpKantor,
      statusAktif,
    } = req.body;

    const trainer = await prisma.trainer.create({
      data: {
        kode,
        nama,
        referensi,
        alamat,
        subjekKhusus,
        telp,
        keterangan,
        email,
        tugas: tugas ? new Date(tugas) : null,
        kantor,
        alamatKantor,
        noTelpKantor,
        statusAktif: statusAktif === undefined ? true : statusAktif === true || statusAktif === "true",
      },
    });

    return res.status(201).json({ success: true, data: trainer });
  } catch (error) {
    if (error.code === "P2002") {
      return res
        .status(400)
        .json({ success: false, message: "Kode sudah digunakan." });
    }
    return res.status(500).json({ success: false, message: error.message });
  }
};

// UPDATE
const updateTrainer = async (req, res) => {
  try {
    const { id } = req.params;
    const {
      kode,
      nama,
      referensi,
      alamat,
      subjekKhusus,
      telp,
      keterangan,
      email,
      tugas,
      kantor,
      alamatKantor,
      noTelpKantor,
      statusAktif,
    } = req.body;

    const trainer = await prisma.trainer.update({
      where: { id: Number(id) },
      data: {
        kode,
        nama,
        referensi,
        alamat,
        subjekKhusus,
        telp,
        keterangan,
        email,
        tugas: tugas ? new Date(tugas) : null,
        kantor,
        alamatKantor,
        noTelpKantor,
        statusAktif:
          statusAktif === undefined
            ? undefined
            : statusAktif === true || statusAktif === "true",
      },
    });

    return res.status(200).json({ success: true, data: trainer });
  } catch (error) {
    if (error.code === "P2025") {
      return res
        .status(404)
        .json({ success: false, message: "Trainer tidak ditemukan." });
    }
    return res.status(500).json({ success: false, message: error.message });
  }
};

// GET ONE
const getTrainerById = async (req, res) => {
  try {
    const { id } = req.params;

    const trainer = await prisma.trainer.findUnique({
      where: { id: Number(id) },
    });

    if (!trainer) {
      return res
        .status(404)
        .json({ success: false, message: "Trainer tidak ditemukan." });
    }

    return res.status(200).json({ success: true, data: trainer });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

// GET LIST WITH PAGINATION & SEARCH
const getTrainers = async (req, res) => {
  try {
    const { page = 1, limit = 10, search = "", status } = req.query;

    const pageNum = Math.max(1, Number(page));
    const limitNum = Math.max(1, Number(limit));
    const skip = (pageNum - 1) * limitNum;

    const whereClause = {
      ...(search
        ? {
            OR: [
              { kode: { contains: search, mode: "insensitive" } },
              { nama: { contains: search, mode: "insensitive" } },
              { telp: { contains: search, mode: "insensitive" } },
              { kantor: { contains: search, mode: "insensitive" } },
              { subjekKhusus: { contains: search, mode: "insensitive" } },
            ],
          }
        : {}),
      ...(status === "aktif"
        ? { statusAktif: true }
        : status === "nonaktif"
          ? { statusAktif: false }
          : {}),
    };

    const [total, trainers] = await prisma.$transaction([
      prisma.trainer.count({ where: whereClause }),
      prisma.trainer.findMany({
        where: whereClause,
        skip,
        take: limitNum,
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          kode: true,
          nama: true,
          telp: true,
          email: true,
          statusAktif: true,
          kantor: true,
          referensi: true,
          subjekKhusus: true,
          tugas: true,
        },
      }),
    ]);

    // Hitung jumlah hari dari tugas sampai sekarang
    const now = new Date();
    const data = trainers.map((t) => {
      let jumlahHari = null;
      if (t.tugas) {
        const diffMs = now - new Date(t.tugas);
        jumlahHari = Math.floor(diffMs / (1000 * 60 * 60 * 24));
      }
      return { ...t, jumlahHari };
    });

    return res.status(200).json({
      success: true,
      data,
      pagination: {
        total,
        page: pageNum,
        limit: limitNum,
        totalPages: Math.ceil(total / limitNum),
      },
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

// ─────────────────────────────────────────────
// HELPER: resolve perusahaan dari 1 input string
// ─────────────────────────────────────────────

const resolvePerusahaan = async (inputValue) => {
  if (!inputValue) {
    return { perusahaanId: null, namaPerusahaanManual: null };
  }

  const perusahaan = await prisma.tabPerusahaan.findUnique({
    where: { noInduk: inputValue },
    select: { noInduk: true },
  });

  if (perusahaan) {
    return { perusahaanId: perusahaan.noInduk, namaPerusahaanManual: null };
  }

  return { perusahaanId: null, namaPerusahaanManual: inputValue };
};

// ─────────────────────────────────────────────
// HELPER: bentuk response, cuma 1 field perusahaanId
// ─────────────────────────────────────────────

const formatPengajuanResponse = (pengajuan) => {
  const result = { ...pengajuan };
  result.perusahaanId =
    result.perusahaanId ?? result.namaPerusahaanManual ?? null;
  delete result.namaPerusahaanManual;
  delete result.perusahaan;
  return result;
};

// ─────────────────────────────────────────────
// CREATE
// ─────────────────────────────────────────────

const createPengajuanJudulTraining = async (req, res) => {
  try {
    const {
      judulTraining,
      jumlahHari,
      perusahaanId,
      namaKontak,
      kontak,
      jumlahPeserta,
    } = req.body;

    const updateOleh = req.user?.userId;

    if (!updateOleh) {
      return res.status(401).json({ message: "Unauthorized." });
    }

    const user = await prisma.user.findUnique({
      where: { id: updateOleh },
      select: { pegawaiId: true },
    });

    if (!user) {
      return res
        .status(401)
        .json({ success: false, message: "User tidak ditemukan." });
    }

    const resolved = await resolvePerusahaan(perusahaanId);

    const pengajuan = await prisma.pengajuanJudulTraining.create({
      data: {
        judulTraining,
        jumlahHari: Number(jumlahHari),
        namaKontak,
        kontak,
        jumlahPeserta: jumlahPeserta ? Number(jumlahPeserta) : null,
        ...resolved,
        inputOlehId: user.pegawaiId,
      },
      include: {
        perusahaan: { select: { noInduk: true, company: true } },
        inputOleh: { select: { id: true, nama: true } },
      },
    });

    return res
      .status(201)
      .json({ success: true, data: formatPengajuanResponse(pengajuan) });
  } catch (error) {
    if (error.code === "P2003") {
      return res
        .status(400)
        .json({ success: false, message: "Perusahaan tidak ditemukan." });
    }
    return res.status(500).json({ success: false, message: error.message });
  }
};

// ─────────────────────────────────────────────
// UPDATE
// ─────────────────────────────────────────────

const updatePengajuan = async (req, res) => {
  try {
    const { id } = req.params;
    const {
      judulTraining,
      jumlahHari,
      perusahaanId,
      namaKontak,
      kontak,
      jumlahPeserta,
      responMA,
    } = req.body;

    const resolved =
      perusahaanId !== undefined ? await resolvePerusahaan(perusahaanId) : {};

    const pengajuan = await prisma.pengajuanJudulTraining.update({
      where: { id },
      data: {
        judulTraining,
        jumlahHari: jumlahHari ? Number(jumlahHari) : undefined,
        namaKontak,
        kontak,
        jumlahPeserta: jumlahPeserta ? Number(jumlahPeserta) : undefined,
        responMA: responMA ?? "PENDING",
        ...resolved,
      },
      include: {
        perusahaan: { select: { noInduk: true, company: true } },
        inputOleh: { select: { id: true, nama: true } },
      },
    });

    return res
      .status(200)
      .json({ success: true, data: formatPengajuanResponse(pengajuan) });
  } catch (error) {
    if (error.code === "P2025") {
      return res
        .status(404)
        .json({ success: false, message: "Pengajuan tidak ditemukan." });
    }
    return res.status(500).json({ success: false, message: error.message });
  }
};

// ─────────────────────────────────────────────
// GET ONE
// ─────────────────────────────────────────────

const getPengajuanById = async (req, res) => {
  try {
    const { id } = req.params;

    const pengajuan = await prisma.pengajuanJudulTraining.findUnique({
      where: { id },
      include: {
        perusahaan: true,
        inputOleh: { select: { id: true, nama: true, jabatan: true } },
      },
    });

    if (!pengajuan) {
      return res
        .status(404)
        .json({ success: false, message: "Pengajuan tidak ditemukan." });
    }

    return res
      .status(200)
      .json({ success: true, data: formatPengajuanResponse(pengajuan) });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

// ─────────────────────────────────────────────
// GET LIST + PAGINATION + SEARCH
// ─────────────────────────────────────────────

const getPengajuan = async (req, res) => {
  try {
    const { page = 1, limit = 10, search = "" } = req.query;

    const pageNum = Math.max(1, Number(page));
    const limitNum = Math.max(1, Number(limit));
    const skip = (pageNum - 1) * limitNum;

    const whereClause = search
      ? {
          OR: [
            { judulTraining: { contains: search, mode: "insensitive" } },
            {
              perusahaan: {
                // sesuaikan field nama perusahaan di TabPerusahaan
                company: { contains: search, mode: "insensitive" },
              },
            },
            { namaPerusahaanManual: { contains: search, mode: "insensitive" } },
            {
              inputOleh: {
                nama: { contains: search, mode: "insensitive" },
              },
            },
          ],
        }
      : {};

    const [total, data] = await prisma.$transaction([
      prisma.pengajuanJudulTraining.count({ where: whereClause }),
      prisma.pengajuanJudulTraining.findMany({
        where: whereClause,
        skip,
        take: limitNum,
        orderBy: { tanggalPengajuan: "desc" },
        select: {
          id: true,
          judulTraining: true,
          jumlahHari: true,
          jumlahPeserta: true,
          namaKontak: true,
          kontak: true,
          responMA: true,
          tanggalPengajuan: true,
          namaPerusahaanManual: true,
          perusahaan: {
            select: { company: true },
          },
          inputOleh: {
            select: { id: true, nama: true },
          },
        },
      }),
    ]);

    // Cuma tampilkan nama perusahaan (dari relasi atau teks manual),
    // tanpa expose object relasi/namaPerusahaanManual mentah.
    const formatted = data.map(
      ({ perusahaan, namaPerusahaanManual, ...rest }) => ({
        ...rest,
        perusahaan: perusahaan?.company ?? namaPerusahaanManual ?? null,
      }),
    );

    return res.status(200).json({
      success: true,
      data: formatted,
      pagination: {
        total,
        page: pageNum,
        limit: limitNum,
        totalPages: Math.ceil(total / limitNum),
      },
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

const getListPerusahaan = async (req, res) => {
  try {
    const { search = "" } = req.query;

    const data = await prisma.tabPerusahaan.findMany({
      where: search
        ? {
            OR: [
              { company: { contains: search, mode: "insensitive" } },
              { noInduk: { contains: search, mode: "insensitive" } },
            ],
          }
        : {},
      select: {
        noInduk: true,
        company: true,
      },
      orderBy: { company: "asc" },
      take: 50, // batasi biar ga berat
    });

    return res.status(200).json({ success: true, data });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * REKAP EVALUASI PELATIHAN — ADMIN (PROTECTED)
 *
 * Ringkasan hasil evaluasi peserta untuk 1 jadwal training: total peserta vs
 * total yang sudah isi evaluasi, nilai per aspek, dan komentar peserta.
 * Respons baru digabung dengan evaluasi pelaksanaan dan trainer hasil migrasi.
 * Nilai yang kosong tidak masuk penyebut rata-rata. Respons baru diprioritaskan
 * jika peserta yang sama juga memiliki evaluasi pelaksanaan lama.
 */
const getRekapEvaluasi = async (req, res) => {
  try {
    const { noJadwal } = req.params;

    if (!noJadwal) {
      return res
        .status(400)
        .json({ success: false, message: "noJadwal wajib diisi." });
    }

    const jadwal = await prisma.jadwalTraining.findUnique({
      where: { noJadwal },
      select: {
        judulLengkap: true,
        tglMulai: true,
        tglSelesai: true,
      },
    });

    if (!jadwal) {
      return res
        .status(404)
        .json({ success: false, message: "Jadwal Training tidak ditemukan." });
    }

    const [totalPeserta, evaluasiBaru, pelaksanaanLama, trainerLama] =
      await Promise.all([
        prisma.pesertaTraining.count({ where: { noJadwal, status: "FIX" } }),
        prisma.evaluasiPelatihan.findMany({
          where: { pesertaTraining: { noJadwal } },
        }),
        prisma.evaluasiPelaksanaan.findMany({ where: { noJadwal } }),
        prisma.evaluasiTrainer.findMany({
          where: { noJadwal },
          include: { trainer: { select: { kode: true, nama: true } } },
          orderBy: [{ trainer: { nama: "asc" } }, { sumberId: "asc" }],
        }),
      ]);

    const pesertaBaru = new Set(evaluasiBaru.map((row) => row.pesertaTrainingId));
    const pelaksanaan = [
      ...evaluasiBaru,
      ...pelaksanaanLama.filter((row) => !pesertaBaru.has(row.pesertaTrainingId)),
    ];
    const rata = (rows, field) => {
      const values = rows.map((row) => row[field]).filter((value) => value != null);
      if (!values.length) return 0;
      return Math.round(values.reduce((sum, value) => sum + value, 0) / values.length * 10) / 10;
    };
    const komentar = (rows, field) =>
      [...new Set(rows.map((row) => row[field]?.trim()).filter(Boolean))];
    const responden = (row) => row.pesertaTrainingId != null
      ? `peserta-${row.pesertaTrainingId}` : `lama-${row.noIndukPesLama}`;
    const totalMengisi = new Set([...pelaksanaan, ...trainerLama].map(responden)).size;
    const rataRata = Object.fromEntries([
      "nilaiSistematikaMateri", "nilaiTampilanSlide", "nilaiAlokasiWaktu",
      "nilaiPenerapanMateri", "nilaiPeningkatanKompetensi", "nilaiTrainer",
    ].map((field) => [field, rata(pelaksanaan, field)]));

    const perTrainer = new Map();
    for (const row of trainerLama) {
      if (!perTrainer.has(row.trainerKode)) perTrainer.set(row.trainerKode, []);
      perTrainer.get(row.trainerKode).push(row);
    }
    const evaluasiTrainer = [...perTrainer.values()].map((rows) => ({
      kode: rows[0].trainer.kode,
      nama: rows[0].trainer.nama,
      totalMengisi: new Set(rows.map(responden)).size,
      rataRata: {
        nilaiPenjelasan: rata(rows, "nilaiPenjelasan"),
        nilaiPenguasaan: rata(rows, "nilaiPenguasaan"),
        nilaiSuasana: rata(rows, "nilaiSuasana"),
      },
      saran: komentar(rows, "saranTrainer"),
    }));
    const saranPelaksanaan = komentar(pelaksanaanLama, "saranPelaksanaan");
    const komentarManfaatPeserta = komentar(evaluasiBaru, "manfaatUntukPeserta");
    const komentarManfaatPerusahaan = komentar(evaluasiBaru, "manfaatUntukPerusahaan");

    return res.status(200).json({
      success: true,
      data: {
        jadwal: {
          judulLengkap: jadwal.judulLengkap,
          tglMulai: jadwal.tglMulai,
          tglSelesai: jadwal.tglSelesai,
        },
        totalPeserta,
        totalMengisi,
        rataRata,
        komentarManfaatPeserta,
        komentarManfaatPerusahaan,
        saranPelaksanaan,
        evaluasiTrainer,
      },
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

const createJudulTraining = async (req, res) => {
  try {
    const {
      kode,
      judulTraining,
      tipe,
      hari,
      biayaOffline,
      biayaOnline,
      batch,
    } = req.body;

    const existing = await prisma.judulTraining.findUnique({ where: { kode } });
    if (existing) {
      return res
        .status(400)
        .json({ message: "Kode training sudah digunakan." });
    }

    const brosur = req.file ? req.file.path : null;

    const data = await prisma.judulTraining.create({
      data: {
        kode,
        judulTraining,
        tipe,
        hari: parseInt(hari),
        biayaOffline: parseInt(biayaOffline),
        biayaOnline: parseInt(biayaOnline),
        batch: parseInt(batch),
        brosur,
      },
    });

    res.status(201).json({ message: "Judul Training berhasil dibuat.", data });
  } catch (error) {
    res
      .status(500)
      .json({ message: "Internal server error.", error: error.message });
  }
};

// GET ONE
const getJudulTrainingById = async (req, res) => {
  try {
    const { id } = req.params;

    const data = await prisma.judulTraining.findUnique({
      where: { id: parseInt(id) },
    });

    if (!data) {
      return res
        .status(404)
        .json({ message: "Judul Training tidak ditemukan." });
    }

    res.status(200).json({ data });
  } catch (error) {
    res
      .status(500)
      .json({ message: "Internal server error.", error: error.message });
  }
};

// EDIT
const updateJudulTraining = async (req, res) => {
  try {
    const { id } = req.params;
    const {
      kode,
      judulTraining,
      tipe,
      hari,
      biayaOffline,
      biayaOnline,
      batch,
    } = req.body;

    const existing = await prisma.judulTraining.findUnique({
      where: { id: parseInt(id) },
    });
    if (!existing) {
      return res
        .status(404)
        .json({ message: "Judul Training tidak ditemukan." });
    }

    // Cek kode duplikat jika kode diganti
    if (kode && kode !== existing.kode) {
      const kodeTaken = await prisma.judulTraining.findUnique({
        where: { kode },
      });
      if (kodeTaken) {
        return res
          .status(400)
          .json({ message: "Kode training sudah digunakan." });
      }
    }

    const brosur = req.file ? req.file.path : existing.brosur;

    const data = await prisma.judulTraining.update({
      where: { id: parseInt(id) },
      data: {
        kode: kode ?? existing.kode,
        judulTraining: judulTraining ?? existing.judulTraining,
        tipe: tipe ?? existing.tipe,
        hari: hari ? parseInt(hari) : existing.hari,
        biayaOffline: biayaOffline
          ? parseInt(biayaOffline)
          : existing.biayaOffline,
        biayaOnline: biayaOnline ? parseInt(biayaOnline) : existing.biayaOnline,
        batch: batch ? parseInt(batch) : existing.batch,
        brosur,
      },
    });

    res
      .status(200)
      .json({ message: "Judul Training berhasil diupdate.", data });
  } catch (error) {
    res
      .status(500)
      .json({ message: "Internal server error.", error: error.message });
  }
};

// GET PAGINATION
/**
 * Daftar tipe yang benar-benar dipakai di tabel judul_training, untuk
 * mengisi dropdown filter dan formulir. Sebelumnya frontend memaku dua
 * daftar berbeda: ["CSR","K3","HR","ENV"] di filter dan
 * ["ENV","CSR","TSM","EPM"] di modal, pada halaman yang sama.
 */
const getJudulTrainingTipeList = async (req, res) => {
  try {
    const rows = await prisma.judulTraining.findMany({
      distinct: ["tipe"],
      select: { tipe: true },
      orderBy: { tipe: "asc" },
    });

    const tipe = rows.map((r) => r.tipe).filter(Boolean);

    return res.json({ data: tipe });
  } catch (err) {
    console.error("Gagal mengambil daftar tipe judul training:", err);
    return res.status(500).json({ message: "Gagal mengambil daftar tipe." });
  }
};

const getJudulTraining = async (req, res) => {
  try {
    const { page = 1, limit = 10, search = "", tipe, kode } = req.query;

    const pageNum = parseInt(page);
    const limitNum = parseInt(limit);
    const skip = (pageNum - 1) * limitNum;

    const where = {
      AND: [
        // Filter
        ...(tipe ? [{ tipe: { equals: tipe, mode: "insensitive" } }] : []),
        ...(kode ? [{ kode: { equals: kode, mode: "insensitive" } }] : []),
        // Search
        ...(search
          ? [
              {
                OR: [
                  { judulTraining: { contains: search, mode: "insensitive" } },
                  { kode: { contains: search, mode: "insensitive" } },
                  { tipe: { contains: search, mode: "insensitive" } },
                ],
              },
            ]
          : []),
      ],
    };

    const [total, data] = await Promise.all([
      prisma.judulTraining.count({ where }),
      prisma.judulTraining.findMany({
        where,
        skip,
        take: limitNum,
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          kode: true,
          judulTraining: true,
          tipe: true,
          hari: true,
          biayaOnline: true,
          biayaOffline: true,
          batch: true,
          brosur: true,
        },
      }),
    ]);

    res.status(200).json({
      data,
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

/**
 * GET NEXT NO. JADWAL (auto-generate)
 *
 * noJadwal formatnya numerik (mis. "2017154"). Buat dapetin nomor
 * berikutnya, kita ambil 100 JadwalTraining TERBARU (order by id desc —
 * bukan scan MAX(noJadwal) ke seluruh tabel biar query-nya ringan), cari
 * nilai numerik tertinggi di antara 100 itu, terus +1.
 *
 * Catatan: ini pendekatan approksimasi (bukan MAX absolut se-tabel) —
 * cukup akurat selama insert noJadwal kurang lebih berurutan sama urutan
 * baris dibuat (kasus normal di aplikasi ini).
 */
const getNextNoJadwal = async (req, res) => {
  try {
    const recentJadwal = await prisma.jadwalTraining.findMany({
      take: 100,
      orderBy: { id: "desc" },
      select: { noJadwal: true },
    });

    const numericNoJadwal = recentJadwal
      .map((j) => parseInt(j.noJadwal, 10))
      .filter((n) => Number.isFinite(n));

    const maxNoJadwal =
      numericNoJadwal.length > 0 ? Math.max(...numericNoJadwal) : 0;
    const nextNoJadwal = String(maxNoJadwal + 1);

    return res.status(200).json({
      success: true,
      data: { noJadwal: nextNoJadwal },
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

const createJadwalTraining = async (req, res) => {
  try {
    const {
      noJadwal,
      kodePelatihan,
      tglMulai,
      tglSelesai,
      judulLengkap,
      judulPendek,
      metode,
      jenisTraining,
      kota,
      lokasiDetail,
      biaya,
      catatan,
      status,
      trainerKodes, // trainerKodes: string[]
    } = req.body;

    // di createJadwalTraining controller
    const updateOleh = req.user?.userId; // dari JWT middleware

    let parsedTrainerKodes = trainerKodes;
    if (!Array.isArray(parsedTrainerKodes)) {
      parsedTrainerKodes = parsedTrainerKodes ? [parsedTrainerKodes] : [];
    }

    if (!updateOleh) {
      return res.status(401).json({ message: "Unauthorized." });
    }

    const user = await prisma.user.findUnique({
      where: { id: updateOleh },
      select: { pegawaiId: true },
    });

    if (!user) {
      return res
        .status(401)
        .json({ success: false, message: "User tidak ditemukan." });
    }

    const existing = await prisma.jadwalTraining.findUnique({
      where: { noJadwal },
    });
    if (existing) {
      return res.status(400).json({ message: "No Jadwal sudah digunakan." });
    }

    const fileAgenda = req.file ? req.file.path : null;

    const data = await prisma.jadwalTraining.create({
      data: {
        noJadwal,
        kodePelatihan,
        tglMulai: tglMulai ? new Date(tglMulai) : null,
        tglSelesai: tglSelesai ? new Date(tglSelesai) : null,
        judulLengkap,
        judulPendek,
        metode,
        jenisTraining,
        kota,
        lokasiDetail,
        biaya: parseInt(biaya),
        catatan,
        status: status ?? "AKTIF",
        fileAgenda,
        updateOleh: user.pegawaiId,
        trainers: {
          create:
            parsedTrainerKodes?.map((kode) => ({ trainerKode: kode })) ?? [],
        },
      },
      include: {
        trainers: {
          include: { trainer: { select: { kode: true, nama: true } } },
        },
        pegawai: { select: { id: true, nama: true } },
        judulTraining: { select: { kode: true, judulTraining: true } },
      },
    });

    res.status(201).json({ message: "Jadwal Training berhasil dibuat.", data });
  } catch (error) {
    res
      .status(500)
      .json({ message: "Internal server error.", error: error.message });
  }
};

// ─────────────────────────────────────────────
// EDIT
// ─────────────────────────────────────────────

const updateJadwalTraining = async (req, res) => {
  try {
    const { noJadwal } = req.params; // ambil dari params URL

    const {
      kodePelatihan,
      tglMulai,
      tglSelesai,
      judulLengkap,
      judulPendek,
      metode,
      jenisTraining,
      kota,
      lokasiDetail,
      biaya,
      catatan,
      status,
      trainerKodes,
    } = req.body;

    let parsedTrainerKodes = trainerKodes;
    if (!Array.isArray(parsedTrainerKodes)) {
      parsedTrainerKodes = parsedTrainerKodes ? [parsedTrainerKodes] : [];
    }

    const updateOleh = req.user?.userId;

    if (!updateOleh) {
      return res.status(401).json({ message: "Unauthorized." });
    }

    const user = await prisma.user.findUnique({
      where: { id: updateOleh },
      select: { pegawaiId: true },
    });

    if (!user) {
      return res
        .status(401)
        .json({ success: false, message: "User tidak ditemukan." });
    }

    const existing = await prisma.jadwalTraining.findUnique({
      where: { noJadwal },
    });

    if (!existing) {
      return res
        .status(404)
        .json({ message: "Jadwal Training tidak ditemukan." });
    }

    const fileAgenda = req.file ? req.file.path : existing.fileAgenda;

    const updateData = await prisma.$transaction([
      prisma.trainerOnJadwal.deleteMany({
        where: { jadwalId: existing.id },
      }),
      prisma.jadwalTraining.update({
        where: { noJadwal },
        data: {
          kodePelatihan: kodePelatihan ?? existing.kodePelatihan,
          tglMulai: tglMulai ? new Date(tglMulai) : existing.tglMulai,
          tglSelesai: tglSelesai ? new Date(tglSelesai) : existing.tglSelesai,
          judulLengkap: judulLengkap ?? existing.judulLengkap,
          judulPendek: judulPendek ?? existing.judulPendek,
          metode: metode ?? existing.metode,
          jenisTraining: jenisTraining ?? existing.jenisTraining,
          kota: kota ?? existing.kota,
          lokasiDetail: lokasiDetail ?? existing.lokasiDetail,
          biaya: biaya ? parseInt(biaya) : existing.biaya,
          catatan: catatan ?? existing.catatan,
          status: status ?? existing.status,
          fileAgenda,
          updateOleh: user.pegawaiId ?? existing.updateOleh,
          trainers: {
            create:
              parsedTrainerKodes?.map((kode) => ({ trainerKode: kode })) ?? [],
          },
        },
        include: {
          trainers: {
            include: { trainer: { select: { kode: true, nama: true } } },
          },
          pegawai: { select: { id: true, nama: true } },
          judulTraining: { select: { kode: true, judulTraining: true } },
        },
      }),
    ]);

    res.status(200).json({
      message: "Jadwal Training berhasil diupdate.",
      data: updateData[1],
    });
  } catch (error) {
    res
      .status(500)
      .json({ message: "Internal server error.", error: error.message });
  }
};

// ─────────────────────────────────────────────
// GET PAGINATION
// ─────────────────────────────────────────────

/**
 * Nilai status, metode, dan jenis training yang benar-benar dipakai di
 * tabel jadwal_training, untuk mengisi dropdown filter dan formulir.
 *
 * Sebelumnya frontend memaku daftarnya sendiri dan salah: status
 * ditawarkan sebagai "TENTATIVE" dan "SELESAI", padahal yang tersimpan
 * "TENTATIF", "TERKONFIRMASI", dan "BATAL". Nilai bawaan saat menyimpan
 * bahkan "R - Rencana", yang tidak pernah ada di database.
 */
/**
 * Pecah satu entri riwayat akun jadi kode dan tanggalnya.
 *
 * Kolom acc, accCsr, accTsm, dan accEpm menyimpan riwayat dipisah titik
 * koma, entri terbaru di depan, contoh:
 *   "RW260204;MA180124;SL-91011"
 * Tiap entri berbentuk <dua huruf><yymmdd>. Yang ditampilkan di layar
 * adalah entri terbaru saja.
 *
 * Kode dikembalikan apa adanya; arti bisnisnya tidak ditafsirkan di sini.
 */
const entriAkunTerbaru = (riwayat) => {
  if (!riwayat || typeof riwayat !== "string") return null;

  const entri = riwayat.split(";")[0].trim();
  if (!entri) return null;

  const cocok = entri.match(/^([A-Za-z]{2})[-\s]*(\d{6})?/);
  if (!cocok) return { kode: entri, tanggal: null, mentah: entri };

  return { kode: cocok[1].toUpperCase(), tanggal: cocok[2] ?? null, mentah: entri };
};

/** "CSR-02;EM-05;ENG-01;" -> ["CSR-02","EM-05","ENG-01"] */
const pecahKodeTraining = (teks) =>
  !teks || typeof teks !== "string"
    ? []
    : teks
        .split(";")
        .map((k) => k.trim())
        .filter(Boolean);

/**
 * GET /api/training/customer
 *
 * Rekap kebutuhan training per perusahaan: jumlah peserta, pemegang akun
 * terbaru per bidang (ENV, CSR, TSM, EPM), lini bisnis, dan daftar kode
 * training yang dibutuhkan.
 *
 * Query: page, limit, search, kodeTraining, liniBisnisId.
 */
const getCustomerTraining = async (req, res) => {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 10));
    const { search, kodeTraining, liniBisnisId } = req.query;

    const where = {
      AND: [
        // Baris tanpa nama perusahaan tidak berguna di layar ini.
        { NOT: { company: null } },
        search
          ? {
              OR: [
                { company: { contains: search, mode: "insensitive" } },
                { noInduk: { contains: search, mode: "insensitive" } },
                { lineOfBusiness: { contains: search, mode: "insensitive" } },
              ],
            }
          : {},
        // Disaring di kolom butuhTraining, yang memang per perusahaan.
        // Titik koma ikut dicocokkan supaya "CSR-02" tidak ikut menjaring
        // "CSR-021"; tiap entri pada kolom itu selalu diakhiri titik koma.
        kodeTraining
          ? {
              butuhTraining: {
                contains: `${kodeTraining};`,
                mode: "insensitive",
              },
            }
          : {},
        liniBisnisId ? { liniBisnisId: Number(liniBisnisId) } : {},
      ],
    };

    const [rows, total] = await Promise.all([
      prisma.tabPerusahaan.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        orderBy: { company: "asc" },
        select: {
          noInduk: true,
          company: true,
          pesertaTot: true,
          pesertaInh: true,
          acc: true,
          accCsr: true,
          accTsm: true,
          accEpm: true,
          tglRecordEnv: true,
          tglRecordCsr: true,
          tglRecordTsm: true,
          tglRecordEpm: true,
          lineOfBusiness: true,
          butuhTraining: true,
          liniBisnis: { select: { id: true, nama: true } },
        },
      }),
      prisma.tabPerusahaan.count({ where }),
    ]);

    const data = rows.map((r) => ({
      noInduk: r.noInduk,
      perusahaan: r.company,
      totalPeserta: r.pesertaTot ?? 0,
      pesertaInhouse: r.pesertaInh ?? 0,
      akun: {
        env: entriAkunTerbaru(r.acc),
        csr: entriAkunTerbaru(r.accCsr),
        tsm: entriAkunTerbaru(r.accTsm),
        epm: entriAkunTerbaru(r.accEpm),
      },
      kontakTerakhir: {
        env: r.tglRecordEnv,
        csr: r.tglRecordCsr,
        tsm: r.tglRecordTsm,
        epm: r.tglRecordEpm,
      },
      lineOfBusiness: r.lineOfBusiness,
      liniBisnis: r.liniBisnis,
      kebutuhanTraining: pecahKodeTraining(r.butuhTraining),
    }));

    return res.json({
      data,
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    });
  } catch (err) {
    console.error("Gagal mengambil data customer training:", err);
    return res
      .status(500)
      .json({ message: "Gagal mengambil data customer training." });
  }
};

const getJadwalTrainingOpsi = async (req, res) => {
  try {
    const ambil = async (field) => {
      const rows = await prisma.jadwalTraining.findMany({
        distinct: [field],
        select: { [field]: true },
        orderBy: { [field]: "asc" },
      });
      return rows.map((r) => r[field]).filter(Boolean);
    };

    const [status, metode, jenisTraining] = await Promise.all([
      ambil("status"),
      ambil("metode"),
      ambil("jenisTraining"),
    ]);

    return res.json({ data: { status, metode, jenisTraining } });
  } catch (err) {
    console.error("Gagal mengambil opsi jadwal training:", err);
    return res.status(500).json({ message: "Gagal mengambil opsi jadwal." });
  }
};

const getJadwalTraining = async (req, res) => {
  try {
    const {
      page = 1,
      limit = 10,
      search = "",
      status,
      jenisTraining,
      metode,
    } = req.query;

    const pageNum = parseInt(page);
    const limitNum = parseInt(limit);
    const skip = (pageNum - 1) * limitNum;

    const where = {
      AND: [
        ...(status
          ? [{ status: { equals: status, mode: "insensitive" } }]
          : []),
        ...(jenisTraining
          ? [{ jenisTraining: { equals: jenisTraining, mode: "insensitive" } }]
          : []),
        ...(metode
          ? [{ metode: { equals: metode, mode: "insensitive" } }]
          : []),
        ...(search
          ? [
              {
                OR: [
                  { noJadwal: { contains: search, mode: "insensitive" } },
                  { judulLengkap: { contains: search, mode: "insensitive" } },
                  { judulPendek: { contains: search, mode: "insensitive" } },
                  { kota: { contains: search, mode: "insensitive" } },
                  { kodePelatihan: { contains: search, mode: "insensitive" } },
                ],
              },
            ]
          : []),
      ],
    };

    const [total, data] = await Promise.all([
      prisma.jadwalTraining.count({ where }),
      prisma.jadwalTraining.findMany({
        where,
        skip,
        take: limitNum,
        orderBy: { lastUpdate: "desc" },
        select: {
          id: true,
          noJadwal: true,
          tglMulai: true,
          kodePelatihan: true,
          jenisTraining: true,
          judulLengkap: true,
          biaya: true,
          lokasiDetail: true,
          status: true,
          catatan: true,
          lastUpdate: true,
          trainers: {
            select: {
              trainer: { select: { kode: true, nama: true } },
            },
          },
          pegawai: { select: { id: true, nama: true } },
        },
      }),
    ]);

    res.status(200).json({
      data,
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
// GET ONE
// ─────────────────────────────────────────────

const getJadwalTrainingById = async (req, res) => {
  try {
    const { id } = req.params;

    const data = await prisma.jadwalTraining.findUnique({
      where: { noJadwal: id },
      include: {
        trainers: {
          include: { trainer: { select: { kode: true, nama: true } } },
        },
        pegawai: { select: { id: true, nama: true } },
        judulTraining: { select: { kode: true, judulTraining: true } },
      },
    });

    if (!data) {
      return res
        .status(404)
        .json({ success: false, message: "Jadwal Training tidak ditemukan." });
    }

    res.status(200).json({ success: true, data });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: "Internal server error.",
      error: error.message,
    });
  }
};

// ─────────────────────────────────────────────
// DELETE
// ─────────────────────────────────────────────

const deleteJadwalTraining = async (req, res) => {
  try {
    const { noJadwal } = req.params;

    if (!noJadwal) {
      return res.status(400).json({ message: "noJadwal wajib diisi." });
    }

    const existing = await prisma.jadwalTraining.findUnique({
      where: { noJadwal },
    });

    if (!existing) {
      return res
        .status(404)
        .json({ message: "Jadwal Training tidak ditemukan." });
    }

    await prisma.$transaction([
      prisma.trainerOnJadwal.deleteMany({ where: { jadwalId: existing.id } }),
      prisma.jadwalTraining.delete({ where: { noJadwal } }),
    ]);

    res.status(200).json({ message: "Jadwal Training berhasil dihapus." });
  } catch (error) {
    res
      .status(500)
      .json({ message: "Internal server error.", error: error.message });
  }
};

// ─────────────────────────────────────────────
// ASSIGN TRAINER PER HARI
// Jadwal training punya rentang tglMulai–tglSelesai. Fitur ini "membongkar"
// rentang itu jadi per-hari, dan tiap hari bisa diisi lebih dari 1 trainer.
// ─────────────────────────────────────────────

// Kolom @db.Date dan tanggal dari form memakai YYYY-MM-DD tanpa konversi WIB.
const toDateOnly = (dateInput) => new Date(dateInput).toISOString().slice(0, 10);

// Tanggal mulai/selesai jadwal adalah timestamp dan mengikuti hari kalender WIB.
const toScheduleDate = (dateInput) =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(dateInput));

// yyyy-mm-dd → Date jam 00:00 UTC (biar konsisten sama kolom @db.Date)
const toUTCDate = (isoDateStr) => new Date(`${isoDateStr}T00:00:00.000Z`);

const buildDateRange = (startIso, endIso) => {
  const dates = [];
  let cur = toUTCDate(startIso);
  const end = toUTCDate(endIso);
  while (cur <= end) {
    dates.push(toDateOnly(cur));
    cur = new Date(cur.getTime() + 24 * 60 * 60 * 1000);
  }
  return dates;
};

// Gabungkan rentang tanggal jadwal dengan data trainer yang sudah diassign
const getJadwalHariMerged = async (jadwal) => {
  const dates = buildDateRange(
    toScheduleDate(jadwal.tglMulai),
    toScheduleDate(jadwal.tglSelesai),
  );

  const rows = await prisma.jadwalTrainingHari.findMany({
    where: { jadwalId: jadwal.id },
    include: {
      trainers: {
        include: { trainer: { select: { kode: true, nama: true } } },
      },
    },
  });

  const rowByDate = new Map(rows.map((row) => [toDateOnly(row.tanggal), row]));

  return dates.map((tanggal) => {
    const row = rowByDate.get(tanggal);
    return {
      tanggal,
      trainers: row ? row.trainers.map((t) => t.trainer) : [],
    };
  });
};

/**
 * GET assign trainer per hari untuk 1 jadwal training
 */
const getJadwalTrainingHari = async (req, res) => {
  try {
    const { noJadwal } = req.params;

    const jadwal = await prisma.jadwalTraining.findUnique({
      where: { noJadwal },
      select: {
        id: true,
        noJadwal: true,
        judulLengkap: true,
        tglMulai: true,
        tglSelesai: true,
      },
    });

    if (!jadwal) {
      return res
        .status(404)
        .json({ message: "Jadwal Training tidak ditemukan." });
    }

    if (!jadwal.tglMulai || !jadwal.tglSelesai) {
      return res.status(400).json({
        message: "Jadwal Training belum punya tanggal mulai/selesai.",
      });
    }

    const data = await getJadwalHariMerged(jadwal);

    res.status(200).json({
      jadwal: {
        noJadwal: jadwal.noJadwal,
        judulLengkap: jadwal.judulLengkap,
        tglMulai: jadwal.tglMulai,
        tglSelesai: jadwal.tglSelesai,
      },
      data,
    });
  } catch (error) {
    res
      .status(500)
      .json({ message: "Internal server error.", error: error.message });
  }
};

/**
 * UPDATE (assign/edit) trainer per hari untuk 1 jadwal training
 * Body: { hari: [{ tanggal: "2026-04-20", trainerKodes: ["WM-01","WM-02"] }, ...] }
 */
const updateJadwalTrainingHari = async (req, res) => {
  try {
    const { noJadwal } = req.params;
    const { hari } = req.body;

    if (!Array.isArray(hari) || hari.length === 0) {
      return res.status(400).json({
        message: "hari wajib diisi berupa array [{ tanggal, trainerKodes }].",
      });
    }

    const jadwal = await prisma.jadwalTraining.findUnique({
      where: { noJadwal },
      select: {
        id: true,
        noJadwal: true,
        judulLengkap: true,
        tglMulai: true,
        tglSelesai: true,
      },
    });

    if (!jadwal) {
      return res
        .status(404)
        .json({ message: "Jadwal Training tidak ditemukan." });
    }

    if (!jadwal.tglMulai || !jadwal.tglSelesai) {
      return res.status(400).json({
        message: "Jadwal Training belum punya tanggal mulai/selesai.",
      });
    }

    const rangeStart = toScheduleDate(jadwal.tglMulai);
    const rangeEnd = toScheduleDate(jadwal.tglSelesai);

    // Validasi tiap entry sebelum nulis apa pun
    const normalized = [];
    for (const item of hari) {
      const { tanggal, trainerKodes } = item ?? {};
      if (!tanggal) {
        return res
          .status(400)
          .json({ message: "Setiap item hari wajib punya tanggal." });
      }

      const tanggalIso = toDateOnly(tanggal);
      if (tanggalIso < rangeStart || tanggalIso > rangeEnd) {
        return res.status(400).json({
          message: `Tanggal ${tanggalIso} di luar rentang jadwal (${rangeStart} s/d ${rangeEnd}).`,
        });
      }

      let kodes = trainerKodes;
      if (!Array.isArray(kodes)) {
        kodes = kodes ? [kodes] : [];
      }

      normalized.push({ tanggalIso, trainerKodes: [...new Set(kodes)] });
    }

    try {
      await prisma.$transaction(async (tx) => {
        for (const item of normalized) {
          const hariRow = await tx.jadwalTrainingHari.upsert({
            where: {
              jadwalId_tanggal: {
                jadwalId: jadwal.id,
                tanggal: toUTCDate(item.tanggalIso),
              },
            },
            update: {},
            create: {
              jadwalId: jadwal.id,
              tanggal: toUTCDate(item.tanggalIso),
            },
          });

          await tx.trainerOnJadwalHari.deleteMany({
            where: { jadwalHariId: hariRow.id },
          });

          if (item.trainerKodes.length > 0) {
            await tx.trainerOnJadwalHari.createMany({
              data: item.trainerKodes.map((kode) => ({
                jadwalHariId: hariRow.id,
                trainerKode: kode,
              })),
              skipDuplicates: true,
            });
          }
        }
      });
    } catch (err) {
      if (err.code === "P2003") {
        return res
          .status(400)
          .json({ message: "Salah satu kode trainer tidak ditemukan." });
      }
      throw err;
    }

    const data = await getJadwalHariMerged(jadwal);

    res.status(200).json({
      message: "Assign trainer per hari berhasil disimpan.",
      jadwal: {
        noJadwal: jadwal.noJadwal,
        judulLengkap: jadwal.judulLengkap,
        tglMulai: jadwal.tglMulai,
        tglSelesai: jadwal.tglSelesai,
      },
      data,
    });
  } catch (error) {
    res
      .status(500)
      .json({ message: "Internal server error.", error: error.message });
  }
};

const getJudulTrainingOptions = async (req, res) => {
  try {
    const data = await prisma.judulTraining.findMany({
      orderBy: { kode: "asc" },
      select: {
        kode: true,
        judulTraining: true,
        tipe: true,
      },
    });
    res.status(200).json({ data });
  } catch (error) {
    res
      .status(500)
      .json({ message: "Internal server error.", error: error.message });
  }
};

const getTrainerOptions = async (req, res) => {
  try {
    // Default cuma yang aktif — dropdown assign trainer gak perlu nampilin
    // trainer yang udah nonaktif. Pakai ?includeInactive=true kalau butuh semua.
    const { includeInactive } = req.query;

    const data = await prisma.trainer.findMany({
      where: includeInactive === "true" ? {} : { statusAktif: true },
      orderBy: { kode: "asc" },
      select: {
        kode: true,
        nama: true,
      },
    });
    res.status(200).json({ data });
  } catch (error) {
    res
      .status(500)
      .json({ message: "Internal server error.", error: error.message });
  }
};

module.exports = {
  createHotel,
  getAllHotels,
  getHotelKotaList,
  getHotelById,
  updateHotel,
  deleteHotel,

  createTrainer,
  updateTrainer,
  getTrainerById,
  getTrainers,

  createPengajuanJudulTraining,
  updatePengajuan,
  getPengajuanById,
  getPengajuan,

  createJudulTraining,
  getJudulTrainingById,
  updateJudulTraining,
  getJudulTraining,
  getJudulTrainingTipeList,

  getListPerusahaan,
  getRekapEvaluasi,

  createJudulTraining,
  getJudulTrainingById,
  updateJudulTraining,
  getJudulTraining,

  createJadwalTraining,
  updateJadwalTraining,
  getJadwalTraining,
  getJadwalTrainingOpsi,
  getCustomerTraining,
  getJadwalTrainingById,
  deleteJadwalTraining,
  getNextNoJadwal,

  getJadwalTrainingHari,
  updateJadwalTrainingHari,

  getTrainerOptions,
  getJudulTrainingOptions,
};
