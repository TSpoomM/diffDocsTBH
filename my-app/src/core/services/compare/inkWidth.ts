/** A text item as the PDF reports it, in page fractions (0–1). */
export type InkItem = { x: number; y: number; width: number; height: number };

/** A rendered page: RGBA pixels, row by row. */
export type InkImage = { data: Uint8ClampedArray; width: number; height: number };

/**
 * Where a line's ink really ends. Some PDFs report text narrower than it is drawn (MAERSK: an embedded
 * Verdana whose stated widths are about 10% short, so "PACKING: … PALLET" is reported ending before
 * "PALLET"). Highlights drawn from the reported width then stop inside the text. This reads the rendered
 * page to the right of each item: dark pixels continuing without a gap wider than half a character belong
 * to it. It only ever widens, by at most 30%, and stops at the next item on the line or at a ruled line.
 * The reader keeps the reported widths; only the highlights use these.
 */
export class InkWidth {
  /** A pixel this dark is text; grey watermarks ("VERIFY COPY") and coloured print are not. */
  private static readonly DARK = 140;

  private static dark(image: InkImage, px: number, py: number): boolean {
    const at = (py * image.width + px) * 4;
    return image.data[at] < InkWidth.DARK && image.data[at + 1] < InkWidth.DARK && image.data[at + 2] < InkWidth.DARK;
  }

  /** The width of each item as drawn, or undefined where the reported width is right. */
  static measure(items: InkItem[], image: InkImage): (number | undefined)[] {
    return items.map(item => {
      const fontPx = item.height * image.height;
      if (item.width <= 0 || fontPx < 3) return undefined;
      // The glyph band without its bottom edge, where an underline or a box border would sit.
      const top = Math.max(0, Math.floor(item.y * image.height + fontPx * 0.1));
      const bottom = Math.min(image.height, Math.ceil((item.y + item.height) * image.height - fontPx * 0.15));
      const rows = bottom - top;
      if (rows < 2) return undefined;
      const next = Math.min(...items.filter(other => other !== item && other.x > item.x &&
        Math.abs(other.y - item.y) < item.height / 2).map(other => other.x), 1);
      const start = Math.max(0, Math.floor((item.x + item.width) * image.width) - 1);
      const limit = Math.min(image.width, Math.floor(Math.min(item.x + item.width * 1.3, next) * image.width));
      const maxGap = Math.max(2, fontPx * 0.45);
      let last = -1;
      let gap = 0;
      for (let px = start; px < limit; px++) {
        let count = 0;
        for (let py = top; py < bottom; py++) if (InkWidth.dark(image, px, py)) count++;
        if (count >= rows * 0.9) break; // a ruled line, not a letter
        if (count) { last = px; gap = 0; } else if (++gap > maxGap) break;
      }
      if (last < 0) return undefined;
      const width = (last + 1) / image.width - item.x;
      return width > item.width * 1.01 ? width : undefined;
    });
  }
}
