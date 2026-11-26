/**
 * One-off: bikin akun login (Pegawai + User) buat Axel.
 * Jalanin manual: node migration-script/create-login-axel.js
 */
const { PrismaClient } = require("@prisma/client");
const bcrypt = require("bcrypt");
const prisma = new PrismaClient();

async function main() {
  const hashed = await bcrypt.hash("axel123", 12);

  const pegawai = await prisma.pegawai.create({
    data: {
      nama: "Axel Sebayang",
      statusAktif: true,
    },
  });

  const user = await prisma.user.create({
    data: {
      pegawaiId: pegawai.id,
      phone: "081398125030",
      email: "axelsebayang456@gmail.com",
      password: hashed,
      role: "SUPER_ADMIN",
    },
  });

  console.log("✅ Pegawai:", pegawai.id, pegawai.nama);
  console.log("✅ User:", user.id, user.email, user.phone, user.role);
  console.log("\nLogin dengan email: axelsebayang456@gmail.com, password: axel123");
}

main()
  .catch((e) => {
    console.error("❌ Error:", e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
