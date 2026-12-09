const { PrismaClient } = require("@prisma/client");
const prisma = new PrismaClient();
const canReview = (req) => req.user?.role === "SUPER_ADMIN";
const include = { perusahaan: { select: { company: true } }, inputOleh: { select: { id: true, nama: true } } };
const fail = (status, message) => { const error = new Error(message); error.status = status; throw error; };
const handle = (fn) => async (req, res) => {
  try { await fn(req, res); }
  catch (error) {
    if (!error.status) console.error("[pengajuan-judul]", error.message);
    res.status(error.status || 500).json({ message: error.status ? error.message : "Gagal memproses pengajuan judul." });
  }
};
function scope(req) {
  if (canReview(req)) return {};
  if (!req.user?.pegawaiId) fail(403, "Akun belum terhubung ke pegawai.");
  return { inputOlehId: req.user.pegawaiId };
}
function format(row, req) {
  const { sumber, sumberId, inputOlehId, perusahaan, namaPerusahaanManual, ...data } = row;
  return { ...data, perusahaan: perusahaan?.company ?? namaPerusahaanManual ?? null,
    perusahaanId: row.perusahaanId ?? namaPerusahaanManual ?? null,
    canEdit: req.user?.pegawaiId === inputOlehId && row.responMA === "PENDING",
    canApprove: canReview(req) && row.responMA === "PENDING",
  };
}
function quantity(value) {
  if (value === null || value === "") return { jumlahPeserta: null, jumlahPesertaTeks: null };
  if (!["string","number"].includes(typeof value)) fail(400,"Jumlah peserta tidak valid.");
  const text = String(value).trim();
  if (!text || text.length > 255) fail(400,"Jumlah peserta tidak valid.");
  if (Number.isFinite(Number(text))) {
    const number = Number(text);
    if (!Number.isSafeInteger(number) || number < 0 || number > 2147483647) fail(400,"Jumlah peserta harus bilangan bulat tidak negatif.");
    return { jumlahPeserta: number, jumlahPesertaTeks: null };
  }
  return { jumlahPeserta: null, jumlahPesertaTeks: text };
}
async function payload(body = {}, create = false) {
  if (!body || typeof body !== "object" || Array.isArray(body)) fail(400,"Isi pengajuan tidak valid.");
  if (["responMA","catatanMA","reviewerUserId","tanggalKeputusan"].some((field) => Object.hasOwn(body,field))) {
    fail(403,"Keputusan hanya boleh diubah melalui proses approval.");
  }
  const data = {};
  if (create || body.judulTraining !== undefined) {
    if (typeof body.judulTraining !== "string" || !body.judulTraining.trim() || body.judulTraining.length > 2000) fail(400,"Judul training wajib diisi dan maksimal 2000 karakter.");
    data.judulTraining = body.judulTraining.trim();
  }
  if (create || body.jumlahHari !== undefined) {
    const n = Number(body.jumlahHari);
    if (!["number","string"].includes(typeof body.jumlahHari) || body.jumlahHari === "" || !Number.isSafeInteger(n) || n < 0 || n > 2147483647) fail(400,"Jumlah hari tidak valid.");
    data.jumlahHari = n;
  }
  if (body.jumlahPeserta !== undefined) Object.assign(data,quantity(body.jumlahPeserta));
  for (const key of ["namaKontak","kontak"]) {
    if (body[key] === undefined) continue;
    if (body[key] !== null && (typeof body[key] !== "string" || body[key].length > 255)) fail(400,`Field ${key} tidak valid.`);
    data[key] = body[key]?.trim() || null;
  }
  if (body.perusahaanId !== undefined) {
    if (body.perusahaanId !== null && (typeof body.perusahaanId !== "string" || body.perusahaanId.length > 500)) fail(400,"Perusahaan tidak valid.");
    const name = body.perusahaanId?.trim();
    const perusahaan = name ? await prisma.tabPerusahaan.findUnique({ where: { noInduk: name }, select: { noInduk: true } }) : null;
    data.perusahaanId = perusahaan?.noInduk ?? null;
    data.namaPerusahaanManual = perusahaan ? null : name || null;
  }
  return data;
}

const createPengajuanJudulTraining = handle(async (req, res) => {
  if (!req.user?.pegawaiId) fail(403,"Akun belum terhubung ke pegawai.");
  const data = await payload(req.body,true);
  const row = await prisma.pengajuanJudulTraining.create({ data: { ...data, inputOlehId: req.user.pegawaiId, responMA: "PENDING" }, include });
  res.status(201).json({ data: format(row,req) });
});
const getPengajuan = handle(async (req, res) => {
  const page = Number(req.query.page ?? 1), limit = Number(req.query.limit ?? 200), search = req.query.search ?? "";
  if (!Number.isSafeInteger(page) || page < 1 || !Number.isSafeInteger(limit) || limit < 1 || limit > 1000 || !Number.isSafeInteger((page-1)*limit) || typeof search !== "string") fail(400,"Parameter halaman tidak valid.");
  const contains = { contains: search.trim(), mode: "insensitive" };
  const where = { AND: [scope(req), search.trim() ? { OR: [
    { judulTraining: contains }, { perusahaan: { company: contains } }, { namaPerusahaanManual: contains },
    { inputOleh: { nama: contains } },
  ] } : {}] };
  const [total, rows] = await prisma.$transaction([
    prisma.pengajuanJudulTraining.count({ where }),
    prisma.pengajuanJudulTraining.findMany({ where, include, skip: (page-1)*limit, take: limit,
      orderBy: [{ tanggalPengajuan: "desc" }, { id: "asc" }] }),
  ], { isolationLevel: "RepeatableRead" });
  res.json({ data: rows.map((row) => format(row,req)), pagination: { total, page, limit, totalPages: Math.max(1,Math.ceil(total/limit)) } });
});
const getPengajuanById = handle(async (req, res) => {
  const row = await prisma.pengajuanJudulTraining.findFirst({ where: { id: req.params.id, ...scope(req) }, include });
  if (!row) fail(404,"Pengajuan tidak ditemukan.");
  res.json({ data: format(row,req) });
});
const updatePengajuan = handle(async (req, res) => {
  const visible = await prisma.pengajuanJudulTraining.findFirst({ where: { id: req.params.id, ...scope(req) } });
  if (!visible) fail(404,"Pengajuan tidak ditemukan.");
  if (!req.user?.pegawaiId || visible.inputOlehId !== req.user.pegawaiId) fail(403,"Hanya pengaju yang boleh mengedit isi pengajuan.");
  if (visible.responMA !== "PENDING") fail(409,"Pengajuan yang sudah diputuskan tidak dapat diedit.");
  const data = await payload(req.body);
  const row = await prisma.$transaction(async (tx) => {
    const changed = await tx.pengajuanJudulTraining.updateMany({ where: { id: req.params.id, inputOlehId: req.user.pegawaiId, responMA: "PENDING" }, data });
    if (changed.count !== 1) fail(409,"Pengajuan sudah berubah. Muat ulang daftar.");
    return tx.pengajuanJudulTraining.findUnique({ where: { id: req.params.id }, include });
  });
  res.json({ data: format(row,req) });
});
const approvePengajuan = handle(async (req, res) => {
  if (!canReview(req)) fail(403,"Approval hanya untuk Super Admin.");
  const { responMA, catatanMA = "" } = req.body || {};
  if (!["DISETUJUI","DITOLAK"].includes(responMA) || typeof catatanMA !== "string" || catatanMA.length > 10000) fail(400,"Keputusan/catatan tidak valid.");
  if (responMA === "DITOLAK" && !catatanMA.trim()) fail(400,"Alasan penolakan wajib diisi.");
  if (!await prisma.user.findUnique({ where: { id: req.user.userId }, select: { id: true } })) fail(401,"Pengguna tidak ditemukan.");
  const row = await prisma.$transaction(async (tx) => {
    const existing = await tx.pengajuanJudulTraining.findUnique({ where: { id: req.params.id }, select: { id: true } });
    if (!existing) fail(404,"Pengajuan tidak ditemukan.");
    const changed = await tx.pengajuanJudulTraining.updateMany({ where: { id: req.params.id, responMA: "PENDING" }, data: {
      responMA, catatanMA: catatanMA.trim() || null, reviewerUserId: req.user.userId, tanggalKeputusan: new Date(),
    } });
    if (changed.count !== 1) fail(409,"Pengajuan sudah diputuskan.");
    return tx.pengajuanJudulTraining.findUnique({ where: { id: req.params.id }, include });
  });
  res.json({ data: format(row,req) });
});

module.exports = { createPengajuanJudulTraining, getPengajuan, getPengajuanById, updatePengajuan, approvePengajuan };
