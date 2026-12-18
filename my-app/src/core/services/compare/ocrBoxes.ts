import type { TaughtBlForm } from "@/core/models/compare/blForm.model";
import type { OcrPageModel, PageRect } from "@/core/models/compare/ocrPage.model";
import { BlFieldExtractorService } from "./blFieldExtractor.service";
import { BlForms } from "./blForms";
import { SiFieldExtractorService } from "./siFieldExtractor.service";
import { TemplateBoxes } from "./templateBoxes";

/** A box of a scanned page to read again on its own: page number and where, 0-1 of the page. */
export type OcrBox = { page: number; rect: PageRect };

/** One word read in a box, placed on the whole page (0-1). */
export type OcrBoxWord = { text: string; rect: PageRect };

/** Room around a box when it is cut out for OCR, so letters on its edge are whole. */
const MARGIN = { x: 0.006, y: 0.004 };

const letters = (text: string) => text.replace(/[^\p{L}\p{N}]/gu, "").length;

/**
 * Template boxes on scanned pages, read again one by one. OCR of a whole page drops words inside a printed
 * frame or next to a stamp ("PENANG,MALAYSIA" in a boxed field came back as "A"); a box cut out and read as a
 * single block of text gets them. Only the words inside each box are replaced, and only by a fuller reading.
 */
export class OcrBoxes {
  /** A page read by OCR: words without fonts, as PdfTextService gives them. */
  static scanned(page: OcrPageModel): boolean {
    return Boolean(page.lines) && !(page.textItems ?? []).some(item => item.fontName);
  }

  /** A box with room around it, kept on the page. */
  static widened(rect: PageRect): PageRect {
    const x = Math.max(0, rect.x - MARGIN.x);
    const y = Math.max(0, rect.y - MARGIN.y);
    return { x, y, width: Math.min(1, rect.x + rect.width + MARGIN.x) - x, height: Math.min(1, rect.y + rect.height + MARGIN.y) - y };
  }

  /** The boxes of the BL's template (and of its SI side) that fall on scanned pages, where they are on these pages. */
  static forTemplate(si: OcrPageModel[], bl: OcrPageModel[], forms: TaughtBlForm[]): { si: OcrBox[]; bl: OcrBox[] } {
    const template = BlForms.taught(bl, forms);
    const regions = template?.regions ?? [];
    if (!regions.length) return { si: [], bl: [] };
    const scanned = (pages: OcrPageModel[], page: number) => pages.some(entry => entry.page === page && OcrBoxes.scanned(entry));
    const blTitles = [...new BlFieldExtractorService().read(structuredClone(bl)).headings];
    const siTitles = si.some(page => OcrBoxes.scanned(page)) ? new SiFieldExtractorService().read(structuredClone(si)).labels : [];
    const place = (side: "si" | "bl", pages: OcrPageModel[], titles: typeof blTitles) => regions.flatMap(region =>
      TemplateBoxes.sideBoxes(region, side).filter(box => scanned(pages, box.page))
        .map(box => ({ page: box.page, rect: TemplateBoxes.place(box, titles.filter(title => title.page === box.page)) })));
    return { si: place("si", si, siTitles), bl: place("bl", bl, blTitles) };
  }

  /** True when two words sit on the same spot: they overlap across, and over half the shorter one's height. */
  private static overlap(a: PageRect, b: PageRect): boolean {
    const across = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
    const down = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
    return across > 0 && down > Math.min(a.height, b.height) / 2;
  }

  /**
   * The page with a box read again, word by word. What the box reading found where the page reading had nothing
   * is added (the words a whole-page reading drops in a printed frame). Where both read something, words on the
   * same spot are taken together, and the box reading's are used only when they hold more letters and figures
   * ("A" → "PENANG,MALAYSIA"). As many is no better: the page reading stays ("44,544.00" is not given up for
   * "AA BAA AN", nor "BDP" for "BOP"), since a cut-out box reads small print worse as often as better.
   */
  static replace(page: OcrPageModel, box: OcrBox, words: OcrBoxWord[]): OcrPageModel {
    if (box.page !== page.page || !words.length) return page;
    const area = OcrBoxes.widened(box.rect);
    const inside = (rect: { x: number; y: number; width?: number; height?: number }) => {
      const x = rect.x + (rect.width ?? 0) / 2;
      const y = rect.y + (rect.height ?? 0) / 2;
      return x >= area.x && x <= area.x + area.width && y >= area.y && y <= area.y + area.height;
    };
    const items = page.textItems ?? [];
    const before = items.filter(inside);
    const rectOf = (item: (typeof items)[number]): PageRect => ({ x: item.x, y: item.y, width: item.width ?? 0, height: item.height ?? 0 });
    // Words on the same spot, both readings together: joined while any word of one overlaps a word of the other.
    const groups: { page: typeof before; box: OcrBoxWord[] }[] = [];
    const seen = new Set<OcrBoxWord>();
    for (const start of words) {
      if (seen.has(start)) continue;
      const group = { page: [] as typeof before, box: [start] };
      seen.add(start);
      for (let grew = true; grew;) {
        grew = false;
        for (const item of before) {
          if (group.page.includes(item) || !group.box.some(word => OcrBoxes.overlap(rectOf(item), word.rect))) continue;
          group.page.push(item);
          grew = true;
        }
        for (const word of words) {
          if (seen.has(word) || !group.page.some(item => OcrBoxes.overlap(rectOf(item), word.rect))) continue;
          group.box.push(word);
          seen.add(word);
          grew = true;
        }
      }
      groups.push(group);
    }
    const count = (texts: string[]) => letters(texts.join(""));
    const taken = groups.filter(group => count(group.box.map(word => word.text)) > count(group.page.map(item => item.text)));
    if (!taken.length) return page;
    const dropped = new Set(taken.flatMap(group => group.page));
    const added = taken.flatMap(group => group.box);
    const text = added.map(word => word.text).join(" ");
    return { ...page,
      textItems: [...items.filter(item => !dropped.has(item)), ...added.map(word => ({ text: word.text, ...word.rect }))],
      // The page text names the carrier and its keywords: what was found here is added to it.
      text: page.text.includes(text) ? page.text : `${page.text}\n${text}` };
  }

  /** Pages with every box read again (`read` gives the words of each box, in the order given). */
  static apply(pages: OcrPageModel[], boxes: OcrBox[], read: OcrBoxWord[][]): OcrPageModel[] {
    return boxes.reduce((current, box, at) => current.map(page => OcrBoxes.replace(page, box, read[at] ?? [])), pages);
  }
}
