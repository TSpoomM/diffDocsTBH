/**
 * Prepares a rendered scan for OCR. Carrier forms print box titles in colour (green,
 * orange) and get stamped in blue or marked in red; the typed content is black. When a
 * page has colour, keeping only dark, unsaturated pixels removes everything but the
 * typed content, which Tesseract then reads far more accurately (on an Evergreen OBL
 * page confidence rose from 58 to 75 and the box values came out nearly exact).
 */
export class OcrImage {
  /** Darkest channel above this is paper, not ink. */
  static readonly INK_MAX = 110;
  /** Channel spread above this is coloured print or a stamp, not black ink. */
  static readonly INK_SPREAD = 60;
  /** Pages with fewer coloured pixels than this share are left untouched. */
  static readonly COLOURED_SHARE = 0.002;

  /** Rewrites RGBA pixels in place to black ink on white. Returns false (unchanged) for a page without colour. */
  static inkOnly(data: Uint8ClampedArray): boolean {
    let coloured = 0;
    for (let i = 0; i < data.length; i += 4) {
      if (Math.max(data[i], data[i + 1], data[i + 2]) - Math.min(data[i], data[i + 1], data[i + 2]) > OcrImage.INK_SPREAD) coloured++;
    }
    if (coloured / (data.length / 4) < OcrImage.COLOURED_SHARE) return false;
    for (let i = 0; i < data.length; i += 4) {
      const max = Math.max(data[i], data[i + 1], data[i + 2]);
      const ink = max < OcrImage.INK_MAX && max - Math.min(data[i], data[i + 1], data[i + 2]) < OcrImage.INK_SPREAD;
      data[i] = data[i + 1] = data[i + 2] = ink ? 0 : 255;
    }
    return true;
  }
}
