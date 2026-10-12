import { describe, expect, it } from "vitest";
import { ComparerService } from "./comparer.service";
import { ReportService } from "./report.service";

const page = (pageNumber: number, text: string) => ({ page: pageNumber, text, confidence: 90 });

describe("ReportService", () => {
  it("includes the document names and changed page while skipping equal pages", () => {
    const results = new ComparerService().compare(
      [page(1, "Same"), page(2, "Total 10")],
      [page(1, "Same"), page(2, "Total 20")],
    );
    const report = new ReportService().toMarkdown("original.pdf", "revised.pdf", results);
    expect(report).toContain("- Main: original.pdf");
    expect(report).toContain("- Compared: revised.pdf");
    expect(report).toContain('## Page 2\n\n- Line 1: "Total 10" -> "Total 20"');
    expect(report).not.toContain("## Page 1");
  });

  it("labels missing and extra lines in the correct document", () => {
    const report = new ReportService().toMarkdown("a.pdf", "b.pdf", [
      ...new ComparerService().compare([page(1, "Removed")], []),
      ...new ComparerService().compare([], [page(2, "Added")]),
    ]);
    expect(report).toContain('missing in compared file: "Removed"');
    expect(report).toContain('extra in compared file: "Added"');
  });
});
