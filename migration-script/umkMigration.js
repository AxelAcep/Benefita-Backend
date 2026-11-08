const mysql = require("./lib/mysql-dump");
const { PrismaClient } = require("@prisma/client");

const prisma = new PrismaClient();

const mysqlConfig = {
  host: "127.0.0.1",
  port: 3306,
  user: "root",
  password: "",
  database: "benefita",
};

// Default pegawai (Nanang Santoso) + mapping nama/kode → id, diisi di main()
// lewat buildPegawaiResolver (cuid DB lama gak berlaku di DB baru).
const { buildPegawaiResolver } = require("./lib/pegawai");
let DEFAULT_PEGAWAI_ID = null;
let resolver = null;

// ─── Helper ──────────────────────────────────────────────────
function safeDate(val) {
  if (!val) return null;
  const d = new Date(val);
  if (isNaN(d)) return null;
  if (d.getFullYear() < 1900 || d.getFullYear() > 2100) return null;
  return d;
}

function safeInt(val) {
  if (val == null) return null;
  const n = parseInt(val);
  return isNaN(n) ? null : n;
}

function safeString(val) {
  if (val == null || val === "") return null;
  return String(val);
}

function mapPegawai(nama) {
  if (!nama) return null;
  return resolver.resolve(nama);
}

// ─── Main Migration ───────────────────────────────────────────
async function main() {
  const conn = await mysql.createConnection(mysqlConfig);

  resolver = await buildPegawaiResolver(prisma);
  DEFAULT_PEGAWAI_ID = resolver.defaultId;

  console.log("🧹 Truncating umk...");
  await prisma.umk.deleteMany({});
  console.log("✅ Truncate done.");

  console.log("📥 Fetching data from MySQL tab_umk...");
  const [rows] = await conn.execute("SELECT * FROM tab_umk");
  console.log(`📊 Found ${rows.length} rows.`);

  let successCount = 0;
  let errorCount = 0;
  const migratedIds = [];

  for (const row of rows) {
    try {
      const noUmk = safeString(row.No_umk);
      if (!noUmk) {
        console.warn(`⚠️ Skipped row with empty No_umk`);
        errorCount++;
        continue;
      }

      // Mapping PIC
      const picNama = safeString(row.PIC_umk);
      const picId = mapPegawai(picNama);

      // Mapping inputter
      const inputterNama = safeString(row.inputter) || safeString(row.imputter);
      const inputterId = mapPegawai(inputterNama) || DEFAULT_PEGAWAI_ID;

      // ─── PERBAIKAN: ambil tglInput dari MySQL ────────────────
      const tglInput = safeDate(row.TglInput_umk) || new Date();

      const data = {
        noUmk,
        tglInput, // <--- ini yang diambil dari MySQL, bukan now()
        jumlahUmk: safeInt(row.Jumlah_umk) ?? 0,
        picId,
        tujuanUmk: safeString(row.Tujuan_umk) || "",
        tglPenyerahanUang: safeString(row.TglPeyerahanUang_umk),
        realisasiUmk: safeInt(row.Realisasi_umk) ?? 0,
        tglPutmKmk: safeString(row.TglPutm_kmk),
        sisaUangUmk: safeInt(row.SisaUang_umk) ?? 0,
        ketUmk: safeString(row.Ket_umk),
        periodeUmk: safeString(row.Periode_umk) || "",
        inputterId,
      };

      await prisma.umk.create({
        data,
      });

      migratedIds.push(noUmk);
      successCount++;
      console.log(
        `✅ ${noUmk} | tglInput: ${row.TglInput_umk || "NULL"} | PIC: ${picNama || "(null)"} → ${picId || "(null)"}`,
      );
    } catch (err) {
      console.error(`❌ Failed for row:`, err.message);
      errorCount++;
    }
  }

  await conn.end();

  console.log(`\n🎉 Migration done!`);
  console.log(`✅ Success: ${successCount}`);
  console.log(`❌ Errors: ${errorCount}`);
  console.log(`📦 Total migrated: ${migratedIds.length}`);

  if (errorCount > 0) {
    console.log(`\n⚠️  Ada ${errorCount} error. Cek log di atas.`);
  }
}

main()
  .catch((err) => {
    console.error("❌ Fatal error:", err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
