import type { PdfMarkup } from "@/core/models/compare/pdfMarkup.model";
import type { PdfNote } from "@/core/models/compare/pdfMarkup.model";
import type { PageRect } from "@/core/models/compare/ocrPage.model";
import { degrees, PDFDocument } from "pdf-lib";

export function layoutPdfNote(ctx: CanvasRenderingContext2D, width: number, height: number, note: PdfNote) {
  const segmenter = new Intl.Segmenter("th", { granularity: "grapheme" });
  const maxWidth = Math.max(1, Math.min(240, width - 8));
  let fontSize = 12;
  let lines: string[] = [];
  while (fontSize >= 4) {
    ctx.font = `${fontSize}px Tahoma, Arial, sans-serif`;
    lines = [];
    for (const paragraph of note.text.split(/\r?\n/)) {
      let line = "";
      for (const { segment } of segmenter.segment(paragraph)) {
        if (line && ctx.measureText(line + segment).width > maxWidth) {
          lines.push(line);
          line = "";
        }
        line += segment;
      }
      lines.push(line);
    }
    if (lines.length * (fontSize + 4) <= height || fontSize === 4) break;
    fontSize--;
  }
  const textWidth = Math.min(width, Math.max(12, ...lines.map((line) => ctx.measureText(line).width)));
  const textHeight = Math.min(height, lines.length * (fontSize + 4));
  const x = Math.max(0, Math.min(note.x * width, width - textWidth));
  const y = Math.max(0, Math.min(note.y * height, height - textHeight));
  return { lines, fontSize, x, y, rect: { x: x / width, y: y / height, width: textWidth / width, height: textHeight / height } };
}

/** Preview and export share this renderer, including Thai text shaping by the browser. */
export function drawPdfMarkup(
  canvas: HTMLCanvasElement, width: number, height: number, markups: PdfMarkup[], scale = 2,
) {
  canvas.width = Math.ceil(width * scale);
  canvas.height = Math.ceil(height * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("ไม่สามารถวาดข้อความบน PDF ได้");
  ctx.scale(scale, scale);
  for (const { difference } of markups) {
    ctx.fillStyle = "rgba(255, 196, 0, 0.3)";
    for (const rect of difference.otherRects ?? []) {
      ctx.fillRect(rect.x * width, rect.y * height, rect.width * width, rect.height * height);
    }
    if (!difference.otherRects?.length && difference.anchor) {
      ctx.fillStyle = "#b91c1c";
      ctx.fillRect(difference.anchor.x * width, difference.anchor.y * height, 10, 3);
    }
  }
  ctx.textBaseline = "top";
  ctx.fillStyle = "#b91c1c";
  const noteRects: { id: string; rect: PageRect }[] = [];
  for (const { id, note } of markups) {
    if (!note?.text.trim()) continue;
    const { lines, fontSize, x, y: top, rect } = layoutPdfNote(ctx, width, height, note);
    noteRects.push({ id, rect });
    let y = top;
    for (const line of lines) {
      ctx.fillText(line, x, y);
      y += fontSize + 4;
    }
  }
  return noteRects;
}

/** Map a displayed-page overlay back onto the PDF's unrotated crop box. */
export function overlayPlacement(crop: { x: number; y: number; width: number; height: number }, angle: number) {
  const rotation = ((angle % 360) + 360) % 360;
  const swap = rotation === 90 || rotation === 270;
  return {
    x: crop.x + (rotation === 90 || rotation === 180 ? crop.width : 0),
    y: crop.y + (rotation === 180 || rotation === 270 ? crop.height : 0),
    width: swap ? crop.height : crop.width,
    height: swap ? crop.width : crop.height,
    rotate: degrees(rotation),
  };
}

export async function exportMarkedPdf(file: File, markups: PdfMarkup[], onProgress: (status: string) => void) {
  const pdf = await PDFDocument.load(await file.arrayBuffer());
  const pages = pdf.getPages();
  await document.fonts.ready;
  for (let i = 0; i < pages.length; i++) {
    const pageMarkups = markups.filter((markup) => markup.difference.page === i + 1);
    if (!pageMarkups.length) continue;
    onProgress(`กำลังบันทึก PDF หน้า ${i + 1}/${pages.length}`);
    const page = pages[i];
    const placement = overlayPlacement(page.getCropBox(), page.getRotation().angle);
    const canvas = document.createElement("canvas");
    try {
      drawPdfMarkup(canvas, placement.width, placement.height, pageMarkups);
      const image = await pdf.embedPng(canvas.toDataURL("image/png"));
      page.drawImage(image, placement);
    } finally {
      canvas.width = 0;
      canvas.height = 0;
    }
    // Let the browser update progress between pages.
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
  }
  return pdf.save();
}
