/**
 * Menu BDO & Aktivitas: ASAP dan Tugas.
 *
 * Aturan tampilan, diminta pemilik repositori:
 *
 *   SUPER_ADMIN melihat semuanya. Selain itu, seseorang hanya melihat
 *   baris yang menyangkut dirinya sendiri — sebagai tujuan atau pembuat
 *   saran ASAP, dan sebagai PIC atau penerima laporan pada Tugas.
 *
 * Penyaringan itu dipasang di query, bukan di frontend, supaya tidak bisa
 * dilewati dengan memanggil endpoint langsung.
 */
const { PrismaClient } = require("@prisma/client");

const prisma = new PrismaClient();

const SUPER_ADMIN = "SUPER_ADMIN";

/**
 * Potongan `where` yang membatasi baris ke pegawai yang sedang login.
 * Mengembalikan null bila pengguna berhak melihat semuanya.
 *
 * Pengguna tanpa pegawaiId sengaja tidak diberi akses apa pun selain
 * lewat SUPER_ADMIN: tanpa itu tidak ada cara memastikan baris mana yang
 * miliknya.
 */
function batasMilik(req, kolom) {
  if (req.user?.role === SUPER_ADMIN) return null;

  const pegawaiId = req.user?.pegawaiId ?? null;
  return { OR: kolom.map((k) => ({ [k]: pegawaiId })) };
}

/** Gabung batas kepemilikan dengan saringan lain tanpa saling menimpa. */
function gabungWhere(batas, lain) {
  const isi = [batas, ...lain].filter(Boolean);
  if (isi.length === 0) return {};
  return isi.length === 1 ? isi[0] : { AND: isi };
}

const angka = (v, bawaan) => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : bawaan;
};

const PEGAWAI_RINGKAS = { select: { id: true, nama: true, userData: true } };
const PERUSAHAAN_RINGKAS = { select: { noInduk: true, company: true } };

// ───────────────────────────── ASAP ─────────────────────────────

const ASAP_RELASI = {
  kirimKe: PEGAWAI_RINGKAS,
  pembuat: PEGAWAI_RINGKAS,
  perusahaan: PERUSAHAAN_RINGKAS,
};

const getAsap = async (req, res) => {
  try {
    const page = angka(req.query.page, 1);
    const limit = Math.min(angka(req.query.limit, 200), 1000);
    const search = String(req.query.search ?? "").trim();
    const kategori = String(req.query.kategori ?? "").trim().toUpperCase();
    const status = String(req.query.status ?? "").trim().toLowerCase();

    const saringan = [];
    if (search) {
      saringan.push({
        OR: [
          { saran: { contains: search, mode: "insensitive" } },
          { kirimKeNama: { contains: search, mode: "insensitive" } },
          { perusahaan: { company: { contains: search, mode: "insensitive" } } },
          { perusahaanId: { contains: search, mode: "insensitive" } },
        ],
      });
    }
    if (kategori) saringan.push({ kategori });
    if (status === "berjalan") saringan.push({ selesai: false });
    if (status === "selesai") saringan.push({ selesai: true });

    const where = gabungWhere(
      batasMilik(req, ["kirimKeId", "dibuatOleh"]),
      saringan,
    );

    const [data, total] = await Promise.all([
      prisma.asap.findMany({
        where,
        include: ASAP_RELASI,
        orderBy: { tanggal: "desc" },
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.asap.count({ where }),
    ]);

    return res.status(200).json({
      data,
      pagination: { page, limit, total, totalPage: Math.ceil(total / limit) },
    });
  } catch (err) {
    console.error("[getAsap error]", err);
    return res.status(500).json({ message: "Terjadi kesalahan server." });
  }
};

const createAsap = async (req, res) => {
  try {
    const { saran, perusahaanId, kategori, kirimKeId, tanggal } = req.body;

    if (!saran || !String(saran).trim()) {
      return res.status(400).json({ message: "Saran wajib diisi." });
    }

    const kirimKe = kirimKeId
      ? await prisma.pegawai.findUnique({
          where: { id: kirimKeId },
          select: { id: true, nama: true },
        })
      : null;
    if (kirimKeId && !kirimKe) {
      return res.status(400).json({ message: "Pegawai tujuan tidak ditemukan." });
    }

    const asap = await prisma.asap.create({
      data: {
        saran: String(saran).trim(),
        perusahaanId: perusahaanId || null,
        kategori: kategori || null,
        kirimKeId: kirimKe?.id ?? null,
        kirimKeNama: kirimKe?.nama ?? null,
        tanggal: tanggal ? new Date(tanggal) : new Date(),
        dibuatOleh: req.user?.pegawaiId ?? null,
      },
      include: ASAP_RELASI,
    });

    return res.status(201).json(asap);
  } catch (err) {
    console.error("[createAsap error]", err);
    return res.status(500).json({ message: "Terjadi kesalahan server." });
  }
};

const updateAsap = async (req, res) => {
  try {
    const { id } = req.params;
    const { saran, perusahaanId, kategori, kirimKeId, tanggal, selesai } =
      req.body;

    // Dicari lewat batas kepemilikan yang sama dengan daftar, supaya
    // orang lain tidak bisa mengubah baris yang bukan miliknya hanya
    // dengan menebak id.
    const ada = await prisma.asap.findFirst({
      where: gabungWhere(batasMilik(req, ["kirimKeId", "dibuatOleh"]), [{ id }]),
      select: { id: true },
    });
    if (!ada) return res.status(404).json({ message: "ASAP tidak ditemukan." });

    const data = {};
    if (saran !== undefined) data.saran = String(saran).trim();
    if (perusahaanId !== undefined) data.perusahaanId = perusahaanId || null;
    if (kategori !== undefined) data.kategori = kategori || null;
    if (tanggal !== undefined) data.tanggal = new Date(tanggal);
    if (selesai !== undefined) data.selesai = Boolean(selesai);
    if (kirimKeId !== undefined) {
      const kirimKe = kirimKeId
        ? await prisma.pegawai.findUnique({
            where: { id: kirimKeId },
            select: { id: true, nama: true },
          })
        : null;
      if (kirimKeId && !kirimKe) {
        return res
          .status(400)
          .json({ message: "Pegawai tujuan tidak ditemukan." });
      }
      data.kirimKeId = kirimKe?.id ?? null;
      data.kirimKeNama = kirimKe?.nama ?? null;
    }

    const asap = await prisma.asap.update({
      where: { id },
      data,
      include: ASAP_RELASI,
    });
    return res.status(200).json(asap);
  } catch (err) {
    console.error("[updateAsap error]", err);
    return res.status(500).json({ message: "Terjadi kesalahan server." });
  }
};

const deleteAsap = async (req, res) => {
  try {
    const { id } = req.params;
    const ada = await prisma.asap.findFirst({
      where: gabungWhere(batasMilik(req, ["kirimKeId", "dibuatOleh"]), [{ id }]),
      select: { id: true },
    });
    if (!ada) return res.status(404).json({ message: "ASAP tidak ditemukan." });

    await prisma.asap.delete({ where: { id } });
    return res.status(200).json({ message: "ASAP berhasil dihapus." });
  } catch (err) {
    console.error("[deleteAsap error]", err);
    return res.status(500).json({ message: "Terjadi kesalahan server." });
  }
};

// ───────────────────────────── Tugas ─────────────────────────────

const TUGAS_RELASI = {
  pic: PEGAWAI_RINGKAS,
  penerima: PEGAWAI_RINGKAS,
  perusahaan: PERUSAHAAN_RINGKAS,
};

const getTugas = async (req, res) => {
  try {
    const page = angka(req.query.page, 1);
    const limit = Math.min(angka(req.query.limit, 200), 1000);
    const search = String(req.query.search ?? "").trim();
    const status = String(req.query.status ?? "").trim().toLowerCase();

    const saringan = [];
    if (search) {
      saringan.push({
        OR: [
          { kegiatan: { contains: search, mode: "insensitive" } },
          { picNama: { contains: search, mode: "insensitive" } },
          { penerimaNama: { contains: search, mode: "insensitive" } },
        ],
      });
    }
    if (status === "berjalan") saringan.push({ selesai: false });
    if (status === "selesai") saringan.push({ selesai: true });

    const where = gabungWhere(batasMilik(req, ["picId", "penerimaId"]), saringan);

    const [data, total] = await Promise.all([
      prisma.tugas.findMany({
        where,
        include: TUGAS_RELASI,
        orderBy: [{ selesai: "asc" }, { dueDate: "asc" }, { tanggalInput: "desc" }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.tugas.count({ where }),
    ]);

    return res.status(200).json({
      data,
      pagination: { page, limit, total, totalPage: Math.ceil(total / limit) },
    });
  } catch (err) {
    console.error("[getTugas error]", err);
    return res.status(500).json({ message: "Terjadi kesalahan server." });
  }
};

/** Ambil nama pegawai sekaligus memastikan id-nya benar. */
async function ambilPegawai(id) {
  if (!id) return { ok: true, pegawai: null };
  const pegawai = await prisma.pegawai.findUnique({
    where: { id },
    select: { id: true, nama: true },
  });
  return { ok: Boolean(pegawai), pegawai };
}

const createTugas = async (req, res) => {
  try {
    const {
      kegiatan,
      picId,
      penerimaId,
      perusahaanId,
      kategori,
      dueDate,
      tanggalInput,
    } = req.body;

    if (!kegiatan || !String(kegiatan).trim()) {
      return res.status(400).json({ message: "Kegiatan wajib diisi." });
    }

    const pic = await ambilPegawai(picId);
    if (!pic.ok) return res.status(400).json({ message: "PIC tidak ditemukan." });

    const penerima = await ambilPegawai(penerimaId);
    if (!penerima.ok) {
      return res.status(400).json({ message: "Penerima laporan tidak ditemukan." });
    }

    const tugas = await prisma.tugas.create({
      data: {
        kegiatan: String(kegiatan).trim(),
        perusahaanId: perusahaanId || null,
        kategori: kategori || null,
        picId: pic.pegawai?.id ?? null,
        picNama: pic.pegawai?.nama ?? null,
        penerimaId: penerima.pegawai?.id ?? null,
        penerimaNama: penerima.pegawai?.nama ?? null,
        tanggalInput: tanggalInput ? new Date(tanggalInput) : new Date(),
        dueDate: dueDate ? new Date(dueDate) : null,
      },
      include: TUGAS_RELASI,
    });

    return res.status(201).json(tugas);
  } catch (err) {
    console.error("[createTugas error]", err);
    return res.status(500).json({ message: "Terjadi kesalahan server." });
  }
};

const updateTugas = async (req, res) => {
  try {
    const { id } = req.params;
    const ada = await prisma.tugas.findFirst({
      where: gabungWhere(batasMilik(req, ["picId", "penerimaId"]), [{ id }]),
      select: { id: true },
    });
    if (!ada) return res.status(404).json({ message: "Tugas tidak ditemukan." });

    const {
      kegiatan,
      picId,
      penerimaId,
      perusahaanId,
      kategori,
      dueDate,
      selesai,
    } = req.body;

    const data = {};
    if (kegiatan !== undefined) data.kegiatan = String(kegiatan).trim();
    if (perusahaanId !== undefined) data.perusahaanId = perusahaanId || null;
    if (kategori !== undefined) data.kategori = kategori || null;
    if (dueDate !== undefined) data.dueDate = dueDate ? new Date(dueDate) : null;
    if (selesai !== undefined) data.selesai = Boolean(selesai);

    if (picId !== undefined) {
      const pic = await ambilPegawai(picId);
      if (!pic.ok) return res.status(400).json({ message: "PIC tidak ditemukan." });
      data.picId = pic.pegawai?.id ?? null;
      data.picNama = pic.pegawai?.nama ?? null;
    }
    if (penerimaId !== undefined) {
      const penerima = await ambilPegawai(penerimaId);
      if (!penerima.ok) {
        return res
          .status(400)
          .json({ message: "Penerima laporan tidak ditemukan." });
      }
      data.penerimaId = penerima.pegawai?.id ?? null;
      data.penerimaNama = penerima.pegawai?.nama ?? null;
    }

    const tugas = await prisma.tugas.update({
      where: { id },
      data,
      include: TUGAS_RELASI,
    });
    return res.status(200).json(tugas);
  } catch (err) {
    console.error("[updateTugas error]", err);
    return res.status(500).json({ message: "Terjadi kesalahan server." });
  }
};

const deleteTugas = async (req, res) => {
  try {
    const { id } = req.params;
    const ada = await prisma.tugas.findFirst({
      where: gabungWhere(batasMilik(req, ["picId", "penerimaId"]), [{ id }]),
      select: { id: true },
    });
    if (!ada) return res.status(404).json({ message: "Tugas tidak ditemukan." });

    await prisma.tugas.delete({ where: { id } });
    return res.status(200).json({ message: "Tugas berhasil dihapus." });
  } catch (err) {
    console.error("[deleteTugas error]", err);
    return res.status(500).json({ message: "Terjadi kesalahan server." });
  }
};

// ─────────────────────────── Pengingat ───────────────────────────

/**
 * Berapa hari sebuah saran ASAP masih dianggap menunggu ditindaklanjuti.
 *
 * tabASAP tidak punya penanda selesai sama sekali, jadi tanpa batas ini
 * seluruh 3.693 saran sejak 2014 ikut muncul sebagai pengingat — 767 di
 * antaranya milik satu orang. Pop-up seperti itu tidak terbaca.
 *
 * Batasnya aman karena alur kerjanya memang begitu: setiap saran yang
 * dibuat setahun terakhir sudah punya sambungId, artinya sudah menjadi
 * Tugas, dan Tugas itulah yang menyimpan status selesai yang sebenarnya.
 */
const HARI_ASAP_MENUNGGU = 30;

/**
 * Dipakai pop-up pengingat di dashboard. Isinya hanya milik pengguna yang
 * sedang login — termasuk untuk SUPER_ADMIN, karena yang diingatkan adalah
 * pekerjaan orangnya sendiri, bukan pekerjaan satu kantor.
 *
 * Tugas yang muncul adalah yang belum selesai. ASAP yang muncul hanya yang
 * belum menjadi Tugas dan masih baru, lihat HARI_ASAP_MENUNGGU.
 */
const getPengingat = async (req, res) => {
  try {
    const pegawaiId = req.user?.pegawaiId ?? null;
    if (!pegawaiId) {
      return res.status(200).json({ tugas: [], asap: [], total: 0 });
    }

    const [tugas, asap] = await Promise.all([
      prisma.tugas.findMany({
        where: {
          selesai: false,
          OR: [{ picId: pegawaiId }, { penerimaId: pegawaiId }],
        },
        include: TUGAS_RELASI,
        orderBy: [{ dueDate: "asc" }, { tanggalInput: "desc" }],
        take: 50,
      }),
      prisma.asap.findMany({
        where: {
          selesai: false,
          kirimKeId: pegawaiId,
          sambungId: null,
          tanggal: {
            gte: new Date(Date.now() - HARI_ASAP_MENUNGGU * 86400000),
          },
        },
        include: ASAP_RELASI,
        orderBy: { tanggal: "desc" },
        take: 50,
      }),
    ]);

    return res.status(200).json({
      tugas,
      asap,
      total: tugas.length + asap.length,
    });
  } catch (err) {
    console.error("[getPengingat error]", err);
    return res.status(500).json({ message: "Terjadi kesalahan server." });
  }
};

/**
 * Daftar pegawai untuk dropdown PIC dan penerima laporan.
 *
 * Tidak memakai /user/dropdown/sales karena yang itu khusus Account
 * Executive, sedangkan PIC tugas juga diisi pegawai non-AE — penerima
 * laporan pada data lama bahkan seorang Director.
 */
const getPegawaiOpsi = async (_req, res) => {
  try {
    const pegawai = await prisma.pegawai.findMany({
      where: { statusAktif: true },
      select: { id: true, nama: true, userData: true, jabatan: true },
      orderBy: { nama: "asc" },
    });
    return res.status(200).json({ data: pegawai });
  } catch (err) {
    console.error("[getPegawaiOpsi error]", err);
    return res.status(500).json({ message: "Terjadi kesalahan server." });
  }
};

module.exports = {
  getPegawaiOpsi,
  getAsap,
  createAsap,
  updateAsap,
  deleteAsap,
  getTugas,
  createTugas,
  updateTugas,
  deleteTugas,
  getPengingat,
};
