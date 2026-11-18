/** What to check for one customer's shipments. */
export type CustomerProfile = {
  id: number;
  name: string;
  /** Words found in that customer's SI (consignee / notify name), used to pick the profile automatically. */
  keywords: string[];
  /** Check ids to run (see SI_BL_CHECK_OPTIONS). */
  checks: string[];
  /** Wording that must appear somewhere on the BL, e.g. "14 DAYS FREE DEMURRAGE". */
  requiredPhrases: string[];
  updatedBy: string | null;
  updatedAt: string | null;
};

export type CustomerProfileInput = Pick<CustomerProfile, "name" | "keywords" | "checks" | "requiredPhrases"> & { id?: number };

/** The part of a profile the comparison needs. */
export type CompareProfile = Pick<CustomerProfile, "checks" | "requiredPhrases">;

/** One heading found in a sample SI, what was under it, and the check it leads to (if any). */
export type SiHeadingFinding = {
  title: string;
  value: string;
  page: number;
  /** "heading": a "TITLE :" line; "table": a goods column (MARKS / DESCRIPTION); "derived": no heading of its own. */
  source: "heading" | "table" | "derived";
  checkId: string | null;
  checkLabel: string | null;
  /** Why this finding does or doesn't become a check, for the person confirming it. */
  reason: string;
};

/** What a sample SI says about a customer's check list. */
export type SiAnalysis = {
  findings: SiHeadingFinding[];
  suggestedChecks: string[];
  suggestedKeywords: string[];
  /** True when the SI was read by OCR: headings then come from wording only, so check them carefully. */
  scanned: boolean;
};

/** Which profile a comparison used and how it was chosen. */
export type AppliedProfile = { id: number; name: string; source: "selected" | "detected" };
