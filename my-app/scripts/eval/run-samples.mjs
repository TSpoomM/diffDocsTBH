// Runs the BL checker over a folder of real jobs and writes report.md / report.json.
//
//   npm run eval -- <samples folder> [--out <folder>]
//
// Two layouts are read, per job folder <folder>/<carrier>/<job>/:
//   flat:      SI.pdf, DRAFT1.pdf, DRAFT2.pdf…, FINAL.pdf, REVIEW.pdf (optional), NOTE.txt (optional)
//   as filed:  si/<any>.pdf, bl/<drafts and the accepted BL>.pdf, edit/<the reviewer's correction requests>.pdf
// In bl/, the accepted BL is the file named FINAL / OBL / "ถูกต้อง"; without one, the highest-numbered draft.
// Each PDF is read once (text layer, or OCR when a page has none) into <out>/_dump/<carrier>/<job>/ under a
// standard name (SI, DRAFT1…, FINAL, EDIT1…) and read again only when the PDF changes. <out> defaults to the
// samples folder; give another one to keep the dumps and reports apart from confidential originals.
// Taught BL forms exported from the forms page can be put in <out>/forms.json; a NOTE.txt in the job folder
// (or in <out>/<carrier>/<job>/) is shown in the report. An expected.json in the job folder is the reviewer's
// edit sheet written down item by item (see ExpectedEdit in sampleEvaluation.ts): the report then measures
// the system against it, the main measure, instead of only the draft-to-final difference.
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const app = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const args = process.argv.slice(2);
const outFlag = args.indexOf("--out");
const out = outFlag >= 0 ? args.splice(outFlag, 2)[1] : null;
const root = args[0] && path.resolve(args[0]);
if (!root || !existsSync(root) || (outFlag >= 0 && !out)) {
  console.error("Usage: npm run eval -- <samples folder> [--out <folder>]");
  process.exit(1);
}
const target = out ? path.resolve(out) : root;
const dumpScript = path.join(app, "scripts/dev/dump-pdf-items.mjs");
const dirs = (folder) => readdirSync(folder, { withFileTypes: true })
  .filter(entry => entry.isDirectory() && !entry.name.startsWith("_") && !entry.name.startsWith(".")).map(entry => entry.name);
const pdfs = (folder) => existsSync(folder) ? readdirSync(folder).filter(name => name.toLowerCase().endsWith(".pdf")) : [];

/** Reads one PDF to JSON; a page with no text layer means a scan, so the file is read again with OCR. */
function dump(pdf, json) {
  if (existsSync(json) && statSync(json).mtimeMs >= statSync(pdf).mtimeMs) return "cached";
  mkdirSync(path.dirname(json), { recursive: true });
  const run = (...extra) => spawnSync(process.execPath, [dumpScript, pdf, json, ...extra], { cwd: app, encoding: "utf8" });
  let result = run();
  if (result.status !== 0) throw new Error(result.stderr || `could not read ${pdf}`);
  const pages = JSON.parse(readFileSync(json, "utf8"));
  if (pages.some(page => !page.textItems.length)) {
    result = run("--ocr");
    if (result.status !== 0) throw new Error(result.stderr || `could not OCR ${pdf}`);
    return "ocr";
  }
  return "text";
}

/** The order of a draft or edit from its name: "DRAFT 2", "1ST DRAFT", "rev1", "แก้ไข 2"; unnumbered first. */
function order(name) {
  const number = name.replace(/\.pdf$/i, "").match(/(\d+)\s*(?:ST|ND|RD|TH)\b|(?:DRAFT|EDIT|REV|AMEND|แก้ไข)\s*(\d+)|^(\d+)/i);
  return Number(number?.[1] ?? number?.[2] ?? number?.[3] ?? 0);
}

/** The job's PDFs under standard names. */
function classify(folder) {
  const files = [];
  if (existsSync(path.join(folder, "si")) || existsSync(path.join(folder, "bl"))) {
    for (const file of pdfs(path.join(folder, "si"))) files.push({ file: path.join("si", file), name: "SI" });
    const bls = pdfs(path.join(folder, "bl"));
    const finalBl = bls.find(file => /FINAL|\bOBL\b|ถูกต้อง/i.test(file)) ??
      (bls.length > 1 ? [...bls].sort((a, b) => order(a) - order(b)).at(-1) : undefined);
    bls.filter(file => file !== finalBl).sort((a, b) => order(a) - order(b) || a.localeCompare(b))
      .forEach((file, index) => files.push({ file: path.join("bl", file), name: `DRAFT${index + 1}` }));
    if (finalBl) files.push({ file: path.join("bl", finalBl), name: "FINAL" });
    pdfs(path.join(folder, "edit")).sort((a, b) => order(a) - order(b) || a.localeCompare(b))
      .forEach((file, index) => files.push({ file: path.join("edit", file), name: `EDIT${index + 1}` }));
  } else {
    for (const file of pdfs(folder)) files.push({ file, name: file.replace(/\.pdf$/i, "").toUpperCase().replace(/[\s_-]+/g, "") });
  }
  return files;
}

let count = 0;
for (const carrier of dirs(root)) {
  for (const job of dirs(path.join(root, carrier))) {
    const folder = path.join(root, carrier, job);
    const files = classify(folder);
    const dumpFolder = path.join(target, "_dump", carrier, job);
    mkdirSync(dumpFolder, { recursive: true });
    writeFileSync(path.join(dumpFolder, "files.json"), JSON.stringify(files, null, 2));
    if (target !== root) {
      mkdirSync(path.join(target, carrier, job), { recursive: true });
      const note = readdirSync(folder).find(file => /^note\.txt$/i.test(file));
      if (note) copyFileSync(path.join(folder, note), path.join(target, carrier, job, "NOTE.txt"));
      if (existsSync(path.join(folder, "expected.json"))) copyFileSync(path.join(folder, "expected.json"), path.join(target, carrier, job, "expected.json"));
    }
    for (const { file, name } of files) {
      try {
        const how = dump(path.join(folder, file), path.join(dumpFolder, `${name}.json`));
        count++;
        if (how !== "cached") console.log(`  ${how.padEnd(5)} ${carrier}/${job}/${file} -> ${name}`);
      } catch (error) {
        console.error(`  FAILED ${carrier}/${job}/${file}: ${error.message}`);
      }
    }
  }
}
console.log(`${count} PDF(s) ready. Comparing…`);

const vitest = spawnSync(process.execPath,
  [path.join(app, "node_modules/vitest/vitest.mjs"), "run", "src/core/services/compare/sampleEvaluation.eval.test.ts", "--silent=false"],
  { cwd: app, stdio: "inherit", env: { ...process.env, EVAL_DIR: target } });
process.exitCode = vitest.status ?? 1;
