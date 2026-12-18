// Brings the database up to what this version of the app needs, and reports what is missing.
//   npm run migrate:check   report only, changes nothing (exit code 1 when something is missing)
//   npm run migrate         create what is missing; never drops or rewrites existing data
// Every step is checked against information_schema first, so running it again is safe.
import { createRequire } from "node:module";
import { readFile } from "node:fs/promises";

const require = createRequire(import.meta.url);
const { loadEnvConfig } = require("@next/env");
const mysql = require("mysql2/promise");
loadEnvConfig(process.cwd());

const apply = process.argv.includes("--apply");
const connection = await mysql.createConnection({
  host: process.env.DB_HOST,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD || "",
  database: process.env.DB_NAME,
  port: Number(process.env.DB_PORT || 3306),
});

const tableExists = async (table) => {
  const [rows] = await connection.query(
    "SELECT COUNT(*) AS found FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = ?", [table]);
  return Number(rows[0].found) === 1;
};
const columnExists = async (table, column) => {
  const [rows] = await connection.query(
    "SELECT COUNT(*) AS found FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = ? AND column_name = ?",
    [table, column]);
  return Number(rows[0].found) === 1;
};

/** The one statement of a migration file, without its "--" comment lines (which may contain ";"). */
const statement = async (file) => (await readFile(new URL(file, import.meta.url), "utf8"))
  .split(/\r?\n/).filter(line => !line.trim().startsWith("--")).join("\n").split(";")[0].trim();

/** In order: a later step may need an earlier one (columns need their table). */
const STEPS = [
  { name: "tb_login_rate_limit", file: "./002_login_rate_limit.sql", ready: () => tableExists("tb_login_rate_limit") },
  { name: "tb_customer_check_profile", file: "./003_customer_check_profile.sql", ready: () => tableExists("tb_customer_check_profile") },
  { name: "tb_customer_check_profile.forbidden_phrases", file: "./004_customer_forbidden_phrases.sql",
    ready: () => columnExists("tb_customer_check_profile", "forbidden_phrases") },
  { name: "tb_customer_check_profile.check_methods", file: "./005_customer_check_methods.sql",
    ready: () => columnExists("tb_customer_check_profile", "check_methods") },
  { name: "tb_customer_check_profile_log", file: "./006_customer_check_profile_log.sql", ready: () => tableExists("tb_customer_check_profile_log") },
  { name: "tb_action_log", file: "./007_action_log.sql", ready: () => tableExists("tb_action_log") },
  { name: "tb_spelling_word", file: "./008_spelling_word.sql", ready: () => tableExists("tb_spelling_word") },
  { name: "tb_bl_form", file: "./009_bl_form.sql", ready: () => tableExists("tb_bl_form") },
  { name: "tb_misread_report", file: "./010_misread_report.sql", ready: () => tableExists("tb_misread_report") },
  { name: "tb_rule_set", file: "./011_rule_set.sql", ready: () => tableExists("tb_rule_set") },
  { name: "tb_bl_form.template", file: "./012_bl_form_template.sql", ready: () => columnExists("tb_bl_form", "template") },
  { name: "tb_bl_form_sample", file: "./013_bl_form_sample.sql", ready: () => tableExists("tb_bl_form_sample") },
];

/** Tables this app reads but does not own (shared with other TBH systems): reported, never created. */
const SHARED = ["tb_admin", "tb_employee_list"];

try {
  const [[server]] = await connection.query("SELECT DATABASE() AS db");
  console.log(`Database: ${server.db} on ${process.env.DB_HOST}${apply ? "" : " (check only)"}`);
  let missing = 0;
  for (const step of STEPS) {
    if (await step.ready()) {
      console.log(`  ok       ${step.name}`);
      continue;
    }
    if (!apply) {
      console.log(`  MISSING  ${step.name}  (${step.file.slice(2)})`);
      missing++;
      continue;
    }
    await connection.query(await statement(step.file));
    const done = await step.ready();
    console.log(`  ${done ? "created " : "FAILED  "} ${step.name}  (${step.file.slice(2)})`);
    if (!done) missing++;
  }
  for (const table of SHARED) {
    const found = await tableExists(table);
    console.log(`  ${found ? "ok      " : "MISSING "} ${table}  (shared table, not created by this app)`);
    if (!found) missing++;
  }
  console.log(missing ? `\n${missing} item(s) missing.${apply ? "" : " Run: npm run migrate"}` : "\nDatabase is ready.");
  if (missing) process.exitCode = 1;
} finally {
  await connection.end();
}
