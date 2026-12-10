import { describe, expect, it } from "vitest";
import type { OcrPageModel } from "@/core/models/compare/ocrPage.model";
import { SiBlComparerService } from "./siBlComparer.service";
// Text items dumped from real PDFs with scripts/dev/dump-pdf-items.mjs (Evergreen is a scan, read by OCR).
import blOne from "./__fixtures__/bl-one-xn214.json";
import siXn214 from "./__fixtures__/si-xn214.json";
import siTyn088 from "./__fixtures__/si-tyn088.json";

const pages = (json: unknown) => structuredClone(json) as OcrPageModel[];
/** A copy of a document with one text item's wording changed. */
const edit = (json: unknown, from: string, to: string) => {
  const copy = pages(json);
  const item = copy.flatMap(page => page.textItems ?? []).find(candidate => candidate.text === from);
  if (!item) throw new Error(`fixture has no item "${from}"`);
  item.text = to;
  return copy;
};
const statuses = (si: OcrPageModel[], bl: OcrPageModel[]) =>
  Object.fromEntries(new SiBlComparerService().compare(si, bl).checks.map(check => [check.id, check.status]));
const find = (si: OcrPageModel[], bl: OcrPageModel[], id: string) =>
  new SiBlComparerService().compare(si, bl).checks.find(check => check.id === id);

describe("SI to BL comparison (BL is the reference)", () => {
  it("reads every field from its own box on a ONE draft BL and flags only real differences", () => {
    expect(statuses(pages(siXn214), pages(blOne))).toEqual({
      shipper: "matched", consignee: "matched", notify: "matched", receipt: "matched", loading: "matched",
      vessel: "matched", discharge: "matched", delivery: "matched", freight: "matched", onboard: "review",
      originals: "matched", booking: "matched", packages: "matched", gross: "matched", net: "matched",
      onboardNotation: "matched", marks: "review", measurement: "matched", description: "matched",
      vesselConsistency: "matched", containerNumbers: "matched", containerTotals: "matched",
    });
  });

  it("asks a person to confirm a later on-board date, showing the BL value and where it is", () => {
    const check = find(pages(siXn214), pages(blOne), "onboard");
    expect(check).toMatchObject({ status: "review", expected: "2 7 MAR 2026", actual: "28 MAR 2026", blPage: 1 });
    expect(check?.siRects?.length).toBeGreaterThan(0);
    expect(check?.blRects?.length).toBeGreaterThan(0);
  });

  it("diffs marks word by word and points at the BL-only words", () => {
    const check = find(pages(siXn214), pages(blOne), "marks");
    expect(check?.diff?.filter(part => part.kind !== "same")).toEqual([{ kind: "extra", text: "09-10 MAR 2026" }]);
    expect(check?.blRectPages).toEqual(expect.arrayContaining([2]));
  });

  it("follows the description onto BL page 2 without picking up other boxes", () => {
    const check = find(pages(siXn214), pages(blOne), "description");
    expect(check?.actual).toMatch(/^160 SHRINKWRAPPED UNITS MIXTURES OF NATURAL RUBBER/);
    expect(check?.actual).not.toMatch(/SHIPPED ON BOARD|DEMURRAGE|CONTINUED/);
    expect(check?.blRectPages?.every(page => page === 2)).toBe(true);
  });

  it("catches a changed word inside a long description and names it", () => {
    const check = find(edit(siXn214, "ORIGIN: THAILAND", "ORIGIN: MALAYSIA"), pages(blOne), "description");
    expect(check?.status).toBe("conflict");
    expect(check?.diff?.filter(part => part.kind !== "same")).toEqual([
      { kind: "extra", text: "THAILAND" }, { kind: "missing", text: "MALAYSIA" },
    ]);
  });

  it("compares a port against the port box, not anywhere 'THAILAND' appears", () => {
    expect(find(edit(siXn214, "SONGKHLA, THAILAND", "BANGKOK, THAILAND"), pages(blOne), "loading")).toMatchObject({
      status: "conflict", actual: "SONGKHLA, THAILAND",
    });
  });

  it("compares numbers by value, so 6,400 is not found inside 206400", () => {
    expect(find(edit(siXn214, "206,400.000", "6,400.000"), pages(blOne), "gross")?.status).toBe("conflict");
  });

  it("marks only the SI value the shipped-on-board line got wrong, and says it is the SI's vessel", () => {
    const wrongVessel = find(edit(siXn214, "SINAR BINTAN V.925S", "SINAR BINTAN V.926S"), pages(blOne), "onboardNotation");
    const right = find(pages(siXn214), pages(blOne), "onboardNotation");
    expect(wrongVessel).toMatchObject({ status: "conflict", siLabel: "Shipped on board notation ← Vessel ใน SI" });
    expect(right?.siLabel).toBe("Shipped on board notation ← Vessel / Port of loading ใน SI");
    expect(wrongVessel!.siRects!.length).toBeLessThan(right!.siRects!.length);
  });

  it("does not treat a different vessel or voyage as equal", () => {
    expect(find(edit(siXn214, "SINAR BINTAN V.925S", "SINAR BINTAN V.926S"), pages(blOne), "vessel")?.status).toBe("conflict");
  });

  it("reads the SI consignee in full, including lines that contain a colon", () => {
    expect(find(pages(siTyn088), pages(blOne), "consignee")?.expected).toMatch(/CHINA TEL: 86-517-83185052 FAX: 86-517-83185101$/);
  });

  it("reports an empty BL box as missing and points at the box", () => {
    const si: OcrPageModel[] = [{ page: 1, text: "", confidence: 100, textItems: [
      { text: "CONSIGNEE :", x: 0.05, y: 0.14, width: 0.09, height: 0.012, fontName: "bold" },
      { text: "TO ORDER", x: 0.05, y: 0.155, width: 0.07, height: 0.012, fontName: "regular" },
    ] }];
    const bl: OcrPageModel[] = [{ page: 1, text: "", confidence: 100, textItems: [
      { text: "CONSIGNEE", x: 0.05, y: 0.15, width: 0.05, height: 0.006, fontName: "label" },
      { text: "NOTIFY PARTY", x: 0.05, y: 0.24, width: 0.06, height: 0.006, fontName: "label" },
      { text: "SHANGHAI CMI", x: 0.05, y: 0.25, width: 0.1, height: 0.012, fontName: "value" },
    ] }];
    expect(find(si, bl, "consignee")).toMatchObject({ status: "missing", blPage: 1, actual: "" });
  });
});
