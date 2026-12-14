import { describe, expect, it } from "vitest";
import type { OcrPageModel } from "@/core/models/compare/ocrPage.model";
import type { CompareProfile } from "@/core/models/compare/customerProfile.model";
import type { SiBlStatus } from "@/core/models/compare/siBl.model";
import { CustomerProfileRules } from "./customerProfile.rules";
import { SiBlComparerService } from "./siBlComparer.service";
import { SiBlHighlightService } from "./siBlHighlight.service";
// The YY (HAOHUA VIETNAM) check list, built from the boxes reviewers mark on the issued OBL of YY.156,
// run on the real files: draft 1 and revised draft 1 (both sent back), revised draft 2 (approved) and the
// issued OBL (scanned, OCR).
import profileJson from "./__fixtures__/profile-yy.json";
import draft1 from "./__fixtures__/bl-evergreen-yy156-draft1.json";
import revised1 from "./__fixtures__/bl-evergreen-yy156-revised1.json";
import draft2 from "./__fixtures__/bl-evergreen-yy156-draft2.json";
import obl from "./__fixtures__/bl-evergreen-yy156-ocr.json";
import si from "./__fixtures__/si-yy156.json";

const profile = CustomerProfileRules.parse(profileJson);
const run = (bl: unknown) => new SiBlComparerService().compare(structuredClone(si) as OcrPageModel[], structuredClone(bl) as OcrPageModel[], profile).checks;
const ids = (bl: unknown, ...statuses: SiBlStatus[]) => run(bl).filter(check => statuses.includes(check.status)).map(check => check.id);

describe("YY check list on YY.156", () => {
  it("is a valid profile that the SI selects by itself", () => {
    expect(CustomerProfileRules.detect([{ ...profile, id: 1, updatedBy: null, updatedAt: null }],
      (si as OcrPageModel[]).map(page => page.text).join(" "))?.name).toBe("YY - HAOHUA (VIETNAM)");
  });

  // The draft rounds of YY.156: each draft, what the reviewer wrote on it (แก้ไขครั้งที่ 1 / 2), the next draft.
  it("round 1 (DRAFT 1): flags every correction the reviewer wrote, and nothing else", () => {
    // Shipper: CO.,LTD -> CO.,LTD. / 2ROAD -> 2 ROAD / SONGKHLLA / THAILAND. ; delete TEL & FAX ; RAIL (SHPR VGM);
    // add NET WEIGHT, the shipped-on-board notation, STR 20 H2 / STANDARD THAI RUBBER / PRODUCT OF THAILAND, the free days,
    // "pls add agent at destination".
    expect(ids(draft1, "conflict")).toEqual(["shipper", "forbidden-0", "forbidden-1", "forbidden-2"]);
    expect(ids(draft1, "missing")).toEqual(["net", "onboardNotation", "phrase-0", "phrase-1", "phrase-2", "phrase-3", "checklist-0"]);
    expect(ids(draft1, "review")).toEqual([]);
  });

  it("round 2 (revised draft 1): only the misspelt wordings, naming the words to fix", () => {
    const checks = run(revised1);
    expect(checks.filter(check => check.status !== "matched").map(check => [check.id, check.status]))
      .toEqual([["phrase-0", "conflict"], ["phrase-3", "conflict"], ["checklist-0", "review"]]);
    const extra = (id: string) => checks.find(check => check.id === id)?.diff?.filter(part => part.kind === "extra").map(part => part.text);
    expect(extra("phrase-0")).toEqual(["TRAINGLE"]);
    // "{เลข}" takes 21 and 10: only the misspelling is a difference.
    expect(extra("phrase-3")).toEqual(["DEMURAGE"]);
  });

  it("round 3 (revised draft 2, approved): nothing to fix, only what a person confirms on every BL", () => {
    const checks = run(draft2);
    expect(checks.filter(check => check.status !== "matched").map(check => [check.id, check.status, check.manual]))
      .toEqual([["phrase-3", "review", true], ["checklist-0", "review", true]]);
    // The free days: the wording is right; the figures agreed for this order are for a person.
    expect(checks.find(check => check.id === "phrase-3")?.note).toContain("14 / 14");
    // The agent at destination: the system points at it.
    expect(checks.find(check => check.id === "checklist-0")?.actual).toMatch(/^EVERGREEN SHIPPING AGENCY \(VIETNAM\)/);
  });

  it("reads a party box and its \"*\" continuation as one value, on both documents", () => {
    // SI: consignee "…MINH*", description "*TAX ID:3801286363 / EMAIL:…". BL: "…TAX ID:3801286363 *" in the
    // box, "* EMAIL:…" under the goods ("**" for the notify party).
    const checks = run(draft2);
    for (const id of ["consignee", "notify"]) {
      const check = checks.find(candidate => candidate.id === id)!;
      expect(check.status).toBe("matched");
      expect(check.expected).toMatch(/TAX ID:3801286363 EMAIL:HHVN\.IMPORT@HAOHUATIRE\.COM$/);
      expect(check.actual).toMatch(/EMAIL:HHVN\.IMPORT@HAOHUATIRE\.COM$/);
    }
    // The continuation lines are not goods: the description no longer asks about them.
    expect(checks.find(check => check.id === "description")?.status).toBe("matched");
  });

  it("outlines the whole shipper box, with the differing words (and a forbidden TEL) marked inside it", () => {
    const area = (rects: { width: number; height: number }[] = []) => rects.reduce((sum, rect) => sum + rect.width * rect.height, 0);
    const checks = run(draft1);
    for (const id of ["shipper", "forbidden-0"]) {
      const check = checks.find(candidate => candidate.id === id)!;
      expect(check.status).toBe("conflict");
      // The BL box is all its lines; the words to fix are only part of it.
      expect(area(check.blFieldRects)).toBeGreaterThan(area(check.blRects) * 1.5);
    }
    // The SI shipper is the letterhead image: it is outlined as one area at the top left, above CONSIGNEE.
    const letterhead = checks.find(check => check.id === "shipper")?.siFieldRects;
    expect(letterhead).toHaveLength(1);
    expect(letterhead![0].x).toBeLessThan(0.05);
    expect(letterhead![0].y + letterhead![0].height).toBeLessThan(0.137);
  });

  it("knows where each heading is on both documents, so heading and value can share one colour", () => {
    const checks = run(draft1);
    for (const id of ["consignee", "notify", "loading", "vessel", "discharge"]) {
      const check = checks.find(candidate => candidate.id === id)!;
      expect(check.siHeadingRects?.length, `${id} SI heading`).toBeGreaterThan(0);
      expect(check.blHeadingRects?.length, `${id} BL heading`).toBeGreaterThan(0);
    }
    // Place of receipt borrows the SI port of loading; the PORT OF LOADING heading stays with port of loading.
    expect(checks.find(check => check.id === "receipt")?.siHeadingRects).toBeUndefined();
    const highlights = new SiBlHighlightService();
    const colour = (side: "SI" | "BL") => highlights.forSide(checks, side).find(item => item.checkId === "consignee")?.color;
    expect(colour("SI")).toBe(colour("BL"));
  });

  it("marks the SI vessel and port the notation is built from, so a missing notation still shows something", () => {
    const notation = run(draft1).find(check => check.id === "onboardNotation")!;
    expect(notation.status).toBe("missing");
    const vessel = run(draft1).find(check => check.id === "vessel")!;
    const loading = run(draft1).find(check => check.id === "loading")!;
    expect(notation.siRects?.length).toBeGreaterThanOrEqual(2);
    expect(notation.siRects).toEqual(expect.arrayContaining([...(vessel.siRects ?? []), ...(loading.siRects ?? [])].slice(0, 1)));
  });

  it("marks the notation's wording as built by the system, not quoted from the SI", () => {
    const notation = run(draft1).find(check => check.id === "onboardNotation")!;
    expect(notation.expected).toMatch(/^SHIPPED ON BOARD BY EVER OATH .* AT PENANG/);
    expect(notation.expectedFrom).toMatch(/Port of loading/);
    const phrases = run(draft1).filter(check => check.id.startsWith("phrase-"));
    expect(phrases.length).toBeGreaterThan(0);
    expect(phrases.every(check => check.expectedFrom)).toBe(true);
  });

  it("asks for NET WEIGHT and the on-board notation with no customer rules, because the SI states them", () => {
    const plain = (bl: unknown) => new SiBlComparerService().compare(structuredClone(si) as OcrPageModel[], structuredClone(bl) as OcrPageModel[]).checks;
    const status = (bl: unknown, id: string) => plain(bl).find(check => check.id === id);
    expect(status(draft1, "net")).toMatchObject({ status: "missing", note: expect.stringContaining("SI ระบุค่านี้ไว้") });
    expect(status(draft1, "onboardNotation")).toMatchObject({ status: "missing", note: expect.stringContaining("ON BOARD") });
    expect(status(draft2, "net")?.status).toBe("matched");
    expect(status(draft2, "onboardNotation")?.status).toBe("matched");
  });

  it("finds nothing red or amber on the approved draft 2 or the issued OBL", () => {
    expect(ids(draft2, "conflict", "missing")).toEqual([]);
    expect(ids(obl, "conflict", "missing")).toEqual([]);
  });
});

describe("check methods chosen per heading (YY)", () => {
  const withProfile = (bl: unknown, change: Partial<typeof profile> & Pick<CompareProfile, "ignoreThousands">) => new SiBlComparerService().compare(
    structuredClone(si) as OcrPageModel[], structuredClone(bl) as OcrPageModel[], { ...profile, ...change }).checks;
  const editItem = (json: unknown, from: string, to: string) => {
    const copy = structuredClone(json) as OcrPageModel[];
    const item = copy.flatMap(page => page.textItems ?? []).find(candidate => candidate.text.trim() === from);
    if (!item) throw new Error(`fixture has no item "${from}"`);
    item.text = to;
    return copy;
  };

  it("shipper character by character: names every word the carrier wrote differently in draft 1", () => {
    const shipper = run(draft1).find(check => check.id === "shipper");
    expect(shipper?.status).toBe("conflict");
    expect(shipper?.diff?.filter(part => part.kind === "missing").map(part => part.text)).toEqual(["CO.,LTD.", "2 ROAD,", "SONGKHLA", "THAILAND"]);
    expect(run(draft2).find(check => check.id === "shipper")?.status).toBe("matched");
  });

  it("gross weight written the same: 203360.000 is wrong even though the value is equal", () => {
    const gross = (bl: OcrPageModel[]) => withProfile(bl, {}).find(check => check.id === "gross");
    expect(gross(structuredClone(draft2) as OcrPageModel[])?.status).toBe("matched");
    const changed = gross(editItem(draft2, "203,360.000", "203360.000"));
    expect(changed?.status).toBe("conflict");
    expect(changed?.note).toContain("รูปแบบ");
    // Zeros at the end of the decimals are the same figure (reviewers accept 111,360.00 for 111,360.000).
    expect(gross(editItem(draft2, "203,360.000", "203,360.00"))?.status).toBe("matched");
    expect(gross(editItem(draft2, "203,360.000", "203,360"))?.status).toBe("matched");
    // With the thousands-comma rule ticked the comma may be left out, but other figures still count.
    expect(withProfile(editItem(draft2, "203,360.000", "203360.000"), { ignoreThousands: true }).find(check => check.id === "gross")?.status)
      .toBe("matched");
    expect(withProfile(editItem(draft2, "203,360.000", "203360.500"), { ignoreThousands: true }).find(check => check.id === "gross")?.status)
      .toBe("conflict");
    // The system's own check (value only) accepts it.
    expect(withProfile(editItem(draft2, "203,360.000", "203360.000"), { methods: {} }).find(check => check.id === "gross")?.status)
      .toBe("matched");
  });

  it("freight only has to appear: PREPAID found in OCEAN FREIGHT PREPAID", () => {
    expect(run(draft2).find(check => check.id === "freight")).toMatchObject({ status: "matched", actual: "PREPAID" });
  });

  it("a check left to a person keeps what the system saw but never decides", () => {
    const shipper = withProfile(draft1, { methods: { ...profile.methods, shipper: "manual" } }).find(check => check.id === "shipper");
    expect(shipper?.status).toBe("review");
    expect(shipper?.note).toMatch(/^กำหนดให้ตรวจด้วยคน · ระบบเห็นว่า: ไม่ตรงกัน/);
  });

  it("checks SI headings with no BL field by their value", () => {
    const checks = withProfile(draft2, { headingRules: [{ title: "BRANCH REF", method: "present" }, { title: "BOOKING NO", method: "manual" },
      { title: "NOT ON THIS SI", method: "present" }] }).filter(check => check.id.startsWith("heading-"));
    expect(checks.map(check => [check.expected, check.status])).toEqual([
      ["YY.156", "missing"], ["MVE26080194", "review"], ["NOT ON THIS SI", "review"],
    ]);
  });

  it("validates methods against what each check allows", () => {
    expect(() => CustomerProfileRules.parse({ ...profileJson, methods: { gross: "exact" } })).toThrow("gross");
    expect(() => CustomerProfileRules.parse({ ...profileJson, headingRules: [{ title: "REMARKS", method: "exact" }] })).toThrow();
    // "auto" is the default and is not stored; every other method is, "off" included (every check runs unless switched off).
    expect(CustomerProfileRules.parse({ ...profileJson, methods: { booking: "manual", shipper: "auto", net: "off" } }).methods)
      .toEqual({ booking: "manual", net: "off" });
  });
});

describe("weights split by container, and the NET WEIGHT line (YY)", () => {
  const editIn = (json: unknown, from: string, to: string) => {
    const copy = structuredClone(json) as OcrPageModel[];
    const item = copy.flatMap(page => page.textItems ?? []).find(candidate => candidate.text.trim() === from);
    if (!item) throw new Error(`fixture has no item "${from}"`);
    item.text = to;
    return copy;
  };
  const checkOf = (siPages: OcrPageModel[], bl: unknown, id: string) =>
    new SiBlComparerService().compare(siPages, structuredClone(bl) as OcrPageModel[], profile).checks.find(check => check.id === id);

  it("adds the 10 container weights and holds them against the SI's total as well as the BL's", () => {
    const totals = checkOf(structuredClone(si) as OcrPageModel[], draft2, "containerTotals");
    expect(totals?.status).toBe("matched");
    expect(totals?.actual).toContain("น้ำหนักรวม 10 ตู้รวมกัน 203,360 KGS · ยอดรวมใน BL 203,360 KGS · ใน SI 203,360 KGS");
    expect(totals?.siRects?.length).toBeGreaterThan(0);
    const wrongSi = checkOf(editIn(si, "203,360.000", "203,000.000"), draft2, "containerTotals");
    expect(wrongSi?.status).toBe("conflict");
    expect(wrongSi?.note).toContain("ใน SI 203,000 KGS ✗");
  });

  it("checks NET WEIGHT in the BL description against NETT in the SI weight column, by value", () => {
    expect(checkOf(structuredClone(si) as OcrPageModel[], draft2, "net")).toMatchObject({ status: "matched", expected: "201,600.000" });
    expect(checkOf(structuredClone(si) as OcrPageModel[], editIn(draft2, "201,600.00", "201,500.00"), "net")?.status).toBe("conflict");
    expect(checkOf(structuredClone(si) as OcrPageModel[], draft1, "net")?.status).toBe("missing");
  });
});

describe("checks left to a person", () => {
  it("are marked so the results page can offer a 'checked' tick, which the report records", async () => {
    const { SiBlReportService } = await import("./siBlReport.service");
    const result = new SiBlComparerService().compare(structuredClone(si) as OcrPageModel[], structuredClone(draft2) as OcrPageModel[],
      { ...profile, methods: { ...profile.methods, consignee: "manual" } });
    // Consignee set to "manual" here, plus the template's own person-checks (free days figures, agent).
    expect(result.checks.filter(check => check.manual).map(check => check.id)).toEqual(["consignee", "phrase-3", "checklist-0"]);
    const ticked = { ...result, checks: result.checks.map(check => check.manual ? { ...check, reviewed: true } : check) };
    const names = { main: "si.pdf", other: "bl.pdf" };
    expect(new SiBlReportService().toMarkdown(result, names)).toContain("[ ] ยังไม่ได้ตรวจ");
    expect(new SiBlReportService().toMarkdown(ticked, names)).toContain("[x] ตรวจแล้ว");
  });
});
