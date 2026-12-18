"use client";

import { Component } from "react";
import { Check, CircleCheck, CircleX, Plus, Settings2, Sparkles, SquareDashedMousePointer, Trash2, TriangleAlert, X } from "lucide-react";
import { MAX_MORE_BOXES, type BlFormModel, type RegionRule, type RegionSide, type TaughtBlForm, type TemplateRegion,
  type TemplateSample, type TextIgnore } from "@/core/models/compare/blForm.model";
import type { OcrPageModel } from "@/core/models/compare/ocrPage.model";
import type { BoxRect } from "@/core/models/compare/siBlField.model";
import { PdfBoxCanvas, type CanvasBox } from "@/components/compare/pdfBoxCanvas";
import { Button, Checkbox, Disclosure, Input, Select, Spinner, TextArea, Toast } from "@/components/ui";
import { blFormApiService } from "@/core/services/client/blForm-api.service";
import { BlForms } from "@/core/services/compare/blForms";
import { CarrierTemplateService, type RegionPreview } from "@/core/services/compare/carrierTemplate.service";
import { SiBlHighlightService } from "@/core/services/compare/siBlHighlight.service";
import { TemplateDraft } from "@/core/services/compare/templateDraft";
import { CompareService } from "@/core/services/compare/compare.service";
import { OcrBoxes } from "@/core/services/compare/ocrBoxes";
import { TemplateBoxes } from "@/core/services/compare/templateBoxes";
import { COMPARE_AS, RULE_CHOICES, TemplateRules, type CompareAs, type RuleChoice } from "@/core/services/compare/templateRules";

type CarrierTemplateEditorProps = {
  siFile: File;
  blFile: File;
  /** Both documents' text, already read by the comparison. */
  pages: { si: OcrPageModel[]; bl: OcrPageModel[] };
  /** The saved template being changed (it has an id), or where a new one starts (its carrier's name). */
  form: BlFormModel | TaughtBlForm | null;
  /** Opened from a check ("ระบบดูผิดช่อง"): the region to show first, by id, or a name for a new region. */
  focus?: { regionId?: string; label?: string };
  onSaved: (form: BlFormModel) => void;
  onCancel: () => void;
  /** Where the sample files came from, when from the sample folder on this machine: saved, to open them again next time. */
  sample?: TemplateSample;
  /** The SI and BL are the ones already kept with the template: saving need not send them again. */
  filesStored?: boolean;
};

type CarrierTemplateEditorState = {
  carrier: string;
  keywordsText: string;
  siKeywordsText: string;
  regions: TemplateRegion[];
  activeId: string | null;
  siPage: number;
  blPage: number;
  previews: Record<string, RegionPreview>;
  saving: boolean;
  /** A box on a scanned page being read again on its own (see OcrBoxes). */
  rereading: boolean;
  /** "+ เพิ่มส่วน" pressed: the next box dragged on this side is another section of the region, not its first box. */
  addingTo: { regionId: string; side: "si" | "bl" } | null;
};

/** Names offered for a new region; any other name can be typed. */
const QUICK_NAMES = ["Shipper", "Consignee", "Notify party", "Also notify", "Vessel / voyage", "Port of loading", "Port of discharge",
  "Place of receipt", "Place of delivery", "Final destination", "Booking number", "Number of packages", "Total gross weight",
  "Total net weight", "Measurement", "Marks & numbers", "Description of goods", "Freight term", "Number of original B/L",
  "Place / date of issue", "Shipped on board", "Free time", "Agent at destination", "Remarks"];

const IGNORE_LABELS: [keyof TextIgnore, string][] = [["space", "ไม่สนเว้นวรรค"], ["punctuation", "ไม่สนเครื่องหมาย . , - : /"], ["case", "ไม่สนตัวพิมพ์เล็ก/ใหญ่"]];

/** The names most regions get, offered as one-click buttons on a region with no name yet. */
const COMMON_NAMES = QUICK_NAMES.slice(0, 8);

/** How a rule's verdict on the sample looks: a small pill beside the rule. */
const VERDICT = {
  matched: { text: "ผ่าน", className: "bg-green-100 text-green-800 dark:bg-green-950 dark:text-green-300" },
  review: { text: "ให้คนดู", className: "bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300" },
  failed: { text: "ไม่ผ่าน", className: "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300" },
};

const lines = (text: string) => text.split(/\r?\n/).map(line => line.trim()).filter(Boolean);

/**
 * Teaching a carrier's template from a sample SI and BL: the admin adds a region, covers its value on the
 * SI and / or the BL by dragging, names it, and sets its rules. Each rule shows at once whether it passes on
 * the sample. Saved, the template checks every later BL of the carrier by these regions only.
 */
export class CarrierTemplateEditor extends Component<CarrierTemplateEditorProps, CarrierTemplateEditorState> {
  private service: CarrierTemplateService;
  /** The sample's text: the props' pages, with boxes drawn on scanned pages read again. */
  private pages: { si: OcrPageModel[]; bl: OcrPageModel[] };

  constructor(props: CarrierTemplateEditorProps) {
    super(props);
    this.pages = props.pages;
    this.service = new CarrierTemplateService(props.pages.si, props.pages.bl);
    const form = props.form;
    const carrier = form?.carrier ?? "";
    let regions = (form?.regions ?? []).map(region => this.service.placed(region));
    let activeId = regions[0]?.id ?? null;
    const focus = props.focus;
    if (focus?.regionId && regions.some(region => region.id === focus.regionId)) activeId = focus.regionId;
    else if (focus?.label) {
      const same = regions.find(region => region.label.toUpperCase() === focus.label!.toUpperCase());
      if (same) activeId = same.id;
      else {
        const created = CarrierTemplateEditor.newRegion(focus.label);
        regions = [...regions, created];
        activeId = created.id;
      }
    }
    const active = regions.find(region => region.id === activeId);
    this.state = {
      carrier,
      keywordsText: (form?.keywords.length ? form.keywords : carrier && BlForms.isBuiltIn(carrier) ? [] : BlForms.suggestKeywords(props.pages.bl)).join("\n"),
      siKeywordsText: (form?.siKeywords ?? (form && "id" in form ? [] : BlForms.suggestSiKeywords(props.pages.si))).join("\n"),
      regions, activeId, siPage: active?.si?.page ?? 1, blPage: active?.bl?.page ?? 1,
      previews: Object.fromEntries(regions.map(region => [region.id, this.service.preview(region)])), saving: false, rereading: false, addingTo: null,
    };
  }

  private static newRegion(label = ""): TemplateRegion {
    return { id: `r${Date.now().toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`, label, rules: [{ kind: "same", ignore: {} }] };
  }

  private color(id: string): string {
    return SiBlHighlightService.colorOf(Math.max(0, this.state.regions.findIndex(region => region.id === id)));
  }

  /** Changes one region and reads it again on the sample. */
  private update(id: string, change: (region: TemplateRegion) => TemplateRegion) {
    this.setState(({ regions, previews }) => {
      const next = regions.map(region => region.id === id ? change(region) : region);
      const changed = next.find(region => region.id === id)!;
      return { regions: next, previews: { ...previews, [id]: this.service.preview(changed) } };
    });
  }

  private add = () => {
    const region = CarrierTemplateEditor.newRegion();
    this.setState(({ regions, previews }) => ({ regions: [...regions, region], activeId: region.id,
      previews: { ...previews, [region.id]: this.service.preview(region) } }));
  };

  /**
   * A first set of regions from what the reader pairs on this sample, each with the strictest rule that passes
   * here: a start for the admin, who checks every region before saving. Only offered while there are none.
   */
  private draftAll = () => {
    const draft = TemplateDraft.build(this.pages.si, this.pages.bl, this.state.carrier.trim());
    const regions = draft.regions ?? [];
    if (!regions.length) return void Toast.warning("ระบบจับคู่ค่าบนตัวอย่างคู่นี้ไม่ได้", { description: "เพิ่มกรอบแล้วลากคลุมเองได้เลย" });
    this.setState(({ carrier, keywordsText, siKeywordsText }) => ({
      regions, activeId: regions[0].id, siPage: regions[0].si?.page ?? 1, blPage: regions[0].bl?.page ?? 1,
      carrier: carrier.trim() ? carrier : draft.carrier,
      keywordsText: keywordsText.trim() ? keywordsText : draft.keywords.join("\n"),
      siKeywordsText: siKeywordsText.trim() ? siKeywordsText : (draft.siKeywords ?? []).join("\n"),
      previews: Object.fromEntries(regions.map(region => [region.id, this.service.preview(region)])),
    }));
    const failing = regions.filter(region => this.service.preview(region).checks.some(check => check.status !== "matched")).length;
    Toast.success(`ร่างให้ ${regions.length} กรอบ`, { description: failing
      ? `${failing} กรอบไม่ผ่านบนตัวอย่างนี้ (ไอคอนแดง) ลากใหม่หรือเปลี่ยนกฎ แล้วตรวจกรอบอื่นก่อนบันทึก`
      : "ตรวจทีละกรอบว่าคลุมถูกที่ ก่อนบันทึก" });
  };

  private remove(id: string) {
    this.setState(({ regions, activeId }) => {
      const next = regions.filter(region => region.id !== id);
      return { regions: next, activeId: activeId === id ? next[next.length - 1]?.id ?? null : activeId, addingTo: null };
    });
  }

  /** Chooses a region and turns both documents to the pages its boxes are on. */
  private choose(id: string) {
    const region = this.state.regions.find(entry => entry.id === id);
    this.setState(({ siPage, blPage, addingTo }) => ({ activeId: id, siPage: region?.si?.page ?? siPage, blPage: region?.bl?.page ?? blPage,
      addingTo: addingTo?.regionId === id ? addingTo : null }));
  }

  /**
   * A box dragged on a document: the region's first box on that side (a new drag replaces it), or after
   * "+ เพิ่มส่วน" another section of its value, on any page (the rest of a description on the next page, the
   * same heading's text printed elsewhere). Sections are read with the first box, in reading order.
   */
  private draw(side: "si" | "bl", rect: BoxRect, page: number) {
    const { activeId, regions, addingTo } = this.state;
    const region = regions.find(entry => entry.id === activeId);
    if (!region) return;
    const box: RegionSide = { ...rect, page };
    const key = side === "si" ? "siMore" : "blMore";
    const more = region[key] ?? [];
    if (region[side] && addingTo?.regionId === region.id && addingTo.side === side) {
      if (more.length >= MAX_MORE_BOXES) return void Toast.warning(`ส่วนเพิ่มมีได้ไม่เกิน ${MAX_MORE_BOXES} ส่วน`);
      this.setState({ addingTo: null });
      this.update(region.id, entry => ({ ...entry, [key]: [...more, box] }));
    } else {
      this.update(region.id, entry => ({ ...entry, [side]: box }));
    }
    void this.reread(side, box);
  }

  /**
   * A box drawn on a scanned page, read again on its own: OCR of the whole page drops words inside printed
   * frames, and the box then reads what a comparison will read (it re-reads template boxes the same way).
   */
  private async reread(side: "si" | "bl", box: RegionSide) {
    const pages = this.pages[side];
    if (!pages.some(page => page.page === box.page && OcrBoxes.scanned(page))) return;
    this.setState({ rereading: true });
    try {
      const file = side === "si" ? this.props.siFile : this.props.blFile;
      const next = await new CompareService().rereadBoxes(file, pages, [{ page: box.page, rect: box }]);
      if (next === pages) return;
      this.pages = { ...this.pages, [side]: next };
      this.service = new CarrierTemplateService(this.pages.si, this.pages.bl);
      this.setState(({ regions }) => ({ previews: Object.fromEntries(regions.map(region => [region.id, this.service.preview(region)])) }));
    } catch (error) {
      Toast.error(error, "อ่านกรอบซ้ำไม่สำเร็จ");
    } finally {
      this.setState({ rereading: false });
    }
  }

  /** A new name, and comparing rules that read the way the old name suggested read the way the new one does. */
  private rename(id: string, label: string) {
    this.update(id, region => ({ ...region, label, rules: TemplateRules.relabel(region.rules, region.label, label) }));
  }

  private setRule(id: string, index: number, rule: RegionRule) {
    this.update(id, region => ({ ...region, rules: region.rules.map((entry, at) => at === index ? rule : entry) }));
  }

  private draft(): TaughtBlForm {
    const { carrier, keywordsText, siKeywordsText, regions } = this.state;
    const form = this.props.form;
    return { carrier: carrier.trim(), keywords: lines(keywordsText), page: form?.page ?? 1, boxes: form?.boxes ?? {},
      siKeywords: lines(siKeywordsText), regions, ...this.props.sample && { sample: this.props.sample } };
  }

  private save = async () => {
    this.setState({ saving: true });
    try {
      const form = this.props.form;
      let saved = await blFormApiService.save(this.service.withAnchors(this.draft()), form && "id" in form ? form.id : undefined);
      saved = await this.keepFiles(saved);
      Toast.success(`บันทึกแม่แบบสายเรือ ${saved.carrier} แล้ว`, { description: "BL ของสายนี้ครั้งต่อไปจะตรวจตามกรอบและกฎในแม่แบบนี้" });
      this.props.onSaved(saved);
    } catch (error) {
      Toast.error(error, "บันทึกแม่แบบไม่สำเร็จ");
    } finally {
      this.setState({ saving: false });
    }
  };

  /**
   * Keeps the SI and BL taught on with the saved template, so changing it later opens them again. Not for
   * sample-folder files (those are reopened from the folder, never copied) nor files already kept. A failure
   * here leaves the template saved: the admin is told the files will be asked for next time.
   */
  private async keepFiles(saved: BlFormModel): Promise<BlFormModel> {
    if (this.props.sample || this.props.filesStored) return saved;
    try {
      return { ...saved, storedFiles: await blFormApiService.saveSampleFiles(saved.id, this.props.siFile, this.props.blFile) };
    } catch (error) {
      Toast.error(error, "เก็บไฟล์ SI / BL ตัวอย่างไว้กับแม่แบบไม่สำเร็จ (แม่แบบบันทึกแล้ว ครั้งหน้าต้องเลือกไฟล์ใหม่)");
      return saved;
    }
  }

  /** Problems that stop saving, in the order to fix them. */
  private problems(): string[] {
    const { carrier, keywordsText, regions } = this.state;
    return [
      !carrier.trim() ? "ใส่ชื่อสายเรือ" : "",
      carrier.trim() && !BlForms.isBuiltIn(carrier) && !lines(keywordsText).length ? "ใส่คำที่มีเฉพาะใน BL ของสายนี้อย่างน้อย 1 คำ" : "",
      !regions.length ? "เพิ่มกรอบอย่างน้อย 1 กรอบ" : "",
      ...regions.map((region, index) => {
        const problem = !region.label.trim() ? "ยังไม่ได้ตั้งชื่อ" : TemplateRules.unfinished(region);
        return problem ? `กรอบที่ ${index + 1}${region.label ? ` (${region.label})` : ""}: ${problem}` : "";
      }),
    ].filter(Boolean);
  }

  private verdict(region: TemplateRegion, index: number) {
    const check = this.state.previews[region.id]?.checks.find(entry => entry.id === `tpl:${region.id}:${index}`);
    if (!check) return null;
    const look = check.status === "matched" ? VERDICT.matched : check.status === "review" ? VERDICT.review : VERDICT.failed;
    const note = check.status !== "matched" && check.note ? check.note.replace(/^กฎ: [^·]*·?\s*/, "") : "";
    return { look, note };
  }

  private renderRule(region: TemplateRegion, rule: RegionRule, index: number) {
    const fits = TemplateRules.fits(rule.kind, region);
    const needs = TemplateRules.rule(rule.kind).needs;
    const verdict = fits ? this.verdict(region, index) : null;
    const compareAs = TemplateRules.compareAs(rule);
    const options = compareAs !== null || rule.kind === "mustHave" || rule.kind === "mustNotHave";
    const failed = verdict && verdict.look !== VERDICT.matched;
    return <li key={index} className="grid gap-2.5 rounded-lg border border-separator bg-surface p-2.5">
      <div className="flex items-center gap-2">
        <span aria-hidden="true" className="grid size-5 shrink-0 place-items-center rounded-full bg-default text-[11px] font-semibold text-muted">{index + 1}</span>
        <Select aria-label={`กฎข้อ ${index + 1} ของ ${region.label || "กรอบนี้"}`} className="min-w-0 flex-1" value={TemplateRules.choiceOf(rule)}
          options={RULE_CHOICES.map(entry => ({ id: entry.choice, label: entry.label, textValue: entry.label, description: entry.description }))}
          onSelectionChange={choice => {
            if (choice && choice !== TemplateRules.choiceOf(rule)) this.setRule(region.id, index, TemplateRules.startChoice(choice as RuleChoice, region.label));
          }} />
        {verdict && <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${verdict.look.className}`}
          title="ผลกับคู่ตัวอย่างนี้">{verdict.look.text}</span>}
        <Button size="sm" variant="ghost" isIconOnly aria-label={`ลบกฎข้อ ${index + 1}`} className="-mr-1 size-7 min-w-0 shrink-0 text-muted"
          onPress={() => this.update(region.id, entry => ({ ...entry, rules: entry.rules.filter((_, at) => at !== index) }))}>
          <X size={14} aria-hidden="true" /></Button>
      </div>
      {options && <div className="grid gap-2 pl-7">
        {compareAs && <label className="grid gap-1">
          <span className="text-[11px] font-medium text-muted">เทียบเป็น</span>
          <Select aria-label="เทียบเป็น" className="w-full" value={compareAs}
            options={COMPARE_AS.map(entry => ({ id: entry.as, label: entry.label, textValue: entry.label }))}
            onSelectionChange={as => { if (as && as !== compareAs) this.setRule(region.id, index, TemplateRules.compareRule(as as CompareAs, rule)); }} />
        </label>}
        {(rule.kind === "same" || rule.kind === "contains") && <div className="grid gap-1.5">
          <span className="text-[11px] font-medium text-muted">ไม่สน</span>
          <div className="flex flex-wrap gap-x-4 gap-y-1">
            {IGNORE_LABELS.map(([key, label]) => <Checkbox key={key} isSelected={Boolean(rule.ignore[key])}
              onChange={on => this.setRule(region.id, index, { ...rule, ignore: { ...rule.ignore, [key]: on || undefined } })}>
              <span className="text-xs">{label}</span></Checkbox>)}
          </div>
          <Checkbox isSelected={rule.kind === "contains"} className="mt-0.5"
            onChange={on => this.setRule(region.id, index, { kind: on ? "contains" : "same", ignore: rule.ignore })}>
            <span className="text-xs">BL มีข้อความเพิ่มได้ <span className="text-muted">เช่น TAX ID / TEL ต่อท้าย</span></span></Checkbox>
        </div>}
        {(rule.kind === "number" || rule.kind === "date") && <Checkbox isSelected={rule.sameFormat}
          onChange={on => this.setRule(region.id, index, { ...rule, sameFormat: on })}>
          <span className="text-xs">ต้องเขียนเหมือนกันด้วย <span className="text-muted">{rule.kind === "number" ? "203,360.000 ≠ 203360" : "05/11/2026 ≠ 5 NOV 2026"}</span></span>
        </Checkbox>}
        {(rule.kind === "mustHave" || rule.kind === "mustNotHave") && <TextArea aria-label="คำ หนึ่งคำต่อบรรทัด" rows={2}
          placeholder={rule.kind === "mustHave" ? "เช่น 14 DAYS FREE TIME" : "เช่น TEL\nFAX"} description="หนึ่งคำ / ข้อความต่อบรรทัด"
          value={rule.words.join("\n")} onChange={text => this.setRule(region.id, index, { ...rule, words: text.split(/\r?\n/) })} />}
      </div>}
      {!fits && <p className="ml-7 flex items-center gap-1.5 rounded-md bg-amber-50 px-2 py-1.5 text-xs text-amber-800 dark:bg-amber-950 dark:text-amber-300">
        <TriangleAlert size={13} aria-hidden="true" className="shrink-0" />กฎนี้ต้องคลุม{needs === "pair" ? "ทั้งกรอบ SI และกรอบ BL" : "กรอบ BL"}</p>}
      {verdict?.note && <p className={`ml-7 rounded-md px-2 py-1.5 text-xs ${failed
        ? "bg-red-50 text-red-800 dark:bg-red-950 dark:text-red-300" : "bg-surface-secondary text-muted"}`}>{verdict.note}</p>}
    </li>;
  }

  /** One side of the region being taught: what its boxes read on the sample, its sections, and adding one. */
  private renderSide(region: TemplateRegion, side: "si" | "bl") {
    const preview = this.state.previews[region.id];
    const box = region[side];
    const name = side === "si" ? "SI" : "BL";
    const read = side === "si" ? preview?.si : preview?.bl;
    const key = side === "si" ? "siMore" : "blMore";
    const more = region[key] ?? [];
    const adding = this.state.addingTo?.regionId === region.id && this.state.addingTo.side === side;
    const tag = <span className="grid h-5 min-w-7 shrink-0 place-items-center rounded bg-foreground px-1 text-[10px] font-bold text-background">{name}</span>;
    if (!box) {
      return <div className="flex items-center gap-2 rounded-lg border border-dashed border-separator px-2.5 py-2 text-xs text-muted">
        {tag}
        <SquareDashedMousePointer size={15} aria-hidden="true" className="shrink-0" />
        <span>ยังไม่คลุม · ลากบน {name} ทางขวา</span>
      </div>;
    }
    const pages = [...new Set([box, ...more].map(entry => entry.page))].sort((a, b) => a - b).join(", ");
    return <div className={`grid min-w-0 gap-1.5 rounded-lg border px-2.5 py-2 ${adding ? "border-accent bg-accent-soft/40" : "border-transparent bg-surface-secondary"}`}>
      <div className="flex min-w-0 items-center gap-2">
        {tag}
        <span className="min-w-0 flex-1 truncate text-[11px] text-muted">หน้า {pages}{more.length ? ` · ${more.length + 1} ส่วน` : ""}</span>
        <Button size="sm" variant="ghost" className="-my-1 h-6 shrink-0 gap-1 px-1.5 text-[11px]" isDisabled={more.length >= MAX_MORE_BOXES || adding}
          aria-label={`เพิ่มส่วนของ ${name}: ข้อความหัวข้อนี้อยู่หลายที่`} onPress={() => this.setState({ addingTo: { regionId: region.id, side } })}>
          <Plus size={12} aria-hidden="true" />ส่วน</Button>
        <Button size="sm" variant="ghost" isIconOnly className="-my-1 -mr-1 size-6 min-w-0 shrink-0 text-muted" aria-label={`เอากรอบ ${name} ออกทั้งหมด`}
          onPress={() => this.update(region.id, entry => ({ ...entry, [side]: undefined, [key]: undefined }))}><Trash2 size={12} aria-hidden="true" /></Button>
      </div>
      <p className={`line-clamp-3 whitespace-pre-line break-words font-mono text-[11px] leading-snug ${read ? "text-foreground" : "text-amber-700"}`}
        title={read || undefined}>
        {read || "ไม่มีตัวหนังสือในกรอบ ลากใหม่ให้คลุมตัวหนังสือ"}
      </p>
      {more.length > 0 && <div className="flex flex-wrap gap-1">
        {more.map((entry, at) => <span key={at} className="inline-flex items-center gap-0.5 rounded-full border border-separator bg-surface py-0.5 pl-2 pr-0.5 text-[11px]">
          ส่วน {at + 2} · หน้า {entry.page}
          <Button size="sm" variant="ghost" isIconOnly className="size-4 min-w-0 text-muted" aria-label={`เอาส่วน ${at + 2} ของ ${name} ออก`}
            onPress={() => this.update(region.id, current => {
              const rest = (current[key] ?? []).filter((_, index) => index !== at);
              return { ...current, [key]: rest.length ? rest : undefined };
            })}><X size={10} aria-hidden="true" /></Button>
        </span>)}
      </div>}
      {adding && <div className="flex items-center gap-1.5 text-[11px] text-foreground" aria-live="polite">
        <SquareDashedMousePointer size={13} aria-hidden="true" className="shrink-0 text-accent" />
        <span className="min-w-0 flex-1">ลากบน {name} ทางขวา ตรงข้อความส่วนที่เพิ่ม (หน้าไหนก็ได้)</span>
        <Button size="sm" variant="ghost" className="-my-1 h-6 shrink-0 px-1.5 text-[11px]" onPress={() => this.setState({ addingTo: null })}>ยกเลิก</Button>
      </div>}
    </div>;
  }

  private renderName(region: TemplateRegion, index: number) {
    return <div className="grid gap-1.5">
      <div className="flex items-center gap-2">
        <span aria-hidden="true" className="grid size-7 shrink-0 place-items-center rounded-md text-xs font-bold text-white"
          style={{ backgroundColor: this.color(region.id) }}>{index + 1}</span>
        <Input aria-label={`ชื่อกรอบที่ ${index + 1}`} className="min-w-0 flex-1" value={region.label} placeholder="ตั้งชื่อกรอบ เช่น Notify party"
          onChange={(label: string) => this.rename(region.id, label)} />
        <Button size="sm" variant="ghost" isIconOnly aria-label={`ลบกรอบ ${region.label || index + 1}`} onPress={() => this.remove(region.id)}>
          <Trash2 size={15} aria-hidden="true" /></Button>
      </div>
      {!region.label.trim() && <div className="flex flex-wrap items-center gap-1 pl-9">
        {COMMON_NAMES.map(name => <button key={name} type="button"
          className="rounded-full border border-separator px-2 py-0.5 text-[11px] text-muted hover:border-accent hover:text-foreground"
          onClick={() => this.rename(region.id, name)}>{name}</button>)}
        <Select aria-label="ชื่ออื่น" placeholder="ชื่ออื่น…" className="w-32"
          options={QUICK_NAMES.slice(COMMON_NAMES.length).map(name => ({ id: name, label: name, textValue: name }))}
          onSelectionChange={label => { if (label) this.rename(region.id, String(label)); }} />
      </div>}
    </div>;
  }

  /** The one thing to do next on a region, shown at its top; null when it is ready. */
  private static nextStep(region: TemplateRegion): string | null {
    if (!region.si && !region.bl) return "ลากคลุมค่าบน SI และ/หรือ BL ทางขวา";
    if (!region.label.trim()) return "ตั้งชื่อกรอบ หรือกดเลือกชื่อด้านบน";
    return TemplateRules.unfinished(region);
  }

  private renderRegion(region: TemplateRegion, index: number) {
    const active = region.id === this.state.activeId;
    const preview = this.state.previews[region.id];
    const problem = CarrierTemplateEditor.nextStep(region);
    const failing = preview?.checks.filter(check => check.status !== "matched").length ?? 0;
    if (!active) {
      return <li key={region.id}>
        <button type="button" onClick={() => this.choose(region.id)}
          className="flex w-full items-center gap-2 rounded-lg border border-separator bg-surface px-2 py-1.5 text-left transition-colors hover:bg-default">
          <span aria-hidden="true" className="grid size-6 shrink-0 place-items-center rounded-md text-[11px] font-bold text-white"
            style={{ backgroundColor: this.color(region.id) }}>{index + 1}</span>
          <span className="min-w-0 flex-1 truncate text-sm font-medium">{region.label || <span className="text-muted">(ยังไม่ตั้งชื่อ)</span>}</span>
          <span className="shrink-0 text-[11px] text-muted">{[region.si && "SI", region.bl && "BL"].filter(Boolean).join(" ↔ ")}</span>
          <span className="shrink-0 text-[11px] text-muted">{region.rules.length} กฎ</span>
          {problem ? <TriangleAlert size={15} aria-label={problem} className="shrink-0 text-amber-600" /> :
            failing ? <CircleX size={15} aria-label={`ไม่ผ่าน ${failing} กฎในตัวอย่าง`} className="shrink-0 text-red-600" /> :
              <CircleCheck size={15} aria-label="ผ่านในตัวอย่าง" className="shrink-0 text-green-600" />}
        </button>
      </li>;
    }
    return <li key={region.id} className="grid gap-3 rounded-xl border-2 bg-surface p-3 shadow-sm" style={{ borderColor: this.color(region.id) }}>
      {this.renderName(region, index)}
      {this.state.rereading && <p className="flex items-center gap-1.5 rounded-md bg-sky-50 px-2 py-1.5 text-xs text-sky-800 dark:bg-sky-950 dark:text-sky-300"
        aria-live="polite"><Spinner size="sm" />ไฟล์สแกน: กำลังอ่านกรอบนี้ซ้ำให้ชัดขึ้น…</p>}
      {problem && <p className="flex items-center gap-1.5 rounded-md bg-amber-50 px-2 py-1.5 text-xs text-amber-800 dark:bg-amber-950 dark:text-amber-300">
        <TriangleAlert size={13} aria-hidden="true" className="shrink-0" />ต่อไป: {problem}</p>}
      <section className="grid gap-1.5" aria-label="กรอบที่คลุม">
        <h4 className="text-xs font-semibold text-muted">ค่าที่อ่านได้ในกรอบ</h4>
        {this.renderSide(region, "si")}
        {this.renderSide(region, "bl")}
      </section>
      <div className="grid gap-1.5">
        <h4 className="text-xs font-semibold text-muted">กฎของกรอบนี้ <span className="font-normal">· ป้ายขวาคือผลกับคู่ตัวอย่างนี้</span></h4>
        <ol className="grid gap-1.5">{region.rules.map((rule, at) => this.renderRule(region, rule, at))}</ol>
        <Button size="sm" variant="ghost" className="justify-self-start" isDisabled={region.rules.length >= 10}
          onPress={() => this.update(region.id, entry => ({ ...entry, rules: [...entry.rules,
            TemplateRules.startChoice(entry.si && entry.bl ? "compare" : "mustHave", entry.label)] }))}>
          <Plus size={14} aria-hidden="true" />เพิ่มกฎ</Button>
      </div>
    </li>;
  }

  /** The three steps of teaching, each ticked once done, so the admin sees where they are. */
  private renderSteps() {
    const { carrier, keywordsText, regions } = this.state;
    const named = Boolean(carrier.trim()) && (BlForms.isBuiltIn(carrier) || lines(keywordsText).length > 0);
    const covered = regions.length > 0 && regions.every(region => region.si || region.bl);
    const ruled = covered && regions.every(region => !CarrierTemplateEditor.nextStep(region));
    const steps: [string, boolean][] = [["ตั้งชื่อสายเรือ", named], ["เพิ่มกรอบ + ลากคลุม", covered], ["ตั้งกฎ แล้วบันทึก", ruled]];
    const current = steps.findIndex(([, done]) => !done);
    return <ol className="grid grid-cols-3 gap-1.5" aria-label="ขั้นตอน">
      {steps.map(([label, done], at) => <li key={label}
        className={`flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-xs ${at === current ? "bg-accent-soft font-semibold text-foreground" : "text-muted"}`}>
        <span aria-hidden="true" className={`grid size-5 shrink-0 place-items-center rounded-full text-[11px] font-bold ${done
          ? "bg-green-600 text-white" : at === current ? "bg-accent text-accent-foreground" : "bg-default"}`}>
          {done ? <Check size={12} /> : at + 1}</span>
        <span className="leading-tight">{label}</span>
      </li>)}
    </ol>;
  }

  private renderCarrier() {
    const { carrier, keywordsText, siKeywordsText } = this.state;
    const builtIn = Boolean(carrier.trim()) && BlForms.isBuiltIn(carrier);
    const blWords = lines(keywordsText).length;
    const siWords = lines(siKeywordsText).length;
    const needsWords = !builtIn && !blWords;
    return <section className="grid gap-2 rounded-xl border border-separator bg-surface p-3">
      <Input label="ชื่อสายเรือ" value={carrier} placeholder="เช่น HMM" onChange={(value: string) => this.setState({ carrier: value })} />
      <Disclosure defaultExpanded={needsWords} triggerClassName="text-xs"
        title={<span className="flex items-center gap-1"><Settings2 size={13} aria-hidden="true" />
          คำที่ใช้จำสายเรือ <span className={needsWords ? "text-amber-700" : ""}>
            (BL {blWords ? `${blWords} คำ` : builtIn ? "จากชื่อสาย" : "ยังไม่ใส่"} · SI {siWords ? `${siWords} คำ` : "ไม่ใส่"})</span></span>}>
        <div className="grid gap-3">
          <TextArea label="คำที่มีเฉพาะใน BL ของสายนี้" rows={2} value={keywordsText}
            description={builtIn ? "ไม่ใส่ก็ได้ ระบบรู้จักสายนี้จากชื่ออยู่แล้ว" : "เช่น ชื่อบริษัทบนหัว BL · หนึ่งคำต่อบรรทัด"}
            onChange={value => this.setState({ keywordsText: value })} />
          <TextArea label="คำที่ใช้จำหน้าตา SI (ไม่ใส่ก็ได้)" rows={2} value={siKeywordsText}
            description="SI ที่ไม่มีคำเหล่านี้ถือว่าหน้าตาต่างจากตัวอย่าง ข้อที่ไม่ผ่านจะให้คนดูแทน"
            onChange={value => this.setState({ siKeywordsText: value })} />
        </div>
      </Disclosure>
    </section>;
  }

  private boxes(side: "si" | "bl"): CanvasBox[] {
    const { regions, activeId } = this.state;
    // Every page's boxes: a region's first box and its other sections ("ส่วน 2").
    return regions.flatMap((region, index) => TemplateBoxes.sideBoxes(region, side).map((box, at, all) => ({
      id: `${region.id}:${at}`, key: region.id, number: index + 1, color: this.color(region.id), page: box.page, rect: box,
      active: region.id === activeId,
      label: `${index + 1}. ${region.label || "(ยังไม่ตั้งชื่อ)"}${all.length > 1 ? ` (ส่วน ${at + 1})` : ""}` })));
  }

  render() {
    const { regions, activeId, siPage, blPage, saving } = this.state;
    const active = regions.find(region => region.id === activeId);
    const drawing = active ? active.label || `กรอบที่ ${regions.indexOf(active) + 1}` : null;
    const drawingOn = (side: "si" | "bl") => drawing && this.state.addingTo?.regionId === activeId && this.state.addingTo?.side === side
      ? `${drawing} · ส่วนเพิ่ม` : drawing;
    const problems = this.problems();
    return <div className="grid min-h-0 gap-4 lg:grid-cols-[27rem_minmax(0,1fr)]">
      <div className="flex min-h-0 flex-col gap-3 lg:sticky lg:top-[4.5rem] lg:max-h-[calc(100dvh-5.5rem)]">
        <div className="grid min-h-0 min-w-0 content-start gap-3 overflow-y-auto overflow-x-hidden pr-1">
          {this.renderSteps()}
          {this.renderCarrier()}
          <section aria-labelledby="regions-title" className="grid gap-2">
            <div className="flex items-center justify-between gap-2">
              <h3 id="regions-title" className="text-sm font-semibold">กรอบและกฎ <span className="font-normal text-muted">({regions.length})</span></h3>
              <Button size="sm" variant="secondary" onPress={this.add}><Plus size={14} aria-hidden="true" />เพิ่มกรอบ</Button>
            </div>
            {regions.length === 0 ? <div className="grid gap-2 sm:grid-cols-2">
              <button type="button" onClick={this.draftAll}
                className="grid place-items-center gap-1 rounded-xl border-2 border-dashed border-accent/60 bg-accent-soft/40 p-5 text-center text-sm text-muted hover:border-accent hover:text-foreground">
                <Sparkles size={22} aria-hidden="true" className="text-accent" />
                <span><b className="text-foreground">ให้ระบบร่างกรอบให้</b><br />จากค่าที่อ่านได้บนคู่นี้ แล้วค่อยแก้</span>
              </button>
              <button type="button" onClick={this.add}
                className="grid place-items-center gap-1 rounded-xl border-2 border-dashed border-separator p-5 text-center text-sm text-muted hover:border-accent hover:text-foreground">
                <SquareDashedMousePointer size={22} aria-hidden="true" />
                <span><b className="text-foreground">เพิ่มกรอบเอง</b><br />ลากคลุมค่าบน SI และ BL ทางขวา</span>
              </button>
            </div> : <ol className="grid gap-1.5">{regions.map((region, index) => this.renderRegion(region, index))}</ol>}
            <p className="text-xs text-muted">หัวข้อที่คลุมกรอบ ระบบตรวจตามกฎของกรอบแทนการเดา · หัวข้อที่ไม่ได้คลุม และกฎทั้งใบ (ช่องว่าง, SHIPPED ON BOARD, CBM, free time, คำสะกด ฯลฯ) ยังตรวจเหมือนเดิม</p>
          </section>
        </div>
        <div className="grid gap-2 border-t border-separator pt-3">
          {problems.length > 0 ? <details className="text-xs text-amber-700">
            <summary className="cursor-pointer">ยังบันทึกไม่ได้ · เหลือ {problems.length} อย่าง: {problems[0]}</summary>
            <ul className="mt-1 grid gap-0.5 pl-3">{problems.slice(1).map(problem => <li key={problem}>• {problem}</li>)}</ul>
          </details> : <p className="flex items-center gap-1 text-xs text-green-700"><CircleCheck size={13} aria-hidden="true" />พร้อมบันทึก · {regions.length} กรอบ</p>}
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onPress={this.props.onCancel}>ยกเลิก</Button>
            <Button variant="primary" isDisabled={problems.length > 0} isPending={saving} onPress={this.save}>บันทึกแม่แบบ</Button>
          </div>
        </div>
      </div>
      <div className="grid min-h-0 content-start gap-3 xl:grid-cols-2">
        <PdfBoxCanvas file={this.props.siFile} name="SI" page={siPage} onPageChange={page => this.setState({ siPage: page })}
          boxes={this.boxes("si")} drawing={drawingOn("si")} onDraw={(rect, page) => this.draw("si", rect, page)} onPick={id => this.choose(id)} />
        <PdfBoxCanvas file={this.props.blFile} name="BL" page={blPage} onPageChange={page => this.setState({ blPage: page })}
          boxes={this.boxes("bl")} drawing={drawingOn("bl")} onDraw={(rect, page) => this.draw("bl", rect, page)} onPick={id => this.choose(id)} />
      </div>
    </div>;
  }
}
