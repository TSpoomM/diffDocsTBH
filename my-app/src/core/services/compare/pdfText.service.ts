import type { PDFPageProxy } from "pdfjs-dist";
import type { OcrPageModel } from "@/core/models/compare/ocrPage.model";
import { InkWidth } from "./inkWidth";
import { PdfDocument } from "./pdfDocument";

/** Prefer the PDF text layer; OCR only pages without usable embedded text. */
export class PdfTextService {
  private static readonly SPARSE_TEXT_LENGTH = 120;
  private static readonly MIN_OCR_CONFIDENCE = 70;

  /**
   * Renders the page once and records where each item's ink really ends (see InkWidth), for highlights
   * that cover the whole text. Best effort: without a canvas (tests, a failed render) widths stay as reported.
   */
  private static async addInkWidths(pdfPage: PDFPageProxy, items: NonNullable<OcrPageModel["textItems"]>): Promise<void> {
    if (typeof document === "undefined") return;
    try {
      const viewport = pdfPage.getViewport({ scale: 2 });
      const canvas = document.createElement("canvas");
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      const context = canvas.getContext("2d", { willReadFrequently: true });
      if (!context) return;
      context.fillStyle = "#fff";
      context.fillRect(0, 0, canvas.width, canvas.height);
      await pdfPage.render({ canvas, viewport }).promise;
      const image = context.getImageData(0, 0, canvas.width, canvas.height);
      InkWidth.measure(items.map(item => ({ x: item.x, y: item.y, width: item.width ?? 0, height: item.height ?? 0 })), image)
        .forEach((inkWidth, index) => { if (inkWidth) items[index].inkWidth = inkWidth; });
    } catch {
      // Highlights then follow the reported widths.
    }
  }

  async read(file: File, fallback: (pages: number[]) => Promise<OcrPageModel[]>): Promise<OcrPageModel[]> {
    const task = await PdfDocument.open(await file.arrayBuffer());
    try {
      const doc = await task.promise;
      const pages: OcrPageModel[] = [];
      const needsOcr: number[] = [];
      for (let n = 1; n <= doc.numPages; n++) {
        const pdfPage = await doc.getPage(n);
        const content = await pdfPage.getTextContent();
        const text = content.items.map((item) => "str" in item ? item.str : "").join(" ").replace(/\s+/g, " ").trim();
        const viewport = pdfPage.getViewport({ scale: 1 });
        const textItems = content.items.filter((item) => "str" in item && item.str.trim()).map((item) => ({
          text: "str" in item ? item.str.trim() : "",
          fontName: "fontName" in item ? item.fontName : undefined,
          x: "transform" in item ? item.transform[4] / viewport.width : 0,
          y: "transform" in item ? 1 - (item.transform[5] + item.height) / viewport.height : 0,
          width: "width" in item ? item.width / viewport.width : 0,
          height: "height" in item ? item.height / viewport.height : 0,
        }));
        if (text.length < PdfTextService.SPARSE_TEXT_LENGTH) needsOcr.push(n);
        else await PdfTextService.addInkWidths(pdfPage, textItems);
        pages.push({ page: n, text, textItems, confidence: text ? 100 : 0 });
      }
      if (!needsOcr.length) return pages;
      const ocrPages = new Map((await fallback(needsOcr)).map(page => [page.page, page]));
      return pages.map((page) => {
        const ocrPage = ocrPages.get(page.page);
        if (!ocrPage) return page;
        const embeddedLength = page.text.replace(/[^\p{L}\p{N}]/gu, "").length;
        const ocrLength = ocrPage.text.replace(/[^\p{L}\p{N}]/gu, "").length;
        // A sparse text layer may contain only a header while the page body is scanned.
        // Keep valid embedded text unless OCR confidently recovers substantially more.
        const requiredGain = embeddedLength ? Math.max(10, Math.floor(embeddedLength / 2)) : 0;
        if (!ocrLength || (embeddedLength > 0 &&
          (ocrPage.confidence < PdfTextService.MIN_OCR_CONFIDENCE ||
            ocrLength <= embeddedLength + requiredGain))) return page;
        return { ...ocrPage, textItems: ocrPage.lines?.flatMap(line => line.words.map(word => ({
          text: word.text, ...word.rect,
        }))) };
      });
    } finally {
      await task.destroy();
    }
  }
}
