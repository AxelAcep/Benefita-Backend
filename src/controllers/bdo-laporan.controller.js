const { Prisma } = require("@prisma/client");
const prisma = require("../lib/prisma");
const { hariTanpaDaily } = require("../lib/hak-akses-basi");
const AKUN = { ENV: "acc", CSR: "accCsr", TSM: "accTsm", EPM: "accEpm" };
const wibDate = (value = new Date()) => new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Jakarta" }).format(value);

function params(query) {
  const page = Number(query.page ?? 1), limit = Number(query.limit ?? 200), search = query.search ?? "";
  if (!Number.isSafeInteger(page) || page < 1 || !Number.isSafeInteger(limit) || limit < 1 || limit > 1000 ||
      !Number.isSafeInteger((page - 1) * limit) || typeof search !== "string") return null;
  return { page, limit, offset: (page - 1) * limit, search: search.trim() };
}
function send(res, p, total, data) {
  return res.json({ data, pagination: { total, currentPage: p.page, pageSize: p.limit, totalPages: Math.max(1, Math.ceil(total / p.limit)) } });
}
const term = (search) => `%${search.replace(/[\\%_]/g, "\\$&")}%`;

/**
 * Halaman Akun Perusahaan (BDO) dulu membaca kolom teks warisan MySQL
 * (TabPerusahaan.acc / accCsr / accTsm / accEpm) dan mengambil dua huruf
 * pertamanya. Akibatnya (BUG-001):
 *
 *   - 20.931 dari 27.394 perusahaan tampil "MA". MA itu status akun, bukan
 *     orang — sama dengan AkunStatus di frontend dan HakAksesKaryawan.status.
 *   - Yang tampil kode dua huruf, bukan nama pemilik.
 *   - Fitur edit hak akses menulis ke HakAksesKaryawan, jadi perubahan lewat
 *     aplikasi tidak pernah muncul di sini.
 *
 * Sekarang sumbernya HakAksesKaryawan. Pemilik ditampilkan namanya; kalau
 * tidak ada pemilik, statusnya yang ditampilkan.
 *
 * Filter dibedakan tegas antara pegawai dan status ("pegawai:<id>" dan
 * "status:MA"). Kode pegawai dan kode status bertabrakan — ada pegawai
 * ber-userData MA (Mulyadi Afmar) — dan mencampurnya pernah memberikan
 * puluhan ribu perusahaan kepada orang yang salah.
 */
const STATUS_AKUN = ["MA", "MU", "AM", "-"];
const JENIS_INSTANSI = ["PERUSAHAAN", "RUMAH_SAKIT", "PEMDA", "INSTANSI_DAERAH", "SEKOLAH"];

/** "pegawai:<id>" | "status:<MA|MU|AM|->" | "" -> { jenis, nilai } atau null bila rusak. */
function bacaFilterAkun(v) {
  if (v === undefined || v === "") return { jenis: null };
  if (typeof v !== "string") return null;
  const m = v.match(/^(pegawai|status):(.+)$/);
  if (!m) return null;
  if (m[1] === "status" && !STATUS_AKUN.includes(m[2])) return null;
  return { jenis: m[1], nilai: m[2] };
}

async function getAkunOpsi(req, res) {
  const kategori = req.query.kategori ?? "ENV";
  if (!Object.hasOwn(AKUN, kategori)) return res.status(400).json({ message: "Kategori akun tidak valid." });
  try {
    const [pemegang, status] = await Promise.all([
      prisma.$queryRaw`SELECT DISTINCT g.id, g.nama, g."userData"
        FROM "benefita"."HakAksesKaryawan" h JOIN "benefita"."Pegawai" g ON g.id = h."pegawaiId"
        WHERE h."jenisAkses" = ${kategori} AND h."urutan" = 0 ORDER BY g.nama ASC`,
      prisma.$queryRaw`SELECT DISTINCT h.status FROM "benefita"."HakAksesKaryawan" h
        WHERE h."jenisAkses" = ${kategori} AND h."urutan" = 0 AND h.status IS NOT NULL ORDER BY h.status ASC`,
    ]);
    res.json({ data: [
      ...pemegang.map((g) => ({ value: `pegawai:${g.id}`, label: g.userData ? `${g.nama} (${g.userData})` : g.nama })),
      ...status.map((r) => ({ value: `status:${r.status}`, label: `Status ${r.status}` })),
    ] });
  } catch (error) {
    console.error("[bdo:akun-opsi]", error.message);
    res.status(500).json({ message: "Gagal mengambil pilihan akun." });
  }
}

async function getAkunPerusahaan(req, res) {
  const p = params(req.query), kategori = req.query.kategori ?? "ENV";
  const filter = bacaFilterAkun(req.query.akun);
  const jenisInstansi = req.query.jenisInstansi ?? "";
  if (!p || !Object.hasOwn(AKUN, kategori) || !filter ||
      (jenisInstansi !== "" && !JENIS_INSTANSI.includes(jenisInstansi))) {
    return res.status(400).json({ message: "Filter akun perusahaan tidak valid." });
  }
  try {
    const q = term(p.search);
    const saringAkun = filter.jenis === "pegawai"
      ? Prisma.sql`AND EXISTS (SELECT 1 FROM "benefita"."HakAksesKaryawan" h
          WHERE h."perusahaanId" = p."0NO_INDUK" AND h."jenisAkses" = ${kategori}
            AND h."urutan" = 0 AND h."pegawaiId" = ${filter.nilai})`
      : filter.jenis === "status"
        ? Prisma.sql`AND EXISTS (SELECT 1 FROM "benefita"."HakAksesKaryawan" h
            WHERE h."perusahaanId" = p."0NO_INDUK" AND h."jenisAkses" = ${kategori}
              AND h."urutan" = 0 AND h.status = ${filter.nilai})`
        : Prisma.empty;
    const saringJenis = jenisInstansi ? Prisma.sql`AND p."jenisInstansi" = ${jenisInstansi}` : Prisma.empty;
    const where = Prisma.sql`(p."0NO_INDUK" ILIKE ${q} OR p."1COMPANY" ILIKE ${q}) ${saringAkun} ${saringJenis}`;

    // Tanggal WIB dari kolom waktu UTC; tanggal masa depan (salah ketik) jadi NULL.
    const hariIni = wibDate();
    const tglSah = (kolom) => {
      const tgl = Prisma.sql`(${kolom} AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Jakarta')::date`;
      return Prisma.sql`CASE WHEN ${tgl} <= ${hariIni}::date THEN ${tgl} END`;
    };

    const [totals, rows] = await prisma.$transaction([
      prisma.$queryRaw`SELECT COUNT(*)::int AS total FROM "benefita"."TabPerusahaan" p WHERE ${where}`,
      prisma.$queryRaw`SELECT p."0NO_INDUK" AS "noInduk", COALESCE(p."1COMPANY", p."0NO_INDUK") AS perusahaan,
          p."jenisInstansi", p."alamatWaktu" AS waktu, p."bdoAction" AS action, p."dateInput",
          EXISTS (SELECT 1 FROM "benefita"."contact_person_perusahaan" c
            WHERE c."KODE_PERUSAHAAN" = p."0NO_INDUK" AND NULLIF(BTRIM(c."HP"), '') IS NOT NULL AND BTRIM(c."HP") <> '-') AS "punyaHp"
        FROM "benefita"."TabPerusahaan" p
        -- Urut Hari kategori terpilih: 0 dulu, terbesar di bawah, tanpa hitungan paling akhir.
        -- Aturannya sama dengan hariTanpaDaily di bawah; ubah keduanya bersamaan.
        LEFT JOIN (SELECT d."PERUSAHAAN_ID", MAX(d.created_at) AS terakhir FROM "benefita"."daily_activity" d
          WHERE d."KATEGORI" = ${kategori} GROUP BY d."PERUSAHAAN_ID") k ON k."PERUSAHAAN_ID" = p."0NO_INDUK"
        LEFT JOIN (
          SELECT h."perusahaanId", MAX(${tglSah(Prisma.sql`h."tanggalDibuat"`)}) AS pegang, MAX(${tglSah(Prisma.sql`d.terakhir`)}) AS daily
          FROM "benefita"."HakAksesKaryawan" h
          LEFT JOIN (SELECT "PERUSAHAAN_ID", "PEGAWAI_ID", MAX(created_at) AS terakhir FROM "benefita"."daily_activity"
            WHERE "PEGAWAI_ID" IS NOT NULL GROUP BY 1, 2) d ON d."PERUSAHAAN_ID" = h."perusahaanId" AND d."PEGAWAI_ID" = h."pegawaiId"
          WHERE h."jenisAkses" = ${kategori} AND h."urutan" = 0 AND h."pegawaiId" IS NOT NULL
          GROUP BY h."perusahaanId") a ON a."perusahaanId" = p."0NO_INDUK"
        WHERE ${where}
        ORDER BY GREATEST(${tglSah(Prisma.sql`p."dateInput"`)}, a.pegang, a.daily,
            CASE WHEN a."perusahaanId" IS NULL THEN ${tglSah(Prisma.sql`k.terakhir`)} END) DESC NULLS LAST,
          k.terakhir DESC NULLS LAST, p."0NO_INDUK" ASC LIMIT ${p.limit} OFFSET ${p.offset}`,
    ], { isolationLevel: "RepeatableRead" });

    const ids = rows.map((r) => r.noInduk);
    const [contacts, dailyPegawai, akses] = ids.length ? await Promise.all([
      prisma.dailyActivity.groupBy({
        by: ["perusahaanId", "kategori"],
        where: { perusahaanId: { in: ids }, kategori: { in: Object.keys(AKUN) } },
        _max: { createdAt: true },
      }),
      // Daily terakhir tiap pegawai, semua kategori: penentu Hari pemegang.
      prisma.dailyActivity.groupBy({
        by: ["perusahaanId", "pegawaiId"],
        where: { perusahaanId: { in: ids }, pegawaiId: { not: null } },
        _max: { createdAt: true },
      }),
      prisma.hakAksesKaryawan.findMany({
        // Pemilik akun = pemegang sekarang. Riwayat lama tidak ditampilkan.
        where: { perusahaanId: { in: ids }, urutan: 0 },
        select: { perusahaanId: true, jenisAkses: true, status: true, kodePegawai: true, pegawaiId: true, tanggalDibuat: true, pegawai: { select: { nama: true } } },
      }),
    ]) : [[], [], []];

    const last = new Map(contacts.map((r) => [`${r.perusahaanId}:${r.kategori}`, r._max.createdAt]));
    const lastPegawai = new Map(dailyPegawai.map((r) => [`${r.perusahaanId}:${r.pegawaiId}`, r._max.createdAt]));
    // perusahaan:jenis -> { nama: [...], status }
    const pemilik = new Map();
    for (const a of akses) {
      const k = `${a.perusahaanId}:${a.jenisAkses}`;
      if (!pemilik.has(k)) pemilik.set(k, { nama: [], status: null, reset: [] });
      const v = pemilik.get(k);
      // Nama lengkap dikirim; frontend menampilkan prefix-nya. Pemegang lama
      // tanpa Pegawai dikirim kodenya (mis. "RA").
      if (a.pegawai?.nama) v.nama.push(a.pegawai.nama);
      else if (a.kodePegawai) v.nama.push(a.kodePegawai);
      v.status ??= a.status;
      if (a.pegawaiId) v.reset.push(lastPegawai.get(`${a.perusahaanId}:${a.pegawaiId}`), a.tanggalDibuat);
    }

    const data = rows.map(({ punyaHp, dateInput, ...row }) => {
      const result = { ...row, hp: punyaHp ? "Ada" : null };
      for (const field of Object.keys(AKUN)) {
        const date = last.get(`${row.noInduk}:${field}`), suffix = field === "ENV" ? "Env" : field[0] + field.slice(1).toLowerCase();
        const v = pemilik.get(`${row.noInduk}:${field}`);
        result[`acc${suffix}`] = v?.nama.length ? v.nama.sort().join(", ") : null;
        result[`status${suffix}`] = v?.status ?? null;
        result[`diKontakTerakhir${suffix}`] = date ? new Intl.DateTimeFormat("id-ID", { timeZone: "Asia/Jakarta", dateStyle: "medium" }).format(date) : null;
        result[field === "ENV" ? "enviro" : field.toLowerCase()] =
          // Ada pemegang: daily miliknya atau tanggal ia mulai memegang.
          // Tanpa pemegang: kontak terakhir bidang itu. Input perusahaan
          // berlaku untuk keduanya.
          hariTanpaDaily([...(v?.reset.length ? v.reset : [date]), dateInput]);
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
