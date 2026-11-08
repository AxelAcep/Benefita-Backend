// Controller Import Jurnal Keuangan dari file Excel "DATA KEUANGAN".
//
// Dua endpoint, sengaja dipisah supaya user bisa benerin dulu sebelum data
// masuk:
//
//   POST /api/jurnal/import/preview  — upload file, dapat daftar calon
//                                      jurnal. TIDAK nulis ke database.
//   POST /api/jurnal/import/commit   — kirim balik daftar yang sudah
//                                      dibenerin, baru disimpan.
const fs = require("fs");
const { prisma, createJurnalTransaksi } = require("../services/jurnal.service");
const { parseFile } = require("../services/import-jurnal.service");

const SUMBER = "IMPORT_EXCEL";

/** Peta kode akun → { id, nama } untuk semua akun aktif. */
async function petaAkun() {
  const akunList = await prisma.akun.findMany({
    where: { kode: { not: null } },
    select: { id: true, kode: true, nama: true, isActive: true },
  });
  const peta = new Map();
  for (const a of akunList) peta.set(a.kode, a);
  return peta;
}

/** Lengkapi tiap baris dengan id & nama akun, tandai kode yang gak dikenal. */
function lengkapiAkun(rows, peta) {
  return rows.map((r) => {
    const debit = r.akunDebit ? peta.get(r.akunDebit) : null;
    const kredit = r.akunKredit ? peta.get(r.akunKredit) : null;

    // Kode ada di aturan tapi akunnya gak ada di master → diperlakukan sama
    // seperti anomali, biar gak gagal diam-diam waktu commit.
    const kodeTidakDikenal =
      (r.akunDebit && !debit) || (r.akunKredit && !kredit) ? true : false;

    return {
      ...r,
      akunDebitId: debit?.id ?? null,
      akunDebitNama: debit?.nama ?? null,
      akunKreditId: kredit?.id ?? null,
      akunKreditNama: kredit?.nama ?? null,
      kodeTidakDikenal,
      anomali: r.anomali || kodeTidakDikenal,
    };
  });
}

// ─────────────────────────────────────────────
// PREVIEW
// ─────────────────────────────────────────────

const previewImportJurnal = async (req, res) => {
  const path = req.file?.path;
  try {
    if (!path) return res.status(400).json({ message: "File Excel wajib diunggah (field: file)" });

    const { rows, ringkasan } = await parseFile(path);
    if (!rows.length) {
      return res.status(400).json({
        message: `Tidak ada transaksi terbaca. Sheet yang ditemukan: ${ringkasan.sheetDitemukan.join(", ") || "(kosong)"}. Dibutuhkan sheet "Pendapatan" dan/atau "Kas-Bank".`,
      });
    }

    const lengkap = lengkapiAkun(rows, await petaAkun());

    // Tandai baris yang nomor jurnalnya sudah ada — itu artinya file ini
    // (atau sebagiannya) pernah diimport.
    const sudahAda = await prisma.jurnalTransaksi.findMany({
      where: { noJurnal: { in: lengkap.map((r) => r.noJurnal) } },
      select: { noJurnal: true },
    });
    const setSudahAda = new Set(sudahAda.map((t) => t.noJurnal));
    for (const r of lengkap) r.sudahDiimport = setSudahAda.has(r.noJurnal);

    const anomali = lengkap.filter((r) => r.anomali).length;

    return res.status(200).json({
      data: {
        rows: lengkap,
        ringkasan: {
          ...ringkasan,
          anomali,
          cocok: lengkap.length - anomali,
          sudahDiimport: setSudahAda.size,
        },
      },
    });
  } catch (error) {
    console.error("[previewImportJurnal error]", error);
    return res.status(500).json({ message: `Gagal membaca file: ${error.message}` });
  } finally {
    // File cuma dipakai sekali buat parsing, gak perlu disimpan.
    if (path) fs.promises.unlink(path).catch(() => {});
  }
};

// ─────────────────────────────────────────────
// COMMIT
// ─────────────────────────────────────────────

const commitImportJurnal = async (req, res) => {
  try {
    const rows = Array.isArray(req.body?.rows) ? req.body.rows : null;
    if (!rows || !rows.length) {
      return res.status(400).json({ message: "Body harus berisi array `rows` hasil preview" });
    }

    const peta = await petaAkun();
    const siap = [];
    const dilewati = [];

    for (const r of rows) {
      const debit = r.akunDebit ? peta.get(r.akunDebit) : null;
      const kredit = r.akunKredit ? peta.get(r.akunKredit) : null;
      const nominal = Number(r.nominal);

      if (!debit || !kredit) {
        dilewati.push({ noJurnal: r.noJurnal, alasan: "Akun debit/kredit belum dilengkapi" });
        continue;
      }
      if (debit.id === kredit.id) {
        dilewati.push({ noJurnal: r.noJurnal, alasan: "Akun debit dan kredit sama" });
        continue;
      }
      if (!Number.isFinite(nominal) || nominal <= 0) {
        dilewati.push({ noJurnal: r.noJurnal, alasan: "Nominal tidak valid" });
        continue;
      }
      const tanggal = new Date(r.tanggal);
      if (Number.isNaN(tanggal.getTime())) {
        dilewati.push({ noJurnal: r.noJurnal, alasan: "Tanggal tidak valid" });
        continue;
      }
      siap.push({ r, debit, kredit, nominal, tanggal });
    }

    // Nomor jurnal yang sudah ada di-skip, bukan bikin seluruh import gagal —
    // supaya import ulang sisa baris yang tadi anomali tetap bisa jalan.
    const sudahAda = await prisma.jurnalTransaksi.findMany({
      where: { noJurnal: { in: siap.map((s) => s.r.noJurnal) } },
      select: { noJurnal: true },
    });
    const setSudahAda = new Set(sudahAda.map((t) => t.noJurnal));

    let dibuat = 0;
    const createdBy = req.user?.pegawaiId ?? null;

    for (const { r, debit, kredit, nominal, tanggal } of siap) {
      if (setSudahAda.has(r.noJurnal)) {
        dilewati.push({ noJurnal: r.noJurnal, alasan: "Sudah pernah diimport" });
        continue;
      }
      await prisma.$transaction(async (tx) => {
        const trx = await createJurnalTransaksi(tx, {
          tanggal,
          deskripsi: r.keterangan,
          sumber: SUMBER,
          createdBy,
          baris: [
            { akunId: debit.id, debit: nominal, kredit: 0, keterangan: r.noBukti || null },
            { akunId: kredit.id, debit: 0, kredit: nominal, keterangan: r.noBukti || null },
          ],
        });
        // Pakai nomor deterministik dari file, bukan nomor urut biasa, supaya
        // import kedua kali ketahuan duplikatnya.
        await tx.jurnalTransaksi.update({ where: { id: trx.id }, data: { noJurnal: r.noJurnal } });
      });
      dibuat++;
    }

    return res.status(201).json({
      message: `${dibuat} jurnal berhasil diimport`,
      data: { dibuat, dilewati: dilewati.length, detailDilewati: dilewati.slice(0, 50) },
    });
  } catch (error) {
    console.error("[commitImportJurnal error]", error);
    return res.status(500).json({ message: `Gagal menyimpan import: ${error.message}` });
  }
};

module.exports = { previewImportJurnal, commitImportJurnal };
