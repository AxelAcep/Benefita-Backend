const { Prisma } = require("@prisma/client");
const prisma = require("../lib/prisma");
const MODES = ["final", "sertifikat-bnsp", "permintaan-offline", "bulanan", "fix", "cancle", "rekap-ae", "rekap-customer", "rekap-tahunan", "rekap-pelatihan", "data-uji", "data-uji-pelatihan"];

async function getPesertaOpsi(req, res) {
  try {
    const [years, codes] = await Promise.all([
      prisma.$queryRaw`SELECT DISTINCT tahun FROM (
        SELECT EXTRACT(YEAR FROM "tglMulai")::int AS tahun FROM "benefita"."jadwal_training" WHERE "tglMulai" IS NOT NULL
        UNION SELECT 2000+SUBSTRING("periodePelatihan" FROM '^([0-9]{2})')::int AS tahun FROM "benefita"."sertifikat_pelatihan"
        ) y WHERE tahun IS NOT NULL ORDER BY tahun DESC`,
      prisma.judulTraining.findMany({ select: { kode: true, judulTraining: true }, orderBy: { kode: "asc" } }),
    ]);
    res.json({ data: { tahun: years.map((r) => r.tahun), kode: codes } });
  } catch (error) {
    console.error("[peserta:opsi]", error.message);
    res.status(500).json({ message: "Gagal mengambil opsi peserta." });
  }
}

async function getPesertaLaporan(req, res) {
  const { mode } = req.params;
  const page = Number(req.query.page ?? 1), limit = Number(req.query.limit ?? 200);
  const search = req.query.search ?? "", kode = req.query.kode ?? "", bulan = req.query.bulan ?? "";
  const tahun = req.query.tahun ? Number(req.query.tahun) : null;
  if (!MODES.includes(mode)) return res.status(404).json({ message: "Daftar peserta tidak ditemukan." });
  if (!Number.isSafeInteger(page) || page < 1 || !Number.isSafeInteger(limit) || limit < 1 || limit > 1000 ||
      !Number.isSafeInteger((page - 1) * limit) || typeof search !== "string" || typeof kode !== "string" || kode.length > 100 ||
      (tahun !== null && (!Number.isSafeInteger(tahun) || tahun < 1900 || tahun > 2200)) ||
      typeof bulan !== "string" || (bulan && !/^\d{4}-(0[1-9]|1[0-2])$/.test(bulan))) {
    return res.status(400).json({ message: "Parameter halaman atau filter peserta tidak valid." });
  }
  try {
    const dateFilter = (column) => Prisma.sql`${tahun === null ? Prisma.empty : Prisma.sql`AND EXTRACT(YEAR FROM ${column})::int = ${tahun}`}
      ${bulan ? Prisma.sql`AND TO_CHAR(${column}, 'YYYY-MM') = ${bulan}` : Prisma.empty}`;
    const codeFilter = (column) => kode ? Prisma.sql`AND UPPER(${column}) = ${kode.trim().toUpperCase()}` : Prisma.empty;
    const participantDate = Prisma.sql`COALESCE(p."tglMulai", j."tglMulai")`;
    const participantWhere = Prisma.sql`${dateFilter(participantDate)} ${codeFilter(Prisma.sql`j."kodePelatihan"`)}`;
    let sql;
    if (mode === "final") {
      sql = Prisma.sql`SELECT s.id::text AS id, s.nama, s.jabatan,
          COALESCE(c."1COMPANY", s.instansi) AS perusahaan, s."noIndukPerusahaan" AS "noInduk",
          COALESCE(p."noHp", p."noTelp") AS telepon, p.email, s."kodePelatihan" AS kode,
          s."tanggalPelatihan" AS tanggal, s."noSertifikat", s."noReg", s.ujian,
          concat_ws(' ',s.nama,c."1COMPANY",s.instansi,s."kodePelatihan",s.jabatan) AS pencarian
        FROM (
          SELECT original.*, ROW_NUMBER() OVER (
            PARTITION BY
              CASE WHEN NULLIF(BTRIM(original."noSertifikat"),'') IS NULL
                OR NULLIF(BTRIM(original."kodePelatihan"),'') IS NULL THEN original.id::text END,
              LOWER(BTRIM(original.nama)),
              COALESCE(original."noIndukPerusahaan",original.instansi,''),
              UPPER(BTRIM(original."kodePelatihan")), UPPER(BTRIM(original."noSertifikat")),
              COALESCE(NULLIF(BTRIM(original."tanggalPelatihan"),''),original."periodePelatihan",'')
            ORDER BY (original."pesertaTrainingId" IS NOT NULL) DESC,
              (original."noJadwal" IS NOT NULL) DESC, original.id ASC
          ) AS urutan
          FROM "benefita"."sertifikat_pelatihan" original
          -- Sama dengan SERTIFIKAT_BERLAKU: Final yang dibatalkan tidak tampil.
          WHERE original."sumberId" IS NOT NULL OR original."pesertaTrainingId" IS NULL OR EXISTS (
            SELECT 1 FROM "benefita"."peserta_training" pf
            WHERE pf.id = original."pesertaTrainingId" AND pf."statusFinal")
        ) s
        LEFT JOIN "benefita"."TabPerusahaan" c ON c."0NO_INDUK"=s."noIndukPerusahaan"
        LEFT JOIN "benefita"."peserta_training" p ON p.id=s."pesertaTrainingId"
        LEFT JOIN "benefita"."jadwal_training" j ON j."noJadwal"=s."noJadwal"
        WHERE s.urutan=1 ${dateFilter(Prisma.sql`COALESCE(j."tglMulai", MAKE_DATE(2000+SUBSTRING(s."periodePelatihan" FROM '^([0-9]{2})')::int,1,1))`)} ${codeFilter(Prisma.sql`s."kodePelatihan"`)}`;
    } else if (["bulanan", "fix", "cancle", "permintaan-offline"].includes(mode)) {
      sql = Prisma.sql`SELECT p.id::text AS id, p.nama, p."accExecutive" AS ae,
          COALESCE(c."1COMPANY",p."namaPerusahaan",p.instansi) AS perusahaan,
          p."noIndukPerusahaan" AS "noInduk", COALESCE(p."noHp",p."noTelp") AS telepon,
          p.email, p.status, j."kodePelatihan" AS kode, p."noJadwal", ${participantDate} AS tanggal,
          p.metode, p.catatan, c."lineOfBusiness" AS "lineOfBusiness",
          concat_ws(' ',p.nama,c."1COMPANY",p."namaPerusahaan",p."accExecutive",p.email,j."kodePelatihan") AS pencarian
        FROM "benefita"."peserta_training" p JOIN "benefita"."jadwal_training" j ON j."noJadwal"=p."noJadwal"
        LEFT JOIN "benefita"."TabPerusahaan" c ON c."0NO_INDUK"=p."noIndukPerusahaan"
        WHERE TRUE ${participantWhere}
          ${mode === "permintaan-offline" ? Prisma.sql`AND UPPER(BTRIM(p.metode))='OFFLINE'` : Prisma.empty}
          ${mode === "fix" ? Prisma.sql`AND UPPER(p.status)='FIX'` : mode === "cancle" ? Prisma.sql`AND UPPER(p.status)='CANCEL'` : Prisma.empty}`;
    } else if (["sertifikat-bnsp", "data-uji", "data-uji-pelatihan"].includes(mode)) {
      sql = Prisma.sql`SELECT * FROM (
          SELECT 'arsip:'||r."sumberKey" AS id, r.sumber->>'Nama' AS nama,
            COALESCE(c."1COMPANY",r.sumber->>'Instansi') AS perusahaan, r."perusahaanId" AS "noInduk",
            r."kodePelatihan" AS kode, r.sumber->>'Email' AS email,
            r.sumber->>'TglJadPel' AS "tanggalPelatihan", r.sumber->>'TglJadUji' AS "tanggalUji",
            r.sumber->>'Masa_Berlaku' AS "masaBerlaku", r.sumber->>'LSP' AS lsp,
            r.sumber->>'metode' AS metode, r."statusSertifikat" AS sertifikat,
            NULL::text AS "noSertifikat", NULL::text AS "noResi",
            UPPER(COALESCE(r."statusSertifikat",''))='TERBIT' AS terbit,
            NULLIF(BTRIM(r."pesertaPelatihanLama"),'') IS NOT NULL AND BTRIM(r."pesertaPelatihanLama")<>'0' AS pelatihan,
            NULLIF(r.sumber->>'TglJadUji','')::timestamptz AT TIME ZONE 'Asia/Jakarta' AS waktu,
            concat_ws(' ',r.sumber->>'Nama',c."1COMPANY",r.sumber->>'Instansi',r."kodePelatihan",r.sumber->>'LSP') AS pencarian
          FROM "benefita"."rekap_peserta_uji" r LEFT JOIN "benefita"."TabPerusahaan" c ON c."0NO_INDUK"=r."perusahaanId"
          UNION ALL
          SELECT 'lsp:'||u.id, u.nama, COALESCE(c."1COMPANY",u.instansi), p."noIndukPerusahaan",
            sk.kode, u.email, p."tglMulai"::text, u."tglUji"::text, NULL::text, NULL::text,
            j.metode, u."statusHasil", u."noSerBNSP", NULL::text,
            u."statusHasil"='K' AND NULLIF(BTRIM(u."noSerBNSP"),'') IS NOT NULL,
            u."pesertaTrainingId" IS NOT NULL, u."tglUji" + INTERVAL '7 hours',
            concat_ws(' ',u.nama,u.instansi,c."1COMPANY",sk.kode)
          FROM "benefita"."peserta_uji" u JOIN "benefita"."skema_kualifikasi" sk ON sk.id=u."skemaId"
          LEFT JOIN "benefita"."peserta_training" p ON p.id=u."pesertaTrainingId"
          LEFT JOIN "benefita"."jadwal_training" j ON j."noJadwal"=p."noJadwal"
          LEFT JOIN "benefita"."TabPerusahaan" c ON c."0NO_INDUK"=p."noIndukPerusahaan"
        ) u WHERE TRUE ${dateFilter(Prisma.sql`u.waktu`)} ${codeFilter(Prisma.sql`u.kode`)}
          ${mode === "sertifikat-bnsp" ? Prisma.sql`AND u.terbit` : mode === "data-uji-pelatihan" ? Prisma.sql`AND u.pelatihan` : Prisma.empty}`;
    } else if (mode === "rekap-customer") {
      sql = Prisma.sql`SELECT COALESCE(p."noIndukPerusahaan",'legacy:'||COALESCE(c."1COMPANY",p."namaPerusahaan",p.instansi,'Tanpa perusahaan')) AS id,
          p."noIndukPerusahaan" AS "noInduk", COALESCE(c."1COMPANY",p."namaPerusahaan",p.instansi,'Tanpa perusahaan') AS perusahaan,
          COUNT(*)::int AS total, COUNT(*) FILTER (WHERE j."jenisTraining"='REG')::int AS reguler,
          COUNT(*) FILTER (WHERE j."jenisTraining"='INH')::int AS inhouse,
          LEFT(BTRIM(c.acc),2) AS env, LEFT(BTRIM(c."accCsr"),2) AS csr,
          LEFT(BTRIM(c."accTsm"),2) AS tsm, LEFT(BTRIM(c."accEpm"),2) AS epm,
          c."lineOfBusiness" AS "lineOfBusiness",
          concat_ws(' ',COALESCE(c."1COMPANY",p."namaPerusahaan",p.instansi,'Tanpa perusahaan'),p."noIndukPerusahaan") AS pencarian
        FROM "benefita"."peserta_training" p JOIN "benefita"."jadwal_training" j ON j."noJadwal"=p."noJadwal"
        LEFT JOIN "benefita"."TabPerusahaan" c ON c."0NO_INDUK"=p."noIndukPerusahaan"
        WHERE p.status='FIX' ${participantWhere}
        GROUP BY p."noIndukPerusahaan",COALESCE(c."1COMPANY",p."namaPerusahaan",p.instansi,'Tanpa perusahaan'),c.acc,c."accCsr",c."accTsm",c."accEpm",c."lineOfBusiness"`;
    } else if (mode === "rekap-ae" || mode === "rekap-tahunan") {
      const monthColumns = Prisma.join(Array.from({ length: 12 }, (_, i) => Prisma.sql`
        COUNT(*) FILTER (WHERE EXTRACT(MONTH FROM ${participantDate})=${i + 1})::int AS ${Prisma.raw(`"m${i + 1}"`)}`));
      const ae = mode === "rekap-ae";
      const key = ae ? Prisma.sql`COALESCE(ae_names.id,'unmapped')` : Prisma.sql`j."kodePelatihan"`;
      const name = ae ? Prisma.sql`COALESCE(MAX(ae_names.nama),'Belum terpetakan')` : key;
      const aeJoin = ae ? Prisma.sql`LEFT JOIN (
          SELECT UPPER(BTRIM("userData")) AS kode,
            CASE WHEN COUNT(*) FILTER (WHERE "statusAktif")=1 THEN MIN(id) FILTER (WHERE "statusAktif")
              WHEN COUNT(*)=1 THEN MIN(id) END AS id,
            CASE WHEN COUNT(*) FILTER (WHERE "statusAktif")=1 THEN MIN(nama) FILTER (WHERE "statusAktif")
              WHEN COUNT(*)=1 THEN MIN(nama) END AS nama
          FROM "benefita"."Pegawai"
          WHERE NULLIF(BTRIM("userData"),'') IS NOT NULL AND UPPER(BTRIM("userData")) NOT IN ('MA','MU','AM','-')
          GROUP BY UPPER(BTRIM("userData"))
        ) ae_names ON ae_names.kode=UPPER(BTRIM(p."accExecutive"))` : Prisma.empty;
      sql = Prisma.sql`SELECT ${key} AS id, ${name} AS ${ae ? Prisma.raw('"ae"') : Prisma.raw('"kode"')},
          COUNT(*)::int AS total, ${monthColumns},
          SUM(COALESCE(p.bayar,0))::double precision AS pembayaran,
          ${ae ? Prisma.sql`concat_ws(' ',${name},STRING_AGG(DISTINCT p."accExecutive",' '))` : key} AS pencarian
        FROM "benefita"."peserta_training" p JOIN "benefita"."jadwal_training" j ON j."noJadwal"=p."noJadwal"
        ${aeJoin}
        WHERE p.status='FIX' ${participantWhere} ${ae ? Prisma.empty : Prisma.sql`AND j."jenisTraining"='REG'`}
        GROUP BY ${key}`;
    } else if (mode === "rekap-pelatihan") {
      sql = Prisma.sql`SELECT j."kodePelatihan" AS id, j."kodePelatihan" AS kode,
          MAX(j."judulLengkap") AS judul, COUNT(*)::int AS total,
          COUNT(*) FILTER (WHERE j.status='TENTATIF')::int AS tentatif,
          COUNT(*) FILTER (WHERE j.status='TERKONFIRMASI')::int AS terkonfirmasi,
          COUNT(*) FILTER (WHERE j.status='BATAL')::int AS batal,
          COALESCE(SUM(pt.jumlah),0)::int AS peserta,
          concat_ws(' ',j."kodePelatihan",MAX(j."judulLengkap")) AS pencarian
        FROM "benefita"."jadwal_training" j
        LEFT JOIN (SELECT "noJadwal",COUNT(*)::int AS jumlah FROM "benefita"."peserta_training" WHERE status='FIX' GROUP BY "noJadwal") pt ON pt."noJadwal"=j."noJadwal"
        WHERE TRUE ${dateFilter(Prisma.sql`j."tglMulai"`)} ${codeFilter(Prisma.sql`j."kodePelatihan"`)} GROUP BY j."kodePelatihan"`;
    }
    const q = `%${search.trim().replace(/[\\%_]/g, "\\$&")}%`;
    const order = ["final","bulanan","fix","cancle","permintaan-offline"].includes(mode)
      ? Prisma.sql`id::bigint DESC`
      : ["sertifikat-bnsp","data-uji","data-uji-pelatihan"].includes(mode)
        ? Prisma.sql`"tanggalUji" DESC NULLS LAST, id ASC` : Prisma.sql`id ASC`;
    const [totals, rows] = await prisma.$transaction([
      prisma.$queryRaw`SELECT COUNT(*)::int AS total FROM (${sql}) hasil WHERE pencarian ILIKE ${q}`,
      prisma.$queryRaw`SELECT * FROM (${sql}) hasil WHERE pencarian ILIKE ${q}
        ORDER BY ${order} LIMIT ${limit} OFFSET ${(page - 1) * limit}`,
    ], { isolationLevel: "RepeatableRead" });
    res.json({ data: rows.map(({ pencarian, waktu, terbit, pelatihan, ...row }) => row),
      pagination: { total: totals[0].total, totalPages: Math.max(1,Math.ceil(totals[0].total/limit)), currentPage: page, pageSize: limit } });
  } catch (error) {
    console.error("[peserta:laporan]", mode, error.message);
    res.status(500).json({ message: "Gagal mengambil data peserta." });
  }
}

module.exports = { getPesertaLaporan, getPesertaOpsi };
