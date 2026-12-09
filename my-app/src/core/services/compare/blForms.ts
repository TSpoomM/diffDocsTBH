import type { BlCarrierModel, TaughtBlForm } from "@/core/models/compare/blForm.model";
import type { OcrPageModel } from "@/core/models/compare/ocrPage.model";
import type { BlFormTemplate } from "@/core/models/compare/siBlField.model";
import { UserFacingError } from "@/core/errors/userFacingError";
import { BL_CARRIERS, SI_BL_FIELDS } from "./siBlFields";

/** The fields a person can draw a box for when teaching a form, in form order. */
export const TEACHABLE_FIELDS = SI_BL_FIELDS.map(field => ({ id: field.id, label: field.label }));

/** Taught BL forms: turning them into reader templates, and telling which form a BL is. */
export class BlForms {
  private static escape(text: string): string {
    return text.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s*");
  }

  /** A template the reader applies when every keyword is on the BL (spacing and case ignored). */
  static template(form: TaughtBlForm): BlFormTemplate {
    const keywords = form.keywords.map(keyword => keyword.trim()).filter(Boolean);
    const detect = keywords.length ? new RegExp(`^${keywords.map(keyword => `(?=[\\s\\S]*${BlForms.escape(keyword)})`).join("")}`, "i") :
      /$^/;
    return { carrier: form.carrier, detect, page: form.page, boxes: form.boxes, taught: true };
  }

  private static text(pages: OcrPageModel[]): string {
    return pages.map(page => page.text).join("\n");
  }

  /** The taught form this BL is, if any (the one with the most keywords wins: it is the most specific). */
  static taught(pages: OcrPageModel[], forms: TaughtBlForm[]): TaughtBlForm | undefined {
    const text = BlForms.text(pages);
    return forms.filter(form => form.page <= pages.length && BlForms.template(form).detect.test(text))
      .sort((a, b) => b.keywords.length - a.keywords.length)[0];
  }

  /**
   * Words to start the keyword list with: printed lines on the first page that name a shipping
   * company ("HMM CO., LTD.", "… CONTAINER LINE"), longest first. The person edits them.
   */
  static suggestKeywords(pages: OcrPageModel[]): string[] {
    const company = /\b(LINES?|SHIPPING|MARITIME|CONTAINER|MARINE|NAVIGATION|EXPRESS|LOGISTICS|TRANSPORT)\b/i;
    const lines = (pages[0]?.textItems ?? []).map(item => item.text.trim().replace(/\s+/g, " "))
      .filter(text => text.length >= 6 && text.length <= 60 && text.includes(" ") && !text.includes("/") && company.test(text) && !/\d{3,}/.test(text) &&
        !/BILL OF LADING|SHIPPED|PORT OF|PLACE OF|NOTIFY|CONSIGNEE|SHIPPER|WWW\.|^\W*\(?\d|\bNO\b/i.test(text));
    const counted = new Map<string, number>();
    for (const line of lines) counted.set(line.toUpperCase(), (counted.get(line.toUpperCase()) ?? 0) + 1);
    const ranked = [...counted].sort((a, b) => b[1] - a[1] || b[0].length - a[0].length).map(([line]) => line);
    return ranked.filter((line, index) => !ranked.slice(0, index).some(other => other.includes(line))).slice(0, 2);
  }

  /** A taught form from a request body, checked field by field; the message says what to fix. */
  static parse(value: unknown): TaughtBlForm {
    const input = (value ?? {}) as Partial<Record<keyof TaughtBlForm, unknown>>;
    const carrier = typeof input.carrier === "string" ? input.carrier.trim().replace(/\s+/g, " ") : "";
    if (!carrier || carrier.length > 80) throw new UserFacingError("ใส่ชื่อสายเรือ (ไม่เกิน 80 ตัวอักษร)");
    const keywords = (Array.isArray(input.keywords) ? input.keywords : [])
      .map(keyword => typeof keyword === "string" ? keyword.trim().replace(/\s+/g, " ") : "").filter(Boolean);
    if (!keywords.length || keywords.length > 5 || keywords.some(keyword => keyword.length < 3 || keyword.length > 80)) {
      throw new UserFacingError("ใส่คำที่มีเฉพาะในฟอร์มนี้ 1-5 คำ แต่ละคำ 3-80 ตัวอักษร (เช่น ชื่อบริษัทสายเรือที่พิมพ์บนหัว BL)");
    }
    const page = Number(input.page);
    if (!Number.isInteger(page) || page < 1 || page > 20) throw new UserFacingError("หน้าที่วาดกรอบต้องเป็นเลขหน้า 1-20");
    const fields = new Set(TEACHABLE_FIELDS.map(field => field.id));
    const boxes: TaughtBlForm["boxes"] = {};
    const raw = input.boxes && typeof input.boxes === "object" ? input.boxes as Record<string, unknown> : {};
    for (const [id, rect] of Object.entries(raw)) {
      if (!fields.has(id)) throw new UserFacingError(`ไม่รู้จักหัวข้อ ${id}`);
      const { x, y, width, height } = (rect ?? {}) as Record<string, unknown>;
      const numbers = [x, y, width, height].map(Number);
      const [left, top, w, h] = numbers;
      if (numbers.some(number => !Number.isFinite(number)) || left < 0 || top < 0 || w < 0.005 || h < 0.005 ||
        left + w > 1.001 || top + h > 1.001) {
        throw new UserFacingError(`กรอบของ ${TEACHABLE_FIELDS.find(field => field.id === id)?.label ?? id} อยู่นอกหน้า`);
      }
      const round = (number: number) => Math.round(number * 10000) / 10000;
      boxes[id] = { x: round(left), y: round(top), width: round(w), height: round(h) };
    }
    if (!Object.keys(boxes).length) throw new UserFacingError("วาดกรอบอย่างน้อย 1 หัวข้อ");
    return { carrier, keywords, page, boxes };
  }

  /** Which form the BL is: a taught one first, then the carrier named most often among those the reader knows. */
  static carrier(pages: OcrPageModel[], forms: TaughtBlForm[] = []): BlCarrierModel {
    const taught = BlForms.taught(pages, forms);
    if (taught) return { name: taught.carrier, known: true, taught: true };
    const text = BlForms.text(pages);
    const best = BL_CARRIERS.map(carrier => ({ name: carrier.name, count: text.match(carrier.detect)?.length ?? 0 }))
      .filter(carrier => carrier.count > 0).sort((a, b) => b.count - a.count)[0];
    return { name: best?.name ?? null, known: Boolean(best), taught: false };
  }
}
