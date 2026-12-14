import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { SampleLibraryService } from "./sampleLibrary.service";

// A made-up sample folder: <carrier>/<job>/si, bl, edit with empty "PDFs".
const root = mkdtempSync(path.join(tmpdir(), "samples-"));
const put = (relative: string, content = "%PDF-1.4") => {
  mkdirSync(path.dirname(path.join(root, relative)), { recursive: true });
  writeFileSync(path.join(root, relative), content);
};
put("ACME/101/si/SI 101.pdf");
put("ACME/101/bl/DRAFT 2.pdf");
put("ACME/101/bl/Draft 1.pdf");
put("ACME/101/bl/FINAL DRAFT.pdf");
put("ACME/101/edit/edit 1.pdf");
put("ACME/101/NOTE.txt", "SI ผิดเองที่ Port of loading");
put("ACME/102/si/SI 102.pdf");
put("secret.pdf");
mkdirSync(path.join(root, "EMPTY"), { recursive: true });
afterAll(() => rmSync(root, { recursive: true, force: true }));

const library = new SampleLibraryService(root);

describe("sample jobs on this machine", () => {
  it("names each job's files as the evaluation does, and leaves out empty folders", () => {
    const jobs = library.list();
    expect(jobs.map(job => `${job.carrier}/${job.job}`)).toEqual(["ACME/101", "ACME/102"]);
    expect(jobs[0].files.map(file => [file.name, file.path])).toEqual([
      ["SI", "ACME/101/si/SI 101.pdf"], ["DRAFT1", "ACME/101/bl/Draft 1.pdf"], ["DRAFT2", "ACME/101/bl/DRAFT 2.pdf"],
      ["FINAL", "ACME/101/bl/FINAL DRAFT.pdf"], ["EDIT1", "ACME/101/edit/edit 1.pdf"]]);
    expect(jobs[0].note).toBe("SI ผิดเองที่ Port of loading");
  });

  it("serves a PDF inside the folder and nothing outside it", () => {
    expect(library.read("ACME/101/si/SI 101.pdf").fileName).toBe("SI 101.pdf");
    for (const bad of ["../outside.pdf", "ACME/101/NOTE.txt", path.join(root, "..", "x.pdf"), "ACME/../../x.pdf", "ACME/101/si/none.pdf"]) {
      expect(() => library.read(bad)).toThrow("ไม่พบไฟล์ตัวอย่างนี้");
    }
  });

  it("takes the highest-numbered BL as accepted when none is named FINAL", () => {
    expect(SampleLibraryService.classify([], ["DRAFT 1.pdf", "DRAFT 3.pdf", "DRAFT 2.pdf"], []).map(file => `${file.name}:${file.fileName}`))
      .toEqual(["DRAFT1:DRAFT 1.pdf", "DRAFT2:DRAFT 2.pdf", "FINAL:DRAFT 3.pdf"]);
  });
});
