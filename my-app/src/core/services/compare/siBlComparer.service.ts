import type { OcrPageModel, PageRect } from "@/core/models/compare/ocrPage.model";
import type { SiBlCheck, SiBlResult, SiBlStatus } from "@/core/models/compare/siBl.model";

type Rule = {
  id: string;
  label: string;
  source: RegExp;
  target?: RegExp;
  targetLabel?: RegExp;
  targetText?: RegExp;
  clean?: (value: string) => string;
};
type TextItem = NonNullable<OcrPageModel["textItems"]>[number];
type Found = { value: string; page: number; rects: PageRect[] };

class SiBlNormalizer {
  static compact(value: string): string {
    return value.toUpperCase().replace(/[^A-Z0-9]/g, "");
  }

  static number(value: string): string {
    return String(Number(value.replace(/[^\d.]/g, "")));
  }

  static vessel(value: string): string {
    return SiBlNormalizer.compact(value).replace(/V(?=\d{3,}[A-Z]?$)/, "");
  }

  static originals(value: string): string {
    return ({ ONE: "1", TWO: "2", THREE: "3" } as Record<string, string>)[value.toUpperCase()] ?? value;
  }
}

export class SiBlComparerService {
  private readonly rules: Rule[] = [
  { id: "consignee", label: "Consignee", source: /CONSIGNEE\s*:\s*(TO\s+ORDER)/i, target: /(TO\s+ORDER)/i, targetLabel: /^CONSIGNEE$/i, targetText: /CONSIGNEE\s*:?\s*(TO\s+ORDER)/i },
  { id: "notify", label: "Notify party", source: /NOTIFY\s*:\s*(.*?)\s+PORT\s+OF\s+LOADING\s*:/i },
  { id: "loading", label: "Port of loading", source: /PORT\s+OF\s+LOADING\s*:\s*([A-Z ]+,\s*THAILAND)/i },
  { id: "vessel", label: "Vessel / voyage", source: /PER\s*:\s*([A-Z][A-Z\s]+V?\.?\s*\d+[A-Z])/i, clean: SiBlNormalizer.vessel },
  { id: "destination", label: "Destination", source: /DESTINATION\s*:\s*([A-Z ]+,\s*CHINA)/i },
  { id: "freight", label: "Freight term", source: /FREIGHT\s+TERM\s*:\s*(PREPAID|COLLECT)/i, target: /FREIGHT\s+(PREPAID|COLLECT)/i },
  { id: "onboard", label: "On board date", source: /B\/LS\s+TO\s+SHOW\s+["“]?ON\s*-?\s*BOARD["”]?\s+DATE\s*:\s*(\d\s*\d?\s+[A-Z]{3}\s+\d{4})/i, target: /(\d{1,2}\s+[A-Z]{3}\s+\d{4})/i, targetLabel: /^DATE\s+LADEN\s+ON\s+BOARD$/i, targetText: /DATE\s+LADEN\s+ON\s+BOARD\s*:?\s*(\d{1,2}\s+[A-Z]{3}\s+\d{4})/i, clean: SiBlNormalizer.compact },
  { id: "product", label: "Goods description", source: /(MIXTURES\s+OF\s+NATURAL\s+RUBBER\s+AND\s+SYNTHETIC\s+RUBBER)/i },
  { id: "composition", label: "Rubber composition", source: /(97\.5\s*%\s*STR\s*20\s*\+\s*2\.5\s*%\s*SBR\s*1502)/i },
  { id: "unitGross", label: "Gross weight per unit", source: /GROSS\s+WEIGHT\s*:\s*([\d,.]+\s*KGS)/i },
  { id: "unitNet", label: "Net weight per unit", source: /NETT\s+WEIGHT\s*:\s*([\d,.]+\s*KGS)/i },
  { id: "marks", label: "Marks / product of Thailand", source: /(H6\s+PRODUCT\s+OF\s+THAILAND)/i },
  { id: "units", label: "Shrinkwrapped units", source: /(\d+\s+SHRINKWRAPPED\s+UNITS)/i },
  { id: "quantity", label: "Quantity (MTS)", source: /QUANTITY\s*:\s*([\d,.]+\s*MTS)/i, target: /QUANTITY\s*:\s*([\d,.]+\s*MTS)/i },
  { id: "origin", label: "Origin", source: /ORIGIN\s*:\s*(THAILAND)/i, target: /ORIGIN\s*:\s*([A-Z]+)/i },
  { id: "packing", label: "Packing per unit", source: /PACKING\s*:\s*([\d,.]+\s*KGS\s+PER\s+SHRINKWRAPPED\s+UNIT)/i },
  { id: "net", label: "Net weight (KGS)", source: /N\.W\.\s*:\s*([\d,.]+)\s*KGS/i, target: /N\.W\.\s*:\s*([\d,.]+)\s*KGS/i, clean: SiBlNormalizer.number },
  { id: "gross", label: "Gross weight (KGS)", source: /G\.W\.\s*:\s*([\d,.]+)\s*KGS/i, target: /G\.W\.\s*:\s*([\d,.]+)\s*KGS/i, clean: SiBlNormalizer.number },
  { id: "bales", label: "Total bales", source: /TOTAL\s*:\s*([\d,.]+)\s*BALES/i, target: /([\d,.]+)\s*BALES/i, clean: SiBlNormalizer.number },
  { id: "originals", label: "Original B/L copies", source: /B\/LS\s+SIGNED\s*:\s*(THREE|TWO|ONE|\d+)/i, target: /\[(\d+)\]\s*ORIGINAL\s+BILLS/i, clean: SiBlNormalizer.originals },
  { id: "booking", label: "Booking number", source: /BOOKING\s+NO\.?\s*(SGZG\d+)/i },
  { id: "phone", label: "Notify phone numbers", source: /TEL\s*:\s*(\d+\s*\/\s*\d+)/i },
  ];

  private rect(item: TextItem): PageRect {
    return {
      x: Math.max(0, Math.min(1, item.x)),
      y: Math.max(0, Math.min(1, item.y)),
      width: Math.max(0.005, Math.min(1 - item.x, item.width ?? item.text.length * 0.007)),
      height: Math.max(0.008, Math.min(0.08, item.height ?? 0.016)),
    };
  }

  private locateItems(items: TextItem[], value: string): PageRect[] {
    const needle = SiBlNormalizer.compact(value);
    const parts = items.map(item => SiBlNormalizer.compact(item.text));
    const joined = parts.join("");
    const start = joined.indexOf(needle);
    if (!needle || start < 0) return [];
    const end = start + needle.length;
    let offset = 0;
    return items.flatMap((item, index) => {
      const from = offset;
      offset += parts[index].length;
      return from < end && offset > start ? [this.rect(item)] : [];
    });
  }

  private locate(page: OcrPageModel, value: string): PageRect[] {
    return this.locateItems(page.textItems ?? [], value);
  }

  private find(pages: OcrPageModel[], pattern: RegExp): Found | null {
  for (const page of pages) {
    const match = page.text.match(pattern);
    if (match) {
      const value = match[1] ?? match[0];
      return { value, page: page.page, rects: this.locate(page, value) };
    }
  }
  return null;
}

  private findValue(pages: OcrPageModel[], expected: string, clean: (value: string) => string): Found | null {
  const needle = clean(expected);
  if (!needle) return null;
  let unlocated: Found | null = null;
  for (const page of pages) {
    if (clean(page.text).includes(needle)) {
      const found = { value: expected, page: page.page, rects: this.locate(page, expected) };
      if (found.rects.length) return found;
      unlocated ??= found;
    }
  }
  return unlocated;
}

  private findBelow(pages: OcrPageModel[], labelPattern: RegExp, valuePattern: RegExp) {
  for (const page of pages) {
    const items = page.textItems ?? [];
    for (const label of items.filter(item => labelPattern.test(item.text))) {
      const candidates = items.filter(item => item.y > label.y + 0.003 && item.y < label.y + 0.06 &&
        item.x >= label.x - 0.015 && item.x < label.x + 0.32);
      const ys = [...new Set(candidates.map(item => Math.round(item.y * 1000)))].sort((a, b) => a - b);
      for (const y of ys) {
        const row = candidates.filter(item => Math.abs(item.y * 1000 - y) < 2).sort((a, b) => a.x - b.x);
        const line = row.map(item => item.text).join(" ");
        const match = line.match(valuePattern);
        if (match) {
          const value = match[1] ?? match[0];
          return { value, page: page.page, rects: this.locateItems(row, value) };
        }
      }
    }
  }
  return null;
}

  private findRight(pages: OcrPageModel[], labelPattern: RegExp) {
  for (const page of pages) {
    const items = page.textItems ?? [];
    for (const label of items.filter(item => labelPattern.test(item.text))) {
      const values = items.filter(item => item.x > label.x + 0.08 && item.x < label.x + 0.5 && Math.abs(item.y - label.y) < 0.004)
        .sort((a, b) => a.x - b.x);
      if (values.length) return { value: values.map(item => item.text).join(" "), page: page.page,
        rects: values.map(item => this.rect(item)) };
    }
  }
  return null;
}

  private findLabel(pages: OcrPageModel[], pattern: RegExp): Found | null {
    for (const page of pages) {
      const item = page.textItems?.find(candidate => pattern.test(candidate.text));
      if (item) return { value: item.text, page: page.page, rects: [this.rect(item)] };
    }
    return null;
  }

  compare(si: OcrPageModel[], bl: OcrPageModel[]): SiBlResult {
    const checks: SiBlCheck[] = [];
    for (const rule of this.rules) {
      const source = this.find(si, rule.source);
      if (!source) continue;
      const clean = rule.clean ?? SiBlNormalizer.compact;
      const target = rule.targetLabel && rule.target ? this.findBelow(bl, rule.targetLabel, rule.target) ?? (rule.targetText ? this.find(bl, rule.targetText) : null)
        : rule.target ? this.find(bl, rule.target) : null;
      const actual = rule.target ? null : this.findValue(bl, source.value, clean);
      let status: SiBlStatus = actual ? "matched" : "missing";
      if (!actual && target) status = clean(target.value) === clean(source.value) ? "matched" : "conflict";
      if (!actual && rule.targetLabel && !target) status = "review";
      const reviewAnchor = status === "review" && rule.targetLabel ? this.findLabel(bl, rule.targetLabel) : null;
      const blMatch = actual ?? (status === "matched" ? target : null);
      const locatedMatch = status === "matched" && source.rects.length > 0 && Boolean(blMatch?.rects.length);
      checks.push({
        id: rule.id, label: rule.label, expected: source.value.trim(), actual: target?.value.trim() ?? (actual ? source.value.trim() : ""),
        status, siPage: source.page, blPage: actual?.page ?? target?.page ?? reviewAnchor?.page ?? (status === "review" ? bl[0]?.page : null) ?? null,
        siRects: (status === "matched" && locatedMatch) || status === "missing" || status === "review" ? source.rects : undefined,
        blRects: status === "matched" && locatedMatch ? blMatch?.rects : status === "conflict" ? target?.rects : status === "review" ?
          (target?.rects.length ? target.rects : reviewAnchor?.rects ?? [{ x: 0.01, y: 0.01, width: 0.98, height: 0.98 }]) : undefined,
        note: status === "review" ? "อ่านค่าจากช่อง BL ไม่ได้ โปรดตรวจด้วยคน" :
          status === "matched" && !locatedMatch ? "ข้อความตรงกัน แต่ระบุตำแหน่งบน PDF ได้ไม่ครบทั้งสองฝั่ง" : undefined,
      });
    }
    const emails = [...new Set(si.flatMap(page => page.text.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi) ?? []))];
    emails.forEach((email, index) => {
      const blMatch = this.findValue(bl, email, SiBlNormalizer.compact);
      const siMatch = this.findValue(si, email, SiBlNormalizer.compact);
      const locatedMatch = Boolean(siMatch?.rects.length && blMatch?.rects.length);
      checks.push({ id: `email-${index}`, label: `Email ${index + 1}`, expected: email,
        actual: blMatch ? email : "", status: blMatch ? "matched" : "missing", siPage: siMatch?.page ?? 1, blPage: blMatch?.page ?? null,
        siRects: blMatch && !locatedMatch ? undefined : siMatch?.rects,
        blRects: locatedMatch ? blMatch?.rects : undefined,
        note: blMatch && !locatedMatch ? "ข้อความตรงกัน แต่ระบุตำแหน่งบน PDF ได้ไม่ครบทั้งสองฝั่ง" : undefined });
    });
    const references = this.findLabel(bl, /EXPORT\s+REFERENCES/i);
    for (const [id, label, pattern] of [
      ["invoice", "Custom invoice", /CUSTOM\s+INVOICE/i],
      ["delivery", "Delivery number", /DELIVERY\s+NO/i],
      ["branch", "Branch reference", /BRANCH\s+REF/i],
    ] as const) {
      const source = this.findRight(si, pattern);
      if (source) checks.push({ id, label, expected: source.value, actual: "", status: "review", siPage: source.page,
        blPage: references?.page ?? bl[0]?.page ?? null, siRects: source.rects,
        blRects: references?.rects ?? [{ x: 0.01, y: 0.01, width: 0.98, height: 0.98 }],
        note: "ข้อมูลภายใน SI: ตรวจช่องอ้างอิงใน BL และยืนยันว่าต้องแสดงหรือไม่" });
    }
    return { checks, siPages: si.length, blPages: bl.length };
  }
}
