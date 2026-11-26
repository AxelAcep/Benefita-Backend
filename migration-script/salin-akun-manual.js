/**
 * Salin akun yang hanya ada di postgres `benefita` (dibuat manual, tidak
 * pernah ada di dump MySQL) ke database hasil migrasi.
 *
 * Password ter-hash ikut disalin apa adanya, jadi kredensial lama tetap
 * berlaku. statusAktif pegawai ikut dipertahankan.
 *
 * Akun yang nomor teleponnya sudah dipakai di tujuan dilewati: itu orang
 * yang sama yang sudah termigrasi dari MySQL.
 */
const { PrismaClient } = require("@prisma/client");

const asal = new PrismaClient({ datasources: { db: { url: process.env.URL_ASAL } } });
const tujuan = new PrismaClient({ datasources: { db: { url: process.env.URL_TUJUAN } } });

async function main() {
  // Dibaca dengan SQL mentah: database asal masih memakai enum RoleStatus,
  // sementara client Prisma sekarang mengharapkan String, sehingga
  // asal.user.findMany() menolak nilainya.
  const sumber = await asal.$queryRawUnsafe(`
    SELECT u.email, u."emailGmail", u.phone, u.password, u.role::text AS role,
           u."lastOnlineAt", u."lastIpAddress",
           row_to_json(p) AS pegawai
    FROM benefita."User" u
    JOIN benefita."Pegawai" p ON p.id = u."pegawaiId"
  `);
  const emailAda = new Set((await tujuan.user.findMany({ select: { email: true } })).map((u) => u.email));
  const teleponAda = new Set((await tujuan.user.findMany({ select: { phone: true } })).map((u) => u.phone));
  const roleAda = new Set((await tujuan.role.findMany({ select: { kode: true } })).map((r) => r.kode));

  let disalin = 0, dilewati = 0;

  for (const u of sumber) {
    if (emailAda.has(u.email)) { dilewati++; continue; }
    if (teleponAda.has(u.phone)) {
      console.log(`  lewati  ${u.email} — nomor ${u.phone} sudah dipakai`);
      dilewati++; continue;
    }
    if (!roleAda.has(u.role)) {
      console.log(`  lewati  ${u.email} — role ${u.role} tidak ada di tujuan`);
      dilewati++; continue;
    }

    const p = u.pegawai;
    // id pegawai TIDAK dibawa: biarkan tujuan membuat cuid baru, supaya
    // tidak bertabrakan dengan baris hasil migrasi. Tanggal dari
    // row_to_json datang sebagai string, jadi dikembalikan ke Date.
    const { id: _buang, ...isiPegawai } = p;
    for (const k of ["statusDate", "tanggalMasuk"]) {
      if (isiPegawai[k]) isiPegawai[k] = new Date(isiPegawai[k]);
    }

    const baru = await tujuan.pegawai.create({ data: isiPegawai });
    await tujuan.user.create({
      data: {
        pegawaiId: baru.id,
        email: u.email,
        emailGmail: u.emailGmail,
        phone: u.phone,
        password: u.password,
        role: u.role,
        lastOnlineAt: u.lastOnlineAt ? new Date(u.lastOnlineAt) : null,
        lastIpAddress: u.lastIpAddress,
      },
    });

    console.log(`  salin   ${u.email.padEnd(32)} ${(p.nama || "").replace(/\n/g, " ").padEnd(22)} ${u.role.padEnd(16)} aktif=${p.statusAktif}`);
    emailAda.add(u.email); teleponAda.add(u.phone);
    disalin++;
  }

  console.log(`\nSelesai. ${disalin} disalin, ${dilewati} dilewati.`);
}

main()
  .catch((e) => { console.error("Gagal:", e.message); process.exit(1); })
  .finally(async () => { await asal.$disconnect(); await tujuan.$disconnect(); });
