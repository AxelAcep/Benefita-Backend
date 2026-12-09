// Daftar invoice/kwitansi pelatihan dan rekap pengiriman + bupot pajak.
// Satu baris = satu PesertaTraining yang sudah punya noInvoice.
const { PrismaClient } = require("@prisma/client");
const prisma = new PrismaClient();

const harga = prisma.pesertaTraining.fields.hargaTotal;

// Lunas = bayar > 0 dan bayar >= hargaTotal (hargaTotal kosong dianggap 0).
const LUNAS = { bayar: { gt: 0 }, OR: [{ hargaTotal: null }, { bayar: { gte: harga } }] };
// Ditulis eksplisit, bukan NOT(LUNAS): NOT pada kolom NULL membuang baris bayar kosong.
const BELUM = { OR: [{ bayar: null }, { bayar: { lte: 0 } }, { hargaTotal: { not: null }, bayar: { lt: harga } }] };

function listParams(q) {
  const page = Math.max(1, parseInt(q.page) || 1);
  const limit = Math.min(1000, Math.max(1, parseInt(q.limit) || 200));
  const where = { AND: [{ noInvoice: { not: null } }, { noInvoice: { not: "" } }] };

  const search = String(q.search || "").trim();
  if (search) {
    const c = { contains: search, mode: "insensitive" };
    where.AND.push({ OR: [
      { nama: c }, { namaPerusahaan: c }, { instansi: c }, { perusahaan: { company: c } },
      { noInvoice: c }, { noKwitansi: c }, { jadwalTraining: { kodePelatihan: c } },
    ] });
  }

  // tanggalInvoice bertipe DATE dan berisi tanggal kalender WIB, jadi batas bulan cukup UTC 00:00.
  const m = /^(\d{4})-(\d{2})$/.exec(String(q.bulan || ""));
  if (m && +m[2] >= 1 && +m[2] <= 12) {
    where.AND.push({ tanggalInvoice: { gte: new Date(Date.UTC(+m[1], +m[2] - 1, 1)), lt: new Date(Date.UTC(+m[1], +m[2], 1)) } });
  }

  if (q.statusBayar === "lunas") where.AND.push(LUNAS);
  else if (q.statusBayar === "belum") where.AND.push(BELUM);

  return { page, limit, where };
}

const include = (extra) => ({
  perusahaan: { select: { company: true } },
  jadwalTraining: { select: { kodePelatihan: true, tglMulai: true, tglSelesai: true } },
  ...extra,
});

function toRow(p) {
  const hargaTotal = p.hargaTotal || 0;
  const bayar = p.bayar || 0;
  return {
    id: p.id,
    noJadwal: p.noJadwal,
    noKwitansi: p.noKwitansi || null,
    noInvoice: p.noInvoice,
    tanggalInvoice: p.tanggalInvoice,
    nama: p.nama,
    instansi: p.perusahaan?.company || p.namaPerusahaan || p.instansi || null,
    kodePelatihan: p.jadwalTraining?.kodePelatihan || null,
    tglMulai: p.jadwalTraining?.tglMulai || p.tglMulai || null,
    tglSelesai: p.jadwalTraining?.tglSelesai || null,
    harga: hargaTotal,
    bayar,
    acc: p.accExecutive || null,
    status: bayar > 0 && bayar >= hargaTotal ? "Lunas" : "B. Bayar",
  };
}

async function listInvoice(q, extraInclude, mapRow) {
  const { page, limit, where } = listParams(q);
  const [total, rows] = await Promise.all([
    prisma.pesertaTraining.count({ where }),
    prisma.pesertaTraining.findMany({
      where,
      include: include(extraInclude),
      orderBy: [{ tanggalInvoice: { sort: "desc", nulls: "last" } }, { noInvoice: "desc" }, { id: "desc" }],
      skip: (page - 1) * limit,
      take: limit,
    }),
  ]);
  return { data: rows.map(mapRow), meta: { total, page, limit, totalPages: Math.max(1, Math.ceil(total / limit)) } };
}

const getInvoicePelatihan = async (req, res) => {
  try {
    res.json(await listInvoice(req.query, {}, toRow));
  } catch (error) {
    console.error("[getInvoicePelatihan]", error);
    res.status(500).json({ message: "Gagal mengambil daftar invoice." });
  }
};

const PENGIRIMAN_TEKS = ["berkas", "ditujukan", "penerima", "namaPerusahaan", "alamat", "noTelp", "dokumen", "kurir", "noResi", "catatan"];
const PENGIRIMAN_TGL = ["tanggalKirim", "tanggalBupot"];

const tgl = (d) => (d ? d.toISOString().slice(0, 10) : null);
function pengirimanOut(x) {
  if (!x) return null;
  const out = { id: x.id, bupot: x.bupot, diubahOlehId: x.diubahOlehId, updatedAt: x.updatedAt };
  for (const k of PENGIRIMAN_TEKS) out[k] = x[k];
  for (const k of PENGIRIMAN_TGL) out[k] = tgl(x[k]);
  return out;
}

const getRekapPengiriman = async (req, res) => {
  try {
    res.json(await listInvoice(req.query, { pengirimanDokumen: true }, (p) => ({
      ...toRow(p),
      pengiriman: pengirimanOut(p.pengirimanDokumen),
    })));
  } catch (error) {
    console.error("[getRekapPengiriman]", error);
    res.status(500).json({ message: "Gagal mengambil rekap pengiriman." });
  }
};

const pesertaId = (req) => {
  const id = Number(req.params.pesertaId);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
};

const getPengiriman = async (req, res) => {
  try {
    const id = pesertaId(req);
    if (!id) return res.status(400).json({ message: "ID peserta tidak valid." });
    const p = await prisma.pesertaTraining.findUnique({ where: { id }, include: include({ pengirimanDokumen: true }) });
    if (!p) return res.status(404).json({ message: "Peserta tidak ditemukan." });
    res.json({ data: { ...toRow(p), pengiriman: pengirimanOut(p.pengirimanDokumen) } });
  } catch (error) {
    console.error("[getPengiriman]", error);
    res.status(500).json({ message: "Gagal mengambil data pengiriman." });
  }
};

function parsePengiriman(body) {
  const data = {};
  for (const k of PENGIRIMAN_TEKS) {
    const v = body[k];
    if (v === undefined) continue;
    if (v !== null && typeof v !== "string") return `${k} harus berupa teks.`;
    const s = v === null ? "" : v.trim();
    if (s.length > 500) return `${k} maksimal 500 karakter.`;
    data[k] = s || null;
  }
  for (const k of PENGIRIMAN_TGL) {
    const v = body[k];
    if (v === undefined) continue;
    if (v === null || v === "") { data[k] = null; continue; }
    const d = typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? new Date(`${v}T00:00:00Z`) : null;
    if (!d || isNaN(d) || tgl(d) !== v) return `${k} harus berformat yyyy-mm-dd.`;
    data[k] = d;
  }
  if (body.bupot !== undefined) {
    if (typeof body.bupot !== "boolean") return "bupot harus boolean.";
    data.bupot = body.bupot;
  }
  return data;
}

const upsertPengiriman = async (req, res) => {
  try {
    const id = pesertaId(req);
    if (!id) return res.status(400).json({ message: "ID peserta tidak valid." });
    const data = parsePengiriman(req.body || {});
    if (typeof data === "string") return res.status(400).json({ message: data });
    const ada = await prisma.pesertaTraining.findUnique({ where: { id }, select: { id: true } });
    if (!ada) return res.status(404).json({ message: "Peserta tidak ditemukan." });
    data.diubahOlehId = req.user?.userId || null;
    const x = await prisma.pengirimanDokumen.upsert({
      where: { pesertaTrainingId: id },
      create: { pesertaTrainingId: id, ...data },
      update: data,
    });
    res.json({ message: "Data pengiriman tersimpan.", data: pengirimanOut(x) });
  } catch (error) {
    console.error("[upsertPengiriman]", error);
    res.status(500).json({ message: "Gagal menyimpan data pengiriman." });
  }
};

module.exports = { getInvoicePelatihan, getRekapPengiriman, getPengiriman, upsertPengiriman };
