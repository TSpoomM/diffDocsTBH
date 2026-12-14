import type { Bbox, Worker } from "tesseract.js";
import { basePathService } from "@/core/services/client/basePath.service";
import { PdfDocument } from "./pdfDocument";
import { OcrImage } from "./ocrImage";
import { OcrNoise } from "./ocrNoise";
import { OcrBoxes, type OcrBox, type OcrBoxWord } from "./ocrBoxes";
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

  /** Sharper than a whole page: a box is a few lines, and its small print is what was misread. */
  private static readonly BOX_SCALE = 4;
  /** White paper put around a cut-out box, in pixels at BOX_SCALE. */
  private static readonly BOX_PADDING = 30;

  /**
   * Boxes of a PDF read one by one, each cut out of its page and read as a single block of text (Tesseract's
   * mode 6), which finds words the whole-page reading drops inside printed frames. Words come back placed on
   * the whole page, one list per box in the order given.
   */
  async recognizeBoxes(file: File, boxes: OcrBox[]): Promise<OcrBoxWord[][]> {
    const worker = this.worker;
    if (!worker) throw new Error("OCR engine is not open");
    const read: OcrBoxWord[][] = boxes.map(() => []);
    if (!boxes.length) return read;
    const task = await PdfDocument.open(await file.arrayBuffer());
    await worker.setParameters({ tessedit_pageseg_mode: "6" as never });
    try {
      const doc = await task.promise;
      for (const number of [...new Set(boxes.map(box => box.page))]) {
        if (number < 1 || number > doc.numPages) continue;
        const page = await doc.getPage(number);
        const canvas = document.createElement("canvas");
        try {
          const viewport = page.getViewport({ scale: OcrService.BOX_SCALE });
          canvas.width = Math.ceil(viewport.width);
          canvas.height = Math.ceil(viewport.height);
          await page.render({ canvas, viewport }).promise;
          for (const [index, box] of boxes.entries()) {
            if (box.page !== number) continue;
            const area = OcrBoxes.widened(box.rect);
            // The box with white paper around it (Tesseract reads text touching the edge badly), ruled lines erased.
            const crop = document.createElement("canvas");
            const left = Math.floor(area.x * canvas.width);
            const top = Math.floor(area.y * canvas.height);
            const width = Math.max(1, Math.ceil(area.width * canvas.width));
            const height = Math.max(1, Math.ceil(area.height * canvas.height));
            const pad = OcrService.BOX_PADDING;
            crop.width = width + pad * 2;
            crop.height = height + pad * 2;
            const context = crop.getContext("2d", { willReadFrequently: true });
            if (!context) continue;
            context.fillStyle = "#fff";
            context.fillRect(0, 0, crop.width, crop.height);
            context.drawImage(canvas, left, top, width, height, pad, pad, width, height);
            const image = context.getImageData(pad, pad, width, height);
            OcrImage.inkOnly(image.data);
            OcrImage.eraseRules(image.data, width, height);
            OcrImage.despeckle(image.data, width, height);
            context.putImageData(image, pad, pad);
            const { data } = await worker.recognize(crop, {}, { blocks: true });
            read[index] = (data.blocks ?? []).flatMap(block => block.paragraphs.flatMap(paragraph => paragraph.lines.flatMap(line =>
              OcrNoise.keep(line.words.filter(word => word.text.trim()).map(word => ({
                word, text: word.text, confidence: Number.isFinite(word.confidence) ? word.confidence : 100,
                x0: (left - pad + word.bbox.x0) / canvas.width, x1: (left - pad + word.bbox.x1) / canvas.width,
              }))).map(({ word }) => ({ text: word.text.trim(), rect: {
                x: (left - pad + word.bbox.x0) / canvas.width, y: (top - pad + word.bbox.y0) / canvas.height,
                width: (word.bbox.x1 - word.bbox.x0) / canvas.width, height: (word.bbox.y1 - word.bbox.y0) / canvas.height,
              } })))));
            crop.width = 0;
            crop.height = 0;
          }
        } finally {
          canvas.width = 0;
          canvas.height = 0;
          page.cleanup();
        }
      }
      return read;
    } finally {
      await worker.setParameters({ tessedit_pageseg_mode: "3" as never });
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
