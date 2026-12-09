const { PrismaClient, Prisma } = require("@prisma/client");
const prisma = new PrismaClient();

// Kode diverifikasi terhadap tabjudul MySQL dan kolom daftar server lama.
const BNSP_COLUMNS = {
  pppu: "EM-05", poippu: "EM-06", pppa: "WM-01", popal: "WM-07",
  lb3: "HAZ-01", tps: "HAZ-06", tiga_r: "HAZ-04", pSampah: "HAZ-08",
  aEng: "ENG-02", mEng: "ENG-01", pcua: "WM-08", lca: "EP-14",
};

// Ini label riwayat akun untuk laporan lama, bukan penentu izin aplikasi.
function accountLabel(value) {
  return String(value ?? "").trim().match(/^([a-z]{2}|-)/i)?.[1].toUpperCase() ?? null;
}

async function getPerusahaanBnspList(req, res) {
  try {
    const page = Number(req.query.page ?? 1);
    const limit = Number(req.query.limit ?? 10);
    const search = req.query.search ?? "";
    if (!Number.isSafeInteger(page) || page < 1 || !Number.isSafeInteger(limit) || limit < 1 || limit > 1000 ||
        !Number.isSafeInteger((page - 1) * limit) || typeof search !== "string") {
      return res.status(400).json({ message: "Parameter halaman, batas data, atau pencarian tidak valid." });
    }
    const codes = Prisma.join(Object.values(BNSP_COLUMNS));
    // Escape wildcard supaya pencarian adalah teks literal, tetap parameterized.
    const term = `%${search.trim().replace(/[\\%_]/g, "\\$&")}%`;
    const cte = Prisma.sql`WITH counts AS (
      SELECT r."perusahaanId", r."kodePelatihan",
        COUNT(DISTINCT CASE
          WHEN NULLIF(BTRIM(r."pesertaPelatihanLama"), '') IS NOT NULL
            AND BTRIM(r."pesertaPelatihanLama") <> '0'
          THEN 'peserta:' || BTRIM(r."pesertaPelatihanLama")
          ELSE 'rekap:' || r."sumberKey" END)::int AS jumlah
      FROM "benefita"."rekap_peserta_uji" r
      WHERE r."perusahaanId" IS NOT NULL AND r."kodePelatihan" IN (${codes})
      GROUP BY r."perusahaanId", r."kodePelatihan"
    )`;
    const where = Prisma.sql`(p."1COMPANY" ILIKE ${term} OR p."0NO_INDUK" ILIKE ${term})
      AND EXISTS (SELECT 1 FROM counts c WHERE c."perusahaanId" = p."0NO_INDUK")`;
    const columns = Prisma.join(Object.entries(BNSP_COLUMNS).map(([field, code]) =>
      Prisma.sql`MAX(c.jumlah) FILTER (WHERE c."kodePelatihan" = ${code}) AS ${Prisma.raw(`"${field}"`)}`,
    ));
    const [totals, rows] = await prisma.$transaction([
      prisma.$queryRaw`${cte} SELECT COUNT(*)::int AS total FROM "benefita"."TabPerusahaan" p WHERE ${where}`,
      prisma.$queryRaw`${cte}
        SELECT p."0NO_INDUK" AS "noInduk", p."1COMPANY" AS perusahaan,
          p.acc AS "rawAccEnv", p."accEpm" AS "rawAccEpm", ${columns}
        FROM "benefita"."TabPerusahaan" p
        JOIN counts c ON c."perusahaanId" = p."0NO_INDUK"
        WHERE ${where}
        GROUP BY p."0NO_INDUK"
        ORDER BY p."1COMPANY" ASC, p."0NO_INDUK" ASC
        LIMIT ${limit} OFFSET ${(page - 1) * limit}`,
    ], { isolationLevel: "RepeatableRead" });
    const total = totals[0].total;
    const data = rows.map(({ rawAccEnv, rawAccEpm, ...row }) => ({
      ...row, accEnv: accountLabel(rawAccEnv), accEpm: accountLabel(rawAccEpm),
    }));
    res.json({ data, meta: { total, page, limit, totalPages: Math.max(1, Math.ceil(total / limit)) } });
  } catch (error) {
    console.error("Gagal mengambil perusahaan BNSP:", error.message);
    res.status(500).json({ message: "Gagal mengambil daftar perusahaan bersertifikat BNSP." });
  }
}

module.exports = { getPerusahaanBnspList };
