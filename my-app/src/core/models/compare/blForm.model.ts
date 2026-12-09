import type { BoxRect } from "./siBlField.model";

/**
 * A carrier's BL form taught by a person ("สอนฟอร์มสายเรือใหม่"): words that only this form prints,
 * and where each field's value sits on the page. Used when the reader would otherwise guess the
 * boxes from their titles, so a new carrier needs no code change.
 */
export type TaughtBlForm = {
  carrier: string;
  /** Every one of these must be on the BL for the form to apply (e.g. "HMM CO., LTD."). */
  keywords: string[];
  /** The page the boxes were drawn on, from 1. */
  page: number;
  /** Field id (shipper, consignee, gross, ...) to its value's box, 0-1 from the page's top-left. */
  boxes: Record<string, BoxRect>;
};

export type BlFormModel = TaughtBlForm & {
  id: number;
  createdBy: string | null;
  updatedAt: string;
};

export type BlFormInput = TaughtBlForm;

/** Which BL form the comparison read: a carrier the reader was built and tested for, one a person taught, or neither. */
export type BlCarrierModel = { name: string | null; known: boolean; taught: boolean };
