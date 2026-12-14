import type { BoxAnchor, BoxRect, FieldValue, Located, Segment, TaughtBox, TextRun } from "@/core/models/compare/siBlField.model";
import type { RegionSide, TemplateRegion } from "@/core/models/compare/blForm.model";
import { DocLayoutService } from "./docLayout.service";

/** How far a title may have moved between two documents of one form and still count as the same title. */
const DRIFT = 0.1;

const key = (text: string) => DocLayoutService.normalize(text);

/**
 * Boxes drawn on a sample document, placed on another document of the same form: each box follows the
 * printed title it was drawn under, so a form printed a little higher, lower or wider still reads the
 * right value. Without its title nearby, a box stays where it was drawn.
 */
export class TemplateBoxes {
  /**
   * The printed title a box hangs from: on the box's first line or just above it, starting near its left
   * edge. Only titles count (`titles`), never values: values change from document to document.
   */
  static anchorFor(box: BoxRect, titles: Segment[]): BoxAnchor | undefined {
    const near = titles.filter(title => key(title.text).length >= 3 &&
      title.bottom >= box.y - 0.05 && title.y <= box.y + Math.min(0.02, box.height / 2) &&
      title.right > box.x - 0.02 && title.x < box.x + box.width * 0.6);
    const distance = (title: Segment) => Math.hypot(title.x - box.x, title.y - box.y);
    const best = near.sort((a, b) => distance(a) - distance(b))[0];
    return best ? { text: best.text.trim().replace(/\s+/g, " ").slice(0, 80), x: round(best.x), y: round(best.y) } : undefined;
  }

  /** The same title on this document: the same words (or one starting the other), near where it was. */
  private static find(anchor: BoxAnchor, titles: Segment[]): Segment | undefined {
    const wanted = key(anchor.text);
    const same = (text: string) => {
      const found = key(text);
      return found === wanted || (Math.min(found.length, wanted.length) >= 6 && (found.startsWith(wanted) || wanted.startsWith(found)));
    };
    const distance = (title: Segment) => Math.hypot(title.x - anchor.x, title.y - anchor.y);
    return titles.filter(title => same(title.text) && Math.abs(title.x - anchor.x) < DRIFT && Math.abs(title.y - anchor.y) < DRIFT)
      .sort((a, b) => distance(a) - distance(b))[0];
  }

  /** Where the box is on this document: moved as far as its title moved, kept on the page. */
  static place(box: TaughtBox, titles: Segment[]): BoxRect {
    const rect = { x: box.x, y: box.y, width: box.width, height: box.height };
    const title = box.anchor ? TemplateBoxes.find(box.anchor, titles) : undefined;
    if (!box.anchor || !title) return rect;
    const clamp = (value: number, size: number) => Math.min(1 - size, Math.max(0, value));
    return { ...rect, x: clamp(box.x + title.x - box.anchor.x, box.width), y: clamp(box.y + title.y - box.anchor.y, box.height) };
  }

  /**
   * What a covered box reads on this document: every line whose middle is inside it (placed by its title),
   * in reading order, and the box itself as placed (to point at, also when it holds nothing). `valueOf` gives
   * the value part of the box's first line, null for a printed title alone, so a box reads "BPENC26000587" from
   * "BOOKING NO. BPENC26000587": the label and its value are one line on many SIs and cannot be covered apart.
   * Later lines are read whole: "DESTINATION: QINGDAO" inside a marks box is part of the marks.
   */
  static read(box: TaughtBox & { page: number }, segments: Segment[], titles: Segment[],
    valueOf: (segment: Segment) => TextRun | null = segment => segment.run, printedTitle?: (segment: Segment) => boolean,
    overflow?: (segment: Segment) => boolean): { value: FieldValue; box: Located } {
    let placed = TemplateBoxes.place(box, titles.filter(title => title.page === box.page));
    let inside = DocLayoutService.readingOrder(segments.filter(segment => segment.page === box.page && TemplateBoxes.inside(segment, placed)));
    if (overflow) {
      const below = TemplateBoxes.below(placed, inside, segments.filter(segment => segment.page === box.page), titles, overflow, printedTitle);
      if (below.length) {
        inside = [...inside, ...below];
        placed = { ...placed, height: Math.max(placed.height, Math.max(...below.map(segment => segment.bottom)) - placed.y) };
      }
    }
    let run = TemplateBoxes.join(inside.flatMap((segment, at) => {
      const value = TemplateBoxes.within(at === 0 ? valueOf(segment) : segment.run, placed);
      return value && value.text.trim() ? [value] : [];
    }));
    // Nothing left: the reader took the value for a title, as on a BL printing titles and values in one font
    // (CMA's drafts: "SINGAPORE RIVER" under VESSEL). Read the box whole but for what is surely a title.
    if (!run.text.trim() && printedTitle && inside.length) {
      const own = box.anchor ? DocLayoutService.normalize(box.anchor.text) : null;
      run = TemplateBoxes.join(inside.filter(segment => !printedTitle(segment) && DocLayoutService.normalize(segment.text) !== own)
        .flatMap(segment => TemplateBoxes.within(segment.run, placed) ?? []).filter(line => line.text.trim()));
    }
    return { value: { run, page: box.page, located: run.text.trim() ? DocLayoutService.locateAll(run) : [] },
      box: TemplateBoxes.located(box.page, placed) };
  }

  /** Lines further apart than this many line heights are another paragraph. */
  private static readonly PARAGRAPH_GAP = 1.6;

  /**
   * The lines that carry the box's paragraph on below it, when a document has more lines there than the
   * sample the box was drawn on: in the box's column, each close under the last, up to a printed title or a
   * blank line, and only while `belongs` says the line is the same text (another box's lines printed in the
   * same column end it). Only what follows on directly: text elsewhere on the page is not looked for.
   */
  private static below(box: BoxRect, inside: Segment[], page: Segment[], titles: Segment[],
    belongs: (segment: Segment) => boolean, printedTitle?: (segment: Segment) => boolean): Segment[] {
    const middle = (segment: Segment) => (segment.x + segment.right) / 2;
    const bottom = box.y + box.height;
    const column = page.filter(segment => !inside.includes(segment) && (segment.y + segment.bottom) / 2 > bottom &&
      middle(segment) >= box.x && middle(segment) <= box.x + box.width).sort((a, b) => a.y - b.y || a.x - b.x);
    const heights = [...inside, ...column].map(segment => segment.bottom - segment.y).sort((a, b) => a - b);
    const line = heights[Math.floor(heights.length / 2)] ?? 0.012;
    let last = inside.length ? Math.max(...inside.map(segment => segment.bottom)) : bottom;
    const taken: Segment[] = [];
    for (const segment of column) {
      if (segment.y - last > line * TemplateBoxes.PARAGRAPH_GAP) break;
      if (titles.includes(segment) || printedTitle?.(segment) || !belongs(segment)) break;
      taken.push(segment);
      last = Math.max(last, segment.bottom);
    }
    return taken;
  }

  /**
   * The words of a line inside the box's width, by each word's middle. The reader joins a line across columns,
   * and some PDFs even write two columns as one piece of text ("METAL 64 METAL BOXES": the packages column's
   * "METAL", then the description, COSCO): a box covering one column must not read the other's words. A word's
   * place inside a piece of text is reckoned from its characters, as the highlight does.
   */
  private static within(run: TextRun | null, box: BoxRect): TextRun | null {
    if (!run) return run;
    const right = box.x + box.width;
    const inBox = (x: number) => x >= box.x && x <= right;
    // Each kept stretch of the run's text: [from, to) and its span.
    const kept: { span: TextRun["spans"][number]; from: number; to: number }[] = [];
    for (const span of run.spans) {
      const { item } = span;
      const whole = span.end - span.start === item.text.length && item.text.length > 0;
      if (!whole || (inBox(item.x) && inBox(item.x + item.width))) {
        if (inBox(item.x + item.width / 2) || (inBox(item.x) && inBox(item.x + item.width))) kept.push({ span, from: span.start, to: span.end });
        continue;
      }
      const perChar = item.width / item.text.length;
      for (const word of item.text.matchAll(/\S+/g)) {
        const middle = item.x + (word.index! + word[0].length / 2) * perChar;
        if (!inBox(middle)) continue;
        const from = span.start + word.index!;
        const last = kept.at(-1);
        // Words next to each other in one piece of text stay one stretch, with their space.
        if (last && last.span === span && run.text.slice(last.to, from).trim() === "") last.to = from + word[0].length;
        else kept.push({ span, from, to: from + word[0].length });
      }
    }
    if (kept.length === run.spans.length && kept.every((entry, at) => entry.from === run.spans[at].start && entry.to === run.spans[at].end)) return run;
    let text = "";
    const spans: TextRun["spans"] = [];
    kept.forEach((entry, at) => {
      const before = kept[at - 1];
      // Parts of one word ("CO" "., LTD") stay together; anything else, or a word left out between, is a space.
      if (before) text += before.to === entry.from && run.spans.indexOf(before.span) + 1 === run.spans.indexOf(entry.span) ? "" : " ";
      const start = text.length;
      text += run.text.slice(entry.from, entry.to);
      spans.push({ item: entry.span.item, start, end: text.length });
    });
    return { text, spans };
  }

  /** A region's boxes on one side, its first and its other sections, in reading order: page, then top to bottom. */
  static sideBoxes(region: TemplateRegion, side: "si" | "bl"): RegionSide[] {
    const first = region[side];
    if (!first) return [];
    const more = (side === "si" ? region.siMore : region.blMore) ?? [];
    return [first, ...more].sort((a, b) => a.page - b.page || a.y - b.y);
  }

  /**
   * What a side of a region reads: each of its boxes read as `read` reads one, joined in order into one value
   * (a description carried over to the next page, a heading's text in two places). The first box in reading
   * order is where to point when nothing is read.
   */
  static readAll(boxes: RegionSide[], segments: Segment[], titles: Segment[],
    valueOf?: (segment: Segment) => TextRun | null, printedTitle?: (segment: Segment) => boolean,
    overflow?: (segment: Segment) => boolean): { value: FieldValue; box: Located } | null {
    if (!boxes.length) return null;
    // Overflow: the last box reads on to the end of its paragraph, over the lines `overflow` accepts (see below).
    const reads = boxes.map((box, at) => TemplateBoxes.read(box, segments, titles, valueOf, printedTitle, at === boxes.length - 1 ? overflow : undefined));
    if (reads.length === 1) return reads[0];
    const filled = reads.filter(entry => entry.value.run.text.trim());
    return { value: { run: TemplateBoxes.join(filled.map(entry => entry.value.run)), page: (filled[0] ?? reads[0]).value.page,
      located: filled.flatMap(entry => entry.value.located) }, box: reads[0].box };
  }

  /**
   * Lines one after another, a space between: as DocLayoutService.joinRuns, but keeping a line cut short
   * (only the value after its label), which joinRuns would build again whole from the line's items.
   */
  private static join(runs: TextRun[]): TextRun {
    if (runs.every(run => run.spans.every(span => span.end - span.start === span.item.text.length)))
      return DocLayoutService.joinRuns(runs);
    let text = "";
    const spans: TextRun["spans"] = [];
    for (const run of runs) {
      if (text) text += " ";
      const offset = text.length;
      text += run.text;
      spans.push(...run.spans.map(span => ({ ...span, start: span.start + offset, end: span.end + offset })));
    }
    return { text, spans };
  }

  /** True when the segment's middle is inside the box. */
  static inside(segment: Segment, box: BoxRect): boolean {
    const x = (segment.x + segment.right) / 2;
    const y = (segment.y + segment.bottom) / 2;
    return x >= box.x && x <= box.x + box.width && y >= box.y && y <= box.y + box.height;
  }

  /** The box as a place to point at on the page. */
  static located(page: number, box: BoxRect): Located {
    return { page, rect: { x: box.x, y: box.y, width: box.width, height: box.height } };
  }
}

const round = (value: number) => Math.round(value * 10000) / 10000;
