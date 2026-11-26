# Benefita Backend — panduan untuk agen

Express (CommonJS) + Prisma + PostgreSQL. Baileys dipakai untuk WhatsApp.
Frontend terpisah di `../Benefita-Frontend`.

```bash
npm run dev                       # nodemon, port 5500, semua rute di /api
npx prisma migrate deploy         # terapkan migrasi
npx prisma generate               # setelah schema berubah
node prisma/seed-permission.js    # isi matriks hak akses, idempoten
node scripts/cek-permission.js    # uji middleware authorize(), 6 kasus
```

`npm test` belum ada. Pengecekan dilakukan dengan menjalankan skrip di
`scripts/` dan dengan memasang router pada express sementara (lihat
**Cara menguji**).

---

## Struktur

```
src/index.js              app + app.use("/api", router), listen 5500
src/routes/index.js       mendaftarkan seluruh router
src/routes/*.routes.js    rute + middleware
src/controllers/index.js  menyebar seluruh controller jadi satu objek
src/controllers/*.js      logika
src/middlewares/          auth, permission, upload, ratelimit, whatsapp
prisma/schema.prisma      model
prisma/migrations/        SQL ditulis tangan, bukan hasil `migrate dev`
```

Menambah controller atau router berarti mendaftarkannya di kedua
`index.js`. Rute selalu dipasang di bawah prefix `/api`.

Prefix yang terdaftar: `user`, `training`, `database`, `input`, `pegawai`,
`cuti`, `berita`, `permintaan-surat`, `dashboard`, `accounting`, `public`,
`konfirmasi`, `lsp`, `jurnal`, `permission`, `role`.

---

## Autentikasi dan hak akses

Tiga lapis, jangan dicampur.

**`authMiddleware`** — memverifikasi JWT, mengisi `req.user` dari isi token
(`userId`, `role`) lalu menambahkan `pegawaiId` dari database. Semua rute
non-publik memakainya.

**`authorize(modul, aksi)`** di `middlewares/permission.middleware.js` —
penegak izin sesungguhnya, dibaca dari tabel `permission`. Dipasang
**setelah** `authMiddleware`:

```js
router.delete(
  "/tuk/:id",
  authMiddleware,
  authorize("training", "delete"),
  deleteTUK,
);
```

`aksi` salah satu dari `create`, `read`, `update`, `delete`. Modul yang
belum punya barisnya **ditolak**, bukan dibiarkan lolos. Cache di memori
60 detik, direset otomatis tiap matriks berubah.

**`authorizeRole(...roles)`** — pembanding role mentah. Hanya dipakai di
tempat yang sengaja berada di luar sistem izin; lihat invarian di bawah.

### Invarian keamanan

`PUT /api/permission` dan `GET /api/permission` dijaga
`authorizeRole("SUPER_ADMIN")`, **bukan** lewat tabel permission. Ini
disengaja: kalau izin untuk mengubah matriks ikut diatur di dalam matriks,
satu centang yang salah membuat sebuah role bisa menaikkan izinnya sendiri
sampai penuh, termasuk mencentang modul `pengaturan` untuk dirinya. Satu
titik harus berada di luar sistem yang ia atur. **Jangan memindahkannya ke
`authorize()`.**

Kelola role (`POST`/`PUT`/`DELETE /api/role`) justru sudah memakai
`authorize("pengaturan", ...)`, dan itu aman karena role baru dibuat
dengan **seluruh izinnya `false`** — ia tidak berkuasa sampai matriksnya
dicentang, dan pencentangan itu tetap SUPER_ADMIN saja.

### Cakupan saat ini

```
195 rute terdaftar
167 memakai authMiddleware
  7 memakai authorize()
  8 memakai authorizeRole()
```

Artinya sebagian besar rute terautentikasi **belum memeriksa role**: siapa
pun yang punya token bisa memanggilnya. Ini keadaan lama, bukan akibat
refaktur. `authorize()` dipasang bertahap mengikuti giliran halaman yang
dirapikan di frontend, bukan ke 195 rute sekaligus — pemasangan borongan
berisiko mengunci pengguna dari fitur yang mereka pakai tiap hari.

Modul yang dipakai matriks: `accounting`, `bdo`, `dashboard`, `database`,
`dokumen`, `input`, `karyawan`, `pengaturan`, `perusahaan`, `peserta`,
`training`.

Kolom `modul` bertipe TEXT, bukan enum, supaya granularitasnya bisa
dipertajam dari `training` ke `training.tuk` tanpa migrasi baru.

### Role

Dulu enum `RoleStatus`, sekarang tabel `role` (migrasi
`20261126120000_role_jadi_tabel`). `role.kode` dipakai sebagai nilai pada
`User.role`, `Permission.role`, dan di dalam JWT.

- `kode` dibakukan jadi huruf besar bergaris bawah dan **tidak bisa
  diubah** setelah dibuat; ia ada di JWT yang sudah beredar.
- Role `bawaan: true` tidak bisa dihapus.
- Hapus ditolak kalau masih ada pengguna memakainya.
- Role baru otomatis dibuatkan baris izin untuk semua modul, semuanya
  `false`.

---

## Konvensi

**Rute statis didaftarkan sebelum rute berparameter.** `/hotel/kota` harus
di atas `/hotel/:id`, kalau tidak `"kota"` tertangkap sebagai nilai `:id`.
Berlaku juga untuk `/judul-training/tipe`, `/jadwal-training/opsi`,
`/jadwal-training/next-no-jadwal`, `/trainer/list`, `/judul-training/list`.

**Kunci baris tidak selalu `id`.** Hotel dicari dengan `kodeHotel`, Jadwal
Training dengan `noJadwal`. Samakan kunci antar operasi pada satu entitas;
pernah ada kasus `update` memakai `kodeHotel` sementara `delete` memakai
`id`, dan itu tidak ketahuan karena rute delete-nya belum pernah
didaftarkan.

**Jangan percaya `updateOleh` dari body.** Controller menurunkannya
sendiri dari `req.user.userId` lalu mencari `pegawaiId`. Kiriman klien
diabaikan.

**Endpoint nilai distinct.** Saat frontend butuh daftar pilihan, sediakan
endpoint yang membaca nilai yang benar-benar ada di tabel, jangan biarkan
frontend memakukannya. Yang sudah ada: `/training/hotel/kota`,
`/training/judul-training/tipe`, `/training/jadwal-training/opsi`.
Pola ini lahir karena daftar yang dipaku di frontend ternyata tidak cocok
dengan isi database — misalnya status jadwal ditulis `TENTATIVE` padahal
yang tersimpan `TENTATIF`.

**Migrasi ditulis tangan.** Berkas SQL di
`prisma/migrations/<timestamp>_<nama>/migration.sql`, schema-qualified
(`"benefita"."nama_tabel"`), memakai `IF NOT EXISTS` di mana masuk akal.
Jangan memakai `prisma migrate dev` di repositori ini.

**Penanganan galat.** Balas 404 kalau baris tidak ditemukan, 409 untuk
bentrokan (`P2003`, duplikat, baris masih dipakai), 400 untuk body tidak
sah. Validasi seluruh isi sebelum menulis apa pun, supaya tidak ada
keadaan setengah tersimpan.

---

## Cara menguji

Port 5500 sering sudah dipakai proses lain, dan mematikannya butuh izin
pengguna. Cara yang lebih aman: pasang router pada express sementara di
port acak.

```js
require("dotenv").config({ quiet: true });
const express = require("express");
const jwt = require("jsonwebtoken");

const app = express();
app.use(express.json());
app.use("/api", require("./src/routes/index.js"));

const srv = app.listen(0, async () => {
  const port = srv.address().port;
  const token = jwt.sign(
    { userId: "uji", role: "SUPER_ADMIN" },
    process.env.JWT_SECRET,
    { expiresIn: "5m" },
  );
  const r = await fetch(`http://localhost:${port}/api/role`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  console.log(r.status, await r.json());
  srv.close();
  process.exit(0);
});
```

Dua hal yang mudah membuat tertipu:

- `dotenv` mencetak banner ke stdout. `$(node -e '...')` akan menangkapnya
  bersama nilai yang dicetak. Pakai `{ quiet: true }` atau ambil baris
  terakhir.
- Kalau port 5500 sudah dipakai, proses baru gagal mengikat dan yang
  menjawab tetap **kode lama**. Uji terlihat lolos padahal perubahanmu
  belum jalan. Jangan menguji perubahan rute lewat port 5500.

Setelah menguji dengan data: kembalikan perubahan yang dibuat, dan
laporkan angkanya. Contoh di `scripts/cek-permission.js`.

---

## Keadaan database pengembangan

`postgresql://localhost:5432/benefita_new`, schema `benefita`.

Beberapa tabel berisi data sungguhan, beberapa kosong. Ini menentukan
apakah sesuatu bisa diuji dengan mata:

```
TabPerusahaan     26.378      JadwalTraining  6.474
judul_training       110      User                57
role                   7      permission          77
tuk, asesor, hotel     0  ← halaman terkait tidak pernah menampilkan apa pun
```

Tabel yang kosong itulah sebabnya beberapa kerusakan lama tidak pernah
ketahuan, misalnya paginasi Hotel yang dipaku ke satu halaman.

---

## Keadaan terkini dan hal yang masih terbuka

Lihat [CATATAN-DEBUG.md](./CATATAN-DEBUG.md): database mana yang dipakai
dan bagaimana dibangun, akun untuk masuk, serta daftar hal yang belum
selesai berikut bukti yang sudah dikumpulkan. **Baca itu sebelum mulai
men-debug.**

## Yang menyusul

Frontend akan membuat halaman pengaturan hak akses. Backendnya sudah siap:

```
GET  /api/permission/me       izin milik pengguna yang login, semua role
GET  /api/permission          matriks penuh, SUPER_ADMIN
PUT  /api/permission          simpan centang, SUPER_ADMIN
GET  /api/role                daftar role + jumlah penggunanya, semua yang login
POST/PUT/DELETE /api/role     authorize("pengaturan", ...)
```

Pemasangan `authorize()` ke rute lain dilanjutkan per modul, mengikuti
giliran halaman di frontend.
