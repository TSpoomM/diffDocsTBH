import { describe, expect, it } from "vitest";
import type { OcrPageModel } from "@/core/models/compare/ocrPage.model";
import { BlSpelling } from "./blSpelling";
import { DocumentRules } from "./documentRules";
import { SiBlComparerService } from "./siBlComparer.service";
import si from "./__fixtures__/si-yy156.json";
import siXn214 from "./__fixtures__/si-xn214.json";
import draft1 from "./__fixtures__/bl-evergreen-yy156-draft1.json";
import revised1 from "./__fixtures__/bl-evergreen-yy156-revised1.json";
import draft2 from "./__fixtures__/bl-evergreen-yy156-draft2.json";
import obl from "./__fixtures__/bl-evergreen-yy156-ocr.json";
import oneDraft from "./__fixtures__/bl-one-xn214-draft1.json";
import oneConfirmed from "./__fixtures__/bl-one-xn214-confirm.json";

const spelling = (reference: unknown, bl: unknown, phrasesText = "") => {
  const presets = DocumentRules.presets();
  return new SiBlComparerService().compare(structuredClone(reference) as OcrPageModel[], structuredClone(bl) as OcrPageModel[],
    DocumentRules.build(presets, DocumentRules.defaults(presets), phrasesText)).checks.filter(check => check.id.startsWith("spelling-"));
};

describe("typos in wording the SI cannot confirm", () => {
  it("tells a typo from a word with an ending", () => {
    expect(BlSpelling.oneEditApart("TRAINGLE", "TRIANGLE")).toBe(true);
    expect(BlSpelling.oneEditApart("DEMURAGE", "DEMURRAGE")).toBe(true);
    expect(BlSpelling.oneEditApart("DETENTON", "DETENTION")).toBe(true);
    expect(BlSpelling.oneEditApart("DEMURRAGE", "DETENTION")).toBe(false);
    expect(BlSpelling.suspects(["PALLETS", "SHRINKWRAPPEDS", "PALLET"], "")).toEqual([]);
  });

  it("flags the two words the reviewer circled on YY.156 revised draft 1 (แก้ไขครั้งที่ 2), and marks each on the BL", () => {
    const checks = spelling(si, revised1);
    expect(checks.map(check => [check.actual, check.expected, check.status])).toEqual([
      ["TRAINGLE", "TRIANGLE", "conflict"], ["DEMURAGE", "DEMURRAGE", "conflict"]]);
    expect(checks.every(check => check.blRects?.length === 1)).toBe(true);
  });

  it("leaves a typo inside wording the person typed to that wording's own check", () => {
    const checks = spelling(si, revised1, "STR 20 H2 (IN TRIANGLE)");
    expect(checks.map(check => check.actual)).toEqual(["DEMURAGE"]);
  });

  it("uses the words people add: typos of an added word are caught, an added word is never flagged", () => {
    expect(BlSpelling.suspects(["HAOHUAA"], "")).toEqual([]);
    expect(BlSpelling.suspects(["HAOHUAA"], "", ["HAOHUA"])).toEqual([{ word: "HAOHUAA", suggestion: "HAOHUA" }]);
    expect(BlSpelling.suspects(["DEMURAGE"], "", ["demurage"])).toEqual([]);
    const presets = DocumentRules.presets();
    const checks = new SiBlComparerService().compare(structuredClone(si) as OcrPageModel[], structuredClone(revised1) as OcrPageModel[],
      { ...DocumentRules.build(presets, []), spellingWords: ["TRAINGLE"] }).checks.filter(check => check.id.startsWith("spelling-"));
    expect(checks.map(check => check.actual)).toEqual(["DEMURAGE"]);
  });

  it("accepts one English word of 5 letters or more, in capitals", () => {
    expect(BlSpelling.parseWord(" demurrage ")).toBe("DEMURRAGE");
    for (const bad of ["TEL", "FREE DAYS", "STR20", "", 5, null]) expect(() => BlSpelling.parseWord(bad)).toThrow("ภาษาอังกฤษ");
  });

  it("tells an SI misspelling the BL put right from any other difference", () => {
    expect(BlSpelling.corrected("(SHENGHAI)", "(SHANGHAI)")).toEqual([{ si: "SHENGHAI", bl: "SHANGHAI" }]);
    expect(BlSpelling.corrected("PALET", "PALLET")).toEqual([{ si: "PALET", bl: "PALLET" }]);
    // The BL changed punctuation too, wrote another word, or "fixed" a correct word: not a correction.
    expect(BlSpelling.corrected("(SHENGHAI)", "SHANGHAI")).toBeNull();
    expect(BlSpelling.corrected("SHENGHAI", "QINGDAO")).toBeNull();
    expect(BlSpelling.corrected("PALLET", "PALLETS")).toBeNull();
  });

  it("finds nothing on the other drafts, the issued scan, or another carrier's BL", () => {
    for (const bl of [draft1, draft2, obl]) expect(spelling(si, bl)).toEqual([]);
    for (const bl of [oneDraft, oneConfirmed]) expect(spelling(siXn214, bl)).toEqual([]);
  });
});
