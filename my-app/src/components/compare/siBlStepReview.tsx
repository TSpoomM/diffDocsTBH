"use client";

import { Component, type ReactNode } from "react";
import { Check, ChevronLeft, ChevronRight, CircleCheck, Copy, Flag, List, PencilLine, SquareDashedMousePointer, X } from "lucide-react";
import type { SiBlCheck, SiBlStatus } from "@/core/models/compare/siBl.model";
import { SiBlChangeList } from "@/components/compare/siBlChangeList";
import { Button, Disclosure, ProgressBar, Select, TextArea, type SelectOption } from "@/components/ui";
import { BlForms } from "@/core/services/compare/blForms";
import { SiBlCorrectionService } from "@/core/services/compare/siBlCorrection.service";

type SiBlStepReviewProps = {
  checks: SiBlCheck[];
  activeCheckId: string | null;
  /** "SI" or "BL ต้นฉบับ": the left document's name. */
  referenceName: string;
  statusText: Record<SiBlStatus, string>;
  /** One side's value with the differing words marked, as on the list's cards. */
  renderValue: (check: SiBlCheck, side: "si" | "bl") => ReactNode;
  onSelect: (id: string) => void;
  /** The reviewer's decision, and the line for the carrier when it needs fixing. */
  onDecide: (id: string, verdict: "ok" | "fix" | null, instruction?: string) => void;
  /** Back to the full list of checks. */
  onShowList: () => void;
  onReportMisread?: (check: SiBlCheck) => void;
  /** Redraw this check's box on the BL when the system read the wrong place ("ระบบดูผิดช่อง"). */
  onFixBox?: (check: SiBlCheck) => void;
};

type SiBlStepReviewState = { finished: boolean; copied: boolean };

const TONE: Record<SiBlStatus, string> = {
  conflict: "bg-red-100 text-red-800", missing: "bg-amber-100 text-amber-800", review: "bg-sky-100 text-sky-800", matched: "bg-green-100 text-green-800",
};

/**
 * The flagged checks one at a time, for someone who does not know the system: what the SI says, what
 * the BL says, and two buttons, "ถูกต้อง" or "ต้องแก้". The review can only be finished when every
 * check has an answer; finishing writes the correction request for the carrier.
 */
export class SiBlStepReview extends Component<SiBlStepReviewProps, SiBlStepReviewState> {
  state: SiBlStepReviewState = { finished: false, copied: false };

  private copyTimer: ReturnType<typeof setTimeout> | null = null;

  private get list() {
    return SiBlCorrectionService.toDecide(this.props.checks);
  }

  componentDidMount() {
    this.selectFirst();
  }

  componentWillUnmount() {
    if (this.copyTimer) clearTimeout(this.copyTimer);
  }

  /** Starts on the first check without an answer (the PDFs go to it). */
  private selectFirst() {
    const list = this.list;
    if (list.some(check => check.id === this.props.activeCheckId)) return;
    const next = list.find(check => !check.verdict) ?? list[0];
    if (next) this.props.onSelect(next.id);
  }

  private go(offset: number) {
    const list = this.list;
    const index = list.findIndex(check => check.id === this.props.activeCheckId);
    const next = list[index + offset];
    if (next) this.props.onSelect(next.id);
  }

  /** "ถูกต้อง": the next check without an answer comes up at once. "ต้องแก้" stays, to show the line for the carrier. */
  private decide(check: SiBlCheck, verdict: "ok" | "fix") {
    const { onDecide, onSelect } = this.props;
    if (check.verdict === verdict) return onDecide(check.id, null);
    onDecide(check.id, verdict, verdict === "fix" ? check.instruction : undefined);
    if (verdict === "ok") {
      const list = this.list;
      const index = list.findIndex(entry => entry.id === check.id);
      const next = [...list.slice(index + 1), ...list.slice(0, index)].find(entry => !entry.verdict && entry.id !== check.id);
      if (next) onSelect(next.id);
    }
  }

  private copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      this.setState({ copied: true });
      if (this.copyTimer) clearTimeout(this.copyTimer);
      this.copyTimer = setTimeout(() => this.setState({ copied: false }), 1500);
    } catch {
      // The text is on screen to copy by hand.
    }
  };

  private renderFinished(list: SiBlCheck[]) {
    const message = SiBlCorrectionService.message(this.props.checks);
    const fix = list.filter(check => check.verdict === "fix").length;
    return <div className="grid gap-3 p-3">
      <div className="grid justify-items-center gap-1 rounded-xl bg-surface p-4 text-center ring-1 ring-separator">
        <CircleCheck size={28} aria-hidden="true" className="text-green-600" />
        <p className="text-sm font-semibold text-foreground">ตรวจครบ {list.length} ข้อแล้ว</p>
        <p className="text-xs text-muted">{fix ? `ต้องแก้ ${fix} ข้อ · ถูกต้อง ${list.length - fix} ข้อ` : "ทุกข้อถูกต้อง BL นี้ไม่ต้องแก้"}</p>
      </div>
      {message && <div className="grid gap-2">
        <TextArea label="ข้อความแจ้งแก้ส่งสายเรือ" value={message} isReadOnly rows={Math.min(14, message.split("\n").length + 1)}
          description="ระบบเขียนจากข้อที่กด “ต้องแก้” แก้ข้อความแต่ละข้อได้โดยกลับไปที่ข้อนั้น" />
        <Button variant="primary" onPress={() => void this.copy(message)}>
          {this.state.copied ? <><Check size={16} aria-hidden="true" />คัดลอกแล้ว</> : <><Copy size={16} aria-hidden="true" />คัดลอกข้อความ</>}
        </Button>
      </div>}
      <Button variant="ghost" onPress={() => this.setState({ finished: false })}>กลับไปดูทีละข้อ</Button>
    </div>;
  }

  private renderCheck(check: SiBlCheck, index: number, total: number) {
    const { referenceName, statusText, onDecide, onReportMisread, onFixBox } = this.props;
    const differs = check.status !== "review";
    return <div className="grid gap-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-muted tabular-nums">ข้อ {index + 1} จาก {total}</span>
        <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${TONE[check.status]}`}>{statusText[check.status]}</span>
      </div>
      <h3 className="text-base font-semibold leading-snug text-foreground">{check.label}</h3>
      {check.note && <p className="text-xs leading-relaxed text-muted">{check.note}</p>}
      {check.changes?.length ? <>
        <SiBlChangeList changes={check.changes} referenceName={referenceName} />
        <Disclosure triggerClassName="w-full py-1 text-xs font-medium text-muted" title="ดูข้อความเต็มทั้งช่อง">
          <div className="grid gap-2 pt-1">{this.renderWhole(check, differs)}</div>
        </Disclosure>
      </> : this.renderWhole(check, differs)}
      <p className="text-xs text-muted">ดูจุดนี้บน PDF ทั้งสองฝั่งได้เลย ระบบเลื่อนไปให้แล้ว</p>
      <div className="grid grid-cols-2 gap-2" role="group" aria-label={`ผลของข้อ ${index + 1}`}>
        <Button size="lg" variant={check.verdict === "ok" ? "primary" : "outline"} aria-pressed={check.verdict === "ok"}
          className={check.verdict === "ok" ? "bg-green-600 text-white" : ""} onPress={() => this.decide(check, "ok")}>
          <Check size={18} aria-hidden="true" />ถูกต้อง
        </Button>
        <Button size="lg" variant={check.verdict === "fix" ? "danger" : "outline"} aria-pressed={check.verdict === "fix"}
          onPress={() => this.decide(check, "fix")}>
          <X size={18} aria-hidden="true" />ต้องแก้
        </Button>
      </div>
      {check.verdict === "fix" && <TextArea label={<span className="flex items-center gap-1"><PencilLine size={13} aria-hidden="true" />ข้อความถึงสายเรือ</span>}
        rows={3} value={check.instruction ?? SiBlCorrectionService.suggest(check)}
        description="ระบบเขียนให้แล้ว แก้ได้ถ้าต้องการ"
        onChange={text => onDecide(check.id, "fix", text)} />}
      {(onFixBox || onReportMisread) && <div className="grid gap-1 border-t border-separator pt-2">
        <p className="text-xs text-muted">ระบบจับผิดเอง ทั้งที่ BL ถูก? กด “ถูกต้อง” ได้เลย แล้วบอกระบบด้วย:</p>
        <div className="flex flex-wrap gap-1">
          {onFixBox && (check.id.startsWith("tpl:") || BlForms.teachable(check.id)) && <Button size="sm" variant="ghost" className="text-muted" onPress={() => onFixBox(check)}>
            <SquareDashedMousePointer size={14} aria-hidden="true" />ระบบดูผิดช่อง (ลากกรอบใหม่)
          </Button>}
          {onReportMisread && <Button size="sm" variant="ghost" className="text-muted" onPress={() => onReportMisread(check)}>
            <Flag size={14} aria-hidden="true" />ระบบอ่านผิด (แจ้งผู้ดูแล)
          </Button>}
        </div>
      </div>}
    </div>;
  }

  /**
   * Every check as "3. Notify party", with its answer beside it, for jumping back to any one. Checks
   * sharing a title ("หัวข้อที่ไม่มีข้อมูลใน BL") also show what they point at ("LOT NO.:").
   */
  private static jumpOptions(list: SiBlCheck[]): SelectOption[] {
    const titles = new Map<string, number>();
    for (const check of list) titles.set(check.label, (titles.get(check.label) ?? 0) + 1);
    const answer = { ok: "✓ ถูกต้อง", fix: "✕ ต้องแก้" };
    const tone = { ok: "text-green-700", fix: "text-red-700" };
    return list.map((check, index) => {
      const what = (titles.get(check.label) ?? 0) > 1 ? (check.actual || check.expected).replace(/\s+/g, " ").trim().slice(0, 40) : "";
      const title = `${index + 1}. ${check.label}${what ? ` · ${what}` : ""}`;
      return { id: check.id, textValue: title, label: <span className="flex w-full items-baseline justify-between gap-3">
        <span className="min-w-0 truncate">{title}</span>
        <span className={`shrink-0 text-xs ${check.verdict ? tone[check.verdict] : "text-muted"}`}>
          {check.verdict ? answer[check.verdict] : "ยังไม่ตอบ"}</span>
      </span> };
    });
  }

  /** Both sides' whole value, the differing words marked. */
  private renderWhole(check: SiBlCheck, differs: boolean) {
    const { referenceName, renderValue } = this.props;
    return <>
      {check.expected && <div className={`grid gap-0.5 rounded-lg px-3 py-2 ring-1 ${differs ? "bg-red-50 ring-red-200" : "bg-surface-secondary ring-separator"}`}>
        <span className="text-[10px] font-semibold uppercase tracking-wide text-muted">{check.expectedFrom ? "ควรมี" : referenceName}</span>
        <span className="break-words text-sm leading-6 text-foreground">{renderValue(check, "si")}</span>
      </div>}
      <div className={`grid gap-0.5 rounded-lg px-3 py-2 ring-1 ${differs ? "bg-sky-50 ring-sky-200" : "bg-surface-secondary ring-separator"}`}>
        <span className="text-[10px] font-semibold uppercase tracking-wide text-muted">BL</span>
        <span className="break-words text-sm leading-6 text-foreground">{renderValue(check, "bl")}</span>
      </div>
    </>;
  }

  render() {
    const { activeCheckId, onShowList } = this.props;
    const list = this.list;
    const decided = list.filter(check => check.verdict).length;
    const index = list.findIndex(check => check.id === activeCheckId);
    const active = index >= 0 ? list[index] : null;
    const done = decided === list.length;
    return <aside aria-label="ตรวจทีละข้อ" className="flex min-h-0 flex-col border-b border-separator bg-surface xl:border-b-0 xl:border-r">
      <div className="grid gap-2 border-b border-separator px-3 pb-3 pt-2.5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold">ตรวจทีละข้อ</h2>
          <Button size="sm" variant="ghost" className="text-muted" onPress={onShowList}><List size={14} aria-hidden="true" />ดูรายการทั้งหมด</Button>
        </div>
        {list.length > 0 && <ProgressBar label="ตอบแล้ว" value={decided} maxValue={list.length}
          valueLabel={`${decided}/${list.length}`} color={done ? "success" : "accent"} />}
        {list.length > 0 && <Select label="ไปที่ข้อ" aria-label="เลือกข้อที่จะดู" className="w-full" placeholder="เลือกข้อ"
          value={active?.id ?? null} options={SiBlStepReview.jumpOptions(list)}
          onSelectionChange={id => { if (id) { this.setState({ finished: false }); this.props.onSelect(id); } }} />}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto bg-surface-secondary/60">
        {this.state.finished || !list.length ? (list.length ? this.renderFinished(list) :
          <p className="px-4 py-10 text-center text-sm text-muted">ไม่มีจุดที่ต้องดู BL ตรงกับ {this.props.referenceName} ทุกหัวข้อ</p>) :
          <div className="p-3">{active ? this.renderCheck(active, index, list.length) :
            <Button variant="secondary" onPress={() => this.selectFirst()}>เริ่มตรวจ</Button>}</div>}
      </div>
      {!this.state.finished && list.length > 0 && <div className="grid gap-2 border-t border-separator px-3 py-2">
        <div className="flex items-center gap-1">
          <Button size="sm" variant="ghost" isDisabled={index <= 0} onPress={() => this.go(-1)}><ChevronLeft size={16} aria-hidden="true" />ก่อนหน้า</Button>
          <Button size="sm" variant="ghost" className="ml-auto" isDisabled={index < 0 || index >= list.length - 1} onPress={() => this.go(1)}>
            ถัดไป<ChevronRight size={16} aria-hidden="true" />
          </Button>
        </div>
        <Button variant="primary" isDisabled={!done} onPress={() => this.setState({ finished: true })}>
          {done ? "ตรวจเสร็จ" : `ตรวจเสร็จ (เหลืออีก ${list.length - decided} ข้อ)`}
        </Button>
      </div>}
    </aside>;
  }
}
