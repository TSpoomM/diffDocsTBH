import type { OcrPageModel, PageRect } from "@/core/models/compare/ocrPage.model";
import type { LayoutItem, Located, Segment, TextRun } from "@/core/models/compare/siBlField.model";

/**
 * Turns a page's text items (PDF text layer or OCR words) into geometry the
 * field extractors can reason about: segments (words that sit together on
 * one line) and blocks (segments stacked into a paragraph or column).
 */
export class DocLayoutService {
  /** Normalizes a heading for alias matching: "(14) Ocean Vessel/Voyage No." -> "OCEAN VESSEL VOYAGE NO". */
  static normalize(text: string): string {
    // A box's number before its title: "(2) Shipper", "2) Shipper", and COSCO's "1. Shipper" (not "1.5").
    return text.toUpperCase().replace(/^\s*(?:[([]?\d{1,2}[)\]]|\d{1,2}\.(?!\d))\s*/, "")
      .replace(/[^A-Z0-9]+/g, " ").trim();
  }

  /** True when `text` begins with `alias` on a word boundary. */
  static startsWithAlias(text: string, alias: string): boolean {
    const value = DocLayoutService.normalize(text);
    const key = DocLayoutService.normalize(alias);
    // "SHIPPER'S PACK LOAD COUNT & SEAL" is a clause about the shipper, not the Shipper box's title.
    return value === key || (value.startsWith(`${key} `) && !value.startsWith(`${key} S `));
  }

  static rect(item: LayoutItem): PageRect {
    return {
      x: Math.max(0, Math.min(1, item.x)),
      y: Math.max(0, Math.min(1, item.y)),
      width: Math.max(0.005, Math.min(1 - item.x, item.inkWidth ?? item.width)),
      height: Math.max(0.006, Math.min(0.08, item.height)),
    };
  }

  static items(page: OcrPageModel): LayoutItem[] {
    return (page.textItems ?? []).filter(item => item.text.trim()).map(item => ({
      text: item.text.trim(), fontName: item.fontName, page: page.page, x: item.x, y: item.y,
      width: item.width || item.text.length * 0.007, height: item.height || 0.012, inkWidth: item.inkWidth,
    }));
  }

  /** Joins items with single spaces and remembers where each one sits in the text. */
  /**
   * Items joined with a space, except a word the PDF wrote as two items printed touching on one line
   * (ONE's "PREPA" + "ID" where a table rule crosses "PREPAID"): that stays one word.
   */
  static run(items: LayoutItem[]): TextRun {
    let text = "";
    const touching = (a: LayoutItem, b: LayoutItem) => a.page === b.page && a.fontName !== undefined && a.fontName === b.fontName &&
      Math.abs((a.y + a.height / 2) - (b.y + b.height / 2)) < Math.min(a.height, b.height) * 0.3 &&
      /\w$/.test(a.text) && /^\w/.test(b.text) &&
      Math.abs(b.x - (a.x + a.width)) < (a.width / Math.max(1, a.text.length)) * 0.05;
    const spans = items.map((item, index) => {
      if (text && !touching(items[index - 1], item)) text += " ";
      const start = text.length;
      text += item.text;
      return { item, start, end: text.length };
    });
    return { text, spans };
  }

  static joinRuns(runs: TextRun[]): TextRun {
    return DocLayoutService.run(runs.flatMap(run => run.spans.map(span => span.item)));
  }

  /** Characters [start, end) of a run as a run of their own, keeping item positions. */
  static slice(run: TextRun, start: number, end: number): TextRun {
    return {
      text: run.text.slice(start, end),
      spans: run.spans.filter(span => span.end > start && span.start < end).map(span => ({
        item: span.item, start: Math.max(span.start, start) - start, end: Math.min(span.end, end) - start,
      })),
    };
  }

  /** Rectangles covering characters [start, end) of a run, trimmed proportionally inside long items. */
  static locate(run: TextRun, start: number, end: number): Located[] {
    return run.spans.flatMap(span => {
      const from = Math.max(start, span.start);
      const to = Math.min(end, span.end);
      if (from >= to) return [];
      const length = span.end - span.start;
      const rect = DocLayoutService.rect(span.item);
      const left = rect.width * (from - span.start) / length;
      const right = rect.width * (span.end - to) / length;
      return [{ page: span.item.page, rect: { ...rect, x: rect.x + left, width: Math.max(0.005, rect.width - left - right) } }];
    });
  }

  static locateAll(run: TextRun): Located[] {
    return DocLayoutService.locate(run, 0, run.text.length);
  }

  private static median(values: number[]): number {
    const sorted = [...values].sort((a, b) => a - b);
    return sorted[Math.floor(sorted.length / 2)] ?? 0;
  }

  /**
   * Widest gap that still separates words of one phrase. Text-layer gaps are exact, so a
   * little over a line height. OCR boxes hug the ink and typewriter fonts space widely,
   * so OCR uses a few character widths instead.
   */
  private static maxWordGap(row: LayoutItem[]): number {
    if (row.some(item => item.fontName)) return Math.max(0.012, DocLayoutService.median(row.map(item => item.height)) * 1.15);
    return Math.max(0.016, DocLayoutService.median(row.map(item => item.width / Math.max(1, item.text.length))) * 3.5);
  }

  /** Items on one line, split wherever the horizontal gap is wider than a space; in reading order. */
  segments(page: OcrPageModel): Segment[] {
    const rows: LayoutItem[][] = [];
    const center = (item: LayoutItem) => item.y + item.height / 2;
    for (const item of DocLayoutService.items(page).sort((a, b) => center(a) - center(b) || a.x - b.x)) {
      // Compare with the line's first word and the smaller height: a tall OCR artefact (stamp
      // fragment) must not bridge two lines and interleave their words.
      const row = rows.find(candidate => {
        const anchor = candidate[0];
        return Math.abs(center(anchor) - center(item)) < Math.min(anchor.height, item.height) * 0.6;
      });
      if (row) row.push(item);
      else rows.push([item]);
    }
    return rows.flatMap((row, rowIndex) => {
      const ordered = row.sort((a, b) => a.x - b.x);
      const maxGap = DocLayoutService.maxWordGap(ordered);
      const groups: LayoutItem[][] = [];
      for (const item of ordered) {
        const group = groups[groups.length - 1];
        const last = group?.[group.length - 1];
        if (last && item.x - (last.x + last.width) <= maxGap) group.push(item);
        else groups.push([item]);
      }
      return groups.map(items => DocLayoutService.segment(items, rowIndex));
    });
  }

  /**
   * Segments in reading order: grouped into lines by vertical overlap (OCR puts words of one
   * line at slightly different heights), lines top to bottom, each line left to right.
   */
  static readingOrder(segments: Segment[]): Segment[] {
    const center = (segment: Segment) => (segment.y + segment.bottom) / 2;
    const lines: Segment[][] = [];
    for (const segment of [...segments].sort((a, b) => a.page - b.page || center(a) - center(b))) {
      const line = lines.find(candidate => candidate[0].page === segment.page && candidate.some(other =>
        Math.abs(center(other) - center(segment)) < Math.min(other.bottom - other.y, segment.bottom - segment.y) * 0.6));
      if (line) line.push(segment);
      else lines.push([segment]);
    }
    return lines.flatMap(line => line.sort((a, b) => a.x - b.x));
  }

  static isSeparator(segment: Segment): boolean {
    return /^[-=_.*\s]{6,}$/.test(segment.text);
  }

  /**
   * Stacks left-aligned segments on consecutive lines into paragraphs. A lone word
   * that sits just right of another paragraph's line (split off by a double space)
   * is put back into that line.
   */
  blocks(segments: Segment[]): Segment[][] {
    const blocks: Segment[][] = [];
    const ordered = segments.filter(segment => !DocLayoutService.isSeparator(segment))
      .map((segment, index) => ({ segment, index }))
      .sort((a, b) => a.segment.page - b.segment.page || a.index - b.index).map(entry => entry.segment);
    for (const segment of ordered) {
      const block = blocks.find(candidate => {
        const last = candidate[candidate.length - 1];
        const lineHeight = Math.max(last.bottom - last.y, segment.bottom - segment.y);
        return last.page === segment.page && Math.abs(last.x - segment.x) < 0.02 &&
          segment.y > last.y + lineHeight * 0.5 && segment.y - last.bottom < lineHeight * 0.6;
      });
      if (block) block.push(segment);
      else blocks.push([segment]);
    }
    const blockOf = new Map(blocks.flatMap(block => block.map(segment => [segment, block] as const)));
    const orphans = blocks.filter(block => block.length === 1).map(block => block[0]).sort((a, b) => a.x - b.x);
    for (const orphan of orphans) {
      const host = ordered.filter(segment => segment.page === orphan.page && segment.row === orphan.row &&
        blockOf.get(segment) !== blockOf.get(orphan) && segment.right <= orphan.x + 0.001 && orphan.x - segment.right < 0.03)
        .sort((a, b) => b.right - a.right)[0];
      if (!host) continue;
      const target = blockOf.get(host)!;
      blocks.splice(blocks.indexOf(blockOf.get(orphan)!), 1);
      target.splice(target.indexOf(host) + 1, 0, orphan);
      blockOf.set(orphan, target);
    }
    return blocks;
  }

  /** Whole lines of text (all segments sharing a row), for phrases that cross column gaps. */
  rows(segments: Segment[]): TextRun[] {
    const rows = new Map<string, Segment[]>();
    for (const segment of segments) {
      const key = `${segment.page}:${segment.row}`;
      rows.set(key, [...(rows.get(key) ?? []), segment]);
    }
    return [...rows.values()].map(row => DocLayoutService.joinRuns(row.sort((a, b) => a.x - b.x).map(segment => segment.run)));
  }

  static segment(items: LayoutItem[], row = 0): Segment {
    const run = DocLayoutService.run(items);
    return {
      page: items[0].page, row, text: run.text, run,
      x: Math.min(...items.map(item => item.x)),
      y: Math.min(...items.map(item => item.y)),
      right: Math.max(...items.map(item => item.x + item.width)),
      bottom: Math.max(...items.map(item => item.y + item.height)),
    };
  }
}
