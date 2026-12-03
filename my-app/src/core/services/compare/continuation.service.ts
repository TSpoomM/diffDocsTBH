import type { FieldValue, Segment, TextRun } from "@/core/models/compare/siBlField.model";
import { DocLayoutService } from "./docLayout.service";
import type { SiGoodsSection } from "./siFieldExtractor.service";

/**
 * "Continued below" markers. When a party's text does not fit its box, the box ends with "*" and
 * the rest is printed in the goods area after the same "*". The SI marks every such box with "*"
 * and continues once ("*TAX ID:3801286363 / EMAIL:…" under DESCRIPTION); the carrier may move part
 * of it into the box and number the rest per box: "*" for the consignee, "**" for the notify party
 * (YY.156). Read either way, a box and its continuation are one value, and the continuation lines
 * are not goods.
 */
export class ContinuationService {
  /** The stars a value ends with ("*", "**"), or null. OCR may read "**" as "*%*": only the stars count. */
  static marker(text: string): string | null {
    const match = text.trim().match(/([*%]*\*)\s*$/);
    return match ? "*".repeat((match[1].match(/\*/g) ?? []).length) : null;
  }

  /**
   * The stars a continuation line starts with ("* EMAIL:…" -> "*"), or null. A line wrapped in
   * stars on both ends is a banner ("* THE BALANCE OF BILL OF LADING SEE ATTACHED LIST *",
   * "** NOT FINAL **"), not a continuation.
   */
  static leading(text: string): string | null {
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
   * The SI lines continuing a box marked `marker`: the blocks with the same stars, or the only block
   * there is (an SI marks both parties "*" and continues once for both).
   */
  static siLines(blocks: { marker: string; lines: TextRun[] }[], marker: string): TextRun[] {
    const same = blocks.filter(block => block.marker === marker);
    return (same.length ? same : blocks.length === 1 ? blocks : []).flatMap(block => block.lines);
  }

  /** The BL's continuation for one box: the goods lines starting with exactly its stars. */
  static blLines(blocks: Segment[][], marker: string): Segment[] {
    return blocks.flat().filter(segment => ContinuationService.leading(segment.text) === marker);
  }

  /** True for a line that continues a box rather than describing goods. */
  static isContinuation(text: string): boolean {
    return ContinuationService.leading(text) !== null;
  }

  /** The value with its continuation appended, when it ends with a marker and a continuation exists for it. */
  static extend<T extends FieldValue>(value: T, linesFor: (marker: string) => TextRun[]): T {
    const marker = ContinuationService.marker(value.run.text);
    const continuation = marker ? linesFor(marker) : [];
    if (!continuation.length) return value;
    return { ...value, run: DocLayoutService.joinRuns([value.run, ...continuation]),
      located: [...value.located, ...continuation.flatMap(run => DocLayoutService.locateAll(run))] };
  }
}
