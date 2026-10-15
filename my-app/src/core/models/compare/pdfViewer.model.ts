import type { PageRect } from "./ocrPage.model";
import type { BlTextNote } from "./blTextNote.model";
import type { SiBlCheck, SiBlStatus } from "./siBl.model";

export type PdfSide = "SI" | "BL";

export type PdfHighlight = {
  id: string;
  checkId: string;
  label: string;
  page: number;
  status: SiBlStatus;
  rect: PageRect;
};

export type PdfFrameProps = {
  file: File;
  title: PdfSide;
  highlights: PdfHighlight[];
  editable?: boolean;
  activeCheckId: string | null;
  activeSource: PdfSide | null;
  onHighlightHover: (checkId: string | null, source: PdfSide | null) => void;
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

export type SiBlPdfViewerProps = { siFile: File; blFile: File; checks: SiBlCheck[] };
export type SiBlPdfViewerState = { activeCheckId: string | null; activeSource: PdfSide | null };
