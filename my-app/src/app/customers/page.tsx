"use client";

import { Component, type FormEvent } from "react";
import { Plus } from "lucide-react";
import { FilePicker } from "@/components/compare/filePicker";
import { Alert, Button, Card, Input, Modal } from "@/components/ui";
import type { CustomerProfile, SiAnalysis, SiHeadingFinding } from "@/core/models/compare/customerProfile.model";
import { customerProfileApiService } from "@/core/services/client/customerProfile-api.service";
import { sessionApiService } from "@/core/services/client/session-api.service";
import { CompareService } from "@/core/services/compare/compare.service";
import { SI_BL_CHECK_OPTIONS } from "@/core/services/compare/siBlFields";

type Draft = { id?: number; name: string; keywordsText: string; checks: string[]; phrasesText: string };

type CustomersPageState = {
  profiles: CustomerProfile[];
  isAdmin: boolean;
  loading: boolean;
  saving: boolean;
  deleting: boolean;
  confirmDelete: boolean;
  draft: Draft | null;
  error: string;
  message: string;
  siFile: File | null;
  analysis: SiAnalysis | null;
  analyzing: string;
};

const SOURCE_LABELS: Record<SiHeadingFinding["source"], string> = {
  heading: "หัวข้อใน SI", table: "คอลัมน์ตารางสินค้า", derived: "ไม่มีหัวข้อใน SI (ระบบอนุมาน)",
};

const ALL_CHECKS = SI_BL_CHECK_OPTIONS.map(option => option.id);
const emptyDraft = (): Draft => ({ name: "", keywordsText: "", checks: [...ALL_CHECKS], phrasesText: "" });
const lines = (text: string) => text.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
const textareaClass = "mt-1 w-full resize-y rounded-lg border border-separator bg-background px-3 py-2 text-sm text-foreground outline-none focus:border-accent focus:ring-2 focus:ring-accent/20 disabled:opacity-60";

/** Per-customer SI/BL check lists: which checks run, and wording the BL must contain. */
export default class CustomersPage extends Component<object, CustomersPageState> {
  private readonly compareService = new CompareService();

  state: CustomersPageState = {
    profiles: [], isAdmin: false, loading: true, saving: false, deleting: false,
    confirmDelete: false, draft: null, error: "", message: "", siFile: null, analysis: null, analyzing: "",
  };

  componentDidMount() {
    void this.initialize();
  }

  componentWillUnmount() {
    void this.compareService.cancel();
  }

  /** Reads a sample SI, then ticks the checks its headings call for and suggests detection keywords. */
  private analyzeSi = async (siFile: File | null) => {
    this.setState({ siFile, analysis: null, error: "" });
    if (!siFile) return;
    try {
      const analysis = await this.compareService.analyzeSi(siFile, analyzing => this.setState({ analyzing }));
      this.setState(({ draft }) => {
        if (!draft) return { analysis, analyzing: "", draft };
        const keywords = [...new Set([...lines(draft.keywordsText), ...analysis.suggestedKeywords])];
        return { analysis, analyzing: "", draft: { ...draft, checks: analysis.suggestedChecks,
          keywordsText: keywords.join("\n"), name: draft.name || analysis.suggestedKeywords[0] || "" } };
      });
    } catch (error) {
      this.setState({ analyzing: "", error: error instanceof Error ? `อ่าน SI ไม่สำเร็จ: ${error.message}` : "อ่าน SI ไม่สำเร็จ" });
    }
  };

  private renderAnalysis(analysis: SiAnalysis) {
    const groups = (["heading", "table", "derived"] as const).map(source =>
      [source, analysis.findings.filter(finding => finding.source === source)] as const).filter(([, findings]) => findings.length);
    return <div className="mt-3 space-y-3">
      <Alert status={analysis.scanned ? "info" : "success"}>
        {analysis.scanned ?
          "SI นี้เป็นไฟล์สแกน ระบบแยกหัวข้อจากรูปแบบ “ข้อความ :” และคำที่รู้จักเท่านั้น โปรดตรวจรายการด้านล่างให้ละเอียด" :
          `พบ ${analysis.findings.filter(finding => finding.source !== "derived").length} หัวข้อ (แยกหัวข้อจากตัวอักษรหนาที่ลงท้ายด้วย “:” และหัวตารางสินค้า) ติ๊กหัวข้อที่ต้องตรวจให้แล้ว ${analysis.suggestedChecks.length} รายการ`}
      </Alert>
      {groups.map(([source, findings]) => <div key={source}>
        <h3 className="text-xs font-semibold text-muted">{SOURCE_LABELS[source]}</h3>
        <div className="mt-1 overflow-x-auto rounded-lg border border-separator">
          <table className="w-full text-left text-xs">
            <thead className="bg-surface-secondary"><tr><th className="p-2">หัวข้อ</th><th className="p-2">เนื้อหาที่อ่านได้</th><th className="p-2">ตรวจกับ BL</th></tr></thead>
            <tbody>{findings.map((finding, index) => <tr key={index} className="border-t border-separator align-top">
              <td className="p-2 font-semibold">{finding.title}</td>
              <td className="max-w-md p-2 break-words">{finding.value || <span className="text-muted">(ว่าง)</span>}</td>
              <td className="p-2">{finding.checkId ? <span className="text-green-800">✓ {finding.checkLabel}</span> :
                <span className="text-muted">—</span>}<div className="text-muted">{finding.reason}</div></td>
            </tr>)}</tbody>
          </table>
        </div>
      </div>)}
    </div>;
  }

  private async initialize() {
    const [isAdmin] = await Promise.all([sessionApiService.isAdmin(), this.refresh()]);
    this.setState({ isAdmin });
  }

  private refresh = async () => {
    this.setState({ loading: true, error: "" });
    try {
      this.setState({ profiles: await customerProfileApiService.list(), loading: false });
    } catch (error) {
      this.setState({ loading: false, error: error instanceof Error ? error.message : "โหลดข้อมูลไม่สำเร็จ" });
    }
  };

  private edit(profile: CustomerProfile) {
    this.setState({ message: "", error: "", siFile: null, analysis: null, draft: { id: profile.id, name: profile.name, checks: [...profile.checks],
      keywordsText: profile.keywords.join("\n"), phrasesText: profile.requiredPhrases.join("\n") } });
  }

  private updateDraft(change: Partial<Draft>) {
    this.setState(({ draft }) => ({ draft: draft ? { ...draft, ...change } : draft }));
  }

  private toggleCheck(id: string) {
    const checks = this.state.draft?.checks ?? [];
    this.updateDraft({ checks: checks.includes(id) ? checks.filter(check => check !== id) : [...checks, id] });
  }

  private submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const { draft, saving } = this.state;
    if (!draft || saving) return;
    this.setState({ saving: true, error: "", message: "" });
    try {
      const saved = await customerProfileApiService.save({ ...(draft.id ? { id: draft.id } : {}), name: draft.name,
        keywords: lines(draft.keywordsText), checks: draft.checks, requiredPhrases: lines(draft.phrasesText) });
      await this.refresh();
      this.edit(saved);
      this.setState({ saving: false, message: `บันทึกรายการตรวจของ ${saved.name} แล้ว` });
    } catch (error) {
      this.setState({ saving: false, error: error instanceof Error ? error.message : "บันทึกไม่สำเร็จ" });
    }
  };

  private remove = async () => {
    const id = this.state.draft?.id;
    if (!id || this.state.deleting) return;
    this.setState({ deleting: true, error: "", message: "" });
    try {
      await customerProfileApiService.remove(id);
      this.setState({ deleting: false, confirmDelete: false, draft: null, message: "ลบรายการตรวจแล้ว" });
      await this.refresh();
    } catch (error) {
      this.setState({ deleting: false, confirmDelete: false, error: error instanceof Error ? error.message : "ลบไม่สำเร็จ" });
    }
  };

  private renderEditor(draft: Draft) {
    const { isAdmin, saving, siFile, analysis, analyzing } = this.state;
    const disabled = !isAdmin || saving;
    return <Card>
      <form onSubmit={this.submit} className="grid gap-5">
        <h2 className="text-lg font-semibold">{draft.id ? `แก้ไข: ${draft.name}` : "เพิ่มลูกค้า"}</h2>
        {isAdmin && <section aria-label="อ่านหัวข้อจาก SI ตัวอย่าง">
          <FilePicker disabled={saving || Boolean(analyzing)} file={siFile} label="SI ตัวอย่างของลูกค้านี้ (ไม่บังคับ)"
            onChange={file => void this.analyzeSi(file)} />
          <p className="mt-1 text-xs text-muted">ใส่ SI แล้วระบบจะหาหัวข้อและเนื้อหาให้ ติ๊กหัวข้อที่ต้องตรวจ และเสนอคำที่ใช้จำลูกค้า แก้ไขได้ก่อนบันทึก (ไฟล์ใช้อ่านอย่างเดียว ไม่ได้บันทึกเก็บไว้)</p>
          {analyzing && <p role="status" className="mt-2 text-sm text-muted">{analyzing}</p>}
          {analysis && this.renderAnalysis(analysis)}
        </section>}
        <Input isRequired isDisabled={disabled} label="ชื่อลูกค้า" value={draft.name}
          onChange={(name: string) => this.updateDraft({ name })} placeholder="เช่น SHANGHAI CMI RUBBER" />
        <div>
          <label htmlFor="customer-keywords" className="text-sm font-semibold">คำที่ใช้จำลูกค้าจาก SI</label>
          <p className="text-xs text-muted">หนึ่งคำต่อบรรทัด เช่น ชื่อ consignee หรือ notify ถ้าพบคำนี้ใน SI ระบบจะเลือกรายการตรวจนี้ให้เอง (หาใน SI ก่อน แล้วจึงหาใน BL เช่น ชื่อสายเรือ)</p>
          <textarea id="customer-keywords" rows={3} disabled={disabled} value={draft.keywordsText} className={textareaClass}
            placeholder={"SHANGHAI CMI RUBBER\nCORRIE-MACCOLL"} onChange={event => this.updateDraft({ keywordsText: event.target.value })} />
        </div>
        <fieldset>
          <legend className="text-sm font-semibold">หัวข้อที่ต้องตรวจ</legend>
          <div className="mt-2 flex gap-2 text-xs">
            <Button type="button" size="sm" variant="ghost" isDisabled={disabled} onPress={() => this.updateDraft({ checks: [...ALL_CHECKS] })}>เลือกทั้งหมด</Button>
            <Button type="button" size="sm" variant="ghost" isDisabled={disabled} onPress={() => this.updateDraft({ checks: [] })}>ไม่เลือกเลย</Button>
          </div>
          <div className="mt-2 grid gap-2 sm:grid-cols-2">
            {SI_BL_CHECK_OPTIONS.map(option => <label key={option.id} className="flex items-center gap-2 text-sm">
              <input type="checkbox" className="size-4 accent-[var(--accent)]" disabled={disabled}
                checked={draft.checks.includes(option.id)} onChange={() => this.toggleCheck(option.id)} />
              {option.label}
            </label>)}
          </div>
        </fieldset>
        <div>
          <label htmlFor="customer-phrases" className="text-sm font-semibold">ข้อความที่ BL ต้องมี</label>
          <p className="text-xs text-muted">หนึ่งข้อความต่อบรรทัด ระบบจะแจ้ง &quot;ไม่พบใน BL&quot; ถ้า BL ไม่มีข้อความนี้ (ไม่สนช่องว่างและรูปแบบตัวเลข)</p>
          <textarea id="customer-phrases" rows={4} disabled={disabled} value={draft.phrasesText} className={textareaClass}
            placeholder={"21 DAYS FREE TIME DEMURRAGE/DETENTION COMBINED AT DESTINATION\nSHIPPED ON BOARD"}
            onChange={event => this.updateDraft({ phrasesText: event.target.value })} />
        </div>
        {isAdmin ? <div className="flex flex-wrap justify-between gap-2">
          {draft.id ? <Button type="button" variant="danger" isDisabled={saving} onPress={() => this.setState({ confirmDelete: true })}>ลบ</Button> : <span />}
          <Button type="submit" variant="primary" isDisabled={saving || !draft.name.trim() || !draft.checks.length}>
            {saving ? "กำลังบันทึก..." : "บันทึก"}
          </Button>
        </div> : <p className="text-xs text-muted">เฉพาะ Admin เท่านั้นที่แก้ไขได้</p>}
      </form>
    </Card>;
  }

  render() {
    const { profiles, isAdmin, loading, deleting, confirmDelete, draft, error, message } = this.state;
    return <main className="mx-auto grid w-full max-w-6xl gap-6 px-4 pb-12 pt-7 sm:px-6">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">รายการตรวจตามลูกค้า</h1>
          <p className="text-sm text-muted">กำหนดว่าลูกค้าแต่ละรายต้องตรวจหัวข้อใดบ้าง ใช้ในหน้าเปรียบเทียบ SI กับ BL</p>
        </div>
        {isAdmin && <Button type="button" variant="primary" onPress={() => this.setState({ draft: emptyDraft(), message: "", error: "", siFile: null, analysis: null })}>
          <Plus size={16} aria-hidden="true" /> เพิ่มลูกค้า
        </Button>}
      </header>
      {error && <Alert status="danger">{error}</Alert>}
      {message && <Alert status="success">{message}</Alert>}
      <div className="grid gap-6 lg:grid-cols-[18rem_minmax(0,1fr)]">
        <Card contentClassName="!p-0">
          <ul className="divide-y divide-separator" aria-label="ลูกค้า">
            {loading ? <li className="p-4 text-sm">กำลังโหลด...</li> : profiles.length === 0 ?
              <li className="p-4 text-sm text-muted">ยังไม่มีรายการตรวจของลูกค้า</li> :
              profiles.map(profile => <li key={profile.id}>
                <button type="button" onClick={() => this.edit(profile)}
                  className={`w-full p-4 text-left text-sm hover:bg-surface-secondary ${draft?.id === profile.id ? "bg-accent-soft" : ""}`}>
                  <span className="block font-semibold">{profile.name}</span>
                  <span className="text-xs text-muted">ตรวจ {profile.checks.length} หัวข้อ · ข้อความบังคับ {profile.requiredPhrases.length}</span>
                </button>
              </li>)}
          </ul>
        </Card>
        {draft ? this.renderEditor(draft) : <p className="self-center text-center text-sm text-muted">เลือกลูกค้าทางซ้ายเพื่อดูรายการตรวจ</p>}
      </div>
      <Modal isOpen={confirmDelete} isDismissable={!deleting} title="ยืนยันการลบ"
        onOpenChange={isOpen => { if (!isOpen && !deleting) this.setState({ confirmDelete: false }); }}
        footer={<>
          <Button isDisabled={deleting} onPress={() => this.setState({ confirmDelete: false })}>ยกเลิก</Button>
          <Button isDisabled={deleting} variant="danger" onPress={() => void this.remove()}>{deleting ? "กำลังลบ..." : "ลบ"}</Button>
        </>}>
        <p>ลบรายการตรวจของ {draft?.name} ใช่ไหม?</p>
      </Modal>
    </main>;
  }
}
