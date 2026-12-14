import type { PageRect } from "./ocrPage.model";

export type LayoutItem = { text: string; page: number; x: number; y: number; width: number; height: number; fontName?: string;
  /** The width as drawn, for highlights only (see InkWidth). */
  inkWidth?: number };
export type TextSpan = { item: LayoutItem; start: number; end: number };
/** Text joined from layout items, with each item's character range so matches can be mapped back to the PDF. */
export type TextRun = { text: string; spans: TextSpan[] };
/** Words that sit together on one line. `row` numbers the lines of a page in reading order. */
export type Segment = { page: number; row: number; text: string; run: TextRun; x: number; y: number; right: number; bottom: number };
export type Located = { page: number; rect: PageRect };

/** How a field's two values are judged equal. */
export type FieldKind = "text" | "date" | "number" | "vessel" | "count" | "choice";

export type SiBlFieldDef = {
  id: string;
  label: string;
  kind: FieldKind;
  /**
   * SI headings ("PORT OF LOADING :"); `exact` requires the whole line to be the heading.
   * `patterns` read the value from SI lines instead; when the SI has no value, `sameAs` borrows
   * another field's (place of receipt = port of loading) and `defaultValue` is the last resort.
   */
  si: { labels: string[]; exact?: boolean; patterns?: RegExp[]; sameAs?: string; defaultValue?: string };
  /** BL box headings, then patterns tried on BL lines/paragraphs when no box is found. */
  bl: { labels?: string[]; patterns?: RegExp[]; pick?: "first" | "maxNumber"; searchSiValue?: boolean };
  /** Tokens that don't count as a difference for this field, e.g. "PORT". */
  ignore?: string[];
  /** Leave the field out when the BL has no box for it (not every BL prints it). */
  optionalOnBl?: boolean;
  /** Optional on a BL in general, but when the SI states it the BL must carry it (NETT on the SI → NET WEIGHT on the BL). */
  neededWhenOnSi?: boolean;
  /** When a difference is expected sometimes and needs a person, not a red flag: the note to show. */
  differenceNeedsReview?: string;
};

/** A rectangle on a page, 0-1 from the top-left. */
export type BoxRect = { x: number; y: number; width: number; height: number };

/**
 * The printed title nearest a box when it was drawn ("NOTIFY PARTY"), and where that title was. On
 * another document of the same form the page may be printed a little higher or lower; the box moves by
 * as much as its title moved, so "similar, not identical" forms still read the right box.
 */
export type BoxAnchor = { text: string; x: number; y: number };

/** A drawn box; `page` (from 1) when it is not on the form's own page. */
export type TaughtBox = BoxRect & { page?: number; anchor?: BoxAnchor };

/**
 * Fixed box positions of one carrier's printed BL form. Scans lose the small coloured box
 * titles (stamps, OCR noise), but the form layout never moves, so for a recognised form
 * the box is found by position instead of by title.
 */
export type BlFormTemplate = { carrier: string; detect: RegExp; page: number; boxes: Record<string, TaughtBox>;
  /** Drawn by a person on this form: applies to text-layer pages too, not only scans. */
  taught?: boolean };

/** A value read from one document, plus where it was read. */
/** `heading`: where the field's own title is (SHIPPER, Port of Loading), when the value was read under one. */
export type FieldValue = { run: TextRun; page: number; located: Located[]; heading?: Located[] };
export type BlFieldValue = FieldValue & { emptyBox?: Located };
