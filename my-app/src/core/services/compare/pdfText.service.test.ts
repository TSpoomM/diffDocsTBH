import { beforeEach, describe, expect, it, vi } from "vitest";
import type { OcrPageModel } from "@/core/models/compare/ocrPage.model";
import { PdfTextService } from "./pdfText.service";

const { getDocument } = vi.hoisted(() => ({ getDocument: vi.fn() }));
vi.mock("pdfjs-dist", () => ({ GlobalWorkerOptions: {}, getDocument }));

const file = { arrayBuffer: async () => new ArrayBuffer(0) } as File;
const item = (str: string) => ({ str, transform: [1, 0, 0, 1, 10, 20], width: 50, height: 10 });

function mockPdf(texts: string[]) {
  getDocument.mockReturnValue({
    promise: Promise.resolve({
      numPages: texts.length,
      getPage: async (page: number) => ({
        getTextContent: async () => ({ items: texts[page - 1] ? [item(texts[page - 1])] : [] }),
        getViewport: () => ({ width: 100, height: 100 }),
      }),
    }),
    destroy: vi.fn().mockResolvedValue(undefined),
  });
}

describe("PdfTextService", () => {
  beforeEach(() => getDocument.mockReset());

  it("OCRs only sparse pages and uses a confident scan with more content", async () => {
    mockPdf(["A complete digital page with enough text to exceed the sparse page threshold and keep its original text layer intact even when another page needs OCR. More text here.", "Invoice header"]);
    const fallback = vi.fn(async (pages: number[]): Promise<OcrPageModel[]> => {
      expect(pages).toEqual([2]);
      return [{ page: 2, text: "Invoice header and a full scanned body with the cargo description and quantity", confidence: 90,
        lines: [{ text: "Cargo", rect: { x: 0.1, y: 0.2, width: 0.1, height: 0.02 }, words: [
          { text: "Cargo", start: 0, end: 5, rect: { x: 0.1, y: 0.2, width: 0.1, height: 0.02 } },
        ] }] }];
    });

    const pages = await new PdfTextService().read(file, fallback);
    expect(fallback).toHaveBeenCalledOnce();
    expect(pages[0].text).toContain("A complete digital page");
    expect(pages[1].text).toContain("full scanned body");
    expect(pages[1].textItems?.[0]).toEqual({ text: "Cargo", x: 0.1, y: 0.2, width: 0.1, height: 0.02 });
  });

  it("keeps readable embedded text when OCR is weak or adds little content", async () => {
    mockPdf(["SHORT INVOICE", "ORDER NUMBER"]);
    const pages = await new PdfTextService().read(file, async () => [
      { page: 1, text: "Longer text that was read with low confidence", confidence: 45 },
      { page: 2, text: "ORDER NUMBER 1", confidence: 95 },
    ]);
    expect(pages.map(page => page.text)).toEqual(["SHORT INVOICE", "ORDER NUMBER"]);
    expect(pages[0].textItems?.[0].text).toBe("SHORT INVOICE");
  });

  it("uses OCR for a scanned page without a text layer", async () => {
    mockPdf([""]);
    const pages = await new PdfTextService().read(file, async () => [
      { page: 1, text: "BL 23", confidence: 45 },
    ]);
    expect(pages[0].text).toBe("BL 23");
  });
});
