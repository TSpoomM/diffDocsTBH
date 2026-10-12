import type { DifferenceModel } from "./pageResult.model";

export type PdfNote = { text: string; x: number; y: number };
export type PdfMarkup = { id: string; difference: DifferenceModel; note?: PdfNote };
