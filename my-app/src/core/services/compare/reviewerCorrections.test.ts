import { describe, expect, it } from "vitest";
import type { OcrPageModel } from "@/core/models/compare/ocrPage.model";
import type { SiAnalysis } from "@/core/models/compare/customerProfile.model";
import { BlFieldExtractorService } from "./blFieldExtractor.service";
import { DocumentRules } from "./documentRules";
import { SiBlComparerService } from "./siBlComparer.service";
import { SI_BL_FIELDS } from "./siBlFields";
import blOne from "./__fixtures__/bl-one-xn214.json";
import siXn214 from "./__fixtures__/si-xn214.json";

/**
 * What reviewers correct beyond the SI (seen across carriers): a measurement that is really the weight in
 * tonnes, free time with the days the SI asked for, an undated shipped-on-board line, empty labels in the
 * marks, and the customer's way of writing weights. The fixtures are edited; the added wording is made up.
 */
type Item = NonNullable<OcrPageModel["textItems"]>[number];
const copy = (json: unknown) => structuredClone(json) as OcrPageModel[];
const items = (pages: OcrPageModel[], page: number) => pages[page - 1].textItems!;
const near = (pages: OcrPageModel[], page: number, text: string, y: number): Item => {
  const item = items(pages, page).find(candidate => candidate.text === text && Math.abs(candidate.y - y) < 0.004);
  if (!item) throw new Error(`fixture has no "${text}" near y ${y}`);
  return item;
};
/** Adds a line of made-up words to an SI page, in the page's font, below everything else. */
const addLine = (pages: OcrPageModel[], page: number, words: string[], y = 0.97) => {
  let x = 0.05;
  for (const text of words) {
    items(pages, page).push({ text, x, y, width: text.length * 0.007, height: 0.01, fontName: items(pages, page)[0].fontName });
    x += text.length * 0.007 + 0.007;
  }
  pages[page - 1].text += ` ${words.join(" ")}`;
};
const check = (si: OcrPageModel[], bl: OcrPageModel[], id: string, profile = { requiredPhrases: [] as string[] }) =>
  new SiBlComparerService().compare(si, bl, profile).checks.find(entry => entry.id === id);

describe("measurement (CBM)", () => {
  it("passes a real volume and flags one equal to the cargo's weight in tonnes", () => {
    expect(check(copy(siXn214), copy(blOne), "measurement")).toMatchObject({ status: "matched", actual: "210 CBM" });
    const bl = copy(blOne);
    near(bl, 2, "210.000CBM", 0.103).text = "201.600CBM";
    const result = check(copy(siXn214), bl, "measurement");
    expect(result?.status).toBe("conflict");
    expect(result?.note).toContain("201.6 ตัน");
  });
});

describe("free time the SI asks for", () => {
  it("is checked only when the SI states the days, and by the number of days", () => {
    expect(check(copy(siXn214), copy(blOne), "freeTime")).toBeUndefined();
    const si = copy(siXn214);
    addLine(si, 1, ["PLEASE", "SHOW", "21", "DAYS", "FREE", "TIME", "AT", "DESTINATION"]);
    expect(check(si, copy(blOne), "freeTime")?.status).toBe("matched");
    const fewer = copy(blOne);
    near(fewer, 2, "21", 0.292).text = "14";
    expect(check(structuredClone(si), fewer, "freeTime")).toMatchObject({ status: "conflict", note: "SI ขอ 21 วัน แต่ BL เขียน 14 วัน" });
    const none = copy(blOne);
    for (const word of ["21", "DAYS", "FREE", "TIME"]) none[1].textItems = items(none, 2).filter(item => item !== near(none, 2, word, 0.292));
    none[1].textItems = items(none, 2).filter(item => !(item.text === "DETENTION" && Math.abs(item.y - 0.305) < 0.004));
    expect(check(structuredClone(si), none, "freeTime")?.status).toBe("missing");
  });
});

describe("shipped-on-board date", () => {
  it("wants a date in the line when the on-board date box is empty and the SI asks for one", () => {
    expect(check(copy(siXn214), copy(blOne), "onboardNotation")?.status).toBe("matched");
    const bl = copy(blOne);
    const date = ["28", "MAR", "2026"].map(text => near(bl, 1, text, 0.747));
    bl[0].textItems = items(bl, 1).filter(item => !date.includes(item));
    const result = check(copy(siXn214), bl, "onboardNotation");
    expect(result?.status).toBe("conflict");
    expect(result?.note).toContain("ไม่มีวันที่ขึ้นเรือ");
  });
});

describe("empty labels in the marks", () => {
  it("flags a label followed by another label with its value (DOP: then GROSS WEIGHT: 1290 KGS)", () => {
    const bl = copy(blOne);
    const value = ["09-10", "MAR", "2026"].map(text => near(bl, 2, text, 0.166));
    bl[1].textItems = items(bl, 2).filter(item => !value.includes(item));
    // "1290 KGS" moved up beside "GROSS WEIGHT:", as many forms print it.
    near(bl, 2, "1290", 0.191).y = 0.178;
    near(bl, 2, "1290", 0.178).x = 0.189;
    near(bl, 2, "KGS", 0.191).y = 0.178;
    const kgs = items(bl, 2).filter(item => item.text === "KGS" && Math.abs(item.y - 0.178) < 0.004 && item.x < 0.3)[0];
    kgs.x = 0.239;
    const blanks = new SiBlComparerService().compare(copy(siXn214), bl).checks.filter(entry => entry.id.startsWith("blank-"));
    expect(blanks.map(entry => entry.actual)).toEqual(["PRODUCTION DATE:"]);
  });
});

describe("the customer's way of writing weights", () => {
  const style = { requiredPhrases: [] as string[], weightWording: true };
  /** The same SI with the net and gross written out, so N.W. / G.W. on the BL are the carrier's own. */
  const siInWords = () => {
    const si = copy(siXn214);
    for (const page of si) {
      page.text = page.text.replace(/N\.W\./g, "NETT WEIGHT").replace(/G\.W\./g, "GROSS WEIGHT");
      for (const item of page.textItems ?? []) item.text = item.text.replace(/^N\.W\.:$/, "NETT WEIGHT:").replace(/^G\.W\.:$/, "GROSS WEIGHT:");
    }
    return si;
  };

  it("follows the SI when it writes N.W. / G.W. itself", () => {
    expect(check(copy(siXn214), copy(blOne), "weightWording", style)?.status ?? "none").not.toBe("conflict");
  });

  it("wants NETT WEIGHT in full and no G.W. the SI doesn't have", () => {
    const result = check(siInWords(), copy(blOne), "weightWording", style);
    expect(result?.status).toBe("conflict");
    expect(result?.note).toContain("เขียนเต็มเป็น NETT WEIGHT");
    expect(result?.note).toContain("ลบบรรทัด G.W.");
    const fixed = copy(blOne);
    near(fixed, 2, "N.W.:", 0.204).text = "NETT WEIGHT:";
    fixed[1].textItems = items(fixed, 2).filter(item => !(Math.abs(item.y - 0.216) < 0.004 && item.x > 0.34 && item.x < 0.6));
    expect(check(siInWords(), fixed, "weightWording", style)?.status).toBe("matched");
  });

  it("is ticked for Teck Bee Hang's SIs, with TEL / FAX kept out of the shipper box once", () => {
    const analysis = (shipper: string): SiAnalysis => ({ findings: [{ title: "SHIPPER", value: shipper, page: 1, source: "heading",
      checkId: "shipper", checkLabel: null, reason: "" }], suggestedChecks: [], suggestedKeywords: [], scanned: false });
    expect(DocumentRules.fromSi(analysis("SAMPLE TRADING CO.,LTD."))).toEqual([]);
    const rules = [...DocumentRules.presets(), ...DocumentRules.fromSi(analysis("TECK BEE HANG CO.,LTD. 1 SAMPLE ROAD"))];
    expect(DocumentRules.defaults(rules)).toContain("si-tbh-style");
    const profile = DocumentRules.build(rules, [...DocumentRules.defaults(rules), "shipper-no-contact"]);
    expect(profile.weightWording).toBe(true);
    expect(profile.forbiddenPhrases).toEqual([{ field: "shipper", phrase: "TEL" }, { field: "shipper", phrase: "FAX" }]);
  });
});

describe("goods on an attachment page", () => {
  const word = (text: string, x: number, y: number) => ({ text, x, y, width: text.length * 0.008, height: 0.012, fontName: "Courier" });
  /** Page 1 has the goods table; page 2 the attachment, whose description starts "DESCRIPTION OF GOODS: …". */
  const bl: OcrPageModel[] = [
    { page: 1, confidence: 100, text: "", textItems: [word("BILL OF LADING", 0.6, 0.03), word("DESCRIPTION OF GOODS", 0.4, 0.4),
      word("PLEASE SEE ATTACHMENT", 0.4, 0.43)] },
    { page: 2, confidence: 100, text: "", textItems: [word("ATTACHMENT LIST", 0.1, 0.1), word("SHIPPING MARKS:", 0.1, 0.4),
      word("SAMPLE MARK 7", 0.1, 0.414), word("DESCRIPTION OF GOODS: SAMPLE", 0.55, 0.2), word("WIDGETS", 0.55, 0.214)] },
  ];

  it("keeps a labelled DESCRIPTION OF GOODS line as goods, not as the title of the goods table", () => {
    const reader = new BlFieldExtractorService();
    const doc = reader.read(structuredClone(bl));
    // The reader takes the line for a box title; the goods still keep it and what follows it.
    expect([...doc.headings].map(segment => segment.text)).toContain("DESCRIPTION OF GOODS: SAMPLE");
    const texts = reader.goodsBlocks(doc).flat().map(segment => segment.text);
    expect(texts).toContain("DESCRIPTION OF GOODS: SAMPLE");
    expect(texts).toContain("WIDGETS");
  });
});

describe("an on-board date not filled in yet", () => {
  it("says the draft has no date yet (XX) rather than that it could not be read", () => {
    const bl = copy(blOne);
    near(bl, 1, "28", 0.747).text = "XX";
    const result = check(copy(siXn214), bl, "onboard");
    expect(result?.status).toBe("review");
    expect(result?.note).toContain("ยังไม่ใส่วันที่");
  });
});

describe("a scanned form's own boxes", () => {
  const word = (text: string, x: number, y: number) => ({ text, x, y, width: text.length * 0.008, height: 0.012, fontName: "Courier" });
  const page = (...items: ReturnType<typeof word>[]): OcrPageModel[] => [{ page: 1, confidence: 100, text: "", textItems: items }];

  it("flags a label the marks end on, with the container list right below it (DOP: then a container line)", () => {
    const bl = page(word("BILL OF LADING", 0.6, 0.03), word("DESCRIPTION OF GOODS", 0.4, 0.3),
      word("SAMPLE MARK", 0.05, 0.33), word("LOT NO.: A1-A9", 0.05, 0.345), word("DOP:", 0.05, 0.36),
      word("ABCU1234567/SEAL001", 0.05, 0.375));
    const blanks = new SiBlComparerService().compare(copy(siXn214), bl).checks.filter(entry => entry.id.startsWith("blank-"));
    expect(blanks.map(entry => entry.actual)).toEqual(["DOP:"]);
  });

  it("reads a dated Shipped On Board box, the month first (Oct.10,2026)", () => {
    expect(BlFieldExtractorService.dated("Date Oct.10,2026")).toBe(true);
    const reader = new BlFieldExtractorService();
    const dated = reader.onBoardBox(reader.read(page(word("BILL OF LADING", 0.6, 0.03), word("Shipped On Board", 0.2, 0.9),
      word("Date", 0.03, 0.92), word("PENANG, MALAYSIA", 0.17, 0.92), word("Oct.10,2026", 0.07, 0.928), word("SAMPLE SHIP 001N", 0.17, 0.94))));
    expect(dated?.text).toContain("Oct.10,2026");
    const empty = reader.onBoardBox(reader.read(page(word("BILL OF LADING", 0.6, 0.03), word("Shipped On Board", 0.2, 0.9), word("Date", 0.03, 0.92))));
    expect(empty).toBeNull();
  });
});

describe("the net weight on a scan", () => {
  it("is read past a speck taken for a dot (NET WEIGHT. : 1,000.00KGS)", () => {
    const patterns = SI_BL_FIELDS.find(field => field.id === "net")!.bl.patterns!;
    expect(patterns.map(pattern => "NET WEIGHT. : 1,000.00KGS".match(pattern)?.[1]).find(Boolean)).toBe("1,000.00");
  });
});

describe("marks run on from the description", () => {
  const word = (text: string, x: number, y: number) => ({ text, x, y, width: text.length * 0.008, height: 0.01, fontName: "Courier" });
  const si: OcrPageModel[] = [{ page: 1, confidence: 100, text: "SHIPPING INSTRUCTION", textItems: [
    word("SHIPPING INSTRUCTION", 0.4, 0.03), word("SHIPPER :", 0.05, 0.08), word("SAMPLE TRADING CO.,LTD.", 0.2, 0.08),
    word("MARKS", 0.05, 0.3), word("DESCRIPTION", 0.4, 0.3),
    word("SAMPLE MARK", 0.05, 0.32), word("LOT NO.: A1-A9", 0.05, 0.335), word("DESTINATION: SAMPLE PORT", 0.05, 0.35),
    word("80 BOXES", 0.4, 0.32), word("COMMODITY: SAMPLE WIDGETS", 0.4, 0.335), word("PACKING: 10 PER BOX", 0.4, 0.35),
  ] }];
  /** One goods column, the description then the marks, with or without a title between them. */
  const bl = (title: boolean): OcrPageModel[] => [{ page: 1, confidence: 100, text: "", textItems: [
    word("BILL OF LADING", 0.6, 0.03), word("DESCRIPTION OF GOODS", 0.05, 0.3),
    word("80 BOXES", 0.05, 0.32), word("COMMODITY: SAMPLE WIDGETS", 0.05, 0.332), word("PACKING: 10 PER BOX", 0.05, 0.344),
    ...(title ? [word("MARKS:", 0.05, 0.356)] : []),
    word("SAMPLE MARK", 0.05, 0.368), word("LOT NO.: A1-A9", 0.05, 0.38), word("DESTINATION: SAMPLE PORT", 0.05, 0.392),
  ] }];

  it("wants a MARKS: title between them, and is quiet once it is there", () => {
    expect(new SiBlComparerService().compare(structuredClone(si), bl(false)).checks.find(entry => entry.id === "marksLabel")?.status).toBe("review");
    expect(new SiBlComparerService().compare(structuredClone(si), bl(true)).checks.find(entry => entry.id === "marksLabel")).toBeUndefined();
  });
});

describe("phone numbers in one party box", () => {
  const word = (text: string, x: number, y: number) => ({ text, x, y, width: text.length * 0.008, height: 0.01, fontName: "Courier" });
  const si: OcrPageModel[] = [{ page: 1, confidence: 100, text: "SHIPPING INSTRUCTION", textItems: [
    word("SHIPPING INSTRUCTION", 0.4, 0.03), word("NOTIFY :", 0.05, 0.08), word("SAMPLE BUYER LTD", 0.05, 0.095),
    word("TEL : 0111-2222 3333", 0.05, 0.11), word("FAX : 11-2222 4444", 0.05, 0.125),
  ] }];
  const bl = (fax: string): OcrPageModel[] => [{ page: 1, confidence: 100, text: "", textItems: [
    word("BILL OF LADING", 0.6, 0.03), word("NOTIFY PARTY", 0.05, 0.08), word("SAMPLE BUYER LTD", 0.05, 0.095),
    word("TEL : 0111-2222 3333", 0.05, 0.11), word(`FAX : ${fax}`, 0.05, 0.125), word("PORT OF LOADING", 0.05, 0.2),
  ] }];
  const phone = (fax: string) => new SiBlComparerService().compare(structuredClone(si), bl(fax)).checks.find(entry => entry.id === "phoneCode-notify");

  it("asks about a FAX that lost the start of the TEL's area code, and is quiet once it is whole", () => {
    expect(phone("11-2222 4444")).toMatchObject({ status: "review", expected: "FAX 0111-2222 4444" });
    expect(phone("0111-2222 4444")).toBeUndefined();
  });
});

describe("spelling on the form's own print", () => {
  const word = (text: string, x: number, y: number) => ({ text, x, y, width: text.length * 0.008, height: 0.01, fontName: "Courier" });
  const si: OcrPageModel[] = [{ page: 1, confidence: 100, text: "SHIPPING INSTRUCTION", textItems: [word("SHIPPING INSTRUCTION", 0.4, 0.03)] }];
  const bl = (line: string): OcrPageModel[] => [{ page: 1, confidence: 100, text: "", textItems: [word("BILL OF LADING", 0.6, 0.03), word(line, 0.05, 0.9)] }];
  const spelt = (line: string) => new SiBlComparerService().compare(structuredClone(si), bl(line)).checks.filter(entry => entry.id.startsWith("spelling-"));

  it("leaves the carrier's printed sentences alone but still checks what it typed", () => {
    expect(spelt("See clause 9 on reverse of this bill of Landing.")).toEqual([]);
    expect(spelt("SEE SAMPLE BILL OF LANDING")).toHaveLength(1);
  });
});
