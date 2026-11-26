/**
 * Pengecekan mandiri untuk middleware authorize().
 *
 * Tidak butuh server utama menyala — dia menyalakan express kecil sendiri
 * di port acak, lalu memanggil rute uji dengan token tiap role.
 *
 * Jalankan: node scripts/cek-permission.js
 * Keluar dengan kode 0 kalau semua lolos, 1 kalau ada yang gagal.
 */
require("dotenv").config({ quiet: true });

const assert = require("node:assert");
const express = require("express");
const jwt = require("jsonwebtoken");

const { authMiddleware } = require("../src/middlewares/auth.middleware");
const { authorize } = require("../src/middlewares/permission.middleware");
const { PrismaClient } = require("@prisma/client");

const prisma = new PrismaClient();

const token = (role) =>
  jwt.sign({ userId: "cek-permission", role }, process.env.JWT_SECRET, {
    expiresIn: "5m",
  });

async function main() {
  const app = express();
  app.get(
    "/uji",
    authMiddleware,
    authorize("accounting", "delete"),
    (_req, res) => res.json({ ok: true }),
  );
  // Modul yang tidak ada barisnya sama sekali harus ditolak, bukan dibiarkan lolos.
  app.get(
    "/uji-modul-asing",
    authMiddleware,
    authorize("modul-yang-tidak-ada", "read"),
    (_req, res) => res.json({ ok: true }),
  );

  const server = app.listen(0);
  const port = server.address().port;
  const panggil = (path, role) =>
    fetch(`http://localhost:${port}${path}`, {
      headers: role ? { Authorization: `Bearer ${token(role)}` } : {},
    }).then((r) => r.status);

  const kasus = [
    ["accounting.delete oleh SUPER_ADMIN", "/uji", "SUPER_ADMIN", 200],
    ["accounting.delete oleh FINANCE", "/uji", "FINANCE", 200],
    ["accounting.delete oleh MARKETING_STAFF", "/uji", "MARKETING_STAFF", 403],
    ["accounting.delete oleh TEKNIS", "/uji", "TEKNIS", 403],
    ["tanpa token", "/uji", null, 401],
    ["modul tanpa baris ditolak", "/uji-modul-asing", "SUPER_ADMIN", 403],
  ];

  let gagal = 0;
  for (const [nama, path, role, harap] of kasus) {
    const dapat = await panggil(path, role);
    try {
      assert.strictEqual(dapat, harap);
      console.log(`  OK   ${nama} -> ${dapat}`);
    } catch {
      console.error(`  GAGAL ${nama} -> dapat ${dapat}, harap ${harap}`);
      gagal++;
    }
  }

  server.close();
  await prisma.$disconnect();

  if (gagal > 0) {
    console.error(`\n${gagal} kasus gagal.`);
    process.exit(1);
  }
  console.log(`\nSemua ${kasus.length} kasus lolos.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
