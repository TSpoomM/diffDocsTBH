// Runs the BL checker over a folder of real jobs and writes report.md / report.json into it.
//
//   npm run eval -- <samples folder>
//
// Layout: <folder>/<carrier>/<job>/SI.pdf, DRAFT1.pdf, DRAFT2.pdf…, FINAL.pdf, REVIEW.pdf (optional), NOTE.txt (optional)
// Each PDF is read once into <folder>/_dump/<carrier>/<job>/<name>.json (text layer, or OCR when a page has none)
// and read again only when the PDF changes. Taught BL forms exported from the forms page can be put in
// <folder>/forms.json so they are used too.
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const app = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const root = process.argv[2] && path.resolve(process.argv[2]);
if (!root || !existsSync(root)) {
  console.error("Usage: npm run eval -- <samples folder>");
  process.exit(1);
}
const dumpScript = path.join(app, "scripts/dev/dump-pdf-items.mjs");
const dirs = (folder) => readdirSync(folder, { withFileTypes: true })
  .filter(entry => entry.isDirectory() && !entry.name.startsWith("_") && !entry.name.startsWith(".")).map(entry => entry.name);

/** Reads one PDF to JSON; a page with no text layer means a scan, so the file is read again with OCR. */
function dump(pdf, out) {
  if (existsSync(out) && statSync(out).mtimeMs >= statSync(pdf).mtimeMs) return "cached";
  mkdirSync(path.dirname(out), { recursive: true });
  const run = (...extra) => spawnSync(process.execPath, [dumpScript, pdf, out, ...extra], { cwd: app, encoding: "utf8" });
  let result = run();
  if (result.status !== 0) throw new Error(result.stderr || `could not read ${pdf}`);
  const pages = JSON.parse(readFileSync(out, "utf8"));
  if (pages.some(page => !page.textItems.length)) {
    result = run("--ocr");
    if (result.status !== 0) throw new Error(result.stderr || `could not OCR ${pdf}`);
    return "ocr";
  }
  return "text";
}

let count = 0;
for (const carrier of dirs(root)) {
  for (const job of dirs(path.join(root, carrier))) {
    const folder = path.join(root, carrier, job);
    for (const file of readdirSync(folder).filter(name => name.toLowerCase().endsWith(".pdf"))) {
      const out = path.join(root, "_dump", carrier, job, file.replace(/\.pdf$/i, ".json"));
      try {
        const how = dump(path.join(folder, file), out);
        count++;
        if (how !== "cached") console.log(`  ${how.padEnd(5)} ${carrier}/${job}/${file}`);
      } catch (error) {
        console.error(`  FAILED ${carrier}/${job}/${file}: ${error.message}`);
      }
    }
  }
}
console.log(`${count} PDF(s) ready. Comparing…`);

const vitest = spawnSync(process.execPath,
  [path.join(app, "node_modules/vitest/vitest.mjs"), "run", "src/core/services/compare/sampleEvaluation.eval.test.ts", "--silent=false"],
  { cwd: app, stdio: "inherit", env: { ...process.env, EVAL_DIR: root } });
process.exitCode = vitest.status ?? 1;
