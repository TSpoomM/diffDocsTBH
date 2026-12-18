import type { RegionRule, RegionRuleKind, TemplateRegion, TextIgnore } from "@/core/models/compare/blForm.model";
import type { SiBlChange, SiBlCheck, SiBlStatus } from "@/core/models/compare/siBl.model";
import type { FieldValue, Located, TextRun } from "@/core/models/compare/siBlField.model";
import { ExactTextService } from "./exactText.service";
import { SiBlValueService } from "./siBlValue.service";
import { SI_BL_FIELDS } from "./siBlFields";

/** Names admins give template regions, to the field each is on (first match wins). */
const FIELD_NAMES: [RegExp, string][] = [
  [/notify/i, "notify"], [/consignee/i, "consignee"], [/shipper/i, "shipper"], [/vessel|voyage/i, "vessel"],
  [/loading/i, "loading"], [/discharge|destination/i, "discharge"], [/delivery/i, "delivery"], [/receipt/i, "receipt"],
  [/freight/i, "freight"], [/original|signed|copies/i, "originals"], [/booking/i, "booking"], [/package|pkg/i, "packages"],
  [/gross/i, "gross"], [/net/i, "net"], [/weight/i, "gross"], [/measure|cbm/i, "measurement"], [/\bmarks?\b|logo/i, "marks"],
  [/description|goods/i, "description"], [/e-?mail/i, "email"], [/tel|fax|phone/i, "phoneCode"], [/free ?time/i, "freeTime"],
];

/** The fields a box check of the reader is on: those copied from the SI onto the BL. */
export const BOX_FIELD_IDS = new Set([...SI_BL_FIELDS.filter(field => field.kind).map(field => field.id), "marks", "description", "goods"]);

/** Which boxes a rule needs: both ("pair"), the BL box ("bl"), or whichever was covered ("any"). */
export type RuleNeeds = "pair" | "bl" | "any";

/**
 * The rules an admin can set on a region, in the order offered. A new kind of rule is one entry here
 * plus its branch in TemplateRules.judge.
 */
export const REGION_RULES: { kind: RegionRuleKind; label: string; description: string; needs: RuleNeeds; start: () => RegionRule }[] = [
  { kind: "same", label: "ข้อความต้องเหมือนกัน", description: "เทียบกรอบ SI กับกรอบ BL ทีละตัวอักษร (ขึ้นบรรทัดใหม่ตรงไหนก็ได้) เลือกได้ว่าไม่สนอะไรบ้าง",
    needs: "pair", start: () => ({ kind: "same", ignore: {} }) },
  { kind: "contains", label: "BL ต้องมีข้อความจาก SI", description: "ข้อความในกรอบ SI ต้องอยู่ในกรอบ BL ครบ แต่ BL มีอย่างอื่นเพิ่มได้",
    needs: "pair", start: () => ({ kind: "contains", ignore: { space: true, punctuation: true, case: true } }) },
  { kind: "number", label: "ตัวเลขต้องเท่ากัน", description: "203,360.000 = 203360 (เลือกได้ว่าต้องเขียนเหมือนกันด้วย)",
    needs: "pair", start: () => ({ kind: "number", sameFormat: false }) },
  { kind: "date", label: "วันที่ต้องเป็นวันเดียวกัน", description: "05/11/2026 = 5 NOV 2026 (เลือกได้ว่าต้องเขียนเหมือนกันด้วย)",
    needs: "pair", start: () => ({ kind: "date", sameFormat: false }) },
  { kind: "vessel", label: "ชื่อเรือ / เที่ยวเรือต้องตรงกัน", description: "EVER BRAVE V.106W = EVER BRAVE 106W (ไม่สน V. / VOY. หน้าเที่ยวเรือ และ M.V. หน้าชื่อเรือ)",
    needs: "pair", start: () => ({ kind: "vessel" }) },
  { kind: "mustHave", label: "BL กรอบนี้ต้องมีคำ…", description: "ทุกคำ / ข้อความที่ใส่ต้องอยู่ในกรอบ BL (ไม่สนตัวพิมพ์และเว้นวรรค)",
    needs: "bl", start: () => ({ kind: "mustHave", words: [] }) },
  { kind: "mustNotHave", label: "BL กรอบนี้ห้ามมีคำ…", description: "ถ้ากรอบ BL มีคำใดคำหนึ่ง ถือว่าผิด เช่น TEL / FAX ในช่อง Shipper",
    needs: "bl", start: () => ({ kind: "mustNotHave", words: [] }) },
  { kind: "empty", label: "BL กรอบนี้ต้องว่าง", description: "กรอบ BL ต้องไม่มีข้อความ",
    needs: "bl", start: () => ({ kind: "empty" }) },
  { kind: "manual", label: "ให้คนดูเอง", description: "ระบบชี้กรอบให้ดูทั้งสองฝั่ง คนตัดสินว่าถูกหรือผิด",
    needs: "any", start: () => ({ kind: "manual" }) },
];

/**
 * What the template editor offers, fewer than the kinds a rule is saved as: "compare" stands for the five
 * kinds comparing the SI box with the BL box, told apart by what the value is (`CompareAs`, set from the
 * region's name) and the boxes ticked under it. Saved templates keep their kinds; only the choosing is shorter.
 */
export type RuleChoice = "compare" | "mustHave" | "mustNotHave" | "empty" | "manual";
/** How a "compare" rule reads its value: as text, or by meaning (203360 = 203,360.000, 5 NOV 2026 = 05/11/2026, V.106W = 106W). */
export type CompareAs = "text" | "number" | "date" | "vessel";

export const RULE_CHOICES: { choice: RuleChoice; label: string; description: string }[] = [
  { choice: "compare", label: "เทียบกับ SI", description: "กรอบ SI กับกรอบ BL ต้องตรงกัน เลือกได้ว่าไม่สนอะไร และ BL มีข้อความเพิ่มได้ไหม" },
  { choice: "mustHave", label: "BL กรอบนี้ต้องมีคำ…", description: "ทุกคำ / ข้อความที่ใส่ต้องอยู่ในกรอบ BL (ไม่สนตัวพิมพ์และเว้นวรรค)" },
  { choice: "mustNotHave", label: "BL กรอบนี้ห้ามมีคำ…", description: "ถ้ากรอบ BL มีคำใดคำหนึ่ง ถือว่าผิด เช่น TEL / FAX ในช่อง Shipper" },
  { choice: "empty", label: "BL กรอบนี้ต้องว่าง", description: "กรอบ BL ต้องไม่มีข้อความ" },
  { choice: "manual", label: "ให้คนดูเอง", description: "ระบบชี้กรอบให้ดูทั้งสองฝั่ง คนตัดสินว่าถูกหรือผิด" },
];

export const COMPARE_AS: { as: CompareAs; label: string }[] = [
  { as: "text", label: "ข้อความ" }, { as: "number", label: "ตัวเลข (203360 = 203,360.000)" },
  { as: "date", label: "วันที่ (5 NOV 2026 = 05/11/2026)" }, { as: "vessel", label: "ชื่อเรือ / voyage (ไม่สน V. VOY. M.V.)" },
];

/** What is read in one region on each side, and the box as placed (to point at when it holds nothing). */
export type RegionReading = { si: FieldValue | null; bl: FieldValue | null; siBox?: Located; blBox?: Located };

type Verdict = { status: SiBlStatus; note?: string; changes?: SiBlChange[]; si?: Located[]; bl?: Located[] };

const IGNORE_WORDS: Record<keyof TextIgnore, string> = { space: "เว้นวรรค", punctuation: "เครื่องหมาย", case: "ตัวพิมพ์เล็ก/ใหญ่" };

/** Checks one comparison against the regions of a carrier template, rule by rule. */
export class TemplateRules {
  static rule(kind: RegionRuleKind) {
    return REGION_RULES.find(rule => rule.kind === kind)!;
  }

  /** The editor's choice a saved rule is shown under. */
  static choiceOf(rule: RegionRule): RuleChoice {
    return rule.kind === "same" || rule.kind === "contains" || rule.kind === "number" || rule.kind === "date" || rule.kind === "vessel"
      ? "compare" : rule.kind;
  }

  /** How a comparing rule reads its value; null for a rule that does not compare with the SI. */
  static compareAs(rule: RegionRule): CompareAs | null {
    if (rule.kind === "same" || rule.kind === "contains") return "text";
    return rule.kind === "number" || rule.kind === "date" || rule.kind === "vessel" ? rule.kind : null;
  }

  /** How a region's value is best compared, from its name: "Gross weight" by number, "Vessel" by vessel name. */
  static compareAsFor(label: string): CompareAs {
    const kind = SI_BL_FIELDS.find(field => field.id === TemplateRules.fieldOf(label))?.kind;
    return kind === "number" || kind === "date" || kind === "vessel" ? kind : "text";
  }

  /** A comparing rule read as `as`, keeping what `from` ignored when it read text too. */
  static compareRule(as: CompareAs, from?: RegionRule): RegionRule {
    if (as === "text") return from?.kind === "same" || from?.kind === "contains" ? from : { kind: "same", ignore: {} };
    if (as === "vessel") return { kind: "vessel" };
    return { kind: as, sameFormat: from?.kind === as ? from.sameFormat : false };
  }

  /** A new rule of the editor's choice for a region of this name. */
  static startChoice(choice: RuleChoice, label: string): RegionRule {
    return choice === "compare" ? TemplateRules.compareRule(TemplateRules.compareAsFor(label)) : TemplateRules.rule(choice).start();
  }

  /**
   * The rules after a region is renamed: a comparing rule still reading the way the old name suggested follows
   * the new one ("Gross weight" turns a text comparison into a number one); one the admin changed stays.
   */
  static relabel(rules: RegionRule[], before: string, after: string): RegionRule[] {
    const was = TemplateRules.compareAsFor(before);
    const now = TemplateRules.compareAsFor(after);
    if (was === now) return rules;
    return rules.map(rule => TemplateRules.compareAs(rule) === was ? TemplateRules.compareRule(now, rule) : rule);
  }

  /** True when the rule can run on a region covered on these sides. */
  static fits(kind: RegionRuleKind, region: Pick<TemplateRegion, "si" | "bl">): boolean {
    const needs = TemplateRules.rule(kind).needs;
    return needs === "pair" ? Boolean(region.si && region.bl) : needs === "bl" ? Boolean(region.bl) : Boolean(region.si || region.bl);
  }

  /** The rule in a reviewer's words, with its settings: "ข้อความต้องเหมือนกัน (ไม่สนเว้นวรรค, เครื่องหมาย)". */
  static describe(rule: RegionRule): string {
    const label = TemplateRules.rule(rule.kind).label;
    switch (rule.kind) {
      case "same":
      case "contains": {
        const ignored = (Object.keys(IGNORE_WORDS) as (keyof TextIgnore)[]).filter(key => rule.ignore[key]).map(key => IGNORE_WORDS[key]);
        return ignored.length ? `${label} (ไม่สน${ignored.join(", ")})` : rule.kind === "same" ? `${label} ทุกตัวอักษร` : label;
      }
      case "number":
      case "date":
        return rule.sameFormat ? `${label} และเขียนเหมือนกัน` : label;
      case "mustHave":
      case "mustNotHave":
        return `${label.replace("…", "")} ${rule.words.map(word => `"${word}"`).join(", ")}`;
      default:
        return label;
    }
  }

  /** The text as a rule compares it: one space between words, then without what the rule ignores. */
  private static folded(text: string, ignore: TextIgnore): string {
    let value = text.replace(/\s+/g, " ").trim();
    if (ignore.case) value = value.toUpperCase();
    if (ignore.punctuation) value = value.replace(/[^\p{L}\p{N}\s]/gu, ignore.space ? "" : " ").replace(/ +/g, " ").trim();
    if (ignore.space) value = value.replace(/\s+/g, "");
    return value;
  }

  /** A word that ends a label: "DOP:", "LOT NO.:", "PALLET NO.". */
  private static endsLabel(word: string): boolean {
    return /:$/.test(word) || /(?:^|\W)NO\.$/i.test(word);
  }

  /**
   * The SI's text cut after each label it leaves blank: "DOP:" followed straight by the next label
   * ("DOP: GROSS WT.: 1392 KG.") or ending the text ("PALLET NO."). Reviewers have the carrier fill those
   * in (the production date, the LOT numbers), so the BL may hold a value there the SI does not.
   */
  static blankLabelPieces(text: string): string[] {
    const words = text.replace(/\s+/g, " ").trim().split(" ").filter(Boolean);
    const pieces: string[] = [];
    let start = 0;
    words.forEach((word, index) => {
      if (!TemplateRules.endsLabel(word)) return;
      // The next label may carry its value on the same word: "LOT NO. PALLET NO.1-80" (DAHNAY).
      const next = words.slice(index + 1, index + 5);
      const nextLabel = next.findIndex(candidate => /:|(?:^|\W)NO\./i.test(candidate));
      const label = nextLabel >= 0 ? next[nextLabel].replace(/(?::|(?:^|\W)NO\.).*$/i, "") : "";
      const blank = index === words.length - 1 ||
        (nextLabel >= 0 && !next.slice(0, nextLabel).some(candidate => /\d/.test(candidate)) && !/\d/.test(label));
      if (!blank || index === words.length - 1) return;
      pieces.push(words.slice(start, index + 1).join(" "));
      start = index + 1;
    });
    pieces.push(words.slice(start).join(" "));
    return pieces.filter(Boolean);
  }

  /**
   * "contains": the SI's text is in the BL box, as one run, or in order with values filled in where the SI
   * left a label blank (see blankLabelPieces).
   */
  static containsFilled(siText: string, blText: string, ignore: TextIgnore): boolean {
    const bl = TemplateRules.folded(blText, ignore);
    if (bl.includes(TemplateRules.folded(siText, ignore))) return true;
    const pieces = TemplateRules.blankLabelPieces(siText).map(piece => TemplateRules.folded(piece, ignore)).filter(Boolean);
    if (pieces.length < 2) return false;
    let from = 0;
    for (const piece of pieces) {
      const at = bl.indexOf(piece, from);
      if (at < 0) return false;
      from = at + piece.length;
    }
    return true;
  }

  /** The differences, without the kinds the rule lets pass (and without "BL has more" when that is allowed). */
  private static differences(si: TextRun, bl: TextRun, ignore: TextIgnore, allowAdded: boolean) {
    const result = ExactTextService.compare(si, bl, { ignoreCase: ignore.case });
    const passes = (change: SiBlChange) => (change.kind === "space" && ignore.space) || (change.kind === "case" && ignore.case) ||
      (change.kind === "punctuation" && ignore.punctuation) || (change.kind === "added" && allowAdded);
    return { result, changes: result.changes.filter(change => !passes(change)) };
  }

  /** The words of a rule as typed, without blank lines. */
  private static words(words: string[]): string[] {
    return words.map(word => word.trim()).filter(Boolean);
  }

  private static wording(text: string): string {
    return text.toUpperCase().replace(/\s+/g, "");
  }

  /** The verdict of one rule on what the region reads. */
  private static judge(rule: RegionRule, si: FieldValue | null, bl: FieldValue | null): Verdict {
    const siText = si?.run.text.trim() ?? "";
    const blText = bl?.run.text.trim() ?? "";
    switch (rule.kind) {
      case "manual":
        return { status: "review", note: "แม่แบบให้คนตรวจช่องนี้เอง ระบบชี้กรอบให้ดู" };
      case "empty":
        return blText ? { status: "conflict", note: "กรอบนี้ใน BL ต้องว่าง แต่มีข้อความ", bl: bl!.located } : { status: "matched" };
      case "mustHave": {
        const missing = TemplateRules.words(rule.words).filter(word => !TemplateRules.wording(blText).includes(TemplateRules.wording(word)));
        return missing.length ? { status: blText ? "conflict" : "missing", note: `BL กรอบนี้ไม่มี: ${missing.join(", ")}` } : { status: "matched" };
      }
      case "mustNotHave": {
        const found = TemplateRules.words(rule.words).filter(word => TemplateRules.wording(blText).includes(TemplateRules.wording(word)));
        return found.length ? { status: "conflict", note: `BL กรอบนี้มีคำที่ห้ามมี: ${found.join(", ")}`, bl: bl!.located } : { status: "matched" };
      }
      default:
        break;
    }
    // Rules on both boxes.
    if (!siText && !blText) return { status: "matched", note: "ทั้งสองกรอบว่าง" };
    if (!siText) return { status: "review", note: "กรอบ SI ไม่มีข้อความ โปรดดูว่า SI ใบนี้เขียนค่านี้ไว้ที่อื่นไหม" };
    if (!blText) return { status: "missing", note: "กรอบ BL ไม่มีข้อความ" };
    switch (rule.kind) {
      case "same": {
        const { result, changes } = TemplateRules.differences(si!.run, bl!.run, rule.ignore, false);
        return changes.length ? { status: "conflict", changes, si: result.si, bl: result.bl } : { status: "matched" };
      }
      case "contains": {
        if (TemplateRules.containsFilled(siText, blText, rule.ignore)) return { status: "matched" };
        const { result, changes } = TemplateRules.differences(si!.run, bl!.run, rule.ignore, true);
        return { status: "conflict", note: "ข้อความจาก SI ไม่อยู่ในกรอบ BL ครบ", changes: changes.length ? changes : undefined, si: result.si, bl: result.bl };
      }
      case "number": {
        const [a, b] = [SiBlValueService.number(siText), SiBlValueService.number(blText)];
        if (a === null) return { status: "review", note: "อ่านตัวเลขในกรอบ SI ไม่ได้" };
        if (a !== b) return { status: "conflict", note: b === null ? "อ่านตัวเลขในกรอบ BL ไม่ได้" : "ตัวเลขไม่เท่ากัน" };
        const same = !rule.sameFormat || SiBlValueService.numberText(siText) === SiBlValueService.numberText(blText);
        return same ? { status: "matched" } : { status: "conflict", note: "ค่าเท่ากัน แต่เขียนตัวเลขต่างกัน (แม่แบบให้เขียนเหมือนกัน)" };
      }
      case "date": {
        const [a, b] = [SiBlValueService.date(siText), SiBlValueService.date(blText)];
        if (a === null) return { status: "review", note: "อ่านวันที่ในกรอบ SI ไม่ได้" };
        if (a !== b) return { status: "conflict", note: b === null ? "อ่านวันที่ในกรอบ BL ไม่ได้" : "วันที่ไม่ตรงกัน" };
        const same = !rule.sameFormat || TemplateRules.wording(siText) === TemplateRules.wording(blText);
        return same ? { status: "matched" } : { status: "conflict", note: "วันเดียวกัน แต่เขียนต่างกัน (แม่แบบให้เขียนเหมือนกัน)" };
      }
      case "vessel": {
        // "EVER BRAVE V.106W" = "EVER BRAVE 106W": the V. / VOY. before the voyage and an M.V. in front are not part of it.
        const [a, b] = [SiBlValueService.vessel(siText), SiBlValueService.vessel(blText)];
        if (a === null) return { status: "review", note: "อ่านชื่อเรือในกรอบ SI ไม่ได้" };
        if (a === b) return { status: "matched" };
        const { result, changes } = TemplateRules.differences(si!.run, bl!.run, { space: true, punctuation: true, case: true }, false);
        const short = b !== null && a.startsWith(b);
        return { status: "conflict", note: short ? "กรอบ BL มีชื่อเรือแต่ไม่มีเที่ยวเรือ (voyage) ครบ: ขยายกรอบให้คลุมเที่ยวเรือ" : "ชื่อเรือหรือเที่ยวเรือไม่ตรงกัน",
          changes: changes.length ? changes : undefined, si: result.si, bl: result.bl };
      }
    }
  }

  /** True when the text came from OCR (a scan): its characters may be misread, so a difference goes to a person. */
  private static scanned(value: FieldValue | null): boolean {
    return Boolean(value?.run.spans.length) && value!.run.spans.every(span => !span.item.fontName);
  }

  /**
   * The checks of one region: one per rule, labelled with the region's name (and the rule's, when it has
   * several). `siDiffers`: the SI does not look like the sample SI, so a rule reading the SI box is left to a person.
   */
  static checks(region: TemplateRegion, reading: RegionReading, siDiffers: boolean): SiBlCheck[] {
    const rules = region.rules.filter(rule => TemplateRules.fits(rule.kind, region));
    return rules.map(rule => {
      // The rule's place among all the region's rules, so its id stays when a rule before it cannot run.
      const index = region.rules.indexOf(rule);
      const verdict = TemplateRules.judge(rule, reading.si, reading.bl);
      const needsSi = TemplateRules.rule(rule.kind).needs === "pair";
      let { status, note } = verdict;
      if (status === "conflict" && TemplateRules.scanned(reading.bl) && (rule.kind === "same" || rule.kind === "contains" || rule.kind === "vessel")) {
        status = "review";
        note = [note, "BL เป็นไฟล์สแกน ตัวอักษรที่ต่างอาจเป็นเพราะ OCR อ่านผิด โปรดดูด้วยตา"].filter(Boolean).join(" · ");
      }
      if (needsSi && siDiffers && status !== "matched") {
        status = "review";
        note = [note, "SI ใบนี้หน้าตาไม่เหมือน SI ตัวอย่างของแม่แบบ กรอบ SI อาจอยู่ผิดที่ โปรดดูด้วยตา"].filter(Boolean).join(" · ");
      }
      const whole = (value: FieldValue | null, box?: Located) => value?.located.length ? value.located : box ? [box] : [];
      const siAll = whole(reading.si, reading.siBox);
      const blAll = whole(reading.bl, reading.blBox);
      const siMarks = verdict.si?.length ? verdict.si : siAll;
      const blMarks = verdict.bl?.length ? verdict.bl : blAll;
      const rects = (located: Located[]) => located.map(entry => entry.rect);
      const pages = (located: Located[]) => located.map(entry => entry.page);
      return {
        id: `tpl:${region.id}:${index}`,
        label: rules.length > 1 ? `${region.label} · ${TemplateRules.rule(rule.kind).label}` : region.label,
        expected: needsSi || rule.kind === "manual" ? reading.si?.run.text.trim() ?? "" : TemplateRules.describe(rule),
        expectedFrom: needsSi || rule.kind === "manual" ? undefined : "แม่แบบสายเรือ",
        actual: reading.bl?.run.text.trim() ?? "",
        status,
        note: [`กฎ: ${TemplateRules.describe(rule)}`, note].filter(Boolean).join(" · "),
        changes: verdict.changes,
        manual: rule.kind === "manual" || undefined,
        siPage: siMarks[0]?.page ?? region.si?.page ?? 1,
        blPage: blMarks[0]?.page ?? region.bl?.page ?? null,
        siRects: rects(siMarks), siRectPages: pages(siMarks),
        blRects: blMarks.length ? rects(blMarks) : undefined, blRectPages: blMarks.length ? pages(blMarks) : undefined,
        ...(siAll.length ? { siFieldRects: rects(siAll), siFieldRectPages: pages(siAll) } : {}),
        ...(blAll.length ? { blFieldRects: rects(blAll), blFieldRectPages: pages(blAll) } : {}),
      } satisfies SiBlCheck;
    });
  }

  /**
   * An SI box with no text, on a field with a default (the shipper: the company letterhead is a picture, with
   * no text to read): the default stands for it, as in the reader's own comparison.
   */
  static siDefault(region: TemplateRegion, read: { value: FieldValue; box: Located } | null): { value: FieldValue; box: Located } | null {
    if (read?.value.run.text.trim()) return read;
    const fallback = SI_BL_FIELDS.find(field => field.id === TemplateRules.fieldOf(region.label))?.si.defaultValue;
    const side = region.si;
    const box = read?.box ?? (side ? { page: side.page, rect: { x: side.x, y: side.y, width: side.width, height: side.height } } : undefined);
    if (!fallback || !box) return read;
    return { value: { run: { text: fallback, spans: [] }, page: box.page, located: [box] }, box };
  }

  /**
   * The field a region is on, from the name the admin gave it ("Notify party", "Gross", "Marks Logo"), or
   * "template" for a name of no field. A check's label is its region's name, then " · " and the rule's.
   */
  static fieldOf(label: string): string {
    const name = label.split(" · ")[0].trim();
    const field = SI_BL_FIELDS.find(entry => entry.label.toUpperCase() === name.toUpperCase());
    if (field) return field.id;
    return FIELD_NAMES.find(([pattern]) => pattern.test(name))?.[1] ?? "template";
  }

  /** A region with nothing to check yet would silently pass: its rules are listed for the admin instead. */
  static unfinished(region: TemplateRegion): string | null {
    if (!region.si && !region.bl) return "ยังไม่ได้คลุมกรอบ";
    if (!region.rules.length) return "ยังไม่ได้ตั้งกฎ";
    const misfit = region.rules.find(rule => !TemplateRules.fits(rule.kind, region));
    if (misfit) return `กฎ "${TemplateRules.rule(misfit.kind).label}" ต้องคลุม${TemplateRules.rule(misfit.kind).needs === "pair" ? "ทั้ง SI และ BL" : "กรอบ BL"}`;
    const empty = region.rules.find(rule => (rule.kind === "mustHave" || rule.kind === "mustNotHave") && !TemplateRules.words(rule.words).length);
    return empty ? `กฎ "${TemplateRules.rule(empty.kind).label}" ยังไม่ได้ใส่คำ` : null;
  }
}
