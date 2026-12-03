import type { ChecklistItem, CheckMethod, CustomerProfile, CustomerProfileInput, ForbiddenPhrase, HeadingRule } from "@/core/models/compare/customerProfile.model";
import { UserFacingError } from "@/core/errors/userFacingError";
import { checkMethods, HEADING_RULE_METHODS, SI_BL_CHECK_OPTIONS, SI_BL_FIELDS } from "./siBlFields";

export class InvalidCustomerProfileError extends UserFacingError {}

const LIMITS = { name: 150, items: 50, text: 200 };

/** Validation and auto-detection for customer check profiles; shared by the API and the compare page. */
export class CustomerProfileRules {
  private static textList(value: unknown, label: string): string[] {
    if (value === undefined || value === null) return [];
    if (!Array.isArray(value) || value.some(item => typeof item !== "string")) {
      throw new InvalidCustomerProfileError(`${label} ไม่ถูกต้อง`);
    }
    const items = [...new Set(value.map(item => item.replace(/\s+/g, " ").trim()).filter(Boolean))];
    if (items.length > LIMITS.items || items.some(item => item.length > LIMITS.text)) {
      throw new InvalidCustomerProfileError(`${label} ยาวเกินไป (สูงสุด ${LIMITS.items} รายการ รายการละ ${LIMITS.text} ตัวอักษร)`);
    }
    return items;
  }

  private static forbiddenList(value: unknown): ForbiddenPhrase[] {
    if (value === undefined || value === null) return [];
    const label = "ข้อความที่ BL ห้ามมี";
    if (!Array.isArray(value)) throw new InvalidCustomerProfileError(`${label} ไม่ถูกต้อง`);
    const known = new Set(SI_BL_FIELDS.map(field => field.id));
    const rules = value.map(item => {
      const rule = item as Partial<Record<keyof ForbiddenPhrase, unknown>> | null;
      const field = rule?.field ?? null;
      if (!rule || typeof rule.phrase !== "string" || (field !== null && (typeof field !== "string" || !known.has(field)))) {
        throw new InvalidCustomerProfileError(`${label} ไม่ถูกต้อง`);
      }
      return { field, phrase: rule.phrase.replace(/\s+/g, " ").trim() };
    }).filter(rule => rule.phrase);
    // The first spelling of a repeated rule is kept.
    const seen = new Set<string>();
    const unique = rules.filter(rule => {
      const key = `${rule.field ?? ""}|${rule.phrase.toUpperCase()}`;
      return !seen.has(key) && Boolean(seen.add(key));
    });
    if (unique.length > LIMITS.items || unique.some(rule => rule.phrase.length > LIMITS.text)) {
      throw new InvalidCustomerProfileError(`${label} ยาวเกินไป (สูงสุด ${LIMITS.items} รายการ รายการละ ${LIMITS.text} ตัวอักษร)`);
    }
    return unique;
  }

  /** Methods for the checks that run; "auto" is left out since it is the default. */
  private static methods(value: unknown, checks: string[]): Record<string, CheckMethod> {
    if (value === undefined || value === null) return {};
    if (typeof value !== "object" || Array.isArray(value)) throw new InvalidCustomerProfileError("วิธีตรวจไม่ถูกต้อง");
    const methods: Record<string, CheckMethod> = {};
    for (const [checkId, method] of Object.entries(value as Record<string, unknown>)) {
      const allowed = checkMethods(checkId).map(option => option.method);
      if (!SI_BL_CHECK_OPTIONS.some(option => option.id === checkId) || !allowed.includes(method as CheckMethod)) {
        throw new InvalidCustomerProfileError(`วิธีตรวจของหัวข้อ ${checkId} ไม่ถูกต้อง`);
      }
      if (method !== "auto" && checks.includes(checkId)) methods[checkId] = method as CheckMethod;
    }
    return methods;
  }

  private static headingRules(value: unknown): HeadingRule[] {
    if (value === undefined || value === null) return [];
    const label = "หัวข้อเพิ่มเติมจาก SI";
    if (!Array.isArray(value)) throw new InvalidCustomerProfileError(`${label} ไม่ถูกต้อง`);
    const allowed = HEADING_RULE_METHODS.map(option => option.method as string);
    const rules = value.map(item => {
      const rule = item as Partial<Record<keyof HeadingRule, unknown>> | null;
      if (!rule || typeof rule.title !== "string" || !allowed.includes(rule.method as string)) {
        throw new InvalidCustomerProfileError(`${label} ไม่ถูกต้อง`);
      }
      return { title: rule.title.replace(/\s+/g, " ").trim(), method: rule.method as HeadingRule["method"] };
    }).filter(rule => rule.title);
    const seen = new Set<string>();
    const unique = rules.filter(rule => !seen.has(rule.title.toUpperCase()) && Boolean(seen.add(rule.title.toUpperCase())));
    if (unique.length > LIMITS.items || unique.some(rule => rule.title.length > LIMITS.text)) {
      throw new InvalidCustomerProfileError(`${label} ยาวเกินไป`);
    }
    return unique;
  }

  private static checklist(value: unknown): ChecklistItem[] {
    if (value === undefined || value === null) return [];
    const label = "ข้อที่ต้องให้คนเช็ก";
    if (!Array.isArray(value)) throw new InvalidCustomerProfileError(`${label} ไม่ถูกต้อง`);
    const items = value.map(item => {
      const entry = item as Partial<Record<keyof ChecklistItem, unknown>> | null;
      if (!entry || typeof entry.title !== "string" || (entry.keywords !== undefined &&
        (!Array.isArray(entry.keywords) || entry.keywords.some(keyword => typeof keyword !== "string")))) {
        throw new InvalidCustomerProfileError(`${label} ไม่ถูกต้อง`);
      }
      const keywords = [...new Set(((entry.keywords ?? []) as string[]).map(keyword => keyword.replace(/\s+/g, " ").trim()).filter(Boolean))];
      return { title: entry.title.replace(/\s+/g, " ").trim(), keywords };
    }).filter(item => item.title);
    const seen = new Set<string>();
    const unique = items.filter(item => !seen.has(item.title.toUpperCase()) && Boolean(seen.add(item.title.toUpperCase())));
    if (unique.length > LIMITS.items || unique.some(item => item.title.length > LIMITS.text || item.keywords.length > 10 ||
      item.keywords.some(keyword => keyword.length > LIMITS.text))) {
      throw new InvalidCustomerProfileError(`${label} ยาวเกินไป`);
    }
    return unique;
  }

  /** Checklist as typed on the customers page, one item per line: "agent ปลายทาง: AGENCY, AGENT" (keywords after ":"). */
  static checklistFromText(text: string): ChecklistItem[] {
    return text.split(/\r?\n/).map(line => line.trim()).filter(Boolean).map(line => {
      const colon = line.indexOf(":");
      if (colon < 0) return { title: line, keywords: [] };
      return { title: line.slice(0, colon).trim(), keywords: line.slice(colon + 1).split(",").map(keyword => keyword.trim()).filter(Boolean) };
    }).filter(item => item.title);
  }

  static checklistToText(items: ChecklistItem[]): string {
    return items.map(item => item.keywords.length ? `${item.title}: ${item.keywords.join(", ")}` : item.title).join("\n");
  }

  /**
   * Forbidden wording as typed on the customers page, one rule per line: "TEL" (anywhere on the BL)
   * or "shipper: TEL" (only inside that box). The prefix counts as a box only when it names a known
   * field by id or label, so "TEL: 66" stays one phrase.
   */
  static forbiddenFromText(text: string): ForbiddenPhrase[] {
    return text.split(/\r?\n/).map(line => line.trim()).filter(Boolean).map(line => {
      const colon = line.indexOf(":");
      const prefix = colon > 0 ? line.slice(0, colon).trim().toLowerCase() : "";
      const field = SI_BL_FIELDS.find(candidate => candidate.id.toLowerCase() === prefix || candidate.label.toLowerCase() === prefix);
      return field ? { field: field.id, phrase: line.slice(colon + 1).trim() } : { field: null, phrase: line };
    }).filter(rule => rule.phrase);
  }

  static forbiddenToText(rules: ForbiddenPhrase[]): string {
    return rules.map(rule => rule.field ? `${rule.field}: ${rule.phrase}` : rule.phrase).join("\n");
  }

  static parse(payload: unknown): CustomerProfileInput {
    if (!payload || typeof payload !== "object") throw new InvalidCustomerProfileError("ข้อมูลไม่ถูกต้อง");
    const input = payload as Record<string, unknown>;
    const name = typeof input.name === "string" ? input.name.replace(/\s+/g, " ").trim() : "";
    if (!name) throw new InvalidCustomerProfileError("กรุณาระบุชื่อลูกค้า");
    if (name.length > LIMITS.name) throw new InvalidCustomerProfileError(`ชื่อลูกค้ายาวเกิน ${LIMITS.name} ตัวอักษร`);
    const id = input.id;
    if (id !== undefined && id !== null && (typeof id !== "number" || !Number.isInteger(id) || id <= 0)) {
      throw new InvalidCustomerProfileError("รหัสลูกค้าไม่ถูกต้อง");
    }
    const known = new Set(SI_BL_CHECK_OPTIONS.map(option => option.id));
    const checks = CustomerProfileRules.textList(input.checks, "รายการตรวจ");
    if (checks.some(check => !known.has(check))) throw new InvalidCustomerProfileError("มีรายการตรวจที่ระบบไม่รู้จัก");
    if (!checks.length) throw new InvalidCustomerProfileError("กรุณาเลือกอย่างน้อยหนึ่งรายการตรวจ");
    const ordered = SI_BL_CHECK_OPTIONS.map(option => option.id).filter(check => checks.includes(check));
    return {
      ...(typeof id === "number" ? { id } : {}),
      name,
      keywords: CustomerProfileRules.textList(input.keywords, "คำค้นหาลูกค้า"),
      checks: ordered,
      methods: CustomerProfileRules.methods(input.methods, ordered),
      headingRules: CustomerProfileRules.headingRules(input.headingRules),
      requiredPhrases: CustomerProfileRules.textList(input.requiredPhrases, "ข้อความที่ BL ต้องมี"),
      forbiddenPhrases: CustomerProfileRules.forbiddenList(input.forbiddenPhrases),
      checklist: CustomerProfileRules.checklist(input.checklist),
    };
  }

  private static normalize(text: string): string {
    return ` ${text.toUpperCase().replace(/[^A-Z0-9]+/g, " ").trim()} `;
  }

  /**
   * The profile whose keywords appear in the SI text. With several candidates, the one
   * matching the longest keyword wins (e.g. "HAOHUA VIETNAM" beats "HAOHUA").
   */
  static detect(profiles: CustomerProfile[], siText: string): CustomerProfile | null {
    const text = CustomerProfileRules.normalize(siText);
    const ranked = profiles.map(profile => ({
      profile,
      score: Math.max(0, ...profile.keywords.map(keyword => CustomerProfileRules.normalize(keyword))
        .filter(keyword => keyword.trim() && text.includes(keyword)).map(keyword => keyword.length)),
    })).filter(entry => entry.score > 0).sort((a, b) => b.score - a.score);
    return ranked[0]?.profile ?? null;
  }
}
