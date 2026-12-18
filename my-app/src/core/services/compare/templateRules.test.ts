import { describe, expect, it } from "vitest";
import type { RegionRule, TaughtBlForm, TemplateRegion } from "@/core/models/compare/blForm.model";
import type { OcrPageModel } from "@/core/models/compare/ocrPage.model";
import type { FieldValue, Segment } from "@/core/models/compare/siBlField.model";
import { BlForms } from "./blForms";
import { CarrierTemplateService } from "./carrierTemplate.service";
import { TemplateDraft } from "./templateDraft";
import { SiBlComparerService } from "./siBlComparer.service";
import { SI_BL_FIELDS } from "./siBlFields";
import { TemplateBoxes } from "./templateBoxes";
import { TemplateRules } from "./templateRules";

// Made-up carrier, customer and documents: no real data.
const item = (text: string, x: number, y: number, fontName = "Courier") => ({ text, x, y, width: text.length * 0.008, height: 0.012, fontName });
const value = (text: string): FieldValue => {
  const lines = text.split("\n");
  let offset = 0;
  const spans = lines.map((line, index) => {
    const span = { item: { ...item(line, 0.1, 0.1 + index * 0.02), page: 1 }, start: offset, end: offset + line.length };
    offset += line.length + 1;
    return span;
  });
  return { run: { text, spans }, page: 1, located: [] };
};
const region = (rules: RegionRule[], sides: Partial<TemplateRegion> = {}): TemplateRegion => ({
  id: "r1", label: "Notify party", rules,
  si: { x: 0.1, y: 0.1, width: 0.4, height: 0.1, page: 1 }, bl: { x: 0.1, y: 0.1, width: 0.4, height: 0.1, page: 1 }, ...sides });
const judge = (rule: RegionRule, si: string, bl: string, sides: Partial<TemplateRegion> = {}) =>
  TemplateRules.checks(region([rule], sides), { si: value(si), bl: value(bl) }, false)[0];

describe("TemplateRules: rules on an SI box and a BL box", () => {
  it("'same' wants every character, unless the rule lets spacing, punctuation or capitals pass", () => {
    expect(judge({ kind: "same", ignore: {} }, "ACME TRADING CO.,LTD.", "ACME TRADING CO.,LTD.").status).toBe("matched");
    const strict = judge({ kind: "same", ignore: {} }, "ROAD 12, BANGKOK", "ROAD 12 BANGKOK");
    expect(strict.status).toBe("conflict");
    expect(strict.changes?.[0]).toMatchObject({ kind: "punctuation" });
    expect(judge({ kind: "same", ignore: { punctuation: true } }, "ROAD 12, BANGKOK", "ROAD 12 BANGKOK").status).toBe("matched");
    expect(judge({ kind: "same", ignore: { case: true } }, "To Order", "TO ORDER").status).toBe("matched");
    expect(judge({ kind: "same", ignore: { space: true, punctuation: true, case: true } }, "ROAD 12", "ROAD 21").status).toBe("conflict");
  });

  it("'contains' wants the SI text inside the BL box, which may hold more", () => {
    const rule: RegionRule = { kind: "contains", ignore: { space: true, punctuation: true, case: true } };
    expect(judge(rule, "SAMPLE IMPORT LLC", "SAMPLE IMPORT L.L.C.\nTEL 000-0000").status).toBe("matched");
    expect(judge(rule, "SAMPLE IMPORT LLC", "OTHER IMPORT LLC").status).toBe("conflict");
  });

  it("'number' and 'date' compare values, and how they are written when asked", () => {
    expect(judge({ kind: "number", sameFormat: false }, "1,234.500 KGS", "1234.5 KGS").status).toBe("matched");
    expect(judge({ kind: "number", sameFormat: true }, "1,234.500 KGS", "1234.5 KGS").status).toBe("conflict");
    expect(judge({ kind: "number", sameFormat: false }, "1,234.500", "1,243.500").note).toMatch(/ตัวเลขไม่เท่ากัน/);
    expect(judge({ kind: "date", sameFormat: false }, "05/11/2026", "5 NOV 2026").status).toBe("matched");
    expect(judge({ kind: "date", sameFormat: false }, "05/11/2026", "6 NOV 2026").status).toBe("conflict");
  });

  it("'vessel' leaves out the V. before the voyage, and says when the BL box lacks the voyage", () => {
    expect(judge({ kind: "vessel" }, "SAMPLE STAR V.106W", "SAMPLE STAR 106W").status).toBe("matched");
    expect(judge({ kind: "vessel" }, "M.V. SAMPLE STAR VOY. 106W", "SAMPLE STAR V.106W").status).toBe("matched");
    expect(judge({ kind: "vessel" }, "SAMPLE STAR V.106W", "SAMPLE STAR 107W").status).toBe("conflict");
    expect(judge({ kind: "vessel" }, "SAMPLE STAR V.106W", "SAMPLE STAR").note).toMatch(/ไม่มีเที่ยวเรือ/);
  });

  it("an empty SI box goes to a person, an empty BL box is missing", () => {
    expect(judge({ kind: "same", ignore: {} }, "", "TEXT").status).toBe("review");
    expect(judge({ kind: "same", ignore: {} }, "TEXT", "").status).toBe("missing");
  });

  it("sends a difference to a person when the SI does not look like the template's sample SI", () => {
    const check = TemplateRules.checks(region([{ kind: "same", ignore: {} }]), { si: value("A"), bl: value("B") }, true)[0];
    expect(check.status).toBe("review");
    expect(check.note).toMatch(/SI ตัวอย่าง/);
  });
});

describe("TemplateRules: rules on the BL box alone", () => {
  const blOnly = { si: undefined };
  it("checks wording the box must have, must not have, or that it is empty", () => {
    expect(judge({ kind: "mustHave", words: ["free time"] }, "", "14 DAYS FREE  TIME", blOnly).status).toBe("matched");
    expect(judge({ kind: "mustHave", words: ["FREE TIME", "DETENTION"] }, "", "14 DAYS FREE TIME", blOnly).note).toMatch(/DETENTION/);
    expect(judge({ kind: "mustNotHave", words: ["TEL", "FAX"] }, "", "ACME CO TEL 000", blOnly).status).toBe("conflict");
    expect(judge({ kind: "empty" }, "", "", blOnly).status).toBe("matched");
    expect(judge({ kind: "empty" }, "", "X", blOnly).status).toBe("conflict");
    expect(judge({ kind: "manual" }, "", "X", blOnly)).toMatchObject({ status: "review", manual: true });
  });

  it("names each check after its region, and its rule when the region has several", () => {
    const checks = TemplateRules.checks(region([{ kind: "contains", ignore: {} }, { kind: "mustNotHave", words: ["TEL"] }]),
      { si: value("ACME"), bl: value("ACME") }, false);
    expect(checks.map(check => [check.id, check.label])).toEqual([
      ["tpl:r1:0", "Notify party · BL ต้องมีข้อความจาก SI"], ["tpl:r1:1", "Notify party · BL กรอบนี้ห้ามมีคำ…"]]);
  });

  it("tells the admin what a region still lacks", () => {
    expect(TemplateRules.unfinished(region([]))).toMatch(/ยังไม่ได้ตั้งกฎ/);
    expect(TemplateRules.unfinished(region([{ kind: "same", ignore: {} }], { si: undefined }))).toMatch(/ทั้ง SI และ BL/);
    expect(TemplateRules.unfinished(region([{ kind: "mustHave", words: [] }]))).toMatch(/ยังไม่ได้ใส่คำ/);
    expect(TemplateRules.unfinished(region([{ kind: "same", ignore: {} }]))).toBeNull();
  });
});

describe("TemplateRules: the editor's shorter choices", () => {
  const saved: RegionRule[] = [{ kind: "same", ignore: { space: true } }, { kind: "contains", ignore: { case: true } },
    { kind: "number", sameFormat: true }, { kind: "date", sameFormat: false }, { kind: "vessel" },
    { kind: "mustHave", words: ["14 DAYS"] }, { kind: "mustNotHave", words: ["TEL"] }, { kind: "empty" }, { kind: "manual" }];

  it("shows every saved rule under one of five choices, unchanged", () => {
    expect(saved.map(TemplateRules.choiceOf)).toEqual(["compare", "compare", "compare", "compare", "compare", "mustHave", "mustNotHave", "empty", "manual"]);
    expect(saved.map(TemplateRules.compareAs)).toEqual(["text", "text", "number", "date", "vessel", null, null, null, null]);
    // Choosing again what a rule already reads as keeps its settings.
    for (const rule of saved) {
      const as = TemplateRules.compareAs(rule);
      if (as) expect(TemplateRules.compareRule(as, rule)).toEqual(rule);
    }
  });

  it("reads a value by its meaning when the region's name says what it is", () => {
    expect(["Gross weight", "Vessel / voyage", "On board date", "Notify party", "Remarks"].map(TemplateRules.compareAsFor))
      .toEqual(["number", "vessel", "date", "text", "text"]);
    expect(TemplateRules.startChoice("compare", "Total gross weight (KGS)")).toEqual({ kind: "number", sameFormat: false });
    expect(TemplateRules.startChoice("compare", "Consignee")).toEqual({ kind: "same", ignore: {} });
    expect(TemplateRules.startChoice("empty", "Consignee")).toEqual({ kind: "empty" });
  });

  it("follows a new name only for rules still reading the way the old name suggested", () => {
    const rules: RegionRule[] = [{ kind: "same", ignore: {} }, { kind: "date", sameFormat: false }, { kind: "mustHave", words: ["KGS"] }];
    expect(TemplateRules.relabel(rules, "", "Gross weight")).toEqual([{ kind: "number", sameFormat: false }, rules[1], rules[2]]);
    expect(TemplateRules.relabel(rules, "Notify", "Consignee")).toBe(rules);
  });
});

describe("TemplateBoxes", () => {
  const title = (text: string, x: number, y: number): Segment =>
    ({ page: 1, row: 0, text, run: { text, spans: [] }, x, y, right: x + 0.2, bottom: y + 0.012 });

  it("hangs a box from the printed title just above it, and moves it as far as the title moved", () => {
    const box = { x: 0.05, y: 0.22, width: 0.4, height: 0.08 };
    const anchor = TemplateBoxes.anchorFor(box, [title("NOTIFY PARTY", 0.05, 0.2), title("PORT OF LOADING", 0.55, 0.2)]);
    expect(anchor).toEqual({ text: "NOTIFY PARTY", x: 0.05, y: 0.2 });
    const placed = TemplateBoxes.place({ ...box, anchor }, [title("NOTIFY PARTY", 0.06, 0.23)]);
    expect(placed.x).toBeCloseTo(0.06);
    expect(placed.y).toBeCloseTo(0.25);
    // No such title nearby: the box stays where it was drawn.
    expect(TemplateBoxes.place({ ...box, anchor }, [title("NOTIFY PARTY", 0.6, 0.7)])).toEqual(box);
  });
});

describe("BlForms.parse: a template's regions", () => {
  const base = { carrier: "SAMPLE LINE", keywords: ["SAMPLE LINE CO"], page: 1, boxes: {} };
  const side = { x: 0.1, y: 0.1, width: 0.3, height: 0.1, page: 1 };

  it("keeps named regions with rules that fit what was covered", () => {
    const form = BlForms.parse({ ...base, siKeywords: ["SHIPPING INSTRUCTION"], regions: [
      { id: "notify", label: " Notify  party ", si: side, bl: side, rules: [{ kind: "same", ignore: { space: true, junk: 1 } }] },
      { label: "Free time", bl: side, rules: [{ kind: "mustHave", words: [" 14 DAYS "] }] },
    ] });
    expect(form.regions).toEqual([
      { id: "notify", label: "Notify party", si: side, bl: side, rules: [{ kind: "same", ignore: { space: true } }] },
      { id: "r2", label: "Free time", bl: side, rules: [{ kind: "mustHave", words: ["14 DAYS"] }] },
    ]);
    expect(form.siKeywords).toEqual(["SHIPPING INSTRUCTION"]);
  });

  it("refuses a region that would pass without checking anything", () => {
    expect(() => BlForms.parse({ ...base, regions: [{ label: "A", bl: side, rules: [] }] })).toThrow(/1-10 ข้อ|ยังไม่ได้ตั้งกฎ/);
    expect(() => BlForms.parse({ ...base, regions: [{ label: "A", bl: side, rules: [{ kind: "same", ignore: {} }] }] })).toThrow(/ทั้ง SI และ BL/);
    expect(() => BlForms.parse({ ...base, regions: [{ label: "", bl: side, rules: [{ kind: "empty" }] }] })).toThrow(/ตั้งชื่อกรอบ/);
    expect(() => BlForms.parse({ ...base, regions: [] })).toThrow(/แม่แบบยังว่าง/);
  });

  it("keeps the sample files a template was taught on, only as paths inside the sample folder", () => {
    const form = { carrier: "ONE", keywords: [], page: 1, boxes: {}, regions: [{ id: "f", label: "Free time",
      bl: { x: 0.1, y: 0.1, width: 0.2, height: 0.05, page: 1 }, rules: [{ kind: "mustHave", words: ["14 DAYS"] }] }] };
    expect(BlForms.parse({ ...form, sample: { si: "X/1/si/a.pdf", bl: "X/1/bl/b.pdf" } }).sample).toEqual({ si: "X/1/si/a.pdf", bl: "X/1/bl/b.pdf" });
    for (const si of ["../a.pdf", "C:/a.pdf", "/etc/a.pdf", "X/1/si/a.txt"]) {
      expect(BlForms.parse({ ...form, sample: { si, bl: "X/1/bl/b.pdf" } }).sample).toBeUndefined();
    }
  });

  it("lets a carrier the reader knows by name go without keywords", () => {
    expect(BlForms.parse({ carrier: "ONE", keywords: [], regions: [{ label: "A", bl: side, rules: [{ kind: "empty" }] }] }).keywords).toEqual([]);
    expect(() => BlForms.parse({ carrier: "NEW LINE", keywords: [], regions: [{ label: "A", bl: side, rules: [{ kind: "empty" }] }] })).toThrow(/คำที่มีเฉพาะ/);
  });
});

describe("a comparison by a carrier template", () => {
  const si: OcrPageModel[] = [{ page: 1, confidence: 100, text: "SHIPPING INSTRUCTION NOTIFY PARTY : SAMPLE IMPORT LLC REMARKS : FREE TIME 14 DAYS",
    textItems: [item("SHIPPING INSTRUCTION", 0.3, 0.02, "Bold"), item("NOTIFY PARTY :", 0.05, 0.2, "Bold"), item("SAMPLE IMPORT LLC", 0.05, 0.22),
      item("REMARKS :", 0.05, 0.6, "Bold"), item("FREE TIME 14 DAYS", 0.05, 0.62)] }];
  const bl = (notify: string): OcrPageModel[] => [{ page: 1, confidence: 100, text: `SAMPLE LINE CO BILL OF LADING NOTIFY PARTY ${notify} 14 DAYS FREE TIME`,
    textItems: [item("SAMPLE LINE CO", 0.6, 0.02, "Bold"), item("BILL OF LADING", 0.6, 0.04, "Bold"), item("NOTIFY PARTY", 0.05, 0.3, "Bold"),
      item(notify, 0.05, 0.32), item("14 DAYS FREE TIME", 0.05, 0.7)] }];
  const template: TaughtBlForm = { carrier: "SAMPLE LINE", keywords: ["SAMPLE LINE CO"], page: 1, boxes: {}, siKeywords: ["SHIPPING INSTRUCTION"], regions: [
    { id: "notify", label: "Notify party", si: { x: 0.03, y: 0.215, width: 0.4, height: 0.03, page: 1 },
      bl: { x: 0.03, y: 0.315, width: 0.4, height: 0.03, page: 1 }, rules: [{ kind: "same", ignore: { punctuation: true } }] },
    { id: "free", label: "Free time", bl: { x: 0.03, y: 0.69, width: 0.4, height: 0.03, page: 1 }, rules: [{ kind: "mustHave", words: ["14 DAYS"] }] },
  ] };
  const compare = (notify: string) => new SiBlComparerService().compare(si, bl(notify), { requiredPhrases: [], blForms: [template] });

  it("checks each covered region by its own rules, in place of the reader's check of that field", () => {
    const result = compare("SAMPLE IMPORT LLC");
    expect(result.blForm).toMatchObject({ name: "SAMPLE LINE", taught: true, template: { regions: 2, siDiffers: false } });
    expect(result.checks.filter(check => check.id.startsWith("tpl:")).map(check => [check.label, check.status]))
      .toEqual([["Notify party", "matched"], ["Free time", "matched"]]);
    expect(result.checks.some(check => check.id === "notify")).toBe(false);
  });

  it("compares only the drawn boxes, and keeps the checks of the whole BL", () => {
    const profile = { requiredPhrases: [], blForms: [template] };
    const full = new SiBlComparerService().compare(si, bl("SAMPLE IMPORT LLC"), profile, false).checks.map(check => check.id);
    const ids = compare("SAMPLE IMPORT LLC").checks.map(check => check.id);
    expect(full).toContain("notify");
    const fields = new Set(SI_BL_FIELDS.map(field => field.id));
    expect(full.some(id => id !== "notify" && fields.has(id))).toBe(true);
    expect(ids).toEqual([...ids.filter(id => id.startsWith("tpl:")),
      ...full.filter(id => !fields.has(id) && !["marks", "description", "goods"].includes(id))]);
  });

  it("maps a region's name to its field", () => {
    expect(["Notify party", "Total gross weight (KGS)", "Gross", "Marks Logo", "Nett", "B/LS Signed", "Port of discharge", "Logo"]
      .map(TemplateRules.fieldOf)).toEqual(["notify", "gross", "gross", "marks", "net", "originals", "discharge", "marks"]);
    expect(TemplateRules.fieldOf("Remarks")).toBe("template");
  });

  it("flags what differs in a region", () => {
    const check = compare("SAMPLE EXPORT LLC").checks.find(check => check.id === "tpl:notify:0");
    expect(check).toMatchObject({ status: "conflict", expected: "SAMPLE IMPORT LLC", actual: "SAMPLE EXPORT LLC" });
  });

  it("compares only the box drawn, even when it ends in a continuation mark", () => {
    const marked: OcrPageModel[] = [{ ...si[0], text: `${si[0].text} **TAX ID 0000`, textItems: [...si[0].textItems!.map(entry =>
      entry.text === "SAMPLE IMPORT LLC" ? { ...entry, text: "SAMPLE IMPORT LLC**" } : entry), item("**TAX ID 0000", 0.05, 0.64)] }];
    const check = new SiBlComparerService().compare(marked, bl("SAMPLE IMPORT LLC**"), { requiredPhrases: [], blForms: [template] })
      .checks.find(entry => entry.id === "tpl:notify:0");
    expect(check?.expected).toBe("SAMPLE IMPORT LLC**");
    expect(check?.status).toBe("matched");
  });

  describe("a draft laid out a little differently from the sample", () => {
    const twoLines: OcrPageModel[] = [{ page: 1, confidence: 100, text: "SHIPPING INSTRUCTION NOTIFY PARTY : SAMPLE IMPORT LLC SAMPLE CITY",
      textItems: [item("SHIPPING INSTRUCTION", 0.3, 0.02, "Bold"), item("NOTIFY PARTY :", 0.05, 0.2, "Bold"),
        item("SAMPLE IMPORT LLC", 0.05, 0.22), item("SAMPLE CITY", 0.05, 0.235)] }];
    const draft = (lines: [string, number][], more: ReturnType<typeof item>[] = []): OcrPageModel[] => [{ page: 1, confidence: 100,
      text: `SAMPLE LINE CO BILL OF LADING NOTIFY PARTY ${lines.map(([text]) => text).join(" ")}`,
      textItems: [item("SAMPLE LINE CO", 0.6, 0.02, "Bold"), item("BILL OF LADING", 0.6, 0.04, "Bold"), item("NOTIFY PARTY", 0.05, 0.3, "Bold"),
        ...lines.map(([text, y]) => item(text, 0.05, y)), ...more] }];
    const notify = (bl: TemplateRegion["bl"]): TaughtBlForm => ({ ...template, regions: [{ id: "notify", label: "Notify party",
      si: { x: 0.03, y: 0.215, width: 0.4, height: 0.04, page: 1 }, bl, rules: [{ kind: "same", ignore: { punctuation: true } }] }] });
    const check = (pages: OcrPageModel[], form: TaughtBlForm) => new SiBlComparerService()
      .compare(twoLines, pages, { requiredPhrases: [], blForms: [form] }).checks.find(entry => entry.id === "tpl:notify:0");
    // Drawn on a sample whose notify party was one line.
    const short = notify({ x: 0.03, y: 0.315, width: 0.4, height: 0.02, page: 1 });

    it("reads the BL box on to the end of its paragraph when the text runs below it", () => {
      expect(check(draft([["SAMPLE IMPORT LLC", 0.32], ["SAMPLE CITY", 0.335]]), short))
        .toMatchObject({ status: "matched", actual: "SAMPLE IMPORT LLC SAMPLE CITY", note: expect.stringContaining("ข้อความล้นกรอบแม่แบบ") });
    });

    it("stops at a printed title or a blank line, so the next box is not read", () => {
      const titled = check(draft([["SAMPLE IMPORT LLC", 0.32]], [item("PORT OF LOADING", 0.05, 0.335, "Bold"), item("SAMPLE CITY", 0.05, 0.35)]), short);
      expect(titled?.status).not.toBe("matched");
      expect(check(draft([["SAMPLE IMPORT LLC", 0.32], ["SAMPLE CITY", 0.4]]), short)?.status).not.toBe("matched");
      // Another box's lines printed straight below, in the same column, are not the SI's text: reading stops there.
      expect(check(draft([["SAMPLE IMPORT LLC", 0.32], ["TEN CONTAINERS ONLY", 0.335], ["SAMPLE CITY", 0.35]]), short)?.status)
        .not.toBe("matched");
    });

    it("uses the reader's own comparison when the box sits on the wrong place in this file and that matched", () => {
      const misplaced = notify({ x: 0.03, y: 0.6, width: 0.4, height: 0.03, page: 1 });
      expect(check(draft([["SAMPLE IMPORT LLC", 0.32], ["SAMPLE CITY", 0.335]]), misplaced))
        .toMatchObject({ status: "matched", label: "Notify party", note: expect.stringContaining("กรอบแม่แบบไม่ตรงกับไฟล์นี้") });
      // A real difference still flags.
      expect(check(draft([["SAMPLE EXPORT LLC", 0.32], ["SAMPLE CITY", 0.335]]), misplaced)?.status).not.toBe("matched");
    });

    it("keeps the box's verdict when the box is in place and only stops short", () => {
      // The rest is carried on below a blank line: not the box's paragraph, and not followed by the reader's "**" either.
      expect(check(draft([["SAMPLE IMPORT LLC **", 0.32], ["**SAMPLE CITY", 0.4]]), short)?.status).not.toBe("matched");
    });
  });
});

describe("a region carried over to the next page", () => {
  const side = { x: 0.1, y: 0.1, width: 0.3, height: 0.1, page: 1 };
  const base = { carrier: "SAMPLE LINE", keywords: ["SAMPLE LINE CO"], page: 1, boxes: {} };
  const goods = (more: unknown) => ({ ...base, regions: [{ id: "g", label: "Description of goods", si: side, bl: side,
    blMore: more, rules: [{ kind: "same", ignore: {} }] }] });

  it("keeps a side's other sections on any page, in reading order", () => {
    const form = BlForms.parse(goods([{ ...side, page: 3 }, { ...side, page: 2, y: 0.5 }, { ...side, page: 2, y: 0.3 }, { ...side, page: 1, y: 0.6 }]));
    expect(form.regions?.[0].blMore?.map(box => [box.page, box.y])).toEqual([[1, 0.6], [2, 0.3], [2, 0.5], [3, 0.1]]);
    expect(BlForms.parse(goods([])).regions?.[0].blMore).toBeUndefined();
    expect(() => BlForms.parse(goods(Array.from({ length: 9 }, () => side)))).toThrow(/ไม่เกิน 8 ส่วน/);
    expect(() => BlForms.parse({ ...base, regions: [{ label: "A", si: side, blMore: [{ ...side, page: 2 }], rules: [{ kind: "manual" }] }] }))
      .toThrow(/คลุมกรอบแรกก่อน/);
  });

  it("reads a heading's text printed in two places on one page as one value, top to bottom", () => {
    const si: OcrPageModel[] = [{ page: 1, confidence: 100, text: "DESCRIPTION OF GOODS : SAMPLE PARTS FOR TESTING ONLY",
      textItems: [item("DESCRIPTION OF GOODS :", 0.05, 0.2, "Bold"), item("SAMPLE PARTS", 0.05, 0.22), item("FOR TESTING ONLY", 0.05, 0.24)] }];
    const bl: OcrPageModel[] = [{ page: 1, confidence: 100, text: "SAMPLE LINE CO FOR TESTING ONLY SAMPLE PARTS",
      textItems: [item("SAMPLE LINE CO", 0.6, 0.02, "Bold"), item("SAMPLE PARTS", 0.05, 0.3), item("OTHER BOX TEXT", 0.05, 0.5),
        item("FOR TESTING ONLY", 0.55, 0.8)] }];
    const region: TemplateRegion = { id: "g", label: "Description of goods", rules: [{ kind: "same", ignore: {} }],
      si: { x: 0.03, y: 0.215, width: 0.4, height: 0.05, page: 1 },
      // Drawn lower part first: still read in reading order.
      bl: { x: 0.53, y: 0.795, width: 0.4, height: 0.03, page: 1 }, blMore: [{ x: 0.03, y: 0.295, width: 0.4, height: 0.03, page: 1 }] };
    expect(new CarrierTemplateService(si, bl).preview(region)).toMatchObject({ bl: "SAMPLE PARTS FOR TESTING ONLY", checks: [{ status: "matched" }] });
  });

  it("reads the boxes as one value, and compares it with the SI's", () => {
    const si: OcrPageModel[] = [{ page: 1, confidence: 100, text: "DESCRIPTION OF GOODS : SAMPLE PARTS FOR TESTING ONLY",
      textItems: [item("DESCRIPTION OF GOODS :", 0.05, 0.2, "Bold"), item("SAMPLE PARTS", 0.05, 0.22), item("FOR TESTING ONLY", 0.05, 0.24)] }];
    const bl: OcrPageModel[] = [
      { page: 1, confidence: 100, text: "SAMPLE LINE CO SAMPLE PARTS", textItems: [item("SAMPLE LINE CO", 0.6, 0.02, "Bold"), item("SAMPLE PARTS", 0.05, 0.9)] },
      { page: 2, confidence: 100, text: "FOR TESTING ONLY", textItems: [item("FOR TESTING ONLY", 0.05, 0.1)] },
    ];
    const region: TemplateRegion = { id: "g", label: "Description of goods", rules: [{ kind: "same", ignore: {} }],
      si: { x: 0.03, y: 0.215, width: 0.4, height: 0.05, page: 1 }, bl: { x: 0.03, y: 0.895, width: 0.4, height: 0.03, page: 1 },
      blMore: [{ x: 0.03, y: 0.095, width: 0.4, height: 0.03, page: 2 }] };
    const preview = new CarrierTemplateService(si, bl).preview(region);
    expect(preview).toMatchObject({ si: "SAMPLE PARTS FOR TESTING ONLY", bl: "SAMPLE PARTS FOR TESTING ONLY", checks: [{ status: "matched" }] });
    expect(preview.checks[0].blRectPages).toEqual([1, 2]);
    const template: TaughtBlForm = { ...base, regions: [region] };
    const check = new SiBlComparerService().compare(si, bl, { requiredPhrases: [], blForms: [template] }).checks.find(entry => entry.id === "tpl:g:0");
    expect(check).toMatchObject({ status: "matched", actual: "SAMPLE PARTS FOR TESTING ONLY" });
    // Without the continuation the first page alone falls short.
    expect(new CarrierTemplateService(si, bl).preview({ ...region, blMore: undefined }).checks[0].status).toBe("conflict");
  });
});

describe("CarrierTemplateService", () => {
  const sample = (y: number): OcrPageModel[] => [{ page: 1, confidence: 100, text: "NOTIFY PARTY SAMPLE IMPORT LLC",
    textItems: [{ text: "NOTIFY PARTY", x: 0.05, y, width: 0.1, height: 0.012, fontName: "Bold" },
      { text: "SAMPLE IMPORT LLC", x: 0.05, y: y + 0.02, width: 0.15, height: 0.012, fontName: "Courier" }] }];
  const covered: TemplateRegion = { id: "n", label: "Notify party", rules: [{ kind: "same", ignore: {} }],
    si: { x: 0.03, y: 0.215, width: 0.3, height: 0.025, page: 1 }, bl: { x: 0.03, y: 0.215, width: 0.3, height: 0.025, page: 1 } };

  it("reads each covered box on the sample and judges its rules there", () => {
    const preview = new CarrierTemplateService(sample(0.2), sample(0.2)).preview(covered);
    expect(preview).toMatchObject({ si: "SAMPLE IMPORT LLC", bl: "SAMPLE IMPORT LLC", checks: [{ status: "matched" }] });
  });

  it("saves each box with its printed title, and shows it moved on a sample printed lower", () => {
    const saved = new CarrierTemplateService(sample(0.2), sample(0.2)).withAnchors({ carrier: "X", keywords: [], page: 1, boxes: {}, regions: [covered] });
    expect(saved.regions?.[0].bl?.anchor).toMatchObject({ text: "NOTIFY PARTY" });
    const lower = new CarrierTemplateService(sample(0.25), sample(0.25));
    expect(lower.placed(saved.regions![0]).bl?.y).toBeCloseTo(0.265);
    expect(lower.preview(saved.regions![0]).bl).toBe("SAMPLE IMPORT LLC");
  });
});

describe("template boxes read values, not printed labels", () => {
  // A label and its value printed as one line ("BOOKING NO. X"), as on many SIs, and a BL whose box holds its heading.
  const si = (booking: string): OcrPageModel[] => [{ page: 1, confidence: 100, text: `BOOKING NO. ${booking} MARKS : DESTINATION: PORT A`,
    textItems: [item("CONSIGNEE :", 0.05, 0.1, "Bold"), item("NOTIFY :", 0.55, 0.1, "Bold"), item(`BOOKING NO. ${booking}`, 0.05, 0.3),
      item("MARKS :", 0.05, 0.5, "Bold"), item("DESTINATION: PORT A", 0.05, 0.52)] }];
  const bl: OcrPageModel[] = [{ page: 1, confidence: 100, text: "BOOKING NO. BK0001",
    textItems: [item("BOOKING NO.", 0.6, 0.3, "Bold"), item("BK0001", 0.6, 0.315)] }];
  const booking: TemplateRegion = { id: "b", label: "Booking number", rules: [{ kind: "same", ignore: {} }],
    si: { x: 0.04, y: 0.295, width: 0.3, height: 0.02, page: 1 }, bl: { x: 0.59, y: 0.295, width: 0.3, height: 0.035, page: 1 } };

  it("cuts the label off the box's first line, and leaves a BL heading out", () => {
    expect(new CarrierTemplateService(si("BK0001"), bl).preview(booking)).toMatchObject({ si: "BK0001", bl: "BK0001", checks: [{ status: "matched" }] });
  });

  it("reads later lines whole: a label inside marks is part of the marks", () => {
    const marks: TemplateRegion = { id: "m", label: "Marks", rules: [{ kind: "manual" }], si: { x: 0.04, y: 0.495, width: 0.4, height: 0.04, page: 1 } };
    expect(new CarrierTemplateService(si("BK0001"), bl).preview(marks).si).toBe("DESTINATION: PORT A");
  });

  it("hangs a box from the label alone, so the next SI with another number finds it", () => {
    const saved = new CarrierTemplateService(si("BK0001"), bl).withAnchors({ carrier: "X", keywords: [], page: 1, boxes: {}, regions: [booking] });
    expect(saved.regions?.[0].si?.anchor?.text).toBe("BOOKING NO.");
    expect(new CarrierTemplateService(si("ZZ9999"), bl).preview(saved.regions![0]).si).toBe("ZZ9999");
  });
});

describe("TemplateDraft: a first template from a sample pair", () => {
  const si: OcrPageModel[] = [{ page: 1, confidence: 100, text: "SHIPPING INSTRUCTION CONSIGNEE : SAMPLE IMPORT LLC NOTIFY : ACME TRADING",
    textItems: [item("SHIPPING INSTRUCTION", 0.3, 0.02, "Bold"), item("CONSIGNEE :", 0.05, 0.2, "Bold"), item("SAMPLE IMPORT LLC", 0.05, 0.22),
      item("NOTIFY :", 0.55, 0.2, "Bold"), item("ACME TRADING", 0.55, 0.22)] }];
  const bl: OcrPageModel[] = [{ page: 1, confidence: 100, text: "SAMPLE LINE CO BILL OF LADING CONSIGNEE SAMPLE IMPORT LLC",
    textItems: [item("SAMPLE LINE CO", 0.6, 0.02, "Bold"), item("BILL OF LADING", 0.6, 0.04, "Bold"), item("CONSIGNEE", 0.05, 0.3, "Bold"),
      item("SAMPLE IMPORT LLC", 0.05, 0.32)] }];

  it("covers each value the reader pairs, on both documents, in its own column, with a rule that passes on the sample", () => {
    const form = TemplateDraft.build(si, bl, "SAMPLE LINE");
    const consignee = form.regions?.find(region => region.label === "Consignee");
    expect(consignee?.rules).toEqual([{ kind: "same", ignore: {} }]);
    const service = new CarrierTemplateService(si, bl);
    expect(service.preview(consignee!)).toMatchObject({ si: "SAMPLE IMPORT LLC", bl: "SAMPLE IMPORT LLC" });
    expect(consignee?.si && consignee.si.x + consignee.si.width).toBeLessThan(0.55);
    expect(form).toMatchObject({ carrier: "SAMPLE LINE", siKeywords: ["SHIPPING INSTRUCTION"] });
  });

  it("splits rects into columns and keeps the one the value starts in", () => {
    const rect = (x: number) => ({ x, y: 0.2, width: 0.1, height: 0.01 });
    expect(TemplateDraft.column([rect(0.05), rect(0.6), rect(0.12)])).toEqual([rect(0.05), rect(0.12)]);
  });
});

describe("an SI box over the letterhead picture", () => {
  const box = { x: 0.05, y: 0.02, width: 0.3, height: 0.1, page: 1 };
  const region = (label: string): TemplateRegion => ({ id: "r", label, si: box, bl: box, rules: [{ kind: "same" }] });

  it("reads the shipper's default address when the SI box has no text", () => {
    const read = TemplateRules.siDefault(region("Shipper"), null);
    expect(read?.value.run.text).toBe(SI_BL_FIELDS.find(field => field.id === "shipper")!.si.defaultValue);
    expect(read?.box).toEqual({ page: 1, rect: { x: 0.05, y: 0.02, width: 0.3, height: 0.1 } });
  });

  it("keeps an empty box empty on a field with no default", () => {
    expect(TemplateRules.siDefault(region("Consignee"), null)).toBeNull();
  });
});
