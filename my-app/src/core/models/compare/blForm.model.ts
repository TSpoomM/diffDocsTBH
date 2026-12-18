import type { TaughtBox } from "./siBlField.model";

export type { BoxAnchor, TaughtBox } from "./siBlField.model";

/** A box drawn on one side of the sample (SI or BL), with its page from 1. */
export type RegionSide = TaughtBox & { page: number };

/** Differences a text rule lets pass: spacing, punctuation (. , - : / …), capitals. */
export type TextIgnore = { space?: boolean; punctuation?: boolean; case?: boolean };

/**
 * One rule on a region of the template. Rules on an SI box and a BL box: "same" (the texts match, but for
 * what `ignore` lets pass), "contains" (the BL box holds the SI text, maybe with more), "number" / "date" / "vessel"
 * (the same value, or also written the same when `sameFormat`). Rules on the BL box alone: "mustHave" /
 * "mustNotHave" (wording), "empty". "manual": the system points at the boxes and a person decides.
 */
export type RegionRule =
  | { kind: "same"; ignore: TextIgnore }
  | { kind: "contains"; ignore: TextIgnore }
  | { kind: "number"; sameFormat: boolean }
  | { kind: "date"; sameFormat: boolean }
  | { kind: "vessel" }
  | { kind: "mustHave"; words: string[] }
  | { kind: "mustNotHave"; words: string[] }
  | { kind: "empty" }
  | { kind: "manual" };

export type RegionRuleKind = RegionRule["kind"];

/**
 * A place the admin covered on the sample: its name ("Notify party", "Free time"…), its box on the SI
 * and / or the BL, and the rules checked there.
 */
export type TemplateRegion = {
  id: string; label: string; si?: RegionSide; bl?: RegionSide; rules: RegionRule[];
  /**
   * The value's other sections: where it carries on (a description of goods over two pages), or another place
   * the same heading's text is printed on the page. Read with the first box, in reading order (page, then top
   * to bottom), as one value. Only with the side's first box.
   */
  siMore?: RegionSide[]; blMore?: RegionSide[];
};

/** At most this many extra sections per side of a region. */
export const MAX_MORE_BOXES = 8;

/**
 * A carrier's template ("แม่แบบสายเรือ"), taught by an admin who covers each value on a sample SI and BL
 * and sets the rules for it. A comparison whose BL is this carrier's checks exactly the regions (plus
 * spelling, e-mails and phone codes over the whole BL); nothing else is guessed.
 */
export type TaughtBlForm = {
  carrier: string;
  /**
   * Every one of these must be on the BL for the template to apply (e.g. "HMM CO., LTD."). Empty for a
   * carrier the reader already recognises by name (ONE, Evergreen…): its name picks the template.
   */
  keywords: string[];
  /** The page the BL boxes were drawn on, from 1 (forms taught before templates). */
  page: number;
  /** Field id to its value's box on the BL: where the reader looks for that field (forms taught before templates). */
  boxes: Record<string, TaughtBox>;
  /**
   * Words of the sample SI's layout (its printed title, the letterhead). When given and an SI lacks one, the
   * SI looks different from the sample, so each SI box is shown to a person instead of trusted.
   */
  siKeywords?: string[];
  regions?: TemplateRegion[];
  /**
   * The sample SI and BL the template was taught on, when they came from the sample folder on the machine
   * (paths under it, as /api/samples serves them): changing the template opens them again at once.
   */
  sample?: TemplateSample;
};

export type TemplateSample = { si: string; bl: string };

/** Which document of a template's sample pair. */
export type SampleSide = "si" | "bl";

/** The file names of the sample SI and BL kept with a saved template (files picked by hand when it was taught). */
export type StoredSampleFiles = Record<SampleSide, string>;

export type BlFormModel = TaughtBlForm & {
  id: number;
  /**
   * The sample SI and BL the template was last taught on, kept in the database (see /api/bl-forms/sample),
   * so changing the template opens them again. Missing for templates taught before, or on sample-folder files.
   */
  storedFiles?: StoredSampleFiles;
  createdBy: string | null;
  updatedAt: string;
};

export type BlFormInput = TaughtBlForm;

/**
 * Which BL form the comparison read: a carrier the reader was built and tested for, one a person taught,
 * or neither. `template`: the comparison checked the carrier template's regions; `siDiffers` when the SI
 * did not look like the template's sample SI.
 */
export type BlCarrierModel = { name: string | null; known: boolean; taught: boolean; template?: { regions: number; siDiffers: boolean } };
