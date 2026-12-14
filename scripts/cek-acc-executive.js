/**
 * Cek aturan kunci kolom Acc. Executive pada PesertaTraining.
 * Jalankan: node scripts/cek-acc-executive.js
 */
const assert = require("assert");
const { tolakUbahAccExecutive } = require("../src/controllers/input.controller");

const t = (role, kirim, tersimpan) => tolakUbahAccExecutive({ role, kirim, tersimpan });

// Sales lain mencoba mengambil peserta: ditolak.
assert.strictEqual(t("MARKETING", "BB", "AA"), true);
// Mengisi kolom yang masih kosong pun bukan hak non-admin.
assert.strictEqual(t("MARKETING", "BB", null), true);
// Mengosongkan milik orang lain: ditolak.
assert.strictEqual(t("MARKETING", "", "AA"), true);
// Mengirim nilai yang sama (form mengirim seluruh field): lolos.
assert.strictEqual(t("MARKETING", "AA", "AA"), false);
assert.strictEqual(t("MARKETING", " AA ", "AA"), false);
assert.strictEqual(t("MARKETING", "", null), false);
// Tidak mengirim kolomnya sama sekali: lolos.
assert.strictEqual(t("MARKETING", undefined, "AA"), false);
// Admin dan Super Admin boleh mengganti.
assert.strictEqual(t("ADMIN", "BB", "AA"), false);
assert.strictEqual(t("SUPER_ADMIN", "BB", "AA"), false);
// Role kosong atau tidak dikenal: ditolak.
assert.strictEqual(t(undefined, "BB", "AA"), true);
assert.strictEqual(t("FINANCE", "BB", "AA"), true);

console.log("OK: aturan kunci Acc. Executive sesuai.");
