import type { PageRect } from "./ocrPage.model";
import type { BlTextNote } from "./blTextNote.model";
import type { SiBlCheck, SiBlStatus, SiSection } from "./siBl.model";

export type PdfSide = "SI" | "BL";

export type PdfHighlight = {
  id: string;
  checkId: string;
  label: string;
  page: number;
  status: SiBlStatus;
  rect: PageRect;
};
export type PdfHighlightGroup = { id: string; page: number; rect: PageRect;
  label: string; checkIds: string[]; highlightIds: string[]; status: SiBlStatus };

export type PdfFrameProps = {
  file: File;
  title: PdfSide;
  highlights: PdfHighlight[];
  sections?: SiSection[];
  editable?: boolean;
  activeCheckId: string | null;
  activeSource: PdfSide | null;
  onHighlightSelect: (checkId: string, source: PdfSide) => void;
};

export type PdfFrameState = {
  page: number;
  totalPages: number;
  zoomPercent: number;
  loading: boolean;
  error: string;
  notes: BlTextNote[];
  adding: boolean;
  editingId: string | null;
  pageScale: number;
  exporting: boolean;
  exportError: string;
};

export type PdfNoteDrag = {
  id: string;
  pointerId: number;
  startX: number;
  startY: number;
  x: number;
  y: number;
  moved: boolean;
};

export type SiBlPdfViewerProps = { siFile: File; blFile: File; checks: SiBlCheck[]; siSections?: SiSection[];
  requestedSiHeadings?: string[]; unmatchedSiHeadings?: string[] };
export type SiBlPdfViewerState = { activeCheckId: string | null; activeSource: PdfSide | null;
  isSectionReviewOpen: boolean };
