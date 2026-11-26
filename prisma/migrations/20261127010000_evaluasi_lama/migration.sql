CREATE TABLE "benefita"."evaluasi_pelaksanaan" (
  "id" SERIAL PRIMARY KEY,
  "sumberId" INTEGER NOT NULL UNIQUE,
  "noJadwal" TEXT NOT NULL REFERENCES "benefita"."jadwal_training"("noJadwal"),
  "noIndukPesLama" TEXT NOT NULL,
  "pesertaTrainingId" INTEGER REFERENCES "benefita"."peserta_training"("id"),
  "nilaiSistematikaMateri" INTEGER,
  "nilaiTampilanSlide" INTEGER,
  "nilaiPenerapanMateri" INTEGER,
  "nilaiAlokasiWaktu" INTEGER,
  "nilaiPeningkatanKompetensi" INTEGER,
  "saranPelaksanaan" TEXT
);
CREATE INDEX "evaluasi_pelaksanaan_noJadwal_idx" ON "benefita"."evaluasi_pelaksanaan"("noJadwal");
CREATE INDEX "evaluasi_pelaksanaan_pesertaTrainingId_idx" ON "benefita"."evaluasi_pelaksanaan"("pesertaTrainingId");

CREATE TABLE "benefita"."evaluasi_trainer" (
  "id" SERIAL PRIMARY KEY,
  "sumberId" INTEGER NOT NULL UNIQUE,
  "noJadwal" TEXT NOT NULL REFERENCES "benefita"."jadwal_training"("noJadwal"),
  "noIndukPesLama" TEXT NOT NULL,
  "pesertaTrainingId" INTEGER REFERENCES "benefita"."peserta_training"("id"),
  "trainerKode" TEXT NOT NULL REFERENCES "benefita"."kontak"("kode"),
  "nilaiPenjelasan" INTEGER,
  "nilaiPenguasaan" INTEGER,
  "nilaiSuasana" INTEGER,
  "saranTrainer" TEXT
);
CREATE INDEX "evaluasi_trainer_noJadwal_trainerKode_idx" ON "benefita"."evaluasi_trainer"("noJadwal", "trainerKode");
CREATE INDEX "evaluasi_trainer_pesertaTrainingId_idx" ON "benefita"."evaluasi_trainer"("pesertaTrainingId");
