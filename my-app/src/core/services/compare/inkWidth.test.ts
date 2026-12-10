import { describe, expect, it } from "vitest";
import { InkWidth, type InkImage } from "./inkWidth";

// A made-up 200×100 white page; ink() paints dark blocks as "letters".
const page = (): InkImage => ({ data: new Uint8ClampedArray(200 * 100 * 4).fill(255), width: 200, height: 100 });
const ink = (image: InkImage, x0: number, x1: number, y0: number, y1: number, shade = 0) => {
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    const at = (y * image.width + x) * 4;
    image.data[at] = image.data[at + 1] = image.data[at + 2] = shade;
  }
};
// An item at x 10–50 px, y 20–30 px, as the PDF reports it.
const item = { x: 0.05, y: 0.2, width: 0.2, height: 0.1 };

describe("where a line's ink really ends", () => {
  it("widens an item whose letters go past the reported width", () => {
    const image = page();
    for (let x = 10; x < 62; x += 4) ink(image, x, x + 3, 22, 28);
    expect(InkWidth.measure([item], image)[0]).toBeCloseTo(61 / 200 - 0.05, 5);
  });

  it("keeps the reported width when the ink ends there", () => {
    const image = page();
    ink(image, 10, 50, 22, 28);
    expect(InkWidth.measure([item], image)).toEqual([undefined]);
  });

  it("stops at a word set apart, the next item, a ruled line and a grey watermark", () => {
    const apart = page();
    ink(apart, 10, 50, 22, 28);
    ink(apart, 58, 60, 22, 28); // 8 px from the text: another word
    expect(InkWidth.measure([item], apart)).toEqual([undefined]);

    const next = page();
    ink(next, 10, 60, 22, 28);
    expect(InkWidth.measure([item, { ...item, x: 0.27 }], next)[0]).toBeCloseTo(0.27 - 0.05, 5);

    const rule = page();
    ink(rule, 10, 50, 22, 28);
    ink(rule, 50, 51, 0, 100); // a box border right after the text
    expect(InkWidth.measure([item], rule)).toEqual([undefined]);

    const grey = page();
    ink(grey, 10, 50, 22, 28);
    ink(grey, 50, 58, 22, 28, 200);
    expect(InkWidth.measure([item], grey)).toEqual([undefined]);
  });

  it("never widens more than 30%", () => {
    const image = page();
    ink(image, 10, 120, 22, 28);
    expect(InkWidth.measure([item], image)[0]).toBeCloseTo(0.26, 5);
  });
});
