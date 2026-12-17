const { namaInstansiPeserta } = require("./nama-instansi");

/**
 * Nomor sertifikat pelatihan, terbit saat peserta ditandai Final.
 *
 *   1022/SRT/REG-HAZ-05/XII/26
 *   urut/SRT/jenis-kode/bulan/tahun
 *
 * Aturannya dibaca dari nomor CRM lama: urutan berjalan lintas pelatihan dan
 * mulai lagi dari 1 tiap tahun; bulan dan tahun mengikuti tanggal MULAI
 * pelatihan (30 Nov - 4 Des memakai XI). Peserta yang hanya ikut ujian tidak
 * mendapat nomor, sertifikatnya dari LSP.
 *
 * Membatalkan Final tidak menghapus barisnya, supaya nomor yang sama kembali
 * dipakai saat peserta di-Final-kan lagi. Selama batal, baris itu
 * disembunyikan lewat SERTIFIKAT_BERLAKU.
 */
const ROMAWI = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII"];
const BULAN_EN = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** Bagian tanggal menurut kalender WIB. */
const wib = (tanggal) => {
  const d = new Date(new Date(tanggal).getTime() + 7 * 60 * 60 * 1000);
  return { hari: d.getUTCDate(), bulan: d.getUTCMonth(), tahun: d.getUTCFullYear() };
};

const susunNomor = (urut, { jenisTraining, kodePelatihan, tglMulai }) => {
  const { bulan, tahun } = wib(tglMulai);
  return `${String(urut).padStart(4, "0")}/SRT/${jenisTraining.trim().toUpperCase()}-${kodePelatihan.trim()}/${ROMAWI[bulan]}/${String(tahun).slice(-2)}`;
};

/** Alasan peserta tidak mendapat nomor; null berarti mendapat. */
const alasanTanpaNomor = (ujian, jadwal) => {
  if ((ujian || "").trim() === "Ujian" || (jadwal.jenisTraining || "").trim().toUpperCase() === "UJI")
    return "Peserta ujian saja tidak mendapat nomor sertifikat pelatihan.";
  if (!jadwal.jenisTraining?.trim() || !jadwal.kodePelatihan?.trim() || !jadwal.tglMulai)
    return "Jenis, kode, atau tanggal mulai jadwal belum lengkap.";
  return null;
};

/**
 * SERTIFIKAT_NOMOR_TERAKHIR di .env: nomor terakhir yang terbit di CRM lama,
 * boleh disalin utuh ("1022/SRT/REG-HAZ-05/XII/26") atau singkat ("1022/26").
 * Urutan tahun itu tidak pernah mulai di bawahnya, karena nomor yang terbit
 * di CRM lama setelah migrasi tidak ada di database ini. Null bila kosong
 * atau salah tulis.
 */
const nomorTerakhirLama = (teks = process.env.SERTIFIKAT_NOMOR_TERAKHIR) => {
  const m = /^([0-9]{1,6})\/(?:.+\/)?([0-9]{2})$/.exec((teks || "").trim());
  return m ? { urut: Number(m[1]), tahun: m[2] } : null;
};

async function urutBerikutnya(db, tglMulai) {
  const tahun = String(wib(tglMulai).tahun).slice(-2);
  const akhiran = `%/${tahun}`;
  const [{ urut }] = await db.$queryRaw`
    SELECT COALESCE(MAX(SUBSTRING(BTRIM("noSertifikat") FROM '^([0-9]{1,6})/SRT/')::int), 0) AS urut
      FROM "benefita"."sertifikat_pelatihan" WHERE BTRIM("noSertifikat") LIKE ${akhiran}`;
  const lama = nomorTerakhirLama();
  return Math.max(urut, lama?.tahun === tahun ? lama.urut : 0) + 1;
}

const cariSertifikat = (db, peserta) =>
  db.sertifikatPelatihan.findFirst({
    where: { pesertaTrainingId: peserta.id, noJadwal: peserta.noJadwal },
    orderBy: [{ noSertifikat: { sort: "asc", nulls: "last" } }, { id: "asc" }],
  });

/**
 * Nomor yang akan dipakai peserta ini, tanpa menulis. `peserta` memuat
 * jadwalTraining. Bisa bergeser kalau peserta lain di-Final-kan lebih dulu.
 */
async function intipNomor(db, peserta, ujian = peserta.ujian) {
  const ada = await cariSertifikat(db, peserta);
  if (ada?.noSertifikat?.trim()) return { nomor: ada.noSertifikat.trim(), sudahAda: true, alasan: null };
  const jadwal = peserta.jadwalTraining;
  const alasan = alasanTanpaNomor(ujian, jadwal);
  if (alasan) return { nomor: null, sudahAda: false, alasan };
  return { nomor: susunNomor(await urutBerikutnya(db, jadwal.tglMulai), jadwal), sudahAda: false, alasan: null };
}

/**
 * Terbitkan sertifikat peserta di dalam transaksi `tx`; mengembalikan
 * nomornya, atau null bila peserta ini tidak mendapat nomor. `peserta`
 * memuat jadwalTraining dan perusahaan.
 */
async function terbitkanSertifikat(tx, peserta) {
  // Satu per satu: dua Final bersamaan tidak boleh membaca urutan yang sama.
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('nomor-sertifikat'))`;
  const { nomor, alasan } = await intipNomor(tx, peserta);
  if (alasan) return null;

  const ada = await cariSertifikat(tx, peserta);
  // Baris hasil migrasi adalah arsip: hanya nomor kosongnya yang diisi.
  if (ada?.sumberId != null) {
    if (!ada.noSertifikat?.trim())
      await tx.sertifikatPelatihan.update({ where: { id: ada.id }, data: { noSertifikat: nomor } });
    return nomor;
  }

  const jadwal = peserta.jadwalTraining;
  const mulai = wib(jadwal.tglMulai);
  const selesai = wib(jadwal.tglSelesai ?? jadwal.tglMulai);
  const data = {
    noSertifikat: nomor,
    noJadwal: peserta.noJadwal,
    noIndukPerusahaan: peserta.noIndukPerusahaan,
    nama: peserta.nama,
    jabatan: peserta.jabatan,
    instansi: namaInstansiPeserta(peserta),
    ujian: peserta.ujian,
    kodePelatihan: jadwal.kodePelatihan.trim(),
    // Bentuk yang sama dengan data lama: "261130-4" dan "30 - 4 December 2026".
    periodePelatihan: `${String(mulai.tahun).slice(-2)}${mulai.bulan + 1}${mulai.hari}-${selesai.hari}`,
    tanggalPelatihan: `${mulai.hari} - ${selesai.hari} ${BULAN_EN[selesai.bulan]} ${selesai.tahun}`,
  };
  if (ada) await tx.sertifikatPelatihan.update({ where: { id: ada.id }, data });
  else await tx.sertifikatPelatihan.create({ data: { ...data, pesertaTrainingId: peserta.id } });
  return nomor;
}

/**
 * Isi nomor peserta yang sudah Final sebelum penomoran otomatis ada, urut
 * dari tanggal Final paling awal. Dipanggil tiap backend start dan aman
 * diulang: yang sudah bernomor dilewati. Tidak jalan sebelum
 * SERTIFIKAT_NOMOR_TERAKHIR diisi, supaya tidak bentrok dengan CRM lama.
 */
async function isiNomorTertinggal(prisma) {
  const calon = await prisma.pesertaTraining.findMany({
    where: { statusFinal: true, sertifikatPelatihan: { none: { noSertifikat: { not: null } } } },
    select: { id: true },
    orderBy: [{ finalTgl: "asc" }, { id: "asc" }],
  });
  if (!calon.length) return [];
  if (!nomorTerakhirLama()) {
    console.warn(`[nomor-sertifikat] ${calon.length} peserta Final tanpa nomor. Isi SERTIFIKAT_NOMOR_TERAKHIR di .env (mis. 1022/26) lalu restart.`);
    return [];
  }

  const terbit = [];
  for (const { id } of calon) {
    try {
      await prisma.$transaction(async (tx) => {
        const peserta = await tx.pesertaTraining.findUnique({
          where: { id },
          include: { jadwalTraining: true, perusahaan: { select: { company: true } } },
        });
        if (!peserta?.statusFinal) return;
        const nomor = await terbitkanSertifikat(tx, peserta);
        if (nomor) terbit.push({ id, nama: peserta.nama, nomor });
      });
    } catch (error) {
      // Satu peserta gagal tidak boleh menahan yang lain; dicoba lagi saat start berikutnya.
      console.error(`[nomor-sertifikat] peserta ${id} gagal:`, error.message);
    }
  }
  for (const t of terbit) console.log(`[nomor-sertifikat] ${t.nomor} -> ${t.nama} (${t.id})`);
  return terbit;
}

/**
 * Saringan Prisma: sembunyikan sertifikat yang Final-nya dibatalkan. Baris
 * migrasi (sumberId terisi) selalu berlaku, karena statusFinal pesertanya
 * tidak ikut dimigrasi.
 */
const SERTIFIKAT_BERLAKU = {
  OR: [
    { sumberId: { not: null } },
    { pesertaTrainingId: null },
    { pesertaTraining: { statusFinal: true } },
  ],
};

module.exports = { susunNomor, alasanTanpaNomor, intipNomor, terbitkanSertifikat, nomorTerakhirLama, isiNomorTertinggal, SERTIFIKAT_BERLAKU };
