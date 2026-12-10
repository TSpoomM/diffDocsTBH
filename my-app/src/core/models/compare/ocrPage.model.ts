/** Coordinates relative to the displayed page, from 0 to 1 (top-left origin). */
export type PageRect = { x: number; y: number; width: number; height: number };
export type OcrWordModel = { text: string; start: number; end: number; rect: PageRect };
export type OcrLineModel = { text: string; words: OcrWordModel[]; rect: PageRect };

export type OcrPageModel = {
  page: number;
  text: string;
  confidence: number;
  lines?: OcrLineModel[];
  /** `inkWidth`: the width as drawn when the PDF reports it narrower (see InkWidth); highlights only. */
  textItems?: { text: string; x: number; y: number; width?: number; height?: number; fontName?: string; inkWidth?: number }[];
};

export type OcrProgressModel = {
  page: number;
  totalPages: number;
  status: "rendering" | "recognizing";
};
