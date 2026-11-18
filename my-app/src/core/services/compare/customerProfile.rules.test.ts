import { describe, expect, it } from "vitest";
import type { CustomerProfile } from "@/core/models/compare/customerProfile.model";
import type { OcrPageModel } from "@/core/models/compare/ocrPage.model";
import { CustomerProfileRules, InvalidCustomerProfileError } from "./customerProfile.rules";
import { SiBlComparerService } from "./siBlComparer.service";
import blOne from "./__fixtures__/bl-one-xn214.json";
import siXn214 from "./__fixtures__/si-xn214.json";

const profile = (id: number, name: string, keywords: string[], extra: Partial<CustomerProfile> = {}): CustomerProfile =>
  ({ id, name, keywords, checks: ["vessel"], requiredPhrases: [], updatedBy: null, updatedAt: null, ...extra });

describe("CustomerProfileRules", () => {
  it("cleans input and keeps checks in display order", () => {
    expect(CustomerProfileRules.parse({ name: "  Shanghai   CMI ", keywords: ["CMI", " CMI ", ""],
      checks: ["description", "vessel"], requiredPhrases: ["21 DAYS FREE TIME"] })).toEqual({
      name: "Shanghai CMI", keywords: ["CMI"], checks: ["vessel", "description"], requiredPhrases: ["21 DAYS FREE TIME"],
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

  it("runs only the customer's checks", () => {
    const checks = new SiBlComparerService().compare(si(), bl(), { checks: ["vessel", "description"], requiredPhrases: [] }).checks;
    expect(checks.map(check => check.id)).toEqual(["vessel", "description"]);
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
