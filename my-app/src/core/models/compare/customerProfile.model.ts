import type { TaughtBlForm } from "./blForm.model";
import type { Located } from "./siBlField.model";

/** Wording the BL must not carry: anywhere (`field` null) or inside one box, e.g. TEL in the shipper box. */
export type ForbiddenPhrase = { field: string | null; phrase: string };

/**
 * How one check compares, chosen per customer. "auto" is the system's own way for that field
 * (words for text, value for figures, same day for dates); "exact" wants every character the same
 * except where lines break; "numberExact" wants the figure written the same (203,360.000);
 * "present" only wants the SI value somewhere on the BL, under any heading; "manual" points at
 * both places and leaves the verdict to a person; "off" skips the check for this customer (every check
 * runs unless a customer says so, e.g. YY's carrier never prints the booking number).
 */
export type CheckMethod = "auto" | "exact" | "numberExact" | "present" | "manual" | "off";

/** An SI heading with no BL field of its own (BRANCH REF, REMARKS), checked by its value alone. */
export type HeadingRule = { title: string; method: "present" | "manual" };

/**
 * Something a person confirms on every BL of this customer because the system cannot know the right
 * value (the agent at destination differs per carrier). `keywords` let the system point at where it
 * probably is ("AGENCY", "AGENT"); without any, the item is just a reminder.
 */
export type ChecklistItem = { title: string; keywords: string[] };

/** What to check for one customer's shipments. */
export type CustomerProfile = {
  id: number;
  name: string;
  /** Words found in that customer's SI (consignee / notify name), used to pick the profile automatically. */
  keywords: string[];
  /**
   * Stored for older records only: every check now runs for every customer, so the comparison ignores
   * this. New and edited profiles save the full list (SI_BL_CHECK_OPTIONS).
   */
  checks: string[];
  /**
   * Wording that must appear somewhere on the BL, e.g. "14 DAYS FREE DEMURRAGE". Parts that change per
   * order are written as slots: "{เลข}" a figure, "{ข้อความ}" a few words.
   */
  requiredPhrases: string[];
  forbiddenPhrases: ForbiddenPhrase[];
  /** Method per check id; a check missing here runs "auto". */
  methods: Record<string, CheckMethod>;
  headingRules: HeadingRule[];
  checklist: ChecklistItem[];
  updatedBy: string | null;
  updatedAt: string | null;
};

export type CustomerProfileInput = Pick<CustomerProfile, "name" | "keywords" | "checks" | "requiredPhrases" | "forbiddenPhrases" |
  "methods" | "headingRules" | "checklist"> &
  { id?: number };

export type CustomerProfileLogAction = "create" | "update" | "delete";

/** One entry of a customer's history: who did what and when. Kept after the customer is deleted. */
export type CustomerProfileLog = {
  id: number;
  profileId: number;
  /** The name at the time, so deleted or renamed customers still read right. */
  profileName: string;
  action: CustomerProfileLogAction;
  /** What changed, one line each, in words a reviewer reads (e.g. "เปลี่ยนวิธีตรวจ GROSS: … → …"). */
  changes: string[];
  actorId: string;
  actorName: string | null;
  createdAt: string;
};

/** The extra rules of one comparison, on top of the checks that always run. */
export type CompareProfile = Pick<CustomerProfile, "requiredPhrases"> & Partial<Pick<CustomerProfile, "forbiddenPhrases" | "methods" | "headingRules" | "checklist">> & {
  /** Words people added to the spelling check (see BlSpelling). */
  spellingWords?: string[];
  /** BL forms people taught (see BlForms). */
  blForms?: TaughtBlForm[];
  /**
   * The goods state the net weight in full words ("NETT WEIGHT : 201,600.00 KGS"), not "N.W.", and carry no
   * "G.W." line, unless the SI itself writes them so (Teck Bee Hang's reviewers correct both on every carrier).
   */
  weightWording?: boolean;
  /** Text checked "exact" takes capitals and small letters as the same ("To Order" = "TO ORDER"). */
  ignoreCase?: boolean;
  /** Text checked "exact" lets a space beside - , : / come or go ("BANGKOK -10110,THAILAND" = "BANGKOK- 10110, THAILAND"). */
  ignorePunctuationSpace?: boolean;
  /** Figures checked "numberExact" may leave out the thousands comma ("203360.000" = "203,360.000"). */
  ignoreThousands?: boolean;
};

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
  /** Where the heading and its value are on the SI, to show them on the document. */
  headingRects?: Located[];
  valueRects?: Located[];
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
