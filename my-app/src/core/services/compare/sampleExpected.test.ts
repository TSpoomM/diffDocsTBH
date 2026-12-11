import { describe, expect, it } from "vitest";
import type { SiBlCheck, SiBlStatus } from "@/core/models/compare/siBl.model";
import { SampleEvaluation, type ExpectedEdit } from "./sampleEvaluation";

// Made-up checks and edit-sheet items: no real document.
const check = (id: string, status: SiBlStatus, actual = "", note?: string): SiBlCheck =>
  ({ id, label: id, expected: "", actual, status, siPage: 1, blPage: 1, note });

describe("SampleEvaluation.expectedResults (the reviewer's edit sheet)", () => {
  const checks = new Map([["DRAFT1", [
    check("notify", "conflict", "SAMPLE TRADING ROOM 1"),
    check("blank-0", "missing", "LOT NO.:"),
    check("blank-1", "missing", "DOP:"),
    check("spelling-0", "review", "SHENGHI"),
    check("measurement", "matched"),
  ]]]);
  const edit = (section: string, checks: string[], find?: string, extra: Partial<ExpectedEdit> = {}): ExpectedEdit =>
    ({ draft: "DRAFT1", section, what: section, checks, find, ...extra });

  it("counts a correction caught when a flag of the named check is raised, in the right box when it is that box's check", () => {
    const [result] = SampleEvaluation.expectedResults([edit("notify", ["notify"])], checks);
    expect(result).toMatchObject({ caught: true, rightSection: true, by: ["notify (conflict)"] });
  });

  it("ties a correction to one flag with find, when one check covers several spots", () => {
    const [lot, pallet] = SampleEvaluation.expectedResults([edit("marks", ["blank"], "LOT"), edit("marks", ["blank"], "PALLET")], checks);
    expect(lot).toMatchObject({ caught: true, by: ["blank-0 (missing)"] });
    expect(pallet.caught).toBe(false);
  });

  it("tells a catch in another list (spelling) from one in the box itself", () => {
    const [result] = SampleEvaluation.expectedResults([edit("notify", ["notify", "spelling"], "SHENGHI")], checks);
    expect(result).toMatchObject({ caught: true, rightSection: false, by: ["spelling-0 (review)"] });
  });

  it("never counts a matched check, and marks a draft with no file", () => {
    const [cbm, later] = SampleEvaluation.expectedResults([edit("measurement", ["measurement"]),
      edit("marks", ["blank"], undefined, { draft: "DRAFT2", fromSi: false })], checks);
    expect(cbm.caught).toBe(false);
    expect(later).toMatchObject({ caught: false, noDraft: true });
  });

  it("sums per carrier, keeping corrections made from outside the SI apart", () => {
    const expected = SampleEvaluation.expectedResults([edit("notify", ["notify"]), edit("marks", ["blank"], "PALLET"),
      edit("notify", ["notify"], "BUILDING", { fromSi: false })], checks);
    const [row] = SampleEvaluation.expectedSummary([{ carrier: "X", job: "1", form: null, finalFlags: [], finalReviews: 0,
      drafts: [{ name: "DRAFT1", flags: 3, corrections: [], extra: [] }], expected }]);
    expect(row).toEqual({ carrier: "X", total: 2, caught: 1, rightSection: 1, outsideSi: 1, outsideCaught: 0, extra: 0, misreads: 0, misreadsFixed: 0 });
  });
});
