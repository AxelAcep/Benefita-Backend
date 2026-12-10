// Satu PrismaClient untuk seluruh backend. Tiap `new PrismaClient()` membuat
// query engine + pool koneksi sendiri; dulu tiap controller membuat miliknya
// (33 client), sehingga di cPanel jumlah thread/proses mentok batas 90.
// Node meng-cache modul ini, jadi semua require() mendapat instance yang sama.
const { PrismaClient } = require("@prisma/client");

module.exports = new PrismaClient();
