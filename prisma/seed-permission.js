/**
 * Seed matriks hak akses.
 *
 * Tujuannya SATU: menyalin perilaku yang berlaku hari ini ke dalam tabel,
 * supaya begitu middleware authorize() dipasang tidak ada satu pun user
 * yang mendadak kehilangan akses. Pengetatan dilakukan belakangan lewat
 * halaman ceklis, bukan di sini.
 *
 * Perilaku hari ini (src/middleware.ts di frontend):
 *   - /keuangan dan /accounting  -> SUPER_ADMIN, ADMIN, FINANCE
 *   - selain itu                 -> semua role yang sudah login
 *
 * Idempoten: aman dijalankan berkali-kali.
 *
 * Jalankan: node prisma/seed-permission.js
 */
const { PrismaClient } = require("@prisma/client");

const prisma = new PrismaClient();

// Granularitas level kelompok, mengikuti folder di src/app pada frontend.
// Kolom `modul` bertipe TEXT, jadi memperhalus jadi "training.tuk" nanti
// cukup menambah baris, tidak perlu migrasi.
const MODUL = [
  "dashboard",
  "accounting",
  "bdo",
  "database",
  "dokumen",
  "input",
  "karyawan",
  "perusahaan",
  "peserta",
  "training",
  "pengaturan",
];

// Modul yang hari ini memang sudah dibatasi.
const MODUL_TERBATAS = {
  accounting: ["SUPER_ADMIN", "ADMIN", "FINANCE"],
  // Halaman pengaturan hak akses itu sendiri: hanya SUPER_ADMIN.
  // Kalau role lain bisa mengubah matriks, dia bisa menaikkan izinnya
  // sendiri, jadi ini tidak boleh dilonggarkan lewat ceklis.
  pengaturan: ["SUPER_ADMIN"],
};

/**
 * Modul yang semua role boleh BACA, apa pun batasan lainnya. Menulis tetap
 * mengikuti aturan modul itu sendiri.
 */
const BACA_UNTUK_SEMUA = ["training", "input"];

function izinUntuk(role, modul) {
  const dibatasi = MODUL_TERBATAS[modul];
  const boleh = dibatasi ? dibatasi.includes(role) : true;

  return {
    create: boleh,
    read: boleh || BACA_UNTUK_SEMUA.includes(modul),
    update: boleh,
    delete: boleh,
  };
}

async function main() {
  // Role dibaca dari tabel, bukan dari enum: role baru yang dibuat lewat
  // halaman pengaturan ikut terisi tanpa mengubah berkas ini.
  const ROLES = (
    await prisma.role.findMany({ select: { kode: true }, orderBy: { kode: "asc" } })
  ).map((r) => r.kode);

  if (ROLES.length === 0) {
    throw new Error(
      "Tabel role masih kosong. Jalankan migrasi 20261126120000_role_jadi_tabel dulu.",
    );
  }

  let dibuat = 0;
  let dilewati = 0;
  let dibaca = 0;

  for (const role of ROLES) {
    for (const modul of MODUL) {
      const sudahAda = await prisma.permission.findUnique({
        where: { role_modul: { role, modul } },
      });

      if (sudahAda) {
        // Baris yang sudah ada tidak ditimpa, kecuali satu hal: modul yang
        // semua role boleh baca dipastikan read-nya menyala.
        if (BACA_UNTUK_SEMUA.includes(modul) && !sudahAda.read) {
          await prisma.permission.update({
            where: { role_modul: { role, modul } },
            data: { read: true },
          });
          dibaca++;
        } else {
          dilewati++;
        }
        continue;
      }

      await prisma.permission.create({
        data: { role, modul, ...izinUntuk(role, modul) },
      });
      dibuat++;
    }
  }

  console.log(
    `Seed hak akses selesai: ${dibuat} dibuat, ${dibaca} dinyalakan read, ${dilewati} dilewati.`,
  );
  console.log(`${ROLES.length} role x ${MODUL.length} modul.`);
  console.log(`Baca untuk semua role: ${BACA_UNTUK_SEMUA.join(", ")}.`);
}

main()
  .catch((err) => {
    console.error("Seed hak akses gagal:", err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
