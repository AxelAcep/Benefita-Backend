/**
 * Self-check lib/peserta-akses: pemilik peserta dan siapa yang boleh
 * mengedit/mengonfirmasi. Butuh DATABASE_URL yang sama dengan aplikasi.
 *
 *   node scripts/cek-akses-peserta.js
 */
const assert = require("assert");
const prisma = require("../src/lib/prisma");
const { pemilikPeserta, izinPeserta } = require("../src/lib/peserta-akses");

(async () => {
  // Peserta yang perusahaannya memang punya pemegang hak akses aktif pada
  // bidang setipe pelatihannya.
  const [baris] = await prisma.$queryRawUnsafe(`
    select pt.id, pt."noJadwal", pt."noIndukPerusahaan", upper(trim(ju.tipe)) tipe,
           h."pegawaiId", g."userData" kode
    from peserta_training pt
    join jadwal_training j on j."noJadwal" = pt."noJadwal"
    join judul_training ju on ju.kode = j."kodePelatihan"
    join "HakAksesKaryawan" h on h."perusahaanId" = pt."noIndukPerusahaan"
      and h."jenisAkses" = upper(trim(ju.tipe)) and h.urutan = 0 and h.status is null
    join "Pegawai" g on g.id = h."pegawaiId"
    where g."userData" is not null
    limit 1
  `);
  assert.ok(baris, "tidak ada peserta dengan pemegang hak akses aktif");

  const peserta = {
    noJadwal: baris.noJadwal,
    noIndukPerusahaan: baris.noIndukPerusahaan,
    accExecutive: "ZZ",
  };

  const pemilik = await pemilikPeserta(peserta);
  assert.strictEqual(pemilik.jenisAkses, baris.tipe);
  assert.strictEqual(pemilik.pegawaiId, baris.pegawaiId);
  assert.strictEqual(pemilik.kode, baris.kode);

  // Pemilik: boleh edit dan konfirmasi, tapi bukan ganti perusahaan.
  const own = await izinPeserta(
    { role: "MARKETING_STAFF", pegawaiId: baris.pegawaiId },
    peserta,
  );
  assert.deepStrictEqual(
    [own.bolehEdit, own.bolehKonfirmasi, own.bolehUbahPerusahaan],
    [true, true, false],
  );

  // Orang lain tanpa role khusus: baca-saja.
  const lain = await izinPeserta(
    { role: "MARKETING_STAFF", pegawaiId: "bukan-pegawai" },
    peserta,
  );
  assert.deepStrictEqual(
    [lain.bolehEdit, lain.bolehKonfirmasi],
    [false, false],
  );

  // Finance: boleh edit, tidak boleh konfirmasi, tidak boleh ganti perusahaan.
  const finance = await izinPeserta(
    { role: "FINANCE", pegawaiId: "bukan-pegawai" },
    peserta,
  );
  assert.deepStrictEqual(
    [finance.bolehEdit, finance.bolehKonfirmasi, finance.bolehUbahPerusahaan],
    [true, false, false],
  );

  // Acc. Executive peserta: boleh edit, tidak boleh konfirmasi.
  const ae = await prisma.pegawai.findFirst({
    where: { NOT: { userData: null }, id: { not: baris.pegawaiId } },
    select: { id: true, userData: true },
  });
  const izinAE = await izinPeserta(
    { role: "MARKETING_STAFF", pegawaiId: ae.id },
    { ...peserta, accExecutive: ae.userData.toLowerCase() },
  );
  assert.deepStrictEqual(
    [izinAE.bolehEdit, izinAE.bolehKonfirmasi],
    [true, false],
  );

  // Admin: segalanya.
  const admin = await izinPeserta({ role: "ADMIN", pegawaiId: null }, peserta);
  assert.deepStrictEqual(
    [admin.bolehEdit, admin.bolehKonfirmasi, admin.bolehUbahPerusahaan],
    [true, true, true],
  );

  // Bidang yang sedang tidak dipegang (baris berstatus) berarti tanpa pemilik.
  const [tanpa] = await prisma.$queryRawUnsafe(`
    select pt."noJadwal", pt."noIndukPerusahaan"
    from peserta_training pt
    join jadwal_training j on j."noJadwal" = pt."noJadwal"
    join judul_training ju on ju.kode = j."kodePelatihan"
    join "HakAksesKaryawan" h on h."perusahaanId" = pt."noIndukPerusahaan"
      and h."jenisAkses" = upper(trim(ju.tipe)) and h.urutan = 0 and h.status is not null
    limit 1
  `);
  if (tanpa) {
    const kosong = await pemilikPeserta(tanpa);
    assert.strictEqual(kosong.pegawaiId, null);
    assert.strictEqual(kosong.kode, null);
  }

  console.log("OK: peserta-akses berperilaku sesuai aturan.");
  await prisma.$disconnect();
})().catch(async (err) => {
  console.error(err);
  await prisma.$disconnect();
  process.exit(1);
});
