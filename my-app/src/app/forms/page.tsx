"use client";

import { Component, createRef } from "react";
import { Download, FileUp, FolderOpen, Pencil, RefreshCw, ScanText, Trash2, Upload } from "lucide-react";
import { CarrierTemplateEditor } from "@/components/compare/carrierTemplateEditor";
import { Autocomplete, Button, Card, Chip, EmptyState, FileInput, Link, Modal, SegmentedControl, Select, Spinner, Table, Toast } from "@/components/ui";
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
 * already on this machine (the sample folder, as on the "ทดสอบงานจริง" page) or from files picked by hand.
 */
type Picking = {
  form: BlFormModel | null;
  source: "library" | "upload";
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
const BL_KINDS: SampleFileModel["kind"][] = ["draft", "final"];

type FormsPageState = {
  forms: BlFormModel[];
  loading: boolean;
  isAdmin: boolean;
  picking: Picking | null;
  /** The sample jobs on this machine; empty where there are none (production, or no sample folder). */
  jobs: SampleJobModel[];
  /** The template being taught, on the sample just read. */
  editing: { si: File; bl: File; pages: { si: OcrPageModel[]; bl: OcrPageModel[] }; form: BlFormModel | null; sample?: TemplateSample } | null;
  deleteTarget: BlFormModel | null;
  deleting: boolean;
  importing: boolean;
};

/**
 * Carrier templates ("แม่แบบสายเรือ"): an admin covers each value on a sample SI and BL of a carrier and sets
 * its rules once; every later comparison of that carrier's BL checks those regions only.
 */
export default class FormsPage extends Component<object, FormsPageState> {
  state: FormsPageState = { forms: [], loading: true, isAdmin: false, picking: null, jobs: [], editing: null, deleteTarget: null, deleting: false, importing: false };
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

  /**
   * Starts teaching: a template taught on files of this machine's sample folder opens on them again at once
   * (`choose` asks instead, to change the sample); otherwise the dialog asks for an SI and a BL.
   */
  private open(form: BlFormModel | null, choose = false) {
    const source = this.state.jobs.length ? "library" : "upload";
    const job = choose ? undefined : this.sampleJob(form?.sample);
    this.setState({ picking: { form, source, si: null, bl: null, job: job ? jobKey(job) : "", siPath: job ? form!.sample!.si : "",
      blPath: job ? form!.sample!.bl : "", status: job ? "กำลังเปิดไฟล์ตัวอย่างที่ใช้สอน..." : "", reading: false } },
    () => { if (job) void this.start(); });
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
    return picking.source === "library" ? Boolean(picking.siPath && picking.blPath) : Boolean(picking.si && picking.bl);
  }

  /** The chosen pair as files: fetched from this machine's sample folder, or the ones picked by hand. */
  private async files(picking: Picking): Promise<{ si: File; bl: File } | null> {
    if (picking.source === "upload") return picking.si && picking.bl ? { si: picking.si, bl: picking.bl } : null;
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

  /** Reads the sample pair (OCR for scans), then opens the editor on it. PDFs are not kept. */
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
      this.setState({ picking: null, editing: { si, bl, pages, form, sample } });
    } catch (error) {
      Toast.error(error, "อ่านไฟล์ตัวอย่างไม่สำเร็จ");
      this.setState(({ picking: now }) => ({ picking: now && { ...now, reading: false, status: "" } }));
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

  private renderList() {
    const { forms, loading, isAdmin } = this.state;
    return <Card className="overflow-hidden !p-0" contentClassName="!p-0">
      <Table<BlFormModel> aria-label="แม่แบบสายเรือ" items={loading ? [] : forms} getKey={form => form.id}
        emptyContent={loading ? <div className="flex justify-center py-8"><Spinner label="กำลังโหลด..." /></div> :
          <EmptyState icon={<ScanText size={20} strokeWidth={1.75} />} title="ยังไม่มีแม่แบบ"
            description="สายเรือที่ยังไม่มีแม่แบบ ระบบตรวจจากชื่อหัวข้อช่องเองทุกหัวข้อ (เดา) · สายที่มีแม่แบบ หัวข้อที่สอนกรอบไว้ตรวจตามกฎของกรอบ ที่เหลือตรวจเหมือนเดิม" />}
        columns={[
          { id: "carrier", label: "สายเรือ", isRowHeader: true, className: "whitespace-nowrap font-medium", render: form => <span className="grid">
            {form.carrier}
            {form.sample && <span className="text-[11px] font-normal text-muted" title={`${form.sample.si}\n${form.sample.bl}`}>
              สอนจากงาน {form.sample.si.split("/").slice(0, 2).join(" · ")}</span>}
          </span> },
          { id: "keywords", label: "คำที่ใช้จำ BL", render: form => form.keywords.length ? <span className="flex flex-wrap gap-1">
            {form.keywords.map(keyword => <Chip key={keyword} size="sm" variant="soft">{keyword}</Chip>)}</span> :
            <span className="text-xs text-muted">จากชื่อสายเรือ</span> },
          { id: "regions", label: "กรอบและกฎ", className: "text-xs text-muted", render: form => form.regions?.length ?
            <span className="grid gap-0.5">{form.regions.map(region => <span key={region.id}>
              <span className="font-medium text-foreground">{region.label}</span> ({region.si ? "SI" : ""}{region.si && region.bl ? "↔" : ""}{region.bl ? "BL" : ""}):{" "}
              {region.rules.map(rule => TemplateRules.describe(rule)).join(" · ")}</span>)}</span> :
            `ฟอร์มแบบเดิม: กรอบ BL ${Object.keys(form.boxes).length} หัวข้อ (ยังไม่มีกฎ ตรวจแบบเดิม)` },
          { id: "updated", label: "แก้ล่าสุด", className: "whitespace-nowrap text-xs text-muted",
            render: form => form.updatedAt ? new Date(form.updatedAt).toLocaleString("th-TH", { dateStyle: "medium", timeStyle: "short" }) : "-" },
          ...(isAdmin ? [{ id: "actions", label: "จัดการ", hideHeader: true, render: (form: BlFormModel) => <span className="flex justify-end gap-1">
            <Button size="sm" variant="ghost" onPress={() => this.open(form)}>
              <Pencil size={14} aria-hidden="true" />แก้</Button>
            <Button size="sm" variant="ghost" isIconOnly aria-label={`แก้แม่แบบ ${form.carrier} ด้วยไฟล์ตัวอย่างอื่น`}
              onPress={() => this.open(form, true)}><FolderOpen size={14} aria-hidden="true" /></Button>
            <Button size="sm" variant="ghost" isIconOnly aria-label={`ลบแม่แบบ ${form.carrier}`}
              onPress={() => this.setState({ deleteTarget: form })}><Trash2 size={14} aria-hidden="true" /></Button>
          </span> }] : []),
        ]} />
    </Card>;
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
        <p className="text-sm text-muted">ใช้ SI กับ BL ของงานเดียวกัน 1 คู่ ระบบเก็บแค่ตำแหน่งกรอบและกฎ ไม่เก็บไฟล์</p>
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
        {picking.status && <p className="text-xs text-muted" aria-live="polite">{picking.status}</p>}
      </div>}
    </Modal>;
  }

  render() {
    const { editing, loading, forms, deleteTarget, deleting, isAdmin } = this.state;
    return <main className={`mx-auto grid w-full gap-6 px-4 pb-12 pt-10 sm:px-6 ${editing ? "max-w-[120rem]" : "max-w-6xl"}`}>
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="page-title">{editing ? `${editing.form ? "แก้" : "สอน"}แม่แบบสายเรือ${editing.form ? ` ${editing.form.carrier}` : ""}` : "แม่แบบสายเรือ"}</h1>
          <p className="page-subtitle">{editing ? `คลุมกรอบบน ${editing.si.name} และ ${editing.bl.name}` :
            "สอนครั้งเดียวต่อสายเรือ: คลุมค่าบน SI และ BL ตัวอย่าง แล้วตั้งกฎของแต่ละกรอบ BL สายนั้นครั้งต่อไประบบจะตรวจตามนี้เท่านั้น"}</p>
        </div>
        {!editing && <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="outline" onPress={() => void this.refresh()} isDisabled={loading}>
            <RefreshCw size={14} aria-hidden="true" className={loading ? "animate-spin" : ""} /> รีเฟรช
          </Button>
          <Link href="/misreads" className="text-sm">รายงานระบบพลาด</Link>
          <Button size="sm" variant="outline" onPress={this.export} isDisabled={!forms.length}>
            <Download size={14} aria-hidden="true" /> ส่งออก forms.json
          </Button>
          {isAdmin && <>
            <input ref={this.importInput} type="file" accept="application/json,.json" className="hidden" aria-hidden="true" tabIndex={-1}
              onChange={event => void this.import(event.target.files)} />
            <Button size="sm" variant="outline" isPending={this.state.importing} onPress={() => this.importInput.current?.click()}>
              <Upload size={14} aria-hidden="true" /> นำเข้า forms.json
            </Button>
          </>}
          {isAdmin && <Button size="sm" variant="primary" onPress={() => this.open(null)}>
            <FileUp size={14} aria-hidden="true" /> สอนแม่แบบสายเรือใหม่
          </Button>}
        </div>}
      </header>
      {!editing && !isAdmin && <p className="text-sm text-muted">เฉพาะผู้ดูแลระบบสอนหรือแก้แม่แบบได้</p>}
      {editing ? <CarrierTemplateEditor key={`${editing.si.name}-${editing.bl.name}-${editing.form?.id ?? "new"}`} siFile={editing.si} blFile={editing.bl}
        pages={editing.pages} form={editing.form} sample={editing.sample} onSaved={this.saved} onCancel={() => this.setState({ editing: null })} /> : this.renderList()}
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
