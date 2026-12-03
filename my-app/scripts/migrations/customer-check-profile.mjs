import { createRequire } from "node:module";
import { readFile } from "node:fs/promises";

const require = createRequire(import.meta.url);
const { loadEnvConfig } = require("@next/env");
const mysql = require("mysql2/promise");
loadEnvConfig(process.cwd());

const TABLE = "tb_customer_check_profile";
const LOG_TABLE = "tb_customer_check_profile_log";
const connection = await mysql.createConnection({
  host: process.env.DB_HOST,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD || "",
  database: process.env.DB_NAME,
  port: Number(process.env.DB_PORT || 3306),
});

const exists = async (table = TABLE) => {
  const [rows] = await connection.query(
    "SELECT COUNT(*) AS found FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = ?",
    [table],
  );
  return Number(rows[0].found) === 1;
};

const hasColumn = async (column) => {
  const [rows] = await connection.query(
    "SELECT COUNT(*) AS found FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = ? AND column_name = ?",
    [TABLE, column],
  );
  return Number(rows[0].found) === 1;
};

/** The one statement of a migration file, without its "--" comment lines (which may contain ";"). */
const statement = async (file) => (await readFile(new URL(file, import.meta.url), "utf8"))
  .split(/\r?\n/).filter(line => !line.trim().startsWith("--")).join("\n").split(";")[0].trim();

try {
  const apply = process.argv.includes("--apply");
  if (apply && !(await exists())) await connection.query(await statement("./003_customer_check_profile.sql"));
  if (apply && (await exists()) && !(await hasColumn("forbidden_phrases"))) {
    await connection.query(await statement("./004_customer_forbidden_phrases.sql"));
  }
  if (apply && (await exists()) && !(await hasColumn("check_methods"))) {
    await connection.query(await statement("./005_customer_check_methods.sql"));
  }
  if (apply && !(await exists(LOG_TABLE))) await connection.query(await statement("./006_customer_check_profile_log.sql"));
  const ready = (await exists()) && (await hasColumn("forbidden_phrases")) && (await hasColumn("check_methods")) &&
    (await exists(LOG_TABLE));
  console.log(`Customer check profile table: ${ready ? "ready" : "missing or out of date"}`);
  if (!ready) process.exitCode = 1;
} finally {
  await connection.end();
}
