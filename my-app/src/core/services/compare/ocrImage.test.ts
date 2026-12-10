import { describe, expect, it } from "vitest";
import { OcrImage } from "./ocrImage";

const pixels = (...rgb: [number, number, number][]) => new Uint8ClampedArray(rgb.flatMap(([r, g, b]) => [r, g, b, 255]));
const gray = (data: Uint8ClampedArray) => Array.from({ length: data.length / 4 }, (_, index) => data[index * 4]);

describe("OcrImage.inkOnly", () => {
  it("keeps black type and drops green titles, blue stamps and paper on a coloured form", () => {
    const data = pixels([20, 20, 25], [40, 150, 70], [60, 80, 200], [250, 250, 245], [90, 95, 90]);
    expect(OcrImage.inkOnly(data)).toBe(true);
    expect(gray(data)).toEqual([0, 255, 255, 255, 0]);
  });

  it("leaves a black-and-white page untouched", () => {
    const data = pixels([20, 20, 20], [140, 140, 140], [255, 255, 255]);
    expect(OcrImage.inkOnly(data)).toBe(false);
    expect(gray(data)).toEqual([20, 140, 255]);
  });
});

describe("OcrImage.termsPage", () => {
  /** A white page with `rows` lines of print in each half, each `height` px tall, and one ruled line across. */
  const page = (rows: number, height: number) => {
    const width = 400;
    const pageHeight = 2600;
    const data = new Uint8ClampedArray(width * pageHeight * 4).fill(255);
    const ink = (x: number, y: number) => data.fill(0, (y * width + x) * 4, (y * width + x) * 4 + 3);
    const pitch = Math.floor(pageHeight / rows);
    for (let row = 0; row < rows; row++) {
      for (let y = row * pitch; y < row * pitch + height; y++) {
        for (let x = 10; x < 190; x += 3) ink(x, y);
        for (let x = 210; x < 390; x += 3) ink(x, y);
      }
    }
    for (let x = 0; x < width; x++) ink(x, pageHeight - 1);
    return { data, width, height: pageHeight };
  };

  it("skips two columns of tiny print (the back of a BL) and reads a BL face", () => {
    const terms = page(150, 6);
    expect(OcrImage.printLines(terms.data, terms.width, terms.height)).toBe(300);
    expect(OcrImage.termsPage(terms.data, terms.width, terms.height)).toBe(true);
    const face = page(60, 14);
    expect(OcrImage.termsPage(face.data, face.width, face.height)).toBe(false);
  });
});
