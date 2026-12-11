import type { RegionRule, RegionRuleKind, TemplateRegion, TextIgnore } from "@/core/models/compare/blForm.model";
import type { SiBlChange, SiBlCheck, SiBlStatus } from "@/core/models/compare/siBl.model";
import type { FieldValue, Located, TextRun } from "@/core/models/compare/siBlField.model";
import { ExactTextService } from "./exactText.service";
import { SiBlValueService } from "./siBlValue.service";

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
  { kind: "mustHave", label: "BL กรอบนี้ต้องมีคำ…", description: "ทุกคำ / ข้อความที่ใส่ต้องอยู่ในกรอบ BL (ไม่สนตัวพิมพ์และเว้นวรรค)",
    needs: "bl", start: () => ({ kind: "mustHave", words: [] }) },
  { kind: "mustNotHave", label: "BL กรอบนี้ห้ามมีคำ…", description: "ถ้ากรอบ BL มีคำใดคำหนึ่ง ถือว่าผิด เช่น TEL / FAX ในช่อง Shipper",
    needs: "bl", start: () => ({ kind: "mustNotHave", words: [] }) },
  { kind: "empty", label: "BL กรอบนี้ต้องว่าง", description: "กรอบ BL ต้องไม่มีข้อความ",
    needs: "bl", start: () => ({ kind: "empty" }) },
  { kind: "manual", label: "ให้คนดูเอง", description: "ระบบชี้กรอบให้ดูทั้งสองฝั่ง คนตัดสินว่าถูกหรือผิด",
    needs: "any", start: () => ({ kind: "manual" }) },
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
        if (TemplateRules.folded(blText, rule.ignore).includes(TemplateRules.folded(siText, rule.ignore))) return { status: "matched" };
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
      if (status === "conflict" && TemplateRules.scanned(reading.bl) && (rule.kind === "same" || rule.kind === "contains")) {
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
