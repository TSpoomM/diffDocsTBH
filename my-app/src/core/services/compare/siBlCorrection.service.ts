import type { SiBlCheck } from "@/core/models/compare/siBl.model";
import { SI_BL_FIELDS } from "./siBlFields";

const FIELD_IDS = new Set([...SI_BL_FIELDS.map(field => field.id), "marks", "description", "goods"]);
const one = (text: string) => text.replace(/\s+/g, " ").trim();
const quote = (text: string) => `"${one(text)}"`;

/** Checklist items a person confirms, in the carrier's words (the titles are written for our reviewers). */
const CHECKLIST_WORDS: { match: RegExp; text: string }[] = [
  { match: /free\s*days|demurrage|detention/i, text: "the free days (demurrage / detention) at destination" },
  { match: /agent/i, text: "the destination agent's name and address" },
  { match: /STR|TRIANGLE|สามเหลี่ยม/i, text: "the STR marks in a triangle" },
];

/**
 * The BL boxes a reviewer points at when the system missed something ("ระบบไม่ได้แจ้ง"). The id is the
 * check that should have caught it; the sample evaluation counts a flag of that check as the catch.
 */
export const MISSED_SECTIONS: { id: string; label: string }[] = [
  ...SI_BL_FIELDS.map(field => ({ id: field.id, label: field.label })),
  { id: "marks", label: "Marks & numbers" },
  { id: "description", label: "Description of goods" },
  { id: "onboardNotation", label: "SHIPPED ON BOARD" },
  { id: "freeTime", label: "Free time" },
  { id: "measurement", label: "Measurement (CBM)" },
  { id: "other", label: "อื่น ๆ" },
];

/**
 * The reviewer's decision on each flagged check, and the correction request sent to the carrier: one
 * numbered line per check marked "ต้องแก้", in English, which the reviewer can rewrite before sending.
 */
export class SiBlCorrectionService {
  /** The checks a person decides on, worst first: every one the system did not find matching. */
  static toDecide(checks: SiBlCheck[]): SiBlCheck[] {
    const order = { conflict: 0, missing: 1, review: 2, matched: 3 };
    return checks.filter(check => check.status !== "matched").sort((a, b) => order[a.status] - order[b.status]);
  }

  /** Every flagged check has a decision, so the review can be finished. */
  static allDecided(checks: SiBlCheck[]): boolean {
    return SiBlCorrectionService.toDecide(checks).every(check => check.verdict);
  }

  /** The line suggested for one check, for the reviewer to keep or rewrite. */
  static suggest(check: SiBlCheck): string {
    const kind = check.id.split("-")[0];
    const expected = one(check.expected);
    const actual = one(check.actual);
    switch (kind) {
      case "spelling":
      case "phoneCode":
        return `Please correct ${quote(actual)} to ${quote(expected)}.`;
      case "email":
        return `Please complete the e-mail address ${quote(actual)} (the domain is missing, e.g. .COM).`;
      case "forbidden": {
        const phrase = check.expected.match(/"(.+?)"/)?.[1] ?? expected;
        const field = SI_BL_FIELDS.find(entry => check.expected.includes(`ช่อง ${entry.label}`));
        return `Please remove ${quote(phrase)}${field ? ` from the ${field.label} box` : ""}.`;
      }
      case "blank":
        return `${actual.replace(/\s*:$/, "")}: please fill in the value (it is left blank).`;
      case "checklist": {
        const words = CHECKLIST_WORDS.find(entry => entry.match.test(check.label))?.text ?? check.label;
        return `Please show ${words}.`;
      }
      case "weightWording":
        return "Please write the net weight in full as \"NETT WEIGHT : (net weight) KGS\" and remove the G.W. line.";
      case "marksLabel":
        return "Please add \"MARKS:\" before the first line of the marks.";
      case "measurement":
        return `Measurement: please show the total CBM${expected && /\d/.test(expected) ? ` (${expected})` : ""}; the figure shown is not the volume.`;
    }
    const label = FIELD_IDS.has(check.id) || /^[\x20-\x7E]+$/.test(check.label) ? check.label : null;
    const where = label ? `${label}: ` : "";
    if (check.status === "missing" || !actual) return expected ? `${where}please add ${quote(expected)}.` : `${where}please check.`;
    return expected ? `${where}please amend to read ${quote(expected)} (now ${quote(actual)}).` : `${where}please check ${quote(actual)}.`;
  }

  /** The correction request: one line per check marked "ต้องแก้", or null when nothing needs fixing. */
  static message(checks: SiBlCheck[]): string | null {
    const lines = SiBlCorrectionService.toDecide(checks).filter(check => check.verdict === "fix")
      .map(check => one(check.instruction || SiBlCorrectionService.suggest(check)));
    if (!lines.length) return null;
    return ["Please amend the draft B/L as follows:", "", ...lines.map((line, index) => `${index + 1}. ${line}`), "",
      "Please send the revised draft for our confirmation. Thank you."].join("\n");
  }
}
