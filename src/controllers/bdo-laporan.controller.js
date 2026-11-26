const { PrismaClient, Prisma } = require("@prisma/client");
const prisma = new PrismaClient();
const AKUN = { ENV: "acc", CSR: "accCsr", TSM: "accTsm", EPM: "accEpm" };
const wibDate = (value = new Date()) => new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Jakarta" }).format(value);
const kodeAkun = (value) => String(value ?? "").trim().match(/^([a-z]{2}|-)/i)?.[1].toUpperCase() ?? null;

function params(query) {
  const page = Number(query.page ?? 1), limit = Number(query.limit ?? 10), search = query.search ?? "";
  if (!Number.isSafeInteger(page) || page < 1 || !Number.isSafeInteger(limit) || limit < 1 || limit > 100 ||
      !Number.isSafeInteger((page - 1) * limit) || typeof search !== "string") return null;
  return { page, limit, offset: (page - 1) * limit, search: search.trim() };
}
function send(res, p, total, data) {
  return res.json({ data, pagination: { total, currentPage: p.page, pageSize: p.limit, totalPages: Math.max(1, Math.ceil(total / p.limit)) } });
}
const term = (search) => `%${search.replace(/[\\%_]/g, "\\$&")}%`;

async function getAkunOpsi(req, res) {
  const kategori = req.query.kategori ?? "ENV";
  if (!Object.hasOwn(AKUN, kategori)) return res.status(400).json({ message: "Kategori akun tidak valid." });
  try {
    const column = Prisma.raw(`"${AKUN[kategori]}"`);
    const data = await prisma.$queryRaw`SELECT DISTINCT UPPER(SUBSTRING(BTRIM(${column}) FROM '^([a-zA-Z]{2}|-)')) AS kode
      FROM "benefita"."TabPerusahaan" ORDER BY kode ASC NULLS LAST`;
    res.json({ data: data.map((r) => r.kode).filter(Boolean) });
  } catch (error) {
    console.error("[bdo:akun-opsi]", error.message);
    res.status(500).json({ message: "Gagal mengambil kode akun." });
  }
}

async function getAkunPerusahaan(req, res) {
  const p = params(req.query), kategori = req.query.kategori ?? "ENV", kode = req.query.kode ?? "";
  if (!p || !Object.hasOwn(AKUN, kategori) || typeof kode !== "string" || (kode && !/^([a-z]{2}|-)$/i.test(kode))) {
    return res.status(400).json({ message: "Filter akun perusahaan tidak valid." });
  }
  try {
    const column = Prisma.raw(`"${AKUN[kategori]}"`);
    const q = term(p.search);
    const where = Prisma.sql`(p."0NO_INDUK" ILIKE ${q} OR p."1COMPANY" ILIKE ${q})
      ${kode ? Prisma.sql`AND UPPER(SUBSTRING(BTRIM(p.${column}) FROM '^([a-zA-Z]{2}|-)')) = ${kode.toUpperCase()}` : Prisma.empty}`;
    const [totals, rows] = await prisma.$transaction([
      prisma.$queryRaw`SELECT COUNT(*)::int AS total FROM "benefita"."TabPerusahaan" p WHERE ${where}`,
      prisma.$queryRaw`SELECT p."0NO_INDUK" AS "noInduk", COALESCE(p."1COMPANY", p."0NO_INDUK") AS perusahaan,
          p."jenisInstansi", p."alamatWaktu" AS waktu, p."bdoAction" AS action, p.acc, p."accCsr", p."accTsm", p."accEpm",
          EXISTS (SELECT 1 FROM "benefita"."contact_person_perusahaan" c
            WHERE c."KODE_PERUSAHAAN" = p."0NO_INDUK" AND NULLIF(BTRIM(c."HP"), '') IS NOT NULL AND BTRIM(c."HP") <> '-') AS "punyaHp"
        FROM "benefita"."TabPerusahaan" p WHERE ${where}
        ORDER BY p."0NO_INDUK" ASC LIMIT ${p.limit} OFFSET ${p.offset}`,
    ], { isolationLevel: "RepeatableRead" });
    const contacts = rows.length ? await prisma.dailyActivity.groupBy({
      by: ["perusahaanId", "kategori"],
      where: { perusahaanId: { in: rows.map((r) => r.noInduk) }, kategori: { in: Object.keys(AKUN) } },
      _max: { createdAt: true },
    }) : [];
    const last = new Map(contacts.map((r) => [`${r.perusahaanId}:${r.kategori}`, r._max.createdAt]));
    const today = new Date(`${wibDate()}T00:00:00Z`).getTime();
    const data = rows.map(({ acc, accCsr, accTsm, accEpm, punyaHp, ...row }) => {
      const result = { ...row, hp: punyaHp ? "Ada" : null };
      const sources = { ENV: acc, CSR: accCsr, TSM: accTsm, EPM: accEpm };
      for (const field of Object.keys(AKUN)) {
        const date = last.get(`${row.noInduk}:${field}`), suffix = field === "ENV" ? "Env" : field[0] + field.slice(1).toLowerCase();
        result[`acc${suffix}`] = kodeAkun(sources[field]);
        result[`diKontakTerakhir${suffix}`] = date ? new Intl.DateTimeFormat("id-ID", { timeZone: "Asia/Jakarta", dateStyle: "medium" }).format(date) : null;
        result[field === "ENV" ? "enviro" : field.toLowerCase()] = date ? Math.floor((today - new Date(`${wibDate(date)}T00:00:00Z`).getTime()) / 86400000) : null;
      }
      return result;
    });
    send(res, p, totals[0].total, data);
  } catch (error) {
    console.error("[bdo:akun]", error.message);
    res.status(500).json({ message: "Gagal mengambil akun perusahaan BDO." });
  }
}

async function getPengirimanBrosur(req, res) {
  const p = params(req.query);
  if (!p) return res.status(400).json({ message: "Parameter daftar POS tidak valid." });
  try {
    const contains = { contains: p.search, mode: "insensitive" };
    const where = p.search ? { OR: [
      { nama: contains }, { jabatan: contains }, { noInduk: contains },
      { perusahaan: { company: contains } },
    ] } : {};
    const [total, rows] = await prisma.$transaction([
      prisma.tabPosPerusahaan.count({ where }),
      prisma.tabPosPerusahaan.findMany({ where, skip: p.offset, take: p.limit,
        orderBy: [{ tanggalKirim: { sort: "desc", nulls: "last" } }, { id: "asc" }],
        select: { id: true, noInduk: true, acc: true, nama: true, jabatan: true, followUp: true, tanggalKirim: true,
          perusahaan: { select: { company: true, jenisInstansi: true } } },
      }),
    ], { isolationLevel: "RepeatableRead" });
    send(res, p, total, rows.map(({ perusahaan, ...r }) => ({ ...r,
      perusahaan: perusahaan.company || r.noInduk, jenisInstansi: perusahaan.jenisInstansi,
    })));
  } catch (error) {
    console.error("[bdo:pos]", error.message);
    res.status(500).json({ message: "Gagal mengambil daftar pengiriman brosur." });
  }
}

function dateRange(value, monthly) {
  if (typeof value !== "string" || !(monthly ? /^\d{4}-\d{2}$/ : /^\d{4}-\d{2}-\d{2}$/).test(value)) return null;
  const day = monthly ? `${value}-01` : value;
  const start = new Date(`${day}T00:00:00+07:00`);
  if (!Number.isFinite(start.getTime()) || wibDate(start) !== day) return null;
  const [year, month, date] = day.split("-").map(Number);
  const end = monthly ? new Date(Date.UTC(year, month, 1, -7)) : new Date(start.getTime() + 86400000);
  if (year < 1900 || year > 2200 || !date) return null;
  return { start, end };
}

async function getRekap(req, res, monthly) {
  const p = params(req.query);
  const range = dateRange(monthly ? req.query.bulan ?? wibDate().slice(0, 7) : req.query.tanggal ?? wibDate(), monthly);
  if (!p || !range) return res.status(400).json({ message: "Tanggal, bulan, atau parameter laporan tidak valid." });
  try {
    const unit = monthly ? Prisma.sql`DAY` : Prisma.sql`HOUR`;
    const cte = Prisma.sql`WITH buckets AS (
      SELECT COALESCE('pegawai:' || d."PEGAWAI_ID", 'legacy:' || NULLIF(BTRIM(d."FOLLOW_UP"), ''), 'unknown') AS id,
        COALESCE(g.nama, NULLIF(BTRIM(d."FOLLOW_UP"), ''), 'Tanpa penulis') AS nama,
        EXTRACT(${unit} FROM (d.created_at AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Jakarta'))::int AS bucket,
        COUNT(*)::int AS jumlah
      FROM "benefita"."daily_activity" d
      LEFT JOIN "benefita"."Pegawai" g ON g.id = d."PEGAWAI_ID"
      WHERE d.created_at >= ${range.start} AND d.created_at < ${range.end}
      GROUP BY 1, 2, 3
    ), people AS (
      SELECT id, nama, jsonb_object_agg(bucket, jumlah) AS slots FROM buckets GROUP BY id, nama
    )`;
    const q = term(p.search);
    const [totals, rows] = await prisma.$transaction([
      prisma.$queryRaw`${cte} SELECT COUNT(*)::int AS total FROM people WHERE nama ILIKE ${q}`,
      prisma.$queryRaw`${cte} SELECT * FROM people WHERE nama ILIKE ${q}
        ORDER BY LOWER(nama) COLLATE "C" ASC, id ASC LIMIT ${p.limit} OFFSET ${p.offset}`,
    ], { isolationLevel: "RepeatableRead" });
    const data = rows.map(({ slots, ...row }) => monthly ? { ...row, hari: slots } : {
      ...row, jam: Object.fromEntries(Object.entries(slots).map(([hour, count]) => [hour.padStart(2, "0"), count])),
      diLuarJam: Object.entries(slots).reduce((sum, [hour, count]) => sum + (Number(hour) < 8 || Number(hour) > 17 ? count : 0), 0),
    });
    send(res, p, totals[0].total, data);
  } catch (error) {
    console.error("[bdo:rekap]", error.message);
    res.status(500).json({ message: "Gagal mengambil rekap aktivitas." });
  }
}

module.exports = {
  getAkunOpsi, getAkunPerusahaan, getPengirimanBrosur,
  getRekapHarian: (req, res) => getRekap(req, res, false),
  getRekapBulanan: (req, res) => getRekap(req, res, true),
};
