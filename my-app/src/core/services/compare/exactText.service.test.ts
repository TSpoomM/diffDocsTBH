import { describe, expect, it } from "vitest";
import type { LayoutItem } from "@/core/models/compare/siBlField.model";
import { DocLayoutService } from "./docLayout.service";
import { ExactTextService } from "./exactText.service";

/** A box of text as printed: one item per line, 0.015 apart, in a text-layer font. */
const box = (...lines: string[]) => DocLayoutService.run(lines.map((text, index): LayoutItem => ({
  text, page: 1, x: 0.05, y: 0.1 + index * 0.015, width: text.length * 0.007, height: 0.01, fontName: "f1",
})));

describe("exact text: every character, but not where lines break", () => {
  it("accepts the same text wrapped differently, even when a line breaks inside a hyphenated name", () => {
    expect(ExactTextService.equal(
      box("HAOHUA (VIETNAM) CO.,LTD LOT A17, A18 AND LOT DV3, MINH HUNG -", "SIKICO INDUSTRIAL PARK, TAN KHAI WARD,", "DONG NAI CITY, VIETNAM"),
      box("HAOHUA (VIETNAM) CO.,LTD", "LOT A17, A18 AND LOT DV3, MINH", "HUNG -SIKICO INDUSTRIAL PARK, TAN", "KHAI WARD,DONG NAI CITY, VIETNAM"),
    )).toBe(true);
  });

  it("takes CO.,LTD. and CO., LTD. as the same suffix, but not CO.,LTD without its dot", () => {
    expect(ExactTextService.equal(box("SAMPLE CO.,LTD. 1 ROAD"), box("SAMPLE CO., LTD. 1 ROAD"))).toBe(true);
    expect(ExactTextService.equal(box("SAMPLE CO., LTD. 1 ROAD"), box("SAMPLE CO.,LTD. 1 ROAD"))).toBe(true);
    expect(ExactTextService.compare(box("SAMPLE CO.,LTD. 1 ROAD"), box("SAMPLE CO., LTD 1 ROAD")).status).toBe("conflict");
    expect(ExactTextService.equal(box("SAMPLE CO.,LTD. 1 ROAD"), box("SAMPLE CO .,LTD. 1 ROAD"))).toBe(false);
  });

  it("names each word written differently, paired with how the BL wrote it (YY.156 draft 1 shipper)", () => {
    const result = ExactTextService.compare(
      box("TECK BEE HANG CO.,LTD. 157 NIPHAT UTHIT 2 ROAD, HATYAI, SONGKHLA 90110, THAILAND"),
      box("TECK BEE HANG CO.,LTD", "157 NIPHAT UTHIT 2ROAD, HATYAI,", "SONGKHLLA 90110, THAILAND."));
    expect(result.status).toBe("conflict");
    expect(result.parts.filter(part => part.kind !== "same")).toEqual([
      { kind: "missing", text: "CO.,LTD." }, { kind: "extra", text: "CO.,LTD" },
      { kind: "missing", text: "2 ROAD," }, { kind: "extra", text: "2ROAD," },
      { kind: "missing", text: "SONGKHLA" }, { kind: "extra", text: "SONGKHLLA" },
      { kind: "missing", text: "THAILAND" }, { kind: "extra", text: "THAILAND." },
    ]);
    expect(result.si.length).toBeGreaterThan(0);
    expect(result.bl.length).toBeGreaterThan(0);
  });

  it("asks a person about a whole new line on the BL, and ignores cross-reference stars", () => {
    const result = ExactTextService.compare(box("TEL:0899038621 PHAM NHAT MINH*"),
      box("TEL:0899038621 PHAM NHAT MINH", "TAX ID:3801286363 *"));
    expect(result.status).toBe("review");
    expect(result.parts.filter(part => part.kind !== "same")).toEqual([{ kind: "extra", text: "TAX ID:3801286363" }]);
  });

  it("joins items printed touching each other without inventing a space", () => {
    const touching = DocLayoutService.run([
      { text: "TECK", page: 1, x: 0.05, y: 0.1, width: 0.028, height: 0.01, fontName: "f1" },
      { text: "BEE", page: 1, x: 0.085, y: 0.1, width: 0.021, height: 0.01, fontName: "f1" },
      { text: "HANG", page: 1, x: 0.106, y: 0.1, width: 0.028, height: 0.01, fontName: "f1" },
    ]);
    expect(ExactTextService.equal(box("TECK BEEHANG"), touching)).toBe(true);
    expect(ExactTextService.equal(box("TECK BEE HANG"), touching)).toBe(false);
  });
});
