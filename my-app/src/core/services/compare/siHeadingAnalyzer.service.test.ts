import { describe, expect, it } from "vitest";
import type { OcrPageModel } from "@/core/models/compare/ocrPage.model";
import { SiHeadingAnalyzerService } from "./siHeadingAnalyzer.service";
import siXn214 from "./__fixtures__/si-xn214.json";
import siTyn088 from "./__fixtures__/si-tyn088.json";

const analyze = (json: unknown) => new SiHeadingAnalyzerService().analyze(structuredClone(json) as OcrPageModel[]);

describe("reading a sample SI for a new customer", () => {
  it("separates headings from content and pairs each heading with its value", () => {
    const findings = analyze(siXn214).findings.filter(finding => finding.source === "heading");
    const byTitle = Object.fromEntries(findings.map(finding => [finding.title, finding.value]));
    expect(byTitle).toMatchObject({
      CONSIGNEE: "TO ORDER", "PORT OF LOADING": "SONGKHLA, THAILAND", DESTINATION: "QINGDAO, CHINA",
      "FREIGHT TERM": "PREPAID", "B/LS SIGNED": "THREE", "BOOKING NO": "SGZG01446400",
    });
    expect(byTitle.NOTIFY).toMatch(/^SHANGHAI CMI RUBBER CO\.,LTD ROOM 905/);
    // Content lines that contain a colon are not headings.
    expect(findings.map(finding => finding.title)).not.toContain("GROSS WEIGHT");
  });

  it("maps headings the BL carries to checks and leaves SI-only headings out", () => {
    const findings = analyze(siXn214).findings;
    const check = (title: string) => findings.find(finding => finding.title === title)?.checkId;
    expect(check("PORT OF LOADING")).toBe("loading");
    expect(check("PER")).toBe("vessel");
    expect(check("CUSTOM INVOICE")).toBeNull();
    expect(check("BRANCH REF")).toBeNull();
    expect(findings.filter(finding => finding.source === "table").map(finding => finding.checkId)).toEqual(["marks", "description"]);
  });

  it("suggests the checks and the words that identify the customer", () => {
    const analysis = analyze(siXn214);
    expect(analysis.scanned).toBe(false);
    expect(analysis.suggestedChecks).toEqual(expect.arrayContaining(["consignee", "notify", "vessel", "onboardNotation", "marks", "description"]));
    expect(analysis.suggestedKeywords).toEqual(["SHANGHAI CMI RUBBER"]);
    expect(analyze(siTyn088).suggestedKeywords).toEqual(["JIANGSU HANKOOK TIRE", "HANKOOK TIRE SINGAPORE"]);
  });

  it("keeps a company name and drops its legal suffix and address", () => {
    expect(SiHeadingAnalyzerService.keyword("HAOHUA (VIETNAM) CO.,LTD")).toBe("HAOHUA (VIETNAM)");
    expect(SiHeadingAnalyzerService.keyword("TO ORDER")).toBeNull();
  });
});
