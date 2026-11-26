> Pembaruan 27 November 2026: sebagian status/angka di bawah sudah berubah. Baca [handoff terbaru](../HANDOFF-CLAUDE-2026-11-27.md), terutama migrasi daily yang sudah terisi164251 dan5255 relasi pegawai yang masih terbuka.

# Catatan debugging — 26 November 2026

Keadaan setelah migrasi data produksi dan pemasangan hak akses. Dibaca
bersama [AGENTS.md](./AGENTS.md), yang memuat kontrak arsitekturnya.

---

## Database

Yang dipakai sekarang:

```
DATABASE_URL="postgresql://postgres:1@localhost:5432/production?schema=benefita"
```

Database lain di mesin ini, jangan tertukar:

| Database | Isi | Status |
|---|---|---|
| `production` | hasil migrasi 26 Nov + akun salinan | **yang dipakai** |
| `benefita_new` | migrasi lama (dump 1 Okt) | arsip |
| `benefita` | database paling tua, 1.243 perusahaan | arsip, sumber akun manual |

Nama `production` menyesatkan: ini database **lokal**, bukan server
sungguhan. Jangan menganggapnya produksi.

### Isinya

```
user              70      tabPerusahaan   27.394
pegawai           77      pesertaTraining 22.979
  aktif           29      proper          32.231
role               7      jadwalTraining   6.536
permission        77      umk              4.444
judulTraining    110      tableNeraca      4.247
trainer          124      liniBisnis          33
dailyActivity      0  ← kosong, lihat bagian "Yang belum dikerjakan"
```

### Cara database ini dibangun

1. `createdb production` (saat itu bernama `benefita_fresh`), `CREATE SCHEMA benefita`
2. `npx prisma migrate deploy`
3. `node prisma/seed-permission.js` — 7 role x 11 modul
4. Pipeline utama dari dump **26 November**:

```bash
DATABASE_URL=... \
MYSQL_DUMP=/path/ke/old_production.sql \
PROPER_TAHUN="13 14 15 16 17 18 19 21 22 23" \
bash migration-script/run-all.sh
```

5. `proper24` dan `proper25` dari dump **1 Oktober**, dijalankan sebagai
   skrip langsung — tabelnya sudah tidak ada di dump November:

```bash
DATABASE_URL=... MYSQL_DUMP=/path/ke/otkhneyd_benefita_fixed.sql \
node migration-script/proper/proper24.js
```

6. `node migration-script/salin-akun-manual.js` dengan `URL_ASAL` ke
   `benefita` dan `URL_TUJUAN` ke `production` — menyalin 13 akun yang
   dibuat manual dan tidak pernah ada di dump MySQL.
7. `node migration-script/create-login-axel.js`

### Jebakan: `PROPER_TAHUN` tidak membatasi tahap lain

`run-all.sh` menjalankan **seluruh** tahap sebelum loop proper.
`PROPER_TAHUN` hanya mengatur loop itu. Menjalankan `run-all.sh` lagi
untuk mengulang satu tahap akan menjalankan ulang `migrate.js` dan
kawan-kawan di atas database yang sudah terisi — dan `migrate.js` tidak
aman dijalankan dua kali, seperti tertulis di kepala berkasnya.

Kalau perlu mengulang satu tahap, panggil skripnya langsung:
`node migration-script/proper/proper24.js`.

---

## Login

Pola sandi untuk akun hasil migrasi: `<namadepan>123`, huruf kecil tanpa
spasi. Dibuat `prisma/seed-permission.js`? Bukan — oleh
`migration-script/passwordChange.js`.

Tiga belas akun yang disalin dari `benefita` memakai sandi lamanya:
hash-nya ikut disalin apa adanya.

SUPER_ADMIN yang tersedia:

```
axelsebayang456@gmail.com   axel123        081398125030
nanang@benefita.com         nanang123
habibiemusy@benefita.com    habibie123
mulyadia@benefita.com       mulyadi123
syukraini@benefita.com      syukraini123
```

Hanya SUPER_ADMIN yang bisa membuka `/pengaturan/hak-akses`.

---

## Yang belum dikerjakan

### 1. Urutan baris Kalender Training (pertanyaan terbuka)

`getKalenderTraining` di `src/controllers/dashboard.controller.js:314`
memakai `orderBy: { tglMulai: "asc" }`. Pemilik repositori ingin urutan
yang sama dengan website lama, tapi aturannya belum ketemu.

Urutan judul di website lama, satu minggu (2–8 Nov):

```
Audit Air                               WM-09    2026691
Pemahaman SDS                           HAZ-03   2026708
Pemberdayaan Masyarakat dan Kebencanaan CSR-12   2026707
Pengelolaan Inovasi Sosial dan SROI     CSR-05   2026706
Penerapan Circular Ekonomi              EP-20    2026705
Pengelolaan SDA dan Ekosistem           EP-05    2026704
Sustainability ESG Report               ESG-03   2026703
TH POIPPU                               EM-06    2026702
TH PPPU                                 EM-05    2026701
Pemantauan Udara Ambien dan Emisi       EM-09    2026710
Workshop Perlindungan KEHATI            EP-08    2026709
Workshop Industri Hijau                 EP-06    2026711
Workshop Pengisian SIMPEL Proper Biru   EP-11    2026712
```

Yang sudah dikesampingkan:

- **Bukan** abjad murni: "Penerapan" muncul setelah "Pengelolaan"
  (`ne` < `ng`), dan "Pemantauan" muncul setelah "TH".
- **Bukan** `noJadwal`: 691, 708, 707, 706, 705, 704, 703, 702, 701,
  710, 709, 711, 712.
- **Bukan** kode pelatihan.

Dugaan yang belum diuji: urutannya memakai **`judulPendek`**, bukan
`judulLengkap`. Judul pada daftar di atas semuanya pendek, sementara
`judulLengkap` di database jauh lebih panjang — misalnya baris CSR-05
tersimpan sebagai "Pengelolaan Program Inovasi Sosial dan SROI untuk
PROPER". Kalau diurutkan memakai judul panjang, hasilnya bisa berbeda.

Langkah berikutnya: ambil `judulPendek` untuk 13 noJadwal di atas dari
tabel `jadwal_training`, urutkan, bandingkan dengan daftar ini. Kalau
cocok, ganti `orderBy` jadi `judulPendek`.

### 2. `TENTATIVE` salah eja — kolom TEN selalu 0

`src/controllers/dashboard.controller.js` baris 74 dan 106 menyaring
status `"TENTATIVE"`, padahal nilai yang tersimpan `"TENTATIF"`.

```
status di jadwal_training: BATAL=3664 | TENTATIF=1 | TERKONFIRMASI=2871
yang cocok dengan filter "TENTATIVE": 0
```

Akibatnya kolom TEN pada tabel Marketing Activity selalu bernilai nol.

Perbaikan ini sempat dipasang lalu **dikembalikan atas permintaan
pemilik**, karena tercampur dengan suntingan lain yang salah sasaran.
Perlu dipasang lagi sebagai perubahan tersendiri.

Salah eja yang sama pernah ditemukan di frontend pada dropdown status
halaman Jadwal, dan sudah diperbaiki di sana lewat endpoint
`/api/training/jadwal-training/opsi`.

### 3. Marketing Activity tidak punya urutan

`getMarketingActivity` di berkas yang sama memanggil
`prisma.user.findMany` tanpa `orderBy`, jadi urutan barisnya mengikuti
apa pun yang dikembalikan Postgres dan bisa berubah sewaktu-waktu.
`orderBy: { pegawai: { nama: "asc" } }` sudah diuji dan berhasil, tapi
ikut terbawa saat pengembalian di atas.

### 4. `dailyActivity` kosong

Tabel ini **0 baris**, sehingga kolom Senin sampai Jumat pada Marketing
Activity selalu nol. Bukan bug: `tabdaily` tidak ada dalam daftar tahap
`run-all.sh`, jadi tidak pernah dimigrasi.

Datanya tersedia: `tabdaily` pada dump November berisi sekitar 165 ribu
baris. Belum ada skrip migrasinya.

### 5. Sisa dari pekerjaan sebelumnya

- Pengguna yang punya izin `karyawan.create` masih bisa membuat akun
  ber-role `SUPER_ADMIN`. Role sudah divalidasi harus ada di tabel, tapi
  belum dibatasi siapa boleh memberi role apa.
- `RoleStatus` di frontend `lib/services/pegawai.service.ts` masih tipe
  literal berisi 8 nilai, termasuk `USER` yang tidak ada di backend.
  Seharusnya dibaca dari `GET /api/role`, kalau tidak role baru tidak
  muncul di dropdown karyawan.
- `src/app/database/*/(form)/` di frontend masih menyimpan berkas
  kembar: `card-lokasi.tsx` dan kerabatnya identik di lima entitas.

---

## Yang sudah diperbaiki hari ini

- `migrate.js` tidak pernah mengisi `Pegawai.statusAktif`, sedangkan
  bawaannya `false` — seluruh pegawai hasil migrasi menjadi tidak aktif.
  Nilainya ada di kolom `UserStatus` (`"Aktif"` atau kosong). Sudah
  diisi, dan data yang telanjur salah diperbaiki: 29 dari 77 aktif,
  cocok dengan `benefita_new`.
- 25 rute yang bisa diakses tanpa login ditutup, termasuk
  `DELETE /api/pegawai/:id` dan `PATCH /api/pegawai/:id/reset-password`.
- `POST /api/user/register` terbuka dan mengambil `role` dari body —
  siapa pun bisa membuat akun SUPER_ADMIN. Sudah ditutup.
- Validasi `createUser` memakai operator koma sehingga hanya memeriksa
  `departemen`. Sudah diperbaiki.
- `authorize()` dipasang di 145 rute pada delapan modul.
