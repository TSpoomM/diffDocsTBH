import { describe, expect, it } from "vitest";
import { ContinuationService } from "./continuation.service";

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
});
