import type { BlTextNote } from "@/core/models/compare/blTextNote.model";
import { degrees, PDFDocument } from "pdf-lib";

/** Adds only user-entered text as a new image layer over a copy of the BL. */
export class BlTextOverlayService {
  private readonly font = '12px "IBM Plex Sans Thai", Tahoma, Arial, sans-serif';

  private wrap(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
    const segmenter = new Intl.Segmenter("th", { granularity: "grapheme" });
    const lines: string[] = [];
    for (const paragraph of text.split(/\r?\n/)) {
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
    return lines;
  }

  async export(file: File, notes: BlTextNote[]): Promise<Uint8Array> {
    const pdf = await PDFDocument.load(await file.arrayBuffer());
    await document.fonts.ready;
    for (const [index, page] of pdf.getPages().entries()) {
      const pageNotes = notes.filter(note => note.page === index + 1 && note.text.trim());
      if (!pageNotes.length) continue;
      const crop = page.getCropBox();
      const angle = ((page.getRotation().angle % 360) + 360) % 360;
      const swapped = angle === 90 || angle === 270;
      const width = swapped ? crop.height : crop.width;
      const height = swapped ? crop.width : crop.height;
      const canvas = document.createElement("canvas");
      canvas.width = Math.ceil(width * 2);
      canvas.height = Math.ceil(height * 2);
      try {
        const ctx = canvas.getContext("2d");
        if (!ctx) throw new Error("Cannot create PDF text overlay");
        ctx.scale(2, 2);
        ctx.textBaseline = "top";
        ctx.font = this.font;
        for (const note of pageNotes) {
          const x = Math.max(0, Math.min(width - 4, note.x * width));
          const y = Math.max(0, Math.min(height - 4, note.y * height));
          const maxWidth = Math.max(4, Math.min(210, width - x - 4));
          const lines = this.wrap(ctx, note.text, maxWidth);
          const textHeight = lines.length * 16;
          // The white backing hugs the typed text instead of spanning the full wrap width.
          const textWidth = Math.min(maxWidth, Math.max(...lines.map(line => ctx.measureText(line).width)));
          ctx.fillStyle = "#ffffff";
          ctx.fillRect(Math.max(0, x - 2), Math.max(0, y - 2), Math.min(width - x + 2, textWidth + 4),
            Math.min(height - y + 2, textHeight + 4));
          ctx.fillStyle = "#b91c1c";
          lines.forEach((line, lineIndex) => ctx.fillText(line, x, y + lineIndex * 16));
        }
        const image = await pdf.embedPng(canvas.toDataURL("image/png"));
        page.drawImage(image, {
          x: crop.x + (angle === 90 || angle === 180 ? crop.width : 0),
          y: crop.y + (angle === 180 || angle === 270 ? crop.height : 0),
          width, height, rotate: degrees(angle),
        });
      } finally {
        canvas.width = 0;
        canvas.height = 0;
      }
    }
    return pdf.save();
  }
}
