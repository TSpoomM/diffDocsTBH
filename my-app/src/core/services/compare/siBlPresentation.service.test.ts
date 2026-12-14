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
  it("projects the evidence each check carries for each PDF", () => {
    const service = new SiBlHighlightService();
    expect(service.forSide(result.checks, "SI").map(item => [item.checkId, item.page]))
      .toEqual([["same", 1], ["different", 1], ["absent", 1], ["manual", 1]]);
    expect(service.forSide(result.checks, "BL").map(item => [item.checkId, item.page]))
      .toEqual([["same", 2], ["different", 1], ["manual", 1]]);
  });

  it("places evidence that spans pages on each rect's own page", () => {
    const highlights = new SiBlHighlightService().forSide([{ id: "marks", label: "Marks", expected: "A", actual: "A",
      status: "matched", siPage: 1, blPage: 1, blRects: [rect, { ...rect, y: 0.1 }], blRectPages: [1, 2] }], "BL");
    expect(highlights.map(item => item.page)).toEqual([1, 2]);
  });

  it("uses one border for adjacent evidence in the same check while keeping separate checks selectable", () => {
    const service = new SiBlHighlightService();
    const checks: SiBlResult["checks"] = [
      { id: "phrase", label: "Phrase", expected: "ABC", actual: "ABC", status: "matched",
        siPage: 1, blPage: 1, siRects: [
          { x: 0.1, y: 0.2, width: 0.08, height: 0.02 },
          { x: 0.185, y: 0.2, width: 0.08, height: 0.02 },
          { x: 0.1, y: 0.25, width: 0.08, height: 0.02 },
        ], blRects: [] },
      { id: "other", label: "Other", expected: "DEF", actual: "DEF", status: "matched",
        siPage: 1, blPage: 1, siRects: [{ x: 0.27, y: 0.2, width: 0.08, height: 0.02 }], blRects: [] },
    ];

    const highlights = service.forSide(checks, "SI");
    expect(highlights.map(item => item.checkId)).toEqual(["phrase", "phrase", "other"]);
    expect(highlights[0].rect.x).toBe(0.1);
    expect(highlights[0].rect.width).toBeCloseTo(0.165);
    expect(highlights[1].rect.y).toBe(0.25);
  });

  it("keeps changed words on the end of one line and the start of the next as two marks, not one box over both lines", () => {
    const end = { x: 0.3, y: 0.2, width: 0.12, height: 0.012 };
    const start = { x: 0.05, y: 0.214, width: 0.15, height: 0.012 };
    const marks = new SiBlHighlightService().forSide([{ id: "notify", label: "Notify", expected: "A", actual: "B", status: "conflict",
      siPage: 1, blPage: 1, siRects: [end, start], siFieldRects: [{ x: 0.05, y: 0.2, width: 0.37, height: 0.012 }, { ...start, width: 0.3 }] }], "SI");
    expect(marks.filter(item => !item.kind).map(item => item.rect)).toEqual([end, start]);
    // The value's outline is still one box.
    expect(marks.filter(item => item.kind === "field")).toHaveLength(1);
    // Lines one under the other stay one mark each, as a highlighter marks them; words on one line join.
    expect(SiBlHighlightService.mergeAdjacent([{ ...start, width: 0.37 }, { x: 0.05, y: 0.2, width: 0.37, height: 0.012 }], true)).toHaveLength(2);
    expect(SiBlHighlightService.mergeAdjacent([start, { ...start, x: 0.205 }], true)).toHaveLength(1);
  });

  it("groups SI checks under their column heading while retaining each check target", () => {
    const service = new SiBlHighlightService();
    const highlights = service.forSide([
      { id: "units", label: "Units", expected: "160", actual: "160", status: "matched",
        siPage: 1, blPage: 1, siRects: [{ x: 0.36, y: 0.39, width: 0.2, height: 0.012 }] },
      { id: "bales", label: "Bales", expected: "5760", actual: "", status: "missing",
        siPage: 1, blPage: null, siRects: [{ x: 0.36, y: 0.61, width: 0.2, height: 0.012 }] },
      { id: "booking", label: "Booking", expected: "ABC", actual: "ABC", status: "matched",
        siPage: 1, blPage: 1, siRects: [{ x: 0.05, y: 0.67, width: 0.2, height: 0.012 }] },
    ], "SI");
    const groups = service.sectionGroups(highlights, [{ id: "description", label: "DESCRIPTION",
      page: 1, x: 0.36, y: 0.35, left: 0.205, right: 0.59, bottom: 0.62, contentLines: [] }]);
    expect(groups).toHaveLength(1);
    expect(groups[0]).toMatchObject({ label: "DESCRIPTION", status: "missing",
      checkIds: ["units", "bales"] });
    expect(groups[0].highlightIds).toHaveLength(2);
    expect(groups[0].rect.height).toBeCloseTo(0.272);
    expect(highlights).toHaveLength(3);
  });

  it("keeps report contents and status totals aligned with the checks", () => {
    expect(new SiBlSummaryService().count(result)).toEqual({ matched: 1, conflict: 1, missing: 1, review: 1 });
    const report = new SiBlReportService().toMarkdown(result, { main: "si.pdf", other: "bl.pdf" });
    expect(report).toContain("- SI: si.pdf");
    expect(report).toContain("- BL: bl.pdf");
    expect(report).toContain('Date — conflict**: SI "27 MAR" (p. 1); BL "28 MAR" (p. 1)');
  });
});
