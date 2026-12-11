import { describe, expect, it } from "vitest";
import type { TaughtBlForm } from "@/core/models/compare/blForm.model";
import type { OcrPageModel } from "@/core/models/compare/ocrPage.model";
import { BlFieldExtractorService } from "./blFieldExtractor.service";
import { BlForms } from "./blForms";
import { DocumentRules } from "./documentRules";
import { SiBlComparerService } from "./siBlComparer.service";
import { SI_BL_FIELDS } from "./siBlFields";
import evergreen from "./__fixtures__/bl-evergreen-yy156-draft1.json";
import one from "./__fixtures__/bl-one-yy186-draft.json";
import si from "./__fixtures__/si-yn168.json";
import oocl from "./__fixtures__/bl-oocl-yn168-draft.json";

const pages = (value: unknown) => structuredClone(value) as OcrPageModel[];
const item = (text: string, x: number, y: number) => ({ text, x, y, width: text.length * 0.008, height: 0.012, fontName: "Courier" });

/** A BL of a carrier nobody taught yet: typed values, no box titles the reader knows. */
const acmeBl: OcrPageModel[] = [{
  page: 1, confidence: 100, text: "ACME LINES BILL OF LADING THAI RUBBER CO., LTD. 203,360.00 KGS",
  textItems: [item("ACME LINES", 0.6, 0.03), item("BILL OF LADING", 0.6, 0.05),
    item("THAI RUBBER CO., LTD.", 0.05, 0.1), item("203,360.00 KGS", 0.7, 0.5)],
}];
const acmeForm: TaughtBlForm = { carrier: "ACME", keywords: ["ACME  lines"], page: 1, boxes: {
  shipper: { x: 0.02, y: 0.08, width: 0.45, height: 0.06 },
  gross: { x: 0.65, y: 0.48, width: 0.3, height: 0.05 },
} };

describe("BlForms.carrier", () => {
  it("knows the carriers the reader was tested on", () => {
    expect(BlForms.carrier(pages(evergreen))).toMatchObject({ name: "Evergreen", known: true });
    expect(BlForms.carrier(pages(one))).toMatchObject({ name: "ONE", known: true });
    expect(BlForms.carrier(pages(oocl))).toMatchObject({ name: "OOCL", known: true });
  });

  it("calls any other form unknown, until a person teaches it", () => {
    expect(BlForms.carrier(acmeBl)).toEqual({ name: null, known: false, taught: false });
    expect(BlForms.carrier(acmeBl, [acmeForm])).toEqual({ name: "ACME", known: true, taught: true });
  });

  it("applies a taught form only when every keyword is on the BL", () => {
    expect(BlForms.carrier(acmeBl, [{ ...acmeForm, keywords: ["ACME LINES", "SEOUL"] }]).known).toBe(false);
  });
});

describe("redrawing one box (ระบบดูผิดช่อง)", () => {
  it("starts from the taught form the BL already is, keeping its id so saving updates it", () => {
    const saved = { ...acmeForm, id: 7, createdBy: null, updatedAt: "" };
    expect(BlForms.starting(acmeBl, [saved])).toBe(saved);
  });

  it("starts from a built-in form's boxes, so the fields not redrawn read as before", () => {
    const kmtc: OcrPageModel[] = [{ ...acmeBl[0], text: `KMTC ${acmeBl[0].text}` }];
    const start = BlForms.starting(kmtc, []);
    expect(start).toMatchObject({ carrier: "KMTC", keywords: [], page: 1 });
    expect(Object.keys(start?.boxes ?? {})).toEqual(expect.arrayContaining(["shipper", "consignee", "gross"]));
    expect(() => BlForms.parse({ ...start, keywords: ["KMTC"] })).not.toThrow();
  });

  it("starts empty on a form nobody knows", () => {
    expect(BlForms.starting(acmeBl, [])).toBeNull();
  });

  it("offers the redraw only for checks that have a box", () => {
    expect(BlForms.teachable("notify")).toBe(true);
    expect(BlForms.teachable("vesselConsistency")).toBe(false);
  });
});

describe("BlForms.parse", () => {
  it("tidies a valid form", () => {
    expect(BlForms.parse({ carrier: "  HMM ", keywords: [" HMM CO., LTD.", ""], page: 1,
      boxes: { shipper: { x: 0.0512345, y: 0.1, width: 0.4, height: 0.08 } } })).toEqual({
      carrier: "HMM", keywords: ["HMM CO., LTD."], page: 1, boxes: { shipper: { x: 0.0512, y: 0.1, width: 0.4, height: 0.08 } } });
  });

  it("says what to fix", () => {
    const valid = { carrier: "HMM", keywords: ["HMM CO"], page: 1, boxes: { shipper: { x: 0, y: 0, width: 0.5, height: 0.1 } } };
    expect(() => BlForms.parse({ ...valid, carrier: "" })).toThrow("ชื่อสายเรือ");
    expect(() => BlForms.parse({ ...valid, keywords: [] })).toThrow("1-5 คำ");
    expect(() => BlForms.parse({ ...valid, boxes: {} })).toThrow("อย่างน้อย 1");
    expect(() => BlForms.parse({ ...valid, boxes: { vat: { x: 0, y: 0, width: 0.1, height: 0.1 } } })).toThrow("ไม่รู้จักหัวข้อ");
    expect(() => BlForms.parse({ ...valid, boxes: { shipper: { x: 0.8, y: 0, width: 0.5, height: 0.1 } } })).toThrow("นอกหน้า");
  });
});

describe("a taught form", () => {
  it("previews what each drawn box reads, before keywords are set", () => {
    expect(new BlFieldExtractorService().previewForm(acmeBl, { ...acmeForm, keywords: [] }))
      .toEqual({ shipper: "THAI RUBBER CO., LTD.", gross: "203,360.00 KGS" });
  });

  const reader = new BlFieldExtractorService();
  const field = (id: string) => SI_BL_FIELDS.find(candidate => candidate.id === id)!;

  it("reads each field from the box the person drew", () => {
    const doc = reader.read(acmeBl, [acmeForm]);
    expect(reader.field(doc, field("shipper"))?.run.text).toBe("THAI RUBBER CO., LTD.");
    expect(reader.field(doc, field("gross"))?.run.text).toBe("203,360.00 KGS");
  });

  it("is ignored on a BL it does not fit", () => {
    const doc = reader.read(acmeBl, [{ ...acmeForm, keywords: ["OTHER LINE"] }]);
    expect(reader.field(doc, field("shipper"))).toBeNull();
  });
});

describe("an unknown BL form", () => {
  const presets = DocumentRules.presets();
  const rules = DocumentRules.build(presets, DocumentRules.defaults(presets));
  const unnamed = pages(oocl).map(page => ({ ...page,
    text: page.text.replace(/OOCL|ORIENT\s+OVERSEAS/gi, "XXXX"),
    textItems: page.textItems?.map(entry => ({ ...entry, text: entry.text.replace(/OOCL|ORIENT\s+OVERSEAS/gi, "XXXX") })) }));
  const known = new SiBlComparerService().compare(pages(si), pages(oocl), rules);
  const unknown = new SiBlComparerService().compare(pages(si), unnamed, rules);

  it("is reported, so the page can offer to teach it", () => {
    expect(known.blForm).toMatchObject({ name: "OOCL", known: true });
    expect(unknown.blForm).toEqual({ name: null, known: false, taught: false });
  });

  it("still flags a plain wrong figure", () => {
    expect(unknown.checks.find(check => check.id === "gross")).toMatchObject({ status: "conflict", actual: "206400.000KGS" });
  });

  it("sends a value that looks read past its box to a person, with the reason", () => {
    // The shipper box runs on into a line that belongs to another box.
    const leaked = (header: string): OcrPageModel[] => [{
      page: 1, confidence: 100, text: `${header} BILL OF LADING`,
      textItems: [item(header, 0.6, 0.03), item("BILL OF LADING", 0.6, 0.05), item("SHIPPER", 0.05, 0.08),
        item("THAI RUBBER CO., LTD.", 0.05, 0.1), item("HATYAI THAILAND PLACE OF RECEIPT SONGKHLA", 0.05, 0.115)],
    }];
    const shipper = (bl: OcrPageModel[]) => new SiBlComparerService().compare(pages(si), bl, rules).checks
      .find(check => check.id === "shipper");
    expect(shipper(leaked("ACME LINES"))).toMatchObject({ status: "review" });
    expect(shipper(leaked("ACME LINES"))?.note).toContain(SiBlComparerService.UNKNOWN_FORM_NOTE);
    expect(shipper(leaked("OCEAN NETWORK EXPRESS"))?.status).toBe("conflict");
    expect(known.checks.some(check => check.note?.includes(SiBlComparerService.UNKNOWN_FORM_NOTE))).toBe(false);
  });
});
