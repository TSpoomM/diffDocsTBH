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
      consignee: "review", notify: "review", // TAX ID added from the SI description
      receipt: "matched", loading: "matched", vessel: "matched", discharge: "matched", delivery: "matched",
      freight: "matched", onboard: "review", originals: "matched", packages: "matched", gross: "matched",
      marks: "matched", description: "review",
    });
  });

  it("names the misspelt shipper town", () => {
    expect(check("shipper")?.diff).toEqual(expect.arrayContaining([{ kind: "missing", text: "SONGKHLA" }, { kind: "extra", text: "SONGKHLLA" }]));
  });

  it("reads the notify box to its end even though the next title carries a symbol in another font", () => {
    expect(check("notify")?.actual).toMatch(/PHAM NHAT MINH TAX ID:3801286363 \*\*$/);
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

  it("finds goods text moved to another box and asks about it, and names the duplicated line", () => {
    const description = check("description");
    expect(description?.note).toContain("*TAX ID:3801286363");
    expect(description?.diff?.filter(part => part.kind === "extra")).toEqual([{ kind: "extra", text: "** EMAIL:HHVN.IMPORT@HAOHUATIRE.COM" }]);
    expect(description?.diff?.some(part => part.kind === "missing")).toBe(false);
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
