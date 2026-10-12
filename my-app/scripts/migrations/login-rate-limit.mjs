import { createRequire } from "node:module";
import { readFile } from "node:fs/promises";

const require = createRequire(import.meta.url);
const { loadEnvConfig } = require("@next/env");
const mysql = require("mysql2/promise");
loadEnvConfig(process.cwd());

const connection = await mysql.createConnection({
  host: process.env.DB_HOST,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD || "",
  database: process.env.DB_NAME,
  port: Number(process.env.DB_PORT || 3306),
});

try {
  const [before] = await connection.query(
    "SELECT COUNT(*) AS found FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = ?",
    ["tb_login_rate_limit"],
  );
  if (process.argv.includes("--apply") && Number(before[0].found) === 0) {
    const sql = (await readFile(new URL("./002_login_rate_limit.sql", import.meta.url), "utf8")).split(";")[0];
    await connection.query(sql);
  }
  const [after] = await connection.query(
    "SELECT COUNT(*) AS found FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = ?",
    ["tb_login_rate_limit"],
  );
  console.log(`Login rate limit table: ${Number(after[0].found) === 1 ? "ready" : "missing"}`);
  if (Number(after[0].found) !== 1) process.exitCode = 1;
} finally {
  await connection.end();
}
