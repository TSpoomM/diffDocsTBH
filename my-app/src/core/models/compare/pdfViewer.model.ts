import type { PageRect } from "./ocrPage.model";
import type { BlTextNote } from "./blTextNote.model";
import type { SiBlStatus } from "./siBl.model";

export type PdfSide = "SI" | "BL";

export type PdfHighlight = {
  id: string;
  checkId: string;
  label: string;
  page: number;
  status: SiBlStatus;
  rect: PageRect;
  /**
   * "heading": the field's title; "field": the whole value compared; absent: what to look at
   * (the differing words, or the value itself when nothing narrower was found).
   */
  kind?: "field" | "heading";
  /** The check's own colour, the same on both documents, so a heading and its value can be paired across them. */
  color: string;
  /** Found but not chosen (an SI heading left unticked): drawn faint and dashed. */
  muted?: boolean;
};
export type PdfHighlightGroup = { id: string; page: number; rect: PageRect;
  label: string; checkIds: string[]; highlightIds: string[]; status: SiBlStatus };

export type PdfFrameProps = {
  file: File;
  title: PdfSide;
  /** What the document is, when that isn't its side (a confirmed BL on the SI side reads "BL ต้นฉบับ"). */
  badge?: string;
  highlights: PdfHighlight[];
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
  /** Screen pixels per PDF point of each page as drawn (notes are sized by it). */
  pageScales: number[];
  exporting: boolean;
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
