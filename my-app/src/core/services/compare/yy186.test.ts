import { describe, expect, it } from "vitest";
import type { OcrPageModel } from "@/core/models/compare/ocrPage.model";
import { DocumentRules } from "./documentRules";
import { SiBlComparerService } from "./siBlComparer.service";
import si from "./__fixtures__/si-yy186.json";
import draft from "./__fixtures__/bl-one-yy186-draft.json";
import fixed from "./__fixtures__/bl-one-yy186-fixed.json";

const compare = (bl: unknown) => {
  const presets = DocumentRules.presets();
  return new SiBlComparerService().compare(structuredClone(si) as OcrPageModel[], structuredClone(bl) as OcrPageModel[],
    DocumentRules.build(presets, DocumentRules.defaults(presets))).checks;
};
const status = (checks: ReturnType<typeof compare>, id: string) => checks.find(check => check.id === id)?.status;

describe("YY.186 (ONE): the draft the reviewer accepted", () => {
  const checks = compare(fixed);

  it("reads the booking glued to its heading and the package count from its own column", () => {
    expect(status(checks, "booking")).toBe("matched");
    expect(status(checks, "packages")).toBe("matched");
  });

  it("joins the notify party continued under NP> with its TEL / FAX / EMAIL", () => {
    expect(status(checks, "notify")).toBe("matched");
  });

  it("finds 'SHIPPED ON BOARD <date> BY <vessel>' without AT, and a heading followed by a dashed line is not blank", () => {
    expect(status(checks, "onboardNotation")).toBe("matched");
    expect(checks.some(check => check.id.startsWith("blank-"))).toBe(false);
    expect(checks.some(check => check.id.startsWith("spelling-"))).toBe(false);
  });

  it("still reports what really differs from the SI", () => {
    expect(status(checks, "shipper")).toBe("conflict"); // CO.,LTD. vs CO., LTD. (shipper-exact default)
    expect(status(checks, "loading")).toBe("conflict"); // PENANG vs PORT KLANG
  });
});

describe("YY.186 (ONE): the first draft", () => {
  const checks = compare(draft);

  it("misses the on-board notation the SI asks for and leaves PRODUCTION DATE blank", () => {
    expect(status(checks, "onboardNotation")).toBe("missing");
    expect(checks.find(check => check.id.startsWith("blank-"))?.actual).toContain("PRODUCTION DATE");
  });
});
