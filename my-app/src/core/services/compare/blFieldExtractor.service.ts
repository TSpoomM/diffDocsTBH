import type { TaughtBlForm } from "@/core/models/compare/blForm.model";
import type { OcrPageModel } from "@/core/models/compare/ocrPage.model";
import type { DetectedHeading } from "@/core/models/compare/siBl.model";
import type { BlFieldValue, BlFormTemplate, BoxRect, Located, Segment, SiBlFieldDef, TextRun } from "@/core/models/compare/siBlField.model";
import { BlForms } from "./blForms";
import { DocLayoutService } from "./docLayout.service";
import { PhrasePattern } from "./phrasePattern";
import { BL_FORM_TEMPLATES, BL_GOODS_HEADINGS, BL_NOT_HEADINGS, BL_OTHER_HEADINGS, SHIPPED_ON_BOARD, SHIPPED_ON_BOARD_NO_BY, SHIPPED_ON_BOARD_PORT_FIRST, SI_BL_FIELDS } from "./siBlFields";
import { SiBlValueService } from "./siBlValue.service";
import { TemplateBoxes } from "./templateBoxes";

/** `template` is set when the BL is a scan of a printed form whose layout we know. */
export type BlDocument = { segments: Segment[]; headings: Set<Segment>; blocks: Segment[][]; rows: TextRun[]; template?: BlFormTemplate };

/**
 * Reads a BL as a form of boxes: a heading, and the text under it until the
 * next heading below or beside it. Works on any carrier's layout because it
 * uses positions, not the order text happens to come out of the PDF.
 */
export class BlFieldExtractorService {
  private readonly layout = new DocLayoutService();
  private static readonly ALIASES = [...SI_BL_FIELDS.flatMap(field => field.bl.labels ?? []), ...BL_OTHER_HEADINGS];

  /**
   * A known heading at the start of a line. Typed content such as "QUANTITY: 201.6MT" or
   * "GROSS WEIGHT:" (value on the next line) is not a heading: printed box titles carry
   * neither figures after the title nor a trailing colon.
   */
  /** A box title the reader knows by its words (not by its font): "VESSEL", "PORT OF LOADING". */
  static isPrintedTitle(segment: Segment): boolean {
    return BlFieldExtractorService.isAliasHeading(segment.text);
  }

  private static isAliasHeading(text: string): boolean {
    if (/:\s*$/.test(text) || BL_NOT_HEADINGS.some(pattern => pattern.test(text.trim()))) return false;
    // A line closing a bracket it never opened ends a wrapped sentence, not a box title (MAERSK's
    // "Applicable free time 21 days Combined (Detention & Demurrage) at⏎place of delivery)").
    if ((text.match(/\)/g) ?? []).length > (text.match(/\(/g) ?? []).length) return false;
    const value = DocLayoutService.normalize(text);
    return BlFieldExtractorService.ALIASES.some(alias => {
      const key = DocLayoutService.normalize(alias);
      return (value === key || value.startsWith(`${key} `)) && !/\d/.test(value.slice(key.length));
    });
  }

  /**
   * Text-layer BLs print every box title in one font, distinct from the typed content.
   * When that font is clear, it decides what is a heading (catching titles not in the
   * dictionary); scanned BLs fall back to the dictionary alone.
   */
  private static headingFont(segments: Segment[], aliasHeadings: Segment[]): string | null {
    const fonts = new Map<string, number>();
    aliasHeadings.flatMap(segment => segment.run.spans).forEach(({ item }) => {
      if (item.fontName) fonts.set(item.fontName, (fonts.get(item.fontName) ?? 0) + 1);
    });
    const font = [...fonts].sort((a, b) => b[1] - a[1])[0]?.[0];
    const items = segments.flatMap(segment => segment.run.spans).filter(span => span.item.fontName);
    const share = items.filter(span => span.item.fontName === font).length / (items.length || 1);
    return font && share < 0.6 ? font : null;
  }

  private static textHeight(segment: Segment): number {
    const heights = segment.run.spans.map(span => span.item.height).sort((a, b) => a - b);
    return heights[Math.floor(heights.length / 2)] ?? 0;
  }

  /**
   * When titles and values share one font, a form may still print its titles smaller (CANVAS: titles
   * 0.0062 of the page high, values 0.0075). Then every text-layer line no taller than the dictionary
   * titles is a title too. Not on scans: OCR box heights vary too much to tell.
   */
  private static smallTitles(segments: Segment[], aliasHeadings: Segment[]): Segment[] {
    const typed = segments.filter(segment => segment.run.spans.every(span => span.item.fontName));
    if (aliasHeadings.length < 3 || typed.length < segments.length * 0.9) return [];
    const median = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)] ?? 0;
    const titleHeight = median(aliasHeadings.map(BlFieldExtractorService.textHeight));
    const titles = new Set(aliasHeadings);
    const valueHeight = median(typed.filter(segment => !titles.has(segment)).map(BlFieldExtractorService.textHeight));
    if (!titleHeight || valueHeight < titleHeight * 1.15) return [];
    return typed.filter(segment => BlFieldExtractorService.textHeight(segment) <= titleHeight * 1.05);
  }

  /**
   * Most of the segment's letters are in `font`. A box title may carry a symbol from another
   * font ("Merchant＇s", "M³"), and it must still count as a heading or it stops bounding its box.
   */
  private static mostlyInFont(segment: Segment, font: string): boolean {
    const length = (spans: Segment["run"]["spans"]) => spans.reduce((sum, span) => sum + span.end - span.start, 0);
    return length(segment.run.spans.filter(span => span.item.fontName === font)) > length(segment.run.spans) / 2;
  }

  /** `forms`: forms people taught; one that fits this BL decides where its boxes are. */
  read(pages: OcrPageModel[], forms: TaughtBlForm[] = []): BlDocument {
    const segments = pages.flatMap(page => this.layout.segments(page));
    const aliasHeadings = segments.filter(segment => BlFieldExtractorService.isAliasHeading(segment.text));
    // Decided page by page: an attachment page in another font must not make the first page's one
    // font look like a title font (CANVAS prints titles and values in the same font, the rider in another).
    const fontHeadings = pages.flatMap(page => {
      const onPage = segments.filter(segment => segment.page === page.page);
      const font = BlFieldExtractorService.headingFont(onPage, aliasHeadings.filter(segment => segment.page === page.page));
      if (font) return onPage.filter(segment => BlFieldExtractorService.mostlyInFont(segment, font));
      return BlFieldExtractorService.smallTitles(onPage, aliasHeadings.filter(segment => segment.page === page.page));
    });
    // A dictionary title in another font still bounds the boxes around it (OOCL prints "PARTICULARS
    // DECLARED BY SHIPPER…" in bold under PLACE OF DELIVERY).
    const headings = new Set([...fontHeadings, ...aliasHeadings]);
    return { segments, headings, blocks: this.layout.blocks(segments), rows: this.layout.rows(segments),
      template: BlFieldExtractorService.template(pages, forms) };
  }

  /**
   * What each drawn box of a form being taught reads, before it is saved (keywords not needed):
   * the person sees at once whether a box catches the value and nothing else.
   */
  previewForm(pages: OcrPageModel[], form: TaughtBlForm): Record<string, string> {
    const doc: BlDocument = { ...this.read(pages), template: { ...BlForms.template(form), detect: /(?:)/ } };
    return Object.fromEntries(Object.keys(form.boxes).flatMap(id => {
      const field = SI_BL_FIELDS.find(candidate => candidate.id === id);
      return field ? [[id, this.fromTemplate(doc, field)?.run.text ?? ""]] : [];
    }));
  }

  /** True when the text holds another box's title ("PORT OF LOADING"): a sign the value was read past its box. */
  static mentionsHeading(text: string): boolean {
    const value = ` ${DocLayoutService.normalize(text)} `;
    return BlFieldExtractorService.ALIASES.some(alias => {
      const key = DocLayoutService.normalize(alias);
      return key.includes(" ") && value.includes(` ${key} `);
    });
  }

  /** True for a bill of lading (or sea waybill), false for a shipping instruction. */
  static looksLikeBl(pages: OcrPageModel[]): boolean {
    const text = pages.map(page => page.text).join(" ");
    if (/SHIPPING\s+INSTRUCTION/i.test(text)) return false;
    return /BILL\s+OF\s+LADING|SEA\s*WAY\s*BILL/i.test(text);
  }

  /**
   * A taught form, on any page; else a built-in printed form, recognised only on pages read by OCR
   * (a text-layer draft has its own layout and is read by its box titles).
   */
  private static template(pages: OcrPageModel[], forms: TaughtBlForm[]): BlFormTemplate | undefined {
    // A carrier template with no BL boxes only sets rules: the BL is read as it would be without it.
    const taught = BlForms.taught(pages, forms);
    if (taught && Object.keys(taught.boxes).length) return BlForms.template(taught);
    const scanned = pages.filter(page => page.textItems?.length && page.textItems.every(item => !item.fontName));
    const text = scanned.map(page => page.text).join(" ");
    return BL_FORM_TEMPLATES.find(template => template.detect.test(text) &&
      scanned.some(page => page.page === template.page));
  }

  private static inside(segment: Segment, box: BoxRect): boolean {
    const x = (segment.x + segment.right) / 2;
    const y = (segment.y + segment.bottom) / 2;
    return x >= box.x && x <= box.x + box.width && y >= box.y && y <= box.y + box.height;
  }

  /**
   * Where a recognised form's box for this field is on this BL: on its page, moved as far as the
   * printed title it was drawn under moved (the same carrier's BLs differ a little).
   */
  private templateBox(doc: BlDocument, id: string): { page: number; box: BoxRect } | null {
    const drawn = doc.template?.boxes[id];
    if (!doc.template || !drawn) return null;
    const page = drawn.page ?? doc.template.page;
    return { page, box: TemplateBoxes.place(drawn, [...doc.headings].filter(heading => heading.page === page)) };
  }

  /** The field's box on a recognised form: its text, or the empty box itself. */
  private fromTemplate(doc: BlDocument, field: SiBlFieldDef): BlFieldValue | null {
    const placed = this.templateBox(doc, field.id);
    if (!placed) return null;
    const { page, box } = placed;
    // A person drawing a box often takes in its printed title too; the title is not the value.
    const content = doc.segments.filter(segment => segment.page === page && BlFieldExtractorService.inside(segment, box) &&
      !(doc.template?.taught && doc.headings.has(segment)));
    if (!content.length) return { run: { text: "", spans: [] }, page, located: [], emptyBox: { page, rect: box } };
    const run = DocLayoutService.joinRuns(DocLayoutService.readingOrder(content).map(segment => segment.run));
    return { run, page, located: DocLayoutService.locateAll(run) };
  }

  /** Lines, then paragraphs: where patterns and phrases are searched. */
  private static searchRuns(doc: BlDocument): TextRun[] {
    return [...doc.rows, ...doc.blocks.filter(block => block.length > 1)
      .map(block => DocLayoutService.joinRuns(block.map(segment => segment.run)))];
  }

  /** Text inside the box under `label`. */
  private box(doc: BlDocument, label: Segment): Segment[] {
    const headings = [...doc.headings].filter(heading => heading.page === label.page && heading !== label);
    const left = label.x - 0.02;
    // The box ends at the next title on its row; with none there (the last box of a row whose
    // neighbour has no title), the column edges of the row just above stand in for it.
    // A title just below on the right counts too: OOCL's ALSO NOTIFY box spills down beside PLACE OF RECEIPT,
    // and its last line (an e-mail) must stay out of the receipt box; LOADING PIER/TERMINAL marks that column.
    const beside = headings.filter(heading => heading.x > label.x + 0.03 &&
      (Math.abs(heading.y - label.y) < 0.012 || Math.abs(label.y - heading.y) < 0.03));
    // CANVAS: "(2) CONSIGNEE" has no title on its row, but "(7) FOR DELIVERY…" starts the right-hand
    // column a little above it; without that edge the box takes in the other column's lines.
    const above = beside.length ? [] : headings.filter(heading => heading.x > label.x + 0.15 &&
      heading.y < label.y && label.y - heading.y < 0.08);
    const right = Math.min(1, ...[...beside, ...above].map(heading => heading.x - 0.005));
    // A title printed on two lines (RCL: "Place of Receipt (Applicable only when this document is" /
    // "used as a combined Transport Bill of Lading)") does not end its own box on its second line.
    const lineHeight = label.bottom - label.y;
    const continuesTitle = (heading: Segment) => Math.abs(heading.x - label.x) < 0.01 &&
      heading.y - label.bottom < lineHeight * 0.8 && !BlFieldExtractorService.isAliasHeading(heading.text) &&
      !/^\s*[([]?\d/.test(heading.text);
    const bottom = Math.min(label.y + 0.2, ...headings.filter(heading => heading.y > label.y + 0.004 &&
      heading.right > left && heading.x < right && !continuesTitle(heading)).map(heading => heading.y));
    // Typed values often start inside the title's own line height (Evergreen: the value sits
    // 0.003 below the tiny title), so only text clearly above the title's top is left out.
    const top = label.y + (label.bottom - label.y) * 0.2;
    // Right-aligned figures ("203,360.000 KGS" under "Gross Weight (KGS)") may start left of
    // the title, so a segment whose middle is inside the box belongs to it too.
    const inColumn = (segment: Segment) => (segment.x >= left || (segment.x + segment.right) / 2 >= label.x) && segment.x < right;
    let content = doc.segments.filter(segment => segment.page === label.page && !doc.headings.has(segment) &&
      inColumn(segment) && segment.y > top && segment.y < bottom - 0.001);
    // A party box (shipper / consignee / notify) ends at the next party's title printed in its column,
    // even when OCR ran that title into noise and it was not recognised as a heading (OEC: "CONSIGNEE (1h 51.1 …").
    if (BlFieldExtractorService.isParty(label.text)) {
      const next = content.filter(segment => Math.abs(segment.x - label.x) < 0.015 && BlFieldExtractorService.isParty(segment.text, label.text))
        .sort((a, b) => a.y - b.y)[0];
      if (next) content = content.filter(segment => segment.y < next.y - 0.001);
    }
    // A party's name and address is one left-aligned column: lines starting well right of it belong to
    // the box beside it, whose title OCR may have missed (CMA's "SEA WAYBILL", page and B/L numbers
    // beside the shipper's address; KMTC's logo).
    return BlFieldExtractorService.isParty(label.text) ? BlFieldExtractorService.ownColumn(content, label) : content;
  }

  private static readonly PARTY_LABELS = ["SHIPPER", "CONSIGNOR", "CONSIGNEE", "NOTIFY"];

  /** The text starts with a party box title (other than `besides`'s): "CONSIGNEE", "NOTIFY PARTY". */
  private static isParty(text: string, besides?: string): boolean {
    const word = (value: string) => DocLayoutService.normalize(value).split(" ").find(Boolean) ?? "";
    const first = word(text);
    const own = besides === undefined ? null : word(besides);
    return BlFieldExtractorService.PARTY_LABELS.some(key => first === key && key !== own);
  }

  /** Segments of the label's column: those starting at or just right of where the column's lines end. */
  private static ownColumn(segments: Segment[], label: Segment): Segment[] {
    const kept = segments.filter(segment => segment.x < label.x + 0.05);
    if (!kept.length) return segments;
    let edge = Math.max(label.right, ...kept.map(segment => segment.right));
    for (let grew = true; grew;) {
      grew = false;
      for (const segment of segments) {
        if (kept.includes(segment) || segment.x > edge + 0.03) continue;
        kept.push(segment);
        edge = Math.max(edge, segment.right);
        grew = true;
      }
    }
    return segments.filter(segment => kept.includes(segment));
  }

  /** The text inside the box under a title. */
  boxContent(doc: BlDocument, heading: Segment): Segment[] {
    return this.box(doc, heading);
  }

  /** Every box title of the BL with the text read inside its box, in reading order, and the field it feeds. */
  headings(doc: BlDocument): DetectedHeading[] {
    return DocLayoutService.readingOrder([...doc.headings]).map(heading => ({
      page: heading.page,
      title: heading.text,
      value: DocLayoutService.readingOrder(this.box(doc, heading)).map(segment => segment.text).join(" "),
      fieldId: SI_BL_FIELDS.find(field => (field.bl.labels ?? []).some(alias => DocLayoutService.startsWithAlias(heading.text, alias)))?.id ?? null,
    }));
  }

  private fromBoxes(doc: BlDocument, field: SiBlFieldDef): { values: BlFieldValue[]; emptyBox?: Located } {
    const labels = [...doc.headings].filter(heading =>
      (field.bl.labels ?? []).some(alias => DocLayoutService.startsWithAlias(heading.text, alias)))
      .sort((a, b) => a.page - b.page || a.y - b.y || a.x - b.x);
    let emptyBox: Located | undefined;
    const values = labels.flatMap(label => {
      const content = [...this.box(doc, label), ...(field.kind === "vessel" ? this.voyageBeside(doc, label) : [])];
      if (!content.length) {
        emptyBox ??= { page: label.page, rect: { x: label.x, y: label.y, width: label.right - label.x, height: label.bottom - label.y } };
        return [];
      }
      const run = DocLayoutService.joinRuns(DocLayoutService.readingOrder(content).map(segment => segment.run));
      return [{ run, page: label.page, located: DocLayoutService.locateAll(run), heading: DocLayoutService.locateAll(label.run) }];
    });
    return { values, emptyBox };
  }

  /**
   * RCL prints the vessel and the voyage in two boxes on one row ("Vessel" | "Voyage No."): the voyage
   * box beside a vessel box is part of the value.
   */
  private voyageBeside(doc: BlDocument, label: Segment): Segment[] {
    if (/VOY/i.test(label.text)) return [];
    const voyage = [...doc.headings].find(heading => heading.page === label.page && heading.x > label.x &&
      Math.abs(heading.y - label.y) < 0.012 && /^VOY(AGE)?\b/.test(DocLayoutService.normalize(heading.text)));
    return voyage ? this.box(doc, voyage) : [];
  }

  private fromPatterns(doc: BlDocument, field: SiBlFieldDef): BlFieldValue[] {
    return this.patternValues(doc, field.bl.patterns ?? []);
  }

  /**
   * A value pieced together from two columns of one printed line: "2026" ending PRODUCTION DATE in the
   * marks column and "PALLET" wrapping in the description (ONE, YY.186) read as "2026 PALLET". Words of
   * one value sit close; a wide gap between two items on the same line is a column break.
   */
  private static spansColumns(run: TextRun): boolean {
    const items = [...new Set(run.spans.map(span => span.item))];
    return items.some((item, index) => index > 0 && item.page === items[index - 1].page &&
      Math.abs(item.y - items[index - 1].y) < 0.004 && item.x - (items[index - 1].x + items[index - 1].width) > 0.06);
  }

  /** Every place a pattern matches, in lines and paragraphs; the first capture group is the value. */
  patternValues(doc: BlDocument, patterns: RegExp[]): BlFieldValue[] {
    const runs = [...doc.segments.map(segment => segment.run), ...BlFieldExtractorService.searchRuns(doc)];
    return patterns.flatMap(pattern => runs.flatMap(run => {
      const match = run.text.match(pattern);
      if (!match || match.index === undefined) return [];
      const captured = match[1] ?? match[0];
      const start = match.index + match[0].indexOf(captured);
      const value = DocLayoutService.slice(run, start, start + captured.length);
      if (BlFieldExtractorService.spansColumns(value)) return [];
      const located = DocLayoutService.locate(run, start, start + captured.length);
      return [{ run: value,
        page: located[0]?.page ?? run.spans[0].item.page, located }];
    }));
  }

  /** A value split into its printed lines, and each line at column gaps ("203360.000KGS" … "210.000CBM"). */
  private static lines(value: BlFieldValue): BlFieldValue[] {
    const items = [...new Set(value.run.spans.map(span => span.item))];
    const rows: (typeof items)[] = [];
    for (const item of items) {
      const row = rows.find(candidate => candidate[0].page === item.page && Math.abs(candidate[0].y - item.y) < 0.004);
      if (row) row.push(item); else rows.push([item]);
    }
    const pieces = rows.flatMap(row => row.sort((a, b) => a.x - b.x).reduce<(typeof items)[]>((groups, item) => {
      const last = groups[groups.length - 1]?.at(-1);
      if (last && item.x - (last.x + last.width) < 0.03) groups[groups.length - 1].push(item); else groups.push([item]);
      return groups;
    }, []));
    if (pieces.length < 2) return [value];
    return pieces.map(piece => {
      const run = DocLayoutService.run(piece);
      return { ...value, run, page: piece[0].page, located: DocLayoutService.locateAll(run) };
    });
  }

  /**
   * Typed content shaped like a heading with its value on the line below ("NET WEIGHT" then
   * "201600.000KGS" in OOCL's weight column): the line right under a line that is just the field's label.
   */
  private fromLabelLine(doc: BlDocument, field: SiBlFieldDef): BlFieldValue[] {
    const labels = (field.bl.labels ?? []).map(alias => DocLayoutService.normalize(alias));
    return doc.segments.filter(segment => labels.includes(DocLayoutService.normalize(segment.text.replace(/:\s*$/, ""))))
      .flatMap(label => {
        const height = label.bottom - label.y;
        const below = doc.segments.filter(other => other.page === label.page && other !== label &&
          other.y > label.y + height * 0.5 && other.y - label.bottom < height * 1.5 &&
          other.x < label.right && other.right > label.x).sort((a, b) => a.y - b.y)[0];
        return below ? [{ run: below.run, page: below.page, located: DocLayoutService.locateAll(below.run),
          heading: DocLayoutService.locateAll(label.run) }] : [];
      });
  }

  /** Last resort for identifiers: does the SI value appear anywhere in the BL? */
  private fromSiValue(doc: BlDocument, siValue: string): BlFieldValue[] {
    const needle = siValue.toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (needle.length < 6) return [];
    const plain = (text: string) => text.toUpperCase().replace(/[^A-Z0-9]/g, "");
    const segment = doc.segments.find(candidate => plain(candidate.text).includes(needle));
    if (segment) return [{ run: segment.run, page: segment.page, located: DocLayoutService.locateAll(segment.run) }];
    // A value typed over several lines (a shipper's name and address) on a BL that prints no box titles
    // (INTERASIA's form is a picture): the first line that starts the SI's value, and the lines straight
    // under it in the same column while they continue it.
    for (const first of doc.segments) {
      const start = plain(first.text);
      if (start.length < 6 || !needle.startsWith(start)) continue;
      const block = [first];
      let read = start;
      for (let last = first; read.length < needle.length;) {
        const height = last.bottom - last.y;
        const next = doc.segments.find(candidate => candidate.page === last.page && Math.abs(candidate.x - first.x) < 0.01 &&
          candidate.y > last.y && candidate.y - last.bottom < height * 1.5 && needle.startsWith(read + plain(candidate.text)));
        if (!next) break;
        block.push(next);
        read += plain(next.text);
        last = next;
      }
      if (block.length < 2) continue;
      const run = DocLayoutService.joinRuns(block.map(entry => entry.run));
      return [{ run, page: first.page, located: DocLayoutService.locateAll(run) }];
    }
    return [];
  }

  /** The BL's value for a field, or a pointer to its empty box, or null when the BL has no such box. */
  field(doc: BlDocument, field: SiBlFieldDef, siValue?: string): BlFieldValue | null {
    const templated = this.fromTemplate(doc, field);
    if (templated?.run.text) return templated;
    const { values: boxed, emptyBox: headedBox } = this.fromBoxes(doc, field);
    const emptyBox = templated?.emptyBox ?? headedBox;
    // A figure box may hold one line per container and then the total (OOCL GROSS WEIGHT): each line is
    // its own candidate, so the largest figure is the total, not the first figure of the joined text.
    const candidates = [...(field.bl.pick === "maxNumber" ? boxed.flatMap(BlFieldExtractorService.lines) : boxed),
      ...this.fromPatterns(doc, field)];
    if (!candidates.length) candidates.push(...this.fromLabelLine(doc, field));
    if (!candidates.length && field.bl.searchSiValue && siValue) candidates.push(...this.fromSiValue(doc, siValue));
    if (field.bl.pick === "maxNumber") {
      const numbered = candidates.map(value => ({ value, number: SiBlValueService.number(value.run.text) }))
        .filter((entry): entry is { value: BlFieldValue; number: number } => entry.number !== null)
        .sort((a, b) => b.number - a.number);
      if (numbered.length) return numbered[0].value;
    } else if (candidates.length) {
      return candidates[0];
    }
    return emptyBox ? { run: { text: "", spans: [] }, page: emptyBox.page, located: [], emptyBox } : null;
  }

  /**
   * Where `phrase` appears on the BL as consecutive words, within one line or one paragraph
   * (so a phrase wrapped over two lines is still found). Spacing and number format are ignored.
   */
  /** Required wording with slots ("{เลข} DAYS FREE…"): where it is, and what the BL has in each slot. */
  findPattern(doc: BlDocument, phrase: string): { value: BlFieldValue; values: string[] } | null {
    const found = PhrasePattern.find([...doc.segments.map(segment => segment.run), ...BlFieldExtractorService.searchRuns(doc)], phrase);
    if (!found) return null;
    const located = DocLayoutService.locate(found.run, found.from, found.to);
    return { value: { run: DocLayoutService.slice(found.run, found.from, found.to), page: located[0]?.page ?? 1, located }, values: found.values };
  }

  findPhrase(doc: BlDocument, phrase: string): BlFieldValue | null {
    return BlFieldExtractorService.findPhraseIn([...doc.segments.map(segment => segment.run), ...BlFieldExtractorService.searchRuns(doc)], phrase);
  }

  /**
   * The first of `runs` holding `phrase` as consecutive words, and where in it. With `wholeWords`
   * the match grows to the printed words around it ("KG" -> "KG."), for exact comparison.
   */
  static findPhraseIn(runs: TextRun[], phrase: string, wholeWords = false): BlFieldValue | null {
    const wanted = SiBlValueService.tokens(phrase).map(token => token.key);
    if (!wanted.length) return null;
    for (const run of runs) {
      const tokens = SiBlValueService.tokens(run.text);
      for (let start = 0; start + wanted.length <= tokens.length; start++) {
        if (wanted.every((key, offset) => tokens[start + offset].key === key)) {
          let from = tokens[start].start;
          let to = tokens[start + wanted.length - 1].end;
          while (wholeWords && from > 0 && !/\s/.test(run.text[from - 1])) from--;
          while (wholeWords && to < run.text.length && !/\s/.test(run.text[to])) to++;
          const located = DocLayoutService.locate(run, from, to);
          return { run: DocLayoutService.slice(run, from, to), page: located[0]?.page ?? 1, located };
        }
      }
    }
    return null;
  }

  /** "SHIPPED ON BOARD BY <vessel> AT <port>", possibly wrapped over lines: the two parts with their positions (no port when the BL leaves it out). */
  shippedOnBoard(doc: BlDocument): { vessel: BlFieldValue; port: BlFieldValue | null; dated: boolean } | null {
    // A single line can stop mid-notation ("... BY EVER OATH" with the rest below): prefer the run that
    // reaches "AT <port>", and take one without a port ("... 29-11-2026 BY TS KEELUNG V.2606E") only if none does.
    const runs = BlFieldExtractorService.searchRuns(doc);
    const found = runs.map(run => ({ run, match: run.text.match(SHIPPED_ON_BOARD) }))
      .filter(entry => entry.match?.index !== undefined);
    const best = found.find(entry => entry.match![2]) ?? found[0];
    // Port first ("… AT SONGKHLA, THAILAND BY PIRA BHUM V.657S"), only when no run has the usual order with a port.
    const portFirst = best?.match![2] ? undefined : runs.map(run => ({ run, match: run.text.match(SHIPPED_ON_BOARD_PORT_FIRST) }))
      .find(entry => entry.match?.index !== undefined);
    // No "BY" at all ("SHIPPED ON BOARD HE YUAN SHUN 89-648N ON 2026-11-30 AT PENANG"), the last resort.
    const noBy = best || portFirst ? undefined : runs.map(run => ({ run, match: run.text.match(SHIPPED_ON_BOARD_NO_BY) }))
      .find(entry => entry.match?.index !== undefined);
    if (noBy) {
      const { run } = noBy;
      const match = noBy.match!;
      const vesselStart = match.index! + match[0].indexOf(match[1]);
      const portStart = run.text.indexOf(match[2], vesselStart + match[1].length);
      const part = (start: number, length: number): BlFieldValue => {
        const located = DocLayoutService.locate(run, start, start + length);
        return { run: DocLayoutService.slice(run, start, start + length), page: located[0]?.page ?? 1, located };
      };
      // The pattern needs "ON <date>".
      return { vessel: part(vesselStart, match[1].length), port: part(portStart, match[2].length), dated: true };
    }
    if (portFirst) {
      const { run } = portFirst;
      const match = portFirst.match!;
      const portStart = match.index! + match[0].indexOf(match[1]);
      const vesselStart = run.text.indexOf(match[2], portStart + match[1].length);
      const part = (start: number, length: number): BlFieldValue => {
        const located = DocLayoutService.locate(run, start, start + length);
        return { run: DocLayoutService.slice(run, start, start + length), page: located[0]?.page ?? 1, located };
      };
      return { vessel: part(vesselStart, match[2].length), port: part(portStart, match[1].length), dated: BlFieldExtractorService.dated(match[0]) };
    }
    if (best) {
      const { run } = best;
      const match = best.match!;
      if (match.index === undefined) return null;
      const vesselStart = match.index + match[0].indexOf(match[1]);
      const portStart = match[2] ? run.text.indexOf(match[2], vesselStart + match[1].length) : -1;
      const part = (start: number, length: number): BlFieldValue => {
        const located = DocLayoutService.locate(run, start, start + length);
        return { run: DocLayoutService.slice(run, start, start + length), page: located[0]?.page ?? 1, located };
      };
      return { vessel: part(vesselStart, match[1].length), port: match[2] ? part(portStart, match[2].length) : null,
        dated: BlFieldExtractorService.dated(match[0]) };
    }
    return null;
  }

  /**
   * A form box titled "Shipped On Board" holding the on-board date, as KMTC prints it ("Shipped On Board" /
   * "Date Oct.10,2026 PENANG, MALAYSIA" / "ZHONG GU YING KOU 2607N") instead of a "SHIPPED ON BOARD BY …" line.
   * Null when there is no such title, or nothing dated in the box below it.
   */
  onBoardBox(doc: BlDocument): { text: string; located: Located[] } | null {
    for (const title of doc.segments) {
      if (!/^\s*SHIPPED\s+ON\s+BOAR/i.test(title.text) || /\bBY\b/i.test(title.text)) continue;
      const inside = doc.segments.filter(segment => segment.page === title.page && segment.y >= title.y - 0.005 &&
        segment.y <= title.y + 0.045 && segment.right > title.x - 0.2 && segment.x < title.right + 0.12);
      const text = DocLayoutService.readingOrder(inside).map(segment => segment.text).join(" ");
      if (BlFieldExtractorService.dated(text)) return { text, located: inside.flatMap(segment => DocLayoutService.locateAll(segment.run)) };
    }
    return null;
  }

  /**
   * Whether a shipped-on-board line carries a date, a placeholder one included ("DATED XX/11/2026",
   * "ON XX. NOV. 2026", "29-11-2026"), or the month first ("Oct.10,2026").
   */
  static dated(text: string): boolean {
    return /\b(?:\d\s?\d|\d|XX)[\s\-./]*(?:[A-Z]{3}|\d{1,2}|XX)\.?[\s\-./]*\d{2,4}\b|\b\d{4}-\d{1,2}-\d{1,2}\b|\b[A-Z]{3}\.?\s?\d{1,2},\s?\d{4}\b/i.test(text);
  }

  /** Paragraphs inside the cargo particulars table(s), on every page. */
  goodsBlocks(doc: BlDocument): Segment[][] {
    const tops = new Map<number, number>();
    // "DESCRIPTION OF GOODS: COMPOUND" on an attachment page is a goods line with its value, not the table's title.
    const goodsLine = (segment: Segment) => BL_GOODS_HEADINGS.some(alias => DocLayoutService.startsWithAlias(segment.text, alias)) &&
      /:\s*\S/.test(segment.text);
    for (const heading of doc.headings) {
      if (BL_GOODS_HEADINGS.some(alias => DocLayoutService.startsWithAlias(heading.text, alias)) && !goodsLine(heading)) {
        tops.set(heading.page, Math.min(tops.get(heading.page) ?? 1, heading.y));
      }
    }
    // On a recognised form, text inside a field box belongs to that field, not to the goods.
    const boxes = Object.keys(doc.template?.boxes ?? {}).flatMap(id => this.templateBox(doc, id) ?? []);
    const content = doc.segments.filter(segment => (!doc.headings.has(segment) || goodsLine(segment)) && segment.y > (tops.get(segment.page) ?? 0) &&
      !boxes.some(({ page, box }) => segment.page === page && BlFieldExtractorService.inside(segment, box)));
    return this.layout.blocks(content);
  }
}
