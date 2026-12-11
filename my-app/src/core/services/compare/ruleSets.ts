import type { RuleSetInput, RuleSetModel } from "@/core/models/compare/ruleSet.model";
import { UserFacingError } from "@/core/errors/userFacingError";
import { DocumentRules } from "./documentRules";

/** What the comparison knows when it picks rule sets: the SI's text and the BL form's carrier. */
export type RuleSetContext = { siText: string; carrier: string | null };

/** Ticks for one comparison: the general rules, and the wording the BL must carry. */
export type RuleSetTicks = { selected: string[]; phrases: string[] };

const squash = (text: string) => text.toUpperCase().replace(/[^A-Z0-9ก-๙]+/g, " ").trim();

/** Rules set once per carrier or customer, and how they turn into the ticks of one comparison. */
export class RuleSets {
  /** The sets for this comparison: its carrier's, then each customer whose words are in the SI. */
  static matching<T extends RuleSetInput>(sets: T[], context: RuleSetContext): T[] {
    const siText = ` ${squash(context.siText)} `;
    const carrier = context.carrier ? squash(context.carrier) : null;
    return [
      ...sets.filter(set => set.scope === "carrier" && carrier && squash(set.name) === carrier),
      ...sets.filter(set => set.scope === "customer" &&
        set.keywords.some(keyword => squash(keyword) && siText.includes(` ${squash(keyword)} `))),
    ];
  }

  /**
   * The general rules ticked by default, changed by each set in turn: a customer's comes after its
   * carrier's, so the customer has the last word. Rules the SI suggested (`kept`) stay as they are.
   */
  static ticks(sets: RuleSetInput[], kept: string[] = []): RuleSetTicks {
    const presets = DocumentRules.presets();
    const selected = new Set(DocumentRules.defaults(presets));
    for (const set of sets) {
      for (const id of set.on) selected.add(id);
      for (const id of set.off) selected.delete(id);
    }
    return { selected: [...selected, ...kept.filter(id => !presets.some(rule => rule.id === id))],
      phrases: [...new Set(sets.flatMap(set => set.phrases))] };
  }

  /** What a set saves from the ticks on screen: only how they differ from the defaults, so new defaults still reach it. */
  static fromTicks(selected: string[], phrasesText: string): Pick<RuleSetInput, "on" | "off" | "phrases"> {
    const presets = DocumentRules.presets();
    const defaults = DocumentRules.defaults(presets);
    const general = selected.filter(id => presets.some(rule => rule.id === id));
    return {
      on: general.filter(id => !defaults.includes(id)),
      off: defaults.filter(id => !general.includes(id)),
      phrases: phrasesText.split(/\r?\n/).map(line => line.trim()).filter(Boolean),
    };
  }

  /** The labels of a set's changes, for the line that says what it does. */
  static describe(set: RuleSetInput): string[] {
    const presets = DocumentRules.presets();
    const label = (id: string) => presets.find(rule => rule.id === id)?.label ?? id;
    return [...set.on.map(id => `✓ ${label(id)}`), ...set.off.map(id => `✗ ${label(id)}`),
      ...set.phrases.map(phrase => `BL ต้องมี: ${phrase}`)];
  }

  /** A set from a request body, checked field by field; the message says what to fix. */
  static parse(value: unknown): RuleSetInput {
    const input = (value ?? {}) as Partial<Record<keyof RuleSetInput, unknown>>;
    const scope = input.scope === "carrier" || input.scope === "customer" ? input.scope : null;
    if (!scope) throw new UserFacingError("เลือกว่าเป็นค่าของสายเรือหรือของลูกค้า");
    const text = (item: unknown) => typeof item === "string" ? item.trim().replace(/\s+/g, " ") : "";
    const list = (items: unknown) => (Array.isArray(items) ? items : []).map(text).filter(Boolean);
    const name = text(input.name);
    if (!name || name.length > 80) throw new UserFacingError("ใส่ชื่อสายเรือหรือลูกค้า (ไม่เกิน 80 ตัวอักษร)");
    const keywords = scope === "customer" ? list(input.keywords) : [];
    if (scope === "customer" && (!keywords.length || keywords.length > 5 || keywords.some(keyword => keyword.length < 3 || keyword.length > 80))) {
      throw new UserFacingError("ใส่คำที่อยู่ใน SI ของลูกค้านี้ 1-5 คำ แต่ละคำ 3-80 ตัวอักษร (เช่น ชื่อ consignee)");
    }
    const ids = new Set(DocumentRules.presets().map(rule => rule.id));
    const on = list(input.on);
    const off = list(input.off);
    const unknown = [...on, ...off].find(id => !ids.has(id));
    if (unknown) throw new UserFacingError(`ไม่รู้จักกฎ ${unknown}`);
    const phrases = list(input.phrases);
    if (phrases.length > 20 || phrases.some(phrase => phrase.length > 200)) throw new UserFacingError("ข้อความที่ BL ต้องมี ได้ไม่เกิน 20 ข้อความ ข้อความละไม่เกิน 200 ตัวอักษร");
    return { scope, name, keywords, on: [...new Set(on)], off: [...new Set(off)], phrases };
  }

  /** The set already saved for the same carrier or customer name, which saving replaces. */
  static same(sets: RuleSetModel[], input: RuleSetInput): RuleSetModel | undefined {
    return sets.find(set => set.scope === input.scope && squash(set.name) === squash(input.name));
  }
}
