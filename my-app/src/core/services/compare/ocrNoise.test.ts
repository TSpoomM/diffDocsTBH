import { describe, expect, it } from "vitest";
import { OcrNoise, type OcrWordBox } from "./ocrNoise";

// Lines as Tesseract read them on the issued Evergreen OBL of YY.156: [text, confidence, left, right].
const line = (...words: [string, number, number, number][]): OcrWordBox[] =>
  words.map(([text, confidence, x0, x1]) => ({ text, confidence, x0, x1 }));
const kept = (words: OcrWordBox[]) => OcrNoise.keep(words).map(word => word.text).join(" ");

describe("OcrNoise", () => {
  it("drops gibberish read from a revenue stamp beside the shipper box", () => {
    expect(kept(line(["SONGKHLA", 91, 0.028, 0.131], ["90110,", 96, 0.143, 0.218], ["THAILAND", 96, 0.229, 0.333],
      ["arsed", 9, 0.752, 0.801], ["ESHA", 28, 0.812, 0.86]))).toBe("SONGKHLA 90110, THAILAND");
  });

  it("drops a fine-print block read as noise but keeps the box value on the same line", () => {
    expect(kept(line(["PENANG,", 96, 0.31, 0.399], ["MALAYSIA", 96, 0.41, 0.52],
      ["PEER", 12, 0.56, 0.6], ["Sr", 25, 0.605, 0.62], ["fe", 12, 0.625, 0.64], ["YO", 55, 0.645, 0.66]))).toBe("PENANG, MALAYSIA");
  });

  it("keeps an unsure word inside typed text: it is a misread the comparison should see", () => {
    expect(kept(line(["KHAI", 89, 0.028, 0.075], ["WARD", 25, 0.086, 0.133], [",DONG", 25, 0.135, 0.2],
      ["NAI", 92, 0.21, 0.245], ["CITY,", 95, 0.256, 0.31]))).toBe("KHAI WARD ,DONG NAI CITY,");
  });

  it("keeps a date read with little confidence", () => {
    expect(kept(line(["FCL/FCL", 88, 0.03, 0.12], ["0/0", 95, 0.13, 0.17],
      ["MEE", 52, 0.24, 0.27], ["Sep.", 31, 0.28, 0.31], ["08,2026", 31, 0.32, 0.4]))).toBe("FCL/FCL 0/0 MEE Sep. 08,2026");
  });

  it("keeps a misread e-mail address in the description", () => {
    expect(kept(line(["*", 30, 0.18, 0.19], ["EMAIL", 35, 0.2, 0.26], [":HHVN.IMPORTQHAOHUATIRE.COM", 31, 0.265, 0.5])))
      .toBe("* EMAIL :HHVN.IMPORTQHAOHUATIRE.COM");
  });

  it("drops a whole line of noise", () => {
    expect(OcrNoise.keep(line(["RTE", 0, 0.5, 0.53], ["RR", 42, 0.54, 0.56], ["AIR", 20, 0.57, 0.6]))).toEqual([]);
  });
});
