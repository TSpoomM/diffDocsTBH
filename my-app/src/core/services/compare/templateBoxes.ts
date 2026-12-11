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
    valueOf: (segment: Segment) => TextRun | null = segment => segment.run): { value: FieldValue; box: Located } {
    const placed = TemplateBoxes.place(box, titles.filter(title => title.page === box.page));
    const inside = DocLayoutService.readingOrder(segments.filter(segment => segment.page === box.page && TemplateBoxes.inside(segment, placed)));
    const run = TemplateBoxes.join(inside.flatMap((segment, at) => {
      const value = at === 0 ? valueOf(segment) : segment.run;
      return value && value.text.trim() ? [value] : [];
    }));
    return { value: { run, page: box.page, located: run.text.trim() ? DocLayoutService.locateAll(run) : [] },
      box: TemplateBoxes.located(box.page, placed) };
  }

  /** A region's boxes on one side: the first, then where the value carries on, in page order. */
  static sideBoxes(region: TemplateRegion, side: "si" | "bl"): RegionSide[] {
    const first = region[side];
    if (!first) return [];
    const more = (side === "si" ? region.siMore : region.blMore) ?? [];
    return [first, ...[...more].sort((a, b) => a.page - b.page)];
  }

  /**
   * What a side of a region reads: each of its boxes read as `read` reads one, joined in order into one value
   * (a description carried over to the next page). The first box is where to point when nothing is read.
   */
  static readAll(boxes: RegionSide[], segments: Segment[], titles: Segment[],
    valueOf?: (segment: Segment) => TextRun | null): { value: FieldValue; box: Located } | null {
    if (!boxes.length) return null;
    const reads = boxes.map(box => TemplateBoxes.read(box, segments, titles, valueOf));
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
