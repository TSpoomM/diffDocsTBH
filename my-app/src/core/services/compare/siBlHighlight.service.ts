import type { PdfHighlight, PdfHighlightGroup, PdfSide } from "@/core/models/compare/pdfViewer.model";
import type { PageRect } from "@/core/models/compare/ocrPage.model";
import type { SiBlCheck, SiBlStatus, SiSection } from "@/core/models/compare/siBl.model";

/** Maps comparison evidence to overlays for one PDF without changing the checks. */
export class SiBlHighlightService {
  /**
   * One colour per check, the same on SI and BL. Red, amber and green are left out: those mean
   * "wrong", "missing" and "matched" in the badges and the list.
   */
  static readonly PALETTE = ["#2563eb", "#9333ea", "#0d9488", "#db2777", "#0891b2", "#4f46e5", "#c026d3", "#65a30d",
    "#7c3aed", "#0284c7", "#a16207", "#be185d", "#0f766e", "#6d28d9", "#475569", "#1d4ed8"];

  /** The colour of the check at `index` in the result. */
  static colorOf(index: number): string {
    return SiBlHighlightService.PALETTE[index % SiBlHighlightService.PALETTE.length];
  }

  private static gap(aStart: number, aEnd: number, bStart: number, bEnd: number): number {
    return Math.max(0, aStart - bEnd, bStart - aEnd);
  }

  private static overlaps(aStart: number, aEnd: number, bStart: number, bEnd: number): number {
    return Math.max(0, Math.min(aEnd, bEnd) - Math.max(aStart, bStart));
  }

  private static adjacent(a: PageRect, b: PageRect): boolean {
    const horizontalGap = this.gap(a.x, a.x + a.width, b.x, b.x + b.width);
    const verticalGap = this.gap(a.y, a.y + a.height, b.y, b.y + b.height);
    const sameLine = this.overlaps(a.y, a.y + a.height, b.y, b.y + b.height) >=
      Math.min(a.height, b.height) / 2;
    const stackedLines = this.overlaps(a.x, a.x + a.width, b.x, b.x + b.width) >=
      Math.min(a.width, b.width) / 4;
    return (sameLine && horizontalGap <= 0.012) || (stackedLines && verticalGap <= 0.008);
  }

  private static union(a: PageRect, b: PageRect): PageRect {
    const x = Math.min(a.x, b.x);
    const y = Math.min(a.y, b.y);
    return { x, y, width: Math.max(a.x + a.width, b.x + b.width) - x,
      height: Math.max(a.y + a.height, b.y + b.height) - y };
  }

  /**
   * Neighbouring word boxes as one box per line or paragraph. With `tight` (the words to look at), boxes join
   * on their own line only, as a highlighter marks text: "ADD: 9 / F, EAST" at the end of one line and
   * "SHUANGGUAN MANSION" at the start of the next stay two marks, or one box would cover the unchanged words
   * between them (and, joined down a column of lines, any unchanged word under its width).
   */
  static mergeAdjacent(rects: PageRect[], tight = false): PageRect[] {
    const merged: PageRect[] = [];
    const joins = (a: PageRect, b: PageRect) => this.adjacent(a, b) && (!tight ||
      this.overlaps(a.y, a.y + a.height, b.y, b.y + b.height) >= Math.min(a.height, b.height) / 2);
    for (const rect of rects) {
      let current = rect;
      for (let index = 0; index < merged.length;) {
        if (joins(current, merged[index])) {
          current = this.union(current, merged[index]);
          merged.splice(index, 1);
          index = 0;
        } else {
          index++;
        }
      }
      merged.push(current);
    }
    return merged;
  }

  sectionGroups(highlights: PdfHighlight[], sections: SiSection[]): PdfHighlightGroup[] {
    const priority: Record<SiBlStatus, number> = { matched: 0, review: 1, missing: 2, conflict: 3 };
    return sections.flatMap(section => {
      const members = highlights.filter(highlight => highlight.page === section.page &&
        highlight.rect.width < 0.9 && highlight.rect.height < 0.9 &&
        highlight.rect.x >= section.left && highlight.rect.x < section.right &&
        highlight.rect.y > section.y && highlight.rect.y < section.bottom);
      if (!members.length) return [];
      const rect = members.reduce<PageRect>((bounds, member) => SiBlHighlightService.union(bounds, member.rect),
        { x: section.x, y: section.y, width: 0, height: 0 });
      const status = members.reduce<SiBlStatus>((worst, member) =>
        priority[member.status] > priority[worst] ? member.status : worst, "matched");
      return [{ id: section.id, page: section.page, rect, label: section.label,
        checkIds: [...new Set(members.map(member => member.checkId))],
        highlightIds: members.map(member => member.id), status }];
    });
  }

  /**
   * Draws the evidence each check carries for this side. The comparer decides what that is
   * (e.g. for a conflict, the SI words absent from the BL and the BL words absent from the SI).
   */
  forSide(checks: SiBlCheck[], side: PdfSide): PdfHighlight[] {
    return checks.flatMap((check, checkIndex) => {
      const fallbackPage = side === "SI" ? check.siPage : check.blPage;
      const color = SiBlHighlightService.colorOf(checkIndex);
      const draw = (rects: PageRect[] | undefined, rectPages: number[] | undefined, kind?: "field" | "heading"): PdfHighlight[] => {
        if (!rects?.length) return [];
        const byPage = new Map<number, PageRect[]>();
        rects.forEach((rect, index) => {
          const page = rectPages?.[index] ?? fallbackPage;
          if (page !== null) byPage.set(page, [...(byPage.get(page) ?? []), rect]);
        });
        let index = 0;
        const prefix = `${check.id}-${side.toLowerCase()}${kind ? `-${kind}` : ""}`;
        return [...byPage].flatMap(([page, pageRects]) => SiBlHighlightService.mergeAdjacent(pageRects, !kind).map(rect => ({
          id: `${prefix}-${index++}`, checkId: check.id, label: side === "SI" && check.siLabel ? check.siLabel : check.label, page, status: check.status, rect, color,
          ...(kind ? { kind } : {}),
        })));
      };
      // The heading, the whole value (outline), then the words to look at inside it.
      return side === "SI" ?
        [...draw(check.siHeadingRects, check.siHeadingRectPages, "heading"),
          ...draw(check.siFieldRects, check.siFieldRectPages, "field"), ...draw(check.siRects, check.siRectPages)] :
        [...draw(check.blHeadingRects, check.blHeadingRectPages, "heading"),
          ...draw(check.blFieldRects, check.blFieldRectPages, "field"), ...draw(check.blRects, check.blRectPages)];
    });
  }
}
