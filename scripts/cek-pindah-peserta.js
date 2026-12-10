/** Uji integrasi pemindahan dalam transaksi yang selalu di-rollback.
 * Jalankan: node scripts/cek-pindah-peserta.js
 */
require("dotenv").config({ quiet: true });
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { PrismaClient } = require("@prisma/client");
const db = new PrismaClient();

async function main() {
  const before = await db.pesertaTraining.count();
  const rollback = new Error("Rollback seluruh fixture uji");
  let checks = 0;
  try {
    await db.$transaction(async (tx) => {
      const client = new Proxy(tx, { get(target, key) {
        if (key === "$transaction") return (fn, options) => {
          assert.equal(options.isolationLevel, "Serializable");
          return fn(tx);
        };
        return target[key];
      } });
      const module = { exports: {} };
      vm.runInNewContext(fs.readFileSync(path.join(__dirname, "../src/controllers/pindah-peserta.controller.js"), "utf8"), {
        module, require: () => ({ PrismaClient: class { constructor() { return client; } } }), Intl, Date,
      });
      const controller = module.exports;
      const pegawai = await tx.pegawai.findFirst({ select: { id: true } });
      assert.ok(pegawai, "Perlu setidaknya satu pegawai untuk fixture");
      const prefix = `TEST-PINDAH-${Date.now()}`;
      for (const kode of [prefix, `${prefix}-OTHER`]) await tx.judulTraining.create({ data: {
        kode, judulTraining: "Pelatihan Uji Pindah", tipe: "TEST", hari: 1,
        biayaOffline: 0, biayaOnline: 0, batch: 0,
      } });
      async function jadwal(suffix, tanggal, extra = {}) {
        return tx.jadwalTraining.create({ data: {
          noJadwal: `${prefix}-${suffix}`, kodePelatihan: prefix,
          judulLengkap: "Pelatihan Uji Pindah", judulPendek: "Uji", metode: "Offline", kota: "Jakarta",
          biaya: 0, jenisTraining: "REG", status: "TENTATIF", updateOleh: pegawai.id,
          tglMulai: tanggal ? new Date(`${tanggal}T00:00:00+07:00`) : null,
          ...extra,
        } });
      }
      const asal = await jadwal("ASAL", "2090-01-10");
      await jadwal("LAMA", "2090-01-09");
      await jadwal("SAMA-HARI", "2090-01-10");
      await jadwal("KODE-LAIN", "2090-01-11", { kodePelatihan: `${prefix}-OTHER` });
      await jadwal("BATAL", "2090-01-11", { status: "BATAL" });
      await jadwal("TANPA-TANGGAL", null);
      const tujuan = await jadwal("DEKAT", "2090-01-12");
      await jadwal("JAUH", "2090-01-20");
      const peserta = [];
      for (const status of ["TENTATIF", "Tentatif", "FIX", "CANCEL"]) peserta.push(await tx.pesertaTraining.create({ data: {
        nama: `Uji ${status}`, noJadwal: asal.noJadwal, status, inputOleh: pegawai.id, metode: "Online", biaya: 12345,
      } }));
      async function call(fn, req, expected) {
        let code = 200, body;
        await fn(req, { status(n) { code = n; return this; }, json(value) { body = value; } });
        assert.equal(code, expected, JSON.stringify(body));
        checks++;
        return body;
      }
      const params = { noJadwal: asal.noJadwal };
      const user = { pegawaiId: pegawai.id };
      const preview = await call(controller.getRencanaPindahPeserta, { params }, 200);
      assert.equal(preview.data.tujuan.noJadwal, tujuan.noJadwal);
      assert.equal(preview.data.peserta.length, 2);
      const payload = { semua: false, pesertaIds: [peserta[0].id], tujuanNoJadwal: tujuan.noJadwal, tujuanTanggal: tujuan.tglMulai.toISOString() };
      await call(controller.pindahPeserta, { params, body: payload }, 401);
      await call(controller.pindahPeserta, { params, user, body: { ...payload, pesertaIds: [] } }, 400);
      await call(controller.pindahPeserta, { params, user, body: { ...payload, pesertaIds: [peserta[0].id, peserta[0].id] } }, 400);
      await call(controller.pindahPeserta, { params, user, body: { ...payload, pesertaIds: [peserta[2].id] } }, 409);
      await call(controller.pindahPeserta, { params, user, body: { ...payload, semua: true } }, 409);
      await call(controller.pindahPeserta, { params, user, body: { ...payload, tujuanNoJadwal: asal.noJadwal } }, 409);
      await call(controller.pindahPeserta, { params, user, body: { ...payload, tujuanTanggal: "2090-01-13T00:00:00.000Z" } }, 409);
      const one = await call(controller.pindahPeserta, { params, user, body: payload }, 200);
      assert.equal(one.data.jumlah, 1);
      const moved = await tx.pesertaTraining.findUnique({ where: { id: peserta[0].id } });
      assert.equal(moved.noJadwal, tujuan.noJadwal);
      assert.equal(moved.status, "TENTATIF");
      assert.equal(moved.metode, "Online");
      assert.equal(moved.biaya, 12345);
      assert.equal(moved.updateOleh, pegawai.id);
      assert.equal(moved.tglMulai.getTime(), tujuan.tglMulai.getTime());
      await call(controller.pindahPeserta, { params, user, body: payload }, 409);
      const tambahan = await tx.pesertaTraining.create({ data: {
        nama: "Uji tentatif tambahan", noJadwal: asal.noJadwal, status: "TENTATIF", inputOleh: pegawai.id,
      } });
      await call(controller.pindahPeserta, { params, user, body: { ...payload, semua: true, pesertaIds: [peserta[1].id] } }, 409);
      const bulk = await call(controller.pindahPeserta, { params, user, body: { ...payload, semua: true, pesertaIds: [peserta[1].id, tambahan.id] } }, 200);
      assert.equal(bulk.data.jumlah, 2);
      assert.equal(await tx.pesertaTraining.count({ where: { noJadwal: asal.noJadwal } }), 2);
      const empty = await call(controller.getRencanaPindahPeserta, { params }, 200);
      assert.match(empty.data.pesan, /Tidak ada peserta tentatif/);
      await tx.jadwalTraining.updateMany({ where: { noJadwal: { in: [tujuan.noJadwal, `${prefix}-JAUH`] } }, data: { status: "BATAL" } });
      const noTarget = await call(controller.getRencanaPindahPeserta, { params }, 200);
      assert.equal(noTarget.data.tujuan, null);
      assert.match(noTarget.data.pesan, /Pelatihan Uji Pindah/);
      await call(controller.pindahPeserta, { params, user, body: payload }, 409);
      await call(controller.getRencanaPindahPeserta, { params: { noJadwal: `${prefix}-TANPA-TANGGAL` } }, 400);
      await call(controller.getRencanaPindahPeserta, { params: { noJadwal: `${prefix}-MISSING` } }, 404);
      const past = await jadwal("ASAL-LAMPAU", "2020-01-01");
      await jadwal("TUJUAN-LAMPAU", "2021-01-01");
      const pastPreview = await call(controller.getRencanaPindahPeserta, { params: { noJadwal: past.noJadwal } }, 200);
      assert.ok(pastPreview.data.tujuan.tglMulai.getFullYear() >= 2090);
      throw rollback;
    }, { isolationLevel: "Serializable", timeout: 30000 });
  } catch (error) { if (error !== rollback) throw error; }
  assert.equal(await db.pesertaTraining.count(), before);
  console.log(`PASS: ${checks} skenario; semua fixture di-rollback, peserta asli tidak dipindahkan.`);
}

main().catch((error) => { console.error(error); process.exitCode = 1; }).finally(() => db.$disconnect());
