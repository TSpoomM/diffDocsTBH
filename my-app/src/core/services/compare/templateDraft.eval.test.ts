import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { TaughtBlForm } from "@/core/models/compare/blForm.model";
import type { OcrPageModel } from "@/core/models/compare/ocrPage.model";
import { BlForms } from "./blForms";
import { CarrierTemplateService } from "./carrierTemplate.service";
import { TemplateDraft } from "./templateDraft";

/**
 * Drafts one carrier template per carrier from the sample jobs already read by `npm run eval -- <folder>`
 * (their <folder>/_dump), and writes <folder>/drafted-forms.json for the forms page's import. Per carrier it
 * uses the first job with an SI and an accepted BL (FINAL). Skipped in the normal test run (no DRAFT_DIR).
 */
const root = process.env.DRAFT_DIR;

const dirs = (folder: string) => existsSync(folder) ? readdirSync(folder, { withFileTypes: true })
  .filter(entry => entry.isDirectory() && !entry.name.startsWith("_") && !entry.name.startsWith(".")).map(entry => entry.name) : [];
const pages = (file: string) => JSON.parse(readFileSync(file, "utf8")) as OcrPageModel[];

describe.skipIf(!root)("carrier template drafts", () => {
  it("drafts a template per carrier and writes drafted-forms.json", () => {
    const dump = path.join(root!, "_dump");
    const forms: TaughtBlForm[] = [];
    const summary: Record<string, string | number>[] = [];
    for (const carrier of dirs(dump)) {
      // The accepted BL (FINAL) of the first job that has one, else the last draft of the first job with a draft.
      const blFile = (name: string) => ["FINAL.json", ...["DRAFT3.json", "DRAFT2.json", "DRAFT1.json"]]
        .find(file => existsSync(path.join(dump, carrier, name, file)));
      const jobs = dirs(path.join(dump, carrier)).filter(name => existsSync(path.join(dump, carrier, name, "SI.json")) && blFile(name));
      const job = jobs.find(name => blFile(name) === "FINAL.json") ?? jobs[0];
      if (!job) {
        summary.push({ carrier, job: "-", regions: 0, failing: "ไม่มีคู่ SI + BL" });
        continue;
      }
      const si = pages(path.join(dump, carrier, job, "SI.json"));
      const bl = pages(path.join(dump, carrier, job, blFile(job)!));
      const form = TemplateDraft.build(si, bl, carrier);
      // A BL of another carrier the reader knows (filed under the wrong folder, or booked through it): saved, it
      // would take that carrier's BLs too. Left out for a person to look at.
      const known = BlForms.carrier(bl).name;
      if (known && known !== form.carrier) {
        summary.push({ carrier, job, regions: 0, saves: `ข้าม: BL นี้เป็นของ ${known}`, failing: "" });
        continue;
      }
      const service = new CarrierTemplateService(si, bl);
      const failing = (form.regions ?? []).filter(region => service.preview(region).checks.some(check => check.status !== "matched"));
      // What the server checks on save: an import must not be turned away.
      let saves = "ok";
      try {
        BlForms.parse(form);
      } catch (error) {
        saves = (error as Error).message;
      }
      forms.push(form);
      summary.push({ carrier, job, bl: blFile(job)!.replace(".json", ""), name: form.carrier, regions: form.regions?.length ?? 0, saves,
        failing: failing.map(region => region.label).join(", ") });
    }
    writeFileSync(path.join(root!, "drafted-forms.json"), JSON.stringify(forms, null, 2));
    console.table(summary);
    expect(forms.length).toBeGreaterThan(0);
  });
});
