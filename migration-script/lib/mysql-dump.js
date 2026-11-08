/**
 * Pengganti `mysql2/promise` yang baca langsung dari file dump phpMyAdmin
 * (otkhneyd_benefita_fixed.sql), jadi gak perlu server MySQL/MariaDB.
 *
 * Yang didukung (cukup buat script di migration-script/):
 *   const conn = await createConnection();
 *   const [rows] = await conn.execute("SELECT * FROM tabuser");
 *   const [rows] = await conn.execute("SELECT DISTINCT nerkode FROM lp_neraca WHERE ...");
 *   await conn.end();
 *
 * Nama tabel case-insensitive (dump punya `LP_Neraca`, script nulis lp_neraca).
 * Tipe nilai meniru mysql2: int -> number, decimal -> string, date/datetime ->
 * Date (waktu lokal, kayak mysql2), '0000-00-00' -> null.
 *
 * Path dump bisa di-override lewat env MYSQL_DUMP.
 */
const fs = require("fs");
const path = require("path");

const DUMP_FILE =
  process.env.MYSQL_DUMP ||
  path.join(__dirname, "..", "..", "otkhneyd_benefita_fixed.sql");

let cache = null; // { sql, creates: Map<lower,{name,offset}>, inserts: Map<lower,number[]> }
const tableCache = new Map();

function load() {
  if (cache) return cache;
  const sql = fs.readFileSync(DUMP_FILE, "utf8");
  const creates = new Map();
  const inserts = new Map();
  for (const m of sql.matchAll(/^CREATE TABLE `([^`]+)`/gm)) {
    creates.set(m[1].toLowerCase(), { name: m[1], offset: m.index });
  }
  for (const m of sql.matchAll(/^INSERT INTO `([^`]+)`/gm)) {
    const k = m[1].toLowerCase();
    if (!inserts.has(k)) inserts.set(k, []);
    inserts.get(k).push(m.index);
  }
  cache = { sql, creates, inserts };
  return cache;
}

// ── schema: { kolom: tipe } dari CREATE TABLE ────────────────────────────
function parseColumnTypes(sql, offset) {
  const end = sql.indexOf("\n)", offset);
  const body = sql.slice(offset, end);
  const types = {};
  for (const line of body.split("\n")) {
    const m = line.match(/^\s+`([^`]+)`\s+([a-z]+)/i);
    if (m) types[m[1]] = m[2].toLowerCase();
  }
  return types;
}

const INT_TYPES = new Set([
  "tinyint",
  "smallint",
  "mediumint",
  "int",
  "integer",
  "bigint",
  "year",
]);
const FLOAT_TYPES = new Set(["float", "double", "real"]);

function coerce(val, type) {
  if (val === null) return null;
  if (INT_TYPES.has(type)) {
    const n = Number(val);
    return Number.isNaN(n) ? val : n;
  }
  if (FLOAT_TYPES.has(type)) return Number(val);
  if (type === "date" || type === "datetime" || type === "timestamp") {
    const m = String(val).match(
      /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2}):(\d{2}))?/,
    );
    if (!m || m[1] === "0000" || m[2] === "00" || m[3] === "00") return null;
    return new Date(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0));
  }
  return val; // varchar/text/decimal/... tetap string
}

// ── parser VALUES (...),(...); ───────────────────────────────────────────
const ESC = { n: "\n", r: "\r", t: "\t", 0: "\0", b: "\b", Z: "\x1a" };

function parseInsert(sql, start) {
  let i = sql.indexOf("(", start);
  const colEnd = sql.indexOf(")", i);
  const columns = sql
    .slice(i + 1, colEnd)
    .split(",")
    .map((c) => c.trim().replace(/^`|`$/g, ""));
  i = sql.indexOf("VALUES", colEnd) + 6;

  const rows = [];
  let row = null;
  const n = sql.length;
  while (i < n) {
    const c = sql[i];
    if (c === "(") {
      row = [];
      i++;
      continue;
    }
    if (c === ")") {
      rows.push(row);
      row = null;
      i++;
      continue;
    }
    if (c === ";" && row === null) break;
    if (row === null || c === "," || c === " " || c === "\n" || c === "\r") {
      i++;
      continue;
    }
    if (c === "'") {
      let s = "";
      i++;
      for (;;) {
        const j = i;
        // lompat ke karakter spesial berikutnya
        while (i < n && sql[i] !== "'" && sql[i] !== "\\") i++;
        s += sql.slice(j, i);
        if (sql[i] === "\\") {
          const e = sql[i + 1];
          s += ESC[e] !== undefined ? ESC[e] : e;
          i += 2;
        } else if (sql[i] === "'") {
          if (sql[i + 1] === "'") {
            s += "'";
            i += 2;
          } else {
            i++;
            break;
          }
        } else {
          throw new Error("String literal tidak ditutup");
        }
      }
      row.push(s);
      continue;
    }
    // NULL / angka / hex literal
    let j = i;
    while (j < n && sql[j] !== "," && sql[j] !== ")") j++;
    const tok = sql.slice(i, j).trim();
    i = j;
    row.push(tok.toUpperCase() === "NULL" ? null : tok);
  }
  return { columns, rows, end: i };
}

function readTable(name) {
  const key = name.toLowerCase();
  if (tableCache.has(key)) return tableCache.get(key);
  const { sql, creates, inserts } = load();
  const create = creates.get(key);
  if (!create) throw new Error(`Tabel "${name}" tidak ada di dump`);
  const types = parseColumnTypes(sql, create.offset);

  const out = [];
  for (const off of inserts.get(key) || []) {
    const { columns, rows } = parseInsert(sql, off);
    for (const r of rows) {
      const obj = {};
      columns.forEach((col, idx) => {
        obj[col] = coerce(r[idx] === undefined ? null : r[idx], types[col]);
      });
      out.push(obj);
    }
  }
  tableCache.set(key, out);
  return out;
}

// ── mini-SQL: cuma SELECT * / SELECT DISTINCT col dengan WHERE sederhana ─
function execute(sql) {
  const q = sql.trim().replace(/\s+/g, " ");
  let m = q.match(/^SELECT \* FROM `?([\w ]+?)`?$/i);
  if (m) return [readTable(m[1]), []];

  m = q.match(
    /^SELECT DISTINCT (\w+) FROM (\w+) WHERE \1 IS NOT NULL AND \1 != ''$/i,
  );
  if (m) {
    const [, col, table] = m;
    const seen = new Set();
    const rows = [];
    for (const r of readTable(table)) {
      const v = r[col];
      if (v === null || v === "" || seen.has(v)) continue;
      seen.add(v);
      rows.push({ [col]: v });
    }
    return [rows, []];
  }
  throw new Error(`Query tidak didukung oleh mysql-dump shim: ${sql}`);
}

async function createConnection() {
  return {
    execute: async (sql) => execute(sql),
    query: async (sql) => execute(sql),
    end: async () => {},
  };
}

module.exports = { createConnection, readTable, DUMP_FILE };
