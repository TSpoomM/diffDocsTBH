import { describe, expect, it } from "vitest";
import type { OcrPageModel } from "@/core/models/compare/ocrPage.model";
import type { Segment } from "@/core/models/compare/siBlField.model";
import { BlSpelling } from "./blSpelling";
import { ContinuationService } from "./continuation.service";
import { SiBlComparerService } from "./siBlComparer.service";
import { SHIPPED_ON_BOARD, SHIPPED_ON_BOARD_NO_BY, SHIPPED_ON_BOARD_PORT_FIRST, SI_BL_FIELDS } from "./siBlFields";
import { SiBlValueService } from "./siBlValue.service";
import blOne from "./__fixtures__/bl-one-xn214.json";
import siXn214 from "./__fixtures__/si-xn214.json";

// Wording seen on carrier forms; the values are made up.
describe("shipped-on-board notation", () => {
  it("reads a dated notation whose day OCR split into two digits", () => {
    const match = "SHIPPED ON BOARD DATED 2 9 /10/2026 BY SAMPLE VESSEL V.001S AT SAMPLE PORT, COUNTRY".match(SHIPPED_ON_BOARD);
    expect(match?.[1]).toBe("SAMPLE VESSEL V.001S");
    expect(match?.[2]).toBe("SAMPLE PORT, COUNTRY");
  });

  it("reads a notation with a placeholder date", () => {
    expect("SHIPPED ON BOARD DATED XX NOV 2026 BY SAMPLE VESSEL V.001S".match(SHIPPED_ON_BOARD)?.[1]).toBe("SAMPLE VESSEL V.001S");
  });

  it("reads the notation without BY, dated in ISO form", () => {
    const match = "SHIPPED ON BOARD SAMPLE VESSEL 89-001N ON 2026-01-31 AT SAMPLE PORT, COUNTRY".match(SHIPPED_ON_BOARD_NO_BY);
    expect(match?.[1]).toBe("SAMPLE VESSEL 89-001N");
    expect(match?.[2]).toBe("SAMPLE PORT, COUNTRY");
    expect(SiBlValueService.date("ON 2026-01-31 AT")).toBe("2026-01-31");
  });

  it("reads the port-first order", () => {
    const match = "SHIPPED ON BOARD 19/11/2026 AT SAMPLE PORT, COUNTRY BY SAMPLE VESSEL V.001S".match(SHIPPED_ON_BOARD_PORT_FIRST);
    expect(match?.[1]).toBe("SAMPLE PORT, COUNTRY");
    expect(match?.[2]).toBe("SAMPLE VESSEL V.001S");
  });
});

describe("number of originals", () => {
  const patterns = SI_BL_FIELDS.find(field => field.id === "originals")!.bl.patterns!;
  const read = (text: string) => patterns.map(pattern => text.match(pattern)?.[1]).find(Boolean);

  it("reads 'N originals have been issued'", () => {
    expect(read("IN WITNESS OF THE CONTRACT HEREIN CONTAINED 3 ORIGINALS HAVE BEEN ISSUED")).toBe("3");
  });

  it("does not read the printed terms 'one original bill of lading has been surrendered'", () => {
    expect(read("WHEREVER ONE ORIGINAL BILL OF LADING HAS BEEN SURRENDERED, ANY OTHERS SHALL BE VOID")).toBeUndefined();
  });

  it("does not read 'obliged to surrender one original'", () => {
    expect(read("THE MERCHANT IS OBLIGED TO SURRENDER ONE ORIGINAL, DULY ENDORSED")).toBeUndefined();
  });

  it("still reads 'THREE (3) ORIGINAL'", () => {
    expect(read("THREE (3) ORIGINAL")).toBe("THREE");
  });
});

describe("star continuation in the goods area", () => {
  const segment = (text: string) => ({ text }) as Segment;

  it("takes the marked line and the unmarked lines after it, up to the next marked line", () => {
    const block = ["160 PALLETS", "*TEL: 0000", "NAME@EXAMPLE.COM", "**FAX: 1111", "OTHER@EXAMPLE.COM"].map(segment);
    expect(ContinuationService.blLines([block], "*").map(line => line.text)).toEqual(["*TEL: 0000", "NAME@EXAMPLE.COM"]);
    expect(ContinuationService.blLines([block], "**").map(line => line.text)).toEqual(["**FAX: 1111", "OTHER@EXAMPLE.COM"]);
  });
});

describe("cut-off e-mail addresses", () => {
  /** The ONE draft with one text item replaced. */
  const withItem = (from: RegExp, to: string) => {
    const copy = structuredClone(blOne) as OcrPageModel[];
    const item = copy.flatMap(page => page.textItems ?? []).find(candidate => from.test(candidate.text));
    if (!item) throw new Error(`fixture has no item ${from}`);
    item.text = to;
    return copy;
  };
  const emails = (bl: OcrPageModel[]) => new SiBlComparerService().compare(structuredClone(siXn214) as OcrPageModel[], bl)
    .checks.filter(check => check.id.startsWith("email-"));

  it("passes a BL whose addresses are whole", () => {
    expect(emails(structuredClone(blOne) as OcrPageModel[])).toEqual([]);
  });

  it("flags an address with no domain ending, even in the middle of a line", () => {
    const checks = emails(withItem(/^160\b/, "SAMPLE@EXAMPLE-CORP OTHER@EXAMPLE.COM"));
    expect(checks.map(check => [check.actual, check.status])).toEqual([["SAMPLE@EXAMPLE-CORP", "conflict"]]);
  });
});

describe("misspellings the SI has too", () => {
  it("names a place the SI and the BL both misspell, for a person to confirm", () => {
    expect(BlSpelling.suspects(["SHENGHAI", "HAOHUA"], "SHENGHAI HAOHUA")).toEqual([{ word: "SHENGHAI", suggestion: "SHANGHAI", inReference: true }]);
  });

  it("leaves ordinary English words of the carrier's terms alone (at all TIMES, EIGHT)", () => {
    expect(BlSpelling.suspects(["TIMES", "EIGHT"], "")).toEqual([]);
  });

  it("leaves the SI's other wording alone", () => {
    expect(BlSpelling.suspects(["TECRUM"], "TECRUM")).toEqual([]);
  });
});

describe("scanned BL on a form the system does not know", () => {
  /** The ONE draft as if scanned on an unknown form: no text layer fonts, no carrier name. */
  const scannedUnknown = () => {
    const copy = structuredClone(blOne) as OcrPageModel[];
    for (const page of copy) {
      page.text = page.text.replace(/OCEAN\s+NETWORK\s+EXPRESS/gi, "");
      for (const item of page.textItems ?? []) {
        delete item.fontName;
        item.text = item.text.replace(/OCEAN\s+NETWORK\s+EXPRESS/gi, "");
      }
    }
    return copy;
  };

  it("sends field differences to a person instead of flagging them", () => {
    const result = new SiBlComparerService().compare(structuredClone(siXn214) as OcrPageModel[], scannedUnknown());
    expect(result.blForm?.known).toBe(false);
    const fieldIds = new Set(SI_BL_FIELDS.map(field => field.id));
    expect(result.checks.filter(check => fieldIds.has(check.id) && check.status === "conflict")).toEqual([]);
  });
});
