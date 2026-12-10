// Dev helper: dumps a PDF as OcrPageModel[] JSON, in the same shape PdfTextService
// returns (text-layer items, or OCR word boxes for scanned pages, read the way
// OcrService reads them: rendered at OCR_SCALE, colour removed by inkOnly()).
// Usage: node scripts/dev/dump-pdf-items.mjs <file.pdf> <out.json> [--ocr]
import { readFile, writeFile } from "node:fs/promises";
import * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs";

const [file, out, mode] = process.argv.slice(2);
const doc = await pdfjs.getDocument({ data: new Uint8Array(await readFile(file)),
  wasmUrl: new URL("../../node_modules/pdfjs-dist/wasm/", import.meta.url).href }).promise;
const round = (value) => +value.toFixed(4);
const OCR_SCALE = Number(process.env.OCR_SCALE || 3);
const pages = [];

/** Same rule as OcrService.inkOnly: keep dark, unsaturated pixels when the page has colour. */
function inkOnly(data) {
  let coloured = 0;
  for (let i = 0; i < data.length; i += 4) {
    if (Math.max(data[i], data[i + 1], data[i + 2]) - Math.min(data[i], data[i + 1], data[i + 2]) > 60) coloured++;
  }
  if (coloured / (data.length / 4) < 0.002) return false;
  for (let i = 0; i < data.length; i += 4) {
    const max = Math.max(data[i], data[i + 1], data[i + 2]);
    const ink = max < Number(process.env.INK_MAX || 110) && max - Math.min(data[i], data[i + 1], data[i + 2]) < Number(process.env.INK_SAT || 60);
    data[i] = data[i + 1] = data[i + 2] = ink ? 0 : 255;
  }
  return true;
}

/** Same rule as OcrImage.termsPage: 200+ lines of print on the page means the carrier's terms and conditions, not read. */
function termsPage(data, width, height) {
  let lines = 0;
  for (const [x0, x1] of [[0, width >> 1], [width >> 1, width]]) {
    let inBand = false;
    let bandStart = 0;
    for (let y = 0; y < height; y++) {
      let ink = 0;
      for (let x = x0; x < x1; x++) {
        const i = (y * width + x) * 4;
        if (data[i] < 128 && data[i + 1] < 128 && data[i + 2] < 128) ink++;
      }
      const on = ink > 2 && ink < (x1 - x0) * 0.6;
      if (on && !inBand) { inBand = true; bandStart = y; }
      if (!on && inBand) { inBand = false; if (y - bandStart >= 2) lines++; }
    }
  }
  return lines >= 200;
}

/** Same rule as OcrNoise.keep: drop runs of unsure words set apart on a line (stamps, signatures, watermarks). */
function keepTyped(words, pageWidth) {
  const runs = [];
  for (const word of words) {
    const run = runs.at(-1);
    if (run && (word.bbox.x0 - run.at(-1).bbox.x1) / pageWidth <= 0.03) run.push(word); else runs.push([word]);
  }
  const data = (word) => ((word.text.match(/\d/g) ?? []).length >= 4 && word.confidence >= 30) ||
    (word.text.match(/[A-Z0-9]/gi) ?? []).length >= 10;
  return runs.filter(run => run.some(data) || run.reduce((sum, word) => sum + word.confidence, 0) / run.length >= 40).flat();
}

if (mode === "--ocr") {
  const { createCanvas } = await import("@napi-rs/canvas");
  const { createWorker } = await import("tesseract.js");
  const worker = await createWorker("eng", 1, { langPath: "public/tesseract/lang" });
  for (let n = 1; n <= doc.numPages; n++) {
    const page = await doc.getPage(n);
    const viewport = page.getViewport({ scale: OCR_SCALE });
    const canvas = createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height));
    const context = canvas.getContext("2d");
    await page.render({ canvasContext: context, viewport }).promise;
    const image = context.getImageData(0, 0, canvas.width, canvas.height);
    if (inkOnly(image.data)) context.putImageData(image, 0, 0);
    if (termsPage(image.data, canvas.width, canvas.height)) {
      pages.push({ page: n, text: "", confidence: 0, textItems: [] });
      continue;
    }
    const { data } = await worker.recognize(await canvas.encode("png"), {}, { blocks: true });
    const rect = (b) => ({ x: round(b.x0 / canvas.width), y: round(b.y0 / canvas.height),
      width: round((b.x1 - b.x0) / canvas.width), height: round((b.y1 - b.y0) / canvas.height) });
    const words = (data.blocks ?? []).flatMap(b => b.paragraphs.flatMap(p => p.lines.flatMap(l =>
      keepTyped(l.words.filter(w => w.text.trim()), canvas.width))))
      .map(w => ({ text: w.text.trim(), ...rect(w.bbox) }));
    pages.push({ page: n, text: data.text.replace(/\s+/g, " ").trim(), confidence: data.confidence, textItems: words });
  }
  await worker.terminate();
} else {
  for (let n = 1; n <= doc.numPages; n++) {
    const page = await doc.getPage(n);
    const content = await page.getTextContent();
    const vp = page.getViewport({ scale: 1 });
    const text = content.items.map(i => i.str ?? "").join(" ").replace(/\s+/g, " ").trim();
    const textItems = content.items.filter(i => i.str?.trim()).map(i => ({
      text: i.str.trim(), fontName: i.fontName,
      x: round(i.transform[4] / vp.width), y: round(1 - (i.transform[5] + i.height) / vp.height),
      width: round(i.width / vp.width), height: round(i.height / vp.height),
    }));
    pages.push({ page: n, text, confidence: text ? 100 : 0, textItems });
  }
}
await writeFile(out, JSON.stringify(pages));
console.log(pages.map(p => `page ${p.page}: ${p.textItems.length} items, confidence ${Math.round(p.confidence)}`).join("\n"));
