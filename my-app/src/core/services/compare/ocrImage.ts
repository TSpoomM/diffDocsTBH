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

  /** Lines of print on a page (both halves counted) from which it is the back of a BL, not its face. */
  static readonly TERMS_LINES = 200;

  /**
   * The carrier's terms and conditions (the back of a scanned BL): two columns of tiny print, around 300
   * lines on the page against 50-120 on a BL face or a marked-up edit sheet. Nothing on it is compared,
   * and reading it took 70 of the 77 seconds OCR spent on a 3-page KMTC draft, so it is not read.
   * Counts the bands of rows holding ink, separated by blank rows, in each half of the page.
   */
  static termsPage(data: Uint8ClampedArray, width: number, height: number): boolean {
    return OcrImage.printLines(data, width, height) >= OcrImage.TERMS_LINES;
  }

  /** Bands of rows holding ink, separated by blank rows, in each half of the page (a ruled line is not one). */
  static printLines(data: Uint8ClampedArray, width: number, height: number): number {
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
        // A ruled line across the half is not a line of print.
        const on = ink > 2 && ink < (x1 - x0) * 0.6;
        if (on && !inBand) { inBand = true; bandStart = y; }
        if (!on && inBand) {
          inBand = false;
          if (y - bandStart >= 2) lines++;
        }
      }
    }
    return lines;
  }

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
