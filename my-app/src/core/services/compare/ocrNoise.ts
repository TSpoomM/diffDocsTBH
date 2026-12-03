/** One OCR'd word: its text, Tesseract's confidence (0-100), and its left / right edge as a share of the page width. */
export type OcrWordBox = { text: string; confidence: number; x0: number; x1: number };

/**
 * Drops what OCR "reads" in stamps, signatures, watermarks and background print rather than in typed
 * text. On a scan, those come out as runs of gibberish (`arsed ESHA`, `lz B88amin © EEL`) that Tesseract
 * itself is unsure of, set apart from the typed words on the same line. A lone low-confidence word
 * inside typed text (WARD read at 25) stays: it is a misread of real content, which the comparison
 * should see. So does a run holding a date, figure or long word, however unsure (`Sep. 08,2026` at 31,
 * `EMAIL :HHVN.IMPORTQHAOHUATIRE.COM`).
 *
 * Tuned on the issued Evergreen OBL of YY.156, where it removed the junk read from the revenue stamps,
 * signatures and fine print and none of the typed box values.
 */
export class OcrNoise {
  /** A gap wider than this (about 2.5 typewriter characters) separates runs on one line. */
  static readonly GAP = 0.03;
  /** Runs averaging less than this are noise. */
  static readonly MIN_CONFIDENCE = 40;

  /**
   * Content no stamp or watermark produces: a figure or date (4+ digits, read with some confidence),
   * or a long word such as an e-mail address (noise comes out as short fragments like `B88amin`).
   */
  private static isData(word: OcrWordBox): boolean {
    return ((word.text.match(/\d/g) ?? []).length >= 4 && word.confidence >= 30) ||
      (word.text.match(/[A-Z0-9]/gi) ?? []).length >= 10;
  }

  /** The words of one line (left to right) worth keeping, in order. */
  static keep<T extends OcrWordBox>(words: T[]): T[] {
    const runs: T[][] = [];
    for (const word of words) {
      const run = runs.at(-1);
      if (run && word.x0 - run[run.length - 1].x1 <= OcrNoise.GAP) run.push(word);
      else runs.push([word]);
    }
    return runs.filter(run => run.some(word => OcrNoise.isData(word)) ||
      run.reduce((sum, word) => sum + word.confidence, 0) / run.length >= OcrNoise.MIN_CONFIDENCE).flat();
  }
}
