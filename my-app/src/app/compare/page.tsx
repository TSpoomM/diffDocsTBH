"use client";

import type { ComparePageState } from "@/core/models/compare/comparePage.model";
import { Component, type ReactNode } from "react";
import { ArrowLeftRight, BookA, Info, ListChecks, ScanSearch, X } from "lucide-react";

import { CarrierTemplateEditor } from "@/components/compare/carrierTemplateEditor";
import { FilePicker } from "@/components/compare/filePicker";
import { SiBlWorkspace } from "@/components/compare/siBlWorkspace";
import { Button, Checkbox, Disclosure, Input, Modal, Select, Spinner, TextArea, Toast } from "@/components/ui";
import type { CheckMethod } from "@/core/models/compare/customerProfile.model";
import type { BlFormModel } from "@/core/models/compare/blForm.model";
import type { RuleSetScope } from "@/core/models/compare/ruleSet.model";
import type { SpellingWord } from "@/core/models/compare/spellingWord.model";
import { blFormApiService } from "@/core/services/client/blForm-api.service";
import { ruleSetApiService } from "@/core/services/client/ruleSet-api.service";
import { misreadReportApiService } from "@/core/services/client/misreadReport-api.service";
import { sampleApiService } from "@/core/services/client/sample-api.service";
import { spellingWordApiService } from "@/core/services/client/spellingWord-api.service";
import { BlSpelling } from "@/core/services/compare/blSpelling";
import { CompareService, type SiBlPages } from "@/core/services/compare/compare.service";
import { BlForms } from "@/core/services/compare/blForms";
import { DocumentRules, type DocumentRule } from "@/core/services/compare/documentRules";
import { RuleSets } from "@/core/services/compare/ruleSets";
import { MISSED_SECTIONS } from "@/core/services/compare/siBlCorrection.service";
import { SiBlReportService } from "@/core/services/compare/siBlReport.service";
import { checkMethods, SI_BL_CHECK_OPTIONS } from "@/core/services/compare/siBlFields";
import { sessionApiService } from "@/core/services/client/session-api.service";
import { downloadTextFile } from "@/lib/download";

class ComparePage extends Component<object, ComparePageState> {
  private readonly service = new CompareService();
  private readonly reportService = new SiBlReportService();
  private sessionTimer: ReturnType<typeof setInterval> | null = null;

  /** Which SI the suggestions being read belong to, so a slower read of an earlier file is dropped. */
  private scanToken = 0;
  /** The text of the two files last compared: changing a rule reruns the checks on it, without reading the PDFs again. */
  private pages: SiBlPages | null = null;
  private refreshTimer: ReturnType<typeof setTimeout> | null = null;
  /**
   * Settles once the taught forms are loaded (or failed to): a sample opened from the samples page waits for
   * it, so a scanned BL's boxes are read with its carrier's template from the first comparison.
   */
  private formsLoaded: Promise<unknown> = Promise.resolve();

  state: ComparePageState = {
    rules: DocumentRules.presets(),
    selectedRules: DocumentRules.defaults(DocumentRules.presets()),
    phrasesText: "",
    methodOverrides: {},
    scanningSi: false,
    rulesOpen: false,
    spellingWords: [],
    wordsOpen: false,
    blForms: [],
    ruleSets: [],
    appliedSets: [],
    rulesTouched: false,
    isAdmin: false,
    siKeywords: [],
    customerDraft: null,
    savingSet: false,
    teachOpen: false,
    teachFocus: null,
    misread: null,
    missed: null,
    newWord: "",
    savingWord: false,
    mainFile: null,
    otherFile: null,
    expectedHeadingsText: "",
    isBusy: false,
    status: "",
    siBlResult: null,
    showAdvanced: false,
    comparedNames: { main: "", other: "" },
  };

  componentDidMount() {
    // Without the shared list the spelling check still knows its own words.
    spellingWordApiService.list().then(spellingWords => this.setState({ spellingWords })).catch(error =>
      Toast.warning("โหลดคำศัพท์ที่เพิ่มไว้ไม่ได้ ระบบใช้คำศัพท์ของระบบไปก่อน", { description: error instanceof Error ? error.message : undefined }));
    // Without the taught forms the reader still knows the carriers it was built for.
    this.formsLoaded = this.loadForms(true);
    window.addEventListener("focus", this.formsChangedElsewhere);
    // Without the rule sets every comparison starts from the general rules, as before they existed.
    ruleSetApiService.list().then(ruleSets => this.setState({ ruleSets }, () => this.applyRuleSets())).catch(error =>
      Toast.warning("โหลดกฎประจำของสายเรือ / ลูกค้าไม่ได้ ใช้กฎทั่วไปไปก่อน", { description: error instanceof Error ? error.message : undefined }));
    void sessionApiService.isAdmin().then(isAdmin => this.setState({ isAdmin }));
    void this.openSample();
  }

  /**
   * Ticks the rules set for this BL's carrier and this SI's customer, unless the person already changed
   * a rule for these files. Wording the BL must carry is filled only when the person typed none.
   */
  private applyRuleSets(then?: () => void) {
    const pages = this.pages;
    const { ruleSets, rulesTouched, blForms, phrasesText } = this.state;
    if (!pages || rulesTouched) return then?.();
    const carrier = BlForms.carrier(pages.bl, blForms).name;
    const sets = RuleSets.matching(ruleSets, { siText: pages.si.map(page => page.text).join("\n"), carrier });
    this.setState(({ selectedRules }) => {
      const ticks = RuleSets.ticks(sets, selectedRules);
      return { selectedRules: ticks.selected, appliedSets: sets.map(({ id, scope, name }) => ({ id, scope, name })),
        phrasesText: phrasesText.trim() || !ticks.phrases.length ? phrasesText : ticks.phrases.join("\n") };
    }, () => {
      this.refresh();
      then?.();
    });
  }

  /**
   * The taught forms as saved now. Loaded when the page opens, again before every comparison, and when the
   * person comes back to this tab: a template changed on the forms page (or in another tab) is used at once.
   * The results on screen follow when the forms changed; a failed reload keeps the forms already loaded.
   */
  private loadForms = async (warn = false) => {
    try {
      const blForms = await blFormApiService.list();
      const changed = JSON.stringify(blForms) !== JSON.stringify(this.state.blForms);
      if (changed) await new Promise<void>(resolve => this.setState({ blForms }, () => { this.refresh(); resolve(); }));
    } catch (error) {
      if (warn) Toast.warning("โหลดแม่แบบสายเรือที่สอนไว้ไม่ได้", { description: error instanceof Error ? error.message : undefined });
    }
  };

  private formsChangedElsewhere = () => {
    if (!this.state.isBusy) void this.loadForms();
  };

  /** New files: the rule sets pick their rules again. */
  private static readonly FRESH_RULES = { rulesTouched: false, appliedSets: [] };

  /** An admin saves the ticks on screen as a carrier's or a customer's rule set. */
  private saveRuleSet = async (scope: RuleSetScope, name: string, keywords: string[] = []) => {
    const { selectedRules, phrasesText } = this.state;
    this.setState({ savingSet: true });
    try {
      const saved = await ruleSetApiService.save({ scope, name, keywords, ...RuleSets.fromTicks(selectedRules, phrasesText) });
      this.setState(({ ruleSets, appliedSets }) => ({ customerDraft: null,
        ruleSets: [...ruleSets.filter(set => set.id !== saved.id), saved],
        appliedSets: [...appliedSets.filter(set => set.id !== saved.id), { id: saved.id, scope: saved.scope, name: saved.name }] }));
      Toast.success(`บันทึกกฎประจำของ${scope === "carrier" ? "สายเรือ" : "ลูกค้า"} ${saved.name} แล้ว`,
        { description: "งานต่อไปที่ตรงกัน ระบบจะติ๊กกฎชุดนี้ให้เอง" });
    } catch (error) {
      Toast.error(error, "บันทึกกฎประจำไม่สำเร็จ");
    } finally {
      this.setState({ savingSet: false });
    }
  };

  private removeRuleSet = async (id: number) => {
    try {
      await ruleSetApiService.remove(id);
      this.setState(({ ruleSets, appliedSets }) => ({ ruleSets: ruleSets.filter(set => set.id !== id),
        appliedSets: appliedSets.filter(set => set.id !== id) }));
    } catch (error) {
      Toast.error(error, "ลบกฎประจำไม่สำเร็จ");
    }
  };

  /**
   * Opened from the samples page ("/compare?main=<path>&other=<path>"): the two sample PDFs are fetched
   * from this machine, set as if dropped, and compared at once.
   */
  private openSample = async () => {
    const params = new URLSearchParams(window.location.search);
    const main = params.get("main");
    const other = params.get("other");
    if (!main || !other) return;
    const named = (path: string) => ({ path, fileName: path.split("/").at(-1) ?? path });
    this.setState({ isBusy: true, status: "กำลังโหลดไฟล์ตัวอย่าง…" });
    try {
      const [mainFile, otherFile] = await Promise.all([sampleApiService.file(named(main)), sampleApiService.file(named(other))]);
      this.pages = null;
      // The SI's own rules (the STR marks) are suggested before the checks run, as when files are dropped.
      await this.scanSi(mainFile);
      await this.formsLoaded;
      this.setState({ mainFile, otherFile, isBusy: false, status: "", siBlResult: null, comparedNames: { main: "", other: "" },
        ...ComparePage.FRESH_RULES },
        () => void this.run());
    } catch (error) {
      Toast.error(error, "โหลดไฟล์ตัวอย่างไม่สำเร็จ");
      this.setState({ isBusy: false, status: "" });
    }
  };

  /** A form taught from the results: used at once on the BL being checked. */
  private formTaught = (form: BlFormModel) => {
    this.setState(({ blForms }) => ({ teachOpen: false, teachFocus: null, blForms: [...blForms.filter(entry => entry.id !== form.id), form] }), this.refresh);
  };

  /** Sends the reported check with both documents as read, so it can be replayed as a test. */
  private sendMisread = async () => {
    const { misread, siBlResult, comparedNames } = this.state;
    if (!misread || !this.pages) return;
    this.setState({ misread: { ...misread, sending: true } });
    try {
      const { check, correctValue, comment } = misread;
      await misreadReportApiService.send({ checkId: check.id, checkLabel: check.label, status: check.status,
        expected: check.expected, actual: check.actual, correctValue, comment, carrier: siBlResult?.blForm?.name ?? null,
        siFile: comparedNames.main, blFile: comparedNames.other, pages: this.pages });
      Toast.success("ส่งรายงานแล้ว ขอบคุณครับ", { description: "ทีมพัฒนาจะใช้เอกสารชุดนี้แก้การอ่านให้ถูก" });
      this.setState({ misread: null });
    } catch (error) {
      Toast.error(error, "ส่งรายงานไม่สำเร็จ");
      this.setState(({ misread: current }) => ({ misread: current && { ...current, sending: false } }));
    }
  };

  private renderMisreadModal() {
    const { misread } = this.state;
    const update = (change: Partial<NonNullable<ComparePageState["misread"]>>) =>
      this.setState(({ misread: current }) => ({ misread: current && { ...current, ...change } }));
    return <Modal isOpen={Boolean(misread)} onOpenChange={open => { if (!open) this.setState({ misread: null }); }} size="md"
      title="แจ้งว่าระบบอ่านผิด"
      footer={<>
        <Button variant="ghost" onPress={() => this.setState({ misread: null })}>ยกเลิก</Button>
        <Button variant="primary" isPending={misread?.sending} onPress={() => void this.sendMisread()}>ส่งรายงาน</Button>
      </>}>
      {misread && <div className="grid gap-4">
        <dl className="grid gap-2 rounded-lg bg-surface-secondary p-3 text-sm">
          <div><dt className="text-xs text-muted">หัวข้อ</dt><dd className="font-medium">{misread.check.label}</dd></div>
          {misread.check.expected && <div><dt className="text-xs text-muted">SI / กฎ</dt><dd className="line-clamp-3 break-words">{misread.check.expected}</dd></div>}
          <div><dt className="text-xs text-muted">ระบบอ่านจาก BL ได้</dt><dd className="line-clamp-3 break-words">{misread.check.actual || "(ไม่พบ)"}</dd></div>
        </dl>
        <TextArea label="ใน BL จริงเขียนว่า" rows={2} value={misread.correctValue} placeholder="พิมพ์ค่าที่ถูกต้อง (ถ้ามี)"
          onChange={value => update({ correctValue: value })} />
        <TextArea label="อธิบายเพิ่ม" rows={2} value={misread.comment} placeholder="เช่น ระบบอ่านช่อง Notify มาปนกับ Consignee"
          onChange={value => update({ comment: value })} />
        <p className="text-xs text-muted">ระบบจะส่งข้อความที่อ่านได้จาก SI และ BL ชุดนี้ไปด้วย เพื่อให้ทีมพัฒนาทดสอบซ้ำได้ (ไม่ได้ส่งไฟล์ PDF)</p>
      </div>}
    </Modal>;
  }

  /**
   * Sends what the system missed with both documents as read: kept as a sample the system must catch
   * from now on (scripts/eval/export-reports.mjs turns it into an evaluation job).
   */
  private sendMissed = async () => {
    const { missed, siBlResult, comparedNames } = this.state;
    if (!missed || !this.pages) return;
    const section = MISSED_SECTIONS.find(entry => entry.id === missed.section) ?? MISSED_SECTIONS.at(-1)!;
    const current = siBlResult?.checks.find(check => check.id === section.id);
    this.setState({ missed: { ...missed, sending: true } });
    try {
      await misreadReportApiService.send({ checkId: `missed-${section.id}`, checkLabel: `ระบบไม่ได้แจ้ง: ${section.label}`,
        status: current?.status ?? "matched", expected: current?.expected ?? "", actual: missed.wrong.trim() || current?.actual || "",
        correctValue: missed.correct, comment: "", carrier: siBlResult?.blForm?.name ?? null,
        siFile: comparedNames.main, blFile: comparedNames.other, pages: this.pages });
      Toast.success("บันทึกจุดที่ระบบพลาดแล้ว ขอบคุณครับ", { description: "เก็บเป็นตัวอย่างให้ระบบต้องจับได้ในครั้งต่อไป" });
      this.setState({ missed: null });
    } catch (error) {
      Toast.error(error, "ส่งรายงานไม่สำเร็จ");
      this.setState(({ missed: now }) => ({ missed: now && { ...now, sending: false } }));
    }
  };

  private renderMissedModal() {
    const { missed } = this.state;
    const update = (change: Partial<NonNullable<ComparePageState["missed"]>>) =>
      this.setState(({ missed: now }) => ({ missed: now && { ...now, ...change } }));
    return <Modal isOpen={Boolean(missed)} onOpenChange={open => { if (!open) this.setState({ missed: null }); }} size="md"
      title="แจ้งว่าระบบไม่ได้แจ้งจุดนี้"
      footer={<>
        <Button variant="ghost" onPress={() => this.setState({ missed: null })}>ยกเลิก</Button>
        <Button variant="primary" isPending={missed?.sending} isDisabled={!missed?.wrong.trim()} onPress={() => void this.sendMissed()}>ส่งรายงาน</Button>
      </>}>
      {missed && <div className="grid gap-4">
        <p className="text-sm text-muted">ใช้เมื่อเจอจุดผิดใน BL ที่ระบบไม่ได้ชี้ ระบบจะเก็บเอกสารชุดนี้เป็นตัวอย่าง เพื่อให้จับได้ในครั้งต่อไป</p>
        <Select label="อยู่ในช่องไหนของ BL" value={missed.section} className="w-full"
          options={MISSED_SECTIONS.map(entry => ({ id: entry.id, label: entry.label, textValue: entry.label }))}
          onSelectionChange={key => { if (key) update({ section: String(key) }); }} />
        <TextArea label="ใน BL เขียนผิดว่า" rows={2} value={missed.wrong} placeholder="เช่น ROOM 12"
          onChange={value => update({ wrong: value })} />
        <TextArea label="ที่ถูกต้องคือ" rows={2} value={missed.correct} placeholder="เช่น ROOM 21 (ถ้ารู้ เหตุผลก็ใส่ได้)"
          onChange={value => update({ correct: value })} />
        <p className="text-xs text-muted">ระบบจะส่งข้อความที่อ่านได้จาก SI และ BL ชุดนี้ไปด้วย (ไม่ได้ส่งไฟล์ PDF) เก็บไว้ในระบบของบริษัทเท่านั้น</p>
      </div>}
    </Modal>;
  }

  private renderTeachModal() {
    const { teachOpen, teachFocus, mainFile, otherFile, blForms } = this.state;
    const pages = this.pages;
    // The template this BL already is (changed in place), else a new one named after the carrier the reader recognised.
    const form = pages ? BlForms.taught(pages.bl, blForms) ?? { carrier: BlForms.carrier(pages.bl, blForms).name ?? "", keywords: [], page: 1, boxes: {} } : null;
    const close = () => this.setState({ teachOpen: false, teachFocus: null });
    return <Modal isOpen={teachOpen && Boolean(mainFile && otherFile && pages)} onOpenChange={open => { if (!open) close(); }}
      size="full" scroll="inside" title={`${form && "id" in form ? "แก้" : "สอน"}แม่แบบสายเรือ${form?.carrier ? ` ${form.carrier}` : ""} จาก SI กับ BL คู่นี้`}>
      {teachOpen && mainFile && otherFile && pages && <CarrierTemplateEditor siFile={mainFile} blFile={otherFile} pages={pages} form={form}
        focus={teachFocus ?? undefined} onSaved={this.formTaught} onCancel={close} />}
    </Modal>;
  }

  private addWord = async () => {
    const { newWord, savingWord } = this.state;
    if (savingWord || !newWord.trim()) return;
    this.setState({ savingWord: true });
    try {
      const added = await spellingWordApiService.add(newWord);
      this.setState(({ spellingWords }) => ({ newWord: "",
        spellingWords: [...spellingWords, added].sort((a, b) => a.word.localeCompare(b.word)) }), this.refresh);
      Toast.success(`เพิ่มคำ ${added.word} แล้ว`);
    } catch (error) {
      Toast.error(error, "เพิ่มคำไม่สำเร็จ");
    } finally {
      this.setState({ savingWord: false });
    }
  };

  private removeWord = async (entry: SpellingWord) => {
    try {
      await spellingWordApiService.remove(entry.id);
      this.setState(({ spellingWords }) => ({ spellingWords: spellingWords.filter(word => word.id !== entry.id) }), this.refresh);
      Toast.success(`ลบคำ ${entry.word} แล้ว`);
    } catch (error) {
      Toast.error(error, "ลบคำไม่สำเร็จ");
    }
  };

  componentWillUnmount() {
    window.removeEventListener("focus", this.formsChangedElsewhere);
    this.scanToken++;
    if (this.sessionTimer) clearInterval(this.sessionTimer);
    if (this.refreshTimer) clearTimeout(this.refreshTimer);
    void this.service.cancel();
  }

  private setMainFile = (mainFile: File | null) => {
    this.pages = null;
    this.setState({ mainFile, siBlResult: null, comparedNames: { main: "", other: "" }, status: "", ...ComparePage.FRESH_RULES });
    void this.scanSi(mainFile);
  };

  /**
   * A new SI brings its own suggestions: the general rules keep their ticks, the SI's own are replaced.
   * Rules belong to this comparison only; nothing is stored.
   */
  private scanSi = async (file: File | null) => {
    const token = ++this.scanToken;
    const presets = DocumentRules.presets();
    const keep = (selected: string[]) => selected.filter(id => presets.some(rule => rule.id === id));
    this.setState(({ selectedRules }) => ({ rules: presets, selectedRules: keep(selectedRules), scanningSi: Boolean(file), siKeywords: [] }));
    if (!file) return;
    try {
      const analysis = await this.service.analyzeSi(file, () => undefined);
      if (token !== this.scanToken) return;
      const fromSi = DocumentRules.fromSi(analysis);
      this.setState(({ selectedRules }) => ({ rules: [...presets, ...fromSi], siKeywords: analysis.suggestedKeywords,
        selectedRules: [...keep(selectedRules), ...DocumentRules.defaults(fromSi)] }), this.refresh);
    } catch {
      // Suggestions are optional: without them the comparison still runs every check.
    } finally {
      if (token === this.scanToken) this.setState({ scanningSi: false });
    }
  };

  private toggleRule = (id: string, on: boolean) => {
    this.setState(({ selectedRules }) => ({ rulesTouched: true,
      selectedRules: on ? [...new Set([...selectedRules, id])] : selectedRules.filter(selected => selected !== id) }), this.refresh);
  };

  private setOtherFile = (otherFile: File | null) => {
    this.pages = null;
    this.setState({ otherFile, siBlResult: null, comparedNames: { main: "", other: "" }, status: "", ...ComparePage.FRESH_RULES });
  };

  private swapFiles = () => {
    const { mainFile, otherFile } = this.state;
    this.pages = null;
    this.setState({ mainFile: otherFile, otherFile: mainFile, siBlResult: null, comparedNames: { main: "", other: "" }, status: "",
      ...ComparePage.FRESH_RULES });
    void this.scanSi(otherFile);
  };

  private run = async () => {
    const { mainFile, otherFile, isBusy } = this.state;
    if (!mainFile || !otherFile || isBusy) return;

    this.setState({
      isBusy: true,
      siBlResult: null,
      comparedNames: { main: mainFile.name, other: otherFile.name },
    });
    this.sessionTimer = setInterval(() => {
      void sessionApiService.getSession({ fresh: true }).catch(() => {
        // The server keeps the existing expiry when the renewal fails.
      });
    }, 5 * 60 * 1000);

    try {
      // A template saved since the page opened (forms page, another tab) is the one used.
      await this.loadForms();
      const pages = await this.service.readSiBl(mainFile, otherFile, (status) => this.setState({ status }), this.state.blForms);
      this.pages = pages;
      // The carrier's and the customer's rule sets are ticked before the first result, so it already follows them.
      await new Promise<void>(resolve => this.applyRuleSets(resolve));
      this.setState({ siBlResult: this.evaluate(pages) });
    } catch (error) {
      Toast.error(error, "เปรียบเทียบไม่สำเร็จ");
    } finally {
      if (this.sessionTimer) clearInterval(this.sessionTimer);
      this.sessionTimer = null;
      this.setState({ isBusy: false, status: "" });
    }
  };

  /** The checks on the text already read, with the rules as they are now. */
  private evaluate(pages: SiBlPages) {
    const { expectedHeadingsText, rules, selectedRules, phrasesText, spellingWords, methodOverrides, blForms } = this.state;
    return this.service.evaluateSiBl(pages,
      [...new Set(expectedHeadingsText.split(/\r?\n/).map(value => value.trim()).filter(Boolean))],
      { profile: { ...DocumentRules.build(rules, selectedRules, phrasesText, methodOverrides), spellingWords: spellingWords.map(entry => entry.word),
        // The whole template: without its regions a BL of a taught carrier would be checked as if never taught.
        blForms: blForms.map(({ carrier, keywords, page, boxes, siKeywords, regions }) => ({ carrier, keywords, page, boxes, siKeywords, regions })) },
        labels: DocumentRules.describe(rules, selectedRules, phrasesText, methodOverrides) });
  }

  /** One check set by hand; choosing what the ticked rules already give drops the setting. */
  private setMethod = (id: string, method: CheckMethod) => {
    this.setState(({ rules, selectedRules, methodOverrides }) => {
      const next = { ...methodOverrides };
      if ((DocumentRules.methodsOf(rules, selectedRules)[id] ?? "auto") === method) delete next[id];
      else next[id] = method;
      return { methodOverrides: next };
    }, this.refresh);
  };

  /**
   * How every check runs, one row each, like the old customer page but for this comparison only.
   * A row shows what the ticked rules give until the person picks something else.
   */
  private renderMethods() {
    const { rules, selectedRules, methodOverrides, isBusy } = this.state;
    const fromRules = DocumentRules.methodsOf(rules, selectedRules);
    const changed = Object.keys(methodOverrides).length;
    return <section aria-labelledby="methods-title" className="grid gap-2">
      <div className="flex items-center justify-between gap-2">
        <h3 id="methods-title" className="text-xs font-semibold text-muted">วิธีตรวจแต่ละหัวข้อ{changed ? ` · ตั้งเอง ${changed} หัวข้อ` : ""}</h3>
        {changed > 0 && <Button type="button" size="sm" variant="ghost" className="text-xs" isDisabled={isBusy}
          onPress={() => this.setState({ methodOverrides: {} }, this.refresh)}>คืนค่าเดิม</Button>}
      </div>
      <ul className="grid gap-2.5">
        {SI_BL_CHECK_OPTIONS.map(option => {
          const methods = checkMethods(option.id);
          const value = methodOverrides[option.id] ?? fromRules[option.id] ?? "auto";
          const own = option.id in methodOverrides;
          return <li key={option.id} className="grid gap-1">
            <span className="flex items-center gap-1.5 text-sm">
              {own && <span aria-label="ตั้งเอง" title="ตั้งเอง" className="size-2 shrink-0 rounded-full bg-accent" />}
              <span className={value === "off" ? "text-muted line-through" : "text-foreground"}>{option.label}</span>
            </span>
            <Select aria-label={`วิธีตรวจ ${option.label}`} isDisabled={isBusy} value={value} className="w-full"
              options={methods.map(method => ({ id: method.method, label: method.label, textValue: method.label }))}
              onSelectionChange={key => { if (key) this.setMethod(option.id, key as CheckMethod); }} />
            <span className="text-xs text-muted">{methods.find(method => method.method === value)?.description}</span>
          </li>;
        })}
      </ul>
    </section>;
  }

  /**
   * A rule changed: while results are on screen they follow at once (the PDFs are not read again).
   * Ticks a person gave keep to their checks. Typing waits for a pause instead of rerunning per key.
   */
  private refresh = () => {
    if (this.refreshTimer) clearTimeout(this.refreshTimer);
    this.refreshTimer = null;
    const pages = this.pages;
    if (!pages || !this.state.siBlResult) return;
    try {
      const next = this.evaluate(pages);
      this.setState(({ siBlResult }) => {
        // A person's ticks and answers stay with their checks.
        const before = new Map(siBlResult?.checks.map(check => [check.id, check]));
        return { siBlResult: { ...next, checks: next.checks.map(check => {
          const { reviewed, verdict, instruction } = before.get(check.id) ?? {};
          return reviewed || verdict ? { ...check, reviewed, verdict, instruction } : check;
        }) } };
      });
    } catch (error) {
      Toast.error(error, "ตรวจใหม่ตามกฎไม่สำเร็จ");
    }
  };

  private refreshSoon = () => {
    if (this.refreshTimer) clearTimeout(this.refreshTimer);
    this.refreshTimer = setTimeout(this.refresh, 400);
  };

  /** A person's tick on a check the customer leaves to a person; it goes into the downloaded report too. */
  private toggleReviewed = (id: string) => {
    this.setState(({ siBlResult }) => ({ siBlResult: siBlResult ? { ...siBlResult, checks: siBlResult.checks.map(check =>
      check.id === id ? { ...check, reviewed: !check.reviewed } : check) } : siBlResult }));
  };

  /** An answer in the one-by-one review; a check the customer leaves to a person counts as reviewed once answered. */
  private decide = (id: string, verdict: "ok" | "fix" | null, instruction?: string) => {
    this.setState(({ siBlResult }) => ({ siBlResult: siBlResult ? { ...siBlResult, checks: siBlResult.checks.map(check => check.id !== id ? check :
      { ...check, verdict: verdict ?? undefined, instruction: verdict === "fix" ? instruction : undefined,
        reviewed: check.manual ? Boolean(verdict) : check.reviewed }) } : siBlResult }));
  };

  private downloadReport = () => {
    const { siBlResult, comparedNames } = this.state;
    if (!siBlResult) return;
    downloadTextFile("comparison-report.md", this.reportService.toMarkdown(siBlResult, comparedNames), "text/markdown");
  };

  /** One rule as a row of a list: the whole row is the tick, and a ticked row is tinted. */
  private static ruleRow(rule: DocumentRule, on: boolean, disabled: boolean, onChange: (on: boolean) => void) {
    return <li key={rule.id} className={on ? "bg-accent-soft/40" : ""}>
      <Checkbox isSelected={on} isDisabled={disabled} onChange={onChange} className="w-full items-start px-3 py-2.5">
        {rule.found ? <span className="grid min-w-0 gap-1">
          <span className="text-sm font-medium text-foreground">{rule.found.title}</span>
          <span className="w-fit max-w-full truncate rounded bg-surface-secondary px-1.5 py-0.5 font-mono text-xs font-normal text-muted">{rule.found.value}</span>
        </span> : <span className="grid min-w-0 gap-0.5">
          <span className="text-sm font-medium text-foreground">{rule.label}</span>
          <span className="text-xs font-normal leading-snug text-muted">{rule.hint}</span>
        </span>}
      </Checkbox>
    </li>;
  }

  /** A group of rules: a heading with how many are ticked, a line on what the group is, then the rows. */
  private static ruleGroup(id: string, title: string, note: string, count: string | null, body: ReactNode) {
    return <section aria-labelledby={id} className="grid gap-2">
      <div className="grid gap-0.5">
        <div className="flex items-baseline justify-between gap-2">
          <h3 id={id} className="text-sm font-semibold text-foreground">{title}</h3>
          {count && <span className="text-xs tabular-nums text-muted">{count}</span>}
        </div>
        <p className="text-xs text-muted">{note}</p>
      </div>
      {body}
    </section>;
  }

  /** "สายเรือ MAERSK · ลูกค้า Acme": the rule sets ticked for the files on screen. */
  private appliedText(): string {
    return this.state.appliedSets.map(set => `${set.scope === "carrier" ? "สายเรือ" : "ลูกค้า"} ${set.name}`).join(" · ");
  }

  /**
   * Which rule sets the system ticked, so the person checking need not; admins save the ticks as a
   * carrier's or a customer's set, and remove sets.
   */
  private renderRuleSets() {
    const { appliedSets, rulesTouched, isAdmin, siBlResult, ruleSets, customerDraft, savingSet, siKeywords, isBusy } = this.state;
    const carrier = siBlResult?.blForm?.name ?? null;
    const status = appliedSets.length ? <p className="rounded-lg border border-accent/30 bg-accent-soft/40 px-3 py-2 text-xs leading-relaxed text-foreground">
      ระบบติ๊กกฎให้แล้วตามกฎประจำของ <span className="font-semibold">{this.appliedText()}</span>
      {rulesTouched && <span className="text-muted"> · มีการแก้กฎสำหรับงานนี้</span>}
    </p> : null;
    if (!isAdmin) return status;
    const draft = customerDraft;
    return <section aria-labelledby="rule-sets" className="grid gap-2">
      {status}
      <div className="grid gap-2 rounded-xl border border-dashed border-separator p-3">
        <h3 id="rule-sets" className="text-sm font-semibold text-foreground">บันทึกเป็นกฎประจำ <span className="text-xs font-normal text-muted">(ผู้ดูแลระบบ)</span></h3>
        <p className="text-xs text-muted">ติ๊กกฎด้านล่างให้ถูกต้องก่อน แล้วบันทึก งานต่อไปที่ตรงกันระบบจะติ๊กให้เอง คนตรวจไม่ต้องติ๊ก</p>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="secondary" isDisabled={!carrier || isBusy} isPending={savingSet && !draft}
            onPress={() => carrier && void this.saveRuleSet("carrier", carrier)}>
            {carrier ? `บันทึกเป็นกฎของสายเรือ ${carrier}` : "กฎของสายเรือ (เปรียบเทียบก่อน ระบบจะรู้ว่าเป็นสายเรือไหน)"}
          </Button>
          <Button size="sm" variant="secondary" isDisabled={isBusy} onPress={() => this.setState({ customerDraft: draft ? null :
            { name: siKeywords[0] ?? "", keywords: siKeywords.join("\n") } })}>บันทึกเป็นกฎของลูกค้า…</Button>
        </div>
        {draft && <div className="grid gap-2 rounded-lg bg-surface-secondary p-3">
          <Input label="ชื่อลูกค้า" value={draft.name} onChange={name => this.setState({ customerDraft: { ...draft, name } })} />
          <TextArea label="คำที่อยู่ใน SI ของลูกค้านี้" rows={2} value={draft.keywords}
            description="หนึ่งคำต่อบรรทัด เช่น ชื่อ consignee หรือ notify · SI ที่มีคำใดคำหนึ่งจะใช้กฎชุดนี้"
            onChange={keywords => this.setState({ customerDraft: { ...draft, keywords } })} />
          <Button size="sm" variant="primary" isPending={savingSet} className="justify-self-start"
            onPress={() => void this.saveRuleSet("customer", draft.name, draft.keywords.split(/\r?\n/).map(line => line.trim()).filter(Boolean))}>
            บันทึกกฎของลูกค้า
          </Button>
        </div>}
        {ruleSets.length > 0 && <Disclosure triggerClassName="w-full py-1 text-xs font-medium text-muted"
          title={`กฎประจำที่บันทึกไว้ (${ruleSets.length})`}>
          <ul className="grid gap-1.5 pt-1">
            {ruleSets.map(set => <li key={set.id} className="flex items-start justify-between gap-2 rounded-lg bg-surface-secondary px-2.5 py-2 text-xs">
              <span className="grid gap-0.5">
                <span className="font-medium text-foreground">{set.scope === "carrier" ? "สายเรือ" : "ลูกค้า"} {set.name}
                  {set.keywords.length > 0 && <span className="font-normal text-muted"> (SI มีคำ: {set.keywords.join(", ")})</span>}</span>
                <span className="text-muted">{RuleSets.describe(set).join(" · ") || "ใช้กฎทั่วไปตามค่าเริ่มต้น"}</span>
              </span>
              <Button size="sm" variant="ghost" isIconOnly aria-label={`ลบกฎประจำของ ${set.name}`} onPress={() => void this.removeRuleSet(set.id)}>
                <X size={14} aria-hidden="true" />
              </Button>
            </li>)}
          </ul>
        </Disclosure>}
      </div>
    </section>;
  }

  /** The extra rules for this comparison: ticks, no typing, except wording no SI carries (marks printed as a picture). */
  private renderRules(live = false) {
    const { rules, selectedRules, scanningSi, mainFile, isBusy } = this.state;
    const row = (rule: DocumentRule) => ComparePage.ruleRow(rule, selectedRules.includes(rule.id), isBusy, on => this.toggleRule(rule.id, on));
    const list = (items: DocumentRule[]) => <ul className="divide-y divide-separator overflow-hidden rounded-xl border border-separator">{items.map(row)}</ul>;
    const count = (items: DocumentRule[]) => `ติ๊ก ${items.filter(rule => selectedRules.includes(rule.id)).length}/${items.length}`;
    const presets = rules.filter(rule => rule.source === "preset");
    const fromSi = rules.filter(rule => rule.source === "si");
    return <div className="grid gap-5">
      <p className="flex items-start gap-2 rounded-lg bg-surface-secondary px-3 py-2 text-xs leading-relaxed text-muted">
        <Info size={14} aria-hidden="true" className="mt-0.5 shrink-0" />
        <span>ระบบตรวจทุกหัวข้ออยู่แล้ว และติ๊กกฎประจำของสายเรือ / ลูกค้าให้เอง ปกติไม่ต้องแก้ ติ๊กที่นี่ใช้กับการเปรียบเทียบครั้งนี้เท่านั้น
          {live && <> · <span className="font-medium text-foreground">ผลตรวจเปลี่ยนทันทีที่ติ๊ก</span></>}</span>
      </p>
      {this.renderRuleSets()}
      {ComparePage.ruleGroup("rules-general", "กฎทั่วไป", "ใช้ได้กับทุกงาน", count(presets), list(presets))}
      {ComparePage.ruleGroup("rules-si", "พบใน SI นี้", "หัวข้อที่ปกติไม่ได้ตรวจ ติ๊กแล้ว BL ต้องมีค่าเดียวกับ SI",
        fromSi.length && !scanningSi ? count(fromSi) : null,
        scanningSi ? <Spinner size="sm" label="กำลังอ่าน SI หาหัวข้อเพิ่ม…" /> :
          !mainFile ? <p className="rounded-xl border border-dashed border-separator px-3 py-3 text-xs text-muted">ใส่ SI แล้วระบบจะหาหัวข้อเพิ่ม (เช่น BRANCH REF) มาให้เลือก</p> :
          fromSi.length ? list(fromSi) :
          <p className="rounded-xl border border-dashed border-separator px-3 py-3 text-xs text-muted">ไม่พบหัวข้อเพิ่มใน SI นี้</p>)}
    </div>;
  }

  /** Less used settings in one block: wording the BL must carry, the word list (results page), and the advanced settings. */
  private renderExtras(withWords: boolean) {
    const { phrasesText, isBusy, spellingWords } = this.state;
    const phrases = phrasesText.split(/\r?\n/).filter(line => line.trim()).length;
    const trigger = "w-full px-3 py-2.5 text-sm font-medium text-foreground";
    return <section aria-label="ตั้งค่าอื่น" className="divide-y divide-separator rounded-xl border border-separator">
      <Disclosure triggerClassName={trigger} title={<span className="flex flex-1 items-center justify-between gap-2">
        ข้อความที่ BL ต้องมี{phrases ? <span className="text-xs font-normal text-muted">{phrases} ข้อความ</span> : null}</span>}>
        <div className="px-3 pb-3">
          <TextArea label="ข้อความที่ BL ต้องมี" value={phrasesText} rows={3} isDisabled={isBusy}
            description="สิ่งที่ SI ไม่มี เช่น marks ที่เป็นรูป · หนึ่งข้อความต่อบรรทัด"
            onChange={value => this.setState({ phrasesText: value, rulesTouched: true }, this.refreshSoon)}
            placeholder={"เช่น STR 20 H2 (IN TRIANGLE)\nPRODUCT OF THAILAND"} />
        </div>
      </Disclosure>
      {withWords && <button type="button" onClick={() => this.setState({ wordsOpen: true })}
        className="flex w-full items-center justify-between gap-2 px-3 py-2.5 text-left text-sm font-medium text-foreground hover:bg-surface-secondary">
        <span className="flex items-center gap-1.5"><BookA size={15} aria-hidden="true" className="text-muted" /> คำศัพท์ตรวจคำผิด</span>
        <span className="text-xs font-normal text-muted">{spellingWords.length} คำ ›</span>
      </button>}
      {this.renderAdvanced(trigger)}
    </section>;
  }

  /** Settings most comparisons never touch: how each check runs, and SI headings to look for. */
  private renderAdvanced(triggerClassName: string) {
    const { expectedHeadingsText, showAdvanced, isBusy, methodOverrides } = this.state;
    const changed = Object.keys(methodOverrides).length;
    const notes = [changed ? `ตั้งเอง ${changed} หัวข้อ` : "", expectedHeadingsText.trim() ? "มีหัวข้อที่ระบุไว้" : ""].filter(Boolean);
    return <Disclosure isExpanded={showAdvanced} onExpandedChange={isExpanded => this.setState({ showAdvanced: isExpanded })}
      triggerClassName={triggerClassName} title={<span className="flex flex-1 items-center justify-between gap-2">
        ตั้งค่าเพิ่มเติม{notes.length ? <span className="text-xs font-normal text-accent">{notes.join(" · ")}</span> : null}</span>}>
      <div className="grid gap-5 px-3 pb-3">
        {this.renderMethods()}
        <TextArea label="หัวข้อ SI ที่ต้องการให้ระบบค้นหา"
          description="ใช้เมื่อระบบหาหัวข้อใน SI ไม่เจอ · หนึ่งหัวข้อต่อบรรทัด ชื่อใกล้เคียงกันได้ · ปกติเว้นว่างไว้"
          value={expectedHeadingsText} rows={3} isDisabled={isBusy}
          onChange={value => this.setState({ expectedHeadingsText: value }, this.refreshSoon)}
          placeholder={"เช่น MARKS\nDESCRIPTION\nWEIGHT"} />
      </div>
    </Disclosure>;
  }

  private renderWordsModal() {
    return <Modal isOpen={this.state.wordsOpen} onOpenChange={open => this.setState({ wordsOpen: open })} size="lg" scroll="inside"
      title="คำศัพท์สำหรับตรวจคำผิด"
      footer={<Button type="button" variant="primary" onPress={() => this.setState({ wordsOpen: false })}>เสร็จ</Button>}>
      {this.renderWords()}
    </Modal>;
  }

  /** The shared word list of the spelling check: anyone adds or removes; the system's own words are listed for reference. */
  private renderWords() {
    const { spellingWords, newWord, savingWord } = this.state;
    const builtIn = BlSpelling.builtIn();
    return <div className="grid gap-4">
      <p className="text-sm text-muted">
        ใส่คำที่<span className="font-semibold text-foreground">สะกดถูก</span> ระบบจะจับคำใน BL ที่พิมพ์ผิดไปหนึ่งตัวอักษรให้ เช่น เพิ่ม DEMURRAGE แล้วระบบจะจับ DEMURAGE ได้ ·
        ถ้าระบบแจ้งคำที่จริงๆ ถูกอยู่แล้ว ให้เพิ่มคำนั้น ระบบจะไม่แจ้งอีก · รายการนี้ใช้ร่วมกันทุกคน
      </p>
      <form className="flex items-end gap-2" onSubmit={event => { event.preventDefault(); void this.addWord(); }}>
        <Input className="flex-1" label="เพิ่มคำ" value={newWord} placeholder="เช่น DEMURRAGE" isDisabled={savingWord}
          description="ภาษาอังกฤษคำเดียว อย่างน้อย 5 ตัวอักษร" onChange={(value: string) => this.setState({ newWord: value })} />
        <Button type="submit" variant="primary" isDisabled={!newWord.trim()} isPending={savingWord} className="mb-6">เพิ่ม</Button>
      </form>
      <section aria-labelledby="words-added" className="grid gap-2">
        <h3 id="words-added" className="text-xs font-semibold text-muted">คำที่เพิ่มไว้ ({spellingWords.length})</h3>
        {spellingWords.length ? <ul className="flex flex-wrap gap-1.5">
          {spellingWords.map(entry => <li key={entry.id} title={`เพิ่มโดย ${entry.createdBy}`}
            className="flex items-center gap-0.5 rounded-full border border-separator bg-surface-secondary py-0.5 pl-3 pr-1 text-sm">
            {entry.word}
            <Button type="button" variant="ghost" size="sm" isIconOnly aria-label={`ลบ ${entry.word}`} className="size-6 min-w-0"
              onPress={() => void this.removeWord(entry)}><X size={12} aria-hidden="true" /></Button>
          </li>)}
        </ul> : <p className="text-xs text-muted">ยังไม่มี</p>}
      </section>
      <Disclosure title={`คำที่ระบบรู้จักอยู่แล้ว (${builtIn.length} คำ)`}>
        <p className="text-xs leading-relaxed text-muted">{builtIn.join(" · ")}</p>
      </Disclosure>
    </div>;
  }

  render() {
    const { mainFile, otherFile, isBusy, status, siBlResult, comparedNames } = this.state;
    const showResult = Boolean(siBlResult && mainFile && otherFile);
    const { scanningSi, selectedRules, phrasesText, rulesOpen, spellingWords } = this.state;
    const ruleCount = selectedRules.length + phrasesText.split(/\r?\n/).filter(line => line.trim()).length +
      Object.keys(this.state.methodOverrides).length;

    if (showResult && siBlResult && mainFile && otherFile) {
      return <main className="w-full">
        <h1 id="compare-title" className="sr-only">เปรียบเทียบ SI กับ BL: {comparedNames.main} กับ {comparedNames.other}</h1>
        <SiBlWorkspace result={siBlResult} siFile={mainFile} blFile={otherFile}
          onDownload={this.downloadReport} onToggleReviewed={this.toggleReviewed} onDecide={this.decide}
          onRestart={() => this.setState({ siBlResult: null })}
          onTeachForm={this.state.isAdmin ? () => this.setState({ teachOpen: true, teachFocus: null }) : undefined}
          onFixBox={this.state.isAdmin ? check => this.setState({ teachOpen: true,
            teachFocus: check.id.startsWith("tpl:") ? { regionId: check.id.split(":")[1] } : { label: check.label } }) : undefined}
          onReportMisread={check => this.setState({ misread: { check, correctValue: "", comment: "", sending: false } })}
          onReportMissed={() => this.setState({ missed: { section: MISSED_SECTIONS[0].id, wrong: "", correct: "", sending: false } })}
          context={<>
            {siBlResult.referenceKind === "BL" ? "เทียบ BL ต้นฉบับกับ BL ที่ตรวจ" : "เทียบ SI กับ BL"}{" · "}
            {siBlResult.blForm?.template ? `ตามแม่แบบ ${siBlResult.blForm.name}` : "ตรวจทุกหัวข้อ"}{siBlResult.rules?.length ? <> + <span className="font-semibold text-foreground"
              title={siBlResult.rules.join("\n")}>กฎเพิ่ม {siBlResult.rules.length} ข้อ</span></> : ""}
            {this.state.appliedSets.length ? <> · ตามกฎประจำของ {this.appliedText()}</> : ""}
          </>}
          rules={{ count: ruleCount, panel: <div className="grid gap-5">
            {this.renderRules(true)}
            {this.renderExtras(true)}
          </div> }} />
        {this.renderWordsModal()}
        {this.renderTeachModal()}
        {this.renderMisreadModal()}
        {this.renderMissedModal()}
      </main>;
    }

    const ready = Boolean(mainFile && otherFile);
    const picked = Number(Boolean(mainFile)) + Number(Boolean(otherFile));
    return <main className="w-full">
      <section aria-labelledby="compare-title" className="flex flex-col bg-surface xl:h-[calc(100dvh-var(--nav-h))]">
        <header className="grid justify-items-center gap-3 border-b border-separator px-4 py-4 text-center">
          <div className="grid justify-items-center gap-1">
            <h1 id="compare-title" className="page-title">เปรียบเทียบ SI กับ BL</h1>
            <p className="page-subtitle max-w-2xl">
              ใส่ SI (หรือ BL ที่ยืนยันแล้ว) ทางซ้าย และ BL ที่ต้องการตรวจทางขวา ระบบจะชี้จุดที่ไม่ตรงกันให้
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2">
            <Button type="button" variant="outline" isDisabled={isBusy} onPress={() => this.setState({ rulesOpen: true })}>
              <ListChecks size={16} aria-hidden="true" />
              กฎการตรวจ
              <span className="rounded-full bg-accent-soft px-2 py-0.5 text-xs font-semibold text-accent">{ruleCount}</span>
              {scanningSi && <Spinner size="sm" />}
            </Button>
            <Button type="button" variant="outline" isDisabled={isBusy} onPress={() => this.setState({ wordsOpen: true })}>
              <BookA size={16} aria-hidden="true" />
              คำศัพท์
              <span className="rounded-full bg-accent-soft px-2 py-0.5 text-xs font-semibold text-accent">{spellingWords.length}</span>
            </Button>
            <Button type="button" variant="primary" isDisabled={!ready || scanningSi} isPending={isBusy}
              onPress={this.run} className="min-w-44 font-medium">
              {isBusy ? <><Spinner size="sm" /> กำลังเปรียบเทียบ…</> : <><ScanSearch size={16} aria-hidden="true" /> เปรียบเทียบ</>}
            </Button>
          </div>
          {isBusy ? <Spinner size="sm" label={status || "กำลังเปรียบเทียบ…"} className="max-w-full truncate text-xs" /> :
            <p role="status" className="text-xs text-muted">
              {scanningSi ? "กำลังอ่าน SI หาหัวข้อเพิ่ม รอสักครู่…" : ready ? "พร้อมตรวจ · ระบบอ่านไฟล์ในเครื่องนี้เท่านั้น" :
                `เลือกไฟล์ให้ครบทั้งสองฝั่งก่อนเริ่มตรวจ (${picked}/2)`}
            </p>}
        </header>

        <Modal isOpen={rulesOpen} onOpenChange={open => this.setState({ rulesOpen: open })} size="lg" scroll="inside"
          title="กฎการตรวจของงานนี้"
          footer={<Button type="button" variant="primary" onPress={() => this.setState({ rulesOpen: false })}>เสร็จ</Button>}>
          <div className="grid gap-5">
            {this.renderRules()}
            {this.renderExtras(false)}
          </div>
        </Modal>

        {this.renderWordsModal()}

        <div className="relative grid min-h-0 flex-1 md:grid-cols-2">
            <div className="flex min-h-0 flex-col border-b border-separator md:border-b-0 md:border-r">
              <FilePicker paneTag="SI" disabled={isBusy} file={mainFile} label="ต้นฉบับ" hint="SI หรือ BL ที่ยืนยันแล้ว" onChange={this.setMainFile} />
            </div>
            <div className="flex min-h-0 flex-col">
              <FilePicker paneTag="BL" disabled={isBusy} file={otherFile} label="BL ที่ต้องการตรวจ" hint="ไฟล์ที่จะถูกตรวจ" onChange={this.setOtherFile} />
            </div>
            <Button type="button" variant="outline" isIconOnly
              aria-label="สลับไฟล์ซ้ายและขวา"
              isDisabled={isBusy || (!mainFile && !otherFile)} onPress={this.swapFiles}
              className="absolute left-1/2 top-1/2 z-10 hidden size-11 min-w-0 -translate-x-1/2 -translate-y-1/2 rounded-full bg-surface text-muted shadow-[var(--overlay-shadow)] hover:text-foreground md:flex">
              <ArrowLeftRight size={18} aria-hidden="true" />
            </Button>
        </div>
      </section>
    </main>;
  }
}

export default ComparePage;
