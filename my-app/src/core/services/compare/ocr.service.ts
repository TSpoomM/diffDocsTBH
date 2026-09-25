import type { Worker } from "tesseract.js";
import type {
  OcrPageModel,
  OcrProgressModel,
} from "@/src/core/models/compare/ocrPage.model";

/** Browser-side OCR: renders PDF pages with pdf.js and reads them with Tesseract (English). */
export class OcrService {
  private static readonly RENDER_SCALE = 2;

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
  ): Promise<OcrPageModel[]> {
    const worker = this.worker;

    if (!worker) throw new Error("OCR engine is not open");

    // pdf.js touches browser globals on import, so load it lazily.
    const pdfjs = await import("pdfjs-dist");

    pdfjs.GlobalWorkerOptions.workerSrc = new URL(
      "pdfjs-dist/build/pdf.worker.min.mjs",
      import.meta.url,
    ).toString();

    const task = pdfjs.getDocument({ data: await file.arrayBuffer() });
    const doc = await task.promise;
    const pages: OcrPageModel[] = [];

    try {
      for (let n = 1; n <= doc.numPages; n++) {
        onProgress({ page: n, totalPages: doc.numPages, status: "rendering" });

        const page = await doc.getPage(n);
        const viewport = page.getViewport({ scale: OcrService.RENDER_SCALE });
        const canvas = document.createElement("canvas");

        canvas.width = Math.ceil(viewport.width);
        canvas.height = Math.ceil(viewport.height);
        await page.render({ canvas, viewport }).promise;

        onProgress({
          page: n,
          totalPages: doc.numPages,
          status: "recognizing",
        });

        const { data } = await worker.recognize(canvas);

        pages.push({ page: n, text: data.text, confidence: data.confidence });

        canvas.width = 0;
        canvas.height = 0;
        page.cleanup();
      }
    } finally {
      await task.destroy();
    }

    return pages;
  }

  // Everything is served from /public/tesseract (see scripts/copy-ocr-assets.mjs)
  // so documents and models never leave the machine.
  private static assetUrl(path: string): string {
    return new URL(
      `${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/tesseract/${path}`,
      window.location.origin,
    ).href;
  }
}
