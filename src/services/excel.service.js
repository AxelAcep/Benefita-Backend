// services/excel.service.js
//
// Penulis file .xlsx untuk semua export laporan keuangan (menggantikan
// export PDF).
//
// Bedanya dengan PDF: angka ditulis sebagai ANGKA, bukan string "Rp1.000".
// Jadi hasil download langsung bisa dijumlah, difilter dan di-pivot di
// Excel. Format rupiah cuma tampilan (numFmt), nilainya tetap numerik.
const ExcelJS = require("exceljs");

// Format angka rupiah: ribuan bertitik, negatif dalam kurung merah.
const FORMAT_RUPIAH = '#,##0;[Red](#,##0)';
const FORMAT_PERSEN = '0.0%';
const FORMAT_TANGGAL = "dd/mm/yyyy";

const WARNA = {
  judulBagian: "FFF4F4F5",
  subtotal: "FFFAFAFA",
  total: "FFE4E4E7",
  hasil: "FFD1FAE5",
  kepala: "FF18181B",
};

function newWorkbook() {
  const wb = new ExcelJS.Workbook();
  wb.creator = "Benefita";
  wb.created = new Date();
  return wb;
}

/**
 * Tulis satu sheet laporan: judul, subjudul, baris kepala kolom, lalu isi.
 *
 * @param {ExcelJS.Workbook} wb
 * @param {object} opt
 * @param {string} opt.nama       nama sheet (maks 31 karakter, aturan Excel)
 * @param {string} opt.judul
 * @param {string} [opt.subjudul]
 * @param {Array<{label: string, width?: number, type?: "text"|"number"|"persen"|"tanggal"}>} opt.columns
 * @param {Array<{cells: any[], bold?: boolean, fill?: string, indent?: number, kepala?: boolean}>} opt.rows
 */
function sheetLaporan(wb, { nama, judul, subjudul, columns, rows }) {
  const ws = wb.addWorksheet(String(nama).slice(0, 31));
  const jumlahKolom = columns.length;

  ws.mergeCells(1, 1, 1, jumlahKolom);
  const selJudul = ws.getCell(1, 1);
  selJudul.value = judul;
  selJudul.font = { bold: true, size: 14 };

  if (subjudul) {
    ws.mergeCells(2, 1, 2, jumlahKolom);
    const selSub = ws.getCell(2, 1);
    selSub.value = subjudul;
    selSub.font = { size: 10, color: { argb: "FF71717A" } };
  }

  const barisKepala = subjudul ? 4 : 3;
  const kepala = ws.getRow(barisKepala);
  columns.forEach((c, i) => {
    const sel = kepala.getCell(i + 1);
    sel.value = c.label;
    sel.font = { bold: true, color: { argb: "FFFFFFFF" } };
    sel.fill = { type: "pattern", pattern: "solid", fgColor: { argb: WARNA.kepala } };
    sel.alignment = { horizontal: c.type && c.type !== "text" ? "right" : "left" };
    ws.getColumn(i + 1).width = c.width ?? 18;
  });
  kepala.commit?.();

  rows.forEach((r, idx) => {
    const row = ws.getRow(barisKepala + 1 + idx);
    r.cells.forEach((nilai, i) => {
      const sel = row.getCell(i + 1);
      const tipe = columns[i]?.type ?? "text";

      sel.value = nilai === null || nilai === undefined || nilai === "" ? null : nilai;

      if (typeof nilai === "number") {
        if (tipe === "persen") sel.numFmt = FORMAT_PERSEN;
        else sel.numFmt = FORMAT_RUPIAH;
      }
      if (tipe === "tanggal" && nilai instanceof Date) sel.numFmt = FORMAT_TANGGAL;

      if (r.bold) sel.font = { bold: true };
      if (r.fill) sel.fill = { type: "pattern", pattern: "solid", fgColor: { argb: r.fill } };
      if (i === 0 && r.indent) sel.alignment = { indent: r.indent };
      if (tipe !== "text") sel.alignment = { ...(sel.alignment || {}), horizontal: "right" };
    });
    row.commit?.();
  });

  // Baris kepala dibekukan + autofilter, biar laporan panjang enak discroll.
  ws.views = [{ state: "frozen", ySplit: barisKepala }];
  if (rows.length > 1) {
    ws.autoFilter = {
      from: { row: barisKepala, column: 1 },
      to: { row: barisKepala + rows.length, column: jumlahKolom },
    };
  }

  return ws;
}

/** Kirim workbook sebagai file download .xlsx. */
async function kirimExcel(res, wb, namaFile) {
  res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  res.setHeader("Content-Disposition", `attachment; filename="${namaFile}"`);
  await wb.xlsx.write(res);
  res.end();
}

/** Angka aman buat sel Excel — Prisma Decimal/string jadi number. */
function angka(v) {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

function tanggalExcel(v) {
  if (!v) return null;
  const d = v instanceof Date ? v : new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
}

module.exports = {
  newWorkbook,
  sheetLaporan,
  kirimExcel,
  angka,
  tanggalExcel,
  WARNA,
  FORMAT_RUPIAH,
};
