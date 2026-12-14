import { describe, expect, it } from "vitest";
import type { SiBlCheck, SiBlStatus } from "@/core/models/compare/siBl.model";
import { SiBlCorrectionService } from "./siBlCorrection.service";

// Made-up checks: no real document.
const check = (id: string, status: SiBlStatus, expected: string, actual: string, extra: Partial<SiBlCheck> = {}): SiBlCheck =>
  ({ id, label: id, expected, actual, status, siPage: 1, blPage: 1, ...extra });

describe("SiBlCorrectionService", () => {
  it("asks a person about every check that is not matching, worst first", () => {
    const checks = [check("a", "review", "", ""), check("b", "matched", "", ""), check("c", "conflict", "", ""), check("d", "missing", "", "")];
    expect(SiBlCorrectionService.toDecide(checks).map(entry => entry.id)).toEqual(["c", "d", "a"]);
    expect(SiBlCorrectionService.allDecided(checks)).toBe(false);
    expect(SiBlCorrectionService.allDecided(checks.map(entry => ({ ...entry, verdict: "ok" as const })))).toBe(true);
  });

  it("suggests a line in the carrier's words for each kind of check", () => {
    expect(SiBlCorrectionService.suggest(check("notify", "conflict", "SAMPLE CO LTD\nROOM 1", "SAMPLE CO LTD ROOM 2", { label: "Notify party" })))
      .toBe('Notify party: please amend to read "SAMPLE CO LTD ROOM 1" (now "SAMPLE CO LTD ROOM 2").');
    expect(SiBlCorrectionService.suggest(check("net", "missing", "201,000.00", "", { label: "Total net weight (KGS)" })))
      .toBe('Total net weight (KGS): please add "201,000.00".');
    expect(SiBlCorrectionService.suggest(check("spelling-0", "conflict", "TRIANGLE", "TRAINGLE")))
      .toBe('Please correct "TRAINGLE" to "TRIANGLE".');
    expect(SiBlCorrectionService.suggest(check("forbidden-1", "conflict", 'ห้ามมี "FAX" ในช่อง Shipper', "FAX 0-1111")))
      .toBe('Please remove "FAX" from the Shipper box.');
    expect(SiBlCorrectionService.suggest(check("blank-0", "missing", "LOT NO.: (ต้องมีข้อมูล)", "LOT NO.:")))
      .toBe("LOT NO.: please fill in the value (it is left blank).");
    expect(SiBlCorrectionService.suggest(check("checklist-1", "missing", "agent ปลายทาง", "", { label: "agent ปลายทาง" })))
      .toBe("Please show the destination agent's name and address.");
    expect(SiBlCorrectionService.suggest(check("email-0", "conflict", "X@SAMPLE.???", "X@SAMPLE")))
      .toContain('"X@SAMPLE"');
  });

  it("never puts our Thai check titles in front of a line to the carrier", () => {
    expect(SiBlCorrectionService.suggest(check("other", "conflict", "A", "B", { label: "หัวข้อไทย" }))).toBe('please amend to read "A" (now "B").');
  });

  it("writes the request from the checks marked to fix, using the reviewer's own line where given", () => {
    const checks = [
      check("shipper", "conflict", "A", "B", { label: "Shipper", verdict: "fix" }),
      check("consignee", "conflict", "C", "D", { label: "Consignee", verdict: "ok" }),
      check("spelling-0", "review", "TRIANGLE", "TRAINGLE", { verdict: "fix", instruction: "  Marks: TRIANGLE, not TRAINGLE " }),
    ];
    expect(SiBlCorrectionService.message(checks)).toBe([
      "Please amend the draft B/L as follows:", "",
      '1. Shipper: please amend to read "A" (now "B").',
      "2. Marks: TRIANGLE, not TRAINGLE", "",
      "Please send the revised draft for our confirmation. Thank you.",
    ].join("\n"));
    expect(SiBlCorrectionService.message(checks.map(entry => ({ ...entry, verdict: "ok" as const })))).toBeNull();
  });
});
