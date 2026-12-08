/**
 * Membuat berkas SQL MySQL dari baris baru yang muncul di Postgres server
 * selama sistem dipakai, supaya database MySQL lama ikut terbarui.
 *
 * Arah datanya kebalikan dari skrip migrasi lain di folder ini:
 *
 *   Postgres (server, 30 Nov)  ->  MySQL lama (dump 26 Nov)
 *
 * Baris barunya sudah diekstrak lebih dulu dengan membandingkan Postgres
 * lokal dan Postgres server, lalu disimpan sebagai JSON per baris.
 *
 * Pemetaan tabel:
 *
 *   daily_activity            -> tabdaily
 *   PengajuanIzin             -> tabcuti
 *   peserta_training          -> tabpeserta
 *   penawaran                 -> tabSurat_Marketing
 *   permintaan_nomor_surat    -> tabSurat
 *   konfirmasi                -> tabkonfirmasi
 *   contact_person_perusahaan -> tblmanager
 *
 * Satu sumber tidak punya tabel tujuan, hanya kolom:
 *
 *   dokumen_pembayaran -> UPDATE tabpeserta.Pesinvoice / Peskwitansi
 *
 * log_perubahan_perusahaan tidak ikut. Isinya perubahan hak akses, dan di
 * MySQL lama hak akses tersimpan sebagai token pada kolom 23ACC dan
 * kerabatnya — menulisnya berarti mengubah riwayat yang sudah ada.
 * tablogrecord bukan padanannya: isinya hanya logId/LogUserId/LogDate/
 * LogIPAddres, itu log login.
 *
 * Kunci antar sistem:
 *
 *   Pegawai.nip  ->  tabuser.nip  ->  tabuser.ID   (dipakai tabcuti.ID_pegawai)
 *   Pegawai.userData                               (dipakai tabdaily.Acc)
 *
 * Nomor urut baru diambil dari nilai tertinggi pada dump MySQL, bukan dari
 * Postgres: kedua sistem punya penomoran sendiri yang tidak nyambung.
 *
 * Jalankan:
 *   DATABASE_URL=... MYSQL_DUMP=/path/ke/old_production.sql \
 *   DIR_JSON=/path/ke/folder/baru_*.json \
 *   node migration-script/sinkron-ke-mysql.js > keluaran.sql
 */
require("dotenv").config({ quiet: true });
const fs = require("fs");
const path = require("path");
const { PrismaClient } = require("@prisma/client");
const { createConnection } = require("./lib/mysql-dump");

const prisma = new PrismaClient();
const DIR = process.env.DIR_JSON || ".";

const baca = (nama) => {
  const f = path.join(DIR, `baru_${nama}.json`);
  if (!fs.existsSync(f)) return [];
  return fs
    .readFileSync(f, "utf8")
    .split("\n")
    .filter((s) => s.trim())
    .map((s) => JSON.parse(s));
};

/** Kutip nilai untuk MySQL. null jadi NULL, sisanya string ber-escape. */
function q(v) {
  if (v === null || v === undefined) return "NULL";
  if (typeof v === "number") return String(v);
  if (typeof v === "boolean") return v ? "1" : "0";
  return (
    "'" +
    String(v)
      .replace(/\\/g, "\\\\")
      .replace(/'/g, "\\'")
      .replace(/\n/g, "\\n")
      .replace(/\r/g, "\\r")
      .replace(/\u0000/g, "") +
    "'"
  );
}

/** Teks kosong, bukan NULL: banyak kolom MySQL lama NOT NULL tanpa default. */
const t = (v) => (v === null || v === undefined ? "" : String(v));

/**
 * Stempel waktu dari row_to_json berbentuk "2026-11-27T02:22:54.215" tanpa
 * zona. Disalin apa adanya, bukan lewat new Date(): Date akan membacanya
 * sebagai waktu lokal lalu toISOString menggesernya 7 jam, sehingga
 * tanggal cuti 30 November berubah jadi 29 November.
 */
const tglMysql = (v) => {
  if (!v) return null;
  const s = String(v);
  const m = s.match(/^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2}:\d{2})/);
  if (m) return `${m[1]} ${m[2]}`;
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d.toISOString().slice(0, 19).replace("T", " ");
};

const tanggalSaja = (v) => {
  if (!v) return null;
  const m = String(v).match(/^(\d{4}-\d{2}-\d{2})/);
  if (m) return m[1];
  const s = tglMysql(v);
  return s ? s.slice(0, 10) : null;
};

/** datemonth pada tabdaily berbentuk yyyymmdd sebagai integer. */
const dateMonth = (v) => {
  const s = tanggalSaja(v);
  return s ? Number(s.replace(/-/g, "")) : 0;
};

function insert(tabel, baris) {
  const kolom = Object.keys(baris)
    .map((k) => `\`${k}\``)
    .join(", ");
  const nilai = Object.values(baris).map(q).join(", ");
  return `INSERT INTO \`${tabel}\` (${kolom}) VALUES (${nilai});`;
}

const maks = (rows, k) => rows.reduce((m, r) => Math.max(m, Number(r[k]) || 0), 0);

async function main() {
  const conn = await createConnection();

  // ── Tabel rujukan ──
  const pegawai = await prisma.pegawai.findMany({
    select: { id: true, nama: true, nip: true, userData: true, jabatan: true, departemen: true },
  });
  const pegawaiById = new Map(pegawai.map((p) => [p.id, p]));

  const [tabuser] = await conn.execute("SELECT * FROM tabuser");
  const userIdByNip = new Map(
    tabuser.filter((u) => u.nip).map((u) => [String(u.nip).trim(), Number(u.ID)]),
  );

  const perusahaan = await prisma.tabPerusahaan.findMany({
    select: { noInduk: true, company: true },
  });
  const companyById = new Map(perusahaan.map((p) => [p.noInduk, p.company]));

  const [dailyLama] = await conn.execute("SELECT * FROM tabdaily");
  const [cutiLama] = await conn.execute("SELECT * FROM tabcuti");
  const [suratLama] = await conn.execute("SELECT * FROM tabSurat_Marketing");
  const [pesertaLama] = await conn.execute("SELECT * FROM tabpeserta");

  let noDaily = maks(dailyLama, "no");
  let idCuti = maks(cutiLama, "ID_ct");
  let idSurat = maks(suratLama, "id_Surat");
  let idPeserta = maks(pesertaLama, "ID");

  const out = [];
  const catatan = [];
  out.push("-- Sinkronisasi MySQL lama dari Postgres server, dibuat otomatis.");
  out.push("-- Sumber: baris yang ada di Postgres server tapi belum ada di Postgres lokal.");
  out.push("SET NAMES utf8mb4;");
  out.push("START TRANSACTION;");
  out.push("");

  // ── tabdaily ──
  const daily = baca("daily_activity");
  out.push(`-- tabdaily: ${daily.length} baris, no mulai ${noDaily + 1}`);
  for (const r of daily) {
    const p = pegawaiById.get(r.PEGAWAI_ID);
    if (!p?.userData) {
      catatan.push(`daily ${r.ID}: pegawai ${r.PEGAWAI_ID} tanpa userData, kolom Acc dikosongkan`);
    }
    out.push(
      insert("tabdaily", {
        no: ++noDaily,
        "0NO_INDUK": t(r.PERUSAHAAN_ID),
        Instansi: t(r.PERUSAHAAN),
        Nama: t(r.NAMA),
        Kontak: t(r.KONTAK),
        Ket: t(r.KETERANGAN),
        Acc: t(p?.userData),
        minat: "",
        followup: t(r.FOLLOW_UP),
        time: tglMysql(r.created_at),
        datemonth: dateMonth(r.TANGGAL ?? r.created_at),
        koment: "",
        InOut: t(r.INOUT),
        InOut1: "",
        category: t(r.KATEGORI),
        jenis_training: t(r.JENIS_TRAINING),
        KodeTraining: "",
        infoASAB: "",
        FollowPOS: "",
        mjnid: 0,
      }),
    );
  }
  out.push("");

  // ── tabcuti ──
  const izin = baca("PengajuanIzin");
  out.push(`-- tabcuti: ${izin.length} baris, ID_ct mulai ${idCuti + 1}`);
  for (const r of izin) {
    const p = pegawaiById.get(r.pegawaiId);
    const idLama = p?.nip ? userIdByNip.get(String(p.nip).trim()) : null;
    if (!idLama) {
      catatan.push(
        `cuti ${r.id}: pegawai ${p?.nama ?? r.pegawaiId} tidak ketemu di tabuser, ID_pegawai dikosongkan`,
      );
    }
    const mulai = new Date(r.tanggalMulai);
    const akhir = new Date(r.tanggalSelesai);
    const jumlah = Math.round((akhir - mulai) / 86400000) + 1;

    out.push(
      insert("tabcuti", {
        ID_ct: ++idCuti,
        ID_pegawai: idLama ? String(idLama) : "",
        ct_nama: t(p?.nama),
        ct_jabatan: t(p?.jabatan),
        ct_divisi: t(p?.departemen),
        ct_alasan: t(r.alasan),
        ct_jumlah: String(Number.isFinite(jumlah) ? jumlah : ""),
        ct_tglmulai: tanggalSaja(r.tanggalMulai),
        ct_tglakhir: tanggalSaja(r.tanggalSelesai),
        ct_jammulai: "",
        ct_jamakhir: "",
        ct_sisa: "",
        ct_approfe: "",
        ct_ket: "",
        ct_status: t(r.jenisIzin).toLowerCase(),
        ct_dokumen: "",
      }),
    );
  }
  out.push("");

  // ── tabSurat_Marketing ──
  const penawaran = baca("penawaran");
  out.push(`-- tabSurat_Marketing: ${penawaran.length} baris, id_Surat mulai ${idSurat + 1}`);
  for (const r of penawaran) {
    out.push(
      insert("tabSurat_Marketing", {
        id_Surat: ++idSurat,
        no_Surat: t(r.no_surat),
        keterangan_Surat: t(r.keterangan),
        tujuan_Surat: t(r.tujuan ?? companyById.get(r.perusahaanId)),
        NO_INDUK: t(r.perusahaanId),
        kodePelatihan: Array.isArray(r.kodePelatihan) ? r.kodePelatihan.join(";") : t(r.kodePelatihan),
        date_Surat: tanggalSaja(r.tanggal),
        pengirim_Surat: t(r.pengirim),
      }),
    );
  }
  out.push("");

  // ── tabpeserta ──
  const peserta = baca("peserta_training");
  out.push(`-- tabpeserta: ${peserta.length} baris, ID mulai ${idPeserta + 1}`);
  for (const r of peserta) {
    const input = pegawaiById.get(r.inputOleh);
    const update = pegawaiById.get(r.updateOleh);
    out.push(
      insert("tabpeserta", {
        ID: ++idPeserta,
        PesNoUrut: t(r.noUrut),
        PesNoJadwal: t(r.noJadwal),
        PesKode: "",
        PesTglMulai: tanggalSaja(r.tglMulai),
        PesNama: t(r.nama),
        Pestempat_lahir: t(r.tempatLahir),
        Pestanggal_lahir: tanggalSaja(r.tanggalLahir),
        Pesjenis_kelamin: t(r.jenisKelamin),
        PesJabatan: t(r.jabatan),
        PesBidang: t(r.bidang),
        PesNoCust: t(r.noCust),
        PesNoInduk: t(r.noIndukPerusahaan),
        PesInstansi: t(r.instansi),
        PesPerusahaan: t(r.namaPerusahaan),
        PesIndustri: t(r.industri),
        PesNoTelpon: t(r.noTelp),
        PesNoFax: t(r.noFax),
        PesNoHP: t(r.noHp),
        PesAlamat: t(r.alamat),
        PesKonEmail: t(r.email),
        PesKonTgl1: tanggalSaja(r.konTgl),
        PesKonOleh: t(r.konOleh),
        PesDep: t(r.dep),
        PesGender: t(r.gender),
        PesReligi: t(r.religi),
        PesAccRep: t(r.accExecutive),
        PesRegisBy: "",
        PesStatus: t(r.status),
        PesMetode: t(r.metode),
        PesPrtisipan: t(r.partisipan),
        PesBiaya: t(r.biaya),
        PesDiskon: t(r.diskon),
        PesBayar: t(r.bayar),
        Pesinvoice: t(r.noInvoice),
        Peskwitansi: t(r.noKwitansi),
        PesinvoiceUji: t(r.noInvUjian),
        PeskwitansiUji: t(r.noKwtUjian),
        Pespajak: t(r.ppn),
        PesTglByr: tanggalSaja(r.tglBayar),
        PesInfoByr: t(r.infoPembayaran),
        PesInfoTagih: t(r.infoPenagihan),
        PesKirimSertifikat: t(r.alamatPengirimanSertifikat),
        PesInputBy: t(input?.userData),
        PesInputTgl: tanggalSaja(r.tglInput),
        PesUpdTgl: tanggalSaja(r.tglUpdate),
        PesUpdBy: t(update?.userData),
        PesCatatan: t(r.catatan),
        pestotalbayar: t(r.hargaTotal),
        pesppn: t(r.ppn),
        PesCashBack: t(r.cashback),
        PesFormPendaftar: t(r.filePendaftaran),
        PesStatUji: t(r.ujian),
        PesPeriode: t(r.periode),
        PesOnw: "",
        no_Reg_Uji1: t(r.noRegUji),
        ID_dok: t(r.idDok),
        Nojad: t(r.noJadOld),
        IDpespel: t(r.idPesPel),
        Fee: t(r.fee),
      }),
    );
  }


  out.push("");

  // ── tabSurat ──
  const [suratUmumLama] = await conn.execute("SELECT * FROM tabSurat");
  let idSuratUmum = maks(suratUmumLama, "id_Surat");
  const nomorSurat = baca("permintaan_nomor_surat");
  out.push(`-- tabSurat: ${nomorSurat.length} baris, id_Surat mulai ${idSuratUmum + 1}`);
  for (const r of nomorSurat) {
    const p = pegawaiById.get(r.pengirim_id);
    out.push(
      insert("tabSurat", {
        id_Surat: ++idSuratUmum,
        no_Surat: t(r.noSurat ?? r.nomorUnik),
        keterangan_Surat: t(r.keterangan),
        tujuan_Surat: t(r.tujuan_nama),
        date_Surat: tanggalSaja(r.tanggal_kirim),
        // Kolom ini di data lama berisi nama panggilan huruf besar,
        // misalnya ZIRAH. Diambil dari kata pertama nama pegawai.
        pengirim_Surat: t(p?.nama).trim().split(/\s+/)[0].toUpperCase(),
      }),
    );
  }
  out.push("");

  // ── tabkonfirmasi ──
  const [konLama] = await conn.execute("SELECT * FROM tabkonfirmasi");
  let idKon = maks(konLama, "id1");
  const konfirmasi = baca("konfirmasi");
  out.push(`-- tabkonfirmasi: ${konfirmasi.length} baris, id1 mulai ${idKon + 1}`);
  for (const r of konfirmasi) {
    const p = pegawaiById.get(r.dibuatOlehId);
    out.push(
      insert("tabkonfirmasi", {
        id1: ++idKon,
        noJadwal: t(r.noJadwal),
        nokon: t(r.noKonfirmasi),
        kodepel: t(r.kodePelatihan),
        StatusUjian: "",
        judulpel: "",
        tglpel: tanggalSaja(r.tanggalPelatihan),
        tgluji: "",
        tglinput: tanggalSaja(r.tanggalKonfirmasi),
        // metode Offline/Online memang disimpan di kolom tempat pada data lama.
        tempat: t(r.metode),
        kota: "",
        alamat_tempat: "",
        kepada: t(r.kepada),
        jabatan: t(r.jabatan),
        kontak: t(r.kontak),
        instansi: t(r.instansiNama ?? companyById.get(r.noIndukInstansi)),
        nama: t(r.namaPeserta),
        harga: null,
        IDPeserta: t(r.pesertaTrainingId),
        waktu: "",
        KonOleh: t(p?.userData),
        KonTgl: tanggalSaja(r.tanggalKonfirmasi),
      }),
    );
  }
  out.push("");

  // ── tblmanager ──
  const [cpLama] = await conn.execute("SELECT * FROM tblmanager");
  let mjnid = maks(cpLama, "mjnid");
  const POSISI_BALIK = { "alamat-pusat": "P", "alamat-factory": "F" };
  const cp = baca("contact_person_perusahaan");
  out.push(`-- tblmanager: ${cp.length} baris, mjnid mulai ${mjnid + 1}`);
  for (const r of cp) {
    const tgl = tanggalSaja(r.created_at);
    out.push(
      insert("tblmanager", {
        mjnid: ++mjnid,
        "0NO_INDUK": t(r.KODE_PERUSAHAAN),
        mjnama: t(r.NAMA),
        mjjabatan: t(r.JABATAN),
        mjteknis: r.TEKNIS_TERTINGGI ? "tertinggi" : "",
        mjhp: t(r.HP),
        mjemail: t(r.EMAIL),
        mjposisi: POSISI_BALIK[String(r.POSISI ?? "")] ?? "",
        mjprioritas: t(r.KEUANGAN ?? r.PRIORITAS),
        mjminat: t(r.MINTA),
        mjket: t(r.KET),
        mjdivisi: t(r.DIVISI),
        mjkirimpos: "",
        input: tglMysql(r.created_at),
        // mjtanggal berformat yymmdd.
        mjtanggal: tgl ? tgl.slice(2).replace(/-/g, "") : "",
      }),
    );
  }
  out.push("");

  // ── UPDATE tabpeserta dari dokumen_pembayaran ──
  const dok = baca("dokumen_pembayaran");
  out.push(`-- tabpeserta: ${dok.length} nomor dokumen pembayaran`);
  const idPesertaPg = [...new Set(dok.map((d) => d.pesertaTrainingId).filter(Boolean))];
  const pesertaPg = idPesertaPg.length
    ? await prisma.pesertaTraining.findMany({
        where: { id: { in: idPesertaPg } },
        select: { id: true, noJadwal: true, nama: true, noUrut: true, noIndukPerusahaan: true },
      })
    : [];
  const pesertaPgById = new Map(pesertaPg.map((x) => [x.id, x]));
  // noIndukPerusahaan ikut jadi kunci. Tanpa itu satu nama yang terdaftar
  // dua kali pada jadwal yang sama tidak bisa dibedakan — kasus nyata:
  // "Bayu Aji Hidayat" jadwal 2026756 muncul sebagai PR14388 berstatus XXX
  // dan PR17397 berstatus FIX.
  const kunciPeserta = (noJadwal, nama, noUrut, noInduk) =>
    [
      t(noJadwal).trim(),
      t(nama).trim().toLowerCase(),
      t(noUrut).trim(),
      t(noInduk).trim().toUpperCase(),
    ].join("\u0000");
  const pesertaMysql = new Map();
  for (const r of pesertaLama) {
    const k = kunciPeserta(r.PesNoJadwal, r.PesNama, r.PesNoUrut, r.PesNoInduk);
    if (!pesertaMysql.has(k)) pesertaMysql.set(k, []);
    pesertaMysql.get(k).push(Number(r.ID));
  }
  const KOLOM_DOK = { invoice: "Pesinvoice", kwitansi: "Peskwitansi" };
  for (const d of dok) {
    const pg = pesertaPgById.get(d.pesertaTrainingId);
    const kolom = KOLOM_DOK[String(d.jenis ?? "").toLowerCase()];
    if (!pg || !kolom) {
      catatan.push(`dokumen ${d.id}: jenis "${d.jenis}" atau peserta ${d.pesertaTrainingId} tidak dikenali, dilewati`);
      continue;
    }
    const cocok =
      pesertaMysql.get(kunciPeserta(pg.noJadwal, pg.nama, pg.noUrut, pg.noIndukPerusahaan)) ?? [];
    if (cocok.length !== 1) {
      catatan.push(
        `dokumen ${d.id}: peserta "${pg.nama}" jadwal ${pg.noJadwal} perusahaan ${pg.noIndukPerusahaan} cocok ${cocok.length} baris di tabpeserta, dilewati`,
      );
      continue;
    }
    out.push(
      `UPDATE \`tabpeserta\` SET \`${kolom}\` = ${q(t(d.nomor))} WHERE \`ID\` = ${cocok[0]};`,
    );
  }
  out.push("");

  // Perubahan hak akses (log_perubahan_perusahaan) SENGAJA TIDAK ikut
  // disinkronkan, atas permintaan pemilik repositori. Di MySQL lama hak
  // akses tersimpan sebagai token pada kolom 23ACC/23ACC_CSR/23ACC_TSM/
  // 23ACC_EPM, dan menulisnya berarti mengubah riwayat yang sudah ada.

  out.push("");
  out.push("COMMIT;");

  if (catatan.length) {
    out.push("");
    out.push("-- Catatan:");
    catatan.forEach((c) => out.push(`--   ${c}`));
  }

  console.log(out.join("\n"));
}

main()
  .catch((e) => {
    console.error("Gagal:", e.message);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
