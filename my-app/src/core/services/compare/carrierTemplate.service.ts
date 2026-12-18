import type { RegionSide, TaughtBlForm, TemplateRegion } from "@/core/models/compare/blForm.model";
import type { OcrPageModel } from "@/core/models/compare/ocrPage.model";
import type { SiBlCheck } from "@/core/models/compare/siBl.model";
import type { Segment, TextRun } from "@/core/models/compare/siBlField.model";
import { BlFieldExtractorService } from "./blFieldExtractor.service";
import { SiFieldExtractorService } from "./siFieldExtractor.service";
import { TemplateBoxes } from "./templateBoxes";
import { TemplateRules } from "./templateRules";

/** What one region reads on the sample, and how each of its rules judges it there. */
export type RegionPreview = { si: string | null; bl: string | null; checks: SiBlCheck[] };

/**
 * `anchors` are the titles a saved box hangs from, as label text only: "BOOKING NO." rather than the whole line
 * "BOOKING NO. BPENC26000587", whose number is different on the next SI and would never be found again.
 */
type Side = { segments: Segment[]; titles: Segment[]; anchors: Segment[]; valueOf: (segment: Segment) => TextRun | null;
  printedTitle?: (segment: Segment) => boolean };

/**
 * The carrier-template editor's view of the sample SI and BL, read once: what each covered box reads and
 * whether its rules pass on the sample, and the printed titles each box hangs from when saved.
 */
export class CarrierTemplateService {
  private readonly si: Side;
  private readonly bl: Side;

  constructor(si: OcrPageModel[], bl: OcrPageModel[]) {
    // The readers annotate what they read: they get copies.
    const siReader = new SiFieldExtractorService();
    const siDoc = siReader.read(structuredClone(si));
    const blDoc = new BlFieldExtractorService().read(structuredClone(bl));
    this.si = { segments: siDoc.segments, titles: siDoc.labels, valueOf: segment => siReader.valueOf(siDoc, segment),
      anchors: siDoc.labels.map(label => ({ ...label, text: siReader.titleOf(siDoc, label) })) };
    const headings = [...blDoc.headings];
    this.bl = { segments: blDoc.segments, titles: headings, anchors: headings,
      valueOf: segment => blDoc.headings.has(segment) ? null : segment.run, printedTitle: BlFieldExtractorService.isPrintedTitle };
  }

  private static read(boxes: RegionSide[], doc: Side) {
    return TemplateBoxes.readAll(boxes, doc.segments, doc.titles, doc.valueOf, doc.printedTitle);
  }

  /** The region on the sample: each side's text (all its boxes, in order) and each rule's verdict. */
  preview(region: TemplateRegion): RegionPreview {
    const si = TemplateRules.siDefault(region, CarrierTemplateService.read(TemplateBoxes.sideBoxes(region, "si"), this.si));
    const bl = CarrierTemplateService.read(TemplateBoxes.sideBoxes(region, "bl"), this.bl);
    return { si: si ? si.value.run.text.trim() : null, bl: bl ? bl.value.run.text.trim() : null,
      checks: TemplateRules.checks(region, { si: si?.value ?? null, bl: bl?.value ?? null, siBox: si?.box, blBox: bl?.box }, false) };
  }

  /** The printed titles on a page of the sample SI or BL, where a drafted box must stop. */
  titles(side: "si" | "bl", page: number): Segment[] {
    return this[side].titles.filter(title => title.page === page);
  }

  private static anchored(side: RegionSide | undefined, doc: Side): RegionSide | undefined {
    if (!side) return undefined;
    const box: RegionSide = { x: side.x, y: side.y, width: side.width, height: side.height, page: side.page };
    const anchor = TemplateBoxes.anchorFor(box, doc.anchors.filter(title => title.page === side.page));
    return anchor ? { ...box, anchor } : box;
  }

  private static moved(side: RegionSide | undefined, doc: Side): RegionSide | undefined {
    if (!side) return undefined;
    return { ...TemplateBoxes.place(side, doc.titles.filter(title => title.page === side.page)), page: side.page };
  }

  /**
   * A saved region as it falls on this sample: each box moved as far as its printed title moved, so the
   * editor shows the boxes where they are read. Their titles are found afresh when saved.
   */
  placed(region: TemplateRegion): TemplateRegion {
    const more = (boxes: RegionSide[] | undefined, doc: Side) => boxes?.map(box => CarrierTemplateService.moved(box, doc)!);
    return { ...region, ...(region.si ? { si: CarrierTemplateService.moved(region.si, this.si) } : {}),
      ...(region.bl ? { bl: CarrierTemplateService.moved(region.bl, this.bl) } : {}),
      ...(region.siMore ? { siMore: more(region.siMore, this.si) } : {}),
      ...(region.blMore ? { blMore: more(region.blMore, this.bl) } : {}) };
  }

  /** The template as saved: each box with the printed title it hangs from on the sample, found afresh. */
  withAnchors(form: TaughtBlForm): TaughtBlForm {
    return { ...form, regions: form.regions?.map(region => ({ ...region,
      ...(region.si ? { si: CarrierTemplateService.anchored(region.si, this.si) } : {}),
      ...(region.bl ? { bl: CarrierTemplateService.anchored(region.bl, this.bl) } : {}),
      ...(region.siMore ? { siMore: region.siMore.map(box => CarrierTemplateService.anchored(box, this.si)!) } : {}),
      ...(region.blMore ? { blMore: region.blMore.map(box => CarrierTemplateService.anchored(box, this.bl)!) } : {}) })) };
  }
}
