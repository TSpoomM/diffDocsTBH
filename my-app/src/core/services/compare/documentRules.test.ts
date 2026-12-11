import { describe, expect, it } from "vitest";
import type { OcrPageModel } from "@/core/models/compare/ocrPage.model";
import { DocumentRules } from "./documentRules";
import { SiBlComparerService } from "./siBlComparer.service";
import { SiHeadingAnalyzerService } from "./siHeadingAnalyzer.service";
import si from "./__fixtures__/si-yy156.json";
import draft1 from "./__fixtures__/bl-evergreen-yy156-draft1.json";
import draft2 from "./__fixtures__/bl-evergreen-yy156-draft2.json";

const presets = DocumentRules.presets();
const compare = (bl: unknown, selected: string[], phrasesText = "") => new SiBlComparerService()
  .compare(structuredClone(si) as OcrPageModel[], structuredClone(bl) as OcrPageModel[], DocumentRules.build(presets, selected, phrasesText)).checks;

describe("rules chosen per comparison", () => {
  it("ticks every general rule but TEL / FAX by default", () => {
    expect(DocumentRules.defaults(presets)).toEqual(["shipper-exact", "parties-exact", "gross-format", "ignore-case", "ignore-punctuation-space", "free-days", "agent"]);
    expect(DocumentRules.build(presets, DocumentRules.defaults(presets))).toMatchObject({ forbiddenPhrases: [], ignoreCase: true, ignorePunctuationSpace: true, ignoreThousands: false,
      methods: { shipper: "exact", consignee: "exact", notify: "exact", gross: "numberExact" } });
  });

  it("with the default alone, names every shipper word the reviewer corrected on YY.156 draft 1", () => {
    const shipper = compare(draft1, ["shipper-exact"]).find(check => check.id === "shipper");
    expect(shipper?.status).toBe("conflict");
    expect(shipper?.diff?.filter(part => part.kind === "missing").map(part => part.text)).toEqual(["CO.,LTD.", "2 ROAD,", "SONGKHLA", "THAILAND"]);
  });

  it("ticked rules and typed wording find all of the reviewer's corrections on draft 1, and pass draft 2", () => {
    const all = presets.map(rule => rule.id);
    const typed = "STR 20 H2 (IN TRIANGLE)\nSTANDARD THAI RUBBER\nPRODUCT OF THAILAND";
    const flagged = (bl: unknown) => compare(bl, all, typed).filter(check => check.status === "conflict" || check.status === "missing")
      .map(check => check.id);
    expect(flagged(draft1)).toEqual(expect.arrayContaining(["shipper", "net", "onboardNotation", "phrase-0", "phrase-1", "phrase-2",
      "forbidden-0", "forbidden-1", "checklist-0", "checklist-1"]));
    expect(flagged(draft2)).toEqual([]);
    expect(DocumentRules.describe(presets, ["agent"], typed)).toEqual(["ให้คนเช็ก agent ปลายทาง",
      'BL ต้องมี "STR 20 H2 (IN TRIANGLE)"', 'BL ต้องมี "STANDARD THAI RUBBER"', 'BL ต้องมี "PRODUCT OF THAILAND"']);
  });

  it("suggests the SI's headings that have no BL box, unticked, leaving out the signature block", () => {
    const fromSi = DocumentRules.fromSi(new SiHeadingAnalyzerService().analyze(structuredClone(si) as OcrPageModel[]));
    expect(fromSi.map(rule => rule.label)).toEqual(expect.arrayContaining(["BL ต้องมี BRANCH REF: YY.156"]));
    expect(fromSi.some(rule => rule.label.includes("REMARKS"))).toBe(false);
    // The STR triangle marks (a picture on this SI) and the shipper's own house style start ticked.
    expect(DocumentRules.defaults(fromSi)).toEqual(["si-str-triangle", "si-tbh-style"]);
    const branch = fromSi.find(rule => rule.label.includes("BRANCH REF"))!;
    expect(compare(draft2, []).some(check => check.id.startsWith("heading-"))).toBe(false);
    const checks = new SiBlComparerService().compare(structuredClone(si) as OcrPageModel[], structuredClone(draft2) as OcrPageModel[],
      DocumentRules.build([branch], [branch.id]));
    expect(checks.checks.find(check => check.id.startsWith("heading-"))).toMatchObject({ expected: "YY.156", status: "missing" });
  });

  it("asks for the STR triangle marks the SI prints as a picture: missing on draft 1, found on draft 2", () => {
    const fromSi = DocumentRules.fromSi(new SiHeadingAnalyzerService().analyze(structuredClone(si) as OcrPageModel[]));
    const triangle = (bl: unknown) => new SiBlComparerService().compare(structuredClone(si) as OcrPageModel[], structuredClone(bl) as OcrPageModel[],
      DocumentRules.build(fromSi, ["si-str-triangle"])).checks.find(check => check.id === "checklist-0");
    expect(triangle(draft1)?.status).toBe("missing");
    expect(triangle(draft2)?.status).toBe("review");
  });

  it("does not offer the STR triangle for a blend or a compound", () => {
    const analysis = (marks: string) => ({ findings: [{ title: "MARKS & NUMBERS", value: marks, page: 1, source: "table" as const,
      checkId: "marks", checkLabel: null, reason: "" }], suggestedChecks: [], suggestedKeywords: [], scanned: false });
    expect(DocumentRules.fromSi(analysis("NATURAL RUBBER STR20 DOP: 01 JAN")).map(rule => rule.id)).toEqual(["si-str-triangle"]);
    expect(DocumentRules.fromSi(analysis("MIXTURE (97.5%STR20 + 2.5% SBR1502)"))).toEqual([]);
    expect(DocumentRules.fromSi(analysis("COMPOUND RUBBER 20"))).toEqual([]);
  });

  it("lets a person set how single checks run, over what the ticked rules say", () => {
    const defaults = DocumentRules.defaults(presets);
    const profile = DocumentRules.build(presets, defaults, "", { shipper: "auto", booking: "off", vessel: "manual" });
    expect(profile.methods).toEqual({ consignee: "exact", notify: "exact", gross: "numberExact", booking: "off", vessel: "manual" });
    expect(DocumentRules.describe(presets, [], "", { booking: "off" })).toEqual(["Booking number: ไม่ต้องตรวจ"]);
    const checks = new SiBlComparerService().compare(structuredClone(si) as OcrPageModel[], structuredClone(draft1) as OcrPageModel[], profile).checks;
    expect(checks.some(check => check.id === "booking")).toBe(false);
    expect(checks.find(check => check.id === "vessel")?.status).toBe("review");
  });
});
