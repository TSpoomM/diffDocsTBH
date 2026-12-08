import { describe, expect, it } from "vitest";
import type { CompareProfile } from "@/core/models/compare/customerProfile.model";
import type { OcrPageModel } from "@/core/models/compare/ocrPage.model";
import { BlFieldExtractorService } from "./blFieldExtractor.service";
import { SI_BL_FIELDS } from "./siBlFields";
import { SiBlComparerService } from "./siBlComparer.service";
// A scanned Evergreen OBL read by OcrService (scale 3, colour removed): see scripts/dev/dump-pdf-items.mjs --ocr.
import blEvergreen from "./__fixtures__/bl-evergreen-yy156-ocr.json";
// SYNTHETIC: the real SI YY.156 was not available. Built in the TBH SI layout (positions and fonts of
// si-tyn088.json) with the values a correct SI for this OBL would carry.
import siYy156 from "./__fixtures__/si-yy156-synthetic.json";

const pages = (json: unknown) => structuredClone(json) as OcrPageModel[];
const edit = (json: unknown, from: string, to: string) => {
  const copy = pages(json);
  const item = copy.flatMap(page => page.textItems ?? []).find(candidate => candidate.text === from);
  if (!item) throw new Error(`fixture has no item "${from}"`);
  item.text = to;
  return copy;
};

/** What the shipping team checks on this customer's Evergreen BLs (the boxes they circle). */
const haohua: CompareProfile = {
  checks: ["shipper", "consignee", "notify", "receipt", "vessel", "loading", "discharge", "delivery",
    "gross", "packages", "onboardNotation", "marks", "description"],
  requiredPhrases: ["14 DAYS FREE DEMURRAGE AND 14 DAYS FREE DETENTION AT DESTINATION"],
};
const run = (si: OcrPageModel[], profile = haohua) =>
  Object.fromEntries(new SiBlComparerService().compare(si, pages(blEvergreen), profile).checks.map(check => [check.id, check]));

describe("scanned Evergreen OBL", () => {
  it("reads each box by its fixed position on the form", () => {
    const reader = new BlFieldExtractorService();
    const doc = reader.read(pages(blEvergreen));
    const value = (id: string) => reader.field(doc, SI_BL_FIELDS.find(field => field.id === id)!)?.run.text;
    expect(doc.template?.carrier).toBe("Evergreen");
    expect(value("consignee")).toMatch(/^HAOHUA \(VIETNAM\) CO\.,LTD LOT .* KHAI WARD ,DONG NAI CITY, VIETNAM TEL/);
    expect(value("receipt")).toMatch(/PENANG, MALAYSIA/);
    expect(value("vessel")).toMatch(/EVER OATH .576-105N/);
    expect(value("discharge")).toBe("HO CHI MINH CATLAI, VIETNAM");
    expect(value("delivery")).toBe("HO CHI MINH CATLAI, VIETNAM");
    expect(value("gross")).toMatch(/203,360\.000 KGS/);
    expect(value("originals")).toBe("THREE (3)");
    expect(value("packages")).toBe("160 PALLETS");
    expect(reader.shippedOnBoard(doc)?.vessel.run.text).toBe("EVER OATH V.0576-105N");
  });

  it("checks every circled item, sending OCR slips to a person instead of calling them conflicts", () => {
    const result = run(pages(siYy156));
    expect(Object.fromEntries(Object.entries(result).map(([id, check]) => [id, check.status]))).toEqual({
      shipper: "review", consignee: "review", notify: "review", // HATYAT, Al18, HAQOHUA: OCR misreads
      receipt: "matched", vessel: "matched", loading: "matched", discharge: "matched", delivery: "matched",
      gross: "matched", packages: "matched", onboardNotation: "matched", marks: "matched",
      description: "matched", // the "*" e-mail lines belong to the party boxes, where "@" read as a letter is an OCR slip
      "phrase-0": "matched",
      // The BL's own checks run whatever the profile lists, and pass on the scan too.
      vesselConsistency: "matched", containerNumbers: "matched", containerTotals: "matched",
    });
    expect(result.notify.note).toContain("OCR");
  });

  it("still reports real differences as conflicts on a scan", () => {
    const wrongPort = run(edit(siYy156, "HO CHI MINH CATLAI, VIETNAM", "HAIPHONG, VIETNAM"));
    expect(wrongPort.discharge.status).toBe("conflict");
    expect(wrongPort.delivery.status).toBe("conflict");
    const wrongVoyage = run(edit(siYy156, "EVER OATH V.0576-105N", "EVER OATH V.0577-105N"));
    expect(wrongVoyage.vessel.status).toBe("conflict");
    expect(wrongVoyage.onboardNotation.status).toBe("conflict");
    expect(run(edit(siYy156, "203,360.000", "203,630.000")).gross.status).toBe("conflict");
    expect(run(edit(siYy156, "PALLETS", "BALES")).packages.status).toBe("matched"); // the count is what is compared
    expect(run(edit(siYy156, "160", "150")).packages.status).toBe("conflict");
  });

  it("reports required wording the BL lacks", () => {
    const result = run(pages(siYy156), { ...haohua, requiredPhrases: ["21 DAYS FREE TIME"] });
    expect(result["phrase-0"].status).toBe("missing");
  });
});
