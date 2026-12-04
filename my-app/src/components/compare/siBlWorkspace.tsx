"use client";

import { Component, type ReactNode } from "react";
import { ChevronLeft, ChevronRight, Download, ScanSearch } from "lucide-react";
import type { PdfSide } from "@/core/models/compare/pdfViewer.model";
import type { SiBlCheck, SiBlDiffPart, SiBlResult, SiBlStatus } from "@/core/models/compare/siBl.model";
import { PdfFrame } from "@/components/compare/pdfFrame";
import { SiBlReadingReview } from "@/components/compare/siBlReadingReview";
import { Button, Checkbox } from "@/components/ui";
import { SiBlHighlightService } from "@/core/services/compare/siBlHighlight.service";
import { SiBlSummaryService } from "@/core/services/compare/siBlSummary.service";

/** Which checks the list (and the PDFs) show. */
type Filter = "issues" | "review" | "matched" | "all";

type SiBlWorkspaceProps = {
  result: SiBlResult;
  siFile: File;
  blFile: File;
  /** One line on what was compared and which customer list was used. */
  context: ReactNode;
  onDownload: () => void;
  onToggleReviewed: (id: string) => void;
};

type SiBlWorkspaceState = { filter: Filter; activeCheckId: string | null; activeSource: PdfSide | null; readingOpen: boolean };

export const STATUS_TEXT: Record<SiBlStatus, string> = {
  conflict: "ไม่ตรงกัน", missing: "ไม่พบใน BL", review: "ให้คนตรวจ", matched: "ตรงกัน",
};
/** The same signs and colours as the badges on the PDFs. */
const STATUS_TONE: Record<SiBlStatus, { sign: string; badge: string; text: string }> = {
  conflict: { sign: "✕", badge: "bg-red-600", text: "text-red-700" },
  missing: { sign: "!", badge: "bg-amber-500", text: "text-amber-700" },
  review: { sign: "?", badge: "bg-sky-600", text: "text-sky-700" },
  matched: { sign: "✓", badge: "bg-green-600", text: "text-green-700" },
};
const FILTERS: { id: Filter; label: string; statuses: SiBlStatus[] }[] = [
  { id: "issues", label: "ต้องแก้", statuses: ["conflict", "missing"] },
  { id: "review", label: "ให้คนตรวจ", statuses: ["review"] },
  { id: "matched", label: "ตรงกัน", statuses: ["matched"] },
  { id: "all", label: "ทั้งหมด", statuses: ["conflict", "missing", "review", "matched"] },
];
const ORDER: Record<SiBlStatus, number> = { conflict: 0, missing: 1, review: 2, matched: 3 };

/**
 * The results of one comparison, laid out for working through them: the checks on the left,
 * worst first; the two documents on the right. Picking a check opens what each side says and
 * moves both documents to it.
 */
export class SiBlWorkspace extends Component<SiBlWorkspaceProps, SiBlWorkspaceState> {
  private readonly highlights = new SiBlHighlightService();
  private readonly summary = new SiBlSummaryService();

  constructor(props: SiBlWorkspaceProps) {
    super(props);
    const counts = this.summary.count(props.result);
    const filter: Filter = counts.conflict + counts.missing ? "issues" : counts.review ? "review" : "all";
    this.state = { filter, activeCheckId: null, activeSource: null, readingOpen: false };
  }

  componentDidUpdate(_: SiBlWorkspaceProps, previous: SiBlWorkspaceState) {
    const id = this.state.activeCheckId;
    if (id && id !== previous.activeCheckId) {
      document.getElementById(`check-${id}`)?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    }
  }

  private visible(filter = this.state.filter): SiBlCheck[] {
    const statuses = FILTERS.find(option => option.id === filter)!.statuses;
    return this.props.result.checks.filter(check => statuses.includes(check.status))
      .sort((a, b) => ORDER[a.status] - ORDER[b.status]);
  }

  /** From the list: both documents move. From a PDF: the other one moves, and the list shows the check. */
  private select = (checkId: string | null, source: PdfSide | null = null) => {
    this.setState(state => {
      if (checkId === null || (state.activeCheckId === checkId && state.activeSource === source)) {
        return { ...state, activeCheckId: null, activeSource: null };
      }
      const shown = this.visible(state.filter).some(check => check.id === checkId);
      return { ...state, activeCheckId: checkId, activeSource: source, filter: shown ? state.filter : "all" };
    });
  };

  private step(direction: -1 | 1) {
    const list = this.visible();
    const index = list.findIndex(check => check.id === this.state.activeCheckId);
    const next = list[index + direction];
    if (next) this.select(next.id);
  }

  private get referenceName() {
    return this.props.result.referenceKind === "BL" ? "BL ต้นฉบับ" : "SI";
  }

  /** One line under a check's name: what differs, or what it is about. */
  private static gist(check: SiBlCheck, ref: string): string {
    const words = (kind: SiBlDiffPart["kind"]) => check.diff?.filter(part => part.kind === kind).map(part => part.text).join(" ") ?? "";
    if (check.status === "matched") return check.expected;
    if (check.status === "missing") return check.expected ? `${ref}: ${check.expected}` : check.note ?? "";
    const missing = words("missing");
    const extra = words("extra");
    if (missing || extra) return [missing && `${ref}: ${missing}`, extra && `BL: ${extra}`].filter(Boolean).join("  →  ");
    return check.note ?? check.actual;
  }

  /** One side's value, with the words only that side has marked. */
  private renderValue(title: string, check: SiBlCheck, side: "si" | "bl") {
    const own: SiBlDiffPart["kind"] = side === "si" ? "missing" : "extra";
    const parts = check.diff?.filter(part => part.kind === "same" || part.kind === own);
    const text = side === "si" ? check.expected : check.actual;
    return <div className="grid gap-1">
      <p className="text-xs font-semibold text-muted">{title}</p>
      <p className="break-words rounded-md bg-surface-secondary px-3 py-2 leading-relaxed">
        {parts?.length ? parts.map((part, index) => <span key={index}>
          {index > 0 && " "}
          {part.kind === "same" ? part.text : side === "si" ?
            <del className="rounded bg-red-100 px-0.5 text-red-800 decoration-red-500">{part.text}</del> :
            <ins className="rounded bg-amber-100 px-0.5 text-amber-900 decoration-amber-600">{part.text}</ins>}
        </span>) : text || <span className="text-muted">{side === "bl" && check.status === "missing" ? "ไม่พบใน BL" : "—"}</span>}
      </p>
    </div>;
  }

  private renderDetail(check: SiBlCheck, index: number, total: number) {
    const ref = this.referenceName;
    const hasDiff = check.diff?.some(part => part.kind !== "same");
    return <div className="mx-2 mb-2 grid gap-3 rounded-lg border border-separator bg-surface p-3 text-sm">
      {check.expected && this.renderValue(`${ref} เขียนว่า${check.siPage ? ` (หน้า ${check.siPage})` : ""}`, check, "si")}
      {this.renderValue(`BL เขียนว่า${check.blPage ? ` (หน้า ${check.blPage})` : ""}`, check, "bl")}
      {hasDiff && <p className="text-xs text-muted">
        <del className="rounded bg-red-100 px-0.5 text-red-800">ขีดฆ่าแดง</del> = มีใน {ref} แต่ BL ไม่มี ·{" "}
        <ins className="rounded bg-amber-100 px-0.5 text-amber-900">ขีดเส้นใต้เหลือง</ins> = BL มีเพิ่มมา
      </p>}
      {check.note && <p className="text-xs leading-relaxed text-muted">{check.note}</p>}
      {check.manual && <Checkbox isSelected={Boolean(check.reviewed)} onChange={() => this.props.onToggleReviewed(check.id)}>
        ตรวจแล้ว
      </Checkbox>}
      <div className="flex items-center justify-between gap-2">
        <Button size="sm" variant="ghost" isDisabled={index <= 0} onPress={() => this.step(-1)}>
          <ChevronLeft size={16} aria-hidden="true" /> ก่อนหน้า
        </Button>
        <span className="text-xs tabular-nums text-muted">{index + 1} / {total}</span>
        <Button size="sm" variant="ghost" isDisabled={index >= total - 1} onPress={() => this.step(1)}>
          ถัดไป <ChevronRight size={16} aria-hidden="true" />
        </Button>
      </div>
    </div>;
  }

  private renderList() {
    const { result } = this.props;
    const { filter, activeCheckId } = this.state;
    const counts = this.summary.count(result);
    const list = this.visible();
    // Colours follow the result's order, as on the PDFs (SiBlHighlightService.forSide).
    const colorIndex = new Map(result.checks.map((check, index) => [check.id, index]));
    const manual = result.checks.filter(check => check.manual);
    const reviewed = manual.filter(check => check.reviewed).length;
    const count = (option: (typeof FILTERS)[number]) => option.statuses.reduce((sum, status) => sum + counts[status], 0);
    return <aside aria-label="รายการตรวจ"
      className="panel flex min-h-0 flex-col overflow-hidden xl:sticky xl:top-4 xl:max-h-[calc(100vh-2rem)]">
      <div className="border-b border-separator p-2"><div className="grid grid-cols-4 gap-0.5 rounded-lg bg-surface-secondary p-0.5" role="group" aria-label="แสดงเฉพาะ">
        {FILTERS.map(option => <Button key={option.id} size="sm" variant="ghost"
          aria-pressed={filter === option.id}
          className={`h-auto flex-col gap-0 rounded-md px-1 py-1.5 ${filter === option.id
            ? "bg-surface text-foreground shadow-[0_1px_2px_rgb(24_24_27/0.08)] ring-1 ring-separator hover:bg-surface" : "text-muted hover:bg-transparent hover:text-foreground"}`}
          onPress={() => this.setState({ filter: option.id, activeCheckId: null, activeSource: null })}>
          <span className="text-base font-semibold leading-tight tabular-nums">{count(option)}</span>
          <span className="text-[11px] font-medium">{option.label}</span>
        </Button>)}
      </div></div>
      {manual.length > 0 && <p role="status" className={`border-b border-separator px-4 py-2 text-xs font-semibold ${reviewed === manual.length ? "text-green-700" : "text-sky-700"}`}>
        ตรวจด้วยคนแล้ว {reviewed}/{manual.length} หัวข้อ{reviewed === manual.length ? " · ครบแล้ว" : ""}
      </p>}
      <ol className="min-h-0 flex-1 overflow-y-auto py-1">
        {list.length === 0 && <li className="px-4 py-8 text-center text-sm text-muted">
          {filter === "issues" ? "ไม่มีจุดที่ต้องแก้" : "ไม่มีรายการในหมวดนี้"}
        </li>}
        {list.map((check, index) => {
          const selected = check.id === activeCheckId;
          const tone = STATUS_TONE[check.status];
          const done = check.manual && check.reviewed;
          return <li key={check.id} id={`check-${check.id}`} className={selected ? "bg-surface-secondary/70" : ""}>
            <Button variant="ghost" fullWidth aria-expanded={selected} onPress={() => this.select(selected ? null : check.id)}
              className="h-auto items-start justify-start gap-3 whitespace-normal rounded-none px-4 py-2.5 text-left font-normal">
              {/* The check's colour on both PDFs. */}
              <span aria-hidden="true" style={{ backgroundColor: SiBlHighlightService.colorOf(colorIndex.get(check.id) ?? 0) }}
                className="mt-1 size-3.5 shrink-0 rounded-[4px]" />
              <span className="grid min-w-0 flex-1 gap-0.5">
                <span className="flex items-baseline justify-between gap-2">
                  <span className="text-sm font-medium">{check.label}</span>
                  <span className={`flex shrink-0 items-center gap-1 text-xs font-semibold ${done ? "text-green-700" : tone.text}`}>
                    <span aria-hidden="true" className={`grid size-4 place-items-center rounded-full text-[10px] leading-none text-white ${done ? "bg-green-600" : tone.badge}`}>
                      {done ? "✓" : tone.sign}
                    </span>
                    {done ? "ตรวจแล้ว" : STATUS_TEXT[check.status]}
                  </span>
                </span>
                {!selected && <span className="truncate text-xs text-muted">{SiBlWorkspace.gist(check, this.referenceName)}</span>}
              </span>
            </Button>
            {selected && this.renderDetail(check, index, list.length)}
          </li>;
        })}
      </ol>
    </aside>;
  }

  render() {
    const { result, siFile, blFile, context, onDownload } = this.props;
    const { activeCheckId, activeSource, readingOpen } = this.state;
    // The PDFs always show every check, matched ones too, so each SI value can be found on the page;
    // the tabs only narrow the list.
    const checks = result.checks;
    return <section id="compare-results" aria-label="ผลการตรวจ" className="grid gap-4">
      <header className="panel flex flex-wrap items-center gap-3 px-4 py-3">
        <div className="mr-auto min-w-0">
          <h2 className="font-semibold">ผลตรวจ {result.checks.length} หัวข้อ</h2>
          <p className="text-xs text-muted">{context}</p>
        </div>
        <ul className="flex flex-wrap items-center gap-3 text-xs text-muted" aria-label="วิธีอ่านไฮไลต์">
          <li className="flex items-center gap-1.5">
            <span aria-hidden="true" className="flex">
              {[0, 1, 2].map(index => <span key={index} style={{ backgroundColor: SiBlHighlightService.colorOf(index) }} className="size-2.5 rounded-[3px]" />)}
            </span>
            สีเดียวกัน = หัวข้อเดียวกันใน SI และ BL
          </li>
          {(["conflict", "missing", "review"] as SiBlStatus[]).map(status => <li key={status} className="flex items-center gap-1.5">
            <span aria-hidden="true" className={`grid size-4 place-items-center rounded-full text-[10px] leading-none text-white ${STATUS_TONE[status].badge}`}>{STATUS_TONE[status].sign}</span>
            {STATUS_TEXT[status]}
          </li>)}
        </ul>
        <div className="flex gap-2">
          <Button size="sm" variant="ghost" onPress={() => this.setState({ readingOpen: true })}>
            <ScanSearch size={16} aria-hidden="true" /> ระบบอ่านหัวข้ออะไรได้บ้าง
          </Button>
          <Button size="sm" variant="outline" onPress={onDownload}>
            <Download size={16} aria-hidden="true" /> ดาวน์โหลดรายงาน
          </Button>
        </div>
      </header>
      <div className="grid items-start gap-4 xl:grid-cols-[22rem_minmax(0,1fr)]">
        {this.renderList()}
        <div className="grid min-w-0 gap-4 lg:grid-cols-2">
          <PdfFrame file={siFile} title="SI" badge={this.referenceName} highlights={this.highlights.forSide(checks, "SI")}
            activeCheckId={activeCheckId} activeSource={activeSource} onHighlightSelect={this.select} />
          <PdfFrame file={blFile} title="BL" highlights={this.highlights.forSide(checks, "BL")} editable
            activeCheckId={activeCheckId} activeSource={activeSource} onHighlightSelect={this.select} />
        </div>
      </div>
      <SiBlReadingReview result={result} isOpen={readingOpen} onOpenChange={isOpen => this.setState({ readingOpen: isOpen })} />
    </section>;
  }
}
