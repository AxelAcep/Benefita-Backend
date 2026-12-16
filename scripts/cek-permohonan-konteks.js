// Self-check: tiga kolom konteks pada daftar permohonan hak akses.
// Menghitung ulang dengan kueri terpisah lalu membandingkan dengan cara
// yang dipakai controller (satu kueri untuk seluruh halaman).
const { PrismaClient } = require("@prisma/client");
const assert = require("assert");
const prisma = new PrismaClient();

(async () => {
  const data = await prisma.permohonanHakAkses.findMany({
    take: 20,
    orderBy: { tanggal: "desc" },
    include: { pegawai: { select: { id: true, nama: true } } },
  });
  if (data.length === 0) return console.log("LEWAT: belum ada permohonan.");

  const perusahaanIds = [...new Set(data.map((d) => d.perusahaanId))];
  const pengajuIds = [...new Set(data.map((d) => d.pegawaiId).filter(Boolean))];

  const akses = await prisma.hakAksesKaryawan.findMany({
    where: { perusahaanId: { in: perusahaanIds }, urutan: 0 },
    select: { perusahaanId: true, jenisAkses: true, status: true, pegawai: { select: { id: true, nama: true } } },
  });
  const totalPerPengaju = await prisma.hakAksesKaryawan.groupBy({
    by: ["pegawaiId"],
    where: { pegawaiId: { in: pengajuIds }, urutan: 0 },
    _count: { _all: true },
  });
  const jumlah = Object.fromEntries(totalPerPengaju.map((r) => [r.pegawaiId, r._count._all]));

  for (const item of data) {
    const diSini = akses.filter((a) => a.perusahaanId === item.perusahaanId);
    const bidang = diSini.find((a) => a.jenisAkses === item.jenisAkses);

    // Pembanding: kueri langsung untuk baris ini saja.
    const banding = await prisma.hakAksesKaryawan.findFirst({
      where: { perusahaanId: item.perusahaanId, jenisAkses: item.jenisAkses, urutan: 0 },
      select: { status: true, pegawaiId: true },
    });
    assert.strictEqual(bidang?.pegawai?.id ?? null, banding?.pegawaiId ?? null, "pemegang beda");
    assert.strictEqual(bidang?.status ?? null, banding?.status ?? null, "status beda");

    const bandingJumlah = item.pegawaiId
      ? await prisma.hakAksesKaryawan.count({ where: { pegawaiId: item.pegawaiId, urutan: 0 } })
      : 0;
    assert.strictEqual(jumlah[item.pegawaiId] ?? 0, bandingJumlah, "jumlah perusahaan beda");

    const punya = diSini.filter((a) => a.pegawai?.id && a.pegawai.id === item.pegawaiId).map((a) => a.jenisAkses);
    console.log(
      item.perusahaanId, item.jenisAkses,
      "| status:", bidang?.pegawai ? "dipegang " + bidang.pegawai.nama : (bidang?.status ?? "-"),
      "| pengaju pegang di sini:", punya.join(",") || "-",
      "| total perusahaan:", bandingJumlah,
    );
  }
  console.log("OK");
  await prisma.$disconnect();
})();
