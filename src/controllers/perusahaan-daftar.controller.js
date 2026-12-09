const { PrismaClient, Prisma } = require("@prisma/client");
const prisma = new PrismaClient();

function listParams(query) {
  const page = Number(query.page ?? 1);
  const limit = Number(query.limit ?? 200);
  const search = query.search ?? "";
  if (!Number.isSafeInteger(page) || page < 1 || !Number.isSafeInteger(limit) || limit < 1 || limit > 1000 ||
      !Number.isSafeInteger((page - 1) * limit) || typeof search !== "string") return null;
  return { page, limit, offset: (page - 1) * limit, search: search.trim() };
}

function respond(res, params, total, data) {
  return res.json({ data, pagination: {
    total, totalPages: Math.max(1, Math.ceil(total / params.limit)),
    currentPage: params.page, pageSize: params.limit,
  } });
}

async function getPerusahaanEnvMaList(req, res) {
  const params = listParams(req.query);
  const liniBisnisId = req.query.liniBisnisId === undefined ? null : Number(req.query.liniBisnisId);
  if (!params || (liniBisnisId !== null && (!Number.isSafeInteger(liniBisnisId) || liniBisnisId < 1))) {
    return res.status(400).json({ message: "Parameter daftar perusahaan bebas tidak valid." });
  }
  try {
    const term = `%${params.search.replace(/[\\%_]/g, "\\$&")}%`;
    // tabperusahaan lama mencakup perusahaan dan rumah sakit. Status di
    // token TERDEPAN, bukan MA historis yang ada setelah pemegang aktif.
    const where = Prisma.sql`p."jenisInstansi" IN ('PERUSAHAAN', 'RUMAH_SAKIT')
      AND UPPER(BTRIM(SPLIT_PART(p.acc, ';', 1))) ~ '^(MA|MU|AM|-)([0-9[:space:]-]|$)'
      AND (p."0NO_INDUK" ILIKE ${term} OR p."1COMPANY" ILIKE ${term}
        OR p."2ALAMAT" ILIKE ${term} OR p."lineOfBusiness" ILIKE ${term})
      ${liniBisnisId === null ? Prisma.empty : Prisma.sql`AND p."liniBisnisId" = ${liniBisnisId}`}`;
    const [totals, data] = await prisma.$transaction([
      prisma.$queryRaw`SELECT COUNT(*)::int AS total FROM "benefita"."TabPerusahaan" p WHERE ${where}`,
      prisma.$queryRaw`SELECT p."0NO_INDUK" AS "noInduk", COALESCE(p."1COMPANY", p."0NO_INDUK") AS perusahaan,
          p."jenisInstansi", LEFT(BTRIM(SPLIT_PART(p.acc, ';', 1)), 8) AS ae,
          p."2ALAMAT" AS alamat, p."5TELP" AS "noTelepon", p."7EMAIL" AS email,
          p."lineOfBusiness" AS "lineOfBiz", ratings.proper
        FROM (
          SELECT p.* FROM "benefita"."TabPerusahaan" p WHERE ${where}
          ORDER BY p."0NO_INDUK" ASC LIMIT ${params.limit} OFFSET ${params.offset}
        ) p
        LEFT JOIN LATERAL (
          SELECT string_agg('P' || (r.tahun - 2000) || ': ' || initcap(replace(r.peringkat::text, '_', ' ')),
            '; ' ORDER BY r.tahun DESC, r.id ASC) AS proper
          FROM "benefita"."Proper" r WHERE r."noIndukPerusahaan" = p."0NO_INDUK"
        ) ratings ON TRUE
        ORDER BY p."0NO_INDUK" ASC`,
    ], { isolationLevel: "RepeatableRead" });
    return respond(res, params, totals[0].total, data);
  } catch (error) {
    console.error("Gagal mengambil perusahaan bebas:", error.message);
    return res.status(500).json({ message: "Gagal mengambil daftar perusahaan bebas." });
  }
}

async function getPerusahaanJabatanTeknisList(req, res) {
  const params = listParams(req.query);
  if (!params) return res.status(400).json({ message: "Parameter daftar jabatan teknis tidak valid." });
  try {
    const contains = { contains: params.search, mode: "insensitive" };
    const where = { teknisTertinggi: true, ...(params.search && { OR: [
      { nama: contains }, { kodePerusahaan: contains }, { jabatan: contains },
      { perusahaan: { company: contains } },
    ] }) };
    const [total, contacts] = await prisma.$transaction([
      prisma.contactPersonPerusahaan.count({ where }),
      prisma.contactPersonPerusahaan.findMany({
        where, skip: params.offset, take: params.limit,
        orderBy: [{ kodePerusahaan: "asc" }, { sumberId: { sort: "asc", nulls: "last" } }, { kode: "asc" }],
        select: { kode: true, kodePerusahaan: true, nama: true, jabatan: true, hp: true, email: true,
          perusahaan: { select: { company: true, jenisInstansi: true } },
        },
      }),
    ], { isolationLevel: "RepeatableRead" });
    return respond(res, params, total, contacts.map((row) => ({
      id: row.kode, noInduk: row.kodePerusahaan, perusahaan: row.perusahaan.company ?? row.kodePerusahaan,
      jenisInstansi: row.perusahaan.jenisInstansi, nama: row.nama, jabatan: row.jabatan,
      noTelepon: row.hp, email: row.email,
    })));
  } catch (error) {
    console.error("Gagal mengambil jabatan teknis:", error.message);
    return res.status(500).json({ message: "Gagal mengambil daftar jabatan teknis." });
  }
}

async function getPerusahaanKodeTraining(req, res) {
  try {
    const data = await prisma.judulTraining.findMany({
      select: { kode: true, judulTraining: true }, orderBy: { kode: "asc" },
    });
    return res.json({ data });
  } catch (error) {
    console.error("Gagal mengambil kode pelatihan:", error.message);
    return res.status(500).json({ message: "Gagal mengambil pilihan kode pelatihan." });
  }
}

module.exports = { getPerusahaanEnvMaList, getPerusahaanJabatanTeknisList, getPerusahaanKodeTraining };
