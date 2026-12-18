import type { OcrPageModel } from "@/core/models/compare/ocrPage.model";
import type { FieldValue, Located, Segment, SiBlFieldDef, TextRun } from "@/core/models/compare/siBlField.model";
import { DocLayoutService } from "./docLayout.service";
import { SI_BL_FIELDS, SI_GOODS_IGNORED_LINES } from "./siBlFields";
import { SiSectionService } from "./siSection.service";

export type SiDocument = { segments: Segment[]; labels: Segment[]; rows: TextRun[] };
/** A goods column of the SI: its whole text, and the same text line by line. */
export type SiGoodsSection = { id: string; label: string; page: number; left: number; run: TextRun; lines: TextRun[] };

/** Reads an SI written as "HEADING : value" lines plus a MARKS / DESCRIPTION table. */
export class SiFieldExtractorService {
  private readonly layout = new DocLayoutService();
  private readonly sections = new SiSectionService();

  private static matches(segment: Segment, alias: string, exact?: boolean): boolean {
    return exact ? DocLayoutService.normalize(segment.text) === DocLayoutService.normalize(alias) :
      DocLayoutService.startsWithAlias(segment.text, alias);
  }

  /**
   * Headings of the SI. A text-layer SI prints "HEADING :" in its own (bold) font, so content
   * that happens to contain a colon ("TEL:0899038621", "TAX ID:...") stays content. Without
   * font information (a scanned SI), anything shaped like "WORDS :" counts as a heading.
   * Dictionary headings count in any font ("BOOKING NO. ..." and the weight column's GROSS / NETT
   * are printed in the content font).
   */
  read(pages: OcrPageModel[]): SiDocument {
    const segments = pages.flatMap(page => this.layout.segments(page));
    const known = (segment: Segment) => SI_BL_FIELDS.some(field =>
      field.si.labels.some(alias => SiFieldExtractorService.matches(segment, alias, field.si.exact)));
    const colonLabel = (segment: Segment) => /^[^:]{2,40}:/.test(segment.text);
    const fonts = new Map<string, number>();
    segments.filter(segment => known(segment) && colonLabel(segment)).flatMap(segment => segment.run.spans)
      .forEach(({ item }) => { if (item.fontName) fonts.set(item.fontName, (fonts.get(item.fontName) ?? 0) + 1); });
    const font = [...fonts].sort((a, b) => b[1] - a[1])[0]?.[0];
    // "TEL :", "FAX :", "EMAIL :" inside a party box are bold like headings (YY.186 notify) but belong to the party.
    const contact = (segment: Segment) => /^\s*(TEL|PHONE|MOBILE|MOB|FAX|E-?MAIL|ATTN|PIC|CONTACT|TAX ID|USCC)\b/i.test(segment.text);
    const labels = segments.filter(segment => known(segment) ||
      (!contact(segment) && (font ? segment.run.spans[0].item.fontName === font && colonLabel(segment) : colonLabel(segment))));
    return { segments, labels, rows: this.layout.rows(segments) };
  }

  /** Where the value starts when it shares a line with its heading ("B/LS SIGNED : THREE"). */
  private static inlineStart(text: string, alias: string): number {
    // The alias word by word, with any spacing or punctuation between: "BOOKING NO.PKGG79304700" has the
    // value glued to the heading. The last word must end there ("NET" does not start "NETT WEIGHT").
    const words = DocLayoutService.normalize(alias).split(" ").filter(Boolean)
      .map(word => word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
    const glued = words.length ? text.match(new RegExp(`^\\s*${words.join("[\\s.:\\-/]*")}(?![A-Z0-9])[\\s:.\\-]*`, "i")) : null;
    if (glued) return glued[0].length;
    const needed = DocLayoutService.normalize(alias).split(" ").length;
    const word = /\S+/g;
    let consumed = 0;
    let end = 0;
    for (let match = word.exec(text); match && consumed < needed; match = word.exec(text)) {
      consumed += DocLayoutService.normalize(match[0]).split(" ").filter(Boolean).length;
      end = match.index + match[0].length;
    }
    return end + (text.slice(end).match(/^[\s:.\-]*/)?.[0].length ?? 0);
  }

  private static value(runs: TextRun[], page: number): FieldValue | null {
    const run = DocLayoutService.joinRuns(runs);
    return run.text.trim() ? { run, page, located: DocLayoutService.locateAll(run) } : null;
  }

  private valueAt(doc: SiDocument, label: Segment, alias: string): FieldValue | null {
    const value = this.contentAt(doc, label, alias);
    if (!value) return null;
    const start = SiFieldExtractorService.inlineStart(label.text, alias);
    const title = start < label.text.length ? DocLayoutService.slice(label.run, 0, start) : label.run;
    return { ...value, heading: DocLayoutService.locateAll(title) };
  }

  /**
   * The value part of a line of the SI: all of it, or what follows the label on a heading line
   * ("BOOKING NO. BPENC26000587" gives "BPENC26000587"); null for a heading with nothing after it.
   */
  valueOf(doc: SiDocument, segment: Segment): TextRun | null {
    if (!doc.labels.includes(segment)) return segment.run;
    const field = SI_BL_FIELDS.find(candidate => candidate.si.labels.some(alias =>
      SiFieldExtractorService.matches(segment, alias, candidate.si.exact)));
    const alias = field?.si.labels.find(candidate => SiFieldExtractorService.matches(segment, candidate, field.si.exact));
    // A line in a heading's font that names no known field: only a "TITLE :" before a colon is cut off.
    if (!alias && !segment.text.includes(":")) return segment.run;
    const start = SiFieldExtractorService.inlineStart(segment.text, alias ?? segment.text.split(":")[0]);
    return start < segment.text.length ? DocLayoutService.slice(segment.run, start, segment.text.length) : null;
  }

  /** The printed label part of a line: "BOOKING NO." of "BOOKING NO. BPENC26000587"; the whole line when it is all title or all value. */
  titleOf(doc: SiDocument, segment: Segment): string {
    const value = this.valueOf(doc, segment);
    if (!value) return segment.text;
    if (value === segment.run) return segment.text;
    return segment.text.slice(0, segment.text.length - value.text.length).trim() || segment.text;
  }

  private contentAt(doc: SiDocument, label: Segment, alias: string): FieldValue | null {
    const start = SiFieldExtractorService.inlineStart(label.text, alias);
    if (start < label.text.length) {
      const run = DocLayoutService.slice(label.run, start, label.text.length);
      return { run, page: label.page, located: DocLayoutService.locateAll(run) };
    }
    const center = (segment: Segment) => (segment.y + segment.bottom) / 2;
    const height = label.bottom - label.y;
    const sameRow = (segment: Segment) => segment.page === label.page && Math.abs(center(segment) - center(label)) < height / 2;
    // A value that starts with a word of its own heading ("FREIGHT TERM :" | "FREIGHT COLLECT") reads like a
    // heading of that field, but one field's box never ends at a heading of the same field.
    const field = SI_BL_FIELDS.find(candidate => candidate.si.labels.some(name => SiFieldExtractorService.matches(label, name, candidate.si.exact)));
    const sameField = (other: Segment) => Boolean(field?.si.labels.some(name => SiFieldExtractorService.matches(other, name, field.si.exact)));
    const nextLabel = Math.min(1, ...doc.labels.filter(other => other !== label && sameRow(other) && other.x > label.x && !sameField(other))
      .map(other => other.x));
    const right = doc.segments.filter(segment => sameRow(segment) && segment !== label &&
      segment.x >= label.right - 0.005 && segment.x < nextLabel).sort((a, b) => a.x - b.x);
    if (right.length) return SiFieldExtractorService.value(right.map(segment => segment.run), label.page);

    const left = label.x - 0.01;
    const bound = Math.min(1, ...doc.labels.filter(other => other.page === label.page && other.x > label.x + 0.1 &&
      other.y > label.y - 0.02 && other.y < label.y + 0.15).map(other => other.x - 0.005));
    const bottom = Math.min(label.y + 0.15, ...doc.labels.filter(other => other.page === label.page &&
      other.y > label.y + 0.005 && other.right > left && other.x < bound).map(other => other.y));
    const below = doc.segments.filter(segment => segment.page === label.page && !doc.labels.includes(segment) &&
      segment.y > label.y + height * 0.5 && segment.y < bottom && segment.x >= left && segment.x < bound);
    return SiFieldExtractorService.value(below.map(segment => segment.run), label.page);
  }

  /**
   * Every heading of the SI with the content under or beside it, in reading order, and the
   * dictionary field it stands for (null for headings the BL never carries, e.g. CUSTOM INVOICE).
   */
  headings(doc: SiDocument): { label: Segment; title: string; value: FieldValue | null; fieldId: string | null }[] {
    return DocLayoutService.readingOrder(doc.labels).map(label => {
      const field = SI_BL_FIELDS.find(candidate => candidate.si.labels.some(alias =>
        SiFieldExtractorService.matches(label, alias, candidate.si.exact)));
      const alias = field?.si.labels.find(candidate => SiFieldExtractorService.matches(label, candidate, field.si.exact)) ??
        label.text.split(":")[0];
      const title = label.text.slice(0, SiFieldExtractorService.inlineStart(label.text, alias)).replace(/[\s:.\-]+$/, "");
      return { label, title, value: this.valueAt(doc, label, alias), fieldId: field?.id ?? null };
    });
  }

  /**
   * The field's SI value: under its heading, else from a pattern on an SI line, else
   * another field's value (`sameAs`), else the configured default.
   */
  field(doc: SiDocument, field: SiBlFieldDef): FieldValue | null {
    for (const alias of field.si.labels) {
      for (const label of doc.labels.filter(segment => SiFieldExtractorService.matches(segment, alias, field.si.exact))) {
        const value = this.valueAt(doc, label, alias);
        if (value) return value;
      }
    }
    for (const pattern of field.si.patterns ?? []) {
      for (const run of doc.rows) {
        const match = run.text.match(pattern);
        if (!match || match.index === undefined) continue;
        const captured = match[1] ?? match[0];
        const start = match.index + match[0].indexOf(captured);
        const value = DocLayoutService.slice(run, start, start + captured.length);
        return { run: value, page: run.spans[0].item.page, located: DocLayoutService.locateAll(value) };
      }
    }
    const other = SI_BL_FIELDS.find(candidate => candidate.id === field.si.sameAs);
    const borrowed = other ? this.field(doc, other) : null;
    // The heading stays with the field it belongs to (PORT OF LOADING is not "place of receipt").
    if (borrowed) return { ...borrowed, heading: undefined };
    return field.si.defaultValue ? { run: { text: field.si.defaultValue, spans: [] }, page: 1, located: SiFieldExtractorService.letterhead(doc) } : null;
  }

  /**
   * Where the company letterhead sits: the top left of page 1, above the first line of text there.
   * It is an image (no text to locate), but it is what the shipper default stands for, so the
   * viewer can point at it instead of nothing.
   */
  private static letterhead(doc: SiDocument): Located[] {
    const firstLeft = doc.segments.filter(segment => segment.page === 1 && segment.x < 0.5)
      .reduce((top, segment) => Math.min(top, segment.y), 1);
    const bottom = Math.min(firstLeft, 0.3) - 0.01;
    return bottom > 0.05 ? [{ page: 1, rect: { x: 0.02, y: 0.005, width: 0.48, height: bottom - 0.005 } }] : [];
  }

  /** The MARKS and DESCRIPTION columns of the SI goods table, as text to diff against the BL. */
  goods(pages: OcrPageModel[], doc: SiDocument): SiGoodsSection[] {
    const wanted = [{ id: "marks", heading: "MARKS", label: "Marks & numbers" },
      { id: "description", heading: "DESCRIPTION", label: "Description of goods" }];
    const sections = this.sections.detect(pages, wanted.map(entry => entry.heading));
    return wanted.flatMap(entry => {
      const section = sections.find(candidate => candidate.expectedLabel === entry.heading);
      if (!section) return [];
      const lines = doc.segments.filter(segment => segment.page === section.page &&
        segment.x >= section.left && segment.x < section.right && segment.y > section.y + 0.008 && segment.y < section.bottom &&
        !SI_GOODS_IGNORED_LINES.some(pattern => pattern.test(segment.text.trim())));
      if (!lines.length) return [];
      const rows = new Map<number, Segment[]>();
      for (const segment of lines) rows.set(segment.row, [...(rows.get(segment.row) ?? []), segment]);
      return [{ id: entry.id, label: entry.label, page: section.page, left: section.left,
        run: DocLayoutService.joinRuns(lines.map(segment => segment.run)),
        lines: [...rows.values()].map(row => DocLayoutService.joinRuns(row.sort((a, b) => a.x - b.x).map(segment => segment.run))) }];
    });
  }
}
