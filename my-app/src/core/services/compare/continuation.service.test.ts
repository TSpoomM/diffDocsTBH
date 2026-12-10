import { describe, expect, it } from "vitest";
import { ContinuationService } from "./continuation.service";
import { DocLayoutService } from "./docLayout.service";

describe("ContinuationService", () => {
  it("reads the stars a box ends with", () => {
    expect(ContinuationService.marker("TEL:0899038621 PHAM NHAT MINH*")).toBe("*");
    expect(ContinuationService.marker("TAX ID:3801286363 **")).toBe("**");
    expect(ContinuationService.marker("DONG NAI CITY, VIETNAM")).toBeNull();
  });

  it("reads the stars a continuation line starts with, as OCR may print them", () => {
    expect(ContinuationService.leading("* EMAIL:HHVN.IMPORT@HAOHUATIRE.COM")).toBe("*");
    expect(ContinuationService.leading("** EMAIL:HHVN.IMPORT@HAOHUATIRE.COM")).toBe("**");
    expect(ContinuationService.leading("*%* EMAIL :HHVN.IMPORTEHAOHUATIRE .COM")).toBe("**");
    expect(ContinuationService.leading("*TAX ID:3801286363")).toBe("*");
  });

  it("does not take a banner wrapped in stars for a continuation", () => {
    expect(ContinuationService.leading("* THE BALANCE OF BILL OF LADING SEE ATTACHED LIST *")).toBeNull();
    expect(ContinuationService.leading("** NOT FINAL **")).toBeNull();
  });

  it("pairs SI blocks by their stars, or shares the only one", () => {
    const line = (text: string) => ({ text, spans: [] });
    const single = ContinuationService.siBlocks([{ id: "description", label: "", page: 1, left: 0, run: line(""),
      lines: [line("160 PALLETS"), line("*TAX ID:3801286363"), line("EMAIL:HHVN.IMPORT@HAOHUATIRE.COM")] }]);
    expect(ContinuationService.siLines(single, "**").map(run => run.text)).toEqual(["*TAX ID:3801286363", "EMAIL:HHVN.IMPORT@HAOHUATIRE.COM"]);
    const numbered = ContinuationService.siBlocks([{ id: "description", label: "", page: 1, left: 0, run: line(""),
      lines: [line("* EMAIL:A@B.COM"), line("** EMAIL:C@D.COM")] }]);
    expect(ContinuationService.siLines(numbered, "**").map(run => run.text)).toEqual(["** EMAIL:C@D.COM"]);
  });

  it("stops a continuation in another box at the next box's title", () => {
    const at = (text: string, y: number) => DocLayoutService.segment([{ text, page: 1, x: 0.56, y, width: text.length * 0.007, height: 0.01, fontName: "f1" }]);
    const title = at("LOADING PIER/TERMINAL", 0.5);
    const block = [at("**DISTRICT, SAMPLETOWN", 0.44), at("EMAIL : A@EXAMPLE.COM", 0.47), title, at("SAMPLE PORT", 0.515)];
    expect(ContinuationService.boxLines([block], "**", new Set(), new Set([title])).map(line => line.text))
      .toEqual(["**DISTRICT, SAMPLETOWN", "EMAIL : A@EXAMPLE.COM"]);
  });

  it("finds continuation lines printed under REMARKS, one starred line each, with an unstarred line under one", () => {
    const at = (text: string, x: number, y: number) => DocLayoutService.segment([{ text, page: 1, x, y, width: text.length * 0.007, height: 0.01, fontName: "f1" }]);
    const blocks = ContinuationService.siSegmentBlocks([
      at("REMARKS :", 0.05, 0.6), at("**Buyer’s tax no. - 12345", 0.14, 0.6), at("**Buyer’s e-mail used with customs -", 0.14, 0.614),
      at("buyer@example.com", 0.14, 0.628), at("FOR SHIPPER'S USE ONLY", 0.05, 0.66),
    ]);
    expect(blocks.map(block => [block.marker, block.lines.map(line => line.text)])).toEqual([
      ["**", ["**Buyer’s tax no. - 12345"]], ["**", ["**Buyer’s e-mail used with customs -", "buyer@example.com"]]]);
  });
});
