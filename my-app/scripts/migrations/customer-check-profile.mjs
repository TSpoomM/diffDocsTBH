import { createRequire } from "node:module";
import { readFile } from "node:fs/promises";

const require = createRequire(import.meta.url);
const { loadEnvConfig } = require("@next/env");
const mysql = require("mysql2/promise");
loadEnvConfig(process.cwd());

const TABLE = "tb_customer_check_profile";
const connection = await mysql.createConnection({
  host: process.env.DB_HOST,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD || "",
  database: process.env.DB_NAME,
  port: Number(process.env.DB_PORT || 3306),
});

const exists = async () => {
  const [rows] = await connection.query(
    "SELECT COUNT(*) AS found FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = ?",
    [TABLE],
  );
  return Number(rows[0].found) === 1;
};

try {
  if (process.argv.includes("--apply") && !(await exists())) {
    const sql = (await readFile(new URL("./003_customer_check_profile.sql", import.meta.url), "utf8")).split(";")[0];
    await connection.query(sql);
  }
  const ready = await exists();
  console.log(`Customer check profile table: ${ready ? "ready" : "missing"}`);
  if (!ready) process.exitCode = 1;
} finally {
  await connection.end();
}
