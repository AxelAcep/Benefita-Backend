const { PrismaClient, Prisma } = require("@prisma/client");
const prisma = new PrismaClient();

async function getPerusahaanKantorPusatList(req, res) {
  try {
    const page = Number(req.query.page ?? 1);
    const limit = Number(req.query.limit ?? 10);
    const search = req.query.search ?? "";
    const filter = req.query.filter ?? "customer";
    if (!Number.isSafeInteger(page) || page < 1 || !Number.isSafeInteger(limit) || limit < 1 || limit > 1000 ||
        !Number.isSafeInteger((page - 1) * limit) || typeof search !== "string" || !["semua", "customer"].includes(filter)) {
      return res.status(400).json({ message: "Parameter daftar kantor pusat tidak valid." });
    }
    const term = `%${search.trim().replace(/[\\%_]/g, "\\$&")}%`;
    const customer = filter === "customer" ? Prisma.sql`AND EXISTS (
      SELECT 1 FROM "benefita"."sertifikat_pelatihan" s WHERE s."noIndukPerusahaan" = p."0NO_INDUK"
    )` : Prisma.empty;
    const where = Prisma.sql`p."jenisInstansi" = 'PERUSAHAAN' AND p."1COMPANY" ILIKE '%kantor pusat%'
      AND (p."1COMPANY" ILIKE ${term} OR p."0NO_INDUK" ILIKE ${term}
        OR p."2ALAMAT" ILIKE ${term} OR p."lineOfBusiness" ILIKE ${term}) ${customer}`;
    const [totals, data] = await prisma.$transaction([
      prisma.$queryRaw`SELECT COUNT(*)::int AS total FROM "benefita"."TabPerusahaan" p WHERE ${where}`,
      prisma.$queryRaw`SELECT p."0NO_INDUK" AS "noInduk", p."1COMPANY" AS perusahaan,
          UPPER(SUBSTRING(BTRIM(p.acc) FROM '^([A-Za-z]{2}|-)')) AS acc,
          last."tanggalPelatihan" AS "tglTerakhirTraining", p."2ALAMAT" AS alamat,
          p."5TELP" AS "noTelepon", p."dateUpdate" AS "updateTerakhir", p.updatter AS "updateOleh",
          p."lineOfBusiness" AS "lineOfBiz"
        FROM "benefita"."TabPerusahaan" p
        LEFT JOIN LATERAL (
          SELECT s."tanggalPelatihan" FROM "benefita"."sertifikat_pelatihan" s
          LEFT JOIN "benefita"."jadwal_training" j ON j."noJadwal" = s."noJadwal"
          WHERE s."noIndukPerusahaan" = p."0NO_INDUK"
          ORDER BY j."tglMulai" DESC NULLS LAST, s."sumberId" DESC NULLS LAST, s.id DESC LIMIT 1
        ) last ON TRUE
        WHERE ${where}
        ORDER BY LOWER(p."1COMPANY") COLLATE "C" ASC, p."0NO_INDUK" ASC
        LIMIT ${limit} OFFSET ${(page - 1) * limit}`,
    ], { isolationLevel: "RepeatableRead" });
    const total = totals[0].total;
    res.json({ data, meta: { total, page, limit, totalPages: Math.max(1, Math.ceil(total / limit)) } });
  } catch (error) {
    console.error("Gagal mengambil kantor pusat:", error.message);
    res.status(500).json({ message: "Gagal mengambil daftar perusahaan kantor pusat." });
  }
}

module.exports = { getPerusahaanKantorPusatList };
