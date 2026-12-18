const { Prisma } = require("@prisma/client");
const { ambilIzin } = require("../middlewares/permission.middleware");
const prisma = require("../lib/prisma");
const { cabutAksesBasi, STATUS_AMBIL_LANGSUNG, KOLOM_RECORD, isiRecord, catatRecord, bidangDipegang } = require("../lib/hak-akses-basi");
const PRIORITAS_LETTERS = ["A", "B", "C", "D", "E"];

/**
 * HakAksesKaryawan menyimpan RIWAYAT, bukan hanya keadaan sekarang. Satu
 * baris = satu langkah alih tangan, urutan 0 yang paling baru. Baris
 * ber-status (MA/MU/AM/-) berarti bidang itu sedang tidak dipegang siapa
 * pun. Setiap kueri yang berarti "siapa yang memegang sekarang" wajib
 * menyaring urutan: 0. Lihat migration-script/hak-akses-migrate.js.
 */
/** Satu bidang hanya boleh dipegang satu orang pada satu waktu. */
const MAKS_PEMEGANG_PER_BIDANG = 1;
/** Satu pegawai maksimal sekian bidang di satu perusahaan, dihitung dari urutan 0. */
const MAKS_AKSES_PER_PEGAWAI = 2;
/** Status yang dipakai saat sebuah bidang dilepas dan belum ada penggantinya. */
const STATUS_KOSONG = "MA";

// Prioritas MA/NN hanya boleh diisi/diubah Super Admin dan Admin.
const BOLEH_UBAH_PRIORITAS_MA = ["SUPER_ADMIN", "ADMIN"];
const bolehUbahPrioritasMa = (req) => BOLEH_UBAH_PRIORITAS_MA.includes(req.user?.role);

const prioritasHuruf = (value) => {
  const huruf = value?.trim().charAt(0).toUpperCase();
  return PRIORITAS_LETTERS.includes(huruf) ? huruf : null;
};

/**
 * Controller to get a paginated and searchable list of TabPerusahaan
 * @param {Object} req - The request object
 * @param {Object} res - The response object
 */
const getTabPerusahaanList = async (req, res) => {
  try {
    const { page = 1, limit = 10, search = "", jenisInstansi } = req.query;

    const pageNumber = parseInt(page, 10);
    const pageSize = parseInt(limit, 10);
    const offset = (pageNumber - 1) * pageSize;

    const where = {
      ...(req.query.milikSaya === "1" && { hakAksesKaryawan: { some: { urutan: 0, pegawaiId: req.user?.pegawaiId ?? "__tanpa_pegawai__" } } }),
      jenisInstansi: jenisInstansi || "PERUSAHAAN",
      OR: [
        { company: { contains: search, mode: "insensitive" } },
        { alamat: { contains: search, mode: "insensitive" } },
        { telp: { contains: search, mode: "insensitive" } },
      ],
    };

    const [data, total] = await Promise.all([
      prisma.tabPerusahaan.findMany({
        where,
        select: {
          noInduk: true,
          company: true,
          alamat: true,
          telp: true,
          email: true,
          jenisInstansi: true,
        },
        skip: offset,
        take: pageSize,
        orderBy: {
          company: "asc",
        },
      }),

      prisma.tabPerusahaan.count({ where }),
    ]);

    const totalPages = Math.ceil(total / pageSize);

    res.status(200).json({
      success: true,
      data,
      pagination: {
        total,
        totalPages,
        currentPage: pageNumber,
        pageSize,
      },
    });
  } catch (error) {
    console.error("Error fetching TabPerusahaan list:", error);
    res.status(500).json({
      success: false,
      message: "An error occurred while fetching the data.",
    });
  }
};

const searchDatabaseSuggestions = async (req, res) => {
  const search = req.query.search;
  if (typeof search !== "string" || !search.trim() || search.trim().length > 100) {
    return res.status(400).json({ success: false, message: "Kata pencarian tidak valid." });
  }

  try {
    const term = search.trim();
    const data = await prisma.tabPerusahaan.findMany({
      where: {
        jenisInstansi: { in: ["PERUSAHAAN", "RUMAH_SAKIT", "PEMDA", "INSTANSI_DAERAH", "SEKOLAH"] },
        OR: [
          { company: { contains: term, mode: "insensitive" } },
          { instansi: { contains: term, mode: "insensitive" } },
          { noInduk: { contains: term, mode: "insensitive" } },
        ],
      },
      select: { noInduk: true, company: true, instansi: true, jenisInstansi: true },
      orderBy: { noInduk: "asc" },
      take: 15,
    });

    res.json({ success: true, data: data.map((item) => ({
      id: item.noInduk,
      nama: item.company || item.instansi || item.noInduk,
      jenisInstansi: item.jenisInstansi,
    })) });
  } catch (error) {
    console.error("Error searching database suggestions:", error);
    res.status(500).json({ success: false, message: "Gagal mencari database." });
  }
};

const createTabPerusahaan = async (req, res) => {
  try {
    const {
      noInduk,
      company,
      idSimpel,
      jenisInstansi = "PERUSAHAAN",

      // COMMON
      alamat,
      alamatWaktu,
      alamatFactory,
      alamatFactoryWaktu,

      telp,
      fax,
      email,

      ket,
      fasilitas,
      butuhTraining,
      prioritasMa,
      prioritasAe,
      group,

      // CLASSIFICATION
      kategoriCpn,
      lineOfBusiness,
      lineBisnisSub,
      permodalan,

      // CERTIFICATION
      iso9000,
      iso14000,
      ohsas18001smk3,

      // FINANCIAL
      nilaiSubBidangProper,
      batasEmas,
      batasHijau,
      infoKeu,
      bdoAction,
      vendor,

      // EXTRA
      cabangSite,
      pesaing,
      prosedurPelatihan,

      // PEMDA
      kotaKabupaten,
      provinsi,
      instansi,
      sekilasLh,
      rsud,
      indPengolahan,
      pertambangan,
      listrikGasAirBersih,
      hotelResto,
      angkutTrans,
      bangunan,
      pertanian,
      keuangan,
      laut,
      jasa,

      // INSTANSI DAERAH
      kode,
      tender1,
      tender2,
      tender3,
      pelatihanDiikuti,

      // SEKOLAH
      pemilik,
      yayasan,
      subKategori,
      cpSekolah,
      akreditasi,
    } = req.body;

    // ================= VALIDASI
    if (prioritasHuruf(prioritasMa) && !bolehUbahPrioritasMa(req)) {
      return res.status(403).json({ message: "Prioritas MA/NN hanya bisa diisi oleh Super Admin atau Admin." });
    }
    for (const field of ["prioritasMa", "prioritasAe"]) {
      const value = req.body[field];
      if (value != null && value !== "" &&
          (typeof value !== "string" || !PRIORITAS_LETTERS.includes(value.toUpperCase()))) {
        return res.status(400).json({ message: `${field} harus satu huruf A–E atau kosong.` });
      }
    }
    if (!noInduk) {
      return res.status(400).json({ message: "noInduk wajib diisi" });
    }

    const butuhCompany = ["PERUSAHAAN", "RUMAH_SAKIT", "SEKOLAH"];
    if (butuhCompany.includes(jenisInstansi) && !company) {
      return res.status(400).json({ message: "company wajib diisi" });
    }

    const butuhInstansi = ["PEMDA", "INSTANSI_DAERAH"];
    if (butuhInstansi.includes(jenisInstansi) && !instansi) {
      return res.status(400).json({ message: "instansi wajib diisi" });
    }

    const allowed = [
      "PERUSAHAAN",
      "RUMAH_SAKIT",
      "PEMDA",
      "INSTANSI_DAERAH",
      "SEKOLAH",
    ];

    if (!allowed.includes(jenisInstansi)) {
      return res.status(400).json({
        message: "jenisInstansi tidak valid",
      });
    }

    const exist = await prisma.tabPerusahaan.findUnique({
      where: { noInduk },
    });

    if (exist) {
      return res.status(409).json({
        message: "noInduk sudah ada",
      });
    }

    // ================= SYSTEM
    const now = new Date();
    const userId = req.user?.userId ?? "system";

    let userName = "system";
    let penulis = null;

    if (userId !== "system") {
      const u = await prisma.user.findUnique({
        where: { id: userId },
        select: { pegawai: { select: { nama: true, userData: true } } },
      });

      if (u?.pegawai?.nama) userName = u.pegawai.nama;
      penulis = u?.pegawai ?? null;
    }

    // ================= BUILD DATA (CLEAN + SAFE NULL)
    const data = {
      // CORE
      noInduk,
      company,
      idSimpel: idSimpel ?? null,
      jenisInstansi,

      // COMMON
      alamat: alamat ?? null,
      alamatWaktu: alamatWaktu ?? null,
      alamatFactory: alamatFactory ?? null,
      alamatFactoryWaktu: alamatFactoryWaktu ?? null,

      telp: telp ?? null,
      fax: fax ?? null,
      email: email ?? null,

      ket: ket ?? null,
      fasilitas: fasilitas ?? null,
      butuhTraining: butuhTraining ?? null,
      prioritasMa: prioritasHuruf(prioritasMa),
      prioritasAe: prioritasHuruf(prioritasAe),
      group: group ?? null,

      // CLASSIFICATION
      kategoriCpn: kategoriCpn ?? null,
      lineOfBusiness: lineOfBusiness ?? null,
      lineBisnisSub: lineBisnisSub ?? null,
      permodalan: permodalan ?? null,

      // CERTIFICATION
      iso9000: iso9000 ?? null,
      iso14000: iso14000 ?? null,
      ohsas18001smk3: ohsas18001smk3 ?? null,

      // FINANCIAL
      nilaiSubBidangProper: nilaiSubBidangProper ?? null,
      batasEmas: batasEmas ?? null,
      batasHijau: batasHijau ?? null,
      infoKeu: infoKeu ?? null,
      bdoAction: bdoAction ?? null,
      vendor: vendor ?? null,

      // EXTRA
      cabangSite: cabangSite ?? null,
      pesaing: pesaing ?? null,
      prosedurPelatihan: prosedurPelatihan ?? null,

      // PEMDA
      kotaKabupaten: kotaKabupaten ?? null,
      provinsi: provinsi ?? null,
      instansi: instansi ?? null,
      sekilasLh: sekilasLh ?? null,

      rsud: rsud ?? 0,
      indPengolahan: indPengolahan ?? 0,
      pertambangan: pertambangan ?? 0,
      listrikGasAirBersih: listrikGasAirBersih ?? 0,
      hotelResto: hotelResto ?? 0,
      angkutTrans: angkutTrans ?? 0,
      bangunan: bangunan ?? 0,
      pertanian: pertanian ?? 0,
      keuangan: keuangan ?? 0,
      laut: laut ?? 0,
      jasa: jasa ?? 0,

      // INSTANSI DAERAH
      kode: kode ?? null,
      tender1: tender1 ?? null,
      tender2: tender2 ?? null,
      tender3: tender3 ?? null,
      pelatihanDiikuti: pelatihanDiikuti ?? null,

      // SEKOLAH
      pemilik: pemilik ?? null,
      yayasan: yayasan ?? null,
      subKategori: subKategori ?? null,
      cpSekolah: cpSekolah ?? null,
      akreditasi: akreditasi ?? null,

      // SYSTEM
      inputter: userName,
      updatter: userName,
      dateInput: now,
      dateUpdate: now,
      // Input perusahaan me-reset hitungan Hari keempat bidang.
      ...Object.fromEntries(Object.values(KOLOM_RECORD).map((k) => [k, isiRecord(penulis ?? userName, now)])),
    };

    // ================= INSERT
    const result = await prisma.tabPerusahaan.create({
      data,
    });

    // ================= AUTO ACCESS INIT
    // Perusahaan baru: keempat bidang dibuat sebagai langkah riwayat pertama
    // yang berstatus kosong. urutan 0 menandai keadaan sekarang.
    await prisma.hakAksesKaryawan.createMany({
      data: ["ENV", "CSR", "TSM", "EPM"].map((jenisAkses) => ({
        perusahaanId: result.noInduk,
        jenisAkses,
        status: "MA",
        tanggalDibuat: now,
        urutan: 0,
      })),
    });

    return res.status(201).json({
      message: "success",
      data: result,
    });
  } catch (err) {
    console.error(err);
    return res.status(500).json({
      message: "server error",
    });
  }
};

const getOnePerusahaan = async (req, res) => {
  try {
    const { noInduk } = req.params;

    const data = await prisma.tabPerusahaan.findUnique({
      where: { noInduk },
      include: {
        sertifikasiBnsp: true,
      },
    });

    if (!data) {
      return res.status(404).json({ message: "not found" });
    }

    // ================= BASE (ALL TYPES)
    const response = {
      noInduk: data.noInduk,
      jenisInstansi: data.jenisInstansi,
      company: data.company,

      alamat: data.alamat,
      telp: data.telp,
      fax: data.fax,
      email: data.email,
      ket: data.ket,
      fasilitas: data.fasilitas,
      butuhTraining: data.butuhTraining,
      prioritasMa: prioritasHuruf(data.prioritasMa),
      prioritasAe: prioritasHuruf(data.prioritasAe),
      group: data.group,

      inputter: data.inputter,
      updatter: data.updatter,
      dateInput: data.dateInput,
      dateUpdate: data.dateUpdate,
    };

    // ================= PERUSAHAAN / RS
    if (["PERUSAHAAN", "RUMAH_SAKIT"].includes(data.jenisInstansi)) {
      Object.assign(response, {
        idSimpel: data.idSimpel,

        alamatWaktu: data.alamatWaktu,
        alamatFactory: data.alamatFactory,
        alamatFactoryWaktu: data.alamatFactoryWaktu,

        iso9000: data.iso9000,
        iso14000: data.iso14000,
        ohsas18001smk3: data.ohsas18001smk3,

        kategoriCpn: data.kategoriCpn,
        lineOfBusiness: data.lineOfBusiness,
        lineBisnisSub: data.lineBisnisSub,
        permodalan: data.permodalan,

        nilaiSubBidangProper: data.nilaiSubBidangProper,
        batasEmas: data.batasEmas,
        batasHijau: data.batasHijau,
        infoKeu: data.infoKeu,
        bdoAction: data.bdoAction,
        vendor: data.vendor,

        cabangSite: data.cabangSite,
        pesaing: data.pesaing,
        prosedurPelatihan: data.prosedurPelatihan,

        akreditasi: data.akreditasi,
      });
    }

    // ================= PEMDA
    if (data.jenisInstansi === "PEMDA") {
      Object.assign(response, {
        kode: data.kode,
        kotaKabupaten: data.kotaKabupaten,
        provinsi: data.provinsi,
        instansi: data.instansi,
        sekilasLh: data.sekilasLh,

        rsud: data.rsud,
        indPengolahan: data.indPengolahan,
        pertambangan: data.pertambangan,
        listrikGasAirBersih: data.listrikGasAirBersih,
        hotelResto: data.hotelResto,
        angkutTrans: data.angkutTrans,
        bangunan: data.bangunan,
        pertanian: data.pertanian,
        keuangan: data.keuangan,
        laut: data.laut,
        jasa: data.jasa,
      });
    }

    // ================= INSTANSI DAERAH
    if (data.jenisInstansi === "INSTANSI_DAERAH") {
      Object.assign(response, {
        kode: data.kode,
        kotaKabupaten: data.kotaKabupaten,
        provinsi: data.provinsi,
        instansi: data.instansi,

        tender1: data.tender1,
        tender2: data.tender2,
        tender3: data.tender3,

        pelatihanDiikuti: data.pelatihanDiikuti,
      });
    }

    // ================= SEKOLAH
    if (data.jenisInstansi === "SEKOLAH") {
      Object.assign(response, {
        instansi: data.company,
        kode: data.kode,
        kategoriCpn: data.kategoriCpn,
        lineOfBusiness: data.lineOfBusiness,
        lineBisnisSub: data.lineBisnisSub,
        permodalan: data.permodalan,

        pemilik: data.pemilik,
        yayasan: data.yayasan,
        subKategori: data.subKategori,
        cpSekolah: data.cpSekolah,
        akreditasi: data.akreditasi,
      });
    }

    // Riwayat PROPER dari tabel proper (data tahunan KLHK), terbaru dulu.
    // Dulu tidak dikirim sama sekali, dan kartu Sertifikasi di frontend
    // memaku daftarnya kosong — Proper tidak pernah tampil di detail
    // perusahaan mana pun (BUG-009).
    response.proper = await prisma.proper.findMany({
      where: { noIndukPerusahaan: data.noInduk },
      select: { id: true, tahun: true, peringkat: true },
      orderBy: { tahun: "desc" },
    });

    return res.json(response);
  } catch (err) {
    return res.status(500).json({ message: "server error" });
  }
};

// ─────────────────────────────────────────────
// UPDATE (EDIT)
// ─────────────────────────────────────────────

const updatePerusahaan = async (req, res) => {
  try {
    const { noInduk } = req.params;
    const body = { ...req.body };
    for (const field of ["prioritasMa", "prioritasAe"]) {
      const value = body[field];
      if (value != null && value !== "" &&
          (typeof value !== "string" || !PRIORITAS_LETTERS.includes(value.toUpperCase()))) {
        return res.status(400).json({ message: `${field} harus satu huruf A–E atau kosong.` });
      }
      if (value !== undefined) body[field] = prioritasHuruf(value);
    }

    // Nama perusahaan tidak boleh dikosongkan. Form edit instansi daerah,
    // pemda, dan sekolah dulu memuat nama dari kolom yang kosong lalu
    // mengirimnya sebagai company, sehingga menyimpan field lain apa pun
    // menghapus nama (BUG-006). Ditolak di sini supaya kesalahan serupa
    // dari jalur mana pun tidak bisa menghilangkan data.
    if (body.company !== undefined && String(body.company ?? "").trim() === "") {
      return res.status(400).json({ message: "Nama perusahaan/instansi tidak boleh kosong." });
    }

    const existing = await prisma.tabPerusahaan.findUnique({
      where: { noInduk },
    });

    if (!existing) {
      return res.status(404).json({
        message: `Data ${noInduk} tidak ditemukan.`,
      });
    }

    if (body.prioritasMa !== undefined &&
        (body.prioritasMa || null) !== prioritasHuruf(existing.prioritasMa) &&
        !bolehUbahPrioritasMa(req)) {
      return res.status(403).json({ message: "Prioritas MA/NN hanya bisa diubah oleh Super Admin atau Admin." });
    }

    const now = new Date();
    const userId = req.user?.userId ?? "system";

    let userName = "system";
    let penulis = null;

    if (userId !== "system") {
      const user = await prisma.user.findUnique({
        where: { id: userId },
        select: { pegawai: { select: { nama: true, userData: true } } },
      });

      if (user?.pegawai) userName = user.pegawai.nama;
      penulis = user?.pegawai ?? null;
    }

    const jenisInstansi = existing.jenisInstansi;

    const allowedFields = {
      COMMON: [
        "company",
        "alamat",
        "alamatWaktu",
        "alamatFactory",
        "alamatFactoryWaktu",
        "telp",
        "fax",
        "email",
        "ket",
        "fasilitas",
        "butuhTraining",
        "prioritasMa",
        "prioritasAe",
        "group",
      ],

      PERUSAHAAN: [
        "idSimpel",
        "iso9000",
        "iso14000",
        "ohsas18001smk3",
        "kategoriCpn",
        "lineOfBusiness",
        "lineBisnisSub",
        "permodalan",
        "nilaiSubBidangProper",
        "batasEmas",
        "batasHijau",
        "infoKeu",
        "bdoAction",
        "vendor",
        "cabangSite",
        "pesaing",
        "prosedurPelatihan",
        "akreditasi",
      ],

      RUMAH_SAKIT: [
        "idSimpel",
        "iso9000",
        "iso14000",
        "ohsas18001smk3",
        "kategoriCpn",
        "lineOfBusiness",
        "lineBisnisSub",
        "permodalan",
        "nilaiSubBidangProper",
        "batasEmas",
        "batasHijau",
        "infoKeu",
        "bdoAction",
        "vendor",
        "cabangSite",
        "pesaing",
        "prosedurPelatihan",
        "akreditasi",
      ],

      PEMDA: [
        "kode",
        "kotaKabupaten",
        "provinsi",
        "instansi",
        "sekilasLh",
        "rsud",
        "indPengolahan",
        "pertambangan",
        "listrikGasAirBersih",
        "hotelResto",
        "angkutTrans",
        "bangunan",
        "pertanian",
        "keuangan",
        "laut",
        "jasa",
      ],

      INSTANSI_DAERAH: [
        "kode",
        "kotaKabupaten",
        "provinsi",
        "instansi",
        "tender1",
        "tender2",
        "tender3",
        "pelatihanDiikuti",
      ],

      SEKOLAH: [
        "kategoriCpn",
        "lineOfBusiness",
        "lineBisnisSub",
        "permodalan",
        "pemilik",
        "yayasan",
        "subKategori",
        "cpSekolah",
        "akreditasi",
      ],
    };

    const validFields = new Set([
      ...allowedFields.COMMON,
      ...(allowedFields[jenisInstansi] || []),
    ]);

    const ignoredFields = ["updatter", "dateUpdate", "dateInput", "inputter"];

    const filteredData = {};
    const logs = [];

    for (const key in body) {
      if (ignoredFields.includes(key)) continue;
      if (!validFields.has(key)) continue;

      filteredData[key] = body[key];

      if (body[key] !== undefined && body[key] !== existing[key]) {
        logs.push({
          perusahaanId: noInduk,
          field: key.toUpperCase(),
          dataLama: existing[key] ?? "KOSONG",
          dataBaru: body[key] ?? "KOSONG",
          diubahOleh: userName,
          tanggal: now,
        });
      }
    }

    const result = await prisma.$transaction(async (tx) => {
      const updated = await tx.tabPerusahaan.update({
        where: { noInduk },
        data: {
          ...filteredData,
          updatter: userName,
          dateUpdate: now,
        },
      });

      if (logs.length > 0) {
        await tx.logPerubahanPerusahaan.createMany({
          data: logs,
        });
        // Mengubah data me-reset hitungan Hari bidang yang dipegang pengubahnya.
        await catatRecord(tx, noInduk, await bidangDipegang(tx, noInduk, req.user?.pegawaiId), penulis ?? userName, now);
      }

      return updated;
    });

    return res.status(200).json({
      message: "Data berhasil diupdate",
      data: { ...result, prioritasMa: prioritasHuruf(result.prioritasMa), prioritasAe: prioritasHuruf(result.prioritasAe) },
    });
  } catch (err) {
    console.error("[updatePerusahaan]", err);
    return res.status(500).json({
      message: "server error",
    });
  }
};

const getContactPersonList = async (req, res) => {
  try {
    const { noInduk } = req.params;
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 10;
    const search = req.query.search || "";
    const skip = (page - 1) * limit;

    const where = {
      kodePerusahaan: noInduk,
      ...(search && {
        OR: [
          { nama: { contains: search } },
          { jabatan: { contains: search } },
          { email: { contains: search } },
          { hp: { contains: search } },
        ],
      }),
    };

    const [data, total] = await Promise.all([
      prisma.contactPersonPerusahaan.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: "desc" },
      }),
      prisma.contactPersonPerusahaan.count({ where }),
    ]);

    return res.status(200).json({
      message: "Data contact person berhasil diambil.",
      data,
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    });
  } catch (err) {
    console.error("[getContactPersonList error]", err);
    return res.status(500).json({ message: "Terjadi kesalahan server." });
  }
};

const createContactPerson = async (req, res) => {
  try {
    const { noInduk } = req.params;
    const {
      nama,
      teknisTertinggi,
      jabatan,
      hp,
      email,
      posisi,
      keuangan,
      minta,
      ket,
    } = req.body;

    // Validasi minimal
    if (!nama || !nama.trim()) {
      return res.status(400).json({ message: "Field 'nama' wajib diisi." });
    }

    // Cek perusahaan ada
    const perusahaan = await prisma.tabPerusahaan.findUnique({
      where: { noInduk },
    });

    if (!perusahaan) {
      return res.status(404).json({
        message: `Perusahaan dengan kode ${noInduk} tidak ditemukan.`,
      });
    }

    const result = await prisma.contactPersonPerusahaan.create({
      data: {
        kodePerusahaan: noInduk,
        nama: nama.trim(),
        teknisTertinggi: Boolean(teknisTertinggi),
        jabatan: jabatan || null,
        hp: hp || null,
        email: email || null,
        posisi: posisi || null,
        keuangan: keuangan || null,
        minta: minta || null,
        ket: ket || null,
      },
    });

    return res.status(201).json({
      message: "Contact person berhasil ditambahkan.",
      data: result,
    });
  } catch (err) {
    console.error("[createContactPerson error]", err);
    return res.status(500).json({ message: "Terjadi kesalahan server." });
  }
};

const updateContactPerson = async (req, res) => {
  try {
    const { noInduk, kode } = req.params;
    const body = req.body;

    // 1. Cek contact person ada & milik perusahaan ini
    const existing = await prisma.contactPersonPerusahaan.findUnique({
      where: { kode },
    });

    if (!existing) {
      return res
        .status(404)
        .json({ message: "Contact person tidak ditemukan." });
    }

    if (existing.kodePerusahaan !== noInduk) {
      return res
        .status(403)
        .json({ message: "Contact person bukan milik perusahaan ini." });
    }

    // 2. Cari nama user yang merubah (Logic yang sama dengan updatePerusahaan)
    const userId = req.user?.userId ?? "system";
    let userName = "system";
    if (userId !== "system") {
      const userWithPegawai = await prisma.user.findUnique({
        where: { id: userId },
        select: { pegawai: { select: { nama: true } } },
      });
      if (userWithPegawai?.pegawai) userName = userWithPegawai.pegawai.nama;
    }

    // 3. Jalankan Transaksi
    const result = await prisma.$transaction(async (tx) => {
      const logs = [];
      const ignoredFields = [
        "updatedAt",
        "createdAt",
        "kode",
        "kodePerusahaan",
      ];

      // Bandingkan perubahan
      for (const key in body) {
        if (
          body[key] !== undefined &&
          !ignoredFields.includes(key) &&
          body[key] !== existing[key]
        ) {
          logs.push({
            perusahaanId: noInduk, // Tetap arahkan ke noInduk perusahaan
            field: `CP_${existing.nama}_${key.toUpperCase()}`, // Field name lebih deskriptif
            dataLama: existing[key] !== null ? String(existing[key]) : "KOSONG",
            dataBaru: body[key] !== null ? String(body[key]) : "KOSONG",
            diubahOleh: userName,
          });
        }
      }

      // Update Contact Person
      const updatedCP = await tx.contactPersonPerusahaan.update({
        where: { kode },
        data: {
          ...(body.nama !== undefined && { nama: body.nama.trim() }),
          ...(body.teknisTertinggi !== undefined && {
            teknisTertinggi: Boolean(body.teknisTertinggi),
          }),
          ...(body.jabatan !== undefined && { jabatan: body.jabatan || null }),
          ...(body.hp !== undefined && { hp: body.hp || null }),
          ...(body.email !== undefined && { email: body.email || null }),
          ...(body.posisi !== undefined && { posisi: body.posisi || null }),
          ...(body.keuangan !== undefined && {
            keuangan: body.keuangan || null,
          }),
          ...(body.minta !== undefined && { minta: body.minta || null }),
          ...(body.ket !== undefined && { ket: body.ket || null }),
        },
      });

      // Simpan Logs
      if (logs.length > 0) {
        await tx.logPerubahanPerusahaan.createMany({ data: logs });
      }

      return updatedCP;
    });

    return res.status(200).json({
      message: "Contact person berhasil diperbarui.",
      data: result,
    });
  } catch (err) {
    console.error("[updateContactPerson error]", err);
    return res.status(500).json({ message: "Terjadi kesalahan server." });
  }
};

const deleteContactPerson = async (req, res) => {
  try {
    const { noInduk, kode } = req.params;

    // Cek contact person ada & milik perusahaan ini
    const existing = await prisma.contactPersonPerusahaan.findUnique({
      where: { kode },
    });

    if (!existing) {
      return res.status(404).json({
        message: "Contact person tidak ditemukan.",
      });
    }

    if (existing.kodePerusahaan !== noInduk) {
      return res.status(403).json({
        message: "Contact person bukan milik perusahaan ini.",
      });
    }

    await prisma.contactPersonPerusahaan.delete({
      where: { kode },
    });

    return res.status(200).json({
      message: "Contact person berhasil dihapus.",
    });
  } catch (err) {
    console.error("[deleteContactPerson error]", err);
    return res.status(500).json({ message: "Terjadi kesalahan server." });
  }
};

const getOneContactPerson = async (req, res) => {
  try {
    const { noInduk, kode } = req.params;

    const contactPerson = await prisma.contactPersonPerusahaan.findUnique({
      where: { kode },
    });

    if (!contactPerson) {
      return res.status(404).json({
        message: "Contact person tidak ditemukan.",
      });
    }

    if (contactPerson.kodePerusahaan !== noInduk) {
      return res.status(403).json({
        message: "Contact person bukan milik perusahaan ini.",
      });
    }

    return res.status(200).json({
      message: "Data contact person berhasil diambil.",
      data: contactPerson,
    });
  } catch (err) {
    console.error("[getOneContactPerson error]", err);
    return res.status(500).json({ message: "Terjadi kesalahan server." });
  }
};

const getHakAksesPerusahaan = async (req, res) => {
  try {
    const { perusahaanId } = req.params;

    // ── Validasi input ──
    if (!perusahaanId) {
      return res.status(400).json({
        message: "ID perusahaan wajib diisi.",
      });
    }

    // ── Ambil data perusahaan ──
    const perusahaan = await prisma.tabPerusahaan.findUnique({
      where: { noInduk: perusahaanId },
      select: {
        noInduk: true, // Kode perusahaan
        company: true, // Nama perusahaan
        idSimpel: true, // ID Simpel
        inputter: true, // Inputter (userId)
      },
    });

    if (!perusahaan) {
      return res.status(404).json({
        message: `Perusahaan dengan ID ${perusahaanId} tidak ditemukan.`,
      });
    }

    // ── Ambil nama inputter dari tabel Pegawai (relasi ke User) ──
    let inputterName = "Unknown";
    if (perusahaan.inputter) {
      const inputter = await prisma.user.findUnique({
        where: { id: perusahaan.inputter },
        select: {
          pegawai: {
            select: {
              nama: true,
            },
          },
        },
      });

      if (inputter?.pegawai?.nama) {
        inputterName = inputter.pegawai.nama;
      }
    }

    // ── Ambil data hak akses perusahaan ──
    // Riwayat penuh, terbaru lebih dulu. Satu bidang hanya boleh dipegang
    // satu orang pada satu waktu; pemegang sekarang adalah baris urutan 0.
    // Baris ber-status (MA/MU/AM/-) berarti bidangnya sedang tidak dipegang
    // siapa pun sejak tanggal itu. Lihat migration-script/hak-akses-migrate.js.
    // Bidang yang pemegangnya sudah 190 hari tanpa daily dicabut lebih dulu,
    // supaya yang tampil memang keadaan sekarang. Kegagalan di sini tidak
    // boleh menjatuhkan halaman: pembacaan tetap diteruskan.
    try {
      await cabutAksesBasi(perusahaanId);
    } catch (err) {
      console.error("[cabutAksesBasi]", err.message);
    }

    const akses = await prisma.hakAksesKaryawan.findMany({
      where: { perusahaanId },
      select: {
        jenisAkses: true,
        status: true,
        urutan: true,
        // Tanggal mulai. Kosong berarti tidak diketahui: token riwayat
        // tertua di TabPerusahaan sering tidak membawa tanggal.
        tanggalDibuat: true,
        // Kode pemegang lama yang pegawainya sudah tidak ada di sistem.
        kodePegawai: true,
        pegawai: {
          select: {
            id: true,
            nama: true,
            jabatan: true,
            kode: true,
            prefix: true,
          },
        },
      },
      orderBy: [{ jenisAkses: "asc" }, { urutan: "asc" }],
    });

    // Permohonan yang masih menunggu keputusan milik akun yang login.
    // Dipakai halaman detail untuk menyembunyikan bidang yang sudah diajukan
    // dan menampilkan apa yang sedang ditunggu.
    const permohonanSaya = req.user?.pegawaiId
      ? await prisma.permohonanHakAkses.findMany({
          where: { perusahaanId, pegawaiId: req.user.pegawaiId, terima: null },
          select: { id: true, jenisAkses: true, tanggal: true },
          orderBy: { tanggal: "desc" },
        })
      : [];

    // ── Format response ──
    const response = {
      perusahaanId: perusahaan.noInduk,
      company: perusahaan.company,
      idSimpel: perusahaan.idSimpel,
      inputter: {
        userId: perusahaan.inputter,
        name: inputterName,
      },
      akses: akses.map((item) => ({
        jenisAkses: item.jenisAkses,
        status: item.status,
        urutan: item.urutan,
        // true untuk langkah riwayat yang masih berlaku, yaitu yang terbaru.
        sekarang: item.urutan === 0,
        tanggalDibuat: item.tanggalDibuat,
        kodePegawai: item.kodePegawai,
        pegawai: item.pegawai,
      })),
      // Jenis akses yang dipegang akun yang login SAAT INI, untuk tombol
      // Lepas Hak Akses. Langkah riwayat lama tidak dihitung.
      aksesSaya: [...new Set(akses
        .filter((item) => item.urutan === 0 && item.status === null && req.user?.pegawaiId && item.pegawai?.id === req.user.pegawaiId)
        .map((item) => item.jenisAkses))],
      permohonanSaya,
    };

    return res.status(200).json(response);
  } catch (err) {
    console.error("[getHakAksesPerusahaan error]", err);
    return res.status(500).json({
      message: "Terjadi kesalahan server.",
    });
  }
};

const editHakAksesPerusahaan = async (req, res) => {
  try {
    const { perusahaanId, akses } = req.body;

    // ── 1. Validasi Input Awal ──
    if (!perusahaanId || !akses || !Array.isArray(akses)) {
      return res
        .status(400)
        .json({ message: "perusahaanId dan akses (array) wajib diisi." });
    }

    const validJenisAkses = ["ENV", "CSR", "TSM", "EPM"];

    // ── 2. Cek Perusahaan & User yang Mengubah ──
    const perusahaan = await prisma.tabPerusahaan.findUnique({
      where: { noInduk: perusahaanId },
      select: { noInduk: true, company: true },
    });

    if (!perusahaan) {
      return res.status(404).json({
        message: `Perusahaan dengan ID ${perusahaanId} tidak ditemukan.`,
      });
    }

    const userName = await getEditorName(req); // Pakai helper yang kita bikin tadi

    // ── 3. Jalankan Transaksi ──
    await prisma.$transaction(async (tx) => {
      for (const item of akses) {
        const { jenisAkses, pegawaiIds, status } = item;

        // Validasi Item
        if (!jenisAkses || !Array.isArray(pegawaiIds)) {
          throw new Error("Format item akses tidak valid.");
        }
        if (!validJenisAkses.includes(jenisAkses)) {
          throw new Error(`Jenis akses tidak valid: ${jenisAkses}`);
        }

        // A. Satu bidang hanya boleh dipegang SATU orang pada satu waktu.
        // pegawaiIds tetap array demi kompatibilitas bentuk request lama.
        if (pegawaiIds.length > MAKS_PEMEGANG_PER_BIDANG) {
          throw new Error(
            `Jenis akses ${jenisAkses} hanya boleh dipegang ${MAKS_PEMEGANG_PER_BIDANG} pegawai.`,
          );
        }
        const pegawaiBaru = pegawaiIds[0] ?? null;

        // B. Satu pegawai maksimal 2 jenis akses di perusahaan ini. Yang
        // dihitung hanya yang dipegang SEKARANG (urutan 0), bukan riwayat.
        if (pegawaiBaru) {
          const aksesSekarang = await tx.hakAksesKaryawan.findMany({
            where: { perusahaanId, pegawaiId: pegawaiBaru, urutan: 0 },
            select: { jenisAkses: true },
          });
          const sudahDiBidangIni = aksesSekarang.some((a) => a.jenisAkses === jenisAkses);
          if (aksesSekarang.length >= MAKS_AKSES_PER_PEGAWAI && !sudahDiBidangIni) {
            throw new Error(
              `Pegawai dengan ID ${pegawaiBaru} sudah memiliki ${MAKS_AKSES_PER_PEGAWAI} jenis akses di perusahaan ini.`,
            );
          }
        }

        // C. Keadaan sekarang, untuk dibandingkan dan dicatat.
        const sekarang = await tx.hakAksesKaryawan.findFirst({
          where: { perusahaanId, jenisAkses, urutan: 0 },
          include: { pegawai: { select: { nama: true } } },
        });
        const namaLama = sekarang?.pegawai?.nama ?? sekarang?.kodePegawai ?? "KOSONG";

        const pegawaiBaruRow = pegawaiBaru
          ? await tx.pegawai.findUnique({ where: { id: pegawaiBaru }, select: { nama: true, userData: true } })
          : null;
        const namaBaru = pegawaiBaruRow?.nama ?? "KOSONG";

        // Pemegangnya tidak berubah: jangan menambah langkah riwayat palsu.
        if (namaLama === namaBaru && (sekarang?.pegawaiId ?? null) === pegawaiBaru) continue;

        await tx.logPerubahanPerusahaan.create({
          data: {
            perusahaanId,
            field: `AKSES_${jenisAkses}`,
            dataLama: namaLama,
            dataBaru: namaBaru,
            diubahOleh: userName,
          },
        });

        // D. Riwayat tidak ditimpa. Langkah lama digeser mundur satu, lalu
        // keadaan baru dipasang di urutan 0. Melepas akses (pegawaiIds
        // kosong) juga sebuah langkah: barisnya berstatus kosong.
        await tx.hakAksesKaryawan.updateMany({
          where: { perusahaanId, jenisAkses },
          data: { urutan: { increment: 1 } },
        });
        await tx.hakAksesKaryawan.create({
          data: {
            perusahaanId,
            jenisAkses,
            pegawaiId: pegawaiBaru,
            status: pegawaiBaru ? null : (status ?? STATUS_KOSONG),
            tanggalDibuat: new Date(),
            urutan: 0,
          },
        });
        // Pemegang baru: hitungan Hari bidang ini mulai dari 0.
        if (pegawaiBaru) await catatRecord(tx, perusahaanId, [jenisAkses], pegawaiBaruRow);
      }
    });

    // ── 4. Ambil Data Terbaru untuk Response ──
    const updatedAkses = await prisma.hakAksesKaryawan.findMany({
      where: { perusahaanId, urutan: 0 },
      include: { pegawai: { select: { id: true, nama: true, jabatan: true } } },
    });

    const formattedAkses = validJenisAkses.map((jenis) => {
      const filtered = updatedAkses.filter((a) => a.jenisAkses === jenis);
      return {
        jenisAkses: jenis,
        status: filtered.length > 0 ? filtered[0].status : null,
        pegawai: filtered.map((f) => f.pegawai).filter(Boolean),
      };
    });

    return res.status(200).json({
      perusahaanId: perusahaan.noInduk,
      company: perusahaan.company,
      akses: formattedAkses,
    });
  } catch (err) {
    console.error("[editHakAksesPerusahaan error]", err);
    const errorMessage = err.message || "Terjadi kesalahan server.";

    // Identifikasi apakah ini error validasi yang kita buat (400) atau error database (500)
    const isValidationError =
      errorMessage.includes("tidak boleh memiliki") ||
      errorMessage.includes("sudah memiliki 2 jenis akses") ||
      errorMessage.includes("Format item") ||
      errorMessage.includes("tidak ditemukan");

    return res.status(isValidationError ? 400 : 500).json({
      success: false,
      message: errorMessage,
    });
  }
};

const getLogPerusahaan = async (req, res) => {
  try {
    const { perusahaanId } = req.params;
    const { page = 1, limit = 10, search = "" } = req.query;

    const skip = (Number(page) - 1) * Number(limit);
    const take = Number(limit);
    const searchString = String(search || "").trim();

    // ── KUNCI PERBAIKAN DI SINI ──
    // Kita filter dulu mana yang bisa di-search pake 'contains'
    const whereClause = {
      perusahaanId,
      ...(searchString && {
        OR: [
          { field: { contains: searchString, mode: "insensitive" } },
          { diubahOleh: { contains: searchString, mode: "insensitive" } },
          // { dataLama: ... } dihapus karena tipenya JSON (Penyebab Error)
          // { dataBaru: ... } dihapus karena tipenya JSON (Penyebab Error)
        ],
      }),
    };

    // 1. Hitung total data
    const totalData = await prisma.logPerubahanPerusahaan.count({
      where: whereClause,
    });

    // 2. Ambil data
    const logs = await prisma.logPerubahanPerusahaan.findMany({
      where: whereClause,
      orderBy: { tanggal: "desc" },
      skip,
      take,
    });

    const totalPages = Math.ceil(totalData / take);

    return res.status(200).json({
      success: true,
      data: logs,
      pagination: {
        totalData,
        totalPages,
        currentPage: Number(page),
        limit: take,
      },
    });
  } catch (err) {
    console.error("[getLogPerusahaan error]", err);
    return res.status(500).json({
      success: false,
      message: "Terjadi kesalahan saat mengambil history perubahan.",
    });
  }
};

// ── CREATE ──
const createPosPerusahaan = async (req, res) => {
  try {
    const { noInduk, nama, jabatan, acc, followUp } = req.body;

    // Dulu ditulis dengan operator koma, sehingga seluruh ruas kiri dibuang
    // dan yang diperiksa hanya !acc. noInduk, nama dan jabatan yang kosong
    // lolos begitu saja. acc sendiri tidak lagi wajib: data lama tabpos
    // tidak punya kolom itu.
    if (!noInduk || !nama || !jabatan) {
      return res
        .status(400)
        .json({ message: "noInduk, nama, dan jabatan wajib diisi." });
    }

    const perusahaan = await prisma.tabPerusahaan.findUnique({
      where: { noInduk },
      select: { noInduk: true, company: true },
    });
    if (!perusahaan)
      return res
        .status(404)
        .json({ message: `Perusahaan ${noInduk} tidak ditemukan.` });

    const userName = await getEditorName(req);

    const pos = await prisma.$transaction(async (tx) => {
      const created = await tx.tabPosPerusahaan.create({
        data: { noInduk, nama, jabatan, acc, followUp },
      });

      await tx.logPerubahanPerusahaan.create({
        data: {
          perusahaanId: noInduk,
          field: "POS_PERUSAHAAN",
          dataLama: null,
          dataBaru: { id: created.id, nama, jabatan, acc, followUp },
          diubahOleh: userName,
        },
      });

      return created;
    });

    return res.status(201).json(pos);
  } catch (err) {
    console.error("[createPosPerusahaan error]", err);
    return res.status(500).json({ message: "Terjadi kesalahan server." });
  }
};

// ── GET ──
const getPosPerusahaan = async (req, res) => {
  try {
    const { idPerusahaan } = req.params;

    const perusahaan = await prisma.tabPerusahaan.findUnique({
      where: { noInduk: idPerusahaan },
      select: { noInduk: true },
    });
    if (!perusahaan)
      return res
        .status(404)
        .json({ message: `Perusahaan ${idPerusahaan} tidak ditemukan.` });

    const pos = await prisma.tabPosPerusahaan.findMany({
      where: { noInduk: idPerusahaan },
    });

    return res.status(200).json(pos);
  } catch (err) {
    console.error("[getPosPerusahaan error]", err);
    return res.status(500).json({ message: "Terjadi kesalahan server." });
  }
};

// ── UPDATE ──
const updatePosPerusahaan = async (req, res) => {
  try {
    const { idPerusahaan } = req.params;
    const { id, nama, jabatan, acc, followUp } = req.body;

    if (!id) return res.status(400).json({ message: "id pos wajib diisi." });

    const existing = await prisma.tabPosPerusahaan.findFirst({
      where: { id, noInduk: idPerusahaan },
    });
    if (!existing)
      return res.status(404).json({ message: "POS tidak ditemukan." });

    const userName = await getEditorName(req);

    const updated = await prisma.$transaction(async (tx) => {
      const result = await tx.tabPosPerusahaan.update({
        where: { id },
        data: {
          ...(nama && { nama }),
          ...(jabatan && { jabatan }),
          ...(acc && { acc }),
          ...(followUp !== undefined && { followUp }),
        },
      });

      await tx.logPerubahanPerusahaan.create({
        data: {
          perusahaanId: idPerusahaan,
          field: "POS_PERUSAHAAN",
          dataLama: {
            id: existing.id,
            nama: existing.nama,
            jabatan: existing.jabatan,
            followUp: existing.followUp,
          },
          dataBaru: {
            id: result.id,
            nama: result.nama,
            jabatan: result.jabatan,
            followUp: result.followUp,
          },
          diubahOleh: userName,
        },
      });

      return result;
    });

    return res.status(200).json(updated);
  } catch (err) {
    console.error("[updatePosPerusahaan error]", err);
    return res.status(500).json({ message: "Terjadi kesalahan server." });
  }
};

// ── DELETE ──
const deletePosPerusahaan = async (req, res) => {
  try {
    const { id } = req.body;

    if (!id) return res.status(400).json({ message: "id pos wajib diisi." });

    const existing = await prisma.tabPosPerusahaan.findUnique({
      where: { id },
    });
    if (!existing)
      return res.status(404).json({ message: "POS tidak ditemukan." });

    const userName = await getEditorName(req);

    await prisma.$transaction(async (tx) => {
      await tx.tabPosPerusahaan.delete({ where: { id } });

      await tx.logPerubahanPerusahaan.create({
        data: {
          perusahaanId: existing.noInduk,
          field: "POS_PERUSAHAAN",
          dataLama: {
            id: existing.id,
            nama: existing.nama,
            jabatan: existing.jabatan,
            followUp: existing.followUp,
          },
          dataBaru: null,
          diubahOleh: userName,
        },
      });
    });

    return res.status(200).json({ message: "POS berhasil dihapus." });
  } catch (err) {
    console.error("[deletePosPerusahaan error]", err);
    return res.status(500).json({ message: "Terjadi kesalahan server." });
  }
};

const createPenawaran = async (req, res) => {
  try {
    const { kodePelatihan, perusahaanId } = req.body;

    if (!kodePelatihan) {
      return res.status(400).json({
        message: "kodePelatihan wajib diisi.",
      });
    }

    if (!perusahaanId) {
      return res.status(400).json({
        message: "perusahaanNoInduk wajib diisi.",
      });
    }

    const kodeArray = Array.isArray(kodePelatihan)
      ? kodePelatihan
      : JSON.parse(kodePelatihan);

    // Nomor surat melanjutkan urutan tahun berjalan, format lama
    // "0526/BNFT-MKT-XI/2026". Pembuat = user login (nama & ttd di surat).
    const now = new Date(Date.now() + 7 * 3600_000);
    const tahun = now.getUTCFullYear();
    const romawi = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII"][now.getUTCMonth()];
    const terakhir = await prisma.$queryRaw`
      SELECT COALESCE(MAX(NULLIF(substring(no_surat from '^[0-9]+'), '')::int), 0) AS n
        FROM "benefita"."penawaran" WHERE no_surat LIKE ${`%/${tahun}`}`;
    const urut = String(Number(terakhir[0]?.n ?? 0) + 1).padStart(4, "0");
    const perusahaan = await prisma.tabPerusahaan.findUnique({
      where: { noInduk: perusahaanId },
      select: { company: true },
    });
    const pembuat = req.user?.pegawaiId
      ? await prisma.pegawai.findUnique({ where: { id: req.user.pegawaiId }, select: { nama: true, prefix: true } })
      : null;

    const penawaran = await prisma.penawaran.create({
      data: {
        kodePelatihan: kodeArray,
        noSurat: `${urut}/BNFT-MKT-${romawi}/${tahun}`,
        keterangan: "Penawaran Training",
        tujuan: perusahaan?.company?.trim() || null,
        pengirim: (pembuat?.prefix || pembuat?.nama || "").toUpperCase() || null,
        ...(req.user?.pegawaiId && { pembuat: { connect: { id: req.user.pegawaiId } } }),
        perusahaan: {
          connect: {
            noInduk: perusahaanId,
          },
        },
      },
      include: {
        perusahaan: true,
      },
    });

    return res.status(201).json(penawaran);
  } catch (err) {
    console.error("[createPenawaran error]", err);
    return res.status(500).json({
      message: "Terjadi kesalahan server.",
    });
  }
};

// ── GET ALL ──
const getPenawaran = async (req, res) => {
  try {
    const { perusahaanId } = req.params;

    const penawaran = await prisma.penawaran.findMany({
      where: {
        perusahaanId,
      },
      orderBy: {
        tanggal: "desc",
      },
    });

    return res.status(200).json(penawaran);
  } catch (err) {
    console.error("[getPenawaran error]", err);
    return res.status(500).json({
      message: "Terjadi kesalahan server.",
    });
  }
};

// ── GET BY ID ──
const getPenawaranById = async (req, res) => {
  try {
    const { id } = req.params;
    const penawaran = await prisma.penawaran.findUnique({ where: { id } });
    if (!penawaran)
      return res.status(404).json({ message: "Penawaran tidak ditemukan." });
    return res.status(200).json(penawaran);
  } catch (err) {
    console.error("[getPenawaranById error]", err);
    return res.status(500).json({ message: "Terjadi kesalahan server." });
  }
};

// ── UPDATE ──
const updatePenawaran = async (req, res) => {
  try {
    const { id } = req.params;
    const { kodePelatihan, tanggal } = req.body;
    const file = req.file;

    const existing = await prisma.penawaran.findUnique({ where: { id } });
    if (!existing) {
      if (file) fs.unlinkSync(file.path);
      return res.status(404).json({ message: "Penawaran tidak ditemukan." });
    }

    const kodeArray = kodePelatihan
      ? Array.isArray(kodePelatihan)
        ? kodePelatihan
        : JSON.parse(kodePelatihan)
      : existing.kodePelatihan;

    // Hapus file lama kalau ada file baru
    if (file && existing.filePath && fs.existsSync(existing.filePath)) {
      fs.unlinkSync(existing.filePath);
    }

    const updated = await prisma.penawaran.update({
      where: { id },
      data: {
        kodePelatihan: kodeArray,
        ...(tanggal && { tanggal: new Date(tanggal) }),
        ...(file && { filePath: file.path }),
      },
    });

    return res.status(200).json(updated);
  } catch (err) {
    console.error("[updatePenawaran error]", err);
    if (req.file) fs.unlinkSync(req.file.path);
    return res.status(500).json({ message: "Terjadi kesalahan server." });
  }
};

// ── DELETE ──
const deletePenawaran = async (req, res) => {
  try {
    const { id } = req.params;

    const existing = await prisma.penawaran.findUnique({ where: { id } });
    if (!existing)
      return res.status(404).json({ message: "Penawaran tidak ditemukan." });

    if (existing.filePath && fs.existsSync(existing.filePath)) {
      fs.unlinkSync(existing.filePath);
    }

    await prisma.penawaran.delete({ where: { id } });

    return res.status(200).json({ message: "Penawaran berhasil dihapus." });
  } catch (err) {
    console.error("[deletePenawaran error]", err);
    return res.status(500).json({ message: "Terjadi kesalahan server." });
  }
};

// ── 1. CREATE (Pegawai Mengajukan) ──
const createPermohonanHakAkses = async (req, res) => {
  try {
    const { perusahaanId, jenisAkses } = req.body;
    const userId = req.user?.userId;

    if (!perusahaanId || !jenisAkses) {
      return res.status(400).json({
        message: "perusahaanId dan jenisAkses wajib diisi.",
      });
    }

    if (!validJenisAkses.includes(jenisAkses)) {
      return res.status(400).json({
        message: `jenisAkses tidak valid. Pilih: ${validJenisAkses.join(", ")}`,
      });
    }

    // Lookup pegawaiId dari userId
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { pegawaiId: true },
    });

    if (!user) {
      return res.status(404).json({ message: "User tidak ditemukan." });
    }

    const pegawaiId = user.pegawaiId;

    const perusahaan = await prisma.tabPerusahaan.findUnique({
      where: { noInduk: perusahaanId },
      select: { noInduk: true },
    });

    if (!perusahaan)
      return res.status(404).json({ message: "Perusahaan tidak ditemukan." });

    // Pemegang yang sudah basi dilepas dulu, supaya bidang yang seharusnya
    // sudah bebas tidak terbaca masih terisi.
    try {
      await cabutAksesBasi(perusahaanId);
    } catch (err) {
      console.error("[cabutAksesBasi]", err.message);
    }

    const pendingExist = await prisma.permohonanHakAkses.findFirst({
      where: { perusahaanId, pegawaiId, jenisAkses, terima: null },
    });
    if (pendingExist) {
      return res.status(400).json({
        message: "Sudah ada permohonan pending untuk jenis akses ini.",
      });
    }

    // Yang dihitung hanya yang dipegang SEKARANG (urutan 0). Langkah
    // riwayat lama tidak membatasi apa pun.
    const aksesAktif = await prisma.hakAksesKaryawan.findMany({
      where: { perusahaanId, pegawaiId, urutan: 0 },
      select: { jenisAkses: true },
    });
    const sudahDiJenisIni = aksesAktif.some((a) => a.jenisAkses === jenisAkses);
    if (aksesAktif.length >= MAKS_AKSES_PER_PEGAWAI && !sudahDiJenisIni) {
      return res.status(400).json({
        message: `Pegawai sudah memiliki ${MAKS_AKSES_PER_PEGAWAI} jenis akses di perusahaan ini.`,
      });
    }

    // Satu bidang satu pemegang. Baris berstatus tanpa pemegang berarti
    // bidangnya kosong, jadi tidak dihitung sebagai slot terisi.
    const slotTerisi = await prisma.hakAksesKaryawan.count({
      where: { perusahaanId, jenisAkses, urutan: 0, pegawaiId: { not: null } },
    });
    if (slotTerisi >= MAKS_PEMEGANG_PER_BIDANG) {
      return res
        .status(400)
        .json({ message: `Slot ${jenisAkses} di perusahaan ini sudah penuh.` });
    }

    // Status bidang menentukan jalurnya. AM berarti bidang bebas: pemohon
    // langsung memegangnya, tanpa admin. MA dan MU tetap menunggu keputusan.
    const bidangSekarang = await prisma.hakAksesKaryawan.findFirst({
      where: { perusahaanId, jenisAkses, urutan: 0 },
      select: { status: true },
    });
    const langsung = bidangSekarang?.status === STATUS_AMBIL_LANGSUNG;

    const permohonan = await prisma.$transaction(async (tx) => {
      const dibuat = await tx.permohonanHakAkses.create({
        data: langsung
          ? {
              perusahaanId,
              pegawaiId,
              jenisAkses,
              terima: true,
              // Tidak ada pemroses: keputusannya aturan, bukan orang.
              tanggalKeputusan: new Date(),
            }
          : { perusahaanId, pegawaiId, jenisAkses },
        include: {
          perusahaan: { select: { noInduk: true, company: true } },
          pegawai: { select: { id: true, nama: true, userData: true } },
        },
      });

      if (!langsung) return dibuat;

      // Langkah riwayat baru, sama seperti jalur approve.
      await tx.hakAksesKaryawan.updateMany({
        where: { perusahaanId, jenisAkses },
        data: { urutan: { increment: 1 } },
      });
      await tx.hakAksesKaryawan.create({
        data: {
          perusahaanId,
          jenisAkses,
          pegawaiId,
          tanggalDibuat: new Date(),
          urutan: 0,
        },
      });
      await catatRecord(tx, perusahaanId, [jenisAkses], dibuat.pegawai);
      await tx.logPerubahanPerusahaan.create({
        data: {
          perusahaanId,
          field: `AKSES_${jenisAkses}`,
          dataLama: STATUS_AMBIL_LANGSUNG,
          dataBaru: dibuat.pegawai?.nama ?? pegawaiId,
          diubahOleh: dibuat.pegawai?.nama ?? "sistem",
        },
      });

      return dibuat;
    });

    return res.status(201).json({ ...permohonan, langsung });
  } catch (err) {
    console.error("[createPermohonanHakAkses error]", err);
    return res.status(500).json({ message: "Terjadi kesalahan server." });
  }
};

// ── 2. GET ALL PAGINATION ──
const getPermohonanHakAkses = async (req, res) => {
  try {
    const { page = 1, limit = 10, search = "" } = req.query;
    const skip = (Number(page) - 1) * Number(limit);

    const cari = search
      ? {
          OR: [
            {
              perusahaan: {
                company: { contains: search, mode: "insensitive" },
              },
            },
            {
              perusahaan: {
                noInduk: { contains: search, mode: "insensitive" },
              },
            },
            { pegawai: { nama: { contains: search, mode: "insensitive" } } },
            { jenisAkses: { contains: search, mode: "insensitive" } },
          ],
        }
      : {};

    // Pemroses (izin update) melihat semua permohonan. Selain itu hanya
    // permohonan miliknya sendiri: semua role boleh MENGAJUKAN dan melihat
    // status pengajuannya, tapi tidak boleh melihat pengajuan orang lain.
    const izin = await ambilIzin(req.user?.role, "hak_akses_perusahaan");
    const where = izin?.update
      ? cari
      : { AND: [cari, { pegawaiId: req.user?.pegawaiId ?? "__tanpa_pegawai__" }] };

    const [total, data] = await Promise.all([
      prisma.permohonanHakAkses.count({ where }),
      prisma.permohonanHakAkses.findMany({
        where,
        skip,
        take: Number(limit),
        orderBy: { tanggal: "desc" },
        include: {
          perusahaan: { select: { noInduk: true, company: true } },
          pegawai: { select: { id: true, nama: true } },
          pemroses: { select: { id: true, nama: true } },
        },
      }),
    ]);

    // Konteks untuk pemberi keputusan, diambil sekali untuk seluruh halaman
    // supaya tidak satu kueri per baris:
    //   1. keadaan bidang yang diminta sekarang (dipegang siapa / status apa),
    //   2. bidang apa saja yang sudah dipegang pengaju di perusahaan itu,
    //   3. berapa perusahaan yang dipegang pengaju secara keseluruhan.
    const perusahaanIds = [...new Set(data.map((d) => d.perusahaanId))];
    const pengajuIds = [...new Set(data.map((d) => d.pegawaiId).filter(Boolean))];

    const [aksesPerusahaan, totalPerPengaju] = await Promise.all([
      perusahaanIds.length
        ? prisma.hakAksesKaryawan.findMany({
            where: { perusahaanId: { in: perusahaanIds }, urutan: 0 },
            select: {
              perusahaanId: true,
              jenisAkses: true,
              status: true,
              pegawai: { select: { id: true, nama: true } },
            },
          })
        : [],
      pengajuIds.length
        ? prisma.hakAksesKaryawan.groupBy({
            by: ["pegawaiId"],
            where: { pegawaiId: { in: pengajuIds }, urutan: 0 },
            _count: { _all: true },
          })
        : [],
    ]);

    const jumlahPerusahaanPengaju = Object.fromEntries(
      totalPerPengaju.map((r) => [r.pegawaiId, r._count._all]),
    );

    const enriched = await Promise.all(
      data.map(async (item) => {
        const aksesDiSini = aksesPerusahaan.filter(
          (a) => a.perusahaanId === item.perusahaanId,
        );
        const pegawaiAssigned = aksesDiSini
          .filter((a) => a.jenisAkses === item.jenisAkses)
          .map((a) => a.pegawai)
          .filter(Boolean);

        // Keadaan bidang yang diminta: nama pemegang, atau status MA/MU/AM/-
        // bila sedang kosong.
        const bidang = aksesDiSini.find((a) => a.jenisAkses === item.jenisAkses);

        return {
          id: item.id,
          kodePerusahaan: item.perusahaan.noInduk,
          namaPerusahaan: item.perusahaan.company,
          jenisAkses: item.jenisAkses,
          pegawaiAssigned,
          /** Status bidang yang diminta: "MA"/"MU"/"AM"/"-" atau null bila dipegang. */
          statusPosisi: bidang?.pegawai ? null : (bidang?.status ?? null),
          /** Pemegang bidang yang diminta sekarang, null bila kosong. */
          pemegangSekarang: bidang?.pegawai ?? null,
          /** Bidang lain di perusahaan yang sama yang sudah dipegang pengaju. */
          aksesPengajuDiPerusahaan: aksesDiSini
            .filter((a) => a.pegawai?.id && a.pegawai.id === item.pegawaiId)
            .map((a) => a.jenisAkses),
          /** Berapa perusahaan yang dipegang pengaju, semua bidang. */
          jumlahPerusahaanPengaju: jumlahPerusahaanPengaju[item.pegawaiId] ?? 0,
          pegawaiPengaju: item.pegawai,
          tanggal: item.tanggal,
          diprosesOleh: item.pemroses,
          tanggalKeputusan: item.tanggalKeputusan,
          status:
            item.terima === null
              ? "pending"
              : item.terima
                ? "diterima"
                : "ditolak",
        };
      }),
    );

    return res.status(200).json({
      data: enriched,
      pagination: {
        totalData: total,
        totalPages: Math.ceil(total / Number(limit)),
        currentPage: Number(page),
        limit: Number(limit),
      },
    });
  } catch (err) {
    console.error("[getPermohonanHakAkses error]", err);
    return res.status(500).json({ message: "Terjadi kesalahan server." });
  }
};

// ── 3. TERIMA / TOLAK ──
const updateStatusPermohonan = async (req, res) => {
  try {
    const { id } = req.params;
    const { terima } = req.body;

    if (typeof terima !== "boolean") {
      return res.status(400).json({ message: "Field terima harus boolean." });
    }

    const permohonan = await prisma.permohonanHakAkses.findUnique({
      where: { id },
    });
    if (!permohonan)
      return res.status(404).json({ message: "Permohonan tidak ditemukan." });
    if (permohonan.terima !== null) {
      return res
        .status(400)
        .json({ message: "Permohonan sudah diproses sebelumnya." });
    }

    const updated = await prisma.$transaction(async (tx) => {
      const result = await tx.permohonanHakAkses.update({
        where: { id },
        // Siapa dan kapan diambil dari token di server, bukan dari body.
        data: {
          terima,
          diprosesOleh: req.user?.pegawaiId ?? null,
          tanggalKeputusan: new Date(),
        },
        include: {
          perusahaan: { select: { noInduk: true, company: true } },
          pegawai: { select: { id: true, nama: true, userData: true } },
          pemroses: { select: { id: true, nama: true } },
        },
      });

      if (terima) {
        // Re-validasi saat approve
        const [slotTerisi, aksesAktif] = await Promise.all([
          tx.hakAksesKaryawan.count({
            where: {
              perusahaanId: permohonan.perusahaanId,
              jenisAkses: permohonan.jenisAkses,
              urutan: 0,
              pegawaiId: { not: null },
            },
          }),
          tx.hakAksesKaryawan.findMany({
            where: {
              perusahaanId: permohonan.perusahaanId,
              pegawaiId: permohonan.pegawaiId,
              urutan: 0,
            },
            select: { jenisAkses: true },
          }),
        ]);

        if (slotTerisi >= MAKS_PEMEGANG_PER_BIDANG)
          throw new Error(
            `Slot ${permohonan.jenisAkses} sudah penuh saat approve.`,
          );

        const sudahDiJenisIni = aksesAktif.some(
          (a) => a.jenisAkses === permohonan.jenisAkses,
        );
        if (aksesAktif.length >= MAKS_AKSES_PER_PEGAWAI && !sudahDiJenisIni) {
          throw new Error(
            `Pegawai sudah memiliki ${MAKS_AKSES_PER_PEGAWAI} jenis akses di perusahaan ini.`,
          );
        }

        // Langkah riwayat baru, bukan menimpa. Yang lama digeser mundur.
        await tx.hakAksesKaryawan.updateMany({
          where: {
            perusahaanId: permohonan.perusahaanId,
            jenisAkses: permohonan.jenisAkses,
          },
          data: { urutan: { increment: 1 } },
        });
        await tx.hakAksesKaryawan.create({
          data: {
            perusahaanId: permohonan.perusahaanId,
            pegawaiId: permohonan.pegawaiId,
            jenisAkses: permohonan.jenisAkses,
            tanggalDibuat: new Date(),
            urutan: 0,
          },
        });
        await catatRecord(tx, permohonan.perusahaanId, [permohonan.jenisAkses], result.pegawai);
      }

      return result;
    });

    return res.status(200).json(updated);
  } catch (err) {
    console.error("[updateStatusPermohonan error]", err);
    const isValidation =
      err.message?.includes("penuh") || err.message?.includes("sudah memiliki");
    return res
      .status(isValidation ? 400 : 500)
      .json({ message: err.message || "Terjadi kesalahan server." });
  }
};

const validJenisAkses = ["ENV", "CSR", "TSM", "EPM"];

const getLogPerubahanSummary = async (req, res) => {
  try {
    const { page = 1, limit = 10, search = "" } = req.query;

    const skip = (Number(page) - 1) * Number(limit);
    const take = Number(limit);

    const where = search
      ? {
          OR: [
            {
              diubahOleh: {
                contains: search,
                mode: "insensitive",
              },
            },
            {
              perusahaan: {
                company: {
                  contains: search,
                  mode: "insensitive",
                },
              },
            },
          ],
        }
      : {};

    const [data, total] = await prisma.$transaction([
      prisma.logPerubahanPerusahaan.findMany({
        where,
        skip,
        take,
        select: {
          id: true,
          diubahOleh: true,
          tanggal: true,
          field: true,
          perusahaan: {
            select: {
              company: true,
            },
          },
        },
        orderBy: { tanggal: "desc" },
      }),
      prisma.logPerubahanPerusahaan.count({ where }),
    ]);

    return res.status(200).json({
      message: "Berhasil mendapatkan log perubahan.",
      data,
      meta: {
        total,
        page: Number(page),
        limit: take,
        totalPages: Math.ceil(total / take),
      },
    });
  } catch (error) {
    console.error("[getLogPerubahan error]", error);
    return res.status(500).json({ message: "Terjadi kesalahan server." });
  }
};

const getProperByTahun = async (req, res) => {
  try {
    // Ambil tahun dari query string (contoh: ?tahun=2023)
    const tahun = parseInt(req.query.tahun);

    if (isNaN(tahun)) {
      return res.status(400).json({ message: "Tahun harus berupa angka" });
    }

    // 1. Ambil semua Proper dengan tahun tersebut
    const properData = await prisma.proper.findMany({
      where: { tahun },
      select: {
        noIndukProvinsi: true,
        peringkat: true,
      },
    });

    if (!properData.length) {
      return res.status(404).json({
        message: `Tidak ada data Proper untuk tahun ${tahun}`,
      });
    }

    // 2. Kumpulkan semua noIndukProvinsi yang unik (filter null)
    const kodeProvinsiSet = new Set();
    properData.forEach((p) => {
      if (p.noIndukProvinsi) kodeProvinsiSet.add(p.noIndukProvinsi);
    });
    const kodeProvinsiArray = Array.from(kodeProvinsiSet);

    // 3. Ambil data TabPerusahaan untuk kode-kode tersebut (untuk mendapatkan nama provinsi)
    let provinsiMap = new Map();
    if (kodeProvinsiArray.length > 0) {
      const perusahaanList = await prisma.tabPerusahaan.findMany({
        where: {
          noInduk: { in: kodeProvinsiArray },
        },
        select: {
          noInduk: true,
          company: true,
        },
      });

      perusahaanList.forEach((item) => {
        if (item.company) {
          provinsiMap.set(item.noInduk, item.company);
        }
      });
    }

    // 4. Grouping berdasarkan nama provinsi (company)
    const grouping = new Map(); // key: namaProvinsi, value: { counts: {}, total: 0 }

    properData.forEach(({ noIndukProvinsi, peringkat }) => {
      let namaProvinsi = "Tidak Diketahui";
      let kodeProvinsi = null;
      if (noIndukProvinsi && provinsiMap.has(noIndukProvinsi)) {
        namaProvinsi = provinsiMap.get(noIndukProvinsi);
        kodeProvinsi = noIndukProvinsi;
      } else if (noIndukProvinsi) {
        // jika ada kode tapi tidak ada di provinsiMap, tetap pakai kode sebagai id
        kodeProvinsi = noIndukProvinsi;
        // namaProvinsi tetap "Tidak Diketahui"
      }

      if (!grouping.has(namaProvinsi)) {
        const counts = {};
        ALL_PERINGKAT.forEach((p) => (counts[p] = 0));
        grouping.set(namaProvinsi, {
          counts,
          total: 0,
          noIndukProvinsi: kodeProvinsi,
        });
      } else {
        // jika sudah ada, mungkin kita perlu memastikan noIndukProvinsi konsisten
        // jika kodeProvinsi ada dan grouping punya noIndukProvinsi null, update
        const existing = grouping.get(namaProvinsi);
        if (kodeProvinsi && !existing.noIndukProvinsi) {
          existing.noIndukProvinsi = kodeProvinsi;
        }
      }

      const entry = grouping.get(namaProvinsi);
      entry.counts[peringkat] = (entry.counts[peringkat] || 0) + 1;
      entry.total += 1;
    });

    // 5. Bentuk array hasil
    const result = Array.from(grouping.entries()).map(([provinsi, data]) => ({
      id: data.noIndukProvinsi || null,
      provinsi,
      peringkat: data.counts,
      total: data.total,
    }));

    // 6. Hitung total keseluruhan
    const totalKeseluruhan = result.reduce((sum, item) => sum + item.total, 0);

    return res.json({
      tahun,
      data: result,
      total: totalKeseluruhan,
    });
  } catch (error) {
    console.error("Error getProperByTahun:", error);
    return res.status(500).json({ message: "Terjadi kesalahan server" });
  }
};

const getLiniBisnis = async (req, res) => {
  try {
    const liniBisnis = await prisma.liniBisnis.findMany({
      select: {
        id: true,
        nama: true,
      },
      orderBy: {
        nama: "asc",
      },
    });

    if (!liniBisnis || liniBisnis.length === 0) {
      return res.status(404).json({
        message: "Tidak ada data lini bisnis.",
        data: [],
      });
    }

    return res.status(200).json({
      message: "Berhasil mendapatkan data lini bisnis.",
      data: liniBisnis,
    });
  } catch (error) {
    console.error("[getLiniBisnis error]", error);
    return res.status(500).json({
      message: "Terjadi kesalahan saat mengambil data lini bisnis.",
    });
  }
};

/**
 * Daftar perusahaan yang kategoriCpn-nya mengandung "Tbk" — di mana pun posisinya,
 * apa pun spasi/kapitalisasinya (54 varian nilai kategoriCpn di data eksisting
 * gak konsisten formatnya, jadi filternya cuma substring match, case-insensitive).
 *
 * Sertakan tanggal training terakhir (dari peserta_training → jadwal_training,
 * diambil MAX(tglMulai) per perusahaan) dan lini bisnis, karena butuh JOIN +
 * agregasi yang gak praktis lewat Prisma query builder biasa — jadi pakai raw SQL.
 */
const getPerusahaanTbkList = async (req, res) => {
  try {
    const { page = 1, limit = 10, search = "", sort = "desc" } = req.query;

    const pageNumber = Math.max(1, parseInt(page, 10) || 1);
    const pageSize = Math.max(1, parseInt(limit, 10) || 10);
    const offset = (pageNumber - 1) * pageSize;
    const sortDirection =
      String(sort).toLowerCase() === "asc"
        ? Prisma.sql`ASC`
        : Prisma.sql`DESC`;
    const searchTerm = `%${search}%`;

    // Filter dasar: kategoriCpn mengandung "Tbk" (case-insensitive, posisi bebas)
    // + search bebas di kategoriCpn ATAU nama perusahaan (kalau search kosong,
    // "%%" otomatis match semua).
    const whereSql = Prisma.sql`
      p."kategoriCpn" ILIKE '%Tbk%'
      AND (p."kategoriCpn" ILIKE ${searchTerm} OR p."1COMPANY" ILIKE ${searchTerm})
    `;

    const totalRows = await prisma.$queryRaw`
      SELECT COUNT(*)::int AS count
      FROM "benefita"."TabPerusahaan" p
      WHERE ${whereSql}
    `;
    const total = Number(totalRows[0]?.count ?? 0);

    const data = await prisma.$queryRaw`
      SELECT
        p."0NO_INDUK" AS "noInduk",
        p."1COMPANY" AS "namaPerusahaan",
        p."acc" AS "acc",
        p."2ALAMAT" AS "alamat",
        p."5TELP" AS "telp",
        p."dateUpdate" AS "updateTerakhir",
        lb."nama" AS "liniBisnis",
        tgl."tglTerakhirTraining" AS "tglTerakhirTraining"
      FROM "benefita"."TabPerusahaan" p
      LEFT JOIN "benefita"."lini_bisnis" lb ON lb."id" = p."liniBisnisId"
      LEFT JOIN LATERAL (
        SELECT MAX(jt."tglMulai") AS "tglTerakhirTraining"
        FROM "benefita"."peserta_training" pt
        JOIN "benefita"."jadwal_training" jt ON jt."noJadwal" = pt."noJadwal"
        WHERE pt."noIndukPerusahaan" = p."0NO_INDUK"
      ) tgl ON TRUE
      WHERE ${whereSql}
      ORDER BY tgl."tglTerakhirTraining" ${sortDirection} NULLS LAST, p."1COMPANY" ASC
      LIMIT ${pageSize} OFFSET ${offset}
    `;

    res.status(200).json({
      success: true,
      data,
      pagination: {
        total,
        totalPages: Math.ceil(total / pageSize),
        currentPage: pageNumber,
        pageSize,
      },
    });
  } catch (error) {
    console.error("Error fetching Perusahaan TBK list:", error);
    res.status(500).json({
      success: false,
      message: "An error occurred while fetching the data.",
    });
  }
};

const PERINGKAT_VALUES = [
  "EMAS",
  "HIJAU",
  "BIRU",
  "MERAH",
  "HITAM",
  "DITUNDA",
  "MASALAH",
  "TUTUP",
  "DITANGGUHKAN",
  "MERAH_MUDA",
];

/**
 * Daftar perusahaan yang punya riwayat rating PROPER (tabel Proper, ditautkan
 * lewat noIndukPerusahaan). "Tahun Peringkat" digenerate dari tabel Proper
 * (format "P25: Biru; P24: Merah; ..."), dan "Cust" = kategoriCpn apa adanya.
 * Butuh JOIN + agregasi per perusahaan → raw SQL, sama kayak getPerusahaanTbkList.
 */
const getPerusahaanProperList = async (req, res) => {
  try {
    const {
      page = 1,
      limit = 10,
      search = "",
      sort = "desc",
      peringkat,
      liniBisnisId,
    } = req.query;

    const pageNumber = Math.max(1, parseInt(page, 10) || 1);
    const pageSize = Math.max(1, parseInt(limit, 10) || 10);
    const offset = (pageNumber - 1) * pageSize;
    const sortDirection =
      String(sort).toLowerCase() === "asc"
        ? Prisma.sql`ASC`
        : Prisma.sql`DESC`;
    const searchTerm = `%${search}%`;

    const peringkatFilter = PERINGKAT_VALUES.includes(
      String(peringkat).toUpperCase(),
    )
      ? Prisma.sql`AND EXISTS (
          SELECT 1 FROM "benefita"."Proper" pr2
          WHERE pr2."noIndukPerusahaan" = p."0NO_INDUK"
            AND pr2."peringkat" = ${String(peringkat).toUpperCase()}::"benefita"."Peringkat"
        )`
      : Prisma.empty;

    const parsedLiniBisnisId = parseInt(liniBisnisId, 10);
    const liniBisnisFilter = !isNaN(parsedLiniBisnisId)
      ? Prisma.sql`AND p."liniBisnisId" = ${parsedLiniBisnisId}`
      : Prisma.empty;

    // Base filter: cuma perusahaan yang punya minimal 1 baris di tabel Proper
    const whereSql = Prisma.sql`
      EXISTS (
        SELECT 1 FROM "benefita"."Proper" pr
        WHERE pr."noIndukPerusahaan" = p."0NO_INDUK"
      )
      AND (p."kategoriCpn" ILIKE ${searchTerm} OR p."1COMPANY" ILIKE ${searchTerm})
      ${peringkatFilter}
      ${liniBisnisFilter}
      ${saringMilikSaya(req)}
    `;

    const totalRows = await prisma.$queryRaw`
      SELECT COUNT(*)::int AS count
      FROM "benefita"."TabPerusahaan" p
      WHERE ${whereSql}
    `;
    const total = Number(totalRows[0]?.count ?? 0);

    const rowsProper = await prisma.$queryRaw`
      SELECT
        p."0NO_INDUK" AS "noInduk",
        p."1COMPANY" AS "namaPerusahaan",
        p."acc" AS "acc",
        p."2ALAMAT" AS "alamat",
        p."5TELP" AS "telp",
        p."7EMAIL" AS "email",
        p."updatter" AS "updatter",
        p."dateUpdate" AS "updateTerakhir",
        p."kategoriCpn" AS "kategoriCpn",
        lb."nama" AS "liniBisnis",
        tp."tahunPeringkat" AS "tahunPeringkat"
      FROM "benefita"."TabPerusahaan" p
      LEFT JOIN "benefita"."lini_bisnis" lb ON lb."id" = p."liniBisnisId"
      JOIN LATERAL (
        SELECT
          string_agg(
            'P' || (pr."tahun" - 2000) || ': ' || initcap(replace(pr."peringkat"::text, '_', ' ')),
            '; ' ORDER BY pr."tahun" DESC
          ) AS "tahunPeringkat",
          MAX(pr."tahun") AS "tahunTerakhir"
        FROM "benefita"."Proper" pr
        WHERE pr."noIndukPerusahaan" = p."0NO_INDUK"
      ) tp ON TRUE
      WHERE ${whereSql}
      ORDER BY tp."tahunTerakhir" ${sortDirection} NULLS LAST, p."1COMPANY" ASC
      LIMIT ${pageSize} OFFSET ${offset}
    `;
    const data = await tambahKolomAkses(rowsProper);

    res.status(200).json({
      success: true,
      data,
      pagination: {
        total,
        totalPages: Math.ceil(total / pageSize),
        currentPage: pageNumber,
        pageSize,
      },
    });
  } catch (error) {
    console.error("Error fetching Perusahaan PROPER list:", error);
    res.status(500).json({
      success: false,
      message: "An error occurred while fetching the data.",
    });
  }
};

const HAK_AKSES_JENIS = ["ENV", "CSR", "TSM", "EPM"];

/**
 * Singkatan pemegang akses per perusahaan: { noInduk -> { ENV: ["SL", "EE"], ... } }.
 * Pegawai.prefix dan kode praktis kosong di data; singkatan yang terisi ada di
 * userData (SL, EE, ...). Urutan cadangan: prefix, userData, kode, inisial nama.
 */
async function singkatanAkses(noIndukList) {
  const map = new Map();
  if (!noIndukList.length) return map;
  const list = await prisma.hakAksesKaryawan.findMany({
    where: {
      perusahaanId: { in: noIndukList }, jenisAkses: { in: HAK_AKSES_JENIS },
      // Hanya pemegang sekarang. Riwayat lama bukan PIC.
      urutan: 0,
      OR: [{ pegawaiId: { not: null } }, { kodePegawai: { not: null } }],
    },
    select: { perusahaanId: true, jenisAkses: true, kodePegawai: true, pegawai: { select: { prefix: true, userData: true, kode: true, nama: true } } },
  });
  for (const a of list) {
    const g = a.pegawai;
    // Pemegang lama tanpa Pegawai: kodenya tersimpan sebagai teks (mis. "RA").
    const inisial = g ? g.nama.split(/\s+/).filter(Boolean).slice(0, 2).map((k) => k[0]).join("").toUpperCase() : "";
    const kode = (g ? g.prefix || g.userData || g.kode || inisial : a.kodePegawai || "").trim();
    if (!kode) continue;
    if (!map.has(a.perusahaanId)) map.set(a.perusahaanId, {});
    const entry = map.get(a.perusahaanId);
    const daftar = entry[a.jenisAkses] ?? (entry[a.jenisAkses] = []);
    if (!daftar.includes(kode)) daftar.push(kode);
  }
  return map;
}

/** Kolom env/csr/tsm/epm untuk tiap baris (null bila tidak ada pemegang). */
async function tambahKolomAkses(rows) {
  const map = await singkatanAkses(rows.map((r) => r.noInduk));
  return rows.map((row) => {
    const a = map.get(row.noInduk) ?? {};
    return { ...row, env: a.ENV?.join(", ") ?? null, csr: a.CSR?.join(", ") ?? null, tsm: a.TSM?.join(", ") ?? null, epm: a.EPM?.join(", ") ?? null };
  });
}

/** Filter "punya saya": perusahaan yang salah satu aksesnya dipegang pegawai yang login. */
function saringMilikSaya(req) {
  if (req.query.milikSaya !== "1") return Prisma.empty;
  return Prisma.sql`AND EXISTS (SELECT 1 FROM "benefita"."HakAksesKaryawan" hm
    WHERE hm."perusahaanId" = p."0NO_INDUK" AND hm."urutan" = 0
      AND hm."pegawaiId" = ${req.user?.pegawaiId ?? "__tanpa_pegawai__"})`;
}

/**
 * Daftar perusahaan yang kategoriCpn-nya mengandung "ISO" (substring, case-insensitive,
 * posisi bebas — sama pendekatan kayak getPerusahaanTbkList). Sertakan juga:
 * - tahunPeringkat: digenerate dari tabel Proper (LEFT, gak wajib ada — beda dari
 *   getPerusahaanProperList yang mewajibkan)
 * - ENV/CSR/TSM/EPM: PIC (kode pegawai) dari HakAksesKaryawan per jenisAkses,
 *   diambil terpisah lewat Prisma (bukan raw SQL) biar gak perlu nebak-nebak
 *   qualifiedname tabel Pegawai/HakAksesKaryawan yang gak konsisten skemanya
 *   di migration lama.
 */
const getPerusahaanIsoList = async (req, res) => {
  try {
    const {
      page = 1,
      limit = 10,
      search = "",
      sort = "desc",
      liniBisnisId,
    } = req.query;

    const pageNumber = Math.max(1, parseInt(page, 10) || 1);
    const pageSize = Math.max(1, parseInt(limit, 10) || 10);
    const offset = (pageNumber - 1) * pageSize;
    const sortDirection =
      String(sort).toLowerCase() === "asc"
        ? Prisma.sql`ASC`
        : Prisma.sql`DESC`;
    const searchTerm = `%${search}%`;

    const parsedLiniBisnisId = parseInt(liniBisnisId, 10);
    const liniBisnisFilter = !isNaN(parsedLiniBisnisId)
      ? Prisma.sql`AND p."liniBisnisId" = ${parsedLiniBisnisId}`
      : Prisma.empty;

    const whereSql = Prisma.sql`
      p."kategoriCpn" ILIKE '%ISO%'
      AND (p."kategoriCpn" ILIKE ${searchTerm} OR p."1COMPANY" ILIKE ${searchTerm})
      ${liniBisnisFilter}
      ${saringMilikSaya(req)}
    `;

    const totalRows = await prisma.$queryRaw`
      SELECT COUNT(*)::int AS count
      FROM "benefita"."TabPerusahaan" p
      WHERE ${whereSql}
    `;
    const total = Number(totalRows[0]?.count ?? 0);

    const rows = await prisma.$queryRaw`
      SELECT
        p."0NO_INDUK" AS "noInduk",
        p."1COMPANY" AS "namaPerusahaan",
        p."2ALAMAT" AS "alamat",
        p."5TELP" AS "telp",
        p."updatter" AS "updatter",
        p."dateUpdate" AS "updateTerakhir",
        p."kategoriCpn" AS "kategoriCpn",
        lb."nama" AS "liniBisnis",
        tp."tahunPeringkat" AS "tahunPeringkat"
      FROM "benefita"."TabPerusahaan" p
      LEFT JOIN "benefita"."lini_bisnis" lb ON lb."id" = p."liniBisnisId"
      LEFT JOIN LATERAL (
        SELECT
          string_agg(
            'P' || (pr."tahun" - 2000) || ': ' || initcap(replace(pr."peringkat"::text, '_', ' ')),
            '; ' ORDER BY pr."tahun" DESC
          ) AS "tahunPeringkat",
          MAX(pr."tahun") AS "tahunTerakhir"
        FROM "benefita"."Proper" pr
        WHERE pr."noIndukPerusahaan" = p."0NO_INDUK"
      ) tp ON TRUE
      WHERE ${whereSql}
      ORDER BY tp."tahunTerakhir" ${sortDirection} NULLS LAST, p."1COMPANY" ASC
      LIMIT ${pageSize} OFFSET ${offset}
    `;

    const data = await tambahKolomAkses(rows);

    res.status(200).json({
      success: true,
      data,
      pagination: {
        total,
        totalPages: Math.ceil(total / pageSize),
        currentPage: pageNumber,
        pageSize,
      },
    });
  } catch (error) {
    console.error("Error fetching Perusahaan ISO list:", error);
    res.status(500).json({
      success: false,
      message: "An error occurred while fetching the data.",
    });
  }
};

/**
 * Daftar perusahaan yang difilter by Prioritas MA / Prioritas AE (field asli
 * TabPerusahaan.prioritasMa / prioritasAe). Data aslinya kotor — harusnya cuma
 * huruf A–E, tapi banyak yang kecampur tanggal/nama nyasar di belakang huruf
 * (misal "B250904", "BInhouseTraining"). Makanya filternya pakai startsWith
 * (prefix match), bukan exact match, biar "B" tetep nangkep varian kotor itu.
 * Kolom Kategori & Akun di UI lama DIHAPUS/DIKOMEN dulu — belum ketemu field
 * DB yang jadi sumbernya, daripada ngarang. ENV/CSR reuse pola PIC dari
 * HakAksesKaryawan sama kayak halaman ISO.
 */
const getPerusahaanPrioritasList = async (req, res) => {
  try {
    const {
      page = 1,
      limit = 10,
      search = "",
      prioritasMa,
      prioritasAe,
    } = req.query;

    const pageNumber = Math.max(1, parseInt(page, 10) || 1);
    const pageSize = Math.max(1, parseInt(limit, 10) || 10);
    const offset = (pageNumber - 1) * pageSize;

    const maLetter = PRIORITAS_LETTERS.includes(
      String(prioritasMa).toUpperCase(),
    )
      ? String(prioritasMa).toUpperCase()
      : null;
    const aeLetter = PRIORITAS_LETTERS.includes(
      String(prioritasAe).toUpperCase(),
    )
      ? String(prioritasAe).toUpperCase()
      : null;

    const whereClause = {
      AND: [
        maLetter
          ? { prioritasMa: { startsWith: maLetter, mode: "insensitive" } }
          : {},
        aeLetter
          ? { prioritasAe: { startsWith: aeLetter, mode: "insensitive" } }
          : {},
        search
          ? {
              OR: [
                { company: { contains: search, mode: "insensitive" } },
                { noInduk: { contains: search, mode: "insensitive" } },
              ],
            }
          : {},
      ],
    };

    const [total, rows] = await Promise.all([
      prisma.tabPerusahaan.count({ where: whereClause }),
      prisma.tabPerusahaan.findMany({
        where: whereClause,
        skip: offset,
        take: pageSize,
        orderBy: { company: "asc" },
        select: {
          noInduk: true,
          company: true,
          alamat: true,
          telp: true,
          email: true,
          prioritasMa: true,
          prioritasAe: true,
          updatter: true,
          dateUpdate: true,
        },
      }),
    ]);

    // PIC ENV/CSR — sama pola kayak getPerusahaanIsoList
    const noIndukList = rows.map((r) => r.noInduk);
    const aksesList =
      noIndukList.length > 0
        ? await prisma.hakAksesKaryawan.findMany({
            where: {
              perusahaanId: { in: noIndukList },
              jenisAkses: { in: ["ENV", "CSR"] },
              // PIC = pemegang sekarang saja, bukan langkah riwayat lama.
              urutan: 0,
            },
            select: {
              perusahaanId: true,
              jenisAkses: true,
              tanggalDibuat: true,
              pegawai: { select: { kode: true } },
            },
          })
        : [];

    const aksesMap = new Map();
    for (const item of aksesList) {
      if (!aksesMap.has(item.perusahaanId)) aksesMap.set(item.perusahaanId, {});
      const entry = aksesMap.get(item.perusahaanId);
      if (!entry[item.jenisAkses]) {
        entry[item.jenisAkses] = item.pegawai?.kode ?? null;
      }
    }

    const data = rows.map((row) => {
      const akses = aksesMap.get(row.noInduk) ?? {};
      return {
        noInduk: row.noInduk,
        namaPerusahaan: row.company,
        alamat: row.alamat,
        telp: row.telp,
        email: row.email,
        prioritasMa: prioritasHuruf(row.prioritasMa),
        prioritasAe: prioritasHuruf(row.prioritasAe),
        updatter: row.updatter,
        updateTerakhir: row.dateUpdate,
        env: akses.ENV ?? null,
        csr: akses.CSR ?? null,
      };
    });

    res.status(200).json({
      success: true,
      data,
      pagination: {
        total,
        totalPages: Math.ceil(total / pageSize),
        currentPage: pageNumber,
        pageSize,
      },
    });
  } catch (error) {
    console.error("Error fetching Perusahaan Prioritas list:", error);
    res.status(500).json({
      success: false,
      message: "An error occurred while fetching the data.",
    });
  }
};

// Ambil kode-kode singkat (mis. "EE", "MA", "SL") dari field `acc` yang
// formatnya "KODEtanggal; KODEtanggal-;..." — buat ditampilin sebagai badge.
const parseAccCodes = (acc) => {
  if (!acc) return [];
  return acc.match(/[A-Za-z]+(?=\d)/g) ?? [];
};

/**
 * Daftar perusahaan yang field `vendor`-nya keisi (bukan null, bukan string
 * kosong — data vendor di TabPerusahaan nyaris semuanya kosong, cuma segelintir
 * yang keisi beneran).
 */
const getPerusahaanVendorList = async (req, res) => {
  try {
    const { page = 1, limit = 10, search = "" } = req.query;

    const pageNumber = Math.max(1, parseInt(page, 10) || 1);
    const pageSize = Math.max(1, parseInt(limit, 10) || 10);
    const offset = (pageNumber - 1) * pageSize;

    const whereClause = {
      AND: [
        { vendor: { not: null, notIn: [""] } },
        search
          ? {
              OR: [
                { company: { contains: search, mode: "insensitive" } },
                { noInduk: { contains: search, mode: "insensitive" } },
              ],
            }
          : {},
      ],
    };

    const [total, rows] = await Promise.all([
      prisma.tabPerusahaan.count({ where: whereClause }),
      prisma.tabPerusahaan.findMany({
        where: whereClause,
        skip: offset,
        take: pageSize,
        orderBy: { company: "asc" },
        select: {
          noInduk: true,
          company: true,
          vendor: true,
          expiredVendor: true,
          acc: true,
        },
      }),
    ]);

    const data = rows.map((row) => ({
      noInduk: row.noInduk,
      namaPerusahaan: row.company,
      acc: parseAccCodes(row.acc),
      status: row.vendor,
      expired: row.expiredVendor,
    }));

    res.status(200).json({
      success: true,
      data,
      pagination: {
        total,
        totalPages: Math.ceil(total / pageSize),
        currentPage: pageNumber,
        pageSize,
      },
    });
  } catch (error) {
    console.error("Error fetching Perusahaan Vendor list:", error);
    res.status(500).json({
      success: false,
      message: "An error occurred while fetching the data.",
    });
  }
};

/**
 * Daftar SEMUA perusahaan, diurutkan berdasarkan alamat. Simpel — gak ada
 * filter khusus, cuma nampilin alamat kantor pusat + alamat factory + acc.
 */
const getPerusahaanByAlamatList = async (req, res) => {
  try {
    const { page = 1, limit = 10, search = "" } = req.query;

    const pageNumber = Math.max(1, parseInt(page, 10) || 1);
    const pageSize = Math.max(1, parseInt(limit, 10) || 10);
    const offset = (pageNumber - 1) * pageSize;

    const whereClause = {
      jenisInstansi: "PERUSAHAAN",
      ...(search
        ? {
            OR: [
              { company: { contains: search, mode: "insensitive" } },
              { noInduk: { contains: search, mode: "insensitive" } },
              { alamat: { contains: search, mode: "insensitive" } },
            ],
          }
        : {}),
    };

    const [total, rows] = await Promise.all([
      prisma.tabPerusahaan.count({ where: whereClause }),
      prisma.tabPerusahaan.findMany({
        where: whereClause,
        skip: offset,
        take: pageSize,
        orderBy: { alamat: "asc" },
        select: {
          noInduk: true,
          company: true,
          alamat: true,
          alamatFactory: true,
          acc: true,
        },
      }),
    ]);

    const data = rows.map((row) => ({
      noInduk: row.noInduk,
      namaPerusahaan: row.company,
      alamat: row.alamat,
      alamatFactory: row.alamatFactory,
      acc: parseAccCodes(row.acc)[0] ?? null,
    }));

    res.status(200).json({
      success: true,
      data,
      pagination: {
        total,
        totalPages: Math.ceil(total / pageSize),
        currentPage: pageNumber,
        pageSize,
      },
    });
  } catch (error) {
    console.error("Error fetching Perusahaan by Alamat list:", error);
    res.status(500).json({
      success: false,
      message: "An error occurred while fetching the data.",
    });
  }
};

/**
 * Opsi tahun (dari jadwal_training.tglMulai) buat filter "Peserta Terakhir"
 * di halaman Customer — dinamis dari data asli, bukan hardcode 2024/2025/2026.
 */
const getPelatihanTahunOptions = async (req, res) => {
  try {
    const rows = await prisma.$queryRaw`
      SELECT DISTINCT EXTRACT(YEAR FROM jt."tglMulai")::int AS tahun
      FROM "benefita"."jadwal_training" jt
      WHERE jt."tglMulai" IS NOT NULL
      ORDER BY tahun DESC
    `;
    res.status(200).json({
      success: true,
      data: rows.map((r) => r.tahun),
    });
  } catch (error) {
    console.error("Error fetching Pelatihan Tahun options:", error);
    res.status(500).json({
      success: false,
      message: "An error occurred while fetching the data.",
    });
  }
};

/**
 * Daftar SEMUA perusahaan (bukan cuma yang punya training — semua tetep
 * muncul, yang belum pernah training tampilin dash). Sertakan pelatihan
 * pertama & terakhir (dari jadwal_training via peserta_training), rating
 * PROPER (tabel Proper), dan PIC ENV/CSR/TSM/EPM (HakAksesKaryawan) — reuse
 * pola yang sama kayak halaman ISO/Prioritas.
 */
const getPerusahaanCustomerList = async (req, res) => {
  try {
    const { page = 1, limit = 10, search = "", tahun } = req.query;

    const pageNumber = Math.max(1, parseInt(page, 10) || 1);
    const pageSize = Math.max(1, parseInt(limit, 10) || 10);
    const offset = (pageNumber - 1) * pageSize;
    const searchTerm = `%${search}%`;
    const parsedTahun = parseInt(tahun, 10);
    const tahunFilter = !isNaN(parsedTahun)
      ? Prisma.sql`AND EXTRACT(YEAR FROM last."tglMulai")::int = ${parsedTahun}`
      : Prisma.empty;

    const whereSql = Prisma.sql`
      p."jenisInstansi" = 'PERUSAHAAN'
      AND (p."1COMPANY" ILIKE ${searchTerm} OR p."0NO_INDUK" ILIKE ${searchTerm})
    `;

    const totalRows = await prisma.$queryRaw`
      SELECT COUNT(*)::int AS count
      FROM "benefita"."TabPerusahaan" p
      LEFT JOIN LATERAL (
        SELECT jt."tglMulai"
        FROM "benefita"."peserta_training" pt
        JOIN "benefita"."jadwal_training" jt ON jt."noJadwal" = pt."noJadwal"
        WHERE pt."noIndukPerusahaan" = p."0NO_INDUK" AND jt."tglMulai" IS NOT NULL
        ORDER BY jt."tglMulai" DESC LIMIT 1
      ) last ON TRUE
      WHERE ${whereSql} ${tahunFilter}
    `;
    const total = Number(totalRows[0]?.count ?? 0);

    const rows = await prisma.$queryRaw`
      SELECT
        p."0NO_INDUK" AS "noInduk",
        p."1COMPANY" AS "namaPerusahaan",
        tp."tahunPeringkat" AS "tahunPeringkat",
        first."tglMulai" AS "pertamaTglMulai",
        first."tglSelesai" AS "pertamaTglSelesai",
        last."tglMulai" AS "terakhirTglMulai",
        last."tglSelesai" AS "terakhirTglSelesai"
      FROM "benefita"."TabPerusahaan" p
      LEFT JOIN LATERAL (
        SELECT jt."tglMulai", jt."tglSelesai"
        FROM "benefita"."peserta_training" pt
        JOIN "benefita"."jadwal_training" jt ON jt."noJadwal" = pt."noJadwal"
        WHERE pt."noIndukPerusahaan" = p."0NO_INDUK" AND jt."tglMulai" IS NOT NULL
        ORDER BY jt."tglMulai" ASC LIMIT 1
      ) first ON TRUE
      LEFT JOIN LATERAL (
        SELECT jt."tglMulai", jt."tglSelesai"
        FROM "benefita"."peserta_training" pt
        JOIN "benefita"."jadwal_training" jt ON jt."noJadwal" = pt."noJadwal"
        WHERE pt."noIndukPerusahaan" = p."0NO_INDUK" AND jt."tglMulai" IS NOT NULL
        ORDER BY jt."tglMulai" DESC LIMIT 1
      ) last ON TRUE
      LEFT JOIN LATERAL (
        SELECT string_agg(
          'P' || (pr."tahun" - 2000) || ': ' || initcap(replace(pr."peringkat"::text, '_', ' ')),
          '; ' ORDER BY pr."tahun" DESC
        ) AS "tahunPeringkat"
        FROM "benefita"."Proper" pr
        WHERE pr."noIndukPerusahaan" = p."0NO_INDUK"
      ) tp ON TRUE
      WHERE ${whereSql} ${tahunFilter}
      ORDER BY last."tglMulai" DESC NULLS LAST, p."1COMPANY" ASC
      LIMIT ${pageSize} OFFSET ${offset}
    `;

    const noIndukList = rows.map((r) => r.noInduk);
    const aksesList =
      noIndukList.length > 0
        ? await prisma.hakAksesKaryawan.findMany({
            where: {
              perusahaanId: { in: noIndukList },
              jenisAkses: { in: HAK_AKSES_JENIS },
              // PIC = pemegang sekarang saja, bukan langkah riwayat lama.
              urutan: 0,
            },
            select: {
              perusahaanId: true,
              jenisAkses: true,
              tanggalDibuat: true,
              pegawai: { select: { kode: true } },
            },
          })
        : [];

    const aksesMap = new Map();
    for (const item of aksesList) {
      if (!aksesMap.has(item.perusahaanId)) aksesMap.set(item.perusahaanId, {});
      const entry = aksesMap.get(item.perusahaanId);
      if (!entry[item.jenisAkses]) {
        entry[item.jenisAkses] = item.pegawai?.kode ?? null;
      }
    }

    const data = rows.map((row) => {
      const akses = aksesMap.get(row.noInduk) ?? {};
      return {
        noInduk: row.noInduk,
        namaPerusahaan: row.namaPerusahaan,
        env: akses.ENV ?? null,
        csr: akses.CSR ?? null,
        tsm: akses.TSM ?? null,
        epm: akses.EPM ?? null,
        proper: row.tahunPeringkat,
        pelatihanPertama: {
          tglMulai: row.pertamaTglMulai,
          tglSelesai: row.pertamaTglSelesai,
        },
        pelatihanTerakhir: {
          tglMulai: row.terakhirTglMulai,
          tglSelesai: row.terakhirTglSelesai,
        },
      };
    });

    res.status(200).json({
      success: true,
      data,
      pagination: {
        total,
        totalPages: Math.ceil(total / pageSize),
        currentPage: pageNumber,
        pageSize,
      },
    });
  } catch (error) {
    console.error("Error fetching Perusahaan Customer list:", error);
    res.status(500).json({
      success: false,
      message: "An error occurred while fetching the data.",
    });
  }
};

module.exports = {
  getTabPerusahaanList,
  searchDatabaseSuggestions,
  createTabPerusahaan,
  getOnePerusahaan,
  getPerusahaanTbkList,
  getPerusahaanProperList,
  getPerusahaanIsoList,
  getPerusahaanVendorList,
  getPerusahaanPrioritasList,
  getPerusahaanByAlamatList,
  getPelatihanTahunOptions,
  getPerusahaanCustomerList,
  updatePerusahaan,
  getContactPersonList,
  createContactPerson,
  updateContactPerson,
  deleteContactPerson,
  getOneContactPerson,
  ...require("./perusahaan-daily.controller"),
  getHakAksesPerusahaan,
  editHakAksesPerusahaan,
  getLogPerusahaan,
  createPosPerusahaan,
  getPosPerusahaan,
  updatePosPerusahaan,
  deletePosPerusahaan,
  createPenawaran,
  getPenawaran,
  getPenawaranById,
  updatePenawaran,
  deletePenawaran,
  createPermohonanHakAkses,
  getPermohonanHakAkses,
  updateStatusPermohonan,
  getLogPerubahanSummary,
  getProperByTahun,
  getLiniBisnis,
};

// Taruh ini di bagian atas file controller lo
/**
 * Lepas hak akses milik sendiri pada satu perusahaan. Tanpa persetujuan.
 * Riwayat tidak dihapus: langkah lama digeser mundur, lalu dipasang langkah
 * baru berstatus kosong di urutan 0. Dicatat juga di riwayat perubahan.
 */
const lepasHakAksesSaya = async (req, res) => {
  try {
    const { noInduk, jenisAkses } = req.params;
    if (!["ENV", "CSR", "TSM", "EPM"].includes(jenisAkses)) {
      return res.status(400).json({ message: "Jenis akses tidak valid." });
    }
    const pegawaiId = req.user?.pegawaiId;
    if (!pegawaiId) return res.status(400).json({ message: "Akun belum terhubung ke pegawai." });

    const userName = await getEditorName(req);
    const hasil = await prisma.$transaction(async (tx) => {
      const sekarang = await tx.hakAksesKaryawan.findFirst({
        where: { perusahaanId: noInduk, jenisAkses, urutan: 0 },
        include: { pegawai: { select: { id: true, nama: true } } },
      });
      if (sekarang?.pegawaiId !== pegawaiId) return null;

      await tx.hakAksesKaryawan.updateMany({
        where: { perusahaanId: noInduk, jenisAkses },
        data: { urutan: { increment: 1 } },
      });
      await tx.hakAksesKaryawan.create({
        data: {
          perusahaanId: noInduk,
          jenisAkses,
          pegawaiId: null,
          status: STATUS_KOSONG,
          tanggalDibuat: new Date(),
          urutan: 0,
        },
      });
      await tx.logPerubahanPerusahaan.create({
        data: {
          perusahaanId: noInduk,
          field: `AKSES_${jenisAkses}`,
          dataLama: sekarang.pegawai?.nama ?? "KOSONG",
          dataBaru: "KOSONG",
          diubahOleh: userName,
        },
      });
      return true;
    });
    if (!hasil) return res.status(404).json({ message: `Anda tidak memegang akses ${jenisAkses} di perusahaan ini.` });
    return res.json({ message: `Hak akses ${jenisAkses} berhasil dilepas.` });
  } catch (err) {
    console.error("[lepasHakAksesSaya]", err);
    return res.status(500).json({ message: "Gagal melepas hak akses." });
  }
};

const getEditorName = async (req) => {
  try {
    const userId = req.user?.userId;

    if (!userId) return "system";

    const userWithPegawai = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        pegawai: {
          select: { nama: true },
        },
      },
    });

    return userWithPegawai?.pegawai?.nama || "system";
  } catch (error) {
    console.error("Error in getEditorName:", error);
    return "system";
  }
};

// Daftar semua enum Peringkat (sesuai schema)
const ALL_PERINGKAT = [
  "EMAS",
  "HIJAU",
  "BIRU",
  "MERAH",
  "HITAM",
  "DITUNDA",
  "MASALAH",
  "TUTUP",
  "DITANGGUHKAN",
  "MERAH_MUDA",
];

module.exports.lepasHakAksesSaya = lepasHakAksesSaya;
