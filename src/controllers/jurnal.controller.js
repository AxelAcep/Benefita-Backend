// Controller Jurnal Keuangan (Fitur 2), Buku Besar & Tutup Buku (Fitur 3),
// Laba Rugi (Fitur 4), Neraca (Fitur 5), Kas & Bank (Fitur 6).
//
// Semua fitur di sini adalah SKEMA BARU (JurnalTransaksi/JurnalBaris —
// double-entry, relasi ke Akun), terpisah dari TableNeraca/TableJenisBiaya
// lama yang dibiarkan jadi arsip "(Lama)".
const {
  prisma,
  mutasiBersih,
  toPeriode,
  validasiBarisJurnal,
  createJurnalTransaksi,
  mutasiPerAkun,
  saldoAkun,
} = require("../services/jurnal.service");
const { formatTanggal } = require("../services/pdf.service");
const { newWorkbook, sheetLaporan, kirimExcel, angka, tanggalExcel, WARNA } = require("../services/excel.service");

// Sumber jurnal yang boleh diedit langsung dari halaman Jurnal Keuangan.
// Jurnal hasil import diperlakukan sama persis dengan jurnal yang diinput
// manual — akun lawannya hasil tebakan keyword, jadi wajar perlu dikoreksi.
// REQUEST_KEUANGAN sengaja gak masuk: dia punya alur approval sendiri.
const SUMBER_BISA_DIUBAH = ["MANUAL", "IMPORT_EXCEL"];

const JURNAL_INCLUDE = {
  baris: {
    include: { akun: { select: { id: true, kode: true, nama: true, jenis: true } } },
  },
  dibuatOleh: { select: { id: true, nama: true } },
};

// ─────────────────────────────────────────────
// FITUR 2 — JURNAL KEUANGAN (double-entry)
// ─────────────────────────────────────────────

/**
 * CREATE — dipakai buat mode Simple maupun Advanced. FE yang nyusun array
 * `baris` (Simple: FE otomatis bikin 2 baris dari dariAkunId/keAkunId/
 * nominal; Advanced: user isi bebas). Backend gak peduli mode, cuma
 * validasi balance ulang (jangan percaya FE aja).
 */
const createJurnal = async (req, res) => {
  try {
    const { tanggal, deskripsi, mode, baris } = req.body;

    if (!tanggal) return res.status(400).json({ message: "Tanggal wajib diisi" });
    if (!deskripsi) return res.status(400).json({ message: "Deskripsi wajib diisi" });

    const validasi = validasiBarisJurnal(baris);
    if (!validasi.valid) {
      return res.status(400).json({ message: validasi.message });
    }

    // Semua akun yang dipakai harus ada & aktif.
    const akunIds = [...new Set(baris.map((b) => parseInt(b.akunId)))];
    const akunList = await prisma.akun.findMany({ where: { id: { in: akunIds } } });
    if (akunList.length !== akunIds.length) {
      return res.status(404).json({ message: "Ada akun yang gak ditemukan" });
    }
    const nonAktif = akunList.find((a) => !a.isActive);
    if (nonAktif) {
      return res.status(400).json({ message: `Akun "${nonAktif.nama}" sudah nonaktif` });
    }

    const createdBy = req.user?.pegawaiId || null;

    const transaksi = await prisma.$transaction(async (tx) => {
      return createJurnalTransaksi(tx, {
        tanggal,
        deskripsi,
        mode: mode === "ADVANCED" ? "ADVANCED" : "SIMPLE",
        baris,
        sumber: "MANUAL",
        status: "POSTED",
        createdBy,
      });
    });

    return res.status(201).json({ message: "Jurnal berhasil disimpan", data: transaksi });
  } catch (error) {
    console.error("[createJurnal error]", error);
    return res.status(500).json({ message: error.message || "Terjadi kesalahan server." });
  }
};

/**
 * UPDATE — cuma buat jurnal sumber MANUAL (yang dibuat langsung lewat
 * Fitur 2). Jurnal sumber REQUEST_KEUANGAN sengaja gak boleh diedit dari
 * sini karena harus tetep sinkron sama RequestKeuangan-nya (edit lewat
 * Pengeluaran & Pemasukan). Baris lama dihapus & diganti baris baru
 * (bukan di-diff) — lebih simpel & aman buat re-validasi balance.
 */
const updateJurnal = async (req, res) => {
  try {
    const { id } = req.params;
    const { tanggal, deskripsi, mode, baris } = req.body;

    const existing = await prisma.jurnalTransaksi.findUnique({ where: { id: parseInt(id) } });
    if (!existing) return res.status(404).json({ message: "Jurnal tidak ditemukan" });
    if (!SUMBER_BISA_DIUBAH.includes(existing.sumber)) {
      return res.status(400).json({
        message: `Jurnal ini sumbernya ${existing.sumber}, cuma bisa diubah lewat fitur asalnya (bukan dari Jurnal Keuangan langsung).`,
      });
    }

    if (!tanggal) return res.status(400).json({ message: "Tanggal wajib diisi" });
    if (!deskripsi) return res.status(400).json({ message: "Deskripsi wajib diisi" });

    const validasi = validasiBarisJurnal(baris);
    if (!validasi.valid) {
      return res.status(400).json({ message: validasi.message });
    }

    const akunIds = [...new Set(baris.map((b) => parseInt(b.akunId)))];
    const akunList = await prisma.akun.findMany({ where: { id: { in: akunIds } } });
    if (akunList.length !== akunIds.length) {
      return res.status(404).json({ message: "Ada akun yang gak ditemukan" });
    }
    const nonAktif = akunList.find((a) => !a.isActive);
    if (nonAktif) {
      return res.status(400).json({ message: `Akun "${nonAktif.nama}" sudah nonaktif` });
    }

    const tanggalDate = new Date(tanggal);
    const periode = toPeriode(tanggalDate);

    const transaksi = await prisma.$transaction(async (tx) => {
      await tx.jurnalBaris.deleteMany({ where: { transaksiId: existing.id } });
      return tx.jurnalTransaksi.update({
        where: { id: existing.id },
        data: {
          tanggal: tanggalDate,
          deskripsi,
          mode: mode === "ADVANCED" ? "ADVANCED" : "SIMPLE",
          totalNominal: validasi.totalDebit,
          periode,
          baris: {
            create: baris.map((b) => ({
              akunId: parseInt(b.akunId),
              debit: Number(b.debit || 0),
              kredit: Number(b.kredit || 0),
              keterangan: b.keterangan || null,
            })),
          },
        },
        include: JURNAL_INCLUDE,
      });
    });

    return res.status(200).json({ message: "Jurnal berhasil diperbarui", data: transaksi });
  } catch (error) {
    console.error("[updateJurnal error]", error);
    return res.status(500).json({ message: error.message || "Terjadi kesalahan server." });
  }
};

const getJurnalList = async (req, res) => {
  try {
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 10;
    const { search, startDate, endDate } = req.query;

    const where = {};
    if (startDate || endDate) {
      where.tanggal = {
        ...(startDate ? { gte: new Date(startDate) } : {}),
        ...(endDate ? { lte: new Date(`${endDate}T23:59:59.999Z`) } : {}),
      };
    }
    if (search) {
      where.OR = [
        { deskripsi: { contains: search, mode: "insensitive" } },
        { noJurnal: { contains: search, mode: "insensitive" } },
      ];
    }

    const skip = (page - 1) * limit;
    const [data, total] = await Promise.all([
      prisma.jurnalTransaksi.findMany({
        where,
        orderBy: [{ tanggal: "desc" }, { id: "desc" }],
        skip,
        take: limit,
        include: JURNAL_INCLUDE,
      }),
      prisma.jurnalTransaksi.count({ where }),
    ]);

    return res.status(200).json({
      data,
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) || 1 },
    });
  } catch (error) {
    console.error("[getJurnalList error]", error);
    return res.status(500).json({ message: "Terjadi kesalahan server." });
  }
};

const getJurnalById = async (req, res) => {
  try {
    const { id } = req.params;
    const data = await prisma.jurnalTransaksi.findUnique({
      where: { id: parseInt(id) },
      include: JURNAL_INCLUDE,
    });
    if (!data) return res.status(404).json({ message: "Jurnal tidak ditemukan" });
    return res.status(200).json({ data });
  } catch (error) {
    console.error("[getJurnalById error]", error);
    return res.status(500).json({ message: "Terjadi kesalahan server." });
  }
};

// ─────────────────────────────────────────────
// FITUR 3 — BUKU BESAR & TUTUP BUKU
// ─────────────────────────────────────────────

/**
 * Buku Besar 1 akun: histori mutasi + running balance, mulai dari
 * saldoAwal akun, urut tanggal lalu id. Sumbernya transaksi POSTED+CLOSED
 * (keduanya "sah" — bedanya cuma CLOSED udah dikunci gak bisa diubah).
 */
async function computeBukuBesarAkun(akunIdRaw, startDate, endDate) {
    const akunId = parseInt(akunIdRaw);
    const akun = await prisma.akun.findUnique({ where: { id: akunId } });
    if (!akun) return null;

    // Saldo awal PERIODE (bukan saldo awal akun sejak awal berdiri) — akun
    // saldoAwal + semua mutasi SEBELUM startDate. Kalau gak, filter tanggal
    // bakal bikin saldo berjalan keliatan understated karena mutasi
    // sebelum rentang yang difilter ke-skip padahal harusnya tetep kehitung.
    let saldoAwalPeriode = Number(akun.saldoAwal);
    if (startDate) {
      const aggSebelum = await prisma.jurnalBaris.aggregate({
        where: { akunId, transaksi: { tanggal: { lt: new Date(startDate) } } },
        _sum: { debit: true, kredit: true },
      });
      saldoAwalPeriode += mutasiBersih(akun.jenis, aggSebelum._sum.debit || 0, aggSebelum._sum.kredit || 0);
    }

    const barisList = await prisma.jurnalBaris.findMany({
      where: {
        akunId,
        transaksi: {
          ...(startDate || endDate
            ? {
                tanggal: {
                  ...(startDate ? { gte: new Date(startDate) } : {}),
                  ...(endDate ? { lte: new Date(`${endDate}T23:59:59.999Z`) } : {}),
                },
              }
            : {}),
        },
      },
      include: {
        transaksi: { select: { id: true, noJurnal: true, tanggal: true, deskripsi: true, status: true } },
      },
      orderBy: [{ transaksi: { tanggal: "asc" } }, { id: "asc" }],
    });

    let saldo = saldoAwalPeriode;
    const rows = barisList.map((b) => {
      saldo += mutasiBersih(akun.jenis, b.debit, b.kredit);
      return {
        transaksiId: b.transaksi.id,
        noJurnal: b.transaksi.noJurnal,
        tanggal: b.transaksi.tanggal,
        status: b.transaksi.status,
        keterangan: b.keterangan || b.transaksi.deskripsi,
        debit: b.debit,
        kredit: b.kredit,
        saldo,
      };
    });

    return {
      akun: { id: akun.id, kode: akun.kode, nama: akun.nama, jenis: akun.jenis },
      saldoAwal: saldoAwalPeriode,
      saldoAkhir: saldo,
      rows,
    };
}

const getBukuBesarAkun = async (req, res) => {
  try {
    const { akunId } = req.params;
    const { startDate, endDate } = req.query;
    const data = await computeBukuBesarAkun(akunId, startDate, endDate);
    if (!data) return res.status(404).json({ message: "Akun tidak ditemukan" });
    return res.status(200).json(data);
  } catch (error) {
    console.error("[getBukuBesarAkun error]", error);
    return res.status(500).json({ message: "Terjadi kesalahan server." });
  }
};

/**
 * Ringkasan Buku Besar SEMUA akun — index buat pilih akun mana yang mau
 * di-drill-down. Filter opsional jenis akun.
 */
const getBukuBesarRingkasan = async (req, res) => {
  try {
    const { jenis, startDate, endDate, search } = req.query;

    const akunWhere = { isActive: true };
    if (jenis) akunWhere.jenis = jenis;
    if (search) {
      akunWhere.OR = [
        { nama: { contains: search, mode: "insensitive" } },
        { kode: { contains: search, mode: "insensitive" } },
      ];
    }

    const akunList = await prisma.akun.findMany({ where: akunWhere, orderBy: [{ jenis: "asc" }, { nama: "asc" }] });

    const tanggalFilter =
      startDate || endDate
        ? {
            tanggal: {
              ...(startDate ? { gte: new Date(startDate) } : {}),
              ...(endDate ? { lte: new Date(`${endDate}T23:59:59.999Z`) } : {}),
            },
          }
        : {};

    const result = [];
    for (const akun of akunList) {
      // Saldo awal PERIODE, sama kayak getBukuBesarAkun — biar konsisten
      // dan gak understated pas difilter ke rentang tanggal tertentu.
      let saldoAwalPeriode = Number(akun.saldoAwal);
      if (startDate) {
        const aggSebelum = await prisma.jurnalBaris.aggregate({
          where: { akunId: akun.id, transaksi: { tanggal: { lt: new Date(startDate) } } },
          _sum: { debit: true, kredit: true },
        });
        saldoAwalPeriode += mutasiBersih(akun.jenis, aggSebelum._sum.debit || 0, aggSebelum._sum.kredit || 0);
      }

      const agg = await prisma.jurnalBaris.aggregate({
        where: { akunId: akun.id, transaksi: { ...tanggalFilter } },
        _sum: { debit: true, kredit: true },
      });
      const totalDebit = Number(agg._sum.debit || 0);
      const totalKredit = Number(agg._sum.kredit || 0);
      const saldoAkhir = saldoAwalPeriode + mutasiBersih(akun.jenis, totalDebit, totalKredit);

      result.push({
        akun: { id: akun.id, kode: akun.kode, nama: akun.nama, jenis: akun.jenis },
        saldoAwal: saldoAwalPeriode,
        totalDebit,
        totalKredit,
        saldoAkhir,
      });
    }

    return res.status(200).json({ data: result });
  } catch (error) {
    console.error("[getBukuBesarRingkasan error]", error);
    return res.status(500).json({ message: "Terjadi kesalahan server." });
  }
};

// Catatan: fitur Tutup Buku/Periode Akuntansi udah dihapus — semua laporan
// (Laba Rugi, Neraca, Buku Besar, Kas & Bank) sekarang real-time, dihitung
// langsung dari JurnalBaris tanpa perlu proses "penutupan" manual. Laba
// Rugi berjalan otomatis ke-refleksi di Neraca lewat baris "Laba (Rugi)
// Berjalan" yang dihitung live (lihat getNeracaSnapshot).

// Peta kategori akun → nama baris laporan. Nama penuh, bukan singkatan.
const LABEL_KATEGORI = {
  KAS_BANK: "Kas dan Bank",
  PIUTANG_USAHA: "Piutang Usaha",
  PIUTANG_LAINNYA: "Piutang Lainnya",
  PERSEDIAAN: "Persediaan",
  BEBAN_DIBAYAR_DIMUKA: "Beban Dibayar Dimuka",
  UANG_MUKA: "Uang Muka Pembelian",
  AKTIVA_LANCAR_LAINNYA: "Aktiva Lancar Lainnya",
  AKTIVA_TETAP: "Aktiva Tetap",
  AKUMULASI_PENYUSUTAN: "Akumulasi Penyusutan Aktiva",
  AKTIVA_TIDAK_LANCAR_LAINNYA: "Aktiva Tidak Lancar Lainnya",
  HUTANG_USAHA: "Hutang Usaha",
  HUTANG_LANCAR: "Hutang Lain-Lain",
  HUTANG_BIAYA: "Hutang Biaya",
  HUTANG_PAJAK: "Hutang Pajak",
  CADANGAN_PROVISI: "Cadangan Provisi",
  HUTANG_JANGKA_PANJANG: "Hutang Jangka Panjang",
  MODAL_AKUN: "Modal",
  PENDAPATAN_USAHA: "Pendapatan Usaha",
  HARGA_POKOK_JASA: "Harga Pokok Usaha",
  BEBAN_PENJUALAN: "Beban Penjualan",
  BEBAN_ADMINISTRASI: "Beban Umum dan Administrasi",
  PENDAPATAN_LAIN: "Pendapatan Lain-Lain",
  BEBAN_LAIN: "Beban Lain-Lain",
  PAJAK_PENGHASILAN: "Pajak Penghasilan",
};

// ─────────────────────────────────────────────
// FITUR 4 — LABA RUGI (read-only)
//
// Layout mengikuti sheet "IS": Pendapatan Usaha → Harga Pokok → Laba
// Kotor → Beban Usaha → Laba Usaha → Pendapatan/Beban Lain-Lain → Laba
// Sebelum Bunga dan Pajak → Bunga dan Pajak → Laba Bersih.
// ─────────────────────────────────────────────

async function computeLabaRugi(startDate, endDate, startPembanding, endPembanding) {
  const akunList = await prisma.akun.findMany({
    where: { jenis: { in: ["PENDAPATAN", "BEBAN"] } },
    orderBy: [{ jenis: "asc" }, { kode: "asc" }, { nama: "asc" }],
  });
  const mutasi = await mutasiPerAkun({ dari: startDate, sampai: endDate });

  const bucket = {
    pendapatanUsaha: [],
    hargaPokok: [],
    bebanPenjualan: [],
    bebanAdministrasi: [],
    pendapatanLain: [],
    bebanLain: [],
    pajakPenghasilan: [],
  };

  for (const akun of akunList) {
    const m = mutasi.get(akun.id) || { debit: 0, kredit: 0 };
    const saldo = mutasiBersih(akun.jenis, m.debit, m.kredit);
    if (saldo === 0) continue;

    const item = {
      akun: {
        id: akun.id,
        kode: akun.kode,
        nama: akun.nama,
        jenis: akun.jenis,
        kategori: akun.kategori,
        grupBeban: akun.grupBeban,
      },
      saldo,
    };

    if (akun.jenis === "PENDAPATAN") {
      // Kategori kosong dianggap Pendapatan Usaha, biar akun lama yang
      // belum diisi kategorinya tetap kebaca.
      bucket[akun.kategori === "PENDAPATAN_LAIN" ? "pendapatanLain" : "pendapatanUsaha"].push(item);
      continue;
    }
    if (akun.kategori === "HARGA_POKOK_JASA") bucket.hargaPokok.push(item);
    else if (akun.kategori === "BEBAN_PENJUALAN") bucket.bebanPenjualan.push(item);
    else if (akun.kategori === "BEBAN_LAIN") bucket.bebanLain.push(item);
    else if (akun.kategori === "PAJAK_PENGHASILAN") bucket.pajakPenghasilan.push(item);
    else bucket.bebanAdministrasi.push(item);
  }

  const jumlah = (arr) => arr.reduce((s, i) => s + i.saldo, 0);

  const totalPendapatanUsaha = jumlah(bucket.pendapatanUsaha);
  const totalHargaPokok = jumlah(bucket.hargaPokok);
  const labaKotor = totalPendapatanUsaha - totalHargaPokok;

  const totalBebanPenjualan = jumlah(bucket.bebanPenjualan);
  const totalBebanAdministrasi = jumlah(bucket.bebanAdministrasi);
  const totalBebanUsaha = totalBebanPenjualan + totalBebanAdministrasi;
  const labaUsaha = labaKotor - totalBebanUsaha;

  const totalPendapatanLain = jumlah(bucket.pendapatanLain);
  const totalBebanLain = jumlah(bucket.bebanLain);
  const totalPendapatanLainBersih = totalPendapatanLain - totalBebanLain;
  const labaSebelumPajak = labaUsaha + totalPendapatanLainBersih;

  const totalPajakPenghasilan = jumlah(bucket.pajakPenghasilan);
  const labaBersih = labaSebelumPajak - totalPajakPenghasilan;

  const totalPendapatan = totalPendapatanUsaha + totalPendapatanLain;
  const totalBeban = totalHargaPokok + totalBebanUsaha + totalBebanLain + totalPajakPenghasilan;

  return {
    startDate,
    endDate,

    pendapatanUsaha: bucket.pendapatanUsaha,
    totalPendapatanUsaha,
    hargaPokok: bucket.hargaPokok,
    totalHargaPokok,
    labaKotor,

    bebanPenjualan: bucket.bebanPenjualan,
    totalBebanPenjualan,
    bebanAdministrasi: bucket.bebanAdministrasi,
    totalBebanAdministrasi,
    totalBebanUsaha,
    labaUsaha,

    pendapatanLain: bucket.pendapatanLain,
    totalPendapatanLain,
    bebanLain: bucket.bebanLain,
    totalBebanLain,
    totalPendapatanLainBersih,
    labaSebelumPajak,

    pajakPenghasilan: bucket.pajakPenghasilan,
    totalPajakPenghasilan,
    labaBersih,

    // Alias lama — dipakai export PDF & halaman Laba Rugi versi awal.
    pendapatan: bucket.pendapatanUsaha,
    totalPendapatan,
    totalBeban,
    labaRugiBersih: labaBersih,

    // Kolom pembanding (sheet IS menampilkan periode sebelumnya di sebelah).
    pembanding:
      startPembanding && endPembanding
        ? await computeLabaRugi(startPembanding, endPembanding)
        : undefined,
  };
}

// Real-time: gak ada lagi konsep Draft/Final, laporan selalu dihitung
// langsung dari JurnalBaris di rentang tanggal yang diminta. Default
// rentang (kalau startDate/endDate gak dikirim) di-handle di FE (bulan ini).
const getLaporanLabaRugi = async (req, res) => {
  try {
    const { startDate, endDate, startPembanding, endPembanding } = req.query;
    if (!startDate || !endDate) {
      return res.status(400).json({ message: "startDate dan endDate wajib diisi (format YYYY-MM-DD)" });
    }
    const data = await computeLabaRugi(startDate, endDate, startPembanding, endPembanding);
    return res.status(200).json({ data });
  } catch (error) {
    console.error("[getLaporanLabaRugi error]", error);
    return res.status(500).json({ message: "Terjadi kesalahan server." });
  }
};

// ─────────────────────────────────────────────
// FITUR 5 — NERACA (snapshot, read-only)
//
// Layout mengikuti sheet "BS": tiap grup punya subtotal sendiri (Kas dan
// Bank, Piutang Usaha, Persediaan, dst) — bukan satu daftar datar. Urutan
// kategori di bawah ini = urutan baris di laporan.
// ─────────────────────────────────────────────

const GRUP_NERACA = {
  aktivaLancar: [
    "KAS_BANK",
    "PIUTANG_USAHA",
    "PIUTANG_LAINNYA",
    "PERSEDIAAN",
    "BEBAN_DIBAYAR_DIMUKA",
    "UANG_MUKA",
    "AKTIVA_LANCAR_LAINNYA",
  ],
  aktivaTetap: ["AKTIVA_TETAP", "AKUMULASI_PENYUSUTAN"],
  aktivaTidakLancarLainnya: ["AKTIVA_TIDAK_LANCAR_LAINNYA"],
  hutangLancar: ["HUTANG_USAHA", "HUTANG_LANCAR", "HUTANG_BIAYA", "HUTANG_PAJAK", "CADANGAN_PROVISI"],
  hutangJangkaPanjang: ["HUTANG_JANGKA_PANJANG"],
  modal: ["MODAL_AKUN"],
};

// Kategori kosong/null jatuh ke grup default per jenis, biar akun lama yang
// belum diisi kategorinya tetap muncul di laporan.
const GRUP_DEFAULT = { ASET: "aktivaLancar", LIABILITAS: "hutangLancar", MODAL: "modal" };

const GRUP_BY_KATEGORI = {};
for (const [grup, daftar] of Object.entries(GRUP_NERACA)) {
  for (const kategori of daftar) GRUP_BY_KATEGORI[kategori] = grup;
}

async function computeNeraca(tanggalQuery, tanggalPembandingQuery) {
  const tanggal = tanggalQuery ? new Date(`${tanggalQuery}T23:59:59.999Z`) : new Date();

  const akunList = await prisma.akun.findMany({
    where: { jenis: { in: ["ASET", "LIABILITAS", "MODAL"] } },
    orderBy: [{ jenis: "asc" }, { kode: "asc" }, { nama: "asc" }],
  });
  const mutasi = await mutasiPerAkun({ sampai: tanggal.toISOString().slice(0, 10) });

  const grup = {
    aktivaLancar: [],
    aktivaTetap: [],
    aktivaTidakLancarLainnya: [],
    hutangLancar: [],
    hutangJangkaPanjang: [],
    modal: [],
  };
  const totals = { ASET: 0, LIABILITAS: 0, MODAL: 0 };

  for (const akun of akunList) {
    const saldo = saldoAkun(akun, mutasi.get(akun.id));
    if (saldo === 0 && Number(akun.saldoAwal) === 0) continue;

    const item = {
      akun: { id: akun.id, kode: akun.kode, nama: akun.nama, kategori: akun.kategori },
      saldo,
    };
    totals[akun.jenis] += saldo;
    grup[GRUP_BY_KATEGORI[akun.kategori] || GRUP_DEFAULT[akun.jenis]].push(item);
  }

  // Laba (Rugi) Berjalan dihitung live dari akun PENDAPATAN & BEBAN sampai
  // tanggal snapshot, lalu ditambahkan ke Modal sebagai baris tersendiri —
  // jadi Neraca selalu balance tanpa perlu jurnal penutup.
  const akunLabaRugi = await prisma.akun.findMany({ where: { jenis: { in: ["PENDAPATAN", "BEBAN"] } } });
  let labaBerjalan = 0;
  for (const akun of akunLabaRugi) {
    const m = mutasi.get(akun.id) || { debit: 0, kredit: 0 };
    labaBerjalan += mutasiBersih(akun.jenis, m.debit, m.kredit) * (akun.jenis === "PENDAPATAN" ? 1 : -1);
  }
  if (labaBerjalan !== 0) {
    grup.modal.push({
      akun: { id: null, kode: null, nama: "Laba (Rugi) Berjalan", kategori: "MODAL_AKUN" },
      saldo: labaBerjalan,
    });
    totals.MODAL += labaBerjalan;
  }

  // Pecah tiap grup jadi sub-bagian ber-subtotal, urut sesuai GRUP_NERACA.
  const subGrup = (namaGrup) => {
    const urutan = GRUP_NERACA[namaGrup];
    const hasil = [];
    for (const kategori of urutan) {
      const items = grup[namaGrup].filter((i) => i.akun.kategori === kategori);
      if (!items.length) continue;
      hasil.push({
        kategori,
        label: LABEL_KATEGORI[kategori] || kategori,
        items,
        total: items.reduce((s, i) => s + i.saldo, 0),
      });
    }
    const sisa = grup[namaGrup].filter((i) => !urutan.includes(i.akun.kategori));
    if (sisa.length) {
      hasil.push({
        kategori: null,
        label: "Lainnya",
        items: sisa,
        total: sisa.reduce((s, i) => s + i.saldo, 0),
      });
    }
    return hasil;
  };

  const jumlah = (arr) => arr.reduce((s, i) => s + i.saldo, 0);

  const totalAktivaLancar = jumlah(grup.aktivaLancar);
  const totalAktivaTetap = jumlah(grup.aktivaTetap);
  const totalAktivaTidakLancarLainnya = jumlah(grup.aktivaTidakLancarLainnya);
  const totalHutangLancar = jumlah(grup.hutangLancar);
  const totalHutangJangkaPanjang = jumlah(grup.hutangJangkaPanjang);

  const selisih = Math.round((totals.ASET - (totals.LIABILITAS + totals.MODAL)) * 100) / 100;

  const hasil = {
    tanggal,

    aktivaLancar: grup.aktivaLancar,
    aktivaLancarGrup: subGrup("aktivaLancar"),
    totalAktivaLancar,

    aktivaTetap: grup.aktivaTetap,
    aktivaTetapGrup: subGrup("aktivaTetap"),
    totalAktivaTetap,

    aktivaTidakLancarLainnya: grup.aktivaTidakLancarLainnya,
    aktivaTidakLancarLainnyaGrup: subGrup("aktivaTidakLancarLainnya"),
    totalAktivaTidakLancarLainnya,

    hutangLancar: grup.hutangLancar,
    hutangLancarGrup: subGrup("hutangLancar"),
    totalHutangLancar,

    hutangJangkaPanjang: grup.hutangJangkaPanjang,
    hutangJangkaPanjangGrup: subGrup("hutangJangkaPanjang"),
    totalHutangJangkaPanjang,

    modal: grup.modal,
    modalGrup: subGrup("modal"),
    labaBerjalan,

    totalAset: totals.ASET,
    totalLiabilitas: totals.LIABILITAS,
    totalModal: totals.MODAL,
    isBalance: selisih === 0,
    selisih,
  };

  // Kolom pembanding (sheet BS menampilkan 2 periode berdampingan).
  if (tanggalPembandingQuery) {
    hasil.pembanding = await computeNeraca(tanggalPembandingQuery);
  }

  return hasil;
}

const getNeracaSnapshot = async (req, res) => {
  try {
    const data = await computeNeraca(req.query.tanggal, req.query.tanggalPembanding);
    return res.status(200).json({ data });
  } catch (error) {
    console.error("[getNeracaSnapshot error]", error);
    return res.status(500).json({ message: "Terjadi kesalahan server." });
  }
};

// ─────────────────────────────────────────────
// FITUR 6 — KAS & BANK (versi simpel Buku Besar, khusus akun isKasBank)
// ─────────────────────────────────────────────

async function computeKasBank(startDate, endDate, search) {
    const tanggalFilter =
      startDate || endDate
        ? {
            tanggal: {
              ...(startDate ? { gte: new Date(startDate) } : {}),
              ...(endDate ? { lte: new Date(`${endDate}T23:59:59.999Z`) } : {}),
            },
          }
        : {};

    const akunWhere = { isKasBank: true, isActive: true };
    if (search) {
      akunWhere.OR = [
        { nama: { contains: search, mode: "insensitive" } },
        { kode: { contains: search, mode: "insensitive" } },
      ];
    }

    const akunList = await prisma.akun.findMany({
      where: akunWhere,
      orderBy: { nama: "asc" },
    });

    const mutasi = [];
    let totalSaldo = 0;

    for (const akun of akunList) {
      // Saldo awal PERIODE — sama alasannya kayak Buku Besar.
      let saldoAwalPeriode = Number(akun.saldoAwal);
      if (startDate) {
        const aggSebelum = await prisma.jurnalBaris.aggregate({
          where: { akunId: akun.id, transaksi: { tanggal: { lt: new Date(startDate) } } },
          _sum: { debit: true, kredit: true },
        });
        saldoAwalPeriode += mutasiBersih(akun.jenis, aggSebelum._sum.debit || 0, aggSebelum._sum.kredit || 0);
      }

      const barisList = await prisma.jurnalBaris.findMany({
        where: { akunId: akun.id, transaksi: { ...tanggalFilter } },
        include: { transaksi: { select: { noJurnal: true, tanggal: true, deskripsi: true } } },
        orderBy: [{ transaksi: { tanggal: "asc" } }, { id: "asc" }],
      });

      let saldo = saldoAwalPeriode;
      const rows = barisList.map((b) => {
        saldo += mutasiBersih(akun.jenis, b.debit, b.kredit);
        return {
          noJurnal: b.transaksi.noJurnal,
          tanggal: b.transaksi.tanggal,
          keterangan: b.keterangan || b.transaksi.deskripsi,
          masuk: b.debit,
          keluar: b.kredit,
          saldo,
        };
      });

      totalSaldo += saldo;
      mutasi.push({
        akun: { id: akun.id, kode: akun.kode, nama: akun.nama },
        saldoAwal: saldoAwalPeriode,
        saldoAkhir: saldo,
        rows,
      });
    }

    return { mutasi, totalSaldoGabungan: totalSaldo };
}

const getKasBank = async (req, res) => {
  try {
    const { startDate, endDate, search } = req.query;
    const data = await computeKasBank(startDate, endDate, search);
    return res.status(200).json({ data });
  } catch (error) {
    console.error("[getKasBank error]", error);
    return res.status(500).json({ message: "Terjadi kesalahan server." });
  }
};

// ─────────────────────────────────────────────
// EXPORT EXCEL — Laba Rugi, Neraca, Buku Besar (per akun), Kas & Bank.
//
// Angka ditulis sebagai angka (bukan string "Rp1.000"), jadi hasil download
// langsung bisa dijumlah dan di-pivot di Excel.
// ─────────────────────────────────────────────

function rentangTeks(startDate, endDate) {
  return `${startDate ? formatTanggal(startDate) : "awal"} — ${endDate ? formatTanggal(endDate) : "sekarang"}`;
}

const exportLabaRugiExcel = async (req, res) => {
  try {
    const { startDate, endDate } = req.query;
    if (!startDate || !endDate) {
      return res.status(400).json({ message: "startDate dan endDate wajib diisi (format YYYY-MM-DD)" });
    }
    const data = await computeLabaRugi(startDate, endDate);
    const basis = data.totalPendapatanUsaha;
    const persen = (v) => (basis ? v / basis : null);

    const bagian = (judul, items, labelTotal, total) => [
      { cells: [judul, null, null], bold: true, fill: WARNA.judulBagian },
      ...items.map((r) => ({
        cells: [r.akun.kode ? `${r.akun.kode} - ${r.akun.nama}` : r.akun.nama, angka(r.saldo), persen(r.saldo)],
        indent: 1,
      })),
      { cells: [labelTotal, angka(total), persen(total)], bold: true, fill: WARNA.subtotal },
    ];

    const rows = [
      ...bagian("PENDAPATAN USAHA", data.pendapatanUsaha, "Total Pendapatan Usaha", data.totalPendapatanUsaha),
      ...bagian("HARGA POKOK USAHA", data.hargaPokok, "Total Harga Pokok Usaha", data.totalHargaPokok),
      { cells: ["LABA KOTOR", angka(data.labaKotor), persen(data.labaKotor)], bold: true, fill: WARNA.total },
      ...bagian("BEBAN PENJUALAN", data.bebanPenjualan, "Total Beban Penjualan", data.totalBebanPenjualan),
      ...bagian("BEBAN UMUM DAN ADMINISTRASI", data.bebanAdministrasi, "Total Beban Umum dan Administrasi", data.totalBebanAdministrasi),
      { cells: ["Total Beban Usaha", angka(data.totalBebanUsaha), persen(data.totalBebanUsaha)], bold: true, fill: WARNA.subtotal },
      { cells: ["LABA USAHA", angka(data.labaUsaha), persen(data.labaUsaha)], bold: true, fill: WARNA.total },
      ...bagian("PENDAPATAN LAIN-LAIN", data.pendapatanLain, "Total Pendapatan Lain-Lain", data.totalPendapatanLain),
      ...bagian("BEBAN LAIN-LAIN", data.bebanLain, "Total Beban Lain-Lain", data.totalBebanLain),
      { cells: ["LABA SEBELUM PAJAK", angka(data.labaSebelumPajak), persen(data.labaSebelumPajak)], bold: true, fill: WARNA.total },
      ...bagian("PAJAK PENGHASILAN", data.pajakPenghasilan, "Total Pajak Penghasilan", data.totalPajakPenghasilan),
      {
        cells: [data.labaBersih >= 0 ? "LABA BERSIH" : "RUGI BERSIH", angka(data.labaBersih), persen(data.labaBersih)],
        bold: true,
        fill: WARNA.hasil,
      },
    ];

    const wb = newWorkbook();
    sheetLaporan(wb, {
      nama: "Laba Rugi",
      judul: "Laporan Laba (Rugi)",
      subjudul: `Periode ${formatTanggal(startDate)} — ${formatTanggal(endDate)}`,
      columns: [
        { label: "Uraian", width: 48 },
        { label: "Nominal", width: 20, type: "number" },
        { label: "% Pendapatan", width: 14, type: "persen" },
      ],
      rows,
    });

    return kirimExcel(res, wb, `laba-rugi-${startDate}_${endDate}.xlsx`);
  } catch (error) {
    console.error("[exportLabaRugiExcel error]", error);
    return res.status(500).json({ message: "Terjadi kesalahan server." });
  }
};

const exportNeracaExcel = async (req, res) => {
  try {
    const data = await computeNeraca(req.query.tanggal);
    const tanggal = data.tanggal.toISOString().slice(0, 10);

    // Tiap grup punya sub-bagian ber-subtotal, sama seperti layout di layar.
    const bagian = (judul, grup, labelTotal, total) => [
      { cells: [judul, null], bold: true, fill: WARNA.judulBagian },
      ...grup.flatMap((g) => [
        { cells: [g.label, angka(g.total)], bold: true, indent: 1 },
        ...g.items.map((r) => ({
          cells: [r.akun.kode ? `${r.akun.kode} - ${r.akun.nama}` : r.akun.nama, angka(r.saldo)],
          indent: 3,
        })),
      ]),
      { cells: [labelTotal, angka(total)], bold: true, fill: WARNA.subtotal },
    ];

    const rows = [
      { cells: ["AKTIVA", null], bold: true, fill: WARNA.total },
      ...bagian("Aktiva Lancar", data.aktivaLancarGrup, "Total Aktiva Lancar", data.totalAktivaLancar),
      ...bagian("Aktiva Tetap", data.aktivaTetapGrup, "Total Aktiva Tetap", data.totalAktivaTetap),
      ...(data.aktivaTidakLancarLainnyaGrup.length
        ? bagian(
            "Aktiva Tidak Lancar Lainnya",
            data.aktivaTidakLancarLainnyaGrup,
            "Total Aktiva Tidak Lancar Lainnya",
            data.totalAktivaTidakLancarLainnya,
          )
        : []),
      { cells: ["TOTAL AKTIVA", angka(data.totalAset)], bold: true, fill: WARNA.hasil },

      { cells: [null, null] },
      { cells: ["PASIVA", null], bold: true, fill: WARNA.total },
      ...bagian("Hutang Lancar", data.hutangLancarGrup, "Total Hutang Lancar", data.totalHutangLancar),
      ...bagian("Hutang Jangka Panjang", data.hutangJangkaPanjangGrup, "Total Hutang Jangka Panjang", data.totalHutangJangkaPanjang),
      ...bagian("Modal", data.modalGrup, "Total Modal", data.totalModal),
      { cells: ["TOTAL KEWAJIBAN & EKUITAS", angka(data.totalLiabilitas + data.totalModal)], bold: true, fill: WARNA.hasil },
    ];

    const wb = newWorkbook();
    sheetLaporan(wb, {
      nama: "Neraca",
      judul: "Neraca",
      subjudul: `Per tanggal ${formatTanggal(data.tanggal)}${data.isBalance ? "" : " — TIDAK BALANCE"}`,
      columns: [
        { label: "Uraian", width: 52 },
        { label: "Nominal", width: 22, type: "number" },
      ],
      rows,
    });

    return kirimExcel(res, wb, `neraca-${tanggal}.xlsx`);
  } catch (error) {
    console.error("[exportNeracaExcel error]", error);
    return res.status(500).json({ message: "Terjadi kesalahan server." });
  }
};

const exportBukuBesarAkunExcel = async (req, res) => {
  try {
    const { akunId } = req.params;
    const { startDate, endDate } = req.query;
    const data = await computeBukuBesarAkun(akunId, startDate, endDate);
    if (!data) return res.status(404).json({ message: "Akun tidak ditemukan" });

    const rows = [
      { cells: [null, null, "Saldo Awal", null, null, angka(data.saldoAwal)], bold: true, fill: WARNA.judulBagian },
      ...data.rows.map((r) => ({
        cells: [
          tanggalExcel(r.tanggal),
          r.noJurnal,
          r.keterangan,
          angka(r.debit) || null,
          angka(r.kredit) || null,
          angka(r.saldo),
        ],
      })),
      { cells: [null, null, "Saldo Akhir", null, null, angka(data.saldoAkhir)], bold: true, fill: WARNA.hasil },
    ];

    const wb = newWorkbook();
    sheetLaporan(wb, {
      nama: "Buku Besar",
      judul: "Buku Besar",
      subjudul: `${data.akun.kode ? data.akun.kode + " - " : ""}${data.akun.nama} (${rentangTeks(startDate, endDate)})`,
      columns: [
        { label: "Tanggal", width: 12, type: "tanggal" },
        { label: "No. Jurnal", width: 22 },
        { label: "Keterangan", width: 52 },
        { label: "Debit", width: 18, type: "number" },
        { label: "Kredit", width: 18, type: "number" },
        { label: "Saldo", width: 20, type: "number" },
      ],
      rows,
    });

    return kirimExcel(res, wb, `buku-besar-${data.akun.kode || data.akun.id}.xlsx`);
  } catch (error) {
    console.error("[exportBukuBesarAkunExcel error]", error);
    return res.status(500).json({ message: "Terjadi kesalahan server." });
  }
};

const exportKasBankExcel = async (req, res) => {
  try {
    const { startDate, endDate } = req.query;
    const data = await computeKasBank(startDate, endDate);

    const columns = [
      { label: "Tanggal", width: 12, type: "tanggal" },
      { label: "No. Jurnal", width: 22 },
      { label: "Keterangan", width: 52 },
      { label: "Masuk", width: 18, type: "number" },
      { label: "Keluar", width: 18, type: "number" },
      { label: "Saldo", width: 20, type: "number" },
    ];

    const wb = newWorkbook();

    // Satu sheet per akun kas/bank — lebih enak dipakai daripada satu sheet
    // panjang yang dipisah judul.
    for (const m of data.mutasi) {
      sheetLaporan(wb, {
        nama: `${m.akun.kode || ""} ${m.akun.nama}`.trim(),
        judul: `${m.akun.kode ? m.akun.kode + " - " : ""}${m.akun.nama}`,
        subjudul: rentangTeks(startDate, endDate),
        columns,
        rows: [
          { cells: [null, null, "Saldo Awal", null, null, angka(m.saldoAwal)], bold: true, fill: WARNA.judulBagian },
          ...m.rows.map((r) => ({
            cells: [
              tanggalExcel(r.tanggal),
              r.noJurnal,
              r.keterangan,
              angka(r.masuk) || null,
              angka(r.keluar) || null,
              angka(r.saldo),
            ],
          })),
          { cells: [null, null, "Saldo Akhir", null, null, angka(m.saldoAkhir)], bold: true, fill: WARNA.hasil },
        ],
      });
    }

    sheetLaporan(wb, {
      nama: "Ringkasan",
      judul: "Laporan Kas dan Bank",
      subjudul: rentangTeks(startDate, endDate),
      columns: [
        { label: "Akun", width: 40 },
        { label: "Saldo Awal", width: 20, type: "number" },
        { label: "Saldo Akhir", width: 20, type: "number" },
      ],
      rows: [
        ...data.mutasi.map((m) => ({
          cells: [
            `${m.akun.kode ? m.akun.kode + " - " : ""}${m.akun.nama}`,
            angka(m.saldoAwal),
            angka(m.saldoAkhir),
          ],
        })),
        {
          cells: ["Total Saldo Gabungan", null, angka(data.totalSaldoGabungan)],
          bold: true,
          fill: WARNA.hasil,
        },
      ],
    });

    return kirimExcel(res, wb, `kas-bank-${startDate || "awal"}_${endDate || "sekarang"}.xlsx`);
  } catch (error) {
    console.error("[exportKasBankExcel error]", error);
    return res.status(500).json({ message: "Terjadi kesalahan server." });
  }
};

module.exports = {
  // dipakai laporan.controller.js (Laba Rugi Rinci & Neraca Saldo)
  computeLabaRugi,
  computeNeraca,
  LABEL_KATEGORI,

  createJurnal,
  updateJurnal,
  getJurnalList,
  getJurnalById,

  getBukuBesarAkun,
  getBukuBesarRingkasan,

  getLaporanLabaRugi,

  getNeracaSnapshot,

  getKasBank,

  exportLabaRugiExcel,
  exportNeracaExcel,
  exportBukuBesarAkunExcel,
  exportKasBankExcel,
};
