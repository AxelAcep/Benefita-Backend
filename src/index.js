const express = require("express");
const cors = require("cors");
const dotenv = require("dotenv");
const router = require("./routes");
const { connectWhatsApp } = require("./middlewares/whatsapp.middleware");
const cookieParser = require("cookie-parser");
const prisma = require("./lib/prisma");
const { isiNomorTertinggal } = require("./lib/nomor-sertifikat");
dotenv.config();

const app = express();

app.use("/uploads", express.static("uploads"));

const allowedOrigins = [
  "http://localhost:3000",
  "https://benefita-frontend-n5rz.vercel.app", // tanpa "/" di ujung
];

app.use(cookieParser());
app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin || allowedOrigins.includes(origin)) {
        callback(null, true);
      } else {
        callback(new Error("Not allowed by CORS"));
      }
    },
    credentials: true,
    // Supaya frontend bisa membaca nama file unduhan (mis. surat konfirmasi).
    exposedHeaders: ["Content-Disposition"],
  }),
);
// Dinaikkan dari default 100kb: commit Import Jurnal mengirim ribuan baris
// sekaligus dan kena 413 Payload Too Large.
app.use(express.json({ limit: "5mb" }));
app.use("/api", router);

app.listen(5500, async () => {
  console.log("Server running on port 5500");
  // Sekali per start, satu per satu, tanpa jadwal berulang: server cPanel kecil.
  isiNomorTertinggal(prisma).catch((err) => console.error("[nomor-sertifikat]", err.message));
  await connectWhatsApp();
});
