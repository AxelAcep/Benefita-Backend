/**
 * Self-check lib/nomor-sertifikat. Menulis di dalam transaksi yang selalu
 * dibatalkan, jadi database tidak berubah.
 *
 *   node scripts/cek-nomor-sertifikat.js
 */
const assert = require("assert");
const prisma = require("../src/lib/prisma");
const { susunNomor, alasanTanpaNomor, intipNomor, terbitkanSertifikat, nomorTerakhirLama, isiNomorTertinggal, SERTIFIKAT_BERLAKU } = require("../src/lib/nomor-sertifikat");

const BATAL = new Error("rollback");
const jadwal = (tglMulai) => ({ jenisTraining: "REG", kodePelatihan: "HAZ-05", tglMulai: new Date(tglMulai) });

(async () => {
  // Bulan dan tahun ikut tanggal mulai, kalender WIB.
  assert.strictEqual(susunNomor(7, jadwal("2026-11-29T17:00:00Z")), "0007/SRT/REG-HAZ-05/XI/26");
  assert.strictEqual(susunNomor(1, jadwal("2026-12-31T17:00:00Z")), "0001/SRT/REG-HAZ-05/I/27");
  assert.ok(alasanTanpaNomor("Ujian", jadwal("2026-12-01")));
  assert.ok(alasanTanpaNomor("Pelatihan", { ...jadwal("2026-12-01"), jenisTraining: "UJI" }));
  assert.ok(alasanTanpaNomor("Pelatihan", { ...jadwal("2026-12-01"), tglMulai: null }));
  assert.strictEqual(alasanTanpaNomor("Pel & Ujian", jadwal("2026-12-01")), null);

  assert.deepStrictEqual(nomorTerakhirLama("1022/26"), { urut: 1022, tahun: "26" });
  assert.deepStrictEqual(nomorTerakhirLama("1022/SRT/REG-HAZ-05/XII/26"), { urut: 1022, tahun: "26" });
  assert.strictEqual(nomorTerakhirLama("1022"), null);
  assert.strictEqual(nomorTerakhirLama(""), null);

  const calon = await prisma.pesertaTraining.findMany({
    where: {
      sertifikatPelatihan: { none: {} }, ujian: "Pel & Ujian",
      jadwalTraining: { jenisTraining: "REG", tglMulai: { not: null } },
    },
    include: { jadwalTraining: true, perusahaan: true },
    orderBy: { id: "desc" }, take: 1,
  });
  if (!calon.length) return console.log("OK (tanpa uji tulis: tidak ada peserta contoh).");
  const [p] = calon;

  await prisma.$transaction(async (tx) => {
    const set = (statusFinal) => tx.pesertaTraining.update({ where: { id: p.id }, data: { statusFinal } });
    const tampil = () => tx.sertifikatPelatihan.count({ where: { pesertaTrainingId: p.id, ...SERTIFIKAT_BERLAKU } });

    const intip = await intipNomor(tx, p);
    await set(true);
    const nomor = await terbitkanSertifikat(tx, p);
    assert.strictEqual(nomor, intip.nomor);
    assert.strictEqual(await tampil(), 1);

    // Berikutnya naik satu.
    const urut = (n) => Number(n.split("/")[0]);
    const lain = await intipNomor(tx, { ...p, id: -1 });
    assert.strictEqual(urut(lain.nomor), urut(nomor) + 1);

    // Batal: tersembunyi. Final lagi: nomor sama, data terbaru, satu baris.
    await set(false);
    assert.strictEqual(await tampil(), 0);
    await set(true);
    assert.strictEqual(await terbitkanSertifikat(tx, { ...p, jabatan: "Jabatan Baru" }), nomor);
    const baris = await tx.sertifikatPelatihan.findMany({ where: { pesertaTrainingId: p.id } });
    assert.strictEqual(baris.length, 1);
    assert.strictEqual(baris[0].jabatan, "Jabatan Baru");
    console.log("contoh:", nomor, "|", baris[0].periodePelatihan, "|", baris[0].tanggalPelatihan);

    assert.strictEqual(await terbitkanSertifikat(tx, { ...p, id: -1, ujian: "Ujian" }), null);

    // Pengisian otomatis: mati tanpa setelan, jalan sekali, aman diulang.
    await tx.sertifikatPelatihan.deleteMany({ where: { pesertaTrainingId: p.id } });
    const db = { pesertaTraining: tx.pesertaTraining, $transaction: (f) => f(tx) };
    delete process.env.SERTIFIKAT_NOMOR_TERAKHIR;
    assert.deepStrictEqual(await isiNomorTertinggal(db), []);
    process.env.SERTIFIKAT_NOMOR_TERAKHIR = `5000/${nomor.slice(-2)}`;
    const terbit = await isiNomorTertinggal(db);
    assert.ok(terbit.some((t) => t.id === p.id));
    assert.strictEqual(urut(terbit.find((t) => t.nomor.endsWith(nomor.slice(-3))).nomor), 5001);
    assert.deepStrictEqual(await isiNomorTertinggal(db), []);
    throw BATAL;
  }).catch((e) => { if (e !== BATAL) throw e; });

  assert.strictEqual(await prisma.sertifikatPelatihan.count({ where: { pesertaTrainingId: p.id } }), 0);
  console.log("OK: nomor sertifikat sesuai aturan.");
})()
  .catch((e) => { console.error(e); process.exitCode = 1; })
  .finally(() => prisma.$disconnect());
