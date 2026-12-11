import type { BlCarrierModel } from "./blForm.model";
import type { PageRect } from "./ocrPage.model";

export type SiBlStatus = "matched" | "conflict" | "missing" | "review";

export type SiBlStatusCounts = Record<SiBlStatus, number>;
export type SiSection = { id: string; label: string; page: number; x: number; y: number;
  left: number; right: number; bottom: number; contentLines: string[]; expectedLabel?: string };

/** One run of words in a word-level diff: in both, only in SI ("missing"), or only in BL ("extra"). */
export type SiBlDiffPart = { text: string; kind: "same" | "missing" | "extra" };

/**
 * One place where the two texts differ, in the words a reviewer uses: what the SI has there, what the
 * BL has, and what kind of difference it is ("space": only spacing, "case": only capitals, "punctuation":
 * only . , - : and the like, "text": letters or figures differ, "missing" / "added": only one side has it).
 */
export type SiBlChangeKind = "text" | "missing" | "added" | "punctuation" | "space" | "case";
export type SiBlChange = { si: string; bl: string; kind: SiBlChangeKind };

export type SiBlCheck = {
  id: string;
  label: string;
  expected: string;
  actual: string;
  status: SiBlStatus;
  siPage: number;
  blPage: number | null;
  siRects?: PageRect[];
  blRects?: PageRect[];
  /** Page of each rect when evidence spans pages; defaults to siPage / blPage. */
  siRectPages?: number[];
  blRectPages?: number[];
  /**
   * The whole value on each side (e.g. the full consignee box) when siRects / blRects mark only
   * the differing words inside it, so the viewer can show what was compared as well as what differs.
   */
  siFieldRects?: PageRect[];
  blFieldRects?: PageRect[];
  siFieldRectPages?: number[];
  blFieldRectPages?: number[];
  /** Where each document's heading for this value is (SHIPPER on the SI, "(2) Shipper / Exporter" on the BL). */
  siHeadingRects?: PageRect[];
  blHeadingRects?: PageRect[];
  siHeadingRectPages?: number[];
  blHeadingRectPages?: number[];
  diff?: SiBlDiffPart[];
  /** The differences one by one, for checks that compare text character by character. */
  changes?: SiBlChange[];
  note?: string;
  /**
   * Set when `expected` is not text quoted from the SI but what a rule asks the BL for (a customer's
   * required wording, the shipped-on-board line built from the SI's vessel and port): where it came from.
   */
  expectedFrom?: string;
  /**
   * The label of the SI side's highlights when they mark where `expected` came from rather than the check's
   * own text (the SI has no shipped-on-board line: its vessel / port of loading are marked).
   */
  siLabel?: string;
  /** The customer has a person decide this check ("ตรวจด้วยคน"); `reviewed` is that person's tick on the results page. */
  manual?: boolean;
  reviewed?: boolean;
  /**
   * The reviewer's decision when going through the flagged checks one by one: "ok" the BL may stay so
   * (the SI was wrong, or the difference is accepted), "fix" the carrier must change it. `instruction` is
   * the line of the correction request, when the reviewer rewrote the suggested one.
   */
  verdict?: "ok" | "fix";
  instruction?: string;
};

/** A heading the reader found in a document, the text it read under it, and the field it stands for (null = not compared). */
export type DetectedHeading = { page: number; title: string; value: string; fieldId: string | null };

export type SiBlResult = {
  /** Every heading each document was split into, for checking the reader (debug list on the results page). */
  headings?: { reference: DetectedHeading[]; bl: DetectedHeading[] };
  checks: SiBlCheck[];
  /** The extra rules ticked for this comparison, in words (empty: only the checks that always run). */
  rules?: string[];
  /** What the left-hand document turned out to be: an SI, or a BL (e.g. a confirmed BL checked against a new draft). */
  referenceKind?: "SI" | "BL";
  /** The BL form the reader recognised; an unknown one gets doubtful reads sent to a person. */
  blForm?: BlCarrierModel;
  siPages: number;
  blPages: number;
  siSections?: SiSection[];
  requestedSiHeadings?: string[];
  unmatchedSiHeadings?: string[];
};
