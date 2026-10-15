import type { PdfHighlight, PdfSide } from "@/core/models/compare/pdfViewer.model";
import type { SiBlCheck } from "@/core/models/compare/siBl.model";

/** Maps comparison evidence to overlays for one PDF without changing the checks. */
export class SiBlHighlightService {
  forSide(checks: SiBlCheck[], side: PdfSide): PdfHighlight[] {
    return checks.flatMap(check => {
      const visible = side === "SI"
        ? check.status === "matched" || check.status === "missing" || check.status === "review"
        : check.status === "matched" || check.status === "conflict" || check.status === "review";
      if (!visible) return [];
      const rects = side === "SI" ? check.siRects : check.blRects;
      const page = side === "SI" ? check.siPage : check.blPage;
      if (!rects?.length || page === null) return [];
      return rects.map((rect, index) => ({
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
