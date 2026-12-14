import { describe, expect, it } from "vitest";
import type { OcrPageModel } from "@/core/models/compare/ocrPage.model";
import { BlFieldExtractorService } from "./blFieldExtractor.service";
import { DocLayoutService } from "./docLayout.service";
import { SI_BL_FIELDS } from "./siBlFields";
import { TemplateRules } from "./templateRules";

// Wording seen on carrier forms; names, addresses and numbers are made up.
const item = (text: string, x: number, y: number, fontName = "Body") => ({ text, x, y, width: text.length * 0.007, height: 0.011, fontName });
const page = (items: ReturnType<typeof item>[]): OcrPageModel =>
  ({ page: 1, text: items.map(entry => entry.text).join("\n"), confidence: 100, textItems: items });
const shipper = SI_BL_FIELDS.find(field => field.id === "shipper")!;

describe("box titles", () => {
  it("reads a numbered title written with a dot as its box ('1. Shipper')", () => {
    expect(DocLayoutService.startsWithAlias("1. Shipper", "SHIPPER")).toBe(true);
    expect(DocLayoutService.startsWithAlias("(2) Shipper / Exporter", "SHIPPER")).toBe(true);
    expect(DocLayoutService.normalize("1.5 MT")).toBe("1 5 MT");
  });

  it("does not take a clause about the shipper for the Shipper box", () => {
    expect(DocLayoutService.startsWithAlias("\"SHIPPER'S PACK LOAD COUNT & SEAL\"", "SHIPPER")).toBe(false);
    expect(DocLayoutService.startsWithAlias("SHIPPER EXPORTER", "SHIPPER")).toBe(true);
  });
});

describe("shipper on a BL that prints no box titles", () => {
  it("finds the SI's shipper typed over several lines, and nothing else", () => {
    const bl = page([
      item("SAMPLE EXPORT CO., LTD.", 0.04, 0.083), item("1 SAMPLE ROAD, SAMPLE CITY,", 0.04, 0.097),
      item("SAMPLE PROVINCE 10000, THAILAND", 0.04, 0.111), item("TO ORDER", 0.04, 0.168),
    ]);
    const reader = new BlFieldExtractorService();
    const value = reader.field(reader.read([bl]), shipper, "SAMPLE EXPORT CO.,LTD. 1 SAMPLE ROAD, SAMPLE CITY, SAMPLE PROVINCE 10000, THAILAND");
    expect(value?.run.text).toBe("SAMPLE EXPORT CO., LTD. 1 SAMPLE ROAD, SAMPLE CITY, SAMPLE PROVINCE 10000, THAILAND");
  });
});

describe("contains, with blanks the SI left for the carrier to fill", () => {
  const ignore = { space: true, punctuation: true, case: true };

  it("lets the BL fill a label the SI left blank", () => {
    const si = "SAMPLE TYRES PO. NUMBER: 1234 DOP: GROSS WT.: 1392 KG. NETT WT.: 1260 KG. LOT NO.: PALLET NO.";
    const bl = "SAMPLE TYRES PO. NUMBER: 1234 DOP: 21-22 OCT 2026 GROSS WT.: 1392 KG. NETT WT.: 1260 KG. LOT NO.: ABC001-ABC016 PALLET NO.: 1-80";
    expect(TemplateRules.containsFilled(si, bl, ignore)).toBe(true);
    expect(TemplateRules.containsFilled("LOT NO. PALLET NO.1-80", "LOT NO. ABC001 PALLET NO.1-80", ignore)).toBe(true);
  });

  it("still flags a value the BL changed, or text the BL dropped", () => {
    const si = "DOP: GROSS WT.: 1392 KG. NETT WT.: 1260 KG.";
    expect(TemplateRules.containsFilled(si, "DOP: 21 OCT 2026 GROSS WT.: 1393 KG. NETT WT.: 1260 KG.", ignore)).toBe(false);
    expect(TemplateRules.containsFilled(si, "DOP: 21 OCT 2026 NETT WT.: 1260 KG.", ignore)).toBe(false);
  });

  it("does not open a gap after a label that has its value", () => {
    expect(TemplateRules.blankLabelPieces("GROSS WT.: 1392 KG. NETT WT.: 1260 KG.")).toEqual(["GROSS WT.: 1392 KG. NETT WT.: 1260 KG."]);
    expect(TemplateRules.blankLabelPieces("DOP: GROSS WT.: 1392 KG.")).toEqual(["DOP:", "GROSS WT.: 1392 KG."]);
  });
});
