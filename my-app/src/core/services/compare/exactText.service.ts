import type { SiBlChange, SiBlChangeKind, SiBlDiffPart, SiBlStatus } from "@/core/models/compare/siBl.model";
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
  /** Each difference as SI / BL text side by side. */
  changes: SiBlChange[];
  si: Located[];
  bl: Located[];
};

/**
 * Differences a ticked rule lets pass: "ignoreCase" takes "To Order" as "TO ORDER"; "ignorePunctuationSpace"
 * takes "BANGKOK -10110,THAILAND" as "BANGKOK- 10110, THAILAND" (spaces beside - , : / only, not between words).
 */
export type ExactOptions = { ignoreCase?: boolean; ignorePunctuationSpace?: boolean };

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

  /** Two items on one line are separate words only when there is room for a space between them (text layer). */
  private static spaced(a: LayoutItem, b: LayoutItem): boolean {
    // OCR gives one item per word, so two items are two words; their boxes may overlap ("UTHIT" read
    // wider than its ink and "2" over it on a scan), which must not glue them into "UTHIT2".
    if (!a.fontName && !b.fontName) return true;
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
    // A line that is one stray mark ("TO ORDER" then "." under it, RCL YY.218) is a speck of the form, not text.
    for (const match of raw.matchAll(/(?<=^|\n)[ \t]*[.,'`·_-][ \t]*(?=\n|$)/g)) {
      for (let at = match.index!; at < match.index! + match[0].length; at++) keep[at] = false;
    }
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
   * company suffix). Only the space: "CO.,LTD" without its last dot is still a difference. With
   * `ignorePunctuationSpace`, any space added or dropped right beside - , : or / too.
   */
  /** What kind of difference one SI / BL pair is, judged on the texts alone. */
  static kindOf(si: string, bl: string): SiBlChangeKind {
    if (!bl) return "missing";
    if (!si) return "added";
    if (si.replace(/\s+/g, "") === bl.replace(/\s+/g, "")) return "space";
    if (si.replace(/\s+/g, "").toUpperCase() === bl.replace(/\s+/g, "").toUpperCase()) return "case";
    const letters = (text: string) => text.replace(/[^\p{L}\p{N}]/gu, "").toUpperCase();
    return letters(si) && letters(si) === letters(bl) ? "punctuation" : "text";
  }

  private static accepted(a: string, region: Region, options: ExactOptions = {}): boolean {
    if ((region.removed + region.added).trim()) return false;
    if (/\bCO\.,\s*$/i.test(a.slice(0, region.a0)) && /^\s*LTD\b/i.test(a.slice(region.a1))) return true;
    const beside = /[-,:/]/;
    return Boolean(options.ignorePunctuationSpace) && (beside.test(a[region.a0 - 1] ?? "") || beside.test(a[region.a1] ?? ""));
  }

  /**
   * Word-first alignment: words equal on both sides anchor the texts (longest common sequence of
   * words), so a changed word never borrows letters from its neighbours. Between two anchors, when the
   * letters and digits agree and only spacing or punctuation differ ("2ROAD" / "2 ROAD", "-⏎SIKICO" /
   * "-SIKICO"), characters are aligned to find the exact change; otherwise the words between the anchors
   * are one difference, shown whole.
   */
  private static alignWords(a: string, b: string, loose = false): Region[] {
    // "CO., LTD." is one word, as "CO.,LTD." is, so the two pair up (and the space between is accepted).
    const words = (text: string) => [...text.matchAll(/\bCO\.,\s+LTD\S*|\S+/gi)]
      .map(match => ({ text: match[0], start: match.index!, end: match.index! + match[0].length }));
    const alnum = (text: string) => text.replace(/[^\p{L}\p{N}]/gu, "");
    // Loose (inside a stretch of changed words): words also pair up when their letters and digits are the
    // same ("HANGZHOU," / "HANGZHOU", "CO.,LTD." / "CO., LTD."), so only their punctuation is marked and the
    // words around stay unmarked. Not at first: "-⏎SIKICO" must stay with its "-", as "-SIKICO".
    const same = (x: string, y: string) => x === y || (loose && alnum(x) !== "" && alnum(x) === alnum(y));
    const wa = words(a);
    const wb = words(b);
    const n = wa.length;
    const m = wb.length;
    const lcs = new Int32Array((n + 1) * (m + 1));
    const at = (i: number, j: number) => i * (m + 1) + j;
    for (let i = n - 1; i >= 0; i--) {
      for (let j = m - 1; j >= 0; j--) {
        lcs[at(i, j)] = same(wa[i].text, wb[j].text) ? lcs[at(i + 1, j + 1)] + 1 : Math.max(lcs[at(i + 1, j)], lcs[at(i, j + 1)]);
      }
    }
    const anchors: [number, number][] = [];
    for (let i = 0, j = 0; i < n && j < m;) {
      if (same(wa[i].text, wb[j].text) && lcs[at(i, j)] === lcs[at(i + 1, j + 1)] + 1) { anchors.push([i, j]); i++; j++; } else if (lcs[at(i + 1, j)] >= lcs[at(i, j + 1)]) i++; else j++;
    }
    const regions: Region[] = [];
    // A pair written differently: its characters aligned, for the exact change ("HANGZHOU," / "HANGZHOU").
    for (const [pi, pj] of anchors) {
      if (wa[pi].text === wb[pj].text) continue;
      for (const region of ExactTextService.align(wa[pi].text, wb[pj].text)) {
        regions.push({ ...region, a0: region.a0 + wa[pi].start, a1: region.a1 + wa[pi].start, b0: region.b0 + wb[pj].start, b1: region.b1 + wb[pj].start });
      }
    }
    anchors.push([n, m]);
    let i = 0;
    let j = 0;
    for (const [ni, nj] of anchors) {
      if (ni > i || nj > j) {
        // The gap's text: from the end of the previous anchor to the start of the next one.
        const a0 = i ? wa[i - 1].end : 0;
        const a1 = ni < n ? wa[ni].start : a.length;
        const b0 = j ? wb[j - 1].end : 0;
        const b1 = nj < m ? wb[nj].start : b.length;
        const gapA = a.slice(a0, a1);
        const gapB = b.slice(b0, b1);
        // Character detail is kept too when one side only gained text ("…@EXAMPLE-MAIL" -> "…@EXAMPLE-MAIL.COM"):
        // nothing of the reference was changed, so it stays an addition for a person to judge.
        const detail = alnum(gapA) === alnum(gapB) ? ExactTextService.align(gapA, gapB) : (() => {
          const found = ExactTextService.align(gapA, gapB);
          return found.every(region => !region.removed.trim()) ? found : null;
        })();
        const inner = detail ?? (loose ? null : ExactTextService.alignWords(gapA, gapB, true));
        if (inner) {
          for (const region of inner) {
            regions.push({ ...region, a0: region.a0 + a0, a1: region.a1 + a0, b0: region.b0 + b0, b1: region.b1 + b0 });
          }
        } else {
          // Only the words of the gap, not the spaces around them; a side with no words marks where the other's stand.
          const wordsA = wa.slice(i, ni);
          const wordsB = wb.slice(j, nj);
          const [ra0, ra1] = wordsA.length ? [wordsA[0].start, wordsA[wordsA.length - 1].end] : [a1, a1];
          const [rb0, rb1] = wordsB.length ? [wordsB[0].start, wordsB[wordsB.length - 1].end] : [b1, b1];
          regions.push({ a0: ra0, a1: ra1, b0: rb0, b1: rb1, removed: a.slice(ra0, ra1), added: b.slice(rb0, rb1) });
        }
      }
      i = ni + 1;
      j = nj + 1;
    }
    return regions.sort((x, y) => x.a0 - y.a0 || x.b0 - y.b0);
  }

  /**
   * The text as compared, one character per character so positions still match the printed text: curly
   * quotes as straight ones (a word processor's "Buyer’s" is the BL's "BUYER'S"), and, when case is
   * ignored, each letter in capitals.
   */
  private static fold(text: string, options: ExactOptions): string {
    return [...text].map(char => {
      if (char === "‘" || char === "’") return "'";
      if (char === "“" || char === "”") return "\"";
      const upper = options.ignoreCase ? char.toUpperCase() : char;
      return upper.length === char.length ? upper : char;
    }).join("");
  }

  private static differences(a: string, b: string, options: ExactOptions): Region[] {
    return ExactTextService.alignWords(ExactTextService.fold(a, options), ExactTextService.fold(b, options))
      .filter(region => !ExactTextService.accepted(a, region, options));
  }

  static equal(si: TextRun, bl: TextRun, options: ExactOptions = {}): boolean {
    return !ExactTextService.differences(ExactTextService.layout(si).text, ExactTextService.layout(bl).text, options).length;
  }

  static compare(si: TextRun, bl: TextRun, options: ExactOptions = {}): ExactResult {
    const a = ExactTextService.layout(si);
    const b = ExactTextService.layout(bl);
    // Accepted differences are kept while widening, so both sides cover the same words: "CO.,LTD." against
    // "CO., LTD" must show the BL's "CO., LTD", not its "LTD" alone. Entries that are only accepted are dropped.
    // Compared folded when case is ignored; what is shown comes from the texts as printed.
    const regions = ExactTextService.alignWords(ExactTextService.fold(a.text, options), ExactTextService.fold(b.text, options));
    if (regions.every(region => ExactTextService.accepted(a.text, region, options))) return { status: "matched", parts: [], missing: [], extra: [], changes: [], si: [], bl: [] };
    // Each difference widened to whole words on both sides; neighbours that then touch become one.
    const grown: { a: [number, number]; b: [number, number]; region: Region; real: boolean }[] = [];
    // A side with nothing changed shows the word around the change only when the change is glued to a
    // word ("CO.,LTD." -> "CO.,LTD"), not when the other side gained or lost whole words (a new TAX ID line).
    const glued = (text: string, start: number, end: number) =>
      (start > 0 && !/\s/.test(text[start - 1])) || (end < text.length && !/\s/.test(text[end]));
    const side = (text: string, start: number, end: number, otherText: string, otherStart: number, otherEnd: number): [number, number] => {
      if (start < end) return ExactTextService.grow(text, start, end);
      if (!glued(otherText, otherStart, otherEnd)) return [start, start];
      // Text added onto the end of a word ("…@EXAMPLE-MAIL" + ".COM") may be placed after this side's line break:
      // the word it was added to is the one before the break, not the first word of the next line.
      if (otherStart > 0 && !/\s/.test(otherText[otherStart - 1])) while (start > 0 && /\s/.test(text[start - 1])) start--;
      return ExactTextService.grow(text, start, start);
    };
    for (const region of regions) {
      const next = { a: side(a.text, region.a0, region.a1, b.text, region.b0, region.b1),
        b: side(b.text, region.b0, region.b1, a.text, region.a0, region.a1), region,
        real: !ExactTextService.accepted(a.text, region, options) };
      const last = grown[grown.length - 1];
      if (last && (next.a[0] <= last.a[1] || next.b[0] <= last.b[1])) {
        last.a = [Math.min(last.a[0], next.a[0]), Math.max(last.a[1], next.a[1])];
        last.b = [Math.min(last.b[0], next.b[0]), Math.max(last.b[1], next.b[1])];
        if (next.real) last.region = last.real ? { ...last.region, removed: last.region.removed + region.removed,
          added: last.region.added + region.added } : region;
        last.real ||= next.real;
      } else {
        grown.push(next);
      }
    }
    const shown = grown.filter(entry => entry.real);
    const clean = (text: string) => text.replace(/\n/g, " ").trim();
    const parts: SiBlDiffPart[] = [];
    const missing: string[] = [];
    const extra: string[] = [];
    const changes: SiBlChange[] = [];
    let last = 0;
    let status: SiBlStatus = "review";
    for (const entry of shown) {
      if (entry.a[0] > last) parts.push({ kind: "same", text: clean(a.text.slice(last, entry.a[0])) });
      const removed = clean(a.text.slice(...entry.a));
      const added = clean(b.text.slice(...entry.b));
      if (removed) { parts.push({ kind: "missing", text: removed }); missing.push(removed); }
      if (added) { parts.push({ kind: "extra", text: added }); extra.push(added); }
      if (removed || added) changes.push({ si: removed, bl: added, kind: ExactTextService.kindOf(removed, added) });
      // Anything of the reference changed or lost is wrong; text only added to the BL is wrong
      // unless it is new content (a TAX ID line), which a person judges.
      if (entry.region.removed.trim() || !ExactTextService.addsContent(entry.region.added)) status = "conflict";
      last = Math.max(last, entry.a[1]);
    }
    if (last < a.text.length) parts.push({ kind: "same", text: clean(a.text.slice(last)) });
    return { status, parts: parts.filter(part => part.text), missing, extra, changes,
      si: shown.flatMap(entry => entry.a[1] > entry.a[0] ? ExactTextService.locate(si, a, entry.a) : []),
      bl: shown.flatMap(entry => entry.b[1] > entry.b[0] ? ExactTextService.locate(bl, b, entry.b) : []) };
  }
}
