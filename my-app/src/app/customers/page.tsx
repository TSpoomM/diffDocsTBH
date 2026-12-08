"use client";

import { Component, type FormEvent } from "react";
import { History, ListChecks, MapPin, Plus, Users } from "lucide-react";
import { FilePicker } from "@/components/compare/filePicker";
import { PdfFrame } from "@/components/compare/pdfFrame";
import type { PdfHighlight, PdfSide } from "@/core/models/compare/pdfViewer.model";
import type { Located } from "@/core/models/compare/siBlField.model";
import { SiBlHighlightService } from "@/core/services/compare/siBlHighlight.service";
import { Alert, Button, Card, Checkbox, Chip, Disclosure, EmptyState, Form, Input, Modal, Select, Spinner, TextArea, Toast } from "@/components/ui";
import type { CheckMethod, CustomerProfile, CustomerProfileLog, CustomerProfileLogAction, HeadingRule, SiAnalysis } from "@/core/models/compare/customerProfile.model";
import { customerProfileApiService } from "@/core/services/client/customerProfile-api.service";
import { sessionApiService } from "@/core/services/client/session-api.service";
import { CompareService } from "@/core/services/compare/compare.service";
import { CustomerProfileRules } from "@/core/services/compare/customerProfile.rules";
import { ALWAYS_ON_CHECKS, checkMethods, HEADING_RULE_METHODS, SI_BL_CHECK_OPTIONS, SI_BL_FIELDS, type MethodOption } from "@/core/services/compare/siBlFields";

type Draft = { id?: number; name: string; keywordsText: string; checks: string[]; phrasesText: string; forbiddenText: string; checklistText: string;
  methods: Record<string, CheckMethod>; headingRules: HeadingRule[] };

/** One line of the check list: a known check (`checkId`) or an SI heading the BL has no box for (`headingTitle`). */
type CheckRow = { key: string; title: string; value: string; hint: string; fromSi: boolean; checkId?: string; headingTitle?: string;
  /** Where the heading and its value are on the sample SI, when it was read from one. */
  at?: { heading: Located[]; value: Located[] } };

type CustomersPageState = {
  profiles: CustomerProfile[];
  isAdmin: boolean;
  loading: boolean;
  saving: boolean;
  deleting: boolean;
  confirmDelete: boolean;
  checksOpen: boolean;
  /** The heading picked in the dialog, and whether it was picked on the SI (the list follows) or in the list (the SI follows). */
  pickedRow: string | null;
  pickedSource: PdfSide | null;
  /** The typed settings (required / forbidden wording, checklist, keywords) are shown. */
  moreOpen: boolean;
  draft: Draft | null;
  siFile: File | null;
  analysis: SiAnalysis | null;
  analyzing: string;
  /** The history dialog: one customer's (`historyFor` = id) or everyone's (null). */
  historyOpen: boolean;
  historyFor: number | null;
  history: CustomerProfileLog[];
  historyLoading: boolean;
  historyError: string;
  /** The newest history entry of the customer being edited. */
  lastChange: CustomerProfileLog | null;
};

// The BL's own checks always run (ALWAYS_ON_CHECKS), so a profile neither lists nor offers them.
const ALL_CHECKS = SI_BL_CHECK_OPTIONS.map(option => option.id).filter(id => !ALWAYS_ON_CHECKS.includes(id));
const ALWAYS_ON_LABELS = SI_BL_CHECK_OPTIONS.filter(option => ALWAYS_ON_CHECKS.includes(option.id)).map(option => option.label);
const emptyDraft = (): Draft => ({ name: "", keywordsText: "", checks: [...ALL_CHECKS], phrasesText: "", forbiddenText: "", checklistText: "",
  methods: {}, headingRules: [] });
const lines = (text: string) => text.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
const ACTION_LABELS: Record<CustomerProfileLogAction, string> = { create: "สร้าง", update: "แก้ไข", delete: "ลบ" };
const ACTION_COLORS = { create: "success", update: "accent", delete: "danger" } as const;
const actor = (entry: CustomerProfileLog) => entry.actorName ? `${entry.actorName} (${entry.actorId})` : entry.actorId;
const when = (date: string) => {
  const parsed = new Date(date);
  return Number.isNaN(parsed.getTime()) ? date : parsed.toLocaleString("th-TH", { dateStyle: "medium", timeStyle: "short" });
};

/** Per-customer SI/BL check lists: what to check and how, and wording the BL must or must not contain. */
export default class CustomersPage extends Component<object, CustomersPageState> {
  private readonly compareService = new CompareService();

  state: CustomersPageState = {
    profiles: [], isAdmin: false, loading: true, saving: false, deleting: false,
    confirmDelete: false, checksOpen: false, draft: null, siFile: null, analysis: null, analyzing: "",
    moreOpen: false, pickedRow: null, pickedSource: null, historyOpen: false, historyFor: null, history: [], historyLoading: false, historyError: "", lastChange: null,
  };

  componentDidMount() {
    void this.initialize();
  }

  componentWillUnmount() {
    void this.compareService.cancel();
  }

  /** Reads a sample SI, then ticks the checks its headings call for and suggests detection keywords. */
  private analyzeSi = async (siFile: File | null) => {
    this.setState({ siFile, analysis: null });
    if (!siFile) return;
    try {
      const analysis = await this.compareService.analyzeSi(siFile, analyzing => this.setState({ analyzing }));
      this.setState(({ draft }) => {
        if (!draft) return { analysis, analyzing: "", checksOpen: false, draft };
        const keywords = [...new Set([...lines(draft.keywordsText), ...analysis.suggestedKeywords])];
        return { analysis, analyzing: "", checksOpen: true, draft: { ...draft, checks: analysis.suggestedChecks,
          keywordsText: keywords.join("\n"), name: draft.name || analysis.suggestedKeywords[0] || "" } };
      });
      const found = analysis.findings.filter(finding => finding.source !== "derived").length;
      if (analysis.scanned) {
        Toast.warning(`อ่าน SI ได้ ${found} หัวข้อ แต่เป็นไฟล์สแกน`, {
          description: "ระบบอ่านจากภาพ (OCR) อาจได้หัวข้อไม่ครบหรือสะกดเพี้ยน · โปรดดูรายการให้ละเอียดก่อนบันทึก", timeout: 10000 });
      } else {
        Toast.success(`อ่าน SI ได้ ${found} หัวข้อ`, { description: "ระบบติ๊กหัวข้อที่ควรตรวจไว้ให้แล้ว เปลี่ยนได้ในรายการ" });
      }
    } catch (error) {
      this.setState({ analyzing: "" });
      Toast.error(error, "อ่าน SI ไม่สำเร็จ");
    }
  };

  /**
   * One row per thing that can be checked: with a sample SI, its headings in the order they appear,
   * then what the SI has no heading for; without one, the saved check list.
   */
  private rows(draft: Draft, analysis: SiAnalysis | null): CheckRow[] {
    const rows: CheckRow[] = [];
    const seen = new Set<string>();
    for (const finding of analysis?.findings ?? []) {
      if (finding.checkId && !seen.has(finding.checkId)) {
        seen.add(finding.checkId);
        const sameName = !finding.checkLabel || finding.checkLabel.toUpperCase() === finding.title.toUpperCase();
        rows.push({ key: finding.checkId, checkId: finding.checkId, title: finding.title, value: finding.value, fromSi: finding.source !== "derived",
          hint: finding.source === "derived" ? finding.reason : sameName ? "" : `เทียบกับช่อง ${finding.checkLabel} ใน BL`,
          at: { heading: finding.headingRects ?? [], value: finding.valueRects ?? [] } });
      } else if (!finding.checkId && finding.source === "heading" && finding.value && !seen.has(`h:${finding.title}`)) {
        seen.add(`h:${finding.title}`);
        rows.push({ key: `h:${finding.title}`, headingTitle: finding.title, title: finding.title, value: finding.value, fromSi: true,
          hint: "BL ไม่มีช่องนี้ ถ้าต้องการ ให้ระบบหาค่านี้ใน BL ได้",
          at: { heading: finding.headingRects ?? [], value: finding.valueRects ?? [] } });
      }
    }
    for (const option of SI_BL_CHECK_OPTIONS.filter(candidate => !seen.has(candidate.id) && !ALWAYS_ON_CHECKS.includes(candidate.id))) {
      rows.push({ key: option.id, checkId: option.id, title: option.label, value: "", fromSi: false,
        hint: analysis ? "ไม่มีใน SI ตัวอย่าง ระบบตรวจจาก BL" : "" });
    }
    for (const rule of draft.headingRules.filter(candidate => !seen.has(`h:${candidate.title}`))) {
      rows.push({ key: `h:${rule.title}`, headingTitle: rule.title, title: rule.title, value: "", fromSi: true, hint: "หัวข้อจาก SI ที่บันทึกไว้" });
    }
    return rows;
  }

  private rowValue(draft: Draft, row: CheckRow): string {
    if (row.headingTitle) return draft.headingRules.find(rule => rule.title === row.headingTitle)?.method ?? "off";
    return draft.checks.includes(row.checkId!) ? draft.methods[row.checkId!] ?? "auto" : "off";
  }

  private setRow(row: CheckRow, value: string) {
    const draft = this.state.draft;
    if (!draft) return;
    if (row.headingTitle) {
      const headingRules = draft.headingRules.filter(rule => rule.title !== row.headingTitle);
      if (value !== "off") headingRules.push({ title: row.headingTitle, method: value as HeadingRule["method"] });
      this.updateDraft({ headingRules });
      return;
    }
    const id = row.checkId!;
    const methods = { ...draft.methods };
    delete methods[id];
    if (value !== "off" && value !== "auto") methods[id] = value as CheckMethod;
    const checks = draft.checks.filter(check => check !== id);
    this.updateDraft({ methods, checks: value === "off" ? checks : [...checks, id] });
  }

  /** On the page: what will be checked, at a glance, and the button that opens the full list. */
  private renderChecksSummary(draft: Draft) {
    const titles = new Map(this.rows(draft, this.state.analysis).map(row => [row.checkId ?? row.key, row.title]));
    const manual = draft.checks.filter(id => draft.methods[id] === "manual").length +
      draft.headingRules.filter(rule => rule.method === "manual").length;
    const exact = draft.checks.filter(id => draft.methods[id] === "exact" || draft.methods[id] === "numberExact").length;
    const count = draft.checks.filter(id => !ALWAYS_ON_CHECKS.includes(id)).length + draft.headingRules.length;
    return <section aria-label="หัวข้อที่ต้องตรวจ" className="grid gap-3 rounded-xl border border-separator p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold">2. ติ๊กหัวข้อที่ต้องตรวจ</h3>
          <p className="text-xs text-muted">ตรวจ {count} หัวข้อ{exact ? ` · พิมพ์เหมือนกันทุกตัว ${exact}` : ""}{manual ? ` · ให้คนดูเอง ${manual}` : ""}</p>
          <p className="text-xs text-muted">ตรวจทุกครั้งเสมอ (ไม่ต้องติ๊ก): {ALWAYS_ON_LABELS.join(" · ")}</p>
        </div>
        <Button type="button" variant="secondary" onPress={() => this.setState({ checksOpen: true })}>
          <ListChecks size={16} aria-hidden="true" /> เลือกหัวข้อ
        </Button>
      </div>
      {count > 0 && <div className="flex flex-wrap gap-1.5">
        {draft.checks.filter(id => !ALWAYS_ON_CHECKS.includes(id)).map(id => <Chip key={id} color={draft.methods[id] === "manual" ? "warning" : draft.methods[id] ? "accent" : "default"}>
          {titles.get(id) ?? id}
        </Chip>)}
        {draft.headingRules.map(rule => <Chip key={rule.title} color={rule.method === "manual" ? "warning" : "accent"}>{rule.title}</Chip>)}
      </div>}
    </section>;
  }

  /** A heading's colour on the SI and in the list; grey while it is not ticked. */
  private static rowColor(index: number, on: boolean): string {
    return on ? SiBlHighlightService.colorOf(index) : "#94a3b8";
  }

  /** Every heading the sample SI has, drawn on it: the title filled, the value outlined, in the row's colour. */
  private siHighlights(draft: Draft, rows: CheckRow[]): PdfHighlight[] {
    return rows.flatMap((row, index) => {
      if (!row.at) return [];
      const on = this.rowValue(draft, row) !== "off";
      const base = { checkId: row.key, label: row.title, status: "matched" as const, color: CustomersPage.rowColor(index, on), muted: !on };
      const merged = (located: Located[]) => [...new Set(located.map(entry => entry.page))].flatMap(page =>
        SiBlHighlightService.mergeAdjacent(located.filter(entry => entry.page === page).map(entry => entry.rect)).map(rect => ({ page, rect })));
      return [
        ...row.at.heading.map((entry, i) => ({ ...base, id: `${row.key}-h-${i}`, page: entry.page, rect: entry.rect, kind: "heading" as const })),
        ...merged(row.at.value).map((entry, i) => ({ ...base, id: `${row.key}-v-${i}`, page: entry.page, rect: entry.rect })),
      ];
    });
  }

  /** A heading picked on the SI (or "ดูใน SI" in the list): the list shows it, the SI moves to it. */
  private pickRow = (key: string, source: PdfSide | null = null) => {
    const same = this.state.pickedRow === key && this.state.pickedSource === source;
    this.setState({ pickedRow: same ? null : key, pickedSource: same ? null : source }, () => {
      if (!same && source) document.getElementById(`row-${key}`)?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    });
  };

  /** One heading: a tick to check it; once ticked, how (the usual way is preselected, so most rows need nothing else). */
  private renderRow(draft: Draft, row: CheckRow, disabled: boolean, index: number) {
    const value = this.rowValue(draft, row);
    const on = value !== "off";
    const methods: MethodOption<string>[] = row.headingTitle ? HEADING_RULE_METHODS : checkMethods(row.checkId!);
    const picked = this.state.pickedRow === row.key;
    const located = Boolean(row.at && (row.at.heading.length || row.at.value.length)) && Boolean(this.state.siFile);
    return <li key={row.key} id={`row-${row.key}`}
      className={`grid gap-2 rounded-lg px-2 py-3 sm:grid-cols-[minmax(0,1fr)_14rem] sm:items-start sm:gap-4 ${picked ? "bg-accent-soft/50 ring-2 ring-accent" : ""}`}>
      <div className="flex min-w-0 items-start gap-2">
        {located && <span aria-hidden="true" style={{ backgroundColor: CustomersPage.rowColor(index, on) }} className="mt-1 size-3.5 shrink-0 rounded-[4px]" />}
        <Checkbox isSelected={on} isDisabled={disabled} className="min-w-0 items-start"
        onChange={(selected: boolean) => this.setRow(row, selected ? methods[0].method : "off")}>
        <span className={`grid min-w-0 gap-0.5 ${on ? "" : "opacity-60"}`}>
          <span className="font-semibold break-words">{row.title}</span>
          {row.value && <span className="text-sm font-normal break-words">{row.value}</span>}
          {row.hint && <span className="text-xs font-normal text-muted">{row.hint}</span>}
        </span>
        </Checkbox>
      </div>
      <div className="grid gap-1.5">
        {on && methods.length > 1 && <Select aria-label={`วิธีตรวจ ${row.title}`} isDisabled={disabled} value={value} className="w-full"
          options={methods.map(option => ({ id: option.method, label: option.label, description: option.description, textValue: option.label }))}
          onSelectionChange={key => { if (key) this.setRow(row, key); }} />}
        {located && <Button type="button" size="sm" variant="ghost" className="justify-self-start text-xs" onPress={() => this.pickRow(row.key)}>
          <MapPin size={14} aria-hidden="true" /> ดูใน SI
        </Button>}
      </div>
    </li>;
  }

  /**
   * The dialog for choosing what to check. With a sample SI, the SI itself is on the left with every
   * heading it has highlighted; picking one there finds it in the list on the right, where it is ticked
   * and given a way to check. Without one, just the list.
   */
  private renderChecksModal(draft: Draft, disabled: boolean) {
    const { analysis, checksOpen, siFile, pickedRow, pickedSource } = this.state;
    const rows = this.rows(draft, analysis);
    const indexed = rows.map((row, index) => ({ row, index }));
    const fromSi = indexed.filter(entry => entry.row.fromSi);
    const others = indexed.filter(entry => !entry.row.fromSi);
    const showSi = Boolean(siFile && analysis);
    const list = <div className={`grid content-start gap-4 ${showSi ? "lg:max-h-[calc(100vh-14rem)] lg:overflow-y-auto lg:pr-1" : ""}`}>
      {analysis ? <p className={`text-sm ${analysis.scanned ? "font-semibold text-amber-700" : "text-muted"}`}>
        {analysis.scanned ? "SI นี้เป็นไฟล์สแกน ระบบอาจอ่านหัวข้อได้ไม่ครบ โปรดดูรายการให้ละเอียด" :
          `อ่าน SI ได้ ${fromSi.length} หัวข้อ ระบบติ๊กหัวข้อที่ควรตรวจไว้ให้แล้ว`}
      </p> : <p className="text-sm text-muted">ใส่ SI ในหน้าหลัก จะเห็นหัวข้อบนเอกสารจริงให้คลิกเลือก</p>}
      <p className="text-sm text-muted">{showSi ? "คลิกหัวข้อบน SI ทางซ้าย แล้วติ๊กว่าจะตรวจไหม สีเดียวกัน = หัวข้อเดียวกัน กรอบเส้นประ = ยังไม่ได้เลือก · " : ""}
        ระบบเลือกวิธีตรวจที่เหมาะให้แล้ว เปลี่ยนได้ถ้าต้องการ · กด “เสร็จ” แล้วอย่าลืมกด “บันทึก”</p>
      <p className="text-sm text-muted">ตรวจทุกครั้งเสมอ ไม่ต้องติ๊ก: {ALWAYS_ON_LABELS.join(" · ")}</p>
      {fromSi.length > 0 && <section>
        <h3 className="text-sm font-semibold">หัวข้อใน SI</h3>
        <ul className="grid gap-1">{fromSi.map(({ row, index }) => this.renderRow(draft, row, disabled, index))}</ul>
      </section>}
      <section>
        <h3 className="text-sm font-semibold">{fromSi.length ? "ตรวจจาก BL (ไม่มีหัวข้อนี้ใน SI)" : "หัวข้อที่ตรวจได้"}</h3>
        <ul className="grid gap-1">{others.map(({ row, index }) => this.renderRow(draft, row, disabled, index))}</ul>
      </section>
    </div>;
    return <Modal isOpen={checksOpen} onOpenChange={isOpen => this.setState({ checksOpen: isOpen })} size={showSi ? "cover" : "lg"} scroll="inside"
      title="ติ๊กหัวข้อที่ต้องตรวจ"
      footer={<div className="flex w-full flex-wrap items-center justify-between gap-2">
        <div className="flex gap-2">
          <Button type="button" size="sm" variant="ghost" isDisabled={disabled} onPress={() => this.updateDraft({ checks: [...ALL_CHECKS] })}>ตรวจทุกหัวข้อ</Button>
          <Button type="button" size="sm" variant="ghost" isDisabled={disabled} onPress={() => this.updateDraft({ checks: [], headingRules: [] })}>ไม่ตรวจเลย</Button>
        </div>
        <Button type="button" variant="primary" onPress={() => this.setState({ checksOpen: false })}>เสร็จ</Button>
      </div>}>
      {showSi && siFile ? <div className="grid gap-4 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
        <PdfFrame file={siFile} title="SI" badge="SI ตัวอย่าง" highlights={this.siHighlights(draft, rows)}
          activeCheckId={pickedRow} activeSource={pickedSource} onHighlightSelect={this.pickRow} />
        {list}
      </div> : list}
    </Modal>;
  }

  private async initialize() {
    const [isAdmin] = await Promise.all([sessionApiService.isAdmin(), this.refresh()]);
    this.setState({ isAdmin });
  }

  private refresh = async () => {
    this.setState({ loading: true });
    try {
      this.setState({ profiles: await customerProfileApiService.list(), loading: false });
    } catch (error) {
      this.setState({ loading: false });
      Toast.error(error, "โหลดรายการลูกค้าไม่สำเร็จ");
    }
  };

  /** Opens the history dialog for one customer, or for every customer when `profileId` is null. */
  private openHistory = async (profileId: number | null) => {
    this.setState({ historyOpen: true, historyFor: profileId, history: [], historyLoading: true, historyError: "" });
    try {
      const history = await customerProfileApiService.history(profileId);
      if (this.state.historyFor === profileId) this.setState({ history, historyLoading: false });
    } catch (error) {
      this.setState({ historyLoading: false, historyError: "โหลดประวัติไม่ได้ (ดูสาเหตุในแจ้งเตือน)" });
      Toast.error(error, "โหลดประวัติการแก้ไขไม่สำเร็จ");
    }
  };

  /** "แก้ไขล่าสุดโดย …" under the editor title; left out quietly if it can't be read. */
  private async loadLastChange(profileId: number) {
    try {
      const [last] = await customerProfileApiService.history(profileId, 1);
      if (this.state.draft?.id === profileId) this.setState({ lastChange: last ?? null });
    } catch {
      // Only a hint; the history dialog reports errors.
    }
  }

  private renderHistoryModal() {
    const { historyOpen, historyFor, history, historyLoading, historyError, profiles } = this.state;
    const name = historyFor === null ? null : profiles.find(profile => profile.id === historyFor)?.name ?? history[0]?.profileName;
    return <Modal isOpen={historyOpen} onOpenChange={isOpen => this.setState({ historyOpen: isOpen })} size="lg" scroll="inside"
      title={name ? `ประวัติการแก้ไข: ${name}` : "ประวัติการแก้ไขทั้งหมด"}
      footer={<Button type="button" variant="primary" onPress={() => this.setState({ historyOpen: false })}>ปิด</Button>}>
      {historyLoading ? <div className="flex justify-center py-6"><Spinner label="กำลังโหลด..." /></div> :
        historyError ? <Alert status="danger">{historyError}</Alert> :
        history.length === 0 ? <EmptyState icon={<History size={20} strokeWidth={1.75} />} title="ยังไม่มีประวัติ"
          description="ระบบเริ่มเก็บว่าใครสร้าง แก้ไข หรือลบ ตั้งแต่เปิดใช้ส่วนนี้" /> :
        <ol className="divide-y divide-separator" aria-label="ประวัติการแก้ไข">
          {history.map(entry => <li key={entry.id} className="grid gap-1.5 py-3">
            <div className="flex flex-wrap items-center gap-2">
              <Chip color={ACTION_COLORS[entry.action]}>{ACTION_LABELS[entry.action]}</Chip>
              {historyFor === null && <span className="font-semibold">{entry.profileName}</span>}
              <span className="text-sm">โดย {actor(entry)}</span>
              <span className="ml-auto text-xs text-muted">{when(entry.createdAt)}</span>
            </div>
            {entry.changes.length > 0 && <ul className="list-disc pl-5 text-sm">
              {entry.changes.map((change, index) => <li key={index} className="break-words">{change}</li>)}
            </ul>}
          </li>)}
        </ol>}
    </Modal>;
  }

  private edit(profile: CustomerProfile) {
    void this.loadLastChange(profile.id);
    this.setState({ siFile: null, analysis: null, lastChange: null, draft: { id: profile.id, name: profile.name, checks: [...profile.checks],
      keywordsText: profile.keywords.join("\n"), phrasesText: profile.requiredPhrases.join("\n"),
      forbiddenText: CustomerProfileRules.forbiddenToText(profile.forbiddenPhrases),
      checklistText: CustomerProfileRules.checklistToText(profile.checklist ?? []),
      methods: { ...profile.methods }, headingRules: [...profile.headingRules] } });
  }

  private updateDraft(change: Partial<Draft>) {
    this.setState(({ draft }) => ({ draft: draft ? { ...draft, ...change } : draft }));
  }

  private submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const { draft, saving } = this.state;
    if (!draft || saving) return;
    this.setState({ saving: true });
    try {
      const saved = await customerProfileApiService.save({ ...(draft.id ? { id: draft.id } : {}), name: draft.name,
        keywords: lines(draft.keywordsText), checks: draft.checks, requiredPhrases: lines(draft.phrasesText),
        forbiddenPhrases: CustomerProfileRules.forbiddenFromText(draft.forbiddenText),
        checklist: CustomerProfileRules.checklistFromText(draft.checklistText),
        methods: draft.methods, headingRules: draft.headingRules });
      await this.refresh();
      this.edit(saved);
      this.setState({ saving: false });
      Toast.success(`บันทึกรายการตรวจของ ${saved.name} แล้ว`);
    } catch (error) {
      this.setState({ saving: false });
      Toast.error(error, "บันทึกรายการตรวจไม่สำเร็จ");
    }
  };

  private remove = async () => {
    const id = this.state.draft?.id;
    if (!id || this.state.deleting) return;
    this.setState({ deleting: true });
    try {
      await customerProfileApiService.remove(id);
      this.setState({ deleting: false, confirmDelete: false, draft: null });
      Toast.success("ลบรายการตรวจแล้ว");
      await this.refresh();
    } catch (error) {
      this.setState({ deleting: false, confirmDelete: false });
      Toast.error(error, "ลบรายการตรวจไม่สำเร็จ");
    }
  };

  /** What has to be typed, folded away: most customers need none of it. */
  private renderMore(draft: Draft, disabled: boolean) {
    const count = (text: string) => lines(text).length;
    const summary = [
      count(draft.phrasesText) && `ต้องมี ${count(draft.phrasesText)} ข้อความ`,
      count(draft.forbiddenText) && `ห้ามมี ${count(draft.forbiddenText)} ข้อความ`,
      count(draft.checklistText) && `ให้คนเช็ก ${count(draft.checklistText)} ข้อ`,
    ].filter(Boolean).join(" · ");
    const open = this.state.moreOpen;
    return <section aria-label="ตั้งค่าเพิ่มเติม" className="grid gap-4 rounded-xl border border-separator p-4">
      <Disclosure isExpanded={open} onExpandedChange={isExpanded => this.setState({ moreOpen: isExpanded })}
        title={<>ตั้งค่าเพิ่มเติม (ไม่บังคับ){summary ? ` · ${summary}` : ""}</>}>
      <div className="grid gap-4">

        <TextArea isDisabled={disabled} label="ข้อความที่ BL ต้องมี" rows={4} value={draft.phrasesText}
          description="ใช้กับข้อความที่ไม่มีใน SI แต่ลูกค้าต้องการ ถ้า BL ไม่มี ระบบจะแจ้ง “ไม่พบใน BL” ถ้าสะกดผิดจะชี้คำที่ผิด · หนึ่งข้อความต่อบรรทัด · ส่วนที่เปลี่ยนทุก order ให้ใส่ {เลข} แทนตัวเลข หรือ {ข้อความ} แทนคำ ระบบจะตรวจคำอื่นให้ และโชว์ค่าในช่องว่างให้คนเช็ก"
          placeholder={"{เลข} DAYS FREE DEMURRAGE AND {เลข} DAYS FREE DETENTION AT DESTINATION\nPRODUCT OF THAILAND"}
          onChange={phrasesText => this.updateDraft({ phrasesText })} />
        <TextArea isDisabled={disabled} label="ข้อความที่ BL ห้ามมี" rows={3} value={draft.forbiddenText}
          description={`ถ้าเจอใน BL ระบบจะแจ้ง “ไม่ตรงกัน” · หนึ่งข้อความต่อบรรทัด · ถ้าห้ามเฉพาะในช่องเดียว ให้พิมพ์ชื่อช่องนำหน้า เช่น shipper: TEL (ชื่อช่อง: ${SI_BL_FIELDS.map(field => field.id).join(", ")})`}
          placeholder={"shipper: TEL\nshipper: FAX"} onChange={forbiddenText => this.updateDraft({ forbiddenText })} />
        <TextArea isDisabled={disabled} label="ข้อที่ต้องให้คนเช็กทุกครั้ง" rows={2} value={draft.checklistText}
          description="สิ่งที่ระบบรู้ค่าที่ถูกเองไม่ได้ · หนึ่งข้อต่อบรรทัด · ใส่คำช่วยหาหลัง : ระบบจะชี้ตำแหน่งที่เจอใน BL แล้วให้คนติ๊ก “ตรวจแล้ว” ถ้าหาไม่เจอจะแจ้ง “ไม่พบใน BL”"
          placeholder={"agent ปลายทาง: AGENCY, AGENT"} onChange={checklistText => this.updateDraft({ checklistText })} />
        <TextArea isDisabled={disabled} label="ชื่อที่ใช้จำลูกค้านี้" rows={2} value={draft.keywordsText}
          description="ระบบใส่ให้จาก SI แล้ว · ถ้าใน SI มีคำนี้ (เช่น ชื่อ consignee) หน้าเปรียบเทียบจะเลือกรายการตรวจนี้ให้เอง · หนึ่งชื่อต่อบรรทัด"
          placeholder={"HAOHUA (VIETNAM)"} onChange={keywordsText => this.updateDraft({ keywordsText })} />
      </div>
      </Disclosure>
      {!open && <p className="-mt-2 text-xs text-muted">ข้อความที่ลูกค้าต้องการแต่ไม่มีใน SI เช่น ต้องมี PRODUCT OF THAILAND, ห้ามมีเบอร์โทรในช่อง shipper, ต้องมี agent ปลายทาง</p>}
    </section>;
  }

  private renderEditor(draft: Draft) {
    const { isAdmin, saving, siFile, analyzing, lastChange } = this.state;
    const disabled = !isAdmin || saving;
    const id = draft.id;
    return <Card>
      <Form onSubmit={this.submit} className="grid gap-5">
        <div className="grid gap-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-semibold tracking-tight">{id ? `แก้ไข: ${draft.name}` : "เพิ่มลูกค้า"}</h2>
            {id && <Button type="button" size="sm" variant="ghost" onPress={() => void this.openHistory(id)}>
              <History size={16} aria-hidden="true" /> ประวัติการแก้ไข
            </Button>}
          </div>
          {id && lastChange?.profileId === id && <p className="text-xs text-muted">
            {lastChange.action === "create" ? "สร้าง" : "แก้ไขล่าสุด"}โดย {actor(lastChange)} · {when(lastChange.createdAt)}
          </p>}
        </div>
        {isAdmin && <section aria-label="SI ตัวอย่าง">
          <FilePicker disabled={saving || Boolean(analyzing)} file={siFile} label="1. ใส่ SI ใบไหนก็ได้ของลูกค้านี้"
            onChange={file => void this.analyzeSi(file)} />
          <p className="mt-1 text-xs text-muted">ระบบจะดึงหัวข้อทั้งหมดใน SI ออกมาให้ติ๊ก และตั้งชื่อลูกค้าให้ · ใช้แค่ตอนตั้งค่า ไม่ต้องใส่ทุก order (ระบบไม่เก็บไฟล์ไว้)</p>
          {analyzing && <Spinner label={analyzing} className="mt-2" />}
        </section>}
        {this.renderChecksSummary(draft)}
        <Input isRequired isDisabled={disabled} label="3. ชื่อลูกค้า" value={draft.name}
          onChange={(name: string) => this.updateDraft({ name })} placeholder="เช่น YY - HAOHUA (VIETNAM)" />
        {this.renderMore(draft, disabled)}
        {isAdmin ? <div className="-mx-1 flex flex-wrap justify-between gap-2 border-t border-separator px-1 pt-4">
          {draft.id ? <Button type="button" variant="danger-soft" isDisabled={saving} onPress={() => this.setState({ confirmDelete: true })}>ลบ</Button> : <span />}
          <Button type="submit" variant="primary" isPending={saving} isDisabled={!draft.name.trim() || !draft.checks.length}>
            {saving ? <><Spinner size="sm" /> กำลังบันทึก...</> : "บันทึก"}
          </Button>
        </div> : <p className="text-xs text-muted">เฉพาะ Admin เท่านั้นที่แก้ไขได้</p>}
      </Form>
      {this.renderChecksModal(draft, disabled)}
    </Card>;
  }

  render() {
    const { profiles, isAdmin, loading, deleting, confirmDelete, draft } = this.state;
    return <main className="mx-auto grid w-full max-w-6xl gap-6 px-4 pb-12 pt-10 sm:px-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="page-title">รายการตรวจตามลูกค้า</h1>
          <p className="page-subtitle">ตั้งค่าว่าลูกค้าแต่ละรายต้องตรวจอะไรใน BL ระบบจะใช้ค่านี้ในหน้าเปรียบเทียบ SI กับ BL</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="button" size="sm" variant="outline" onPress={() => void this.openHistory(null)}>
            <History size={15} aria-hidden="true" /> ประวัติทั้งหมด
          </Button>
          {isAdmin && <Button type="button" size="sm" variant="primary" onPress={() => this.setState({ draft: emptyDraft(), siFile: null, analysis: null, lastChange: null })}>
            <Plus size={15} aria-hidden="true" /> เพิ่มลูกค้า
          </Button>}
        </div>
      </header>
      <div className="grid gap-6 lg:grid-cols-[18rem_minmax(0,1fr)]">
        <Card contentClassName="!p-0" className="self-start overflow-hidden !gap-0 !p-0">
          <p className="eyebrow border-b border-separator px-4 py-2.5">ลูกค้า · {profiles.length}</p>
          <ul className="grid gap-0.5 p-1.5" aria-label="ลูกค้า">
            {loading ? <li className="p-3"><Spinner label="กำลังโหลด..." /></li> : profiles.length === 0 ?
              <li><EmptyState icon={<Users size={20} strokeWidth={1.75} />} title="ยังไม่มีรายการตรวจของลูกค้า" className="py-6" /></li> :
              profiles.map(profile => <li key={profile.id}>
                <Button variant="ghost" fullWidth onPress={() => this.edit(profile)} aria-current={draft?.id === profile.id || undefined}
                  className={`h-auto flex-col items-start justify-start gap-0.5 rounded-lg px-3 py-2.5 text-left text-sm ${draft?.id === profile.id ? "bg-default" : ""}`}>
                  <span className="block font-medium">{profile.name}</span>
                  <span className="whitespace-normal text-xs font-normal text-muted">ตรวจ {profile.checks.length + profile.headingRules.length} หัวข้อ · ต้องมี {profile.requiredPhrases.length} ข้อความ · ห้ามมี {profile.forbiddenPhrases.length} ข้อความ{profile.checklist?.length ? ` · ให้คนเช็ก ${profile.checklist.length} ข้อ` : ""}</span>
                </Button>
              </li>)}
          </ul>
        </Card>
        {draft ? this.renderEditor(draft) : <EmptyState icon={<ListChecks size={20} strokeWidth={1.75} />}
          description="เลือกลูกค้าทางซ้ายเพื่อดูรายการตรวจ"
          className="min-h-64 place-content-center rounded-xl border border-dashed border-field-border" />}
      </div>
      <Modal isOpen={confirmDelete} isDismissable={!deleting} title="ยืนยันการลบ"
        onOpenChange={isOpen => { if (!isOpen && !deleting) this.setState({ confirmDelete: false }); }}
        footer={<>
          <Button isDisabled={deleting} onPress={() => this.setState({ confirmDelete: false })}>ยกเลิก</Button>
          <Button isDisabled={deleting} variant="danger" onPress={() => void this.remove()}>{deleting ? "กำลังลบ..." : "ลบ"}</Button>
        </>}>
        <p>ลบรายการตรวจของ {draft?.name} ใช่ไหม?</p>
      </Modal>
      {this.renderHistoryModal()}
    </main>;
  }
}
