import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { TaughtBlForm } from "@/core/models/compare/blForm.model";
import type { OcrPageModel } from "@/core/models/compare/ocrPage.model";
import { SampleEvaluation, type ExpectedEdit, type SampleJob, type WrongFlag } from "./sampleEvaluation";

/**
 * The sample-set evaluation, run by `npm run eval -- <folder>` (scripts/eval/run-samples.mjs), which
 * reads the PDFs to <folder>/_dump first. Skipped in the normal test run (no EVAL_DIR).
 */
const root = process.env.EVAL_DIR;

const dirs = (folder: string) => readdirSync(folder, { withFileTypes: true })
  .filter(entry => entry.isDirectory() && !entry.name.startsWith("_") && !entry.name.startsWith(".")).map(entry => entry.name);
const json = (file: string) => JSON.parse(readFileSync(file, "utf8")) as OcrPageModel[];

/** SI.pdf, DRAFT1.pdf, DRAFT 2.pdf, FINAL.pdf (case and spacing ignored); REVIEW.pdf is the reviewer's marked copy, not compared. */
function job(dir: string, dump: string, carrier: string, name: string): SampleJob | null {
  const files = existsSync(dump) ? readdirSync(dump).filter(file => file.endsWith(".json")) : [];
  const kind = (file: string) => file.replace(/\.json$/, "").toUpperCase().replace(/[\s_-]+/g, "");
  const si = files.find(file => /^SI\d*$/.test(kind(file)));
  if (!si) return null;
  const final = files.find(file => kind(file).startsWith("FINAL"));
  const drafts = files.filter(file => kind(file).startsWith("DRAFT"))
    .sort((a, b) => Number(kind(a).slice(5) || 1) - Number(kind(b).slice(5) || 1));
  const notePath = readdirSync(dir).find(file => /^note\.txt$/i.test(file));
  const expectedPath = path.join(dir, "expected.json");
  const sheet = existsSync(expectedPath) ? JSON.parse(readFileSync(expectedPath, "utf8")) as { edits?: ExpectedEdit[]; wrongFlags?: WrongFlag[] } : null;
  return {
    carrier, job: name, si: json(path.join(dump, si)), final: final ? json(path.join(dump, final)) : null,
    drafts: drafts.map(file => ({ name: file.replace(/\.json$/, ""), pages: json(path.join(dump, file)) })),
    note: notePath ? readFileSync(path.join(dir, notePath), "utf8") : undefined, expected: sheet?.edits, wrongFlags: sheet?.wrongFlags,
  };
}

describe.skipIf(!root)("sample set evaluation", () => {
  it("compares every job and writes report.md / report.json", () => {
    const formsFile = path.join(root!, "forms.json");
    const profile = SampleEvaluation.defaultProfile();
    if (existsSync(formsFile)) profile.blForms = JSON.parse(readFileSync(formsFile, "utf8")) as TaughtBlForm[];
    const evaluation = new SampleEvaluation(profile);
    const reports = dirs(root!).flatMap(carrier => dirs(path.join(root!, carrier)).flatMap(name => {
      const sample = job(path.join(root!, carrier, name), path.join(root!, "_dump", carrier, name), carrier, name);
      return sample ? [evaluation.job(sample)] : [];
    }));
    writeFileSync(path.join(root!, "report.md"), SampleEvaluation.markdown(reports));
    writeFileSync(path.join(root!, "report.json"), JSON.stringify(reports, null, 2));
    console.table(SampleEvaluation.summary(reports));
    const sheets = SampleEvaluation.expectedSummary(reports);
    if (sheets.length) console.table(sheets);
    console.log(`Report: ${path.join(root!, "report.md")}`);
    expect(reports.length).toBeGreaterThan(0);
  }, 300000);
});
