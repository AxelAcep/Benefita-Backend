const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();
const include = { pegawai: { select: { id: true, nama: true, jabatan: true } } };
const bad = (res, message) => res.status(400).json({ message });
const todayWib = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());

async function getDailyActivityList(req, res) {
  try {
    const page = Number(req.query.page ?? 1), limit = Number(req.query.limit ?? 10);
    if (!Number.isSafeInteger(page) || page < 1 || !Number.isSafeInteger(limit) || limit < 1 || limit > 100 || !Number.isSafeInteger((page-1)*limit) || (req.query.search !== undefined && typeof req.query.search !== 'string')) return bad(res, 'Parameter pencarian atau halaman tidak valid.');
    const perusahaanId = req.params.noInduk;
    if (!await prisma.tabPerusahaan.findUnique({ where: { noInduk: perusahaanId }, select: { noInduk: true } })) return res.status(404).json({ message: 'Perusahaan tidak ditemukan.' });
    const search = (req.query.search || '').trim();
    const where = { perusahaanId, ...(search && { OR: [
      ...['nama', 'kontak', 'followUp', 'jenisTraining', 'keterangan', 'kategori', 'perusahaan'].map(key => ({ [key]: { contains: search, mode: 'insensitive' } })),
      { pegawai: { nama: { contains: search, mode: 'insensitive' } } },
    ] }) };
    const [data, total] = await prisma.$transaction([
      prisma.dailyActivity.findMany({ where, skip: (page-1)*limit, take: limit, orderBy: [{ createdAt: 'desc' }, { sumberId: { sort: 'desc', nulls: 'last' } }, { id: 'desc' }], include }),
      prisma.dailyActivity.count({ where }),
    ], { isolationLevel: 'RepeatableRead' });
    return res.json({ data, meta: { total, page, limit, totalPages: Math.max(1, Math.ceil(total/limit)) } });
  } catch (error) { console.error('[daily:list]', error); return res.status(500).json({ message: 'Gagal mengambil daily activity.' }); }
}
async function findDaily(req, res) {
  const row = await prisma.dailyActivity.findFirst({ where: { id: req.params.id, perusahaanId: req.params.noInduk }, include });
  if (!row) res.status(404).json({ message: 'Daily activity tidak ditemukan.' });
  return row;
}
async function getOneDailyActivity(req, res) {
  try { const data = await findDaily(req, res); if (data) return res.json({ data }); }
  catch (error) { console.error('[daily:detail]', error); return res.status(500).json({ message: 'Gagal mengambil daily activity.' }); }
}
function validateBody(body) {
  for (const [key, max] of Object.entries({ nama: 255, kontak: 255, jenisTraining: 255, kategori: 255, inout: 50, keterangan: 10000 })) {
    if (body[key] !== undefined && (typeof body[key] !== 'string' || body[key].length > max)) return `Field ${key} tidak valid (maksimal ${max} karakter).`;
  }
  if (body.inout !== undefined && !['', 'I', 'O', 'IN', 'OUT'].includes(body.inout)) return 'In/Out tidak valid.';
  if (body.dateTarget !== undefined && body.dateTarget !== null && body.dateTarget !== '') {
    if (typeof body.dateTarget !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(body.dateTarget) || !Number.isFinite(Date.parse(body.dateTarget)) || new Date(body.dateTarget).toISOString().slice(0,10) !== body.dateTarget) return 'Date Target tidak valid.';
  }
}
function editable(body) {
  const data = {};
  for (const key of ['nama', 'kontak', 'jenisTraining', 'keterangan', 'kategori', 'inout']) if (body[key] !== undefined) data[key] = body[key];
  if (data.inout === 'IN') data.inout = 'I';
  if (data.inout === 'OUT') data.inout = 'O';
  if (body.dateTarget !== undefined) data.dateTarget = body.dateTarget ? new Date(`${body.dateTarget}T00:00:00.000Z`) : null;
  return data;
}
async function createDailyActivity(req, res) {
  try {
    const error = validateBody(req.body); if (error) return bad(res, error);
    if (!req.body.nama?.trim() || !req.body.kontak?.trim()) return bad(res, 'Nama dan kontak wajib diisi.');
    const company = await prisma.tabPerusahaan.findUnique({ where: { noInduk: req.params.noInduk }, select: { company: true } });
    if (!company) return res.status(404).json({ message: 'Perusahaan tidak ditemukan.' });
    // Penulis diturunkan dari sesi, jangan menerima identitas pegawai dari body.
    const user = await prisma.user.findUnique({ where: { id: req.user.userId }, select: { pegawaiId: true, pegawai: { select: { nama: true } } } });
    if (!user?.pegawaiId) return bad(res, 'Akun belum terhubung ke pegawai.');
    const data = await prisma.dailyActivity.create({ data: {
      nama: '', kontak: '', jenisTraining: '', kategori: '', inout: '', keterangan: '',
      ...editable(req.body), perusahaanId: req.params.noInduk, pegawaiId: user.pegawaiId,
      followUp: user.pegawai.nama, tanggal: todayWib(), perusahaan: company.company || '',
    }, include });
    return res.status(201).json({ data, message: 'Daily activity berhasil ditambahkan.' });
  } catch (error) { console.error('[daily:create]', error); return res.status(500).json({ message: 'Gagal menambahkan daily activity.' }); }
}
async function updateDailyActivity(req, res) {
  try {
    const error = validateBody(req.body); if (error) return bad(res, error);
    if (!await findDaily(req, res)) return;
    const data = await prisma.dailyActivity.update({ where: { id: req.params.id }, data: editable(req.body), include });
    return res.json({ data, message: 'Daily activity berhasil diperbarui.' });
  } catch (error) { console.error('[daily:update]', error); return res.status(500).json({ message: 'Gagal memperbarui daily activity.' }); }
}
async function deleteDailyActivity(req, res) {
  try {
    if (!await findDaily(req, res)) return;
    await prisma.dailyActivity.delete({ where: { id: req.params.id } });
    return res.json({ message: 'Daily activity berhasil dihapus.' });
  } catch (error) { console.error('[daily:delete]', error); return res.status(500).json({ message: 'Gagal menghapus daily activity.' }); }
}
module.exports = { getDailyActivityList, getOneDailyActivity, createDailyActivity, updateDailyActivity, deleteDailyActivity };
