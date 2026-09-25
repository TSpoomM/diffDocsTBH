import type { Worker } from "tesseract.js";
import type { OcrPage } from "@/lib/compare";

export type OcrProgress = {
  page: number;
  totalPages: number;
  status: string;
};

const RENDER_SCALE = 2;

// Everything is served from /public/tesseract (see scripts/copy-ocr-assets.mjs)
// so documents and models never leave the machine.
const assetUrl = (path: string) =>
  new URL(
    `${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/tesseract/${path}`,
    window.location.origin,
  ).href;

export const createOcrWorker = async (
  onStatus?: (status: string, fraction: number) => void,
): Promise<Worker> => {
  const { createWorker } = await import("tesseract.js");

  return createWorker("eng", 1, {
    workerPath: assetUrl("worker.min.js"),
    corePath: assetUrl("core"),
    langPath: assetUrl("lang"),
    logger: (m) => onStatus?.(m.status, m.progress),
  });
};

export const ocrPdf = async (
  worker: Worker,
  file: File,
  onProgress: (p: OcrProgress) => void,
): Promise<OcrPage[]> => {
  // pdf.js touches browser globals on import, so load it lazily.
  const pdfjs = await import("pdfjs-dist");

  pdfjs.GlobalWorkerOptions.workerSrc = new URL(
    "pdfjs-dist/build/pdf.worker.min.mjs",
    import.meta.url,
  ).toString();

  const task = pdfjs.getDocument({ data: await file.arrayBuffer() });
  const doc = await task.promise;
  const pages: OcrPage[] = [];

  try {
    for (let n = 1; n <= doc.numPages; n++) {
      onProgress({
        page: n,
        totalPages: doc.numPages,
        status: "rendering",
      });

      const page = await doc.getPage(n);
      const viewport = page.getViewport({ scale: RENDER_SCALE });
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
};
