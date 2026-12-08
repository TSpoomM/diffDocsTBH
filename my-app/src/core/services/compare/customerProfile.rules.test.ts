import { describe, expect, it } from "vitest";
import type { CustomerProfile } from "@/core/models/compare/customerProfile.model";
import type { OcrPageModel } from "@/core/models/compare/ocrPage.model";
import { CustomerProfileRules, InvalidCustomerProfileError } from "./customerProfile.rules";
import { SiBlComparerService } from "./siBlComparer.service";
import { ALWAYS_ON_CHECKS } from "./siBlFields";
import blOne from "./__fixtures__/bl-one-xn214.json";
import siXn214 from "./__fixtures__/si-xn214.json";
import evergreenDraft from "./__fixtures__/bl-evergreen-yy156-draft1.json";
import evergreenScan from "./__fixtures__/bl-evergreen-yy156-ocr.json";

const profile = (id: number, name: string, keywords: string[], extra: Partial<CustomerProfile> = {}): CustomerProfile =>
  ({ id, name, keywords, checks: ["vessel"], requiredPhrases: [], forbiddenPhrases: [], methods: {}, headingRules: [], checklist: [], updatedBy: null, updatedAt: null, ...extra });

describe("CustomerProfileRules", () => {
  it("cleans input and keeps checks in display order", () => {
    expect(CustomerProfileRules.parse({ name: "  Shanghai   CMI ", keywords: ["CMI", " CMI ", ""],
      checks: ["description", "vessel"], requiredPhrases: ["21 DAYS FREE TIME"] })).toEqual({
      name: "Shanghai CMI", keywords: ["CMI"], checks: ["vessel", "description"], requiredPhrases: ["21 DAYS FREE TIME"],
      forbiddenPhrases: [], methods: {}, headingRules: [], checklist: [],
    });
  });

  it("rejects unknown checks, an empty check list and a missing name", () => {
    expect(() => CustomerProfileRules.parse({ name: "A", checks: ["vessel", "drop table"] })).toThrow(InvalidCustomerProfileError);
    expect(() => CustomerProfileRules.parse({ name: "A", checks: [] })).toThrow("อย่างน้อยหนึ่ง");
    expect(() => CustomerProfileRules.parse({ checks: ["vessel"] })).toThrow("ชื่อลูกค้า");
    expect(() => CustomerProfileRules.parse({ name: "A", checks: ["vessel"], id: "1" })).toThrow(InvalidCustomerProfileError);
  });

  it("detects the customer from whole words in the SI, preferring the longest keyword", () => {
    const profiles = [profile(1, "Haohua", ["HAOHUA"]), profile(2, "Haohua VN", ["HAOHUA (VIETNAM)"]), profile(3, "CMI", ["CMI RUBBER"])];
    expect(CustomerProfileRules.detect(profiles, "HAOHUA (VIETNAM) CO.,LTD")?.id).toBe(2);
    expect(CustomerProfileRules.detect(profiles, "SHANGHAI CMI RUBBER CO.,LTD")?.id).toBe(3);
    expect(CustomerProfileRules.detect(profiles, "ACMI RUBBERS")).toBeNull();
  });
});

describe("comparison with a customer profile", () => {
  const si = () => structuredClone(siXn214) as OcrPageModel[];
  const bl = () => structuredClone(blOne) as OcrPageModel[];

  it("runs only the customer's checks, plus the BL's own checks that always run", () => {
    const checks = new SiBlComparerService().compare(si(), bl(), { checks: ["vessel", "description"], requiredPhrases: [] }).checks;
    expect(checks.map(check => check.id).filter(id => !ALWAYS_ON_CHECKS.includes(id))).toEqual(["vessel", "description"]);
    expect(checks.find(check => check.id === "description")?.status).toBe("matched");
  });

  it("finds required wording even when it wraps onto the next line, and reports absent wording", () => {
    const checks = new SiBlComparerService().compare(si(), bl(), { checks: ["vessel"], requiredPhrases: [
      "21 DAYS FREE TIME DEMURRAGE / DETENTION COMBINED AT DESTINATION", "14 DAYS FREE DETENTION",
    ] }).checks;
    expect(checks.find(check => check.id === "phrase-0")).toMatchObject({ status: "matched", blPage: 2 });
    expect(checks.find(check => check.id === "phrase-1")).toMatchObject({ status: "missing", blPage: null });
  });
});

describe("forbidden BL wording", () => {
  const evergreen = () => structuredClone(evergreenDraft) as OcrPageModel[];
  const evergreenFixed = () => structuredClone(evergreenScan) as OcrPageModel[];
  const run = (bl: OcrPageModel[], forbiddenPhrases: { field: string | null; phrase: string }[]) =>
    new SiBlComparerService().compare(bl, bl, { checks: ["vessel"], requiredPhrases: [], forbiddenPhrases }).checks
      .filter(check => check.id.startsWith("forbidden-"));

  it("reads one rule per line, with an optional box name before a colon", () => {
    expect(CustomerProfileRules.forbiddenFromText("shipper: TEL\nShipper : FAX\n\nTEL: 66\nNotify party: E-MAIL")).toEqual([
      { field: "shipper", phrase: "TEL" }, { field: "shipper", phrase: "FAX" }, { field: null, phrase: "TEL: 66" },
      { field: "notify", phrase: "E-MAIL" },
    ]);
    expect(CustomerProfileRules.forbiddenToText([{ field: "shipper", phrase: "TEL" }, { field: null, phrase: "FAX" }])).toBe("shipper: TEL\nFAX");
  });

  it("validates rules: known boxes only, blanks and repeats dropped", () => {
    expect(CustomerProfileRules.parse({ name: "A", checks: ["vessel"], forbiddenPhrases: [
      { field: "shipper", phrase: " TEL " }, { field: "shipper", phrase: "tel" }, { field: null, phrase: "" },
    ] }).forbiddenPhrases).toEqual([{ field: "shipper", phrase: "TEL" }]);
    expect(() => CustomerProfileRules.parse({ name: "A", checks: ["vessel"], forbiddenPhrases: [{ field: "x", phrase: "TEL" }] }))
      .toThrow(InvalidCustomerProfileError);
    expect(() => CustomerProfileRules.parse({ name: "A", checks: ["vessel"], forbiddenPhrases: "TEL" })).toThrow(InvalidCustomerProfileError);
  });

  it("flags TEL and FAX left in the shipper box (Evergreen YY156 draft 1, corrected by hand)", () => {
    const checks = run(evergreen(), [{ field: "shipper", phrase: "TEL" }, { field: "shipper", phrase: "FAX" }]);
    expect(checks.map(check => check.status)).toEqual(["conflict", "conflict"]);
    expect(checks[0].actual).toMatch(/TEL :6674235200-8 FAX :6674355452$/);
    expect(checks[0].blRects).toHaveLength(1);
  });

  it("passes the corrected BL, and a phrase found only outside the named box", () => {
    expect(run(evergreenFixed(), [{ field: "shipper", phrase: "TEL" }]).map(check => check.status)).toEqual(["matched"]);
    // The consignee box of the same draft carries TEL; a shipper-only rule ignores it, a BL-wide rule does not.
    expect(run(evergreen(), [{ field: "consignee", phrase: "PHAM NHAT MINH" }, { field: null, phrase: "PHAM NHAT MINH" }])
      .map(check => check.status)).toEqual(["conflict", "conflict"]);
    expect(run(evergreen(), [{ field: "shipper", phrase: "PHAM NHAT MINH" }]).map(check => check.status)).toEqual(["matched"]);
  });
});
