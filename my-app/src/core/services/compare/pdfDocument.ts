import { basePathService } from "@/core/services/client/basePath.service";

/**
 * Opens a PDF with pdf.js in the browser. pdf.js 5 decodes JBIG2 / CCITT fax scans and JPEG 2000 images with
 * WebAssembly it loads from `wasmUrl`; without it those pages render blank (a scanned KMTC BL came out white).
 * The decoders are served from /public/pdfjs/wasm (see scripts/copy-ocr-assets.mjs), so nothing leaves the machine.
 */
export class PdfDocument {
  static async open(data: ArrayBuffer | Uint8Array) {
    // pdf.js touches browser globals on import, so load it lazily.
    const pdfjs = await import("pdfjs-dist");
    pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
    // No page origin (tests with a stubbed pdf.js): open without the decoders.
    const wasmUrl = typeof window === "undefined" ? undefined :
      new URL(basePathService.withBasePath("/pdfjs/wasm/"), window.location.origin).href;
    return pdfjs.getDocument({ data, wasmUrl });
  }
}
