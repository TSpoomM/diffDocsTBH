"use client";

import { Component, createRef } from "react";
import { AlertTriangle, Clock, Download, FileUp, FolderOpen, Layers, Lock, Pencil, RefreshCw, ScanText, SearchX, Trash2, Upload } from "lucide-react";
import { CarrierTemplateEditor } from "@/components/compare/carrierTemplateEditor";
import { Autocomplete, Button, Chip, Disclosure, EmptyState, FileInput, Link, Modal, SearchField, SegmentedControl, Select, Toast } from "@/components/ui";
import type { BlFormModel, TaughtBlForm, TemplateSample } from "@/core/models/compare/blForm.model";
import type { OcrPageModel } from "@/core/models/compare/ocrPage.model";
import type { SampleFileModel, SampleJobModel } from "@/core/models/compare/sample.model";
import { blFormApiService } from "@/core/services/client/blForm-api.service";
import { sampleApiService } from "@/core/services/client/sample-api.service";
import { describeError } from "@/core/services/client/errorMessage";
import { sessionApiService } from "@/core/services/client/session-api.service";
import { CompareService } from "@/core/services/compare/compare.service";
import { BlForms } from "@/core/services/compare/blForms";
import { TemplateRules } from "@/core/services/compare/templateRules";
import { downloadTextFile } from "@/lib/download";

/**
 * Choosing the sample SI and BL to teach on, for a new template or for the saved one being changed: from a job
 * already on this machine (the sample folder, as on the "ทดสอบงานจริง" page), from files picked by hand, or
 * ("stored") the pair kept with the saved template the last time it was taught on files picked by hand.
 */
type Picking = {
  form: BlFormModel | null;
  source: "library" | "upload" | "stored";
  si: File | null;
  bl: File | null;
  /** The chosen job ("<carrier>/<job>") and the two of its PDFs to teach on. */
  job: string;
  siPath: string;
  blPath: string;
  status: string;
  reading: boolean;
};

const jobKey = (job: SampleJobModel) => `${job.carrier}/${job.job}`;

type ListFilter = "all" | "rules" | "legacy";

/** A few green-family gradients, picked per carrier so the cards don't all look the same. */
const AVATAR_GRADIENTS = [
  "from-emerald-500 to-teal-600",
  "from-green-500 to-emerald-700",
  "from-teal-500 to-cyan-600",
  "from-lime-500 to-green-600",
];

function avatarGradient(name: string) {
  let hash = 0;
  for (const char of name) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return AVATAR_GRADIENTS[hash % AVATAR_GRADIENTS.length];
}

/** "5 นาทีที่แล้ว", "3 วันที่แล้ว", or the date once it's more than a month old. */
function relativeTime(iso: string) {
  const seconds = (new Date(iso).getTime() - Date.now()) / 1000;
  const format = new Intl.RelativeTimeFormat("th", { numeric: "auto" });
  const steps: [Intl.RelativeTimeFormatUnit, number][] = [["second", 60], ["minute", 60], ["hour", 24], ["day", 30]];
  let value = seconds;
  for (const [unit, size] of steps) {
    if (Math.abs(value) < size) return format.format(Math.round(value), unit);
    value /= size;
  }
  return new Date(iso).toLocaleDateString("th-TH", { dateStyle: "medium" });
}

const sideLabel = (region: { si?: unknown; bl?: unknown }) =>
  region.si && region.bl ? "SI ↔ BL" : region.si ? "SI" : "BL";
const BL_KINDS: SampleFileModel["kind"][] = ["draft", "final"];

type FormsPageState = {
  forms: BlFormModel[];
  loading: boolean;
  isAdmin: boolean;
  picking: Picking | null;
  /** The sample jobs on this machine; empty where there are none (production, or no sample folder). */
  jobs: SampleJobModel[];
  /** The template being taught, on the sample just read. */
  editing: { si: File; bl: File; pages: { si: OcrPageModel[]; bl: OcrPageModel[] }; form: BlFormModel | null; sample?: TemplateSample;
    filesStored?: boolean } | null;
  deleteTarget: BlFormModel | null;
  deleting: boolean;
  importing: boolean;
  query: string;
  filter: ListFilter;
};

/**
 * Carrier templates ("แม่แบบสายเรือ"): an admin covers each value on a sample SI and BL of a carrier and sets
 * its rules once; every later comparison of that carrier's BL checks those regions only.
 */
export default class FormsPage extends Component<object, FormsPageState> {
  state: FormsPageState = { forms: [], loading: true, isAdmin: false, picking: null, jobs: [], editing: null, deleteTarget: null, deleting: false, importing: false, query: "", filter: "all" };
  private readonly importInput = createRef<HTMLInputElement>();

  componentDidMount() {
    void this.refresh();
    void sessionApiService.isAdmin().then(isAdmin => this.setState({ isAdmin }));
    // Off in production and absent on most machines: then the dialog offers file picking only.
    void sampleApiService.list().then(jobs => this.setState({ jobs }), () => undefined);
  }

  /** The job on this machine holding a template's sample files, when both are still there. */
  private sampleJob(sample: TemplateSample | undefined): SampleJobModel | undefined {
    if (!sample) return undefined;
    return this.state.jobs.find(job => [sample.si, sample.bl].every(path => job.files.some(file => file.path === path)));
  }

  /** Where to pick files when no earlier sample opens: this machine's sample folder if it has one. */
  private pickSource(): Picking["source"] {
    return this.state.jobs.length ? "library" : "upload";
  }

  /**
   * Starts teaching: a template opens at once on the SI and BL it was last taught on, from this machine's
   * sample folder or else as kept with the template (`choose` asks instead, to change the sample); otherwise
   * the dialog asks for an SI and a BL.
   */
  private open(form: BlFormModel | null, choose = false) {
    const job = choose ? undefined : this.sampleJob(form?.sample);
    const stored = !choose && !job && Boolean(form?.storedFiles);
    const source = job ? "library" : stored ? "stored" : this.pickSource();
    this.setState({ picking: { form, source, si: null, bl: null, job: job ? jobKey(job) : "", siPath: job ? form!.sample!.si : "",
      blPath: job ? form!.sample!.bl : "", status: job || stored ? "กำลังเปิดไฟล์ SI / BL เดิมที่ใช้สอน..." : "", reading: false } },
    () => { if (job || stored) void this.start(); });
  }

  /** The jobs, the template's carrier first, so changing a template starts among that carrier's jobs. */
  private jobsFor(form: BlFormModel | null) {
    const same = (job: SampleJobModel) => Boolean(form && BlForms.sameCarrier(job.carrier, form.carrier));
    return [...this.state.jobs].sort((a, b) => Number(same(b)) - Number(same(a)));
  }

  /** A job chosen: its SI, and its accepted BL (else its last draft), ready to teach on. */
  private chooseJob(key: string) {
    const job = this.state.jobs.find(entry => jobKey(entry) === key);
    const si = job?.files.find(file => file.kind === "si");
    const bl = job?.files.find(file => file.kind === "final") ?? job?.files.filter(file => file.kind === "draft").at(-1);
    this.setState(({ picking }) => ({ picking: picking && { ...picking, job: job ? key : "", siPath: si?.path ?? "", blPath: bl?.path ?? "" } }));
  }

  private static ready(picking: Picking | null) {
    if (!picking) return false;
    if (picking.source === "stored") return Boolean(picking.form?.storedFiles);
    return picking.source === "library" ? Boolean(picking.siPath && picking.blPath) : Boolean(picking.si && picking.bl);
  }

  /** The chosen pair as files: fetched from this machine's sample folder or from the template, or the ones picked by hand. */
  private async files(picking: Picking): Promise<{ si: File; bl: File } | null> {
    if (picking.source === "upload") return picking.si && picking.bl ? { si: picking.si, bl: picking.bl } : null;
    if (picking.source === "stored") {
      const form = picking.form;
      if (!form?.storedFiles) return null;
      this.setState(({ picking: now }) => ({ picking: now && { ...now, status: "กำลังโหลดไฟล์ SI / BL เดิมของแม่แบบ..." } }));
      const [si, bl] = await Promise.all([blFormApiService.sampleFile(form.id, "si", form.storedFiles.si),
        blFormApiService.sampleFile(form.id, "bl", form.storedFiles.bl)]);
      return { si, bl };
    }
    const job = this.state.jobs.find(entry => jobKey(entry) === picking.job);
    const si = job?.files.find(file => file.path === picking.siPath);
    const bl = job?.files.find(file => file.path === picking.blPath);
    if (!si || !bl) return null;
    this.setState(({ picking: now }) => ({ picking: now && { ...now, status: "กำลังโหลดไฟล์จากเครื่อง..." } }));
    const [siFile, blFile] = await Promise.all([sampleApiService.file(si), sampleApiService.file(bl)]);
    return { si: siFile, bl: blFile };
  }

  private refresh = async () => {
    this.setState({ loading: true });
    try {
      this.setState({ forms: await blFormApiService.list() });
    } catch (error) {
      Toast.error(error, "โหลดแม่แบบสายเรือไม่สำเร็จ");
    } finally {
      this.setState({ loading: false });
    }
  };

  private pick(side: "si" | "bl", files: FileList | null) {
    const file = files?.[0] ?? null;
    if (file && !/\.pdf$/i.test(file.name)) return void Toast.warning("ไฟล์นี้ไม่ใช่ PDF", { description: `“${file.name}”` });
    this.setState(({ picking }) => ({ picking: picking && { ...picking, [side]: file } }));
  }

  /** Reads the sample pair (OCR for scans), then opens the editor on it. Files picked by hand are kept when the template is saved. */
  private start = async () => {
    const picking = this.state.picking;
    if (!picking || !FormsPage.ready(picking)) return;
    const form = picking.form;
    this.setState({ picking: { ...picking, reading: true } });
    try {
      const files = await this.files(picking);
      if (!files) throw new Error("ไม่พบไฟล์ที่เลือก");
      const { si, bl } = files;
      // The template's own boxes on a scanned sample are read again one by one, as a comparison does.
      const pages = await new CompareService().readSiBl(si, bl,
        status => this.setState(({ picking: now }) => ({ picking: now && { ...now, status } })), form ? [form] : []);
      const sample = picking.source === "library" ? { si: picking.siPath, bl: picking.blPath } : undefined;
      this.setState({ picking: null, editing: { si, bl, pages, form, sample, filesStored: picking.source === "stored" } });
    } catch (error) {
      Toast.error(error, picking.source === "stored" ? "เปิดไฟล์เดิมของแม่แบบไม่สำเร็จ เลือกไฟล์ใหม่ได้" : "อ่านไฟล์ตัวอย่างไม่สำเร็จ");
      // The kept pair could not be opened: the dialog stays, to pick files instead.
      this.setState(({ picking: now }) => ({ picking: now && { ...now, reading: false, status: "",
        source: now.source === "stored" ? this.pickSource() : now.source } }));
    }
  };

  private saved = (form: BlFormModel) => {
    this.setState(({ forms }) => ({ editing: null,
      forms: [...forms.filter(entry => entry.id !== form.id), form].sort((a, b) => a.carrier.localeCompare(b.carrier) || a.id - b.id) }));
  };

  private remove = async () => {
    const target = this.state.deleteTarget;
    if (!target) return;
    this.setState({ deleting: true });
    try {
      await blFormApiService.remove(target.id);
      Toast.success(`ลบแม่แบบสายเรือ ${target.carrier} แล้ว`);
      this.setState(({ forms }) => ({ forms: forms.filter(form => form.id !== target.id), deleteTarget: null }));
    } catch (error) {
      Toast.error(error, "ลบแม่แบบไม่สำเร็จ");
    } finally {
      this.setState({ deleting: false });
    }
  };

  /**
   * Templates from a forms.json (this page's export, or drafted by the sample evaluation), saved one by one
   * through the API so each is checked as if taught here. A carrier that already has a template with regions
   * is left alone: importing never overwrites what an admin taught.
   */
  private import = async (files: FileList | null) => {
    const file = files?.[0];
    if (this.importInput.current) this.importInput.current.value = "";
    if (!file) return;
    let list: TaughtBlForm[];
    try {
      const parsed: unknown = JSON.parse(await file.text());
      if (!Array.isArray(parsed)) throw new Error("not a list");
      list = parsed as TaughtBlForm[];
    } catch {
      return void Toast.warning("ไฟล์นี้ไม่ใช่ forms.json", { description: `“${file.name}” ต้องเป็นรายการแม่แบบที่ส่งออกจากหน้านี้` });
    }
    this.setState({ importing: true });
    const saved: string[] = [], skipped: string[] = [], failed: string[] = [];
    for (const form of list) {
      const existing = this.state.forms.find(entry => BlForms.sameCarrier(entry.carrier, form.carrier ?? ""));
      if (existing?.regions?.length) {
        skipped.push(existing.carrier);
        continue;
      }
      try {
        saved.push((await blFormApiService.save(form, existing?.id)).carrier);
      } catch (error) {
        failed.push(`${form.carrier || "(ไม่มีชื่อ)"}: ${describeError(error, "").description}`);
      }
    }
    this.setState({ importing: false });
    await this.refresh();
    if (saved.length) Toast.success(`นำเข้าแม่แบบ ${saved.length} สาย: ${saved.join(", ")}`,
      { description: "เปิด “แก้” ทีละสายเพื่อตรวจกรอบ กรอบที่ขึ้นไม่ผ่านให้ลากใหม่หรือเปลี่ยนกฎ" });
    if (skipped.length) Toast.info(`ข้าม ${skipped.length} สายที่มีแม่แบบอยู่แล้ว: ${skipped.join(", ")}`,
      { description: "แม่แบบที่สอนไว้แล้วไม่ถูกเขียนทับ ถ้าจะใช้ของใหม่ให้ลบของเดิมก่อน" });
    if (failed.length) Toast.danger(`นำเข้าไม่ได้ ${failed.length} สาย`, { description: failed.join(" · "), timeout: 15000 });
    if (!saved.length && !skipped.length && !failed.length) Toast.warning("ไฟล์นี้ไม่มีแม่แบบ");
  };

  /** The templates as forms.json, the file the sample-set evaluation (npm run eval) reads. */
  private export = () => {
    const forms = this.state.forms.map(({ carrier, keywords, page, boxes, siKeywords, regions, sample }) =>
      ({ carrier, keywords, page, boxes, ...siKeywords && { siKeywords }, ...regions && { regions }, ...sample && { sample } }));
    downloadTextFile("forms.json", JSON.stringify(forms, null, 2), "application/json");
  };

  private visibleForms() {
    const { forms, query, filter } = this.state;
    const needle = query.trim().toLowerCase();
    return forms.filter(form => {
      const hasRules = Boolean(form.regions?.length);
      if (filter === "rules" && !hasRules) return false;
      if (filter === "legacy" && hasRules) return false;
      if (!needle) return true;
      return [form.carrier, ...form.keywords].some(text => text.toLowerCase().includes(needle));
    });
  }

  private renderToolbar() {
    const { forms, query, filter } = this.state;
    const withRules = forms.filter(form => form.regions?.length).length;
    const tabs: { id: ListFilter; label: string; count: number }[] = [
      { id: "all", label: "ทั้งหมด", count: forms.length },
      { id: "rules", label: "มีกฎแล้ว", count: withRules },
      { id: "legacy", label: "แบบเดิม", count: forms.length - withRules },
    ];
    return <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div role="tablist" aria-label="กรองแม่แบบ" className="flex w-fit gap-1 rounded-xl bg-surface-secondary/80 p-1 ring-1 ring-separator">
        {tabs.map(tab => {
          const active = filter === tab.id;
          return <button key={tab.id} type="button" role="tab" aria-selected={active}
            className={`flex items-center gap-2 rounded-lg px-3 py-1.5 text-sm font-medium transition-all ${active
              ? "bg-surface text-foreground shadow-[0_1px_3px_rgb(6_78_59/0.12)] ring-1 ring-separator"
              : "text-muted hover:text-foreground"}`}
            onClick={() => this.setState({ filter: tab.id })}>
            {tab.label}
            <span className={`rounded-md px-1.5 text-xs tabular-nums ${active ? "bg-accent-soft text-accent-soft-foreground" : "bg-default text-muted"}`}>
              {tab.count}
            </span>
          </button>;
        })}
      </div>
      <SearchField className="sm:max-w-xs" label="ค้นหาสายเรือ" placeholder="ค้นหาสายเรือหรือคำที่ใช้จำ..." value={query}
        onChange={value => this.setState({ query: value })} />
    </div>;
  }

  private renderCard(form: BlFormModel) {
    const { isAdmin } = this.state;
    const regions = form.regions ?? [];
    const rules = regions.reduce((sum, region) => sum + region.rules.length, 0);
    const shownKeywords = form.keywords.slice(0, 3);
    const moreKeywords = form.keywords.length - shownKeywords.length;
    return <article key={form.id}
      className="panel group flex flex-col gap-4 p-5 hover:-translate-y-0.5 hover:border-accent/30 hover:shadow-[0_2px_4px_rgb(6_78_59/0.04),0_18px_40px_-18px_rgb(6_78_59/0.35)] motion-safe:transition-all">
      <div className="flex items-start gap-3">
        <span aria-hidden="true" className={`grid size-11 shrink-0 place-items-center rounded-xl bg-gradient-to-br ${avatarGradient(form.carrier)} text-sm font-bold text-white shadow-[0_6px_16px_-6px_rgb(5_150_105/0.6)]`}>
          {form.carrier.slice(0, 2).toUpperCase()}
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-base font-semibold tracking-tight text-foreground">{form.carrier}</h2>
          {form.sample
            ? <p className="truncate text-xs text-muted" title={`${form.sample.si}\n${form.sample.bl}`}>
                สอนจากงาน {form.sample.si.split("/").slice(0, 2).join(" · ")}</p>
            : form.storedFiles
              ? <p className="truncate text-xs text-muted" title={`SI: ${form.storedFiles.si}\nBL: ${form.storedFiles.bl}`}>
                  สอนจาก {form.storedFiles.si} · {form.storedFiles.bl}</p>
              : <p className="text-xs text-muted">สอนจากไฟล์ที่เลือกเอง</p>}
        </div>
        {regions.length
          ? <Chip color="success" variant="soft">มีกฎ</Chip>
          : <Chip color="warning" variant="soft">แบบเดิม</Chip>}
      </div>

      {regions.length
        ? <div className="grid grid-cols-2 gap-2">
            <div className="rounded-xl bg-surface-secondary px-3 py-2">
              <p className="text-lg font-bold tabular-nums text-foreground">{regions.length}</p>
              <p className="text-xs text-muted">กรอบ</p>
            </div>
            <div className="rounded-xl bg-surface-secondary px-3 py-2">
              <p className="text-lg font-bold tabular-nums text-foreground">{rules}</p>
              <p className="text-xs text-muted">กฎที่ตรวจ</p>
            </div>
          </div>
        : <div className="flex items-start gap-2 rounded-xl bg-warning-soft px-3 py-2.5 text-xs text-warning">
            <AlertTriangle size={14} aria-hidden="true" className="mt-0.5 shrink-0" />
            <span>กรอบ BL {Object.keys(form.boxes).length} หัวข้อ ยังไม่มีกฎ ระบบตรวจแบบเดิม</span>
          </div>}

      <div className="flex flex-wrap items-center gap-1.5">
        {shownKeywords.length
          ? <>
              {shownKeywords.map(keyword => <Chip key={keyword} variant="soft">{keyword}</Chip>)}
              {moreKeywords > 0 && <span className="text-xs text-muted" title={form.keywords.slice(3).join(", ")}>+{moreKeywords}</span>}
            </>
          : <span className="text-xs text-muted">จำ BL จากชื่อสายเรือ</span>}
      </div>

      {regions.length > 0 && <Disclosure title={<span className="flex items-center gap-1.5"><Layers size={13} aria-hidden="true" />ดูกรอบและกฎ</span>}>
        <ul className="grid gap-2">
          {regions.map(region => <li key={region.id} className="rounded-lg border border-separator px-3 py-2 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="font-medium text-foreground">{region.label}</span>
              <span className="shrink-0 rounded-md bg-accent-soft px-1.5 py-0.5 text-[10px] font-semibold text-accent-soft-foreground">{sideLabel(region)}</span>
            </div>
            <p className="mt-1 text-muted">{region.rules.map(rule => TemplateRules.describe(rule)).join(" · ")}</p>
          </li>)}
        </ul>
      </Disclosure>}

      <div className="mt-auto flex items-center justify-between gap-2 border-t border-separator pt-3">
        <span className="flex items-center gap-1.5 text-xs text-muted"
          title={form.updatedAt ? new Date(form.updatedAt).toLocaleString("th-TH", { dateStyle: "medium", timeStyle: "short" }) : undefined}>
          <Clock size={13} aria-hidden="true" />
          {form.updatedAt ? relativeTime(form.updatedAt) : "-"}
        </span>
        {isAdmin && <span className="flex items-center gap-1">
          <Button size="sm" variant="ghost" className="text-accent hover:bg-accent-soft" onPress={() => this.open(form)}>
            <Pencil size={14} aria-hidden="true" />แก้</Button>
          <Button size="sm" variant="ghost" isIconOnly aria-label={`แก้แม่แบบ ${form.carrier} ด้วยไฟล์ตัวอย่างอื่น`}
            className="text-muted hover:text-foreground" onPress={() => this.open(form, true)}><FolderOpen size={14} aria-hidden="true" /></Button>
          <Button size="sm" variant="ghost" isIconOnly aria-label={`ลบแม่แบบ ${form.carrier}`}
            className="text-muted hover:bg-danger-soft hover:text-danger" onPress={() => this.setState({ deleteTarget: form })}><Trash2 size={14} aria-hidden="true" /></Button>
        </span>}
      </div>
    </article>;
  }

  private renderList() {
    const { forms, loading, isAdmin } = this.state;
    if (loading) {
      return <div aria-busy="true" aria-label="กำลังโหลด" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {[0, 1, 2].map(index => <div key={index} className="panel grid gap-4 p-5">
          <div className="flex items-center gap-3">
            <div className="size-11 animate-pulse rounded-xl bg-surface-tertiary" />
            <div className="grid flex-1 gap-2"><div className="h-4 w-1/2 animate-pulse rounded bg-surface-tertiary" /><div className="h-3 w-3/4 animate-pulse rounded bg-surface-secondary" /></div>
          </div>
          <div className="h-14 animate-pulse rounded-xl bg-surface-secondary" />
          <div className="h-3 w-1/3 animate-pulse rounded bg-surface-secondary" />
        </div>)}
      </div>;
    }
    if (!forms.length) {
      return <div className="panel">
        <EmptyState icon={<span className="grid size-14 place-items-center rounded-2xl bg-accent-soft text-accent"><ScanText size={26} strokeWidth={1.75} /></span>}
          title="ยังไม่มีแม่แบบสายเรือ"
          description="สายที่ยังไม่มีแม่แบบ ระบบจะเดาช่องจากชื่อหัวข้อเอง สอนแม่แบบเพื่อให้ตรวจตามกรอบและกฎที่กำหนด"
          action={isAdmin ? <Button className="mt-2" variant="primary" onPress={() => this.open(null)}><FileUp size={15} aria-hidden="true" />สอนแม่แบบแรก</Button> : undefined} />
      </div>;
    }
    const visible = this.visibleForms();
    return <div className="grid gap-4">
      {this.renderToolbar()}
      {visible.length
        ? <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{visible.map(form => this.renderCard(form))}</div>
        : <div className="panel"><EmptyState icon={<SearchX size={22} />} title="ไม่พบสายเรือที่ตรงกัน" description="ลองเปลี่ยนคำค้นหาหรือตัวกรอง" /></div>}
    </div>;
  }

  private renderLibrary(picking: Picking) {
    const job = this.state.jobs.find(entry => jobKey(entry) === picking.job);
    const fileOptions = (kinds: SampleFileModel["kind"][]) => (job?.files ?? []).filter(file => kinds.includes(file.kind))
      .map(file => ({ id: file.path, label: `${file.name} · ${file.fileName}`, textValue: file.fileName }));
    const setPath = (side: "siPath" | "blPath", key: string | null) =>
      this.setState(({ picking: now }) => ({ picking: now && { ...now, [side]: key ?? "" } }));
    return <>
      <Autocomplete label="งาน" placeholder="เลือกงาน" searchPlaceholder="ค้นหาสายเรือหรือเลขงาน" isDisabled={picking.reading}
        value={picking.job || null}
        options={this.jobsFor(picking.form).map(entry => ({ id: jobKey(entry), label: `${entry.carrier} · ${entry.job}` }))}
        onChange={key => this.chooseJob(key === null ? "" : String(key))} />
      {job && <>
        <Select label="SI ตัวอย่าง" placeholder="เลือกไฟล์ SI" isDisabled={picking.reading} value={picking.siPath || null}
          options={fileOptions(["si"])} emptyContent="งานนี้ไม่มีไฟล์ SI" onSelectionChange={key => setPath("siPath", key)} />
        <Select label="BL ตัวอย่าง" placeholder="เลือกไฟล์ BL" isDisabled={picking.reading} value={picking.blPath || null}
          options={fileOptions(BL_KINDS)} emptyContent="งานนี้ไม่มีไฟล์ BL" onSelectionChange={key => setPath("blPath", key)} />
        {job.note && <p className="text-xs text-muted">หมายเหตุของงาน: {job.note}</p>}
      </>}
    </>;
  }

  private renderPicking() {
    const picking = this.state.picking;
    return <Modal isOpen={Boolean(picking)} onOpenChange={open => { if (!open && !picking?.reading) this.setState({ picking: null }); }}
      title={picking?.form ? `แก้แม่แบบ ${picking.form.carrier}: เลือก SI กับ BL ตัวอย่าง` : "สอนแม่แบบสายเรือใหม่: เลือก SI กับ BL ตัวอย่าง"}
      footer={<>
        <Button variant="ghost" isDisabled={picking?.reading} onPress={() => this.setState({ picking: null })}>ยกเลิก</Button>
        <Button variant="primary" isDisabled={!FormsPage.ready(picking)} isPending={picking?.reading} onPress={() => void this.start()}>เริ่มสอน</Button>
      </>}>
      {picking && <div className="grid gap-3">
        {picking.source === "stored" ? <p className="text-sm text-muted">เปิดไฟล์ที่ใช้สอนครั้งก่อน: SI {picking.form?.storedFiles?.si} · BL {picking.form?.storedFiles?.bl}</p> : <>
        <p className="text-sm text-muted">ใช้ SI กับ BL ของงานเดียวกัน 1 คู่ · ไฟล์ที่เลือกเองจะเก็บไว้กับแม่แบบตอนบันทึก เพื่อเปิดอีกครั้งตอนแก้</p>
        {this.state.jobs.length > 0 && <SegmentedControl<Picking["source"]> aria-label="ที่มาของไฟล์" value={picking.source}
          onChange={source => this.setState(({ picking: now }) => ({ picking: now && { ...now, source } }))}
          options={[{ id: "library", label: "งานที่มีในเครื่อง" }, { id: "upload", label: "เลือกไฟล์เอง" }]} />}
        {picking.source === "library" ? this.renderLibrary(picking) : <>
        <label className="grid gap-1 text-sm font-medium">SI ตัวอย่าง (PDF)
          <FileInput aria-label="SI ตัวอย่าง (PDF)" accept="application/pdf,.pdf" disabled={picking.reading}
            onChange={event => this.pick("si", (event.target as HTMLInputElement).files)} />
        </label>
        <label className="grid gap-1 text-sm font-medium">BL ตัวอย่างของสายนี้ (PDF)
          <FileInput aria-label="BL ตัวอย่างของสายนี้ (PDF)" accept="application/pdf,.pdf" disabled={picking.reading}
            onChange={event => this.pick("bl", (event.target as HTMLInputElement).files)} />
        </label>
        </>}
        </>}
        {picking.status && <p className="text-xs text-muted" aria-live="polite">{picking.status}</p>}
      </div>}
    </Modal>;
  }

  render() {
    const { editing, loading, forms, deleteTarget, deleting, isAdmin } = this.state;
    return <main className={`mx-auto grid w-full gap-6 px-4 pb-12 pt-10 sm:px-6 ${editing ? "max-w-[120rem]" : "max-w-6xl"}`}>
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="grid gap-1">
          {!editing && <p className="eyebrow">Carrier templates</p>}
          <h1 className="page-title">{editing ? `${editing.form ? "แก้" : "สอน"}แม่แบบสายเรือ${editing.form ? ` ${editing.form.carrier}` : ""}` : "แม่แบบสายเรือ"}</h1>
          <p className="page-subtitle max-w-xl">{editing ? `คลุมกรอบบน ${editing.si.name} และ ${editing.bl.name}` :
            "สอนครั้งเดียวต่อสายเรือ แล้วระบบจะตรวจ BL ของสายนั้นตามกรอบและกฎที่ตั้งไว้"}</p>
        </div>
        {!editing && <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-0.5 rounded-xl bg-surface/80 p-1 ring-1 ring-separator">
            <Button size="sm" variant="ghost" aria-label="รีเฟรช" isIconOnly onPress={() => void this.refresh()} isDisabled={loading}>
              <RefreshCw size={15} aria-hidden="true" className={loading ? "animate-spin" : ""} />
            </Button>
            <Button size="sm" variant="ghost" onPress={this.export} isDisabled={!forms.length}>
              <Download size={15} aria-hidden="true" /> ส่งออก
            </Button>
            {isAdmin && <>
              <input ref={this.importInput} type="file" accept="application/json,.json" className="hidden" aria-hidden="true" tabIndex={-1}
                onChange={event => void this.import(event.target.files)} />
              <Button size="sm" variant="ghost" isPending={this.state.importing} onPress={() => this.importInput.current?.click()}>
                <Upload size={15} aria-hidden="true" /> นำเข้า
              </Button>
            </>}
            <Link href="/misreads" className="flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm font-medium text-muted no-underline hover:bg-default hover:text-foreground">
              <AlertTriangle size={15} aria-hidden="true" /> รายงานระบบพลาด
            </Link>
          </div>
          {isAdmin
            ? <Button variant="primary" onPress={() => this.open(null)}>
                <FileUp size={16} aria-hidden="true" /> สอนแม่แบบใหม่
              </Button>
            : <span className="flex items-center gap-1.5 rounded-xl bg-surface-secondary px-3 py-2 text-xs text-muted ring-1 ring-separator">
                <Lock size={13} aria-hidden="true" /> เฉพาะผู้ดูแลระบบแก้ไขได้
              </span>}
        </div>}
      </header>
      {editing ? <CarrierTemplateEditor key={`${editing.si.name}-${editing.bl.name}-${editing.form?.id ?? "new"}`} siFile={editing.si} blFile={editing.bl}
        pages={editing.pages} form={editing.form} sample={editing.sample} filesStored={editing.filesStored} onSaved={this.saved} onCancel={() => this.setState({ editing: null })} /> : this.renderList()}
      {this.renderPicking()}
      <Modal isOpen={Boolean(deleteTarget)} onOpenChange={open => { if (!open) this.setState({ deleteTarget: null }); }}
        title={`ลบแม่แบบสายเรือ ${deleteTarget?.carrier ?? ""}?`}
        footer={<>
          <Button variant="ghost" onPress={() => this.setState({ deleteTarget: null })}>ยกเลิก</Button>
          <Button variant="danger" isPending={deleting} onPress={() => void this.remove()}>ลบแม่แบบ</Button>
        </>}>
        <p className="text-sm">BL ของสายเรือนี้จะกลับไปตรวจแบบเดิม (ระบบหาช่องเองจากชื่อหัวข้อ)</p>
      </Modal>
    </main>;
  }
}
