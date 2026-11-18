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
