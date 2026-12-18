/**
 * Isi TabPerusahaan.tglRecord<Bidang> dari kejadian di sistem baru.
 *
 * Kolom itu terakhir diisi sistem lama (salinan 10 Desember 2026). Sejak
 * itu daily, pemegang baru, dan perubahan data di sistem baru belum
 * menulisnya, padahal sekarang Hari dihitung dari kolom itu. Skrip ini
 * memutar ulang kejadian sejak DARI dengan aturan catatRecord. Kolom hanya
 * ditimpa bila kejadiannya lebih baru. Idempoten.
 *
 *   node scripts/isi-tgl-record.js --dry-run   # hitung saja, tidak menulis
 *   node scripts/isi-tgl-record.js             # tulis
 *   node scripts/isi-tgl-record.js --dari=2026-12-11
 */
const prisma = require("../src/lib/prisma");
const { KOLOM_RECORD, BIDANG, dariRecord, isiRecord, tanggalDasar } = require("../src/lib/hak-akses-basi");

const DRY_RUN = process.argv.includes("--dry-run");
const argDari = process.argv.find((a) => a.startsWith("--dari="))?.slice(7) ?? "2026-12-11";
const DARI = new Date(`${argDari}T00:00:00+07:00`);
if (!Number.isFinite(DARI.getTime())) throw new Error(`--dari tidak valid: ${argDari}`);

(async () => {
  const [daily, pegang, ubah, input, pegawai, pemegang] = await Promise.all([
    prisma.dailyActivity.findMany({
      where: { createdAt: { gte: DARI }, pegawaiId: { not: null } },
      select: { perusahaanId: true, pegawaiId: true, kategori: true, createdAt: true, pegawai: { select: { nama: true, userData: true } } },
    }),
    prisma.hakAksesKaryawan.findMany({
      where: { tanggalDibuat: { gte: DARI }, pegawaiId: { not: null } },
      select: { perusahaanId: true, jenisAkses: true, tanggalDibuat: true, pegawai: { select: { nama: true, userData: true } } },
    }),
    // Log hak akses (AKSES_*) sudah terwakili baris HakAksesKaryawan di atas.
    prisma.logPerubahanPerusahaan.findMany({
      where: { tanggal: { gte: DARI }, NOT: { field: { startsWith: "AKSES_" } } },
      select: { perusahaanId: true, diubahOleh: true, tanggal: true },
    }),
    prisma.tabPerusahaan.findMany({
      where: { dateInput: { gte: DARI } },
      select: { noInduk: true, dateInput: true, inputter: true },
    }),
    prisma.pegawai.findMany({ select: { id: true, nama: true, userData: true } }),
    prisma.hakAksesKaryawan.findMany({
      where: { urutan: 0, pegawaiId: { not: null } },
      select: { perusahaanId: true, pegawaiId: true, jenisAkses: true },
    }),
  ]);

  // Bidang yang dipegang sekarang; pendekatan untuk kejadian beberapa hari lalu.
  const dipegang = new Map();
  for (const h of pemegang) {
    const k = `${h.perusahaanId}:${h.pegawaiId}`;
    dipegang.set(k, [...(dipegang.get(k) ?? []), h.jenisAkses]);
  }
  const dariNama = new Map(pegawai.map((p) => [p.nama, p]));

  const kejadian = [
    ...daily.map((d) => ({ perusahaanId: d.perusahaanId, waktu: d.createdAt, penulis: d.pegawai,
      bidang: [d.kategori, ...(dipegang.get(`${d.perusahaanId}:${d.pegawaiId}`) ?? [])] })),
    ...pegang.map((h) => ({ perusahaanId: h.perusahaanId, waktu: h.tanggalDibuat, penulis: h.pegawai, bidang: [h.jenisAkses] })),
    ...ubah.map((l) => ({ perusahaanId: l.perusahaanId, waktu: l.tanggal, penulis: dariNama.get(l.diubahOleh) ?? l.diubahOleh,
      bidang: dipegang.get(`${l.perusahaanId}:${dariNama.get(l.diubahOleh)?.id}`) ?? [] })),
    ...input.map((p) => ({ perusahaanId: p.noInduk, waktu: p.dateInput, penulis: dariNama.get(p.inputter) ?? p.inputter, bidang: BIDANG })),
  ];

  // Kejadian terbaru per perusahaan + bidang. Tanggal di masa depan (salah ketik) diabaikan.
  const terbaru = new Map();
  const sekarang = new Date();
  for (const k of kejadian.filter((x) => x.waktu <= sekarang)) {
    for (const b of new Set(k.bidang.map((x) => String(x ?? "").toUpperCase()))) {
      if (!KOLOM_RECORD[b]) continue;
      const kunci = `${k.perusahaanId}\t${b}`;
      if (!terbaru.has(kunci) || terbaru.get(kunci).waktu < k.waktu) terbaru.set(kunci, k);
    }
  }

  const perusahaan = await prisma.tabPerusahaan.findMany({
    where: { noInduk: { in: [...new Set([...terbaru.keys()].map((k) => k.split("\t")[0]))] } },
    select: { noInduk: true, ...Object.fromEntries(Object.values(KOLOM_RECORD).map((k) => [k, true])) },
  });
  const isiSekarang = new Map(perusahaan.map((p) => [p.noInduk, p]));

  const tulis = [];
  for (const [kunci, k] of terbaru) {
    const [perusahaanId, b] = kunci.split("\t");
    const kolom = KOLOM_RECORD[b];
    const lama = isiSekarang.get(perusahaanId)?.[kolom];
    if (!isiSekarang.has(perusahaanId)) continue;
    const tglLama = dariRecord(lama);
    if (tglLama && tglLama >= tanggalDasar([k.waktu])) continue;
    tulis.push({ perusahaanId, kolom, lama, baru: isiRecord(k.penulis, k.waktu) });
  }

  console.log(`${kejadian.length} kejadian sejak ${argDari}; ${tulis.length} kolom ${DRY_RUN ? "akan diisi" : "diisi"}.`);
  for (const t of tulis.slice(0, 15)) console.log(`  ${t.perusahaanId} ${t.kolom}: ${t.lama ?? "NULL"} -> ${t.baru}`);
  if (tulis.length > 15) console.log(`  ... ${tulis.length - 15} lainnya`);

  if (!DRY_RUN) {
    for (const t of tulis) {
      await prisma.tabPerusahaan.update({ where: { noInduk: t.perusahaanId }, data: { [t.kolom]: t.baru } });
    }
  }
  await prisma.$disconnect();
})().catch(async (err) => {
  console.error(err);
  await prisma.$disconnect();
  process.exit(1);
});
