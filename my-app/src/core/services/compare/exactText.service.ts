import type { SiBlDiffPart, SiBlStatus } from "@/core/models/compare/siBl.model";
import type { LayoutItem, Located, TextRun } from "@/core/models/compare/siBlField.model";
import { DocLayoutService } from "./docLayout.service";

/** Text as printed, with "\n" where a line ends; `map[i]` is the index in the run's text of character i (-1: added). */
type Laid = { text: string; map: number[] };

export type ExactResult = {
  status: SiBlStatus;
  parts: SiBlDiffPart[];
  /** Words only in the reference / only in the BL, for the note. */
  missing: string[];
  extra: string[];
  si: Located[];
  bl: Located[];
};

/** Where two texts differ: characters [a0, a1) of the reference stand where the BL has [b0, b1). */
type Region = { a0: number; a1: number; b0: number; b1: number; removed: string; added: string };

/** Cross-reference markers ("*", "**", "NP>") link notify party and contacts; they are not content. */
const MARKERS = /\bN\s*\/?\s*P\s*>|\*+/g;

/**
 * "Every character the same, but where a line ends doesn't matter": punctuation, spaces and
 * letters must match exactly (CO.,LTD vs CO.,LTD., 2ROAD vs 2 ROAD), while a line break may
 * stand for a space or for nothing ("MINH HUNG -⏎SIKICO" = "MINH⏎HUNG -SIKICO"), and "CO.,LTD." may
 * be written "CO., LTD.".
 */
export class ExactTextService {
  private static sameLine(a: LayoutItem, b: LayoutItem): boolean {
    return a.page === b.page && Math.abs((a.y + a.height / 2) - (b.y + b.height / 2)) < Math.min(a.height, b.height) * 0.5 && b.x > a.x;
  }

  /** Two items on one line are separate words only when there is room for a space between them. */
  private static spaced(a: LayoutItem, b: LayoutItem): boolean {
    const charWidth = a.width / Math.max(1, a.text.length);
    return b.x - (a.x + a.width) > charWidth * 0.3;
  }

  /** The run's text with line breaks marked, cross-reference markers dropped and spaces collapsed. */
  static layout(run: TextRun): Laid {
    const chars: string[] = [];
    const map: number[] = [];
    if (!run.spans.length) {
      [...run.text].forEach((char, index) => { chars.push(char); map.push(index); });
    } else {
      run.spans.forEach((span, index) => {
        const previous = run.spans[index - 1];
        if (previous) {
          const separator = !ExactTextService.sameLine(previous.item, span.item) ? "\n" :
            ExactTextService.spaced(previous.item, span.item) ? " " : "";
          if (separator) { chars.push(separator); map.push(Math.max(0, span.start - 1)); }
        }
        for (let at = span.start; at < span.end; at++) { chars.push(run.text[at]); map.push(at); }
      });
    }
    const raw = chars.join("");
    const keep = new Array<boolean>(raw.length).fill(true);
    for (const match of raw.matchAll(MARKERS)) for (let at = match.index!; at < match.index! + match[0].length; at++) keep[at] = false;
    // Collapse each run of whitespace to one character: a line break if it holds one, else a space.
    let text = "";
    const kept: number[] = [];
    for (let at = 0; at < raw.length; at++) {
      if (!keep[at]) continue;
      const char = raw[at] === "\t" ? " " : raw[at];
      const last = text[text.length - 1];
      if (/\s/.test(char) && (last === undefined || /\s/.test(last))) {
        if (char === "\n" && last === " ") text = `${text.slice(0, -1)}\n`;
        continue;
      }
      text += char;
      kept.push(map[at]);
    }
    while (/\s$/.test(text)) { text = text.slice(0, -1); kept.pop(); }
    return { text, map: kept };
  }

  /**
   * Character alignment where a line break on either side may match a space, another line
   * break, or nothing, and every other character must be equal. Returns each place the texts
   * differ, as the characters [a0, a1) of `a` that stand where `b` has [b0, b1).
   */
  private static align(a: string, b: string): Region[] {
    const n = a.length;
    const m = b.length;
    const width = m + 1;
    const cost = new Int32Array((n + 1) * width);
    const at = (i: number, j: number) => i * width + j;
    const isWs = (char: string) => char === " " || char === "\n";
    const free = (x: string, y: string) => x === y || (isWs(x) && isWs(y) && (x === "\n" || y === "\n"));
    for (let i = n; i >= 0; i--) {
      for (let j = m; j >= 0; j--) {
        if (i === n && j === m) continue;
        let best = Number.MAX_SAFE_INTEGER;
        if (i < n && j < m && free(a[i], b[j])) best = cost[at(i + 1, j + 1)];
        if (i < n) best = Math.min(best, cost[at(i + 1, j)] + (a[i] === "\n" ? 0 : 1));
        if (j < m) best = Math.min(best, cost[at(i, j + 1)] + (b[j] === "\n" ? 0 : 1));
        cost[at(i, j)] = best;
      }
    }
    const regions: Region[] = [];
    let open: Region | null = null;
    const mark = (i: number, j: number, side: "a" | "b") => {
      open ??= { a0: i, a1: i, b0: j, b1: j, removed: "", added: "" };
      if (side === "a") { open.a1 = i + 1; open.b1 = j; open.removed += a[i]; } else { open.b1 = j + 1; open.a1 = i; open.added += b[j]; }
    };
    const close = () => { if (open) regions.push(open); open = null; };
    let i = 0;
    let j = 0;
    while (i < n || j < m) {
      const here = cost[at(i, j)];
      if (i < n && j < m && free(a[i], b[j]) && cost[at(i + 1, j + 1)] === here) { close(); i++; j++; continue; }
      if (i < n && cost[at(i + 1, j)] + (a[i] === "\n" ? 0 : 1) === here) {
        if (a[i] === "\n") close(); else mark(i, j, "a");
        i++;
        continue;
      }
      if (b[j] === "\n") close(); else mark(i, j, "b");
      j++;
    }
    close();
    return regions;
  }

  /** [start, end) grown to whole printed words, so "2ROAD," / "2 ROAD," shows as words, not as a space. */
  private static grow(text: string, start: number, end: number): [number, number] {
    while (start > 0 && !/\s/.test(text[start - 1])) start--;
    while (end < text.length && !/\s/.test(text[end])) end++;
    return [start, end];
  }

  private static locate(run: TextRun, laid: Laid, [start, end]: [number, number]): Located[] {
    const indexes = laid.map.slice(start, end);
    if (!indexes.length || !run.spans.length) return [];
    return DocLayoutService.locate(run, Math.min(...indexes), Math.max(...indexes) + 1);
  }

  /** Characters only in the BL that make a new word or figure need a look; added punctuation, letters or spacing are a change. */
  private static addsContent(text: string): boolean {
    return /[A-Z0-9]{2,}/i.test(text);
  }

  /**
   * Differences the reviewers accept: a space after the comma of "CO.,LTD." ("CO., LTD." is the same
   * company suffix). Only the space: "CO.,LTD" without its last dot is still a difference.
   */
  private static accepted(a: string, region: Region): boolean {
    return !(region.removed + region.added).trim() && /\bCO\.,\s*$/i.test(a.slice(0, region.a0)) && /^\s*LTD\b/i.test(a.slice(region.a1));
  }

  private static differences(a: string, b: string): Region[] {
    return ExactTextService.align(a, b).filter(region => !ExactTextService.accepted(a, region));
  }

  static equal(si: TextRun, bl: TextRun): boolean {
    return !ExactTextService.differences(ExactTextService.layout(si).text, ExactTextService.layout(bl).text).length;
  }

  static compare(si: TextRun, bl: TextRun): ExactResult {
    const a = ExactTextService.layout(si);
    const b = ExactTextService.layout(bl);
    const regions = ExactTextService.differences(a.text, b.text);
    if (!regions.length) return { status: "matched", parts: [], missing: [], extra: [], si: [], bl: [] };
    // Each difference widened to whole words on both sides; neighbours that then touch become one.
    const grown: { a: [number, number]; b: [number, number]; region: Region }[] = [];
    // A side with nothing changed shows the word around the change only when the change is glued to a
    // word ("CO.,LTD." -> "CO.,LTD"), not when the other side gained or lost whole words (a new TAX ID line).
    const glued = (text: string, start: number, end: number) =>
      (start > 0 && !/\s/.test(text[start - 1])) || (end < text.length && !/\s/.test(text[end]));
    const side = (text: string, start: number, end: number, otherText: string, otherStart: number, otherEnd: number): [number, number] =>
      start < end || glued(otherText, otherStart, otherEnd) ? ExactTextService.grow(text, start, end) : [start, start];
    for (const region of regions) {
      const next = { a: side(a.text, region.a0, region.a1, b.text, region.b0, region.b1),
        b: side(b.text, region.b0, region.b1, a.text, region.a0, region.a1), region };
      const last = grown[grown.length - 1];
      if (last && (next.a[0] <= last.a[1] || next.b[0] <= last.b[1])) {
        last.a[1] = Math.max(last.a[1], next.a[1]);
        last.b[1] = Math.max(last.b[1], next.b[1]);
        last.region = { ...last.region, removed: last.region.removed + region.removed, added: last.region.added + region.added };
      } else {
        grown.push(next);
      }
    }
    const clean = (text: string) => text.replace(/\n/g, " ").trim();
    const parts: SiBlDiffPart[] = [];
    const missing: string[] = [];
    const extra: string[] = [];
    let last = 0;
    let status: SiBlStatus = "review";
    for (const entry of grown) {
      if (entry.a[0] > last) parts.push({ kind: "same", text: clean(a.text.slice(last, entry.a[0])) });
      const removed = clean(a.text.slice(...entry.a));
      const added = clean(b.text.slice(...entry.b));
      if (removed) { parts.push({ kind: "missing", text: removed }); missing.push(removed); }
      if (added) { parts.push({ kind: "extra", text: added }); extra.push(added); }
      // Anything of the reference changed or lost is wrong; text only added to the BL is wrong
      // unless it is new content (a TAX ID line), which a person judges.
      if (entry.region.removed.trim() || !ExactTextService.addsContent(entry.region.added)) status = "conflict";
      last = Math.max(last, entry.a[1]);
    }
    if (last < a.text.length) parts.push({ kind: "same", text: clean(a.text.slice(last)) });
    return { status, parts: parts.filter(part => part.text), missing, extra,
      si: grown.flatMap(entry => entry.a[1] > entry.a[0] ? ExactTextService.locate(si, a, entry.a) : []),
      bl: grown.flatMap(entry => entry.b[1] > entry.b[0] ? ExactTextService.locate(bl, b, entry.b) : []) };
  }
}
