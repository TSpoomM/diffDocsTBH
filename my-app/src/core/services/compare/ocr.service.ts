import type { Bbox, Worker } from "tesseract.js";
import { basePathService } from "@/core/services/client/basePath.service";
import { PdfDocument } from "./pdfDocument";
import { OcrImage } from "./ocrImage";
import { OcrNoise } from "./ocrNoise";
import type {
  OcrPageModel,
  OcrProgressModel,
  OcrLineModel,
} from "@/core/models/compare/ocrPage.model";

/** Browser-side OCR: renders PDF pages with pdf.js and reads them with Tesseract (English). */
export class OcrService {
  /** 3 rather than 2: carrier forms use small typewriter text; at 2 digits blur (0576 read as 8576). */
  private static readonly RENDER_SCALE = 3;

  private worker: Worker | null = null;

  async open(): Promise<void> {
    if (this.worker) return;

    const { createWorker } = await import("tesseract.js");

    this.worker = await createWorker("eng", 1, {
      workerPath: OcrService.assetUrl("worker.min.js"),
      corePath: OcrService.assetUrl("core"),
      langPath: OcrService.assetUrl("lang"),
    });
  }

  async close(): Promise<void> {
    const worker = this.worker;

    this.worker = null;
    await worker?.terminate();
  }

  async recognizePdf(
    file: File,
    onProgress: (progress: OcrProgressModel) => void,
    pageNumbers?: number[],
  ): Promise<OcrPageModel[]> {
    const worker = this.worker;

    if (!worker) throw new Error("OCR engine is not open");

    const task = await PdfDocument.open(await file.arrayBuffer());
    const pages: OcrPageModel[] = [];

    try {
      const doc = await task.promise;
      for (const n of pageNumbers ?? Array.from({ length: doc.numPages }, (_, index) => index + 1)) {
        onProgress({ page: n, totalPages: doc.numPages, status: "rendering" });

        const page = await doc.getPage(n);
        const canvas = document.createElement("canvas");
        try {
          const viewport = page.getViewport({ scale: OcrService.RENDER_SCALE });
          canvas.width = Math.ceil(viewport.width);
          canvas.height = Math.ceil(viewport.height);
          await page.render({ canvas, viewport }).promise;
          const context = canvas.getContext?.("2d", { willReadFrequently: true });
          if (context) {
            const image = context.getImageData(0, 0, canvas.width, canvas.height);
            if (OcrImage.inkOnly(image.data)) context.putImageData(image, 0, 0);
            // The carrier's terms and conditions: nothing on it is compared, and it is most of the OCR time.
            if (OcrImage.termsPage(image.data, canvas.width, canvas.height)) {
              pages.push({ page: n, text: "", confidence: 0, lines: [] });
              continue;
            }
          }

          onProgress({
            page: n,
            totalPages: doc.numPages,
            status: "recognizing",
          });

          const { data } = await worker.recognize(canvas, {}, { blocks: true });
          const rect = (box: Bbox) => ({
            x: box.x0 / canvas.width, y: box.y0 / canvas.height,
            width: (box.x1 - box.x0) / canvas.width,
            height: (box.y1 - box.y0) / canvas.height,
          });
          const lines: OcrLineModel[] = (data.blocks ?? []).flatMap((block) =>
            block.paragraphs.flatMap((paragraph) => paragraph.lines.map((line) => {
              let text = "";
              // Stamps, signatures and watermarks read as gibberish runs; leave them out (see OcrNoise).
              const typed = OcrNoise.keep(line.words.filter((word) => word.text.trim()).map((word) => ({
                // No confidence given: trust the word rather than drop it.
                word, text: word.text, confidence: Number.isFinite(word.confidence) ? word.confidence : 100,
                x0: word.bbox.x0 / canvas.width, x1: word.bbox.x1 / canvas.width,
              }))).map((entry) => entry.word);
              const words = typed.map((word) => {
                if (text) text += " ";
                const start = text.length;
                text += word.text.trim();
                return { text: word.text.trim(), start, end: text.length, rect: rect(word.bbox) };
              });
              if (!words.length) return { text, words, rect: rect(line.bbox) };
              // The line box shrinks to what's left, so dropped noise doesn't widen it.
              const left = Math.min(...typed.map((word) => word.bbox.x0));
              const right = Math.max(...typed.map((word) => word.bbox.x1));
              return { text, words, rect: rect({ ...line.bbox, x0: left, x1: right }) };
            })),
          ).filter((line) => line.text);
          pages.push({ page: n, text: lines.length ? lines.map((line) => line.text).join("\n") : data.text,
            confidence: data.confidence, lines });
        } finally {
          canvas.width = 0;
          canvas.height = 0;
          page.cleanup();
        }
      }
      return pages;
    } finally {
      await task.destroy();
    }
  }

  // Everything is served from /public/tesseract (see scripts/copy-ocr-assets.mjs)
  // so documents and models never leave the machine.
  private static assetUrl(path: string): string {
    return new URL(
      basePathService.withBasePath(`/tesseract/${path}`),
      window.location.origin,
    ).href;
  }
}
