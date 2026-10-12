import { describe, expect, it } from "vitest";
import { ComparerService } from "./comparer.service";

const page = (pageNumber: number, text: string, confidence = 95) => ({ page: pageNumber, text, confidence });

describe("ComparerService", () => {
  const comparer = new ComparerService();

  it("reports a changed line at its original line number and highlights changed words", () => {
    const [result] = comparer.compare(
      [page(1, "Invoice\n\nTotal 10")],
      [page(1, "Invoice\nTotal 20", 90)],
    );
    expect(result.mainConfidence).toBe(95);
    expect(result.otherConfidence).toBe(90);
    expect(result.differences).toMatchObject([{
      kind: "changed", line: 3, main: "Total 10", other: "Total 20",
    }]);
    expect(result.differences[0].mainParts.some((part) => part.changed && part.value.includes("10"))).toBe(true);
    expect(result.differences[0].otherParts.some((part) => part.changed && part.value.includes("20"))).toBe(true);
  });

  it("reports a whole missing page and preserves the page number", () => {
    const results = comparer.compare([page(1, "Same"), page(2, "Appendix")], [page(1, "Same")]);
    expect(results).toHaveLength(2);
    expect(results[0].differences).toHaveLength(0);
    expect(results[1]).toMatchObject({
      page: 2, mainConfidence: 95, otherConfidence: null,
      differences: [{ kind: "missing", line: 1, main: "Appendix" }],
    });
  });

  it("reports added lines when the compared document has another page", () => {
    const results = comparer.compare([], [page(1, "New page")]);
    expect(results[0]).toMatchObject({
      page: 1, mainConfidence: null,
      differences: [{ kind: "extra", other: "New page" }],
    });
  });

  it("locates a changed word on the correct repeated line after an inserted line", () => {
    const texts = ["Inserted", "Total 20", "Total 30"];
    const lines = texts.map((text, index) => ({
      text, rect: { x: 0.1, y: index * 0.1, width: 0.5, height: 0.04 },
      words: text.split(" ").map((word, wordIndex) => ({
        text: word, start: wordIndex === 0 ? 0 : 6, end: wordIndex === 0 ? word.length : 8,
        rect: { x: 0.1 + wordIndex * 0.3, y: index * 0.1, width: 0.1, height: 0.04 },
      })),
    }));
    const [result] = comparer.compare([page(1, "Total 20\nTotal 10")],
      [{ ...page(1, texts.join("\n")), lines }]);
    const changed = result.differences.find((difference) => difference.kind === "changed");
    expect(changed?.other).toBe("Total 30");
    expect(changed?.otherRects).toEqual([lines[2].words[1].rect]);
  });

  it("provides an insertion anchor for missing text and does not highlight unchanged words", () => {
    const rect = { x: 0.2, y: 0.3, width: 0.4, height: 0.05 };
    const [result] = comparer.compare([page(1, "Missing\nSame")], [{ ...page(1, "Same"),
      lines: [{ text: "Same", rect, words: [{ text: "Same", start: 0, end: 4, rect }] }],
    }]);
    expect(result.differences[0]).toMatchObject({ kind: "missing", otherRects: [], otherPageExists: true });
    expect(result.differences[0].anchor?.x).toBe(0.2);
    expect(result.differences[0].anchor?.y).toBeCloseTo(0.358);
  });
});
