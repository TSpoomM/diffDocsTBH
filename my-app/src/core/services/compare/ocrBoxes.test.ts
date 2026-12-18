import { describe, expect, it } from "vitest";
import type { TaughtBlForm } from "@/core/models/compare/blForm.model";
import type { OcrPageModel } from "@/core/models/compare/ocrPage.model";
import { OcrBoxes } from "./ocrBoxes";

const word = (text: string, x: number, y: number) => ({ text, x, y, width: text.length * 0.008, height: 0.01 });
/** A scanned page as PdfTextService gives it: OCR lines, and their words as text items without fonts. */
const scan = (items: ReturnType<typeof word>[], text = items.map(item => item.text).join(" ")): OcrPageModel =>
  ({ page: 1, text, confidence: 80, lines: [], textItems: items });

describe("OcrBoxes", () => {
  const box = { page: 1, rect: { x: 0.1, y: 0.3, width: 0.3, height: 0.03 } };

  it("tells a scanned page from one with a text layer", () => {
    expect(OcrBoxes.scanned(scan([word("PORT", 0.1, 0.1)]))).toBe(true);
    expect(OcrBoxes.scanned({ page: 1, text: "PORT", confidence: 100, textItems: [{ ...word("PORT", 0.1, 0.1), fontName: "Courier" }] })).toBe(false);
  });

  it("puts a fuller reading of a box in place of the words the page reading had there", () => {
    const page = scan([word("Port of Loading", 0.1, 0.27), word("A", 0.25, 0.31), word("QINGDAO", 0.6, 0.31)]);
    const fixed = OcrBoxes.replace(page, box, [{ text: "PENANG,MALAYSIA", rect: { x: 0.11, y: 0.305, width: 0.15, height: 0.01 } }]);
    expect(fixed.textItems?.map(item => item.text)).toEqual(["Port of Loading", "QINGDAO", "PENANG,MALAYSIA"]);
    expect(fixed.text).toContain("PENANG,MALAYSIA");
  });

  it("keeps the page as it was when the box reading found less", () => {
    const page = scan([word("PENANG,MALAYSIA", 0.11, 0.305)]);
    expect(OcrBoxes.replace(page, box, [{ text: "PEN", rect: { x: 0.11, y: 0.305, width: 0.03, height: 0.01 } }])).toBe(page);
    expect(OcrBoxes.replace(page, { ...box, page: 2 }, [{ text: "PENANG,MALAYSIA,THAILAND", rect: box.rect }])).toBe(page);
  });

  it("keeps the page's word when the box reads the same spot as no more letters, however different", () => {
    // The page read the figures right; the cut-out box read the same seven characters as letters.
    const page = scan([word("G.W.", 0.11, 0.305), word("44,544.00", 0.15, 0.305)]);
    const misread = [{ text: "G.W.", rect: { x: 0.11, y: 0.305, width: 0.03, height: 0.01 } },
      { text: "AA", rect: { x: 0.15, y: 0.305, width: 0.02, height: 0.01 } }, { text: "BAA", rect: { x: 0.175, y: 0.305, width: 0.025, height: 0.01 } },
      { text: "AN", rect: { x: 0.205, y: 0.305, width: 0.015, height: 0.01 } }];
    expect(OcrBoxes.replace(page, box, misread)).toBe(page);
    expect(OcrBoxes.replace(scan([word("SAMPLE", 0.11, 0.305)]), box, [{ text: "SAMPIE", rect: { x: 0.11, y: 0.305, width: 0.048, height: 0.01 } }]).textItems
      ?.map(item => item.text)).toEqual(["SAMPLE"]);
  });

  it("adds what the box found where the page read nothing, and keeps the page's words elsewhere in the box", () => {
    const page = scan([word("SAMPLE", 0.11, 0.305), word("A", 0.25, 0.305)]);
    const fixed = OcrBoxes.replace(page, box, [{ text: "SAMPIE", rect: { x: 0.11, y: 0.305, width: 0.048, height: 0.01 } },
      { text: "TRADING,CO", rect: { x: 0.2, y: 0.305, width: 0.08, height: 0.01 } }, { text: "LTD", rect: { x: 0.3, y: 0.305, width: 0.024, height: 0.01 } }]);
    expect(fixed.textItems?.map(item => item.text)).toEqual(["SAMPLE", "TRADING,CO", "LTD"]);
  });

  it("re-reads only the template's boxes on scanned pages", () => {
    const form: TaughtBlForm = { carrier: "SAMPLE LINE", keywords: ["SAMPLE LINE CO"], page: 1, boxes: {}, regions: [
      { id: "p", label: "Port of loading", si: { ...box.rect, page: 1 }, bl: { ...box.rect, page: 1 }, rules: [{ kind: "same", ignore: {} }] }] };
    const bl = scan([word("SAMPLE LINE CO", 0.6, 0.02)]);
    const si: OcrPageModel[] = [{ page: 1, text: "PORT", confidence: 100, textItems: [{ ...word("PORT", 0.1, 0.1), fontName: "Bold" }] }];
    const boxes = OcrBoxes.forTemplate(si, [bl], [form]);
    expect(boxes.si).toEqual([]);
    expect(boxes.bl).toEqual([{ page: 1, rect: box.rect }]);
    expect(OcrBoxes.forTemplate(si, [bl], [])).toEqual({ si: [], bl: [] });
  });
});

describe("OcrImage.eraseRules", () => {
  it("erases an underline and a frame side, and keeps letter strokes", async () => {
    const { OcrImage } = await import("./ocrImage");
    const width = 100, height = 30;
    const data = new Uint8ClampedArray(width * height * 4).fill(255);
    const ink = (x: number, y: number) => data.fill(0, (y * width + x) * 4, (y * width + x) * 4 + 3);
    for (let x = 5; x < 95; x++) ink(x, 25); // underline
    for (let y = 0; y < 30; y++) ink(1, y); // frame side
    for (let x = 10; x < 16; x++) ink(x, 10); // a letter's bar
    OcrImage.eraseRules(data, width, height);
    const isInk = (x: number, y: number) => data[(y * width + x) * 4] === 0;
    expect(isInk(50, 25)).toBe(false);
    expect(isInk(1, 15)).toBe(false);
    expect(isInk(12, 10)).toBe(true);
  });

  it("erases specks of a dotted background, and keeps a letter's stroke", async () => {
    const { OcrImage } = await import("./ocrImage");
    const width = 40, height = 20;
    const data = new Uint8ClampedArray(width * height * 4).fill(255);
    const ink = (x: number, y: number) => data.fill(0, (y * width + x) * 4, (y * width + x) * 4 + 3);
    for (let x = 0; x < width; x += 4) for (let y = 0; y < height; y += 4) ink(x, y); // dots of one pixel
    for (let y = 5; y < 15; y++) { ink(21, y); ink(22, y); } // a stroke of 20 pixels
    OcrImage.despeckle(data, width, height);
    const isInk = (x: number, y: number) => data[(y * width + x) * 4] === 0;
    expect(isInk(0, 0)).toBe(false);
    expect(isInk(21, 10)).toBe(true);
  });
});
