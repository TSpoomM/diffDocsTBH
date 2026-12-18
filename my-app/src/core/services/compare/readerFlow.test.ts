import { describe, expect, it } from "vitest";
import type { OcrPageModel } from "@/core/models/compare/ocrPage.model";
import { BlFieldExtractorService } from "./blFieldExtractor.service";
import { DocLayoutService } from "./docLayout.service";
import { SiBlComparerService } from "./siBlComparer.service";
import { SiFieldExtractorService } from "./siFieldExtractor.service";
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

describe("shipper box on a scan", () => {
  // OCR items: one per word, no font.
  const word = (text: string, x: number, y: number, width = text.length * 0.007, height = 0.008) => ({ text, x, y, width, height });
  const scan = (items: ReturnType<typeof word>[]): OcrPageModel =>
    ({ page: 1, text: items.map(entry => entry.text).join(" "), confidence: 80, textItems: items });
  const words = (line: string, x: number, y: number) => line.split(" ").reduce<ReturnType<typeof word>[]>((list, text) => {
    const last = list.at(-1);
    return [...list, word(text, last ? last.x + last.width + 0.006 : x, y)];
  }, []);

  it("keeps out the right-hand column whose title OCR missed, and ends at the next party's garbled title", () => {
    const bl = scan([
      word("SHIPPER", 0.03, 0.038), ...words("SAMPLE EXPORT CO., LTD.", 0.026, 0.05), word("PAGE1", 0.88, 0.05),
      ...words("1 SAMPLE ROAD,", 0.026, 0.061), word("WAYBILL", 0.6, 0.059), ...words("SAMPLE CITY 10000,", 0.026, 0.072),
      ...words("NON NEGOTIABLE", 0.55, 0.08), ...words("THAILAND", 0.026, 0.083), ...words("CONSIGNEE (1h 51.1 noise", 0.03, 0.1),
      ...words("TO ORDER", 0.026, 0.112),
    ]);
    const reader = new BlFieldExtractorService();
    expect(reader.field(reader.read([bl]), shipper)?.run.text).toBe("SAMPLE EXPORT CO., LTD. 1 SAMPLE ROAD, SAMPLE CITY 10000, THAILAND");
  });

  it("reads 'Consignor' as the shipper's box", () => {
    const bl = page([item("Consignor", 0.03, 0.039, "Title"), item("SAMPLE EXPORT CO., LTD.", 0.03, 0.052),
      item("1 SAMPLE ROAD", 0.03, 0.063), item("Consignee", 0.03, 0.15, "Title"), item("TO ORDER", 0.03, 0.163)]);
    const reader = new BlFieldExtractorService();
    expect(reader.field(reader.read([bl]), shipper)?.run.text).toBe("SAMPLE EXPORT CO., LTD. 1 SAMPLE ROAD");
  });
});

describe("e-mail cut short, on a scan", () => {
  const word = (text: string, x: number, y: number, width: number, height = 0.006) => ({ text, x, y, width, height });
  const scan = (items: ReturnType<typeof word>[], pageNo = 1): OcrPageModel =>
    ({ page: pageNo, text: items.map(entry => entry.text).join(" "), confidence: 80, textItems: items });
  const si = scan([word("SHIPPING", 0.4, 0.02, 0.06), word("INSTRUCTION", 0.47, 0.02, 0.08), word("CONSIGNEE", 0.05, 0.1, 0.06)]);
  const emails = (bl: OcrPageModel) => new SiBlComparerService().compare([si], [bl]).checks.filter(check => check.id.startsWith("email-"));
  const bl = (ending: ReturnType<typeof word>[]) => scan([word("BILL", 0.4, 0.02, 0.03), word("OF", 0.44, 0.02, 0.02), word("LADING", 0.47, 0.02, 0.05),
    word("SAMPLE.DESK.", 0.29, 0.591, 0.129), word("TEAM@EXAMPLE", 0.422, 0.591, 0.091), ...ending]);

  it("takes the ending OCR read apart from its dot as the domain", () => {
    expect(emails(bl([word(".", 0.517, 0.5958, 0.002, 0.0008), word("COM", 0.522, 0.591, 0.023)]))).toEqual([]);
  });

  it("still flags an address with no ending", () => {
    expect(emails(bl([word("TEL", 0.6, 0.591, 0.02)])).map(check => check.actual)).toEqual(["TEAM@EXAMPLE"]);
  });
});

describe("SI value that starts with its heading's word", () => {
  it("reads 'FREIGHT COLLECT' beside 'FREIGHT TERM :', not the line under it", () => {
    const si = page([
      item("DESTINATION :", 0.048, 0.296, "Title"), item("SAMPLE PORT", 0.212, 0.296, "Value"),
      item("FREIGHT TERM :", 0.048, 0.313, "Title"), item("FREIGHT COLLECT", 0.212, 0.313, "Value"),
      item("MARKS", 0.048, 0.345, "Title"), item("- - - - - - - - - - - - - - -", 0.048, 0.362, "Value"),
    ]);
    const reader = new SiFieldExtractorService();
    expect(reader.field(reader.read([si]), SI_BL_FIELDS.find(field => field.id === "freight")!)?.run.text).toBe("FREIGHT COLLECT");
  });
});

describe("freight term on the BL", () => {
  it("reads 'FREIGHT TO COLLECT' as collect", () => {
    const reader = new BlFieldExtractorService();
    const bl = page([item("SAID TO CONTAIN", 0.4, 0.2), item("FREIGHT TO COLLECT", 0.4, 0.3)]);
    expect(reader.field(reader.read([bl]), SI_BL_FIELDS.find(field => field.id === "freight")!)?.run.text).toBe("COLLECT");
  });
});
