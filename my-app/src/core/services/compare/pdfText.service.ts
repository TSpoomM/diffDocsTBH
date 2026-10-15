import type { OcrPageModel } from "@/core/models/compare/ocrPage.model";

/** Prefer the PDF text layer; OCR only pages without usable embedded text. */
export class PdfTextService {
  async read(file: File, fallback: (page: number) => Promise<OcrPageModel[]>): Promise<OcrPageModel[]> {
    const pdfjs = await import("pdfjs-dist");
    pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
    const task = pdfjs.getDocument({ data: await file.arrayBuffer() });
    try {
      const doc = await task.promise;
      const pages: OcrPageModel[] = [];
      let needsOcr = false;
      for (let n = 1; n <= doc.numPages; n++) {
        const pdfPage = await doc.getPage(n);
        const content = await pdfPage.getTextContent();
        const text = content.items.map((item) => "str" in item ? item.str : "").join(" ").replace(/\s+/g, " ").trim();
        const viewport = pdfPage.getViewport({ scale: 1 });
        const textItems = content.items.filter((item) => "str" in item && item.str.trim()).map((item) => ({
          text: "str" in item ? item.str.trim() : "",
          x: "transform" in item ? item.transform[4] / viewport.width : 0,
          y: "transform" in item ? 1 - (item.transform[5] + item.height) / viewport.height : 0,
          width: "width" in item ? item.width / viewport.width : 0,
          height: "height" in item ? item.height / viewport.height : 0,
        }));
        if (text.length < 40) needsOcr = true;
        pages.push({ page: n, text, textItems, confidence: text.length < 40 ? 0 : 100 });
      }
      if (!needsOcr) return pages;
      const ocrPages = await fallback(doc.numPages);
      return pages.map((page, index) => {
        if (page.confidence) return page;
        const ocrPage = ocrPages[index];
        return { ...ocrPage, textItems: ocrPage.lines?.flatMap(line => line.words.map(word => ({
          text: word.text, ...word.rect,
        }))) };
      });
    } finally {
      await task.destroy();
    }
  }
}
