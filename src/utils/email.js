/**
 * Bentuk baku email: tanpa spasi di ujung, huruf kecil.
 *
 * Kolom User.email unik, tapi Postgres membandingkannya persis. Tanpa
 * normalisasi, "eni@benefita.com" dan "eni@benefita.com " tercatat sebagai
 * dua akun berbeda. Itu yang terjadi pada akun Eni: login dengan email
 * tanpa spasi selalu jatuh ke akun duplikat yang kosong, dan OTP dikirim ke
 * nomor akun itu, sehingga tidak pernah sampai (BUG-011, BUG-012).
 *
 * Dipasang di setiap titik email masuk — tulis maupun cari — supaya dua
 * bentuk itu tidak bisa bertemu lagi.
 */
const normalEmail = (v) => (typeof v === "string" ? v.trim().toLowerCase() : v);

module.exports = { normalEmail };
