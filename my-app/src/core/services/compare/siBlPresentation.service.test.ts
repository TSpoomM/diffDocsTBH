import { describe, expect, it } from "vitest";
import type { SiBlResult } from "@/core/models/compare/siBl.model";
import { SiBlHighlightService } from "./siBlHighlight.service";
import { SiBlReportService } from "./siBlReport.service";
import { SiBlSummaryService } from "./siBlSummary.service";

const rect = { x: 0.2, y: 0.3, width: 0.1, height: 0.02 };
const result: SiBlResult = {
  siPages: 1,
  blPages: 2,
  checks: [
    { id: "same", label: "Booking", expected: "ABC", actual: "ABC", status: "matched",
      siPage: 1, blPage: 2, siRects: [rect], blRects: [rect] },
    { id: "different", label: "Date", expected: "27 MAR", actual: "28 MAR", status: "conflict",
      siPage: 1, blPage: 1, siRects: [rect], blRects: [rect] },
    { id: "absent", label: "Bales", expected: "5760", actual: "", status: "missing",
      siPage: 1, blPage: null, siRects: [rect] },
    { id: "manual", label: "Invoice", expected: "123", actual: "", status: "review",
      siPage: 1, blPage: 1, siRects: [rect], blRects: [rect] },
  ],
};

describe("SI/BL presentation services", () => {
  it("projects only the evidence visible on each PDF", () => {
    const service = new SiBlHighlightService();
    expect(service.forSide(result.checks, "SI").map(item => [item.checkId, item.page]))
      .toEqual([["same", 1], ["absent", 1], ["manual", 1]]);
    expect(service.forSide(result.checks, "BL").map(item => [item.checkId, item.page]))
      .toEqual([["same", 2], ["different", 1], ["manual", 1]]);
  });

  it("keeps report contents and status totals aligned with the checks", () => {
    expect(new SiBlSummaryService().count(result)).toEqual({ matched: 1, conflict: 1, missing: 1, review: 1 });
    const report = new SiBlReportService().toMarkdown(result, { main: "si.pdf", other: "bl.pdf" });
    expect(report).toContain("- SI: si.pdf");
    expect(report).toContain("- BL: bl.pdf");
    expect(report).toContain('Date — conflict**: SI "27 MAR" (p. 1); BL "28 MAR" (p. 1)');
  });
});
