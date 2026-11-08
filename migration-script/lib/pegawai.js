/**
 * Resolver kode/nama user lama (tabuser.UserId, mis. "NANANG", "ZIRAH") ->
 * Pegawai.id di Postgres.
 *
 * Dulu script migrasi nge-hardcode cuid Pegawai dari DB lama. Di DB baru cuid
 * di-generate ulang, jadi id harus dicari lewat nama. Jalanin SETELAH migrate.js
 * (tabuser -> Pegawai/User).
 */
const { readTable } = require("./mysql-dump");

const DEFAULT_PEGAWAI_NAMA = "Nanang Santoso";

async function buildPegawaiResolver(prisma) {
  const pegawai = await prisma.pegawai.findMany({
    select: { id: true, nama: true },
  });
  const idByNama = new Map(pegawai.map((p) => [p.nama, p.id]));

  const map = new Map(); // KEY (upper, trim) -> pegawaiId
  const firstWordOwners = new Map(); // kata pertama nama -> Set<pegawaiId>
  const add = (key, id) => {
    const k = (key ?? "").toString().trim().toUpperCase();
    if (k && !map.has(k)) map.set(k, id);
  };

  for (const u of readTable("tabuser")) {
    const id = idByNama.get(u.UserName || "Unknown");
    if (!id) continue;
    add(u.UserId, id);
    add(u.UserName, id);
    const first = (u.UserName || "").trim().split(/\s+/)[0].toUpperCase();
    if (first) {
      if (!firstWordOwners.has(first)) firstWordOwners.set(first, new Set());
      firstWordOwners.get(first).add(id);
    }
  }
  // Kata pertama nama dipakai sebagai kunci cadangan hanya kalau gak ambigu
  for (const [first, owners] of firstWordOwners) {
    if (owners.size === 1) add(first, [...owners][0]);
  }

  const defaultId = idByNama.get(DEFAULT_PEGAWAI_NAMA);
  if (!defaultId) {
    throw new Error(
      `Pegawai default "${DEFAULT_PEGAWAI_NAMA}" tidak ada. Jalankan migrate.js (tabuser) dulu.`,
    );
  }

  return {
    defaultId,
    /** id pegawai untuk kode/nama, atau null kalau gak ketemu */
    resolve: (key) => map.get((key ?? "").toString().trim().toUpperCase()) ?? null,
  };
}

module.exports = { buildPegawaiResolver, DEFAULT_PEGAWAI_NAMA };
