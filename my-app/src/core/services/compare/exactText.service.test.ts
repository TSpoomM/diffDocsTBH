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
    const dotless = ExactTextService.compare(box("SAMPLE CO.,LTD. 1 ROAD"), box("SAMPLE CO., LTD 1 ROAD"));
    expect(dotless.status).toBe("conflict");
    // The BL's whole suffix is shown, not "LTD" alone (which read as if "CO.," were missing).
    expect(dotless.parts).toEqual([{ kind: "same", text: "SAMPLE" }, { kind: "missing", text: "CO.,LTD." },
      { kind: "extra", text: "CO., LTD" }, { kind: "same", text: "1 ROAD" }]);
    expect(ExactTextService.equal(box("SAMPLE CO.,LTD. 1 ROAD"), box("SAMPLE CO .,LTD. 1 ROAD"))).toBe(false);
  });

  it("takes capitals and small letters as the same only when asked, and still counts punctuation then", () => {
    expect(ExactTextService.equal(box("TO ORDER"), box("To Order"))).toBe(false);
    expect(ExactTextService.equal(box("TO ORDER"), box("To Order"), { ignoreCase: true })).toBe(true);
    const comma = ExactTextService.compare(box("SAMPLE ROAD, TOWN"), box("Sample Road TOWN"), { ignoreCase: true });
    expect(comma.status).toBe("conflict");
    // The words are shown as printed.
    expect(comma.parts.filter(part => part.kind !== "same")).toEqual([{ kind: "missing", text: "ROAD," }, { kind: "extra", text: "Road" }]);
  });

  it("lets a space beside - , : / come or go only when asked, never one between words, and takes curly quotes as straight", () => {
    const si = box("SAMPLE STATE -100200,LAND CODE: 4005 2 ROAD");
    const bl = box("SAMPLE STATE- 100200, LAND CODE:4005 2 ROAD");
    expect(ExactTextService.equal(si, bl)).toBe(false);
    expect(ExactTextService.equal(si, bl, { ignorePunctuationSpace: true })).toBe(true);
    expect(ExactTextService.equal(box("2 ROAD"), box("2ROAD"), { ignorePunctuationSpace: true })).toBe(false);
    expect(ExactTextService.equal(box("BUYER’S TAX NO"), box("BUYER'S TAX NO"))).toBe(true);
  });

  it("ignores a line that is one stray mark, and shows text added at a line's end on the word it was added to", () => {
    expect(ExactTextService.equal(box("TO ORDER"), box("TO ORDER", "."))).toBe(true);
    const added = ExactTextService.compare(box("SAMPLE BUYER", "A@EXAMPLE-MAIL", "B@EXAMPLE-MAIL.COM"),
      box("SAMPLE BUYER", "A@EXAMPLE-MAIL.COM", "B@EXAMPLE-MAIL.COM"));
    expect(added.parts.filter(part => part.kind !== "same")).toEqual([{ kind: "missing", text: "A@EXAMPLE-MAIL" }, { kind: "extra", text: "A@EXAMPLE-MAIL.COM" }]);
  });

  it("marks only the words that differ in a shortened address, not the accepted CO., LTD. or a word's comma", () => {
    const result = ExactTextService.compare(
      box("SAMPLE WIDGET CO.,LTD. ADD: 9 / F, EAST WING, NO.12 MAIN ROAD WEST DISTRICT, SAMPLETOWN, CN"),
      box("SAMPLE WIDGET CO., LTD. 12, MAIN ROAD", "SAMPLETOWN 100000 CHINA"));
    expect(result.status).toBe("conflict");
    expect(result.parts.filter(part => part.kind !== "same")).toEqual([
      { kind: "missing", text: "ADD: 9 / F, EAST WING, NO.12" }, { kind: "extra", text: "12," },
      { kind: "missing", text: "WEST DISTRICT, SAMPLETOWN," }, { kind: "extra", text: "SAMPLETOWN" },
      { kind: "missing", text: "CN" }, { kind: "extra", text: "100000 CHINA" },
    ]);
    expect(result.parts[0]).toEqual({ kind: "same", text: "SAMPLE WIDGET CO.,LTD." });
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
    // The run's own text keeps a word split into two touching items whole (a table rule across "PREPAID").
    expect(touching.text).toBe("TECK BEEHANG");
  });

  it("marks the changed words whole, not letters borrowed from the words around them", () => {
    const result = ExactTextService.compare(box("ACME TRADING LIMITED 12 HARBOUR STREET, KOWLOON"), box("ACME TRADING LTD 12 HARBOR ST., KOWLOON"));
    expect(result.status).toBe("conflict");
    expect(result.missing).toEqual(["LIMITED", "HARBOUR STREET,"]);
    expect(result.extra).toEqual(["LTD", "HARBOR ST.,"]);
    expect(result.parts.filter(part => part.kind === "same").map(part => part.text)).toEqual(["ACME TRADING", "12", "KOWLOON"]);
  });

  it("lists each difference with its kind, so a person sees which ones change what the BL says", () => {
    const result = ExactTextService.compare(box("SAMPLE TOWN -10110,LAND", "ROOM 12 A@EXAMPLE-MAIL"),
      box("SAMPLE TOWN- 10110, LAND", "ROOM 21 A@EXAMPLE-MAIL"));
    expect(result.changes).toEqual([{ si: "TOWN -10110,LAND", bl: "TOWN- 10110, LAND", kind: "space" }, { si: "12", bl: "21", kind: "text" }]);
    expect(ExactTextService.kindOf("no. -", "NO.-")).toBe("case");
    expect(ExactTextService.kindOf("CO.,LTD", "CO LTD")).toBe("punctuation");
    expect(ExactTextService.kindOf("INDIA", "")).toBe("missing");
    expect(ExactTextService.kindOf("", "TEL")).toBe("added");
  });
});

describe("exact text on a scan", () => {
  it("keeps two OCR words apart even when their boxes overlap", () => {
    // OCR read "UTHIT" wider than its ink, so "2" starts inside it; they are still two words.
    const ocr = DocLayoutService.run([
      { text: "1", page: 1, x: 0.026, y: 0.06, width: 0.01, height: 0.008 },
      { text: "SAMPLE", page: 1, x: 0.04, y: 0.06, width: 0.09, height: 0.008 },
      { text: "2", page: 1, x: 0.1, y: 0.054, width: 0.008, height: 0.018 },
      { text: "ROAD", page: 1, x: 0.112, y: 0.06, width: 0.03, height: 0.008 },
    ]);
    expect(ExactTextService.equal(box("1 SAMPLE 2 ROAD"), ocr)).toBe(true);
    expect(ExactTextService.equal(box("1 SAMPLE2 ROAD"), ocr)).toBe(false);
  });
});
