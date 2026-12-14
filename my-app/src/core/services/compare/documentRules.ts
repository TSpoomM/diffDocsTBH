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

/** Rules any shipment may need. All but the TEL / FAX, punctuation-spacing and thousands-comma rules are on by default (the reviewers' usual set). */
const PRESETS: DocumentRule[] = [
  { id: "shipper-exact", label: "Shipper ต้องพิมพ์เหมือนทุกตัว", hint: "จุด คอมม่า เว้นวรรค เช่น CO.,LTD / 2ROAD (CO.,LTD. กับ CO., LTD. ถือว่าเหมือนกัน)",
    source: "preset", defaultOn: true, rule: { methods: { shipper: "exact" } } },
  { id: "shipper-no-contact", label: "ช่อง Shipper ห้ามมี TEL / FAX", hint: "สายเรือมักพิมพ์เบอร์จากหัวกระดาษ SI มาด้วย",
    source: "preset", defaultOn: false, rule: { forbiddenPhrases: [{ field: "shipper", phrase: "TEL" }, { field: "shipper", phrase: "FAX" }] } },
  { id: "parties-exact", label: "Consignee และ Notify ต้องพิมพ์เหมือนทุกตัว", hint: "ปกติระบบไม่สนจุด คอมม่า และเว้นวรรค",
    source: "preset", defaultOn: true, rule: { methods: { consignee: "exact", notify: "exact" } } },
  { id: "gross-format", label: "น้ำหนักรวมต้องเขียนแบบเดียวกับ SI", hint: "เช่น 203,360.000 ถ้า BL เขียน 203360 ถือว่าผิด (ศูนย์ท้ายทศนิยมไม่นับ: 203,360.00 ถือว่าเหมือน)",
    source: "preset", defaultOn: true, rule: { methods: { gross: "numberExact" } } },
  { id: "ignore-case", label: "ไม่นับตัวพิมพ์เล็ก / ใหญ่ ในช่องที่ต้องพิมพ์เหมือนทุกตัว", hint: "เช่น To Order กับ TO ORDER ถือว่าเหมือนกัน (จุด คอมม่า เว้นวรรค ยังนับ)",
    source: "preset", defaultOn: true, rule: { ignoreCase: true } },
  { id: "ignore-punctuation-space", label: "ไม่นับเว้นวรรคข้างเครื่องหมาย - , : / ในช่องที่ต้องพิมพ์เหมือนทุกตัว",
    hint: "เช่น BANGKOK -10110,THAILAND กับ BANGKOK- 10110, THAILAND ถือว่าเหมือนกัน (เว้นวรรคระหว่างคำ เช่น 2 ROAD / 2ROAD ยังนับ) · ผู้ตรวจยอมรับแบบนี้ในงานจริง",
    source: "preset", defaultOn: true, rule: { ignorePunctuationSpace: true } },
  { id: "ignore-thousands", label: "ไม่นับคอมม่าหลักพันในตัวเลขที่ต้องเขียนเหมือน SI", hint: "เช่น 203360.000 กับ 203,360.000 ถือว่าเหมือนกัน (เปิดเมื่อสายเรือ / ลูกค้ายอมรับ)",
    source: "preset", defaultOn: false, rule: { ignoreThousands: true } },
  // DAHNAY writes "21 FREE DAYS AT DESTINATION" and "DEMURAGE" (one R): free days all the same.
  { id: "free-days", label: "ให้คนเช็ก free days", hint: "ระบบชี้บรรทัด DEMURRAGE / DETENTION ให้ คนยืนยันตัวเลข",
    source: "preset", defaultOn: true, rule: { checklist: [{ title: "free days (demurrage / detention)", keywords: ["DEMURRAGE", "DETENTION", "DEMURAGE", "FREE DAYS", "DAYS FREE", "FREE TIME"] }] } },
  { id: "agent", label: "ให้คนเช็ก agent ปลายทาง", hint: "ระบบชี้คำ AGENCY / AGENT / DESTINATION OFFICE / APPLY TO ใน BL ให้",
    // OOCL prints the agent at destination as "DESTINATION OFFICE ADDRESS:", CANVAS as "FOR DELIVERY OF GOODS PLEASE APPLY TO:".
    source: "preset", defaultOn: true, rule: { checklist: [{ title: "agent ปลายทาง",
      keywords: ["AGENCY", "AGENT", "DESTINATION OFFICE", "DELIVERY OF GOODS PLEASE APPLY TO", "FOR DELIVERY PLEASE APPLY TO"] }] } },
];

export class DocumentRules {
  static presets(): DocumentRule[] {
    return PRESETS;
  }

  /** Rules this SI suggests: the STR triangle marks, then headings with no BL box of their own. */
  static fromSi(analysis: SiAnalysis): DocumentRule[] {
    return [...DocumentRules.strMarks(analysis), ...DocumentRules.houseStyle(analysis), ...DocumentRules.headingRules(analysis)];
  }

  /**
   * How Teck Bee Hang's reviewers have every BL written, whatever the carrier (YY.156, YY.186, YY.221, YN.168,
   * YP.114 corrections): no TEL / FAX in the shipper box, and the net weight as "NETT WEIGHT : … KGS" without a
   * "G.W." line. Ticked when the SI's shipper is Teck Bee Hang.
   */
  private static houseStyle(analysis: SiAnalysis): DocumentRule[] {
    const shipper = analysis.findings.find(finding => finding.checkId === "shipper");
    if (!shipper || !/TECK\s*BEE\s*HANG/i.test(shipper.value)) return [];
    return [{ id: "si-tbh-style", label: "แบบของ Teck Bee Hang: NETT WEIGHT เขียนเต็ม ไม่มี G.W. และช่อง Shipper ไม่มี TEL / FAX",
      hint: "คนตรวจของลูกค้านี้แก้ทั้งสามข้อทุกสายเรือ (ถ้า SI เขียน N.W. / G.W. เอง BL ตาม SI ได้)",
      source: "si", defaultOn: true,
      rule: { weightWording: true, forbiddenPhrases: [{ field: "shipper", phrase: "TEL" }, { field: "shipper", phrase: "FAX" }] } }];
  }

  /**
   * Standard Thai Rubber: the SI prints the "STR 20 / H2" triangle and "STANDARD THAI RUBBER PRODUCT OF
   * THAILAND" as a picture above the marks, so no comparison can read it, yet the BL must carry it as
   * text ("STR 20 H2 (IN TRIANGLE) …"; Evergreen YY.156 draft 1 left it out). Offered, ticked, when the SI
   * marks name a natural rubber STR grade; not for blends ("97.5%STR20 + 2.5% SBR1502") or compounds.
   * The keywords are short enough to survive a narrow column (OOCL wraps "(IN" / "TRIANGLE)" and
   * "STANDARD THAI" / "RUBBER").
   */
  private static strMarks(analysis: SiAnalysis): DocumentRule[] {
    const marks = analysis.findings.find(finding => finding.source === "table" && /^MARKS\b/i.test(finding.title.trim()));
    if (!marks || !/NATURAL\s+RUBBER\s+STR\s?\d+/i.test(marks.value)) return [];
    return [{ id: "si-str-triangle", label: "BL ต้องมี marks สามเหลี่ยม STR (Standard Thai Rubber)",
      hint: "ใน SI เป็นรูปภาพ ระบบอ่านไม่ได้ ระบบหาคำ TRIANGLE / STANDARD THAI ใน BL ให้ คนยืนยันเกรดและ H2",
      source: "si", defaultOn: true,
      rule: { checklist: [{ title: "marks สามเหลี่ยม STR (STR xx / H2 / STANDARD THAI RUBBER)", keywords: ["TRIANGLE", "STANDARD THAI"] }] } }];
  }

  /**
   * Headings with a value but no BL box of their own (BRANCH REF, BOOKING NO, REMARKS…). The comparison
   * doesn't look for them unless ticked, so they start off.
   */
  private static headingRules(analysis: SiAnalysis): DocumentRule[] {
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
    const profile: Required<Omit<CompareProfile, "spellingWords" | "blForms">> = { requiredPhrases: [], forbiddenPhrases: [], methods: {}, headingRules: [], checklist: [],
      weightWording: false, ignoreCase: false, ignorePunctuationSpace: false, ignoreThousands: false };
    for (const { rule } of rules.filter(candidate => on.has(candidate.id))) {
      profile.requiredPhrases.push(...rule.requiredPhrases ?? []);
      profile.forbiddenPhrases.push(...rule.forbiddenPhrases ?? []);
      Object.assign(profile.methods, rule.methods);
      profile.headingRules.push(...rule.headingRules ?? []);
      profile.checklist.push(...rule.checklist ?? []);
      profile.weightWording ||= Boolean(rule.weightWording);
      profile.ignoreCase ||= Boolean(rule.ignoreCase);
      profile.ignoreThousands ||= Boolean(rule.ignoreThousands);
      profile.ignorePunctuationSpace ||= Boolean(rule.ignorePunctuationSpace);
    }
    // Two ticked rules may forbid the same wording (the TEL / FAX preset and a customer's style).
    profile.forbiddenPhrases = profile.forbiddenPhrases.filter((rule, index, all) =>
      all.findIndex(other => other.field === rule.field && other.phrase === rule.phrase) === index);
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
