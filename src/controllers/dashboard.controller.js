const prisma = require("../lib/prisma");

/**
 * Jumlah perusahaan yang akunnya dipegang tiap pegawai SEKARANG, per bidang.
 *
 * Inilah sumber kolom ENV/CSR/TSM/EPM pada Monitoring Aktivitas Marketing.
 * Sebelumnya kolom itu menghitung DailyActivity bulan berjalan menurut
 * kategori, sehingga hasilnya puluhan — padahal web lama menampilkan
 * ratusan, karena yang dihitung adalah portofolio perusahaan.
 *
 * Sumbernya HakAksesKaryawan, bukan lagi teks TabPerusahaan.acc. Mengurai
 * teks itu sendiri salah dua kali: token status MA/MU/AM bukan kode pegawai
 * sehingga "MA" terhitung puluhan ribu perusahaan milik Mulyadi Afmar, dan
 * hanya token terdepan yang terbaca padahal kolomnya riwayat. Tabel sudah
 * menyimpan riwayat itu dengan benar; urutan 0 adalah keadaan sekarang.
 *
 * Hasil: { "EE": { env, csr, tsm, epm }, ... } dikunci Pegawai.userData.
 */
// Sembilan AE yang dipantau di dashboard, urut sesuai permintaan. Mulyadi
// (MA) seorang Direktur/SUPER_ADMIN, tetap ikut karena memegang akun.
const KODE_AE_DIPANTAU = [
  "MA", // Mulyadi Afmar
  "EE", // Eni Endri Yeni
  "SL", // Sylvania Permata Sari
  "NW", // Nuriyah Wulandari
  "RQ", // Muhammad Rifqi Pambudi
  "GE", // Gempita Erlintiana
  "FA", // Nurul Fadila Arista
  "CF", // Calvin Vadhya Fajar
  "RN", // Moch Rifqy Nurfaza
];

const hitungPortofolioAkun = async () => {
  const rows = await prisma.$queryRaw`
    SELECT upper(trim(g."userData")) AS kode, lower(h."jenisAkses") AS bidang,
           count(*)::int AS jumlah
      FROM "benefita"."HakAksesKaryawan" h
      JOIN "benefita"."Pegawai" g ON g.id = h."pegawaiId"
     WHERE h."urutan" = 0 AND NULLIF(trim(g."userData"), '') IS NOT NULL
       AND h."perusahaanId" LIKE 'PR%'
     GROUP BY 1, 2`;

  const hasil = {};
  for (const r of rows) {
    if (!["env", "csr", "tsm", "epm"].includes(r.bidang)) continue;
    hasil[r.kode] ??= { env: 0, csr: 0, tsm: 0, epm: 0 };
    hasil[r.kode][r.bidang] = r.jumlah;
  }
  return hasil;
};

// ponytail: target tetap 20 daily per AE per hari (label kartu dashboard);
// pindahkan ke tabel pengaturan kalau angkanya mulai berubah-ubah.
const TARGET_HARIAN = 20;
const HARI_MS = 24 * 60 * 60 * 1000;
/** "YYYY-MM-DD" kalender WIB, format yang sama dengan DailyActivity.tanggal. */
const tglWib = (ms) => wibCalendarDate(ms).toISOString().slice(0, 10);

/**
 * Hitungan chart dari daftar daily (tanggal "YYYY-MM-DD"), relatif ke `sekarangMs`:
 * hariIni, mingguan = 4 jendela 7 hari bergulir (terlama dulu, terakhir berakhir hari ini),
 * tren = 30 hari terakhir per tanggal.
 */
const hitungTrenDaily = (daftarTanggal, sekarangMs) => {
  const mundur = (n) => tglWib(sekarangMs - n * HARI_MS);
  const perTgl = {};
  for (const t of daftarTanggal) perTgl[t] = (perTgl[t] || 0) + 1;
  const jumlah = (dari, sampai) => {
    let n = 0;
    for (let i = dari; i >= sampai; i--) n += perTgl[mundur(i)] || 0;
    return n;
  };
  return {
    hariIni: perTgl[mundur(0)] || 0,
    mingguan: [jumlah(27, 21), jumlah(20, 14), jumlah(13, 7), jumlah(6, 0)],
    tren: Array.from({ length: 30 }, (_, i) => {
      const tanggal = mundur(29 - i);
      return { tanggal, val: perTgl[tanggal] || 0 };
    }),
  };
};

const HARI_KERJA = ["senin", "selasa", "rabu", "kamis", "jumat"];
/** Tanggal WIB Senin–Jumat minggu berjalan, "YYYY-MM-DD". Minggu = akhir pekan. */
const mingguKerja = (sekarangMs) => {
  const sejakSenin = (wibCalendarDate(sekarangMs).getUTCDay() + 6) % 7;
  return HARI_KERJA.map((_, i) => tglWib(sekarangMs + (i - sejakSenin) * HARI_MS));
};

const kodeAE = (teks) => (teks || "").trim().toUpperCase();

const getMarketingActivity = async (req, res) => {
  try {
    const sekarangMs = Date.now();
    const tanggalHarian = mingguKerja(sekarangMs);
    const kiniWib = wibCalendarDate(sekarangMs);
    const thn = kiniWib.getUTCFullYear();
    const bln = kiniWib.getUTCMonth();
    // Tiga bulan terakhir (termasuk bulan berjalan), batas bulan kalender WIB.
    const tigaBulan = [2, 1, 0].map((m) => {
      const awal = startOfWibMonth(thn, bln - m);
      return { awal, akhir: startOfWibMonth(thn, bln - m + 1), label: BULAN_PENDEK_ID[wibCalendarDate(awal).getUTCMonth()] };
    });

    const marketingUsers = await prisma.user.findMany({
      where: { pegawai: { statusAktif: true, userData: { in: KODE_AE_DIPANTAU } } },
      include: { pegawai: true },
    });

    // Urutkan seperti daftar yang diminta, bukan urutan hasil query.
    marketingUsers.sort(
      (a, b) =>
        KODE_AE_DIPANTAU.indexOf(a.pegawai.userData) -
        KODE_AE_DIPANTAU.indexOf(b.pegawai.userData),
    );

    const pegawaiIds = marketingUsers.map((u) => u.pegawaiId);

    const [weekActivities, portofolio, jadwalList, updatePerNama] = await Promise.all([
      // 30 hari ke belakang sudah mencakup Senin–Jumat minggu ini.
      prisma.dailyActivity.findMany({
        where: {
          pegawaiId: { in: pegawaiIds },
          tanggal: { gte: tglWib(sekarangMs - 29 * HARI_MS) },
        },
        select: { pegawaiId: true, tanggal: true },
      }),
      hitungPortofolioAkun(),
      prisma.jadwalTraining.findMany({
        where: {
          ...JADWAL_PUBLIK_AKTIF,
          tglMulai: { gte: tigaBulan[0].awal, lt: tigaBulan[2].akhir },
        },
        select: { tglMulai: true, peserta: { select: { accExecutive: true, status: true } } },
      }),
      // Kolom UPDATE DATA: log perubahan data perusahaan bulan ini.
      // diubahOleh menyimpan NAMA pegawai.
      prisma.logPerubahanPerusahaan.groupBy({
        by: ["diubahOleh"],
        where: { tanggal: { gte: tigaBulan[2].awal } },
        _count: { _all: true },
      }),
    ]);
    const jumlahUpdate = Object.fromEntries(updatePerNama.map((r) => [r.diubahOleh, r._count._all]));

    const data = marketingUsers.map((u) => {
      const { pegawai } = u;

      const milikAE = weekActivities.filter((a) => a.pegawaiId === pegawai.id);
      const harian = Object.fromEntries(
        HARI_KERJA.map((hari, i) => [hari, milikAE.filter((a) => a.tanggal === tanggalHarian[i]).length]),
      );

      // Kolom ENV/CSR/TSM/EPM adalah jumlah PERUSAHAAN yang akunnya
      // dipegang AE ini per bidang, bukan jumlah daily. Lihat
      // hitungPortofolioAkun().
      const kode = kodeAE(pegawai.userData);
      const kategori = portofolio[kode] ?? { env: 0, csr: 0, tsm: 0, epm: 0 };

      // PesertaTraining.accExecutive menyimpan KODE AE (SL, EE, NW, ...),
      // bukan nama lengkap. Versi lama membandingkannya dengan pegawai.nama,
      // yang tidak pernah cocok, sehingga Fix dan Ten selalu nol.
      // Jumlah PESERTA milik AE ini per bulan menurut status peserta
      // (sama dengan kolom Ten/Fix kalender). Dulu yang dihitung status
      // jadwal "TENTATIF", yang tidak pernah dipakai, jadi TEN selalu 0.
      const bulanan = { label: tigaBulan.map((b) => b.label), ten: [0, 0, 0], fix: [0, 0, 0] };
      jadwalList.forEach((j) => {
        if (!kode) return;
        const i = tigaBulan.findIndex((b) => j.tglMulai >= b.awal && j.tglMulai < b.akhir);
        if (i < 0) return;
        for (const p of j.peserta) {
          if (kodeAE(p.accExecutive) !== kode) continue;
          const st = kodeAE(p.status);
          if (st === "FIX") bulanan.fix[i]++;
          else if (st === "TENTATIF") bulanan.ten[i]++;
        }
      });

      const { hariIni, mingguan } = hitungTrenDaily(milikAE.map((a) => a.tanggal), sekarangMs);

      return {
        initial: pegawai.nama.charAt(0).toUpperCase(),
        name: pegawai.nama,
        jabatan: pegawai.jabatan ?? "-",
        pegawaiId: pegawai.id,
        tanggalHarian,
        ...harian,
        fix: bulanan.fix[2],
        ten: bulanan.ten[2],
        ...kategori,
        updateData: jumlahUpdate[pegawai.nama] ?? 0,
        hariIni,
        mingguan,
        bulanan,
      };
    });

    const { tren } = hitungTrenDaily(weekActivities.map((a) => a.tanggal), sekarangMs);
    res.json({ success: true, data, targetHarian: TARGET_HARIAN, tren });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: err.message });
  }
};

const getKehadiran = async (req, res) => {
  try {
    // tanggalMulai/tanggalSelesai disimpan 00:00 UTC per tanggal kalender,
    // jadi "hari ini" = tanggal WIB sekarang sebagai 00:00 UTC, bukan jam lokal server.
    const today = new Date(new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Jakarta" }).format(new Date()));
    const todayEnd = new Date(today.getTime() + 86400000 - 1);

    const [semuaPegawai, izinHariIni, cutiDisetujui] = await Promise.all([
      prisma.pegawai.findMany({ where: { statusAktif: true } }),
      prisma.pengajuanIzin.findMany({
        where: {
          status: "DISETUJUI",
          tanggalMulai: { lte: todayEnd },
          tanggalSelesai: { gte: today },
        },
      }),
      // Cuti/izin/sakit yang sudah disetujui dan belum lewat, termasuk yang
      // baru mulai beberapa hari lagi, supaya tim tahu siapa yang akan absen.
      prisma.pengajuanIzin.findMany({
        where: {
          status: "DISETUJUI",
          tanggalSelesai: { gte: today },
          pegawai: { statusAktif: true },
        },
        orderBy: { tanggalMulai: "asc" },
        take: 50,
        select: { id: true, jenisIzin: true, tanggalMulai: true, tanggalSelesai: true, pegawai: { select: { nama: true } } },
      }),
    ]);

    const izinMap = {};
    izinHariIni.forEach((i) => {
      izinMap[i.pegawaiId] = i.jenisIzin;
    });

    const attendanceData = semuaPegawai.map((p) => {
      const jenisIzin = izinMap[p.id];
      let status = "Masuk";
      if (jenisIzin === "SAKIT") status = "Sakit";
      else if (jenisIzin === "IZIN" || jenisIzin === "CUTI") status = "Izin";

      return {
        initial: p.nama.charAt(0).toUpperCase(),
        name: p.nama,
        divisi: p.departemen ?? "-",
        status,
      };
    });

    const masuk = attendanceData.filter((a) => a.status === "Masuk").length;
    const sakit = attendanceData.filter((a) => a.status === "Sakit").length;
    const izin = attendanceData.filter((a) => a.status === "Izin").length;

    res.json({
      success: true,
      data: {
        attendanceData,
        pieData: [
          { name: "Masuk", value: masuk, color: "#10b981" },
          { name: "Sakit", value: sakit, color: "#f87171" },
          { name: "Izin", value: izin, color: "#fbbf24" },
        ],
        total: semuaPegawai.length,
        cutiMendatang: cutiDisetujui.map((c) => ({
          id: c.id,
          nama: c.pegawai.nama,
          jenis: c.jenisIzin,
          tanggalMulai: c.tanggalMulai,
          tanggalSelesai: c.tanggalSelesai,
        })),
      },
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: err.message });
  }
};

// Gunakan komponen UTC dari tanggal yang sudah digeser ke jam kalender WIB.
/**
 * Rincian angka Fix/Ten kartu Monitoring: peserta milik satu AE, bulan
 * berjalan. Saringannya harus sama persis dengan getMarketingActivity supaya
 * jumlah baris di modal sama dengan angka yang diklik.
 */
const getMarketingActivityPeserta = async (req, res) => {
  try {
    const { pegawaiId, status } = req.query;
    if (typeof pegawaiId !== "string" || !pegawaiId || !["FIX", "TENTATIF"].includes(status))
      return res.status(400).json({ message: "Pegawai atau status tidak valid." });

    const pegawai = await prisma.pegawai.findUnique({ where: { id: pegawaiId }, select: { userData: true } });
    const kode = kodeAE(pegawai?.userData);
    if (!kode) return res.status(404).json({ message: "Pegawai tidak ditemukan." });

    const kini = wibCalendarDate(Date.now());
    const [thn, bln] = [kini.getUTCFullYear(), kini.getUTCMonth()];
    const peserta = await prisma.pesertaTraining.findMany({
      where: {
        jadwalTraining: {
          ...JADWAL_PUBLIK_AKTIF,
          tglMulai: { gte: startOfWibMonth(thn, bln), lt: startOfWibMonth(thn, bln + 1) },
        },
      },
      select: {
        id: true, nama: true, status: true, accExecutive: true, instansi: true, namaPerusahaan: true,
        perusahaan: { select: { noInduk: true, company: true, jenisInstansi: true } },
        jadwalTraining: { select: { noJadwal: true, kodePelatihan: true, tglMulai: true, tglSelesai: true } },
      },
      orderBy: [{ jadwalTraining: { tglMulai: "asc" } }, { noJadwal: "asc" }, { nama: "asc" }],
    });

    res.json({
      data: peserta
        .filter((p) => kodeAE(p.accExecutive) === kode && kodeAE(p.status) === status)
        .map(({ id, nama, instansi, namaPerusahaan, perusahaan, jadwalTraining }) => ({
          id, nama, perusahaan, instansi: perusahaan?.company || namaPerusahaan || instansi, ...jadwalTraining,
        })),
    });
  } catch (err) {
    console.error("[dashboard:marketing-peserta]", err);
    res.status(500).json({ message: "Gagal mengambil rincian peserta." });
  }
};

/** Rincian angka Aktivitas Harian: daily satu AE pada rentang tanggal WIB. */
const getMarketingActivityDaily = async (req, res) => {
  try {
    const { pegawaiId, dari, sampai } = req.query;
    const sah = (t) => typeof t === "string" && /^\d{4}-\d{2}-\d{2}$/.test(t);
    // Kartunya mingguan; lebih dari 7 hari bukan permintaan dari kartu ini.
    if (typeof pegawaiId !== "string" || !pegawaiId || !sah(dari) || !sah(sampai) ||
        !(Date.parse(sampai) - Date.parse(dari) >= 0 && Date.parse(sampai) - Date.parse(dari) < 7 * HARI_MS))
      return res.status(400).json({ message: "Pegawai atau tanggal tidak valid." });

    const data = await prisma.dailyActivity.findMany({
      where: { pegawaiId, tanggal: { gte: dari, lte: sampai } },
      select: {
        id: true, createdAt: true, nama: true, kontak: true, kategori: true, keterangan: true,
        perusahaanId: true, perusahaan: true,
        tabPerusahaan: { select: { noInduk: true, company: true, jenisInstansi: true } },
      },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    });
    res.json({ data });
  } catch (err) {
    console.error("[dashboard:marketing-daily]", err);
    res.status(500).json({ message: "Gagal mengambil rincian daily." });
  }
};

const WIB_OFFSET_MS = 7 * 60 * 60 * 1000;
function wibCalendarDate(value) {
  return new Date(new Date(value).getTime() + WIB_OFFSET_MS);
}

function startOfWibMonth(year, monthIndex) {
  return new Date(Date.UTC(year, monthIndex, 1) - WIB_OFFSET_MS);
}

const getJadwalFix = async (req, res) => {
  try {
    const { quarter } = req.query; // "Q1" | "Q2" | "Q3" | "Q4"

    const quarterMonths = {
      Q1: [1, 2, 3],
      Q2: [4, 5, 6],
      Q3: [7, 8, 9],
      Q4: [10, 11, 12],
    };

    const months = quarterMonths[quarter] ?? quarterMonths["Q1"];
    const year = wibCalendarDate(Date.now()).getUTCFullYear();
    const startDate = startOfWibMonth(year, months[0] - 1);
    const endDate = startOfWibMonth(year, months[2]);

    const jadwalList = await prisma.jadwalTraining.findMany({
      where: {
        status: "TERKONFIRMASI",
        tglMulai: { gte: startDate, lt: endDate },
      },
      select: { tglMulai: true },
    });

    // Rakit data per bulan
    const monthNames = [
      "",
      "Januari",
      "Februari",
      "Maret",
      "April",
      "Mei",
      "Juni",
      "Juli",
      "Agustus",
      "September",
      "Oktober",
      "November",
      "Desember",
    ];

    const data = months.map((m) => {
      const daysInMonth = new Date(Date.UTC(year, m, 0)).getUTCDate();
      const values = Array.from({ length: 31 }, (_, i) => i < daysInMonth ? 0 : null);
      let totalFix = 0;
      for (const jadwal of jadwalList) {
        const start = wibCalendarDate(jadwal.tglMulai);
        if (start.getUTCMonth() + 1 === m) {
          values[start.getUTCDate() - 1]++;
          totalFix++;
        }
      }

      return {
        bulan: monthNames[m],
        values,
        totalFix,
      };
    });

    res.json({ success: true, data });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: err.message });
  }
};

const BULAN_PENDEK_ID = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
/** "Publik" = training reguler + refreshment. In-house, uji, dan konsultasi tidak dihitung. */
const JENIS_PUBLIK = ["REG", "Regular", "RFM"];
/** Jadwal yang pesertanya dihitung di Fix/Ten kartu Monitoring dan modalnya. */
const JADWAL_PUBLIK_AKTIF = {
  // "TENTATIF", bukan "TENTATIVE": salah eja dulu membuat TEN selalu nol.
  status: { in: ["TERKONFIRMASI", "TENTATIF"] },
  jenisTraining: { in: JENIS_PUBLIK },
};

/**
 * Jumlah peserta Tentatif dan Fix per bulan pada jadwal publik.
 * Bulan diambil dari tanggal mulai pelatihan, bukan tanggal input, supaya
 * angkanya menjawab "bulan ini terisi berapa". Jadwal BATAL tidak dihitung.
 */
const getPesertaBulanan = async (req, res) => {
  try {
    const tahun = Number(req.query.tahun) || wibCalendarDate(Date.now()).getUTCFullYear();

    const peserta = await prisma.pesertaTraining.findMany({
      where: {
        status: { in: ["FIX", "TENTATIF"], mode: "insensitive" },
        jadwalTraining: {
          tglMulai: { gte: startOfWibMonth(tahun, 0), lt: startOfWibMonth(tahun + 1, 0) },
          jenisTraining: { in: JENIS_PUBLIK },
          NOT: { status: "BATAL" },
        },
      },
      select: { status: true, jadwalTraining: { select: { tglMulai: true } } },
    });

    const data = BULAN_PENDEK_ID.map((bulan, i) => ({ bulan, nomorBulan: i + 1, tentatif: 0, fix: 0 }));
    for (const p of peserta) {
      const bulan = wibCalendarDate(p.jadwalTraining.tglMulai).getUTCMonth();
      if (p.status.toUpperCase() === "FIX") data[bulan].fix++;
      else data[bulan].tentatif++;
    }

    res.json({
      tahun,
      data,
      total: {
        tentatif: data.reduce((n, b) => n + b.tentatif, 0),
        fix: data.reduce((n, b) => n + b.fix, 0),
      },
    });
  } catch (err) {
    console.error("[dashboard:peserta-bulanan]", err);
    res.status(500).json({ message: "Gagal mengambil jumlah peserta per bulan." });
  }
};

const STATUS_PRIORITAS = "PRIORITAS";

// Toggle prioritas (bintang) di Kalender Training. Disimpan di kolom lama
// statusPrio (JadStatusPrio di sistem MySQL), yang selain ini tidak dipakai.
const setPrioritasJadwal = async (req, res) => {
  try {
    if (typeof req.body?.isHot !== "boolean") {
      return res
        .status(400)
        .json({ success: false, message: "isHot harus boolean." });
    }
    const jadwal = await prisma.jadwalTraining.update({
      where: { noJadwal: req.params.noJadwal },
      data: { statusPrio: req.body.isHot ? STATUS_PRIORITAS : null },
      select: { noJadwal: true, statusPrio: true },
    });
    res.json({
      success: true,
      data: {
        noJadwal: jadwal.noJadwal,
        isHot: jadwal.statusPrio === STATUS_PRIORITAS,
      },
    });
  } catch (err) {
    if (err.code === "P2025") {
      return res
        .status(404)
        .json({ success: false, message: "Jadwal tidak ditemukan." });
    }
    console.error(err);
    res.status(500).json({ success: false, message: err.message });
  }
};

const getKalenderTraining = async (req, res) => {
  try {
    const { bulan, tahun, search } = req.query;

    const now = wibCalendarDate(Date.now());
    const targetMonth = bulan ? parseInt(bulan) : now.getUTCMonth() + 1;
    const targetYear = tahun ? parseInt(tahun) : now.getUTCFullYear();

    const startDate = startOfWibMonth(targetYear, targetMonth - 1);
    const endDate = startOfWibMonth(targetYear, targetMonth);

    const jadwalList = await prisma.jadwalTraining.findMany({
      where: {
        tglMulai: { gte: startDate, lt: endDate },
        ...(search && {
          OR: [
            { judulLengkap: { contains: search, mode: "insensitive" } },
            { judulPendek: { contains: search, mode: "insensitive" } },
            { noJadwal: { contains: search, mode: "insensitive" } },
            { jenisTraining: { contains: search, mode: "insensitive" } },
            { kota: { contains: search, mode: "insensitive" } },
            { lokasiDetail: { contains: search, mode: "insensitive" } },
            { kodePelatihan: { contains: search, mode: "insensitive" } },
            { tipe: { contains: search, mode: "insensitive" } },
          ],
        }),
      },
      include: {
        peserta: { select: { status: true, ujian: true, metode: true } },
        trainers: { include: { trainer: { select: { nama: true } } } },
        judulTraining: { select: { tipe: true } },
      },
      orderBy: { tglMulai: "asc" },
    });

    const data = jadwalList.map((j) => {
      // Tentukan hari apa tglMulai & tglSelesai
      const dayKeys = [
        "minggu",
        "senin",
        "selasa",
        "rabu",
        "kamis",
        "jumat",
        "sabtu",
      ];
      const days = [];

      if (j.tglMulai && j.tglSelesai) {
        const cur = wibCalendarDate(j.tglMulai);
        const end = wibCalendarDate(j.tglSelesai);
        cur.setUTCHours(0, 0, 0, 0);
        while (cur <= end) {
          const dayKey = dayKeys[cur.getUTCDay()];
          days.push({
            day: dayKey,
            tanggal: cur.getUTCDate(), // angka tanggal (1-31), buat ditampilin di kalender
            code: j.kodePelatihan,
            category: mapKategori(j.kodePelatihan),
            tipe: j.judulTraining.tipe,
          });
          cur.setUTCDate(cur.getUTCDate() + 1);
        }
      }

      // Tentukan lokasiType. Utamakan metode peserta aktif (TEN/FIX):
      // online semua -> online, offline semua -> offline, campur -> hybrid.
      // Belum ada peserta bermetode -> ikut metode jadwal.
      const metodePeserta = new Set(
        j.peserta
          .filter((p) => p.status === "TENTATIF" || p.status === "FIX")
          .map((p) => (p.metode || "").trim().toLowerCase())
          .filter((m) => m === "online" || m === "offline"),
      );
      const metodeLower = j.metode?.toLowerCase() ?? "";
      const lokasiType =
        metodePeserta.size === 2
          ? "hybrid"
          : metodePeserta.has("online")
            ? "online"
            : metodePeserta.has("offline")
              ? "hotel"
              : metodeLower.includes("online")
                ? "online"
                : metodeLower.includes("hybrid")
                  ? "hybrid"
                  : "hotel";

      const ten = j.peserta.filter((p) => p.status === "TENTATIF").length;
      const fix = j.peserta.filter((p) => p.status === "FIX").length;
      // Peserta refreshment, dipisah di sel Ten/Fix. Masuk ke sini: "Refresh &
      // Ujian" dan "Ujian" saja. Peserta uji tanpa pelatihan dihitung sebagai
      // refreshment, bukan pelatihan. "Pel & Ujian" tetap pelatihan.
      // Cocokkan juga penulisan lain: "Ref+Uji", "Refreshment & Uji Kompetensi".
      const isRefUji = (p) => {
        const u = (p.ujian || "").toLowerCase();
        if (!/uji/.test(u)) return false;
        return !/pel/.test(u);
      };
      const tenRefUji = j.peserta.filter(
        (p) => p.status === "TENTATIF" && isRefUji(p),
      ).length;
      const fixRefUji = j.peserta.filter(
        (p) => p.status === "FIX" && isRefUji(p),
      ).length;
      const totalPeserta = ten + fix;
      const trainers = j.trainers.map((t) => t.trainer.nama);

      return {
        // Tampilkan judul pendek bila ada; judul lengkap untuk tooltip.
        judul: j.judulPendek?.trim() || j.judulLengkap,
        judulLengkap: j.judulLengkap,
        noJadwal: j.noJadwal,
        jenis: j.jenisTraining,
        tipe: j.judulTraining.tipe,
        status: j.status,
        // Prioritas diset manual oleh admin lewat setPrioritasJadwal.
        isHot: j.statusPrio === STATUS_PRIORITAS,
        metode: j.metode,
        lokasi: j.kota,
        lokasiType,
        lokasiDetail: j.lokasiDetail ?? j.kota,
        biaya: j.biaya,
        ten,
        fix,
        tenRefUji,
        fixRefUji,
        peserta: totalPeserta,
        trainers,
        tglMulai: j.tglMulai,
        tglSelesai: j.tglSelesai,
        days,
      };
    });

    res.json({ success: true, data, total: data.length });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: err.message });
  }
};

// Helper: map kode pelatihan ke kategori
function mapKategori(kode = "") {
  const k = kode.toUpperCase();
  if (k.startsWith("CSR")) return "CSR";
  if (k.startsWith("TSM")) return "TSM";
  if (k.startsWith("EPM")) return "EPM";
  return "WM";
}

/**
 * Data flyer "Jadwal Training": sumbernya sama dengan kalender bulanan
 * (semua jadwal kecuali BATAL), dari hari ini (WIB) sampai akhir bulan depan.
 * Tanggal uji = sehari setelah tglSelesai, hanya untuk judul bersertifikasi
 * (biayaSertifikasi > 0) — pola yang dipakai flyer selama ini.
 * Ikut dikirim nama/prefix dan nomor HP akun yang login untuk pil kontak.
 */
const getFlyerJadwal = async (req, res) => {
  try {
    const now = wibCalendarDate(Date.now());
    const dari = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()) - WIB_OFFSET_MS);
    const sampai = startOfWibMonth(now.getUTCFullYear(), now.getUTCMonth() + 2);

    const [jadwalList, user] = await Promise.all([
      prisma.jadwalTraining.findMany({
        where: { tglMulai: { gte: dari, lt: sampai }, NOT: { status: "BATAL" } },
        select: {
          noJadwal: true, kodePelatihan: true, judulLengkap: true, tglMulai: true, tglSelesai: true,
          metode: true, kota: true, jenisTraining: true,
          judulTraining: { select: { biayaSertifikasi: true } },
        },
        orderBy: [{ tglMulai: "asc" }, { kodePelatihan: "asc" }],
      }),
      prisma.user.findUnique({
        where: { id: req.user.userId },
        select: { phone: true, pegawai: { select: { nama: true, prefix: true } } },
      }),
    ]);

    const tanggalWib = (d) => {
      const w = wibCalendarDate(d);
      return `${w.getUTCFullYear()}-${String(w.getUTCMonth() + 1).padStart(2, "0")}-${String(w.getUTCDate()).padStart(2, "0")}`;
    };

    const data = jadwalList.map((j) => {
      let tglUji = null;
      if (j.tglSelesai && (j.judulTraining?.biayaSertifikasi ?? 0) > 0) {
        tglUji = tanggalWib(new Date(j.tglSelesai.getTime() + 86400000));
      }
      return {
        noJadwal: j.noJadwal,
        kode: j.kodePelatihan,
        judul: j.judulLengkap.replace(/\s+/g, " ").trim(),
        tglMulai: tanggalWib(j.tglMulai),
        tglSelesai: j.tglSelesai ? tanggalWib(j.tglSelesai) : null,
        tglUji,
        metode: j.metode,
        kota: j.kota,
        jenis: j.jenisTraining,
      };
    });

    res.json({
      data,
      periode: { dari: tanggalWib(dari), sampai: tanggalWib(new Date(sampai.getTime() - 86400000)) },
      kontak: { nama: user?.pegawai?.prefix || user?.pegawai?.nama || "", phone: user?.phone ?? "" },
    });
  } catch (err) {
    console.error("[dashboard:flyer]", err);
    res.status(500).json({ message: "Gagal mengambil data flyer." });
  }
};

/**
 * Jadwal Pelatihan tahunan (matriks judul x 12 bulan), meniru PDF
 * "Jadwal Training PT Benefita Indonesia tahun ...". Sumbernya sama dengan
 * flyer bulanan: jadwal REG yang tidak BATAL.
 *
 * Kelompok I berisi judul ber-biaya uji (sertifikasi BNSP); sisanya
 * dikelompokkan menurut prefix kode. Judul tanpa jadwal di tahun itu masuk
 * daftar "by request".
 */
const KELOMPOK_TAHUNAN = [
  { kode: "EP", nama: "PROPER (Biru - Hijau - Emas) dan Pengelolaan Lingkungan" },
  { kode: "HAZ", nama: "Pengelolaan Bahan B3, Limbah B3 dan Sampah" },
  { kode: "EM", nama: "Pemantauan dan Pengukuran Lingkungan" },
  { kode: "ENG", nama: "Manajemen Energi dan Gas Rumah Kaca" },
  { kode: "WM", nama: "Pengelolaan Air dan Limbah Cair" },
  { kode: "IMS", nama: "Sistem Manajemen Internasional" },
  { kode: "CSR", nama: "Corporate Social Responsibility and Sustainable Development Goals", prefix: ["CSR", "SDG"] },
  { kode: "ESG", nama: "Environmental, Social And Governance" },
];
const SINGKATAN_KOTA = { cikarang: "CKR", bandung: "BDG", jakarta: "JKT" };

const getJadwalTahunan = async (req, res) => {
  try {
    const tahun =
      Number(req.query.tahun) || wibCalendarDate(Date.now()).getUTCFullYear() + 1;

    const [judulList, jadwalList, user] = await Promise.all([
      prisma.judulTraining.findMany({
        select: {
          kode: true, judulTraining: true, biayaOnline: true,
          biayaOffline: true, biayaSertifikasi: true,
        },
      }),
      prisma.jadwalTraining.findMany({
        where: {
          tglMulai: { gte: startOfWibMonth(tahun, 0), lt: startOfWibMonth(tahun + 1, 0) },
          NOT: { status: "BATAL" },
          jenisTraining: { in: ["REG", "Regular"] },
        },
        select: { kodePelatihan: true, tglMulai: true, tglSelesai: true, kota: true, metode: true },
        orderBy: { tglMulai: "asc" },
      }),
      prisma.user.findUnique({
        where: { id: req.user.userId },
        select: { phone: true, email: true, pegawai: { select: { nama: true, prefix: true } } },
      }),
    ]);

    // kode -> 12 bulan berisi daftar { tanggal, lokasi }
    const perKode = {};
    for (const j of jadwalList) {
      const a = wibCalendarDate(j.tglMulai);
      const b = j.tglSelesai ? wibCalendarDate(j.tglSelesai) : a;
      const tanggal =
        a.getTime() >= b.getTime() ? `${a.getUTCDate()}` : `${a.getUTCDate()}-${b.getUTCDate()}`;
      const kota = (j.kota || "").trim();
      const lokasi = /^online$/i.test((j.metode || "").trim())
        ? "online"
        : SINGKATAN_KOTA[kota.split(/[\s-]/)[0].toLowerCase()] ?? kota;
      perKode[j.kodePelatihan] ??= Array.from({ length: 12 }, () => []);
      perKode[j.kodePelatihan][a.getUTCMonth()].push({ tanggal, lokasi });
    }

    const urutKode = (x, y) => x.kode.localeCompare(y.kode, "id", { numeric: true });
    const item = (t) => ({
      kode: t.kode,
      judul: t.judulTraining.replace(/\s+/g, " ").trim(),
      online: t.biayaOnline,
      offline: t.biayaOffline,
      biayaUji: t.biayaSertifikasi || 0,
      bulan: perKode[t.kode],
    });

    const terjadwal = judulList.filter((t) => perKode[t.kode]).sort(urutKode);
    const sudah = new Set();
    const ambil = (cocok) =>
      terjadwal.filter((t) => !sudah.has(t.kode) && cocok(t)).map((t) => (sudah.add(t.kode), item(t)));

    const kelompok = [
      { kode: "", nama: "Pelatihan Sertifikasi Kompetensi BNSP", items: ambil((t) => (t.biayaSertifikasi || 0) > 0) },
      ...KELOMPOK_TAHUNAN.map((k) => ({
        kode: k.kode,
        nama: k.nama,
        items: ambil((t) => (k.prefix ?? [k.kode]).includes(t.kode.split("-")[0])),
      })),
      { kode: "", nama: "Lainnya", items: ambil(() => true) },
    ].filter((k) => k.items.length);

    const byRequest = judulList
      .filter((t) => !perKode[t.kode])
      .sort(urutKode)
      .map((t) => ({ kode: t.kode, judul: t.judulTraining.replace(/\s+/g, " ").trim() }));

    res.json({
      tahun,
      kelompok,
      byRequest,
      kontak: {
        nama: user?.pegawai?.prefix || user?.pegawai?.nama || "",
        phone: user?.phone ?? "",
        email: user?.email ?? "",
      },
    });
  } catch (err) {
    console.error("[dashboard:jadwal-tahunan]", err);
    res.status(500).json({ message: "Gagal mengambil jadwal tahunan." });
  }
};

module.exports = {
  hitungTrenDaily,
  getPesertaBulanan,
  getFlyerJadwal,
  getJadwalTahunan,
  getMarketingActivity,
  getMarketingActivityPeserta,
  getMarketingActivityDaily,
  mingguKerja,
  setPrioritasJadwal,
  getKehadiran,
  getJadwalFix,
  getKalenderTraining,
};
