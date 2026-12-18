import { describe, expect, it } from "vitest";
import type { OcrPageModel } from "@/core/models/compare/ocrPage.model";
import { DocumentRules } from "./documentRules";
import { SiBlComparerService } from "./siBlComparer.service";
import si from "./__fixtures__/si-yn168.json";
import draft from "./__fixtures__/bl-oocl-yn168-draft.json";
import fixed from "./__fixtures__/bl-oocl-yn168-fixed.json";

const compare = (bl: unknown) => {
  const presets = DocumentRules.presets();
  return new SiBlComparerService().compare(structuredClone(si) as OcrPageModel[], structuredClone(bl) as OcrPageModel[],
    DocumentRules.build(presets, DocumentRules.defaults(presets))).checks;
};
const find = (checks: ReturnType<typeof compare>, id: string) => checks.find(check => check.id === id);

describe("YN.168 (OOCL): the draft the reviewer accepted", () => {
  const checks = compare(fixed);

  it("reads every box of the OOCL form", () => {
    for (const id of ["receipt", "loading", "vessel", "discharge", "delivery", "freight", "originals", "booking", "packages", "net"]) {
      expect(find(checks, id)?.status, id).toBe("matched");
    }
  });

  it("takes the total from a weight column that also lists each container", () => {
    expect(find(checks, "gross")?.actual).toBe("203360.000KGS");
    expect(find(checks, "containerTotals")?.status).toBe("matched");
  });

  it("reads the notify party continued in the ALSO NOTIFY box, so only the real differences from the SI remain", () => {
    const notify = find(checks, "notify");
    expect(notify?.actual).toContain("JIAJING@HALCYONAGRI.COM");
    expect(notify?.changes).toContainEqual({ si: "32-8562", bl: "0532-8562", kind: "text" });
  });

  it("finds the SI's '160 PALLET' in the BL's '160 SHRINKWRAPPED PALLETS', and says so in the note of what to fix", () => {
    const description = find(checks, "description");
    // Two answers only: what the readers cannot settle goes to "ต้องแก้", its note saying why.
    expect(description?.status).toBe("conflict");
    expect(description?.note).toContain("PALLET / PALLETS");
    expect(description?.note).not.toContain("ไม่มีใน BL ที่ตรวจ: 160");
  });

  it("accepts the notation with the date after the port, OOCL's agent wording, and 'charged' in the clauses", () => {
    expect(find(checks, "onboardNotation")?.status).toBe("matched");
    // Found on the BL: the checklist item passes.
    expect(find(checks, "checklist-1")?.status).toBe("matched");
    expect(checks.some(check => check.id.startsWith("spelling-"))).toBe(false);
  });
});

describe("YN.168 (OOCL): the first draft", () => {
  const checks = compare(draft);

  it("flags what the reviewer corrected", () => {
    expect(find(checks, "shipper")?.actual).toContain("TEL : 66 74 235200-8");
    // The on-board date is not compared with the SI; that the BL shows one is the on-board line's check.
    expect(find(checks, "onboard")).toBeUndefined();
    expect(find(checks, "gross")).toMatchObject({ status: "conflict", actual: "206400.000KGS" });
    expect(find(checks, "onboardNotation")).toMatchObject({ status: "conflict" });
    expect(find(checks, "onboardNotation")?.note).toContain("ไม่มีวันที่ขึ้นเรือ");
    expect(find(checks, "checklist-0")?.status).toBe("missing");
  });

  it("does not read the shipper's FAX, the e-mail or the goods heading into other boxes", () => {
    expect(find(checks, "receipt")?.status).toBe("matched");
    expect(find(checks, "delivery")?.status).toBe("matched");
    expect(find(checks, "vessel")?.status).toBe("matched");
  });
});
