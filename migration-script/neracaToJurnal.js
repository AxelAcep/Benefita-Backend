/**
 * Migrasi TableNeraca (buku kas tunggal lama, hasil import dari lp_neraca MySQL
 * via neracaMigration.js) -> Akun (COA) + JurnalTransaksi/JurnalBaris (double-entry,
 * fitur Keuangan baru).
 *
 * TableNeraca itu BUKAN double-entry — tiap baris cuma catat debit (uang masuk)
 * ATAU kredit (uang keluar) dari SATU rekening kas/bank gabungan, dengan
 * `jenisBiaya.kode` sebagai tag kategori. Supaya fitur Jurnal/Neraca baru
 * (double-entry, akun per kategori) bisa jalan dengan histori data asli,
 * tiap baris TableNeraca di-generate jadi 1 JurnalTransaksi (sumber =
 * "MIGRASI_LAMA") dengan 2 JurnalBaris:
 *   - Akun "Kas & Bank (Migrasi Lama)"  : sisi sama persis dgn nerDebet/nerKredit asli
 *   - Akun hasil mapping kode jenisBiaya: sisi KEBALIKANNYA (lawan transaksi)
 *
 * Chart of Account (Akun) di-derive otomatis dari 44 TableJenisBiaya + 1 akun
 * Kas gabungan (total 45 akun) — BUKAN dari 79 akun dummy di DB lama
 * (schema `benefita` yang di-pointing .env), yang terbukti data seed/demo
 * (lihat chat: createdBy semua = pegawai fiktif "Budi Santoso", createdAt
 * semua sama persis 2026-09-20).
 *
 * Mapping kategori (hasil audit kode x deskripsi x pola transaksi, lihat chat):
 *   A01   Pendapatan (bucket utama, ~25M dominan debit)      -> PENDAPATAN
 *   A0101 Pendapatan Bunga (sub, tidak terpakai di data)      -> PENDAPATAN
 *   A02   campuran koreksi saldo bulanan (nilai negatif besar,
 *         "SALDO BLN ...") + refund/fee kecil riil             -> BEBAN (kategori null,
 *                                                                 non-operasional)
 *   A0201 Biaya bunga (sub, tidak terpakai)                   -> BEBAN (kategori null)
 *   B*    Biaya langsung training (hotel, meeting, upah,
 *         ujian/sertifikasi, dll)                              -> BEBAN, HARGA_POKOK_JASA
 *   C0601-C0604  Komisi/kunjungan pelanggan/brosur (marketing) -> BEBAN, BEBAN_PENJUALAN
 *   C* lainnya   Operasional umum (gaji, kendaraan, sewa,
 *         listrik, dll)                                       -> BEBAN, BEBAN_ADMINISTRASI
 *
 * Normalisasi data: 26 baris TableNeraca (21x kode A02, 5x kode B0101) punya
 * nilai `debit` NEGATIF di sumbernya (ralat/koreksi) — dinormalisasi jadi
 * kredit positif sebelum di-posting (tidak ada baris dgn kredit negatif).
 *
 * Jalanin SEKALI SAJA (bukan upsert) — cek guard di bawah.
 */
const { PrismaClient } = require("@prisma/client");
const prisma = new PrismaClient();

const KAS_KODE = "1.0001";

const BEBAN_PENJUALAN_KODES = new Set(["C0601", "C0602", "C0603", "C0604"]);

function classify(kode, ket) {
  if (kode === "A01" || kode === "A0101") {
    return { jenis: "PENDAPATAN", kategori: null };
  }
  if (kode === "A02" || kode === "A0201") {
    return { jenis: "BEBAN", kategori: null };
  }
  if (kode.startsWith("B")) {
    return { jenis: "BEBAN", kategori: "HARGA_POKOK_JASA" };
  }
  if (BEBAN_PENJUALAN_KODES.has(kode)) {
    return { jenis: "BEBAN", kategori: "BEBAN_PENJUALAN" };
  }
  return { jenis: "BEBAN", kategori: "BEBAN_ADMINISTRASI" }; // sisa C*
}

function akunKodeFor(kode, jenis, seq) {
  const prefix = jenis === "PENDAPATAN" ? "4" : "5";
  return `${prefix}.${String(seq).padStart(4, "0")}`;
}

async function buildChartOfAccounts() {
  console.log("📥 Building Chart of Account dari TableJenisBiaya...");

  const kasAkun = await prisma.akun.upsert({
    where: { kode: KAS_KODE },
    update: {},
    create: {
      kode: KAS_KODE,
      nama: "Kas & Bank (Migrasi Lama)",
      jenis: "ASET",
      kategori: "KAS_BANK",
      isKasBank: true,
    },
  });

  const jenisBiayaList = await prisma.tableJenisBiaya.findMany({
    orderBy: { kode: "asc" },
  });

  const akunByJenisBiayaId = new Map();
  let seqPendapatan = 1;
  let seqBeban = 1;

  for (const jb of jenisBiayaList) {
    const { jenis, kategori } = classify(jb.kode, jb.ket);
    const seq = jenis === "PENDAPATAN" ? seqPendapatan++ : seqBeban++;
    const akunKode = akunKodeFor(jb.kode, jenis, seq);
    const nama = jb.ket && jb.ket.trim() ? jb.ket.trim() : `(${jb.kode})`;

    const akun = await prisma.akun.upsert({
      where: { kode: akunKode },
      update: {},
      create: {
        kode: akunKode,
        nama: `${nama} [${jb.kode}]`,
        jenis,
        kategori,
      },
    });
    akunByJenisBiayaId.set(jb.id, akun);
  }

  console.log(
    `✅ Chart of Account siap: 1 akun Kas + ${akunByJenisBiayaId.size} akun kategori.`,
  );
  return { kasAkun, akunByJenisBiayaId };
}

async function main() {
  const existingMigrasi = await prisma.jurnalTransaksi.count({
    where: { sumber: "MIGRASI_LAMA" },
  });
  if (existingMigrasi > 0) {
    console.error(
      `❌ Sudah ada ${existingMigrasi} JurnalTransaksi sumber=MIGRASI_LAMA. Script ini cuma aman dijalankan sekali. Stop.`,
    );
    process.exit(1);
  }

  const { kasAkun, akunByJenisBiayaId } = await buildChartOfAccounts();

  console.log("📥 Fetching TableNeraca (urut tanggal)...");
  const rows = await prisma.tableNeraca.findMany({
    orderBy: [{ tanggal: "asc" }, { id: "asc" }],
  });
  console.log(`📦 Total rows: ${rows.length}`);

  let seq = 0;
  let success = 0;
  let failed = 0;

  for (const row of rows) {
    const jenisBiayaAkun = akunByJenisBiayaId.get(row.jenisBiayaId);
    if (!jenisBiayaAkun) {
      console.warn(`⚠️ Skip TableNeraca id=${row.id} — akun kategori tidak ketemu`);
      failed++;
      continue;
    }

    // Normalisasi: debit negatif -> jadi kredit positif (tidak ada kredit negatif di data)
    let debit = row.debit != null ? Number(row.debit) : 0;
    let kredit = row.kredit != null ? Number(row.kredit) : 0;
    if (debit < 0) {
      kredit += Math.abs(debit);
      debit = 0;
    }
    if (kredit < 0) {
      debit += Math.abs(kredit);
      kredit = 0;
    }
    const totalNominal = Math.max(debit, kredit);
    if (totalNominal === 0) {
      console.warn(`⚠️ Skip TableNeraca id=${row.id} — debit & kredit 0`);
      continue;
    }

    seq++;
    const noJurnal = `MIGLM-${String(seq).padStart(6, "0")}`;

    try {
      await prisma.$transaction(async (tx) => {
        const transaksi = await tx.jurnalTransaksi.create({
          data: {
            noJurnal,
            tanggal: row.tanggal,
            deskripsi: row.uraian?.trim() || "(Migrasi TableNeraca lama)",
            mode: "SIMPLE",
            status: "POSTED",
            totalNominal,
            periode: row.periode || row.tanggal.toISOString().slice(0, 7).replace("-", ""),
            sumber: "MIGRASI_LAMA",
            createdBy: row.userInputId || null,
            createdAt: row.tanggalInput || row.tanggal,
          },
        });

        await tx.jurnalBaris.createMany({
          data: [
            {
              transaksiId: transaksi.id,
              akunId: kasAkun.id,
              debit,
              kredit,
              keterangan: row.bukti || null,
            },
            {
              transaksiId: transaksi.id,
              akunId: jenisBiayaAkun.id,
              debit: kredit, // sisi kebalikan dari Kas
              kredit: debit,
              keterangan: row.bukti || null,
            },
          ],
        });
      });
      success++;
    } catch (err) {
      failed++;
      console.error(`❌ Gagal TableNeraca id=${row.id}: ${err.message}`);
    }

    if (seq % 500 === 0) console.log(`  ... ${seq}/${rows.length}`);
  }

  console.log(`\n🎉 Migrasi Neraca -> Jurnal selesai!`);
  console.log(`✅ Success: ${success}`);
  console.log(`❌ Failed : ${failed}`);

  // ── Sanity check: saldo kas hasil jurnal vs saldo berjalan terakhir di TableNeraca ──
  const agg = await prisma.jurnalBaris.aggregate({
    where: { akunId: kasAkun.id },
    _sum: { debit: true, kredit: true },
  });
  const computedSaldo =
    Number(agg._sum.debit || 0) - Number(agg._sum.kredit || 0);
  const lastRow = rows[rows.length - 1];
  console.log(`\n🔎 Sanity check saldo Kas:`);
  console.log(`   Computed dari JurnalBaris : ${computedSaldo.toLocaleString("id-ID")}`);
  console.log(`   TableNeraca.saldo terakhir: ${Number(lastRow.saldo).toLocaleString("id-ID")}`);
}

main()
  .catch((err) => {
    console.error("❌ Fatal error:", err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
