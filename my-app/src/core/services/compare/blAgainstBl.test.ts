import { describe, expect, it } from "vitest";
import type { OcrPageModel } from "@/core/models/compare/ocrPage.model";
import { BlFieldExtractorService } from "./blFieldExtractor.service";
import { SiBlComparerService } from "./siBlComparer.service";
// The confirmed BL and the next draft of it (real files): the draft drops the production date and
// names the vessel SINAR BANDUNG instead of SINAR BINTAN in the shipped-on-board notation.
import confirmed from "./__fixtures__/bl-one-xn214-confirm.json";
import draft from "./__fixtures__/bl-one-xn214-draft1.json";
import si from "./__fixtures__/si-xn214.json";

const pages = (json: unknown) => structuredClone(json) as OcrPageModel[];
const compare = () => new SiBlComparerService().compare(pages(confirmed), pages(draft));

describe("a confirmed BL against a new draft", () => {
  it("recognises the left document as a BL, not an SI", () => {
    expect(BlFieldExtractorService.looksLikeBl(pages(confirmed))).toBe(true);
    expect(BlFieldExtractorService.looksLikeBl(pages(si))).toBe(false);
    expect(compare().referenceKind).toBe("BL");
  });

  it("reads both BLs box by box, so unchanged boxes match", () => {
    const failing = compare().checks.filter(check => check.status !== "matched").map(check => check.id);
    expect(failing).toEqual(["onboardNotation", "goods", "blank-0", "vesselConsistency"]);
  });

  it("names exactly the words that changed between the two drafts", () => {
    const result = compare();
    expect(result.checks.find(check => check.id === "onboardNotation")).toMatchObject({
      status: "conflict", actual: expect.stringContaining("SINAR BANDUNG"),
    });
    const goods = result.checks.find(check => check.id === "goods");
    expect(goods?.diff?.filter(part => part.kind !== "same")).toEqual([
      { kind: "missing", text: "09-10 MAR 2026" }, { kind: "extra", text: "BANDUNG" }, { kind: "missing", text: "BINTAN" },
    ]);
    expect(goods?.siRectPages?.every(page => page === 2)).toBe(true);
    expect(goods?.blRectPages).toEqual([2]);
  });

  it("finds nothing to report between two identical BLs", () => {
    const result = new SiBlComparerService().compare(pages(confirmed), pages(confirmed));
    expect(result.checks.every(check => check.status === "matched")).toBe(true);
  });
});

describe("SI XN.214 against BL draft 1 (reviewers found exactly two errors)", () => {
  const result = () => new SiBlComparerService().compare(pages(si), pages(draft));
  const failing = (status: string) => result().checks.filter(check => check.status === status).map(check => check.id);

  it("flags the two errors the reviewers marked, and nothing else in red", () => {
    // SINAR BANDUNG should be SINAR BINTAN: wrong against the SI, and against the BL's own vessel box.
    expect(failing("conflict")).toEqual(["onboardNotation", "vesselConsistency"]);
    expect(failing("missing")).toEqual(["blank-0"]); // PRODUCTION DATE: left without a date
    expect(result().checks.find(check => check.id === "blank-0")?.actual).toBe("PRODUCTION DATE:");
  });

  it("only asks about the later on-board date, which reviewers accept", () => {
    expect(failing("review")).toEqual(["onboard"]);
  });

  it("does not report a blank heading when the BL fills it in", () => {
    expect(new SiBlComparerService().compare(pages(si), pages(confirmed)).checks.some(check => check.id.startsWith("blank-"))).toBe(false);
  });
});
