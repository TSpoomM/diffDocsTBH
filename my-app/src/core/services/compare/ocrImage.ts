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

  /** Average of the channels below this is ink for eraseRules. */
  static readonly RULE_INK = 140;

  /**
   * Erases ruled lines from a cut-out box, in place: a dark run across at least a fifth of its width (an
   * underline, a frame's top or bottom) or down most of its height (a frame's side). Letters are never that
   * long, so they stay. KMTC types each value on an underline touching its letters: read with the line,
   * "PENANG,MALAYSIA" came back "—RENANG MADAYSIA"; without it, right.
   */
  static eraseRules(data: Uint8ClampedArray, width: number, height: number): void {
    const dark = (x: number, y: number) => {
      const i = (y * width + x) * 4;
      return (data[i] + data[i + 1] + data[i + 2]) / 3 < OcrImage.RULE_INK;
    };
    const paper = (x: number, y: number) => {
      const i = (y * width + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = 255;
    };
    // Runs are found on the image as it was, then erased, so a crossing line is found both ways.
    const erase: [number, number][] = [];
    const across = Math.max(40, Math.floor(width * 0.2));
    for (let y = 0; y < height; y++) {
      let start = -1;
      for (let x = 0; x <= width; x++) {
        const on = x < width && dark(x, y);
        if (on && start < 0) start = x;
        if (!on && start >= 0) {
          if (x - start >= across) for (let k = start; k < x; k++) erase.push([k, y]);
          start = -1;
        }
      }
    }
    const down = Math.max(20, Math.floor(height * 0.7));
    for (let x = 0; x < width; x++) {
      let start = -1;
      for (let y = 0; y <= height; y++) {
        const on = y < height && dark(x, y);
        if (on && start < 0) start = y;
        if (!on && start >= 0) {
          if (y - start >= down) for (let k = start; k < y; k++) erase.push([x, k]);
          start = -1;
        }
      }
    }
    for (const [x, y] of erase) paper(x, y);
  }

  /** Ink specks of at most this many pixels are paper (at OcrService.BOX_SCALE: a printed full stop is bigger). */
  static readonly SPECK_MAX = 8;

  /**
   * Erases specks from a cut-out box, in place: groups of touching dark pixels no bigger than `max`. WANHAI
   * prints its BL on a dotted security background; read with the dots, its weight boxes came back empty, and
   * without them "203.360.000" and "201,600. 000".
   */
  static despeckle(data: Uint8ClampedArray, width: number, height: number, max = OcrImage.SPECK_MAX): void {
    const dark = (at: number) => (data[at * 4] + data[at * 4 + 1] + data[at * 4 + 2]) / 3 < OcrImage.RULE_INK;
    const seen = new Uint8Array(width * height);
    const group: number[] = [];
    for (let start = 0; start < width * height; start++) {
      if (seen[start] || !dark(start)) continue;
      group.length = 0;
      const stack = [start];
      seen[start] = 1;
      // The whole group is walked, so a letter is never cut into pieces small enough to pass for specks.
      while (stack.length) {
        const at = stack.pop()!;
        group.push(at);
        const x = at % width, y = (at - x) / width;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx, ny = y + dy;
          if ((dx || dy) && nx >= 0 && ny >= 0 && nx < width && ny < height && !seen[ny * width + nx] && dark(ny * width + nx)) {
            seen[ny * width + nx] = 1;
            stack.push(ny * width + nx);
          }
        }
      }
      if (group.length <= max) for (const at of group) data[at * 4] = data[at * 4 + 1] = data[at * 4 + 2] = 255;
    }
  }
}
