// Copies the Tesseract worker, wasm core and English model into public/ so
// OCR runs fully offline and no document data or model downloads leave the machine.
import { cpSync, mkdirSync, readdirSync } from "node:fs";
import { join } from "node:path";

const out = join("public", "tesseract");
const core = join("node_modules", "tesseract.js-core");

mkdirSync(join(out, "core"), { recursive: true });
mkdirSync(join(out, "lang"), { recursive: true });

for (const file of readdirSync(core)) {
  if (file.startsWith("tesseract-core")) {
    cpSync(join(core, file), join(out, "core", file));
  }
}

cpSync(
  join("node_modules", "tesseract.js", "dist", "worker.min.js"),
  join(out, "worker.min.js"),
);
cpSync(
  join("node_modules", "@tesseract.js-data", "eng", "4.0.0_best_int", "eng.traineddata.gz"),
  join(out, "lang", "eng.traineddata.gz"),
);

// pdf.js image decoders (JBIG2 / CCITT fax scans, JPEG 2000): without them such pages render blank.
const pdfjsWasm = join("public", "pdfjs", "wasm");
mkdirSync(pdfjsWasm, { recursive: true });
cpSync(join("node_modules", "pdfjs-dist", "wasm"), pdfjsWasm, { recursive: true });
