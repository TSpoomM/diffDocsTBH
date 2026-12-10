import type { FieldValue, Segment, TextRun } from "@/core/models/compare/siBlField.model";
import { DocLayoutService } from "./docLayout.service";
import type { SiGoodsSection } from "./siFieldExtractor.service";

/**
 * "Continued below" markers. When a party's text does not fit its box, the box ends with "*" and
 * the rest is printed in the goods area after the same "*". The SI marks every such box with "*"
 * and continues once ("*TAX ID:3801286363 / EMAIL:…" under DESCRIPTION); the carrier may move part
 * of it into the box and number the rest per box: "*" for the consignee, "**" for the notify party
 * (YY.156). Read either way, a box and its continuation are one value, and the continuation lines
 * are not goods. Some carriers use a short tag instead of stars: the notify box ends with "NP>" and the
 * rest follows a line starting "NP>" in the goods area (ONE, YY.186); the tag itself is not part of the value.
 */
export class ContinuationService {
  /** "NP>", "CN>": a tag of one to three capitals and ">", ending a box or starting its continuation. */
  private static readonly TAG = /^[A-Z]{1,3}>$/;

  /** The tag a text ends with ("… QINGDAO NP>" -> "NP>"), or null. */
  static trailingTag(text: string): string | null {
    const last = text.trim().split(/\s+/).at(-1) ?? "";
    return ContinuationService.TAG.test(last) ? last : null;
  }

  /** The tag a text starts with ("NP>" -> "NP>"), or null. */
  static leadingTag(text: string): string | null {
    const first = text.trim().split(/\s+/)[0] ?? "";
    return ContinuationService.TAG.test(first) ? first : null;
  }

  /** The stars ("*", "**") or tag ("NP>") a value ends with, or null. OCR may read "**" as "*%*": only the stars count. */
  static marker(text: string): string | null {
    const tag = ContinuationService.trailingTag(text);
    if (tag) return tag;
    const match = text.trim().match(/([*%]*\*)\s*$/);
    return match ? "*".repeat((match[1].match(/\*/g) ?? []).length) : null;
  }

  /**
   * The stars a continuation line starts with ("* EMAIL:…" -> "*"), or null. A line wrapped in
   * stars on both ends is a banner ("* THE BALANCE OF BILL OF LADING SEE ATTACHED LIST *",
   * "** NOT FINAL **"), not a continuation.
   */
  static leading(text: string): string | null {
    const tag = ContinuationService.leadingTag(text);
    if (tag) return tag;
    const match = text.trim().match(/^([*%]*\*)(?!\*)/);
    if (!match || ContinuationService.marker(text)) return null;
    return "*".repeat((match[1].match(/\*/g) ?? []).length);
  }

  /**
   * The SI's continuation blocks: each description line starting with stars, with the unmarked lines
   * after it ("*TAX ID:3801286363" then "EMAIL:…").
   */
  static siBlocks(sections: SiGoodsSection[]): { marker: string; lines: TextRun[] }[] {
    const blocks: { marker: string; lines: TextRun[] }[] = [];
    for (const line of sections.find(section => section.id === "description")?.lines ?? []) {
      const marker = ContinuationService.leading(line.text);
      if (marker) blocks.push({ marker, lines: [line] });
      else blocks.at(-1)?.lines.push(line);
    }
    return blocks;
  }

  /**
   * Continuation lines the SI prints outside the goods table, under REMARKS (ONE: both parties end "…**"
   * and "**Buyer's tax no. …", "**Buyer's e-mail …" follow REMARKS, one line each): every line starting with
   * stars, with the unmarked lines right under it in the same column.
   */
  static siSegmentBlocks(segments: Segment[]): { marker: string; lines: TextRun[] }[] {
    const blocks: { marker: string; lines: TextRun[] }[] = [];
    let open: { marker: string; lines: TextRun[]; last: Segment } | null = null;
    for (const segment of [...segments].sort((a, b) => a.page - b.page || a.y - b.y || a.x - b.x)) {
      const marker = ContinuationService.leading(segment.text);
      if (marker && !ContinuationService.TAG.test(marker)) {
        open = { marker, lines: [segment.run], last: segment };
        blocks.push(open);
      } else if (open && segment.page === open.last.page && Math.abs(segment.x - open.last.x) < 0.005 &&
        segment.y - open.last.bottom < 0.01 && !ContinuationService.marker(segment.text)) {
        open.lines.push(segment.run);
        open.last = segment;
      } else if (open && segment.page === open.last.page && segment.y > open.last.bottom + 0.002) {
        open = null;
      }
    }
    return blocks.map(({ marker, lines }) => ({ marker, lines }));
  }

  /**
   * The SI lines continuing a box marked `marker`: the blocks with the same stars, or the only block
   * there is (an SI marks both parties "*" and continues once for both).
   */
  static siLines(blocks: { marker: string; lines: TextRun[] }[], marker: string): TextRun[] {
    const same = blocks.filter(block => block.marker === marker);
    return (same.length ? same : blocks.length === 1 ? blocks : []).flatMap(block => block.lines);
  }

  /**
   * The BL's continuation for one box: the goods lines starting with exactly its stars; for a tag, the
   * paragraph from the line starting with it ("NP>" then "SHANDONG CHINA", "REGISTRATION NO.: …").
   */
  static blLines(blocks: Segment[][], marker: string): Segment[] {
    if (ContinuationService.TAG.test(marker)) {
      return blocks.flatMap(block => {
        const start = block.findIndex(segment => ContinuationService.leadingTag(segment.text) === marker);
        return start < 0 ? [] : block.slice(start);
      });
    }
    // Each line starting with the stars, and the unmarked lines after it in its paragraph (RCL: "*TEL: …"
    // then the two e-mail lines), up to a line with another marker.
    return blocks.flatMap(block => block.flatMap((segment, index) => {
      if (ContinuationService.leading(segment.text) !== marker) return [];
      const end = block.findIndex((other, at) => at > index && ContinuationService.leading(other.text) !== null);
      return block.slice(index, end < 0 ? block.length : end);
    }));
  }

  /**
   * A continuation printed in another box instead of the goods area: OOCL ends the notify box "SHIBEI **"
   * and goes on in the ALSO NOTIFY box ("**DISTRICT, QINGDAO…", then TEL, FAX, EMAIL lines). From the
   * line starting with exactly `marker`, the lines after it in its paragraph, up to one starting another marker
   * ("*FAX : …" continuing the shipper sits just above in the same box) or the next box's title (`headings`:
   * OOCL draft 1 prints "LOADING PIER/TERMINAL" right under the e-mail line). `own` are the box's own lines.
   */
  static boxLines(blocks: Segment[][], marker: string, own: Set<Segment>, headings: Set<Segment> = new Set()): Segment[] {
    if (ContinuationService.TAG.test(marker)) return [];
    for (const block of blocks) {
      const start = block.findIndex(segment => !own.has(segment) && ContinuationService.leading(segment.text) === marker);
      if (start < 0) continue;
      const end = block.findIndex((segment, index) => index > start &&
        (ContinuationService.leading(segment.text) !== null || headings.has(segment)));
      return block.slice(start, end < 0 ? block.length : end);
    }
    return [];
  }

  /** True for a line that continues a box rather than describing goods. */
  static isContinuation(text: string): boolean {
    return ContinuationService.leading(text) !== null;
  }

  /** The value with its continuation appended, when it ends with a marker and a continuation exists for it. */
  static extend<T extends FieldValue>(value: T, linesFor: (marker: string) => TextRun[]): T {
    const marker = ContinuationService.marker(value.run.text);
    let continuation = marker ? linesFor(marker) : [];
    if (!continuation.length) return value;
    let run = value.run;
    if (marker && ContinuationService.TAG.test(marker)) {
      // The tag only links the two parts: drop it from both.
      run = DocLayoutService.slice(run, 0, run.text.trimEnd().length - marker.length);
      continuation = continuation.map(line => {
        const start = line.text.indexOf(marker);
        return start < 0 ? line : DocLayoutService.slice(line, start + marker.length, line.text.length);
      }).filter(line => line.text.trim());
    }
    return { ...value, run: DocLayoutService.joinRuns([run, ...continuation]),
      located: [...value.located, ...continuation.flatMap(run => DocLayoutService.locateAll(run))] };
  }
}
