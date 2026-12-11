import type { BlCarrierModel, RegionRule, RegionSide, TaughtBlForm, TemplateRegion, TemplateSample, TextIgnore } from "@/core/models/compare/blForm.model";
import { MAX_MORE_BOXES } from "@/core/models/compare/blForm.model";
import type { OcrPageModel } from "@/core/models/compare/ocrPage.model";
import type { BlFormTemplate, TaughtBox } from "@/core/models/compare/siBlField.model";
import { UserFacingError } from "@/core/errors/userFacingError";
import { BL_CARRIERS, BL_FORM_TEMPLATES, SI_BL_FIELDS } from "./siBlFields";
import { REGION_RULES, TemplateRules } from "./templateRules";

/** The fields a person can draw a box for when teaching a form, in form order. */
export const TEACHABLE_FIELDS = SI_BL_FIELDS.map(field => ({ id: field.id, label: field.label }));

const squash = (text: string) => text.toUpperCase().replace(/[^A-Z0-9]+/g, " ").trim();

/**
 * Carrier templates ("แม่แบบสายเรือ"): turning them into reader templates, telling which one a BL is,
 * and checking one sent to be saved.
 */
export class BlForms {
  private static escape(text: string): string {
    return text.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s*");
  }

  /** A regex that holds when every keyword is in the text (spacing and case ignored); never without keywords. */
  private static allOf(keywords: string[]): RegExp {
    const words = keywords.map(keyword => keyword.trim()).filter(Boolean);
    return words.length ? new RegExp(`^${words.map(keyword => `(?=[\\s\\S]*${BlForms.escape(keyword)})`).join("")}`, "i") : /$^/;
  }

  /** A template the reader applies when every keyword is on the BL. */
  static template(form: TaughtBlForm): BlFormTemplate {
    return { carrier: form.carrier, detect: BlForms.allOf(form.keywords), page: form.page, boxes: form.boxes, taught: true };
  }

  private static text(pages: OcrPageModel[]): string {
    return pages.map(page => page.text).join("\n");
  }

  /** The carrier the reader knows without being taught: named on the BL (ONE…), or a printed form it has boxes for (KMTC). */
  private static builtIn(text: string): { name: string; known: boolean } | null {
    const best = BL_CARRIERS.map(carrier => ({ name: carrier.name, count: text.match(carrier.detect)?.length ?? 0 }))
      .filter(carrier => carrier.count > 0).sort((a, b) => b.count - a.count)[0];
    if (best) return { name: best.name, known: true };
    // A form whose boxes are known by position but whose scans OCR cannot read reliably (KMTC): named,
    // but its doubtful values still go to a person.
    const located = BL_FORM_TEMPLATES.find(template => template.detect.test(text));
    return located ? { name: located.carrier, known: false } : null;
  }

  /** True when two names are the same carrier ("Evergreen" / "EVERGREEN"). */
  static sameCarrier(a: string, b: string): boolean {
    return squash(a) === squash(b);
  }

  /** True for a carrier the reader recognises by itself, whose template needs no keywords. */
  static isBuiltIn(carrier: string): boolean {
    return [...BL_CARRIERS.map(entry => entry.name), ...BL_FORM_TEMPLATES.map(entry => entry.carrier)]
      .some(name => squash(name) === squash(carrier));
  }

  /**
   * The template this BL is, if any: one whose keywords are all on the BL (the one with the most keywords
   * wins: it is the most specific), else one without keywords named after the carrier the reader recognises.
   */
  static taught(pages: OcrPageModel[], forms: TaughtBlForm[]): TaughtBlForm | undefined {
    const text = BlForms.text(pages);
    const fits = (form: TaughtBlForm) => Object.values(form.boxes).every(box => (box.page ?? form.page) <= pages.length);
    const byKeywords = forms.filter(form => form.keywords.length && fits(form) && BlForms.allOf(form.keywords).test(text))
      .sort((a, b) => b.keywords.length - a.keywords.length)[0];
    if (byKeywords) return byKeywords;
    const named = BlForms.builtIn(text)?.name;
    return named ? forms.find(form => !form.keywords.length && fits(form) && squash(form.carrier) === squash(named)) : undefined;
  }

  /** True when a person can redraw this check's box on the BL ("ระบบดูผิดช่อง"). */
  static teachable(checkId: string): boolean {
    return TEACHABLE_FIELDS.some(field => field.id === checkId);
  }

  /**
   * The template to start from when an admin teaches from a sample: the one this BL already is (kept
   * whole, so saving updates it), else the boxes of the built-in form it matches, else a template named
   * after the carrier the reader recognises, else nothing. A template with BL boxes replaces a built-in
   * form, so the built-in boxes must come along or they would be lost.
   */
  static starting(pages: OcrPageModel[], forms: TaughtBlForm[]): TaughtBlForm | null {
    const taught = BlForms.taught(pages, forms);
    if (taught) return taught;
    const text = BlForms.text(pages);
    const located = BL_FORM_TEMPLATES.find(template => template.detect.test(text));
    if (located) {
      const boxes = Object.fromEntries(Object.entries(located.boxes).filter(([id]) => BlForms.teachable(id)));
      return { carrier: located.carrier, keywords: [], page: located.page, boxes };
    }
    const named = BlForms.builtIn(text);
    return named ? { carrier: named.name, keywords: [], page: 1, boxes: {} } : null;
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

  /**
   * Words to recognise the sample SI's layout by: the form's own printed title ("SHIPPING INSTRUCTION")
   * and the company name at the top of page 1 (the letterhead of the customer who wrote it).
   */
  static suggestSiKeywords(pages: OcrPageModel[]): string[] {
    const items = (pages[0]?.textItems ?? []).filter(item => item.y < 0.25)
      .map(item => item.text.trim().replace(/\s+/g, " ")).filter(text => text.length >= 6 && text.length <= 60 && !/\d{3,}|@|WWW\./i.test(text));
    const title = items.find(text => /SHIPPING\s+INSTRUCTION/i.test(text));
    const company = items.find(text => /\b(CO\.?,?\s*LTD|COMPANY|LIMITED|CORPORATION|INC\.?|PUBLIC)\b/i.test(text));
    return [...new Set([title, company].filter((text): text is string => Boolean(text)).map(text => text.toUpperCase()))];
  }

  private static words(value: unknown, what: string, min: number): string[] {
    const words = (Array.isArray(value) ? value : []).map(word => typeof word === "string" ? word.trim().replace(/\s+/g, " ") : "").filter(Boolean);
    if (words.length < min || words.length > 5 || words.some(word => word.length < 3 || word.length > 80)) {
      throw new UserFacingError(`ใส่${what} ${min}-5 คำ แต่ละคำ 3-80 ตัวอักษร`);
    }
    return [...new Set(words)];
  }

  /** One drawn box from a request: on the page, with its page and its title anchor when given. */
  private static box(rect: unknown, what: string, needPage: boolean): TaughtBox {
    const round = (number: number) => Math.round(number * 10000) / 10000;
    const { x, y, width, height, page, anchor } = (rect ?? {}) as Record<string, unknown>;
    const numbers = [x, y, width, height].map(Number);
    const [left, top, w, h] = numbers;
    if (numbers.some(number => !Number.isFinite(number)) || left < 0 || top < 0 || w < 0.005 || h < 0.005 ||
      left + w > 1.001 || top + h > 1.001) {
      throw new UserFacingError(`กรอบ${what}อยู่นอกหน้า`);
    }
    const box: TaughtBox = { x: round(left), y: round(top), width: round(w), height: round(h) };
    if (page !== undefined || needPage) {
      if (!Number.isInteger(page) || (page as number) < 1 || (page as number) > 20) throw new UserFacingError(`หน้าของกรอบ${what}ต้องเป็นเลขหน้า 1-20`);
      box.page = page as number;
    }
    if (anchor && typeof anchor === "object") {
      const { text, x: ax, y: ay } = anchor as Record<string, unknown>;
      if (typeof text === "string" && text.trim() && text.length <= 80 && [ax, ay].every(n => Number.isFinite(Number(n)) && Number(n) >= 0 && Number(n) <= 1)) {
        box.anchor = { text: text.trim(), x: round(Number(ax)), y: round(Number(ay)) };
      }
    }
    return box;
  }

  /** The reader's boxes of a form taught before templates: field id to its box on the BL. */
  private static boxes(value: unknown): Record<string, TaughtBox> {
    const fields = new Set(TEACHABLE_FIELDS.map(field => field.id));
    const raw = value && typeof value === "object" ? value as Record<string, unknown> : {};
    return Object.fromEntries(Object.entries(raw).map(([id, rect]) => {
      if (!fields.has(id)) throw new UserFacingError(`ไม่รู้จักหัวข้อ ${id}`);
      return [id, BlForms.box(rect, ` BL ของ ${TEACHABLE_FIELDS.find(field => field.id === id)?.label ?? id} `, false)];
    }));
  }

  /** One rule of a region from a request, with its settings checked. */
  private static rule(value: unknown, label: string): RegionRule {
    const raw = (value ?? {}) as Record<string, unknown>;
    const kind = REGION_RULES.find(rule => rule.kind === raw.kind)?.kind;
    if (!kind) throw new UserFacingError(`กฎของ "${label}" ไม่รู้จักแบบ ${String(raw.kind)}`);
    const ignore = (input: unknown): TextIgnore => {
      const flags = (input ?? {}) as Record<string, unknown>;
      return { ...flags.space === true && { space: true }, ...flags.punctuation === true && { punctuation: true }, ...flags.case === true && { case: true } };
    };
    switch (kind) {
      case "same":
      case "contains":
        return { kind, ignore: ignore(raw.ignore) };
      case "number":
      case "date":
        return { kind, sameFormat: raw.sameFormat === true };
      case "mustHave":
      case "mustNotHave": {
        const words = [...new Set((Array.isArray(raw.words) ? raw.words : [])
          .map(word => typeof word === "string" ? word.trim().replace(/\s+/g, " ") : "").filter(Boolean))];
        if (!words.length || words.length > 20 || words.some(word => word.length > 200)) {
          throw new UserFacingError(`กฎ "${REGION_RULES.find(rule => rule.kind === kind)?.label}" ของ "${label}" ใส่คำ 1-20 คำ คำละไม่เกิน 200 ตัวอักษร`);
        }
        return { kind, words };
      }
      default:
        return { kind };
    }
  }

  /**
   * A side's continuation boxes from a request: each on its own page after the first box's page, at most
   * MAX_MORE_BOXES. None without a first box.
   */
  private static moreBoxes(value: unknown, first: RegionSide | undefined, what: string): RegionSide[] {
    if (value == null) return [];
    if (!Array.isArray(value) || value.length > MAX_MORE_BOXES) throw new UserFacingError(`กรอบต่อหน้าของ ${what} มีได้ไม่เกิน ${MAX_MORE_BOXES} กรอบ`);
    if (!value.length) return [];
    if (!first) throw new UserFacingError(`${what}: คลุมกรอบแรกก่อนจึงจะมีกรอบต่อหน้าได้`);
    const boxes = value.map(entry => BlForms.box(entry, ` ${what} (ต่อหน้า) `, true) as RegionSide);
    const pages = boxes.map(box => box.page);
    if (pages.some(page => page <= first.page) || new Set(pages).size !== pages.length) {
      throw new UserFacingError(`${what}: กรอบต่อหน้าต้องอยู่หน้าหลังกรอบแรก หน้าละกรอบ`);
    }
    return boxes.sort((a, b) => a.page - b.page);
  }

  /** The regions of a template from a request: each named, covered, with rules that fit what was covered. */
  private static regions(value: unknown): TemplateRegion[] {
    const list = Array.isArray(value) ? value : [];
    if (list.length > 80) throw new UserFacingError("แม่แบบหนึ่งมีได้ไม่เกิน 80 กรอบ");
    const ids = new Set<string>();
    return list.map((entry, index) => {
      const raw = (entry ?? {}) as Record<string, unknown>;
      const label = typeof raw.label === "string" ? raw.label.trim().replace(/\s+/g, " ") : "";
      if (!label || label.length > 80) throw new UserFacingError(`ตั้งชื่อกรอบที่ ${index + 1} (ไม่เกิน 80 ตัวอักษร)`);
      const id = typeof raw.id === "string" && /^[\w-]{1,40}$/.test(raw.id) && !ids.has(raw.id) ? raw.id : `r${index + 1}`;
      ids.add(id);
      const region: TemplateRegion = { id, label, rules: [] };
      if (raw.si) region.si = BlForms.box(raw.si, ` SI ของ "${label}" `, true) as RegionSide;
      if (raw.bl) region.bl = BlForms.box(raw.bl, ` BL ของ "${label}" `, true) as RegionSide;
      for (const side of ["si", "bl"] as const) {
        const key = side === "si" ? "siMore" : "blMore";
        const more = BlForms.moreBoxes(raw[key], region[side], `${side.toUpperCase()} ของ "${label}"`);
        if (more.length) region[key] = more;
      }
      if (!Array.isArray(raw.rules) || raw.rules.length > 10) throw new UserFacingError(`กฎของ "${label}" มีได้ 1-10 ข้อ`);
      region.rules = raw.rules.map(rule => BlForms.rule(rule, label));
      const problem = TemplateRules.unfinished(region);
      if (problem) throw new UserFacingError(`"${label}": ${problem}`);
      return region;
    });
  }

  /** A template from a request body, checked part by part; the message says what to fix. */
  static parse(value: unknown): TaughtBlForm {
    const input = (value ?? {}) as Partial<Record<keyof TaughtBlForm, unknown>>;
    const carrier = typeof input.carrier === "string" ? input.carrier.trim().replace(/\s+/g, " ") : "";
    if (!carrier || carrier.length > 80) throw new UserFacingError("ใส่ชื่อสายเรือ (ไม่เกิน 80 ตัวอักษร)");
    const builtIn = BlForms.isBuiltIn(carrier);
    const keywords = BlForms.words(input.keywords,
      builtIn ? "คำที่มีเฉพาะใน BL ของสายนี้ (ไม่ใส่ก็ได้ ระบบรู้จักสายนี้จากชื่อ)" : "คำที่มีเฉพาะใน BL ของสายนี้ เช่น ชื่อบริษัทสายเรือที่พิมพ์บนหัว BL", builtIn ? 0 : 1);
    const page = Number(input.page ?? 1);
    if (!Number.isInteger(page) || page < 1 || page > 20) throw new UserFacingError("หน้าที่วาดกรอบต้องเป็นเลขหน้า 1-20");
    const form: TaughtBlForm = { carrier, keywords, page, boxes: BlForms.boxes(input.boxes) };
    const siKeywords = BlForms.words(input.siKeywords, "คำที่ใช้จำหน้าตา SI ตัวอย่าง (ไม่ใส่ก็ได้)", 0);
    if (siKeywords.length) form.siKeywords = siKeywords;
    const regions = BlForms.regions(input.regions);
    if (regions.length) form.regions = regions;
    const sample = BlForms.sample(input.sample);
    if (sample) form.sample = sample;
    if (!Object.keys(form.boxes).length && !regions.length) throw new UserFacingError("แม่แบบยังว่าง: คลุมกรอบอย่างน้อย 1 กรอบ แล้วตั้งกฎ");
    return form;
  }

  /** The sample files a template was taught on: two PDF paths inside the sample folder, else none. */
  private static sample(value: unknown): TemplateSample | undefined {
    const input = (value ?? {}) as Partial<Record<keyof TemplateSample, unknown>>;
    const path = (entry: unknown) => typeof entry === "string" && entry.length <= 300 && /\.pdf$/i.test(entry) &&
      !entry.split(/[\\/]/).includes("..") && !/^([a-z]:|[\\/])/i.test(entry) ? entry : null;
    const si = path(input.si);
    const bl = path(input.bl);
    return si && bl ? { si, bl } : undefined;
  }

  /** True when the SI looks like the template's sample SI: it carries every SI keyword (none given: any SI). */
  static siLooksLikeSample(pages: OcrPageModel[], form: TaughtBlForm): boolean {
    return !form.siKeywords?.length || BlForms.allOf(form.siKeywords).test(BlForms.text(pages));
  }

  /** Which form the BL is: a taught one first, then the carrier named most often among those the reader knows. */
  static carrier(pages: OcrPageModel[], forms: TaughtBlForm[] = []): BlCarrierModel {
    const text = BlForms.text(pages);
    const builtIn = BlForms.builtIn(text);
    const taught = BlForms.taught(pages, forms);
    // A template found by its keywords is a form someone taught; one found by the carrier's name is
    // only as known as the reader's own form for it (KMTC's scans stay doubtful).
    if (taught) return { name: taught.carrier, known: taught.keywords.length ? true : builtIn?.known ?? false, taught: true };
    return { name: builtIn?.name ?? null, known: builtIn?.known ?? false, taught: false };
  }
}
