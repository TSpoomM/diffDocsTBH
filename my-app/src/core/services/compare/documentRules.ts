import type { CheckMethod, CompareProfile, SiAnalysis } from "@/core/models/compare/customerProfile.model";
import { checkMethods, SI_BL_CHECK_OPTIONS } from "./siBlFields";

/** How the person set single checks for this comparison ("ตั้งค่าเพิ่มเติม"); wins over what ticked rules say. */
export type MethodOverrides = Record<string, CheckMethod>;

/**
 * One extra rule a person can tick for the comparison at hand. Rules are chosen per document, not
 * stored per customer: SI templates change from order to order, so each SI is scanned and the
 * person ticks what this one needs. `rule` is the part of a CompareProfile the tick adds.
 */
export type DocumentRule = {
  id: string;
  label: string;
  hint: string;
  /** "preset": offered on every comparison; "si": found in this SI. */
  source: "preset" | "si";
  /** Ticked before the person changes anything. */
  defaultOn: boolean;
  rule: Partial<CompareProfile>;
  /** For a rule found in the SI: its heading and value, shown apart instead of the sentence in `label`. */
  found?: { title: string; value: string };
};

/** Rules any shipment may need. All but the TEL / FAX rule are on by default (the reviewers' usual set). */
const PRESETS: DocumentRule[] = [
  { id: "shipper-exact", label: "Shipper ต้องพิมพ์เหมือนทุกตัว", hint: "จุด คอมม่า เว้นวรรค เช่น CO.,LTD. / 2 ROAD",
    source: "preset", defaultOn: true, rule: { methods: { shipper: "exact" } } },
  { id: "shipper-no-contact", label: "ช่อง Shipper ห้ามมี TEL / FAX", hint: "สายเรือมักพิมพ์เบอร์จากหัวกระดาษ SI มาด้วย",
    source: "preset", defaultOn: false, rule: { forbiddenPhrases: [{ field: "shipper", phrase: "TEL" }, { field: "shipper", phrase: "FAX" }] } },
  { id: "parties-exact", label: "Consignee และ Notify ต้องพิมพ์เหมือนทุกตัว", hint: "ปกติระบบไม่สนจุด คอมม่า และเว้นวรรค",
    source: "preset", defaultOn: true, rule: { methods: { consignee: "exact", notify: "exact" } } },
  { id: "gross-format", label: "น้ำหนักรวมต้องเขียนแบบเดียวกับ SI", hint: "เช่น 203,360.000 ถ้า BL เขียน 203360 ถือว่าผิด",
    source: "preset", defaultOn: true, rule: { methods: { gross: "numberExact" } } },
  { id: "free-days", label: "ให้คนเช็ก free days", hint: "ระบบชี้บรรทัด DEMURRAGE / DETENTION ให้ คนยืนยันตัวเลข",
    source: "preset", defaultOn: true, rule: { checklist: [{ title: "free days (demurrage / detention)", keywords: ["DEMURRAGE", "DETENTION"] }] } },
  { id: "agent", label: "ให้คนเช็ก agent ปลายทาง", hint: "ระบบชี้คำ AGENCY / AGENT / DESTINATION OFFICE ใน BL ให้",
    // OOCL prints the agent at destination as "DESTINATION OFFICE ADDRESS:".
    source: "preset", defaultOn: true, rule: { checklist: [{ title: "agent ปลายทาง", keywords: ["AGENCY", "AGENT", "DESTINATION OFFICE"] }] } },
];

export class DocumentRules {
  static presets(): DocumentRule[] {
    return PRESETS;
  }

  /**
   * Rules this SI suggests: headings with a value but no BL box of their own (BRANCH REF, BOOKING NO,
   * REMARKS…). The comparison doesn't look for them unless ticked, so they start off.
   */
  static fromSi(analysis: SiAnalysis): DocumentRule[] {
    const seen = new Set<string>();
    return analysis.findings.filter(finding => finding.source === "heading" && !finding.checkId && finding.value.trim())
      // REMARKS on a blank form reads the signature block ("FOR SHIPPER'S USE ONLY ____"): nothing to carry over.
      .filter(finding => !/_{3,}/.test(finding.value))
      .filter(finding => {
        const key = finding.title.toUpperCase();
        return !seen.has(key) && Boolean(seen.add(key));
      })
      .map(finding => {
        const title = finding.title.replace(/\s*:\s*$/, "").trim();
        const value = finding.value.trim();
        return { id: `si-${title.toUpperCase()}`, label: `BL ต้องมี ${title}: ${value}`, hint: "พบใน SI นี้ ปกติระบบไม่ได้ตรวจหัวข้อนี้",
          source: "si", defaultOn: false, rule: { headingRules: [{ title, method: "present" }] }, found: { title, value } } satisfies DocumentRule;
      });
  }

  /** The ids ticked before the person changes anything. */
  static defaults(rules: DocumentRule[]): string[] {
    return rules.filter(rule => rule.defaultOn).map(rule => rule.id);
  }

  /** How each check runs from the ticked rules alone (a check not listed runs "auto"). */
  static methodsOf(rules: DocumentRule[], selected: Iterable<string>): MethodOverrides {
    const on = new Set(selected);
    return Object.assign({}, ...rules.filter(rule => on.has(rule.id)).map(rule => rule.rule.methods ?? {}));
  }

  /**
   * One profile from the ticked rules plus wording typed for this document (one per line), then the
   * person's own setting per check on top ("auto" there undoes what a ticked rule set).
   */
  static build(rules: DocumentRule[], selected: Iterable<string>, phrasesText = "", overrides: MethodOverrides = {}): CompareProfile {
    const on = new Set(selected);
    const profile: Required<Omit<CompareProfile, "spellingWords" | "blForms">> = { requiredPhrases: [], forbiddenPhrases: [], methods: {}, headingRules: [], checklist: [] };
    for (const { rule } of rules.filter(candidate => on.has(candidate.id))) {
      profile.requiredPhrases.push(...rule.requiredPhrases ?? []);
      profile.forbiddenPhrases.push(...rule.forbiddenPhrases ?? []);
      Object.assign(profile.methods, rule.methods);
      profile.headingRules.push(...rule.headingRules ?? []);
      profile.checklist.push(...rule.checklist ?? []);
    }
    profile.requiredPhrases.push(...[...new Set(phrasesText.split(/\r?\n/).map(line => line.trim()).filter(Boolean))]);
    for (const [id, method] of Object.entries(overrides)) {
      if (method === "auto") delete profile.methods[id];
      else profile.methods[id] = method;
    }
    return profile;
  }

  /** What the results page and the report say was added: the ticked labels and the typed wording. */
  static describe(rules: DocumentRule[], selected: Iterable<string>, phrasesText = "", overrides: MethodOverrides = {}): string[] {
    const on = new Set(selected);
    return [...rules.filter(rule => on.has(rule.id)).map(rule => rule.label),
      ...phrasesText.split(/\r?\n/).map(line => line.trim()).filter(Boolean).map(line => `BL ต้องมี "${line}"`),
      ...Object.entries(overrides).map(([id, method]) => {
        const label = SI_BL_CHECK_OPTIONS.find(option => option.id === id)?.label ?? id;
        return `${label}: ${checkMethods(id).find(option => option.method === method)?.label ?? method}`;
      })];
  }
}
