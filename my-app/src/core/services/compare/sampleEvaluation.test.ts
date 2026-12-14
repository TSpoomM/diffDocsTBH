import { describe, expect, it } from "vitest";
import type { OcrPageModel } from "@/core/models/compare/ocrPage.model";
import { SampleEvaluation } from "./sampleEvaluation";
import si from "./__fixtures__/si-yn168.json";
import draft from "./__fixtures__/bl-oocl-yn168-draft.json";
import fixed from "./__fixtures__/bl-oocl-yn168-fixed.json";

const pages = (value: unknown) => value as OcrPageModel[];

describe("SampleEvaluation on YN.168 (OOCL)", () => {
  const report = new SampleEvaluation().job({ carrier: "OOCL", job: "YN.168", si: pages(si),
    drafts: [{ name: "DRAFT1", pages: pages(draft) }], final: pages(fixed), note: "แก้ TEL, น้ำหนัก, on board" });

  it("names the form and lists what is still flagged on the accepted BL", () => {
    expect(report.error).toBeUndefined();
    expect(report.form).toMatchObject({ name: "OOCL", known: true });
    expect(report.finalFlags.map(flag => flag.id)).toContain("notify");
  });

  it("finds the boxes the reviewer corrected and whether the draft check caught them", () => {
    const corrections = report.drafts[0].corrections;
    expect(corrections.find(correction => correction.id === "gross")).toMatchObject({ caught: true, draftStatus: "conflict" });
    expect(corrections.find(correction => correction.id === "shipper")?.caught).toBe(true);
  });

  it("sums per carrier and writes a readable report", () => {
    const [summary] = SampleEvaluation.summary([report]);
    expect(summary).toMatchObject({ carrier: "OOCL", jobs: 1, unknownForm: false });
    expect(summary.caught).toBeGreaterThan(0);
    const markdown = SampleEvaluation.markdown([report]);
    expect(markdown).toContain("## OOCL / YN.168");
    expect(markdown).toContain("> แก้ TEL, น้ำหนัก, on board");
  });
});
