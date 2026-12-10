import { describe, expect, it } from "vitest";
import type { OcrPageModel } from "@/core/models/compare/ocrPage.model";
import { SiBlComparerService } from "./siBlComparer.service";
// Real files (text layer), dumped with scripts/dev/dump-pdf-items.mjs: SI YY.156 and Evergreen draft 1.
// The draft prints each value a hair below its tiny box title, puts the Gross Weight figure under
// the Measurement column, moves the SI's TAX ID into the consignee box and the marks to page 2.
import draft from "./__fixtures__/bl-evergreen-yy156-draft1.json";
import si from "./__fixtures__/si-yy156.json";

const pages = (json: unknown) => structuredClone(json) as OcrPageModel[];
const compare = () => new SiBlComparerService().compare(pages(si), pages(draft));
const check = (id: string) => compare().checks.find(candidate => candidate.id === id);

describe("SI YY.156 against Evergreen draft 1 (text layer)", () => {
  it("reads every box, including values printed inside the title's line", () => {
    expect(Object.fromEntries(compare().checks.map(entry => [entry.id, entry.status]))).toEqual({
      shipper: "conflict", // SONGKHLLA on the BL
      // TAX ID and e-mail: the SI continues both boxes with "*" under DESCRIPTION, the BL moves TAX ID into
      // the box and continues the e-mail with "*" / "**". Read as one value each, they agree.
      consignee: "matched", notify: "matched",
      receipt: "matched", loading: "matched", vessel: "matched", discharge: "matched", delivery: "matched",
      freight: "matched", onboard: "review", originals: "matched", packages: "matched", gross: "matched",
      // The SI states NETT and asks for an "ON BOARD" date: the BL must print both, customer rules or not.
      net: "missing", onboardNotation: "missing",
      marks: "matched", measurement: "matched", description: "matched",
      vesselConsistency: "matched", containerNumbers: "matched", containerTotals: "matched",
    });
  });

  it("names the misspelt shipper town", () => {
    expect(check("shipper")?.diff).toEqual(expect.arrayContaining([{ kind: "missing", text: "SONGKHLA" }, { kind: "extra", text: "SONGKHLLA" }]));
  });

  it("reads the notify box to its end even though the next title carries a symbol in another font", () => {
    expect(check("notify")?.actual).toMatch(/PHAM NHAT MINH TAX ID:3801286363 \*\*\s+\*\* EMAIL:HHVN\.IMPORT@HAOHUATIRE\.COM$/);
  });

  it("treats CAT LAI and CATLAI as the same words", () => {
    expect(check("discharge")).toMatchObject({ status: "matched", actual: "HO CHI MINH CATLAI, VIETNAM" });
  });

  it("reads gross weight in KGS, not the CBM printed above it", () => {
    expect(check("gross")?.status).toBe("matched");
  });

  it("stops the laden-on-board box at the column edge", () => {
    expect(check("onboard")?.actual).toBe("** NOT FINAL **");
  });

  it("finds marks split between the container list and the attachment page", () => {
    expect(check("marks")?.status).toBe("matched");
  });

  it("leaves the \"*\" continuation of the party boxes out of the goods", () => {
    const description = check("description");
    expect(description?.status).toBe("matched");
    expect(description?.expected).not.toContain("TAX ID");
    expect(check("consignee")?.actual).toMatch(/TAX ID:3801286363 \*\s+\* EMAIL:HHVN\.IMPORT@HAOHUATIRE\.COM$/);
  });

  it("lists the headings it found in both documents, with the text under each", () => {
    const { headings } = compare();
    expect(headings?.reference).toEqual(expect.arrayContaining([
      expect.objectContaining({ title: "PORT OF LOADING", value: "PENANG, MALAYSIA", fieldId: "loading" }),
    ]));
    expect(headings?.bl).toEqual(expect.arrayContaining([
      expect.objectContaining({ title: "(13) Place of Receipt/Date", value: "PENANG, MALAYSIA", fieldId: "receipt" }),
      expect.objectContaining({ title: "(7) Forwarding Agent-References", value: "", fieldId: null }),
    ]));
  });
});
