import { describe, expect, it } from "vitest";
import type { OcrPageModel } from "@/core/models/compare/ocrPage.model";
import { BlConsistencyService } from "./blConsistency.service";
import { BlFieldExtractorService } from "./blFieldExtractor.service";
import { SiBlComparerService } from "./siBlComparer.service";
// Real files (see scripts/dev/dump-pdf-items.mjs). The ONE draft names the vessel SINAR BANDUNG in the
// shipped-on-board notation while every other place says SINAR BINTAN.
import confirmed from "./__fixtures__/bl-one-xn214-confirm.json";
import draft from "./__fixtures__/bl-one-xn214-draft1.json";
import evergreen from "./__fixtures__/bl-evergreen-yy156-draft1.json";
import evergreenScan from "./__fixtures__/bl-evergreen-yy156-ocr.json";

const ONE_LINE = "16 SHRINKWRAPPEDS/FCL / FCL/20GP/20640.000KGS/21.000M3";
const pages = (json: unknown) => structuredClone(json) as OcrPageModel[];
/** A copy of a document with the first text item reading `from` (on `page`, if given) changed to `to`. */
const edit = (json: unknown, from: string, to: string, page?: number) => {
  const copy = pages(json);
  const item = copy.filter(entry => !page || entry.page === page).flatMap(entry => entry.textItems ?? []).find(candidate => candidate.text === from);
  if (!item) throw new Error(`fixture has no item "${from}"`);
  item.text = to;
  return copy;
};
/** The BL-only checks, run with no customer profile against the BL itself. */
const checks = (bl: OcrPageModel[]) => Object.fromEntries(new SiBlComparerService().compare(bl, bl).checks
  .filter(check => ["vesselConsistency", "containerNumbers", "containerTotals"].includes(check.id)).map(check => [check.id, check]));

describe("ISO 6346 container check digit", () => {
  it("computes the digit printed on real containers", () => {
    expect(BlConsistencyService.containerCheckDigit("CSQU305438")).toBe(3);
    expect(BlConsistencyService.containerCheckDigit("GCXU226198")).toBe(4);
    expect(BlConsistencyService.containerCheckDigit("EMCU633269")).toBe(5);
  });
});

describe("a BL checked against itself", () => {
  it("passes a correct BL on every count, text layer or scan", () => {
    for (const bl of [confirmed, evergreen, evergreenScan]) {
      const found = checks(pages(bl));
      expect(Object.values(found).map(check => check.status)).toEqual(["matched", "matched", "matched"]);
    }
  });

  it("reads one line per container, with its share of the cargo", () => {
    const lines = new BlConsistencyService().containers(new BlFieldExtractorService().read(pages(evergreen)));
    expect(lines).toHaveLength(10);
    expect(lines[0]).toMatchObject({ number: "EGHU3167210", packages: 16, gross: 20336, cbm: 21 });
  });

  it("flags a vessel named differently on the same voyage, with no SI needed (XN.214 draft 1)", () => {
    const check = checks(pages(draft)).vesselConsistency;
    expect(check.status).toBe("conflict");
    expect(check.expected).toContain("SINAR BINTAN 925S");
    expect(check.actual).toContain("SINAR BANDUNG V.925S");
    expect(check.diff?.filter(part => part.kind !== "same")).toEqual(expect.arrayContaining([
      { kind: "missing", text: "BINTAN" }, { kind: "extra", text: "BANDUNG" },
    ]));
    expect(check.blRectPages).toEqual(expect.arrayContaining([1, 2]));
  });

  it("asks rather than flags a different vessel on a different voyage, which may be a feeder", () => {
    expect(checks(edit(draft, "V.925S", "V.926N", 2)).vesselConsistency.status).toBe("review");
  });

  it("flags the same vessel printed with two voyages", () => {
    expect(checks(edit(confirmed, "925S", "926S", 2)).vesselConsistency.status).toBe("conflict");
  });

  it("names a container number whose check digit is wrong, and the digit it should be", () => {
    const check = checks(edit(confirmed, "GCXU2261984", "GCXU2261985")).containerNumbers;
    expect(check).toMatchObject({ status: "conflict", actual: "GCXU2261985" });
    expect(check.note).toContain("ควรเป็น 4");
  });

  it("flags container weights that don't add up to the BL total", () => {
    const check = checks(edit(confirmed, ONE_LINE, ONE_LINE.replace("20640.000KGS", "20460.000KGS"))).containerTotals;
    expect(check.status).toBe("conflict");
    expect(check.note).toContain("206,220 KGS");
    expect(check.note).toContain("206,400 KGS");
    expect(check.note).not.toContain("หีบห่อ");
  });

  it("marks each container's figures when the totals add up, so the check shows what it added", () => {
    const lines = new BlConsistencyService().containers(new BlFieldExtractorService().read(pages(confirmed)));
    expect(lines.every(line => line.spots.packages.length && line.spots.gross.length && line.spots.cbm.length)).toBe(true);
    const check = checks(pages(confirmed)).containerTotals;
    expect(check.status).toBe("matched");
    // 10 containers x (packages, gross, cbm), plus the BL's own totals.
    expect(check.blRects?.length).toBeGreaterThanOrEqual(30);
  });

  it("runs on every comparison, even for a customer profile that doesn't list it", () => {
    const result = new SiBlComparerService().compare(pages(confirmed), pages(confirmed), { checks: ["shipper"], requiredPhrases: [] });
    expect(result.checks.map(check => check.id)).toEqual(expect.arrayContaining(["vesselConsistency", "containerNumbers", "containerTotals"]));
  });

  it("marks only the package counts when just those don't add up", () => {
    const check = checks(edit(confirmed, ONE_LINE, ONE_LINE.replace("16 SHRINK", "15 SHRINK"))).containerTotals;
    const lines = new BlConsistencyService().containers(new BlFieldExtractorService().read(pages(confirmed)));
    const packageSpots = lines.reduce((sum, line) => sum + line.spots.packages.length, 0);
    expect(check.blRects!.length).toBeLessThan(packageSpots + 10);
  });

  it("flags container package counts that don't add up to the BL total", () => {
    const check = checks(edit(confirmed, ONE_LINE, ONE_LINE.replace("16 SHRINK", "15 SHRINK"))).containerTotals;
    expect(check.status).toBe("conflict");
    expect(check.note).toContain("จำนวนหีบห่อ 10 ตู้รวมกัน 159");
  });

  it("only asks about a sum that differs on a scanned BL, where OCR may have misread a digit", () => {
    const copy = pages(evergreenScan);
    const item = copy[0].textItems!.find(candidate => candidate.text === "20336.000")
      ?? copy[0].textItems!.find(candidate => /^20336/.test(candidate.text));
    if (!item) throw new Error("scan fixture has no per-container weight");
    item.text = item.text.replace("20336", "20386");
    expect(checks(copy).containerTotals.status).toBe("review");
  });
});
