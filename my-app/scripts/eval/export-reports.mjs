// Turns reports people sent from the results page ("ระบบอ่านผิด" / "ระบบไม่ได้แจ้ง"), downloaded as JSON
// from the reports page (/misreads), into evaluation jobs, so every miss is checked on every later run:
//
//   npm run eval:reports -- <folder of downloaded misread-*.json> --out <evaluation folder>
//   npm run eval -- <samples folder> --out <the same evaluation folder>
//
// Each report becomes <out>/<carrier>/report-<id>/ with expected.json (and NOTE.txt), and its documents as
// read go to <out>/_dump/<carrier>/report-<id>/SI.json and DRAFT1.json, where `npm run eval` reads them.
// "ระบบไม่ได้แจ้ง" is an edit the system must catch (expected.json "edits"); "ระบบอ่านผิด" is a flag that
// must not come back the same way ("wrongFlags"). The reports hold real documents: keep <out> on this
// machine, outside the repository (or under the git-ignored src/FileFor100Per).
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const args = process.argv.slice(2);
const outFlag = args.indexOf("--out");
const out = outFlag >= 0 ? args.splice(outFlag, 2)[1] : null;
const source = args[0] && path.resolve(args[0]);
if (!source || !existsSync(source) || !out) {
  console.error("Usage: npm run eval:reports -- <folder of misread-*.json> --out <evaluation folder>");
  process.exit(1);
}

const safe = (name) => String(name || "UNKNOWN").replace(/[^\w.-]+/g, "_");
let count = 0;
for (const file of readdirSync(source).filter(name => /^misread-.*\.json$/i.test(name))) {
  const { report, si, bl } = JSON.parse(readFileSync(path.join(source, file), "utf8"));
  if (!report || !si?.length || !bl?.length) {
    console.error(`  skipped ${file}: not a downloaded report`);
    continue;
  }
  const carrier = safe(report.carrier);
  const job = `report-${report.id}`;
  const dump = path.join(out, "_dump", carrier, job);
  const folder = path.join(out, carrier, job);
  mkdirSync(dump, { recursive: true });
  mkdirSync(folder, { recursive: true });
  writeFileSync(path.join(dump, "SI.json"), JSON.stringify(si));
  writeFileSync(path.join(dump, "DRAFT1.json"), JSON.stringify(bl));
  const missed = String(report.checkId).startsWith("missed-");
  const what = [report.actual && `BL: ${report.actual}`, report.correctValue && `ที่ถูก: ${report.correctValue}`, report.comment]
    .filter(Boolean).join(" · ");
  const sheet = missed ?
    // A flag counts only when it shows the wording the reporter pointed at (spacing ignored).
    { source: `รายงาน #${report.id} ระบบไม่ได้แจ้ง`, edits: [{ draft: "DRAFT1", section: report.checkId.slice("missed-".length), what,
      ...(report.actual ? { find: report.actual.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s*") } : {}) }] } :
    { source: `รายงาน #${report.id} ระบบอ่านผิด`, edits: [],
      wrongFlags: [{ draft: "DRAFT1", checkId: report.checkId, actual: report.actual, what: what || report.checkLabel }] };
  writeFileSync(path.join(folder, "expected.json"), JSON.stringify(sheet, null, 2));
  writeFileSync(path.join(folder, "NOTE.txt"), [`${report.checkLabel} (รายงาน #${report.id} โดย ${report.createdBy})`,
    `SI: ${report.siFile} · BL: ${report.blFile}`, what].filter(Boolean).join("\n"));
  console.log(`  ${carrier}/${job}: ${missed ? "ต้องจับได้" : "ต้องไม่อ่านผิดอีก"} (${report.checkLabel})`);
  count++;
}
console.log(`${count} report(s) written to ${path.resolve(out)}. Run: npm run eval -- <samples folder> --out ${out}`);
