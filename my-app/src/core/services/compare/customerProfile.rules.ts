import type { CustomerProfile, CustomerProfileInput } from "@/core/models/compare/customerProfile.model";
import { UserFacingError } from "@/core/errors/userFacingError";
import { SI_BL_CHECK_OPTIONS } from "./siBlFields";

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
    return {
      ...(typeof id === "number" ? { id } : {}),
      name,
      keywords: CustomerProfileRules.textList(input.keywords, "คำค้นหาลูกค้า"),
      checks: SI_BL_CHECK_OPTIONS.map(option => option.id).filter(check => checks.includes(check)),
      requiredPhrases: CustomerProfileRules.textList(input.requiredPhrases, "ข้อความที่ BL ต้องมี"),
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
