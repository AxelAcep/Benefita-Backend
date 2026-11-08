// services/import-jurnal.service.js
//
// Parser file "DATA KEUANGAN <tahun>.xlsx" jadi calon jurnal double-entry.
//
// Alurnya dua tahap, sengaja dipisah:
//   1. parseFile()  — baca Excel, tebak akun lawan dari keyword, TIDAK
//                     nyentuh database sama sekali. Hasilnya dipreview di FE.
//   2. (controller) — user benerin baris yang akunnya kosong, baru di-commit
//                     jadi JurnalTransaksi beneran.
//
// Sisi kas/bank SELALU pasti (ketahuan dari blok kolom mana barisnya
// berasal). Yang perlu ditebak cuma akun lawannya, dan satu-satunya sinyal
// adalah teks bebas di kolom KETERANGAN — kolom CASHFLOW CATEGORY di file
// ini kosong (isinya cuma "-" atau "0").
const ExcelJS = require("exceljs");

// ─────────────────────────────────────────────
// Sheet "Kas-Bank": 4 buku kas berjajar ke samping, masing-masing 10 kolom
// (MONTH, TGL, NO BUKTI, CHECK/BG, KETERANGAN, CASHFLOW CATEGORY, MASUK,
// KELUAR, SALDO, pemisah). Offset di bawah 0-based dari kolom A.
// ─────────────────────────────────────────────
const BLOK_KAS = [
  { offset: 0, kode: "1.2001", nama: "Bank Mandiri Pancoran" },
  { offset: 10, kode: "1.2002", nama: "Bank Mandiri Cikarang" },
  { offset: 20, kode: "1.2003", nama: "Bank Permata" },
  { offset: 30, kode: "1.1001", nama: "Buku Kas IDR" },
];

const KOLOM = { tgl: 1, noBukti: 2, keterangan: 4, masuk: 6, keluar: 7 };

// Baris pembuka tiap buku — saldonya sudah ada di akun.saldoAwal, jadi
// jangan dijadikan jurnal (kalau ikut, saldo kas dobel).
const POLA_SALDO_AWAL = /^\s*(saldo\s+awal|saldo\s+desember|opening\s+balance)/i;

// ─────────────────────────────────────────────
// ATURAN KEYWORD — diperiksa berurutan, yang pertama cocok dipakai.
// Taruh yang paling spesifik di atas. `arah` membatasi aturan ke transaksi
// MASUK atau KELUAR saja; null berarti berlaku untuk dua-duanya.
// ─────────────────────────────────────────────
const ATURAN = [
  // — Biaya administrasi bank. WAJIB di atas aturan transfer: teks
  //   "BIAYA TRANSFER BANK" itu beban admin, bukan pindah buku kas.
  {
    nama: "Biaya bank",
    pola: /biaya\s*(admin|administrasi|bank|kartu|transfer)|referensi\s*bank|rekening\s*koran|materai\s*bank/i,
    kode: "6.1028",
  },

  // — Transfer antar buku kas sendiri. WAJIB paling atas: kalau kena aturan
  //   beban di bawahnya, beban jadi dobel ratusan juta. Akun lawannya buku
  //   kas yang lain, dan file gak nyebut yang mana, jadi dibiarkan kosong
  //   supaya user yang pilih.
  {
    nama: "Transfer antar kas/bank",
    pola: /\btransfer\b|\b(dari|ke)\s*rek(ening)?\b|\b(setor|tarik)\s*tunai\b/i,
    kode: null,
    transferInternal: true,
  },

  // — Pajak & iuran
  // Pajak atas bunga bank — harus di atas aturan pajak lain supaya
  // "Pajak Atas Bunga Bulan Januari" gak kebaca sebagai pajak kendaraan.
  { nama: "Pajak bunga bank", pola: /pajak\s+(atas\s+)?(bunga|jasa\s*giro)|^pajak\s+bulan\b/i, kode: "8.1001" },

  { nama: "PPh Pasal 21", pola: /pph\s*(pasal\s*)?21/i, kode: "2.4002" },
  { nama: "PPh Pasal 23", pola: /pph\s*(pasal\s*)?23/i, kode: "2.4003" },
  { nama: "PPh Pasal 25", pola: /pph\s*(pasal\s*)?25/i, kode: "2.4004" },
  { nama: "PPh Pasal 29", pola: /pph\s*(pasal\s*)?29/i, kode: "2.4006" },
  { nama: "PPh Final", pola: /pph\s*final/i, kode: "2.4005" },
  { nama: "PPN", pola: /\bppn\b/i, kode: "2.6001" },
  { nama: "BPJS Ketenagakerjaan", pola: /bpjs\s*(tk|ketenagakerjaan)/i, kode: "2.3002" },
  { nama: "BPJS Kesehatan", pola: /bpjs\s*kesehatan/i, kode: "2.3003" },

  // — Penerimaan dari pelanggan
  { nama: "Pelunasan piutang", pola: /pembayaran\s+dari/i, kode: "1.3004", arah: "MASUK" },
  // Sebagian baris MASUK keterangannya cuma nama perusahaan ("PT Wira Cipta
  // Perkasa"). Uang masuk dari perusahaan = pelunasan tagihan.
  { nama: "Pelunasan piutang (nama perusahaan)", pola: /^\s*(pt|cv|koperasi)\b/i, kode: "1.3004", arah: "MASUK" },

  // — Harga pokok jasa (kelas 5)
  { nama: "Jasa ujian/sertifikasi", pola: /\b(ujian|sertifikasi|asesor|asesmen)\b/i, kode: "5.1002" },
  { nama: "Paket meeting hotel", pola: /\b(hotel|meeting\s*room|paket\s*meeting)\b/i, kode: "5.1003" },
  { nama: "Upah & imbalan instruktur", pola: /\b(instruktur|pengajar|honor|fee\s*trainer)\b/i, kode: "5.1001" },
  { nama: "Uang saku/perjalanan dinas", pola: /\b(uang\s*saku|perjalanan\s*dinas|perjadin)\b/i, kode: "5.1004" },
  { nama: "Lunch & snack", pola: /\b(lunch|snack)\b|konsumsi.{0,14}(pelatihan|\bpel\b)/i, kode: "5.1005" },
  { nama: "Souvenir", pola: /\bsouvenir\b/i, kode: "5.1007" },

  // — Beban operasional (kelas 6)
  { nama: "Gaji", pola: /\b(gaji|payroll)\b/i, kode: "6.1001" },
  { nama: "THR/Bonus", pola: /\b(thr|bonus)\b/i, kode: "6.1002" },
  {
    nama: "Tunjangan natura",
    pola: /\b(rawat\s*jalan|berobat|obat|kacamata|kaca\s*mata|natura|dokter|klinik|rumah\s*sakit|gigi)/i,
    kode: "6.1003",
  },
  { nama: "BBM/Tol/Parkir", pola: /\b(bbm|tol|parkir|e-?money|pertalite|pertamax|bensin)\b/i, kode: "6.1004" },
  { nama: "Maintenance kendaraan", pola: /\b(service|servis|sparepart|ban\s*mobil|maintenance\s*(mobil|motor|kendaraan))\b/i, kode: "6.1005" },
  { nama: "STNK/KIR & pajak kendaraan", pola: /\b(stnk|kir)\b|pajak\s*(kendaraan|mobil|motor)/i, kode: "6.1006" },
  { nama: "Transport lokal", pola: /\b(transport|grab|gojek|taksi|taxi|ojek)\b/i, kode: "6.1007" },
  {
    nama: "Pengiriman dokumen/barang",
    pola: /\b(ekspedisi|kurir|jne|tiki|ongkir)\b|(pengiriman|kirim)\s*(dokumen|barang|paket)/i,
    kode: "6.1008",
  },
  { nama: "Tiket perjalanan", pola: /\b(tiket|pesawat|airport|boarding)\b/i, kode: "6.1009" },
  { nama: "Sewa bangunan", pola: /\bsewa\s*(gedung|bangunan|kantor|ruko)\b/i, kode: "6.1013" },
  { nama: "Sewa lainnya", pola: /\bsewa\b/i, kode: "6.1014" },
  { nama: "Komisi", pola: /\bkomisi\b/i, kode: "6.1016" },
  { nama: "Kunjungan pelanggan", pola: /\b(kunjungan|visit)\s*(ke\s*)?(pelanggan|customer|client)\b/i, kode: "6.1017" },
  { nama: "Konsultan", pola: /\b(konsultan|consultant|notaris|legal)\b/i, kode: "6.1019" },
  { nama: "Listrik & air", pola: /\b(listrik|pln|air|pdam|pam|token)\b/i, kode: "6.1020" },
  { nama: "Telepon/internet", pola: /\b(telepon|telpon|pulsa|internet|wifi|indihome|zoom|hp|pascabayar)\b/i, kode: "6.1021" },
  {
    nama: "Stationary & materai",
    pola: /\b(atk|stationary|alat\s*tulis|materai|kertas|tinta|toner|ballpoint|pulpen|spidol|stabilo|amplop|map)\b/i,
    kode: "6.1022",
  },
  { nama: "Foto copy/cetak/jilid", pola: /\b(foto\s*copy|fotocopy|fotokopi|cetak|print|jilid|banner)\b/i, kode: "6.1023" },
  {
    nama: "Membership/langganan",
    pola: /\b(membership|langganan|subscription|domain|hosting|lisensi|license)\b|iuran\s*(asosiasi|keanggotaan)/i,
    kode: "6.1024",
  },
  {
    nama: "Konsumsi/pantry",
    pola: /\b(pantry|galon|air\s*minum|gula|teh|kopi|tisu|gas)\b|snack\s*kantor|konsumsi\s*rapat|makan\s*siang/i,
    kode: "6.1025",
  },
  { nama: "Umum kantor", pola: /\b(kebersihan|cleaning|sampah|keamanan|satpam|perlengkapan\s*kantor)\b/i, kode: "6.1026" },
  { nama: "Perijinan/dokumen", pola: /\b(perijinan|perizinan|izin|akta|legalisir)\b/i, kode: "6.1027" },
  { nama: "Biaya pajak", pola: /\bbiaya\s*pajak\b/i, kode: "6.1029" },
  { nama: "Asuransi", pola: /\basuransi\b/i, kode: "6.1030" },
  { nama: "Pelatihan karyawan", pola: /\b(pelatihan|training)\s*(karyawan|staf|internal)\b/i, kode: "6.1031" },

  // — Lain-lain
  { nama: "Pajak bunga bank", pola: /\bpajak\s*(bunga|jasa\s*giro)\b/i, kode: "8.1001" },
  { nama: "Pendapatan bunga bank", pola: /\b(bunga|jasa\s*giro)\b/i, kode: "7.1001", arah: "MASUK" },
];

/**
 * Tebak akun lawan dari teks KETERANGAN.
 * @returns {{kode: string|null, aturan: string|null, transferInternal: boolean}}
 */
function tebakAkun(keterangan, arah) {
  const teks = String(keterangan || "");
  for (const a of ATURAN) {
    if (a.arah && a.arah !== arah) continue;
    if (a.pola.test(teks)) {
      return { kode: a.kode, aturan: a.nama, transferInternal: Boolean(a.transferInternal) };
    }
  }
  return { kode: null, aturan: null, transferInternal: false };
}

// ─────────────────────────────────────────────
// Util baca sel
// ─────────────────────────────────────────────

function angka(v) {
  if (v === null || v === undefined) return 0;
  if (typeof v === "number") return v;
  if (typeof v === "object" && v.result !== undefined) return angka(v.result);
  const n = Number(String(v).replace(/[^\d.,-]/g, "").replace(/\.(?=\d{3}\b)/g, "").replace(",", "."));
  return Number.isFinite(n) ? n : 0;
}

function teks(v) {
  if (v === null || v === undefined) return "";
  if (typeof v === "object") {
    if (v.richText) return v.richText.map((t) => t.text).join("");
    if (v.text !== undefined) return String(v.text);
    if (v.result !== undefined) return String(v.result);
  }
  return String(v).replace(/ /g, " ").trim();
}

function tanggal(v) {
  if (v instanceof Date) return v;
  if (typeof v === "object" && v?.result instanceof Date) return v.result;
  // new Date(null) dan new Date(0) itu 1 Januari 1970, BUKAN Invalid Date —
  // tanpa guard ini sel kosong jadi jurnal bertanggal 1970.
  if (v === null || v === undefined || v === "" || v === 0 || v === "-") return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) || d.getFullYear() < 2000 ? null : d;
}

/** Nilai sel berdasarkan index 0-based dari kolom A. */
function sel(row, idx) {
  return row.getCell(idx + 1).value;
}

// ─────────────────────────────────────────────
// Sheet "Kas-Bank"
// ─────────────────────────────────────────────

function parseKasBank(ws) {
  const hasil = [];
  if (!ws) return hasil;

  ws.eachRow((row, nomorBaris) => {
    if (nomorBaris < 8) return; // baris 1-7 header

    for (const blok of BLOK_KAS) {
      const keterangan = teks(sel(row, blok.offset + KOLOM.keterangan));
      const masuk = angka(sel(row, blok.offset + KOLOM.masuk));
      const keluar = angka(sel(row, blok.offset + KOLOM.keluar));

      if (!keterangan) continue;
      if (POLA_SALDO_AWAL.test(keterangan)) continue;
      if (masuk === 0 && keluar === 0) continue;

      const arah = masuk > 0 ? "MASUK" : "KELUAR";
      const nominal = masuk > 0 ? masuk : keluar;
      const tebakan = tebakAkun(keterangan, arah);

      hasil.push({
        sumber: "Kas-Bank",
        baris: nomorBaris,
        buku: blok.nama,
        tanggal: tanggal(sel(row, blok.offset + KOLOM.tgl)),
        noBukti: teks(sel(row, blok.offset + KOLOM.noBukti)),
        keterangan,
        arah,
        nominal,
        akunKas: blok.kode,
        akunLawan: tebakan.kode,
        aturan: tebakan.aturan,
        transferInternal: tebakan.transferInternal,
        anomali: tebakan.kode === null,
      });
    }
  });

  return hasil;
}

// ─────────────────────────────────────────────
// Sheet "Pendapatan"
//
// Tiap baris = satu invoice. Yang dibuat di sini CUMA jurnal pengakuan
// pendapatan (piutang vs pendapatan usaha) dan pemotongan PPh. Jurnal
// penerimaan uangnya datang dari sheet Kas-Bank — kalau dibuat di sini juga,
// kasnya dobel.
// ─────────────────────────────────────────────

const KOL_PENDAPATAN = {
  no: 0,
  tglInvoice: 3,
  customer: 5,
  pelatihan: 7,
  peserta: 9,
  nilai: 10,
  diskon: 11,
  totalBayar: 12,
  pph: 13,
  total: 14,
  tglBayar: 16,
  bayar: 17,
};
const KOL_INVOICE = 2;

/** Akun piutang mengikuti TAHUN INVOICE, bukan tahun pembayaran. */
const PIUTANG_PER_TAHUN = { 2022: "1.3001", 2023: "1.3002", 2024: "1.3003", 2025: "1.3004" };

function akunPiutang(tglInvoice) {
  if (!tglInvoice) return null;
  return PIUTANG_PER_TAHUN[tglInvoice.getFullYear()] || null;
}

function parsePendapatan(ws) {
  const hasil = [];
  if (!ws) return hasil;

  ws.eachRow((row, nomorBaris) => {
    if (nomorBaris < 6) return; // baris 1-5 judul & header

    const noInvoice = teks(sel(row, KOL_INVOICE));
    const tglInvoice = tanggal(sel(row, KOL_PENDAPATAN.tglInvoice));
    const nilai = angka(sel(row, KOL_PENDAPATAN.totalBayar)); // sudah net diskon
    if (!noInvoice || nilai === 0) return;

    const piutang = akunPiutang(tglInvoice);
    const customer = teks(sel(row, KOL_PENDAPATAN.customer));
    const pph = angka(sel(row, KOL_PENDAPATAN.pph));
    const bayar = angka(sel(row, KOL_PENDAPATAN.bayar));
    const tglBayar = tanggal(sel(row, KOL_PENDAPATAN.tglBayar));

    // 1. Pengakuan pendapatan: Debit Piutang, Kredit Pendapatan Usaha.
    hasil.push({
      sumber: "Pendapatan",
      jenis: "INVOICE",
      baris: nomorBaris,
      tanggal: tglInvoice,
      noBukti: noInvoice,
      keterangan: `Invoice ${noInvoice} - ${customer}`,
      nominal: nilai,
      akunDebit: piutang,
      akunKredit: "4.1001",
      aturan: piutang ? `Piutang tahun ${tglInvoice.getFullYear()}` : null,
      anomali: piutang === null,
    });

    // 2. PPh yang dipotong customer: Debit PPh Dibayar Dimuka, Kredit
    //    Piutang. Tanpa ini piutang gak pernah lunas — sisa selisihnya
    //    persis sebesar total PPh setahun.
    if (pph > 0 && bayar > 0) {
      hasil.push({
        sumber: "Pendapatan",
        jenis: "PPH_DIPOTONG",
        baris: nomorBaris,
        tanggal: tglBayar || tglInvoice,
        noBukti: noInvoice,
        keterangan: `PPh Pasal 23 dipotong - ${noInvoice} - ${customer}`,
        nominal: pph,
        akunDebit: "1.7004",
        akunKredit: piutang,
        aturan: "PPh Pasal 23 dipotong pelanggan",
        anomali: piutang === null,
      });
    }
  });

  return hasil;
}

// ─────────────────────────────────────────────
// Entry point
// ─────────────────────────────────────────────

/**
 * Baca file Excel jadi daftar calon jurnal. Tidak menyentuh database.
 * @param {string} path lokasi file .xlsx
 */
async function parseFile(path) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(path);

  const kasBank = parseKasBank(wb.getWorksheet("Kas-Bank"));
  const pendapatan = parsePendapatan(wb.getWorksheet("Pendapatan"));
  const rows = keJurnal([...pendapatan, ...kasBank]);

  const anomali = rows.filter((r) => r.anomali).length;
  const transfer = rows.filter((r) => r.transferInternal).length;

  return {
    rows,
    ringkasan: {
      total: rows.length,
      pendapatan: pendapatan.length,
      kasBank: kasBank.length,
      cocok: rows.length - anomali,
      anomali,
      transferInternal: transfer,
      sheetDitemukan: wb.worksheets.map((w) => w.name),
    },
  };
}

// ─────────────────────────────────────────────
// Normalisasi jadi bentuk jurnal (debit/kredit) yang dipakai FE & commit.
//
// Baris Kas-Bank cuma punya "arah" + akun kasnya; di sini diterjemahkan:
//   MASUK  → Debit akun kas,   Kredit akun lawan
//   KELUAR → Debit akun lawan, Kredit akun kas
// Baris Pendapatan sudah punya akunDebit/akunKredit sendiri.
// ─────────────────────────────────────────────

/**
 * noJurnal deterministik supaya import kedua kali atas file yang sama
 * ditolak unique constraint, bukan diam-diam jadi dobel.
 */
function noJurnalImport(r) {
  const jenis = r.jenis || r.arah || "TRX";
  // Sheet Kas-Bank punya 4 buku berjajar di BARIS yang sama, jadi nomor
  // baris saja gak unik — kode akun kasnya harus ikut.
  const buku = r.akunKas ? `/${r.akunKas}` : "";
  return `IMP/${r.sumber}/${r.baris}${buku}/${jenis}`;
}

function keJurnal(rows) {
  return rows.map((r, i) => {
    let akunDebit = r.akunDebit ?? null;
    let akunKredit = r.akunKredit ?? null;

    if (r.sumber === "Kas-Bank") {
      akunDebit = r.arah === "MASUK" ? r.akunKas : r.akunLawan;
      akunKredit = r.arah === "MASUK" ? r.akunLawan : r.akunKas;
    }

    return {
      id: i + 1,
      noJurnal: noJurnalImport(r),
      sumber: r.sumber,
      jenis: r.jenis || r.arah || null,
      baris: r.baris,
      buku: r.buku || null,
      akunKas: r.akunKas || null,
      tanggal: r.tanggal,
      noBukti: r.noBukti || "",
      keterangan: r.keterangan,
      nominal: r.nominal,
      akunDebit,
      akunKredit,
      aturan: r.aturan,
      transferInternal: Boolean(r.transferInternal),
      // Baris anomali: akun lawannya belum ketemu, atau tanggalnya kosong
      // di file. Dua-duanya bikin baris gak bisa dijadikan jurnal.
      anomali: !akunDebit || !akunKredit || !r.tanggal,
      tanggalKosong: !r.tanggal,
    };
  });
}

module.exports = {
  parseFile,
  keJurnal,
  noJurnalImport,
  parseKasBank,
  parsePendapatan,
  tebakAkun,
  ATURAN,
  BLOK_KAS,
};
