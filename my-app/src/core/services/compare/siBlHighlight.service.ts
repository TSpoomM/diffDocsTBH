import type { PdfHighlight, PdfHighlightGroup, PdfSide } from "@/core/models/compare/pdfViewer.model";
import type { PageRect } from "@/core/models/compare/ocrPage.model";
import type { SiBlCheck, SiBlStatus, SiSection } from "@/core/models/compare/siBl.model";

/** Maps comparison evidence to overlays for one PDF without changing the checks. */
export class SiBlHighlightService {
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

  private static mergeAdjacent(rects: PageRect[]): PageRect[] {
    const merged: PageRect[] = [];
    for (const rect of rects) {
      let current = rect;
      for (let index = 0; index < merged.length;) {
        if (this.adjacent(current, merged[index])) {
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

  forSide(checks: SiBlCheck[], side: PdfSide): PdfHighlight[] {
    return checks.flatMap(check => {
      const visible = side === "SI"
        ? check.status === "matched" || check.status === "missing" || check.status === "review"
        : check.status === "matched" || check.status === "conflict" || check.status === "review";
      if (!visible) return [];
      const rects = side === "SI" ? check.siRects : check.blRects;
      const page = side === "SI" ? check.siPage : check.blPage;
      if (!rects?.length || page === null) return [];
      return SiBlHighlightService.mergeAdjacent(rects).map((rect, index) => ({
        id: `${check.id}-${side.toLowerCase()}-${index}`,
        checkId: check.id,
        label: check.label,
        page,
        status: check.status,
        rect,
      }));
    });
  }
}
