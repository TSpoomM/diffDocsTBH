import { describe, expect, it } from "vitest";
import type { OcrPageModel } from "@/core/models/compare/ocrPage.model";
import { SiSectionService } from "./siSection.service";

const item = (text: string, x: number, y: number, fontName: string, width = 0.1) =>
  ({ text, x, y, width, height: 0.012, fontName });

describe("SiSectionService", () => {
  it("finds a heading row by label font and stops before the next divider", () => {
    const page: OcrPageModel = { page: 1, text: "", confidence: 100, textItems: [
      item("CONSIGNEE :", 0.05, 0.15, "bold"),
      item("PORT OF LOADING :", 0.05, 0.27, "bold"),
      item("FREIGHT TERM :", 0.05, 0.32, "bold"),
      item("MARKS", 0.05, 0.35, "bold"),
      item("DESCRIPTION", 0.36, 0.35, "bold"),
      item("WEIGHT", 0.82, 0.35, "bold"),
      item("MIXTURES OF NATURAL RUBBER", 0.05, 0.39, "regular", 0.22),
      item("SHRINKWRAPPED UNITS", 0.4, 0.39, "regular", 0.16),
      item("- - - - - - - - - - - - - - - - - - - -", 0.05, 0.62, "regular", 0.85),
      item("BOOKING NO.", 0.05, 0.67, "regular"),
    ] };

    const sections = new SiSectionService().detect([page]);
    expect(sections.map(section => section.label)).toEqual(["MARKS", "DESCRIPTION", "WEIGHT"]);
    expect(sections[1]).toMatchObject({ page: 1, x: 0.36, y: 0.35, bottom: 0.62 });
    expect(sections[1].left).toBeCloseTo(0.205);
    expect(sections[1].right).toBeCloseTo(0.59);
    expect(sections[1].contentLines).toEqual(["SHRINKWRAPPED UNITS"]);
    expect(sections[0].contentLines).toEqual(["MIXTURES OF NATURAL RUBBER"]);
  });

  it("uses heading words when OCR has no font metadata", () => {
    const page: OcrPageModel = { page: 2, text: "", confidence: 75, textItems: [
      { text: "MARKS", x: 0.05, y: 0.3, width: 0.08 },
      { text: "DESC OF GOODS", x: 0.35, y: 0.3, width: 0.2 },
      { text: "WEIGHT", x: 0.8, y: 0.3, width: 0.1 },
      { text: "RUBBER", x: 0.05, y: 0.4, width: 0.1 },
      { text: "SHRINKWRAPPED UNITS", x: 0.35, y: 0.4, width: 0.2 },
    ] };
    expect(new SiSectionService().detect([page]).map(section => section.label))
      .toEqual(["MARKS", "DESC OF GOODS", "WEIGHT"]);
  });

  it("uses supplied headings to select the right columns despite similar names", () => {
    const page: OcrPageModel = { page: 1, text: "", confidence: 100, textItems: [
      item("PORT OF LOADING :", 0.05, 0.2, "bold"),
      item("MARKS AND NUMBERS", 0.05, 0.35, "bold", 0.2),
      item("DESCRIPTION OF GOODS", 0.36, 0.35, "bold", 0.2),
      item("GROSS WEIGHT", 0.8, 0.35, "bold", 0.15),
      item("RUBBER", 0.05, 0.4, "regular"),
      item("160 SHRINKWRAPPED UNITS", 0.36, 0.4, "regular", 0.2),
      item("201,600 KGS", 0.8, 0.4, "regular"),
    ] };

    const sections = new SiSectionService().detect([page], ["MARKS", "DESC", "WEIGHT"]);
    expect(sections.map(section => [section.expectedLabel, section.label])).toEqual([
      ["MARKS", "MARKS AND NUMBERS"],
      ["DESC", "DESCRIPTION OF GOODS"],
      ["WEIGHT", "GROSS WEIGHT"],
    ]);
    expect(sections[1].contentLines).toEqual(["160 SHRINKWRAPPED UNITS"]);
  });

  it("does not invent a section for an expected heading absent from the page", () => {
    const page: OcrPageModel = { page: 1, text: "", confidence: 100, textItems: [
      item("CONSIGNEE :", 0.05, 0.2, "bold"),
      item("MARKS", 0.05, 0.35, "bold"),
      item("DESCRIPTION", 0.36, 0.35, "bold"),
      item("RUBBER", 0.05, 0.4, "regular"),
    ] };
    expect(new SiSectionService().detect([page], ["BOOKING"]).length).toBe(0);
  });
});
