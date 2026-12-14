import type { RegionRule, RegionSide, TaughtBlForm, TemplateRegion } from "@/core/models/compare/blForm.model";
import type { OcrPageModel, PageRect } from "@/core/models/compare/ocrPage.model";
import type { Segment } from "@/core/models/compare/siBlField.model";
import type { SiBlCheck } from "@/core/models/compare/siBl.model";
import { BlForms } from "./blForms";
import { CarrierTemplateService } from "./carrierTemplate.service";
import { SiBlComparerService } from "./siBlComparer.service";
import { COMPANY_SHIPPER, SI_BL_FIELDS } from "./siBlFields";

/** Space left around the words a box was drawn from, so a slightly longer value next time still falls inside. */
const PAD_X = 0.006;
const PAD_Y = 0.003;

/** A gap this wide between rects means another column (a SI with consignee and notify side by side). */
const COLUMN_GAP = 0.04;

/** Parties are boxes of several lines that end where the next title starts. */
const PARTIES = new Set(["shipper", "consignee", "notify"]);

/** Values copied from the SI onto the BL; the reader's other checks (totals, notations built from several fields) are not. */
const COPIED = new Set([...SI_BL_FIELDS.filter(field => field.kind).map(field => field.id), "marks", "description"]);

/**
 * Text rules tried on a text field, strictest first: the draft keeps the first that passes on the sample,
 * which should be an accepted BL, so the template starts as strict as that carrier's accepted BLs allow.
 */
const TEXT_RULES: RegionRule[] = [
  { kind: "same", ignore: {} },
  { kind: "same", ignore: { space: true } },
  { kind: "same", ignore: { space: true, punctuation: true } },
  { kind: "same", ignore: { space: true, punctuation: true, case: true } },
  { kind: "contains", ignore: { space: true, punctuation: true, case: true } },
];

/**
 * A first draft of a carrier template from one sample SI and its accepted BL, for an admin to check and
 * correct in the editor: every value the reader pairs on both documents becomes a region covering it on each
 * side, with the strictest rule that passes on the sample. Nothing is saved here.
 */
export class TemplateDraft {
  private static union(rects: PageRect[]): PageRect | null {
    if (!rects.length) return null;
    const x = Math.max(0, Math.min(...rects.map(rect => rect.x)) - PAD_X);
    const y = Math.max(0, Math.min(...rects.map(rect => rect.y)) - PAD_Y);
    const right = Math.min(1, Math.max(...rects.map(rect => rect.x + rect.width)) + PAD_X);
    const bottom = Math.min(1, Math.max(...rects.map(rect => rect.y + rect.height)) + PAD_Y);
    return { x: round(x), y: round(y), width: round(right - x), height: round(bottom - y) };
  }

  /** The rects in the same column as the first one: the value, without the column beside it. */
  static column(rects: PageRect[]): PageRect[] {
    const first = rects[0];
    if (!first) return [];
    const sorted = [...rects].sort((a, b) => a.x - b.x);
    const groups: PageRect[][] = [];
    for (const rect of sorted) {
      const group = groups.at(-1);
      const right = group ? Math.max(...group.map(entry => entry.x + entry.width)) : -1;
      if (group && rect.x <= right + COLUMN_GAP) group.push(rect);
      else groups.push([rect]);
    }
    return groups.find(group => group.includes(first)) ?? [first];
  }

  /** One side of a check as a box: the whole value's rects on the page it starts on, in its own column. */
  private static side(rects: PageRect[] | undefined, pages: number[] | undefined, page: number | null): RegionSide | undefined {
    if (!rects?.length || page === null) return undefined;
    const first = pages?.[0] ?? page;
    const box = TemplateDraft.union(TemplateDraft.column(rects.filter((_, at) => (pages?.[at] ?? page) === first)));
    return box && box.width > 0.005 && box.height > 0.003 ? { ...box, page: first } : undefined;
  }

  private static rulesFor(id: string): RegionRule[] {
    const kind = SI_BL_FIELDS.find(field => field.id === id)?.kind;
    if (kind === "number") return [{ kind: "number", sameFormat: true }, { kind: "number", sameFormat: false }];
    // Copies are written in words as often as in figures ("THREE (3)").
    if (kind === "count") return [{ kind: "number", sameFormat: false }, ...TEXT_RULES];
    if (kind === "date") return [{ kind: "date", sameFormat: true }, { kind: "date", sameFormat: false }];
    // "V.106W" on the SI is "106W" on most BLs: the vessel rule lets the next BL write it either way.
    if (kind === "vessel") return [{ kind: "vessel" }, ...TEXT_RULES];
    return TEXT_RULES;
  }

  private static region(check: SiBlCheck): TemplateRegion | null {
    if (!COPIED.has(check.id)) return null;
    const si = TemplateDraft.side(check.siFieldRects ?? check.siRects, check.siFieldRectPages ?? check.siRectPages, check.siPage);
    const bl = TemplateDraft.side(check.blFieldRects ?? check.blRects, check.blFieldRectPages ?? check.blRectPages, check.blPage);
    if (!bl) return null;
    const id = `r-${check.id}`.replace(/[^\w-]/g, "").slice(0, 40);
    if (si) return { id, label: check.label, si, bl, rules: [] };
    // The SI's letterhead is a picture: the shipper box is checked against the company's own address.
    return check.id === "shipper" ? { id, label: check.label, bl, rules: [{ kind: "mustHave", words: [COMPANY_SHIPPER] }] } : null;
  }

  /**
   * A box kept to its own value: it ends before a title printed to its right on the same lines (the notify
   * column beside the consignee), and a party's box before the next title below it.
   */
  private static clip(box: RegionSide | undefined, titles: Segment[], party: boolean): RegionSide | undefined {
    if (!box) return undefined;
    const top = box.y + 0.006;
    const bottomEdge = box.y + box.height;
    const right = Math.min(box.x + box.width, ...titles.filter(title => title.x > box.x + 0.05 &&
      title.y < bottomEdge && title.bottom > top).map(title => title.x - 0.004));
    const bottom = party ? Math.min(bottomEdge, ...titles.filter(title => title.y > top + 0.008 &&
      title.x < right && title.right > box.x && title.x >= box.x - 0.02).map(title => title.y - 0.002)) : bottomEdge;
    return { ...box, width: round(right - box.x), height: round(bottom - box.y) };
  }

  /** The first candidate rule that passes on the sample, else the most lenient one, for the admin to look at. */
  private static choose(region: TemplateRegion, candidates: RegionRule[], service: CarrierTemplateService): RegionRule[] {
    for (const rule of candidates) {
      const preview = service.preview({ ...region, rules: [rule] });
      if (preview.checks.every(check => check.status === "matched")) return [rule];
    }
    return [candidates[candidates.length - 1]];
  }

  /** The draft for this pair; `carrier` names it when the BL's own wording does not. */
  static build(si: OcrPageModel[], bl: OcrPageModel[], carrier = ""): TaughtBlForm {
    const result = new SiBlComparerService().compare(structuredClone(si), structuredClone(bl), { requiredPhrases: [] });
    const service = new CarrierTemplateService(si, bl);
    const seen = new Set<string>();
    const regions = result.checks.flatMap(check => {
      const found = TemplateDraft.region(check);
      if (!found || seen.has(found.id)) return [];
      const party = PARTIES.has(check.id);
      const region: TemplateRegion = { ...found,
        ...(found.si ? { si: TemplateDraft.clip(found.si, service.titles("si", found.si.page), party) } : {}),
        ...(found.bl ? { bl: TemplateDraft.clip(found.bl, service.titles("bl", found.bl.page), party) } : {}) };
      seen.add(region.id);
      const rules = region.rules.length ? region.rules : TemplateDraft.choose(region, TemplateDraft.rulesFor(check.id), service);
      const drafted = { ...region, rules };
      // A box that reads nothing on its own sample was drawn from the wrong place: leave it for the admin to cover.
      const preview = service.preview(drafted);
      if (!preview.bl || (drafted.si && !preview.si)) return [];
      return [drafted];
    });
    const name = TemplateDraft.carrierName(bl, carrier);
    return service.withAnchors({
      carrier: name, keywords: TemplateDraft.keywords(bl, name),
      page: 1, boxes: {}, siKeywords: BlForms.suggestSiKeywords(si), regions,
    });
  }

  private static letters(text: string) {
    return text.toUpperCase().replace(/[^A-Z0-9]/g, "");
  }

  /**
   * The template's carrier: the name given (the sample's folder), or the reader's own name for it when the two
   * are one carrier ("EvergreenLine" is Evergreen); the reader's name when none is given.
   */
  static carrierName(bl: OcrPageModel[], given: string): string {
    const known = BlForms.carrier(bl).name ?? "";
    if (!given.trim()) return known;
    const [a, b] = [TemplateDraft.letters(given), TemplateDraft.letters(known)];
    return known && (a.includes(b) || b.includes(a)) ? known : given.trim();
  }

  /**
   * The words that tell the carrier's BL: none for a carrier the reader knows by name; its name as printed on
   * the BL when it is ("WAN HAI" for WANHAI); else the company lines the reader suggests, as many as a template
   * may keep (1-5 of 3-80 characters).
   */
  static keywords(bl: OcrPageModel[], name: string): string[] {
    if (!name || BlForms.isBuiltIn(name)) return [];
    const letters = TemplateDraft.letters(name).split("");
    if (letters.length >= 3) {
      const loose = new RegExp(`\\b${letters.join("[\\s.\\-]?")}\\b`, "i");
      const found = bl.map(page => page.text).join("\n").match(loose);
      if (found) return [found[0]];
    }
    return BlForms.suggestKeywords(bl).filter(word => word.length >= 3 && word.length <= 80).slice(0, 2);
  }
}

const round = (value: number) => Math.round(value * 10000) / 10000;
