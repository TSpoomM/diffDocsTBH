import { describe, expect, it } from "vitest";
import { SiBlComparerService } from "./siBlComparer.service";

const page = (number: number, text: string, textItems?: { text: string; x: number; y: number }[]) =>
  ({ page: number, text, confidence: 100, textItems });

describe("SI to BL comparison", () => {
  it("finds goods on a later BL page and reports a conflicting on-board date", () => {
    const si = [page(1, 'CONSIGNEE : TO ORDER PER : SINAR BINTAN V.925S B/LS TO SHOW "ON BOARD" DATE : 2 7 MAR 2026 ' +
      '160 SHRINKWRAPPED UNITS TOTAL : 5,760.00 BALES', [
      { text: "CONSIGNEE : TO ORDER", x: 0.1, y: 0.1 },
      { text: "PER : SINAR BINTAN V.925S", x: 0.6, y: 0.2 },
      { text: 'B/LS TO SHOW "ON BOARD" DATE : 2 7 MAR 2026', x: 0.5, y: 0.3 },
      { text: "160 SHRINKWRAPPED UNITS", x: 0.3, y: 0.4 },
      { text: "TOTAL : 5,760.00 BALES", x: 0.3, y: 0.6 },
    ])];
    const bl = [
      page(1, "TO ORDER SINAR BINTAN 925S DATE LADEN ON BOARD 28 MAR 2026", [
        { text: "CONSIGNEE", x: 0.05, y: 0.1 },
        { text: "TO ORDER", x: 0.05, y: 0.12 },
        { text: "DATE LADEN ON BOARD", x: 0.8, y: 0.7 },
        { text: "28", x: 0.8, y: 0.72 },
        { text: "MAR", x: 0.83, y: 0.72 },
        { text: "2026", x: 0.87, y: 0.72 },
      ]),
      page(2, "160 SHRINKWRAPPED UNITS", [
        { text: "160 SHRINKWRAPPED UNITS", x: 0.4, y: 0.4 },
      ]),
    ];
    const checks = new SiBlComparerService().compare(si, bl).checks;
    expect(checks.find(check => check.id === "consignee")).toMatchObject({ status: "matched", blPage: 1 });
    expect(checks.find(check => check.id === "consignee")?.siRects).toHaveLength(1);
    expect(checks.find(check => check.id === "consignee")?.blRects).toHaveLength(1);
    expect(checks.find(check => check.id === "vessel")).toMatchObject({ status: "matched", blPage: 1 });
    expect(checks.find(check => check.id === "onboard")).toMatchObject({ status: "conflict", actual: "28 MAR 2026", blPage: 1 });
    expect(checks.find(check => check.id === "onboard")?.blRects).toHaveLength(3);
    expect(checks.find(check => check.id === "units")).toMatchObject({ status: "matched", blPage: 2 });
    expect(checks.find(check => check.id === "units")?.siRects).toHaveLength(1);
    expect(checks.find(check => check.id === "units")?.blRects).toHaveLength(1);
    expect(checks.find(check => check.id === "bales")).toMatchObject({ status: "missing", blPage: null });
    expect(checks.find(check => check.id === "bales")?.siRects).toHaveLength(1);
  });

  it("provides highlight regions on both PDFs for manual review", () => {
    const si = [page(1, "CUSTOM INVOICE : 5193419393", [
      { text: "CUSTOM INVOICE :", x: 0.6, y: 0.03 },
      { text: "5193419393", x: 0.73, y: 0.03 },
    ])];
    const bl = [page(1, "EXPORT REFERENCES", [
      { text: "EXPORT REFERENCES", x: 0.58, y: 0.1 },
    ])];
    const check = new SiBlComparerService().compare(si, bl).checks.find(item => item.id === "invoice");
    expect(check).toMatchObject({ status: "review", siPage: 1, blPage: 1 });
    expect(check?.siRects).toHaveLength(1);
    expect(check?.blRects).toHaveLength(1);
  });

  it("requests manual review when a labeled BL date cannot be read", () => {
    const checks = new SiBlComparerService().compare(
      [page(1, 'B/LS TO SHOW "ON BOARD" DATE : 27 MAR 2026')],
      [page(1, "DATE OF ISSUE 27 MAR 2026")],
    ).checks;
    expect(checks.find(check => check.id === "onboard")?.status).toBe("review");
  });
});
