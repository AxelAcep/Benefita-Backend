// Controller Laporan Keuangan turunan:
//
//   - Neraca Saldo        (padanan sheet "TB" di file Laporan Keuangan)
//   - Arus Kas            (padanan sheet "CF")
//   - Laba Rugi Rinci     (padanan sheet "IS-BI")
//
// Laba Rugi ringkas (sheet "IS") dan Neraca (sheet "BS") tetap di
// jurnal.controller.js. Semua laporan di sini real-time, dihitung langsung
// dari JurnalBaris + saldoAwal akun, tanpa proses tutup buku.
const {
  prisma,
  mutasiBersih,
  mutasiPerAkun,
  saldoAkun,
} = require("../services/jurnal.service");
const { computeLabaRugi, LABEL_KATEGORI } = require("./jurnal.controller");

const NOL = { debit: 0, kredit: 0 };

function wajibRentang(req, res) {
  const { startDate, endDate } = req.query;
  if (!startDate || !endDate) {
    res.status(400).json({ message: "startDate dan endDate wajib diisi (format YYYY-MM-DD)" });
    return null;
  }
  return { startDate, endDate };
}

// ─────────────────────────────────────────────
// NERACA SALDO (sheet "TB")
//
// Satu baris per akun: Saldo Awal periode, mutasi Debit & Kredit selama
// periode, lalu Saldo Akhir. Saldo akhir dipecah ke kolom Debit/Kredit
// sesuai normal balance akunnya, supaya total Debit = total Kredit —
// itulah gunanya neraca saldo sebagai alat kontrol.
// ─────────────────────────────────────────────

async function computeNeracaSaldo(startDate, endDate) {
  const akunList = await prisma.akun.findMany({
    orderBy: [{ kode: "asc" }, { nama: "asc" }],
  });

  const [mutasiSebelum, mutasiPeriode] = await Promise.all([
    mutasiPerAkun({ sampai: tanggalSebelum(startDate) }),
    mutasiPerAkun({ dari: startDate, sampai: endDate }),
  ]);

  const rows = [];
  const total = { saldoAwal: 0, debit: 0, kredit: 0, saldoAkhirDebit: 0, saldoAkhirKredit: 0 };

  for (const akun of akunList) {
    const sebelum = mutasiSebelum.get(akun.id) || NOL;
    const periode = mutasiPeriode.get(akun.id) || NOL;

    const saldoAwal = saldoAkun(akun, sebelum);
    const saldoAkhir = saldoAwal + mutasiBersih(akun.jenis, periode.debit, periode.kredit);

    // Akun tanpa saldo dan tanpa mutasi gak usah ditampilkan — kalau semua
    // 126 akun selalu muncul, neraca saldonya jadi penuh baris nol.
    if (saldoAwal === 0 && saldoAkhir === 0 && periode.debit === 0 && periode.kredit === 0) continue;

    // saldoAkhir sudah bertanda normal-balance. Akun debit-normal dengan
    // saldo positif masuk kolom Debit; kalau negatif (mis. akumulasi
    // penyusutan) dia pindah ke kolom Kredit, dan sebaliknya.
    const debitNormal = akun.jenis === "ASET" || akun.jenis === "BEBAN";
    const sisiDebit = debitNormal ? saldoAkhir : -saldoAkhir;
    const saldoAkhirDebit = sisiDebit > 0 ? sisiDebit : 0;
    const saldoAkhirKredit = sisiDebit < 0 ? -sisiDebit : 0;

    rows.push({
      akun: {
        id: akun.id,
        kode: akun.kode,
        nama: akun.nama,
        jenis: akun.jenis,
        kategori: akun.kategori,
        kategoriLabel: LABEL_KATEGORI[akun.kategori] || null,
      },
      saldoAwal,
      debit: periode.debit,
      kredit: periode.kredit,
      saldoAkhir,
      saldoAkhirDebit,
      saldoAkhirKredit,
    });

    total.saldoAwal += saldoAwal;
    total.debit += periode.debit;
    total.kredit += periode.kredit;
    total.saldoAkhirDebit += saldoAkhirDebit;
    total.saldoAkhirKredit += saldoAkhirKredit;
  }

  const selisihMutasi = bulatkan(total.debit - total.kredit);
  const selisihSaldo = bulatkan(total.saldoAkhirDebit - total.saldoAkhirKredit);

  return {
    startDate,
    endDate,
    rows,
    total,
    selisihMutasi,
    selisihSaldo,
    isBalance: selisihMutasi === 0 && selisihSaldo === 0,
  };
}

// ─────────────────────────────────────────────
// ARUS KAS (sheet "CF") — metode langsung
//
// Tiap transaksi yang menyentuh akun Kas & Bank dibedah: baris non-kas di
// transaksi yang sama adalah LAWAN akunnya, dan kategori lawan akun itulah
// yang menentukan baris arus kas mana yang kena.
//
// Konsekuensinya Saldo Akhir pasti sama dengan saldo Kas & Bank di Neraca
// tanggal yang sama — gak perlu rumus hafalan per baris yang gampang
// meleset kayak di sheet CF.
// ─────────────────────────────────────────────

// Kategori lawan akun → nama baris di laporan Arus Kas. Pakai nama penuh,
// bukan singkatan.
const BARIS_ARUS_KAS = {
  PIUTANG_USAHA: "Piutang Usaha",
  PIUTANG_LAINNYA: "Piutang Lainnya",
  PENDAPATAN_USAHA: "Pendapatan Usaha",
  PENDAPATAN_LAIN: "Pendapatan Bunga dan Lain-Lain",
  AKTIVA_TETAP: "Aktiva Tetap",
  AKUMULASI_PENYUSUTAN: "Aktiva Tetap",
  AKTIVA_TIDAK_LANCAR_LAINNYA: "Aktiva Tidak Lancar Lainnya",
  PERSEDIAAN: "Persediaan",
  UANG_MUKA: "Uang Muka Pembelian",
  AKTIVA_LANCAR_LAINNYA: "Aktiva Lancar Lainnya",
  BEBAN_DIBAYAR_DIMUKA: "Beban Dibayar Dimuka",
  HUTANG_USAHA: "Hutang Usaha",
  HUTANG_LANCAR: "Hutang Lain-Lain",
  HUTANG_BIAYA: "Hutang Biaya",
  HUTANG_PAJAK: "Hutang Pajak dan BPJS",
  CADANGAN_PROVISI: "Cadangan Provisi",
  HUTANG_JANGKA_PANJANG: "Pinjaman",
  MODAL_AKUN: "Modal dan Dividen",
  HARGA_POKOK_JASA: "Beban Operasional",
  BEBAN_PENJUALAN: "Beban Operasional",
  BEBAN_ADMINISTRASI: "Beban Operasional",
  BEBAN_LAIN: "Beban Lain-Lain",
  PAJAK_PENGHASILAN: "Pajak Penghasilan",
};

function barisArusKas(akun) {
  return BARIS_ARUS_KAS[akun.kategori] || `Lainnya (${akun.jenis})`;
}

async function computeArusKas(startDate, endDate) {
  const akunKas = await prisma.akun.findMany({ where: { isKasBank: true } });
  const idKas = new Set(akunKas.map((a) => a.id));

  // Saldo Awal = saldo seluruh akun Kas & Bank sebelum startDate.
  const mutasiSebelum = await mutasiPerAkun({ sampai: tanggalSebelum(startDate) });
  const saldoAwal = akunKas.reduce((s, a) => s + saldoAkun(a, mutasiSebelum.get(a.id) || NOL), 0);

  // Semua transaksi dalam periode yang menyentuh minimal satu akun Kas & Bank.
  const transaksiList = await prisma.jurnalTransaksi.findMany({
    where: {
      status: { in: ["POSTED", "CLOSED"] },
      tanggal: { gte: new Date(startDate), lte: new Date(`${endDate}T23:59:59.999Z`) },
      baris: { some: { akunId: { in: [...idKas] } } },
    },
    include: { baris: { include: { akun: true } } },
  });

  const penerimaan = new Map();
  const pengeluaran = new Map();
  let mutasiKas = 0;

  for (const trx of transaksiList) {
    for (const baris of trx.baris) {
      const nilai = Number(baris.debit) - Number(baris.kredit);
      if (idKas.has(baris.akunId)) {
        mutasiKas += nilai;
        continue;
      }
      if (nilai === 0) continue;
      // Lawan akun dikredit → kas masuk. Lawan akun didebit → kas keluar.
      const target = nilai < 0 ? penerimaan : pengeluaran;
      const label = barisArusKas(baris.akun);
      target.set(label, (target.get(label) || 0) + Math.abs(nilai));
    }
  }

  const keBaris = (map) =>
    [...map.entries()]
      .map(([label, nilai]) => ({ label, nilai }))
      .sort((a, b) => b.nilai - a.nilai);

  const barisPenerimaan = keBaris(penerimaan);
  const barisPengeluaran = keBaris(pengeluaran);
  const totalPenerimaan = barisPenerimaan.reduce((s, r) => s + r.nilai, 0);
  const totalPengeluaran = barisPengeluaran.reduce((s, r) => s + r.nilai, 0);

  const kenaikanBersih = totalPenerimaan - totalPengeluaran;
  const saldoAkhir = saldoAwal + kenaikanBersih;

  // Kontrol: kenaikan bersih versi rincian harus sama dengan mutasi kas
  // yang benar-benar tercatat di akun Kas & Bank.
  const selisih = bulatkan(kenaikanBersih - mutasiKas);

  return {
    startDate,
    endDate,
    saldoAwal,
    penerimaan: barisPenerimaan,
    totalPenerimaan,
    pengeluaran: barisPengeluaran,
    totalPengeluaran,
    kenaikanBersih,
    saldoAkhir,
    selisih,
    isBalance: selisih === 0,
  };
}

// ─────────────────────────────────────────────
// LABA RUGI RINCI (sheet "IS-BI")
//
// Isinya sama dengan Laba Rugi, bedanya beban digabung per `grupBeban`
// (mis. 6.1001 + 6.1002 + 6.1003 jadi satu baris "Gaji, Tunjangan, Bonus,
// Honorarium, THR, dsb"). Akun tanpa grupBeban tampil sebagai barisnya
// sendiri, persis layout di sheet.
// ─────────────────────────────────────────────

function gabungPerGrup(items) {
  const hasil = [];
  const index = new Map();

  for (const item of items) {
    const grup = item.akun.grupBeban;
    if (!grup) {
      hasil.push({ label: item.akun.nama, saldo: item.saldo, akun: [item.akun] });
      continue;
    }
    const existing = index.get(grup);
    if (existing) {
      existing.saldo += item.saldo;
      existing.akun.push(item.akun);
    } else {
      const baris = { label: grup, saldo: item.saldo, akun: [item.akun] };
      index.set(grup, baris);
      hasil.push(baris);
    }
  }
  return hasil;
}

async function computeLabaRugiRinci(startDate, endDate) {
  const data = await computeLabaRugi(startDate, endDate);
  return {
    ...data,
    hargaPokokRinci: gabungPerGrup(data.hargaPokok),
    bebanPenjualanRinci: gabungPerGrup(data.bebanPenjualan),
    bebanAdministrasiRinci: gabungPerGrup(data.bebanAdministrasi),
    bebanUsahaRinci: gabungPerGrup([...data.bebanPenjualan, ...data.bebanAdministrasi]),
  };
}

// ─────────────────────────────────────────────
// Util
// ─────────────────────────────────────────────

function bulatkan(n) {
  return Math.round(n * 100) / 100;
}

/** Tanggal sehari sebelum `tanggal`, dipakai buat batas "saldo awal periode". */
function tanggalSebelum(tanggal) {
  const d = new Date(`${tanggal}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

// ─────────────────────────────────────────────
// Handler
// ─────────────────────────────────────────────

const getNeracaSaldo = async (req, res) => {
  try {
    const rentang = wajibRentang(req, res);
    if (!rentang) return;
    const data = await computeNeracaSaldo(rentang.startDate, rentang.endDate);
    return res.status(200).json({ data });
  } catch (error) {
    console.error("[getNeracaSaldo error]", error);
    return res.status(500).json({ message: "Terjadi kesalahan server." });
  }
};

const getArusKas = async (req, res) => {
  try {
    const rentang = wajibRentang(req, res);
    if (!rentang) return;
    const data = await computeArusKas(rentang.startDate, rentang.endDate);
    return res.status(200).json({ data });
  } catch (error) {
    console.error("[getArusKas error]", error);
    return res.status(500).json({ message: "Terjadi kesalahan server." });
  }
};

const getLaporanLabaRugiRinci = async (req, res) => {
  try {
    const rentang = wajibRentang(req, res);
    if (!rentang) return;
    const data = await computeLabaRugiRinci(rentang.startDate, rentang.endDate);
    return res.status(200).json({ data });
  } catch (error) {
    console.error("[getLaporanLabaRugiRinci error]", error);
    return res.status(500).json({ message: "Terjadi kesalahan server." });
  }
};

module.exports = {
  computeNeracaSaldo,
  computeArusKas,
  computeLabaRugiRinci,
  getNeracaSaldo,
  getArusKas,
  getLaporanLabaRugiRinci,
};
