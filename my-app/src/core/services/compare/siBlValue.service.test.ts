import { describe, expect, it } from "vitest";
import { SiBlValueService } from "./siBlValue.service";

const keys = (text: string) => SiBlValueService.tokens(text).map(token => token.key);

describe("SiBlValueService", () => {
  it("reads dates written the way SIs and carriers write them", () => {
    expect(SiBlValueService.date("2 7 MAR 2026")).toBe("2026-03-27");
    expect(SiBlValueService.date("28 MAR 2026")).toBe("2026-03-28");
    expect(SiBlValueService.date("SEP.08,2026")).toBe("2026-09-08");
    expect(SiBlValueService.date("11.02.2026")).toBe("2026-02-11");
    expect(SiBlValueService.date("SONGKHLA")).toBeNull();
  });

  it("ignores spacing, number formatting and cross-reference markers when splitting words", () => {
    expect(keys("PACKING: 1260KGS")).toEqual(keys("PACKING : 1260 KGS"));
    expect(keys("N.W.: 201,600.00 KGS")).toEqual(keys("N.W. 201600 KGS"));
    expect(keys("NP> TEL:13761321580")).toEqual(keys("*TEL: 13761321580"));
    expect(keys("1260")).not.toEqual(keys("160"));
  });

  it("normalizes vessel, original count and freight values", () => {
    expect(SiBlValueService.vessel("SINAR BINTAN V.925S")).toBe(SiBlValueService.vessel("SINAR BINTAN 925S"));
    expect(SiBlValueService.vessel("M.V. EVER OATH 0576-105N")).toBe(SiBlValueService.vessel("EVER OATH V.0576-105N"));
    expect(SiBlValueService.vessel("SAMPLE VISION V.N100")).toBe(SiBlValueService.vessel("SAMPLE VISION N100"));
    // OCR reading a thousands comma as a dot: one number still, not 203.36.
    expect(SiBlValueService.number("203.360.000 KGS")).toBe(203360);
    expect(SiBlValueService.number("1.234")).toBe(1.234);
    expect(SiBlValueService.number("203,360.000")).toBe(203360);
    expect(SiBlValueService.vessel("SAMPLE VOYAGER V.2607N")).not.toBe(SiBlValueService.vessel("SAMPLE VOYAGER"));
    expect(SiBlValueService.count("THREE")).toBe(SiBlValueService.count("[3] ORIGINAL"));
    expect(SiBlValueService.count("THREE (3)")).toBe("3");
    expect(SiBlValueService.choice("OCEAN FREIGHT PREPAID")).toBe("PREPAID");
  });

  it("prefers the figure marked KGS when a box holds several numbers", () => {
    expect(SiBlValueService.number("210.0000 CBM 203,360.000 KGS")).toBe(203360);
    expect(SiBlValueService.number("206,400.000")).toBe(206400);
  });

  it("returns a word diff that keeps each side's original spelling", () => {
    const si = "MIXTURES OF NATURAL RUBBER (97.5%STR20)";
    const bl = "MIXTURES OF RUBBER (97.5%STR20) H6";
    const ops = SiBlValueService.diff(SiBlValueService.tokens(si), SiBlValueService.tokens(bl));
    expect(SiBlValueService.parts(ops, si, bl)).toEqual([
      { kind: "same", text: "MIXTURES OF" }, { kind: "missing", text: "NATURAL" },
      { kind: "same", text: "RUBBER (97.5%STR20" }, { kind: "extra", text: "H6" },
    ]);
  });
});

describe("OCR tolerance", () => {
  const ops = (si: string, bl: string) => SiBlValueService.diff(SiBlValueService.tokens(si), SiBlValueService.tokens(bl));

  it("reads letters that touch digits as the digits OCR confuses them with", () => {
    expect(keys("LOT Al7")).toEqual(keys("LOT A17"));
    expect(keys("EVER OATH ©576-105N")).toEqual(keys("EVER OATH 0576-105N"));
    expect(keys("LOT AL")).not.toEqual(keys("LOT A1"));
  });

  it("explains one-character slips, including a misread @, but not a different word", () => {
    expect(SiBlValueService.ocrLookalikes(ops("HAOHUA VIETNAM", "HAQOHUA VIETNAM")).size).toBe(2);
    expect(SiBlValueService.ocrLookalikes(ops("HHVN.IMPORT@HAOHUATIRE.COM", "HHVN.IMPORTQHAOHUATIRE.COM")).size).toBe(3);
    expect(SiBlValueService.ocrLookalikes(ops("HAIPHONG VIETNAM", "CATLAI VIETNAM")).size).toBe(0);
  });
});
