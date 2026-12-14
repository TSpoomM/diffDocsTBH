"use client";

import { ListBox } from "@heroui/react";
import { Component, type Key, type ReactNode } from "react";
import { Check, ChevronDown, ChevronUp, CircleCheck, CircleHelp, CircleX, Copy, Download, Flag, ListChecks, RotateCcw, ScanSearch, SquareDashedMousePointer, X, TriangleAlert, type LucideIcon } from "lucide-react";
import type { PdfSide } from "@/core/models/compare/pdfViewer.model";
import type { SiBlCheck, SiBlDiffPart, SiBlResult, SiBlStatus } from "@/core/models/compare/siBl.model";
import { PdfFrame } from "@/components/compare/pdfFrame";
import { SiBlReadingReview } from "@/components/compare/siBlReadingReview";
import { SiBlChangeList } from "@/components/compare/siBlChangeList";
import { BlForms } from "@/core/services/compare/blForms";
import { SiBlCorrectionService } from "@/core/services/compare/siBlCorrection.service";
import { Button, Checkbox, ProgressBar, SearchField, SegmentedControl, Separator, Toolbar } from "@/components/ui";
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
  /** The reviewer's answer on a flagged check in the one-by-one review (null takes it back). */
  onDecide: (id: string, verdict: "ok" | "fix" | null, instruction?: string) => void;
  /** Back to choosing files. */
  onRestart: () => void;
  /** The rules of this comparison, changed beside the results (which update as they change). */
  rules?: { panel: ReactNode; count: number };
  /** Opens the carrier-template editor on these two files (admins only: absent for everyone else). */
  onTeachForm?: () => void;
  /** Reports the selected check as read wrongly ("ระบบอ่านผิด"), so a developer can fix the reader. */
  onReportMisread?: (check: SiBlCheck) => void;
  /** Opens the carrier-template editor on this check's region to cover it again ("ระบบดูผิดช่อง"); admins only. */
  onFixBox?: (check: SiBlCheck) => void;
  /** Reports something wrong on the BL that no check flagged ("ระบบไม่ได้แจ้ง"), kept as a sample to catch. */
  onReportMissed?: () => void;
};

type SiBlWorkspaceState = { filter: Filter; query: string; activeCheckId: string | null; activeSource: PdfSide | null; readingOpen: boolean; rulesOpen: boolean; listWidth: number;
  /** The check just copied, for a moment's "คัดลอกแล้ว". */
  copiedId: string | null };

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
/** The list's status icons, one colour per status (the group headings carry the words). */
const STATUS_ICON: Record<SiBlStatus, { icon: LucideIcon; color: string; dot: string }> = {
  conflict: { icon: CircleX, color: "text-red-600", dot: "bg-red-600" },
  missing: { icon: TriangleAlert, color: "text-amber-600", dot: "bg-amber-500" },
  review: { icon: CircleHelp, color: "text-sky-600", dot: "bg-sky-600" },
  matched: { icon: CircleCheck, color: "text-green-600", dot: "bg-green-600" },
};
const normalize = (text: string) => text.toLowerCase().replace(/\s+/g, " ");

/**
 * The results of one comparison, laid out like a document-comparison viewer: a toolbar across the
 * top, the two documents side by side, and the checks as numbered cards on the right, worst first.
 * Picking a card (or a highlight on either PDF) moves both documents to it.
 */
/** The check list column: px, default 21rem; the chosen width is kept in localStorage. */
const LIST_WIDTH = { initial: 336, min: 260, max: 720, step: 24, storageKey: "siBl.listWidth" } as const;

export class SiBlWorkspace extends Component<SiBlWorkspaceProps, SiBlWorkspaceState> {
  private resize: { pointerId: number; startX: number; startWidth: number } | null = null;
  private readonly highlights = new SiBlHighlightService();
  private readonly summary = new SiBlSummaryService();

  constructor(props: SiBlWorkspaceProps) {
    super(props);
    const counts = this.summary.count(props.result);
    const filter: Filter = counts.conflict + counts.missing ? "issues" : counts.review ? "review" : "all";
    this.state = { filter, query: "", activeCheckId: null, activeSource: null, readingOpen: false, rulesOpen: false, listWidth: LIST_WIDTH.initial, copiedId: null };
  }

  componentDidMount() {
    const saved = Number(window.localStorage.getItem(LIST_WIDTH.storageKey));
    if (saved) this.setState({ listWidth: SiBlWorkspace.clampWidth(saved) });
  }

  /** Keeps the list between its minimum and maximum, and never wider than half the window. */
  private static clampWidth(width: number) {
    const max = Math.max(LIST_WIDTH.min, Math.min(LIST_WIDTH.max, window.innerWidth * 0.5));
    return Math.round(Math.max(LIST_WIDTH.min, Math.min(max, width)));
  }

  private setListWidth(width: number, save: boolean) {
    const listWidth = SiBlWorkspace.clampWidth(width);
    this.setState({ listWidth });
    if (save) window.localStorage.setItem(LIST_WIDTH.storageKey, String(listWidth));
  }

  private startResize = (event: React.PointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    this.resize = { pointerId: event.pointerId, startX: event.clientX, startWidth: this.state.listWidth };
  };

  private moveResize = (event: React.PointerEvent<HTMLDivElement>) => {
    const resize = this.resize;
    if (!resize || resize.pointerId !== event.pointerId) return;
    this.setListWidth(resize.startWidth + event.clientX - resize.startX, false);
  };

  private endResize = () => {
    if (!this.resize) return;
    this.resize = null;
    window.localStorage.setItem(LIST_WIDTH.storageKey, String(this.state.listWidth));
  };

  private resizeKey = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const width = this.state.listWidth;
    const next = event.key === "ArrowLeft" ? width - LIST_WIDTH.step : event.key === "ArrowRight" ? width + LIST_WIDTH.step
      : event.key === "Home" ? LIST_WIDTH.min : event.key === "End" ? LIST_WIDTH.max : null;
    if (next === null) return;
    event.preventDefault();
    this.setListWidth(next, true);
  };

  componentDidUpdate(_: SiBlWorkspaceProps, previous: SiBlWorkspaceState) {
    const id = this.state.activeCheckId;
    if (id && id !== previous.activeCheckId) {
      document.getElementById(`check-${id}`)?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    }
  }

  private visible(filter = this.state.filter, query = this.state.query): SiBlCheck[] {
    const statuses = FILTERS.find(option => option.id === filter)!.statuses;
    const words = normalize(query).trim().split(" ").filter(Boolean);
    return this.props.result.checks.filter(check => statuses.includes(check.status))
      .filter(check => {
        if (!words.length) return true;
        const text = normalize([check.label, check.expected, check.actual, check.note].filter(Boolean).join(" "));
        return words.every(word => text.includes(word));
      })
      .sort((a, b) => ORDER[a.status] - ORDER[b.status]);
  }

  /** From the list: both documents move. From a PDF: the other one moves, and the list shows the check. */
  private select = (checkId: string | null, source: PdfSide | null = null) => {
    this.setState(state => {
      if (checkId === null || (state.activeCheckId === checkId && state.activeSource === source)) {
        return { ...state, activeCheckId: null, activeSource: null };
      }
      // A check picked on a PDF that the tab or the search hides: show everything so it can be seen.
      const shown = this.visible(state.filter, state.query).some(check => check.id === checkId);
      return { ...state, activeCheckId: checkId, activeSource: source, filter: shown ? state.filter : "all", query: shown ? state.query : "" };
    });
  };

  private step(direction: -1 | 1) {
    const list = this.visible();
    const index = list.findIndex(check => check.id === this.state.activeCheckId);
    const next = index < 0 ? list[direction > 0 ? 0 : list.length - 1] : list[index + direction];
    if (next) this.select(next.id);
  }

  private get referenceName() {
    return this.props.result.referenceKind === "BL" ? "BL ต้นฉบับ" : "SI";
  }

  /**
   * The open card's heading and values can be selected and copied: the list item would otherwise take the
   * press (and prevent text selection) to select the card, which is already selected.
   */
  private static readonly SELECTABLE = {
    onPointerDown: (event: { stopPropagation: () => void }) => event.stopPropagation(),
    onMouseDown: (event: { stopPropagation: () => void }) => event.stopPropagation(),
    onClick: (event: { stopPropagation: () => void }) => event.stopPropagation(),
  };

  private copyTimer: ReturnType<typeof setTimeout> | null = null;

  /** The check as text: its heading, what each side says and the note, ready to paste in a message. */
  private copy = async (check: SiBlCheck) => {
    const ref = check.expectedFrom ? "ควรมี" : this.referenceName;
    const lines = [check.label, STATUS_TEXT[check.status],
      ...(check.expected ? [`${ref}: ${check.expected}`] : []), `BL: ${check.actual || "-"}`, ...(check.note ? [check.note] : [])];
    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      this.setState({ copiedId: check.id });
      if (this.copyTimer) clearTimeout(this.copyTimer);
      this.copyTimer = setTimeout(() => this.setState({ copiedId: null }), 1500);
    } catch {
      // No clipboard (an insecure page): the text can still be selected on the card.
    }
  };

  componentWillUnmount() {
    if (this.copyTimer) clearTimeout(this.copyTimer);
  }

  /** One side's value, with the words only that side has marked. */
  private renderValue(check: SiBlCheck, side: "si" | "bl") {
    const own: SiBlDiffPart["kind"] = side === "si" ? "missing" : "extra";
    const parts = check.diff?.filter(part => part.kind === "same" || part.kind === own);
    const text = side === "si" ? check.expected : check.actual;
    if (parts?.length) {
      return parts.map((part, index) => <span key={index}>
        {index > 0 && " "}
        {part.kind === "same" ? part.text : side === "si" ?
          <del className="rounded-sm bg-red-200/70 px-0.5 text-red-900 decoration-red-500">{part.text}</del> :
          <ins className="rounded-sm bg-sky-200/70 px-0.5 text-sky-950 no-underline">{part.text}</ins>}
      </span>);
    }
    return text || <span className="italic text-muted">{side === "bl" && check.status === "missing" ? "ไม่พบใน BL" : "—"}</span>;
  }

  /** One card: its number and status, then what each side says (red: the SI / the rule, blue: the BL). */
  private renderCard(check: SiBlCheck, number: number, color: number, selected: boolean) {
    const ref = this.referenceName;
    const done = check.manual && check.reviewed;
    const tone = STATUS_ICON[check.status];
    const Icon = done ? CircleCheck : tone.icon;
    const differs = check.status === "conflict" || check.status === "missing";
    const sides: { side: "si" | "bl"; tag: string; page: number | null; tint: string }[] = [
      ...(check.expected ? [{ side: "si" as const, tag: check.expectedFrom ? "ควรมี" : ref, page: check.expectedFrom ? null : check.siPage,
        tint: differs ? "bg-red-50 ring-red-200/80 dark:bg-red-950/40 dark:ring-red-900" : "bg-surface-secondary ring-separator" }] : []),
      { side: "bl", tag: "BL", page: check.blPage,
        tint: differs ? "bg-sky-50 ring-sky-200/80 dark:bg-sky-950/40 dark:ring-sky-900" : "bg-surface-secondary ring-separator" },
    ];
    return <ListBox.Item key={check.id} id={check.id} textValue={`${number}. ${check.label} ${STATUS_TEXT[check.status]}`}
      className={`check-card ${selected ? "check-card--selected" : ""}`}>
      <div id={`check-${check.id}`} className="grid w-full min-w-0 gap-2">
        <div className="flex items-center gap-2">
          <span className={`text-xs font-semibold uppercase tracking-wide ${done ? "text-green-700" : tone.color}`}>
            {number}. {done ? "ตรวจแล้ว" : STATUS_TEXT[check.status]}
          </span>
          {check.verdict && <span className={`ml-auto rounded-full px-1.5 text-[10px] font-semibold leading-4 ${check.verdict === "ok"
            ? "bg-green-100 text-green-800" : "bg-red-100 text-red-800"}`}>{check.verdict === "ok" ? "✓ ถูกต้อง" : "✕ ต้องแก้"}</span>}
          <Icon size={14} aria-hidden="true" className={`${check.verdict ? "" : "ml-auto"} shrink-0 ${done ? "text-green-600" : tone.color}`} />
        </div>
        <p className="flex items-center gap-2 text-sm font-medium text-foreground">
          {/* The check's colour on both PDFs. */}
          <span aria-hidden="true" style={{ backgroundColor: SiBlHighlightService.colorOf(color) }} className="size-2 shrink-0 rounded-full" />
          <span className={`min-w-0 ${selected ? "cursor-text select-text" : ""}`} {...(selected ? SiBlWorkspace.SELECTABLE : {})}>{check.label}</span>
        </p>
        {sides.map(({ side, tag, page, tint }) => <div key={side} className={`grid gap-0.5 rounded-md px-2.5 py-1.5 ring-1 ${tint}`}>
          <span className="text-[10px] font-semibold uppercase tracking-wide text-muted">{tag}{page ? ` · หน้า ${page}` : ""}</span>
          <span className={`break-words text-[0.8125rem] leading-5 text-foreground ${selected ? "cursor-text select-text" : "line-clamp-3"}`}
            {...(selected ? SiBlWorkspace.SELECTABLE : {})}>{this.renderValue(check, side)}</span>
        </div>)}
        {selected && check.changes?.length ? <SiBlChangeList changes={check.changes} referenceName={ref} /> : null}
        {selected && check.expectedFrom && <p className="text-xs text-muted">“ควรมี” มาจาก{check.expectedFrom} ไม่ได้อยู่ใน {ref} ตามนี้</p>}
        {selected && check.note && <p className="cursor-text select-text text-xs leading-relaxed text-muted" {...SiBlWorkspace.SELECTABLE}>{check.note}</p>}
      </div>
    </ListBox.Item>;
  }

  private renderSidebar() {
    const { result, onToggleReviewed, onReportMisread, onFixBox } = this.props;
    const { filter, query, activeCheckId } = this.state;
    const counts = this.summary.count(result);
    const list = this.visible();
    // Colours follow the result's order, as on the PDFs (SiBlHighlightService.forSide).
    const colorIndex = new Map(result.checks.map((check, index) => [check.id, index]));
    const manual = result.checks.filter(check => check.manual);
    const reviewed = manual.filter(check => check.reviewed).length;
    const count = (option: (typeof FILTERS)[number]) => option.statuses.reduce((sum, status) => sum + counts[status], 0);
    const index = list.findIndex(check => check.id === activeCheckId);
    const active = index >= 0 ? list[index] : null;
    const selectionChange = (keys: "all" | Set<Key>) => {
      const [first] = keys === "all" ? [] : keys;
      this.select(first === undefined ? null : String(first));
    };
    return <aside aria-label="รายการตรวจ" className="relative flex min-h-0 flex-col border-b border-separator bg-surface xl:border-b-0 xl:border-r">
      <div role="separator" aria-orientation="vertical" aria-label="ปรับความกว้างรายการตรวจ (ลากหรือกดลูกศรซ้าย/ขวา)"
        aria-valuemin={LIST_WIDTH.min} aria-valuemax={LIST_WIDTH.max} aria-valuenow={this.state.listWidth} tabIndex={0}
        title="ลากเพื่อปรับความกว้าง · ดับเบิลคลิกเพื่อคืนค่าเดิม"
        onPointerDown={this.startResize} onPointerMove={this.moveResize} onPointerUp={this.endResize} onPointerCancel={this.endResize}
        onKeyDown={this.resizeKey} onDoubleClick={() => this.setListWidth(LIST_WIDTH.initial, true)}
        className="group absolute inset-y-0 -right-1.5 z-30 hidden w-3 cursor-col-resize touch-none outline-none xl:block">
        <span aria-hidden="true" className="absolute inset-y-0 left-1/2 w-0.5 -translate-x-1/2 bg-transparent transition-colors group-hover:bg-accent group-focus-visible:bg-accent group-active:bg-accent" />
        <span aria-hidden="true" className="absolute left-1/2 top-1/2 h-8 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full border border-separator bg-surface shadow-sm group-hover:border-accent group-active:border-accent" />
      </div>
      <div className="grid gap-2 border-b border-separator px-3 pb-3 pt-2.5">
        <h2 className="flex items-baseline justify-between gap-2 text-sm font-semibold">
          <span>รายการตรวจ <span className="text-xs font-normal text-muted">{result.checks.length} หัวข้อ</span></span>
        </h2>
        <SegmentedControl aria-label="แสดงเฉพาะ" value={filter}
          onChange={id => this.setState({ filter: id, activeCheckId: null, activeSource: null })}
          options={FILTERS.map(option => {
            const n = count(option);
            const tone = option.id === "all" || n === 0 ? "text-foreground" : STATUS_ICON[option.statuses[0]].color;
            return { id: option.id, textValue: `${option.label} ${n}`, label: <span className="grid w-full justify-items-center gap-1">
              <span className={`text-lg font-semibold leading-none tabular-nums ${filter === option.id ? tone : ""}`}>{n}</span>
              <span className="flex max-w-full items-center gap-1 truncate text-[11px] font-medium leading-none">
                {option.id !== "all" && <span aria-hidden="true" className={`size-1.5 shrink-0 rounded-full ${STATUS_ICON[option.statuses[0]].dot}`} />}
                {option.label}
              </span>
            </span> };
          })} />
        <SearchField label="ค้นหาหัวข้อหรือข้อความ" placeholder="ค้นหาหัวข้อหรือข้อความ…" value={query}
          onChange={value => this.setState({ query: value, activeCheckId: null, activeSource: null })} />
        {manual.length > 0 && <ProgressBar label="ตรวจด้วยคนแล้ว" value={reviewed} maxValue={manual.length}
          valueLabel={`${reviewed}/${manual.length}${reviewed === manual.length ? " · ครบแล้ว" : ""}`}
          color={reviewed === manual.length ? "success" : "accent"} />}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto bg-surface-secondary/60 p-2.5">
        {list.length === 0 ? <p className="px-4 py-10 text-center text-sm text-muted">
          {query ? <>ไม่พบ “{query}” ในหมวดนี้</> : filter === "issues" ? "ไม่มีจุดที่ต้องแก้" : "ไม่มีรายการในหมวดนี้"}
        </p> : <ListBox aria-label="หัวข้อที่ตรวจ" className="check-cards grid gap-2" selectionMode="single" selectionBehavior="replace"
          selectedKeys={new Set(activeCheckId ? [activeCheckId] : [])} onSelectionChange={selectionChange}>
          {list.map((check, position) => this.renderCard(check, position + 1, colorIndex.get(check.id) ?? 0, check.id === activeCheckId))}
        </ListBox>}
      </div>
      <div className="grid gap-2 border-t border-separator px-3 py-2">
        {active && SiBlCorrectionService.toDecide([active]).length > 0 && <div className="grid grid-cols-2 gap-2" role="group"
          aria-label={`ผลของหัวข้อ ${index + 1}`}>
          <Button size="sm" variant={active.verdict === "ok" ? "primary" : "outline"} aria-pressed={active.verdict === "ok"}
            className={active.verdict === "ok" ? "bg-green-600 text-white" : ""}
            onPress={() => this.props.onDecide(active.id, active.verdict === "ok" ? null : "ok")}><Check size={15} aria-hidden="true" />ถูกต้อง</Button>
          <Button size="sm" variant={active.verdict === "fix" ? "danger" : "outline"} aria-pressed={active.verdict === "fix"}
            onPress={() => this.props.onDecide(active.id, active.verdict === "fix" ? null : "fix")}><X size={15} aria-hidden="true" />ต้องแก้</Button>
        </div>}
        {active && <div className="flex flex-wrap items-center justify-between gap-2">
          {active.manual ? <Checkbox isSelected={Boolean(active.reviewed)} onChange={() => onToggleReviewed(active.id)}>
            หัวข้อ {index + 1} ตรวจแล้ว
          </Checkbox> : <span />}
          <span className="flex gap-1">
            <Button size="sm" variant="ghost" className="text-muted" onPress={() => void this.copy(active)}
              aria-label={`คัดลอกหัวข้อ ${index + 1}: ${active.label}`}>
              {this.state.copiedId === active.id ? <><Check size={14} aria-hidden="true" />คัดลอกแล้ว</> :
                <><Copy size={14} aria-hidden="true" />คัดลอก</>}
            </Button>
            {onFixBox && SiBlWorkspace.fixable(active.id) && <Button size="sm" variant="ghost" className="text-muted" onPress={() => onFixBox(active)}>
              <SquareDashedMousePointer size={14} aria-hidden="true" />ระบบดูผิดช่อง
            </Button>}
            {onReportMisread && <Button size="sm" variant="ghost" className="text-muted" onPress={() => onReportMisread(active)}>
              <Flag size={14} aria-hidden="true" />ระบบอ่านผิด
            </Button>}
          </span>
        </div>}
        <div className="flex items-center gap-1">
          <span className="mr-auto text-sm text-muted tabular-nums" aria-live="polite">
            {active ? `หัวข้อ ${index + 1} จาก ${list.length}` : `${list.length} หัวข้อ`}
          </span>
          <Button size="sm" variant="ghost" isIconOnly aria-label="หัวข้อก่อนหน้า" isDisabled={!list.length || index === 0}
            onPress={() => this.step(-1)}><ChevronUp size={17} aria-hidden="true" /></Button>
          <Button size="sm" variant="ghost" isIconOnly aria-label="หัวข้อถัดไป" isDisabled={!list.length || index === list.length - 1}
            onPress={() => this.step(1)}><ChevronDown size={17} aria-hidden="true" /></Button>
        </div>
      </div>
    </aside>;
  }

  /** True for a check tied to a place on the BL: a template region, or a field the reader looks for in a box. */
  private static fixable(checkId: string): boolean {
    return checkId.startsWith("tpl:") || BlForms.teachable(checkId);
  }

  /** A toolbar button: a small icon beside a short label. */
  private static action(icon: ReactNode, label: string, onPress: () => void, isDisabled = false) {
    return <Button size="sm" variant="ghost" onPress={onPress} isDisabled={isDisabled}
      className="h-8 gap-1.5 rounded-lg px-2 text-xs font-medium text-muted hover:text-foreground">
      {icon}{label}
    </Button>;
  }

  render() {
    const { result, siFile, blFile, context, onDownload, onRestart, rules, onTeachForm } = this.props;
    const { activeCheckId, activeSource, readingOpen } = this.state;
    const rulesOpen = Boolean(rules && this.state.rulesOpen);
    // The PDFs outline only the checks in the chosen tab (search does not hide outlines).
    // Highlights are built from every check so each one keeps its color across tabs.
    const checks = result.checks;
    const statuses = FILTERS.find(option => option.id === this.state.filter)!.statuses;
    const inTab = new Set(checks.filter(check => statuses.includes(check.status)).map(check => check.id));
    const highlightsFor = (side: PdfSide) => this.highlights.forSide(checks, side).filter(h => inTab.has(h.checkId));
    const list = this.visible();
    const index = list.findIndex(check => check.id === activeCheckId);
    const action = SiBlWorkspace.action;
    return <section id="compare-results" aria-label="ผลการตรวจ"
      className="flex min-w-0 flex-col overflow-x-hidden bg-surface xl:h-[calc(100dvh-3.5rem)]">
      {/* One row: what is compared and how to read the marks on the left, the actions on the right. */}
      <header className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-separator px-3 py-2">
        <div className="grid min-w-0 flex-1 gap-1">
          <p className="truncate text-sm font-medium text-foreground">{context}</p>
          <ul className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted" aria-label="วิธีอ่านไฮไลต์">
            <li className="flex items-center gap-1.5">
              <span aria-hidden="true" className="flex">
                {[0, 1, 2].map(i => <span key={i} style={{ backgroundColor: SiBlHighlightService.colorOf(i) }} className="size-2 rounded-[2px]" />)}
              </span>
              สีเดียวกัน = หัวข้อเดียวกัน
            </li>
            {(["conflict", "missing", "review"] as SiBlStatus[]).map(status => <li key={status} className="flex items-center gap-1">
              <span aria-hidden="true" className={`grid size-3.5 place-items-center rounded-full text-[9px] leading-none text-white ${STATUS_TONE[status].badge}`}>{STATUS_TONE[status].sign}</span>
              {STATUS_TEXT[status]}
            </li>)}
          </ul>
        </div>
        <Toolbar aria-label="เครื่องมือผลตรวจ" className="flex flex-wrap items-center gap-0.5">
          {action(<RotateCcw size={15} aria-hidden="true" />, "ตรวจใหม่", onRestart)}
          {action(<Download size={15} aria-hidden="true" />, "ดาวน์โหลดรายงาน", onDownload)}
          {action(<ScanSearch size={15} aria-hidden="true" />, "ระบบอ่านอะไรได้", () => this.setState({ readingOpen: true }))}
          {this.props.onReportMissed && action(<Flag size={15} aria-hidden="true" />, "ระบบไม่ได้แจ้ง", this.props.onReportMissed)}
          {onTeachForm && action(<SquareDashedMousePointer size={15} aria-hidden="true" />,
            result.blForm?.template ? "แก้แม่แบบสายเรือ" : "สอนแม่แบบสายเรือ", onTeachForm)}
          {rules && <Button size="sm" variant="ghost" aria-pressed={rulesOpen} onPress={() => this.setState({ rulesOpen: !rulesOpen })}
            className={`h-8 gap-1.5 rounded-lg px-2 text-xs font-medium hover:text-foreground ${rulesOpen ? "bg-accent-soft text-accent" : "text-muted"}`}>
            <ListChecks size={15} aria-hidden="true" />กฎการตรวจ
            <span className="rounded-full bg-accent px-1.5 text-[10px] leading-4 text-white">{rules.count}</span>
          </Button>}
          <Separator orientation="vertical" className="mx-1 h-5" />
          <Button size="sm" variant="ghost" isIconOnly aria-label="หัวข้อก่อนหน้า" className="size-8 min-w-0 text-muted"
            isDisabled={!list.length || index === 0} onPress={() => this.step(-1)}><ChevronUp size={17} aria-hidden="true" /></Button>
          <Button size="sm" variant="ghost" isIconOnly aria-label="หัวข้อถัดไป" className="size-8 min-w-0 text-muted"
            isDisabled={!list.length || index === list.length - 1} onPress={() => this.step(1)}><ChevronDown size={17} aria-hidden="true" /></Button>
        </Toolbar>
      </header>
      {result.blForm?.template && <div role="status"
        className="flex flex-wrap items-center gap-x-2 gap-y-1 border-b border-sky-200 bg-sky-50 px-3 py-1.5 text-xs text-sky-900 dark:border-sky-900 dark:bg-sky-950/50 dark:text-sky-200">
        <SquareDashedMousePointer size={14} aria-hidden="true" className="shrink-0 text-sky-600" />
        <span><b className="font-semibold">แม่แบบ {result.blForm.name}</b> · ตรวจ {result.blForm.template.regions} กรอบที่สอนไว้ และกฎทั้งใบ (คำสะกด อีเมล เบอร์โทร ฯลฯ) · ช่องอื่นไม่ได้ตรวจ</span>
        {result.blForm.template.siDiffers && <span className="flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 font-medium text-amber-900">
          <TriangleAlert size={12} aria-hidden="true" />SI ใบนี้หน้าตาไม่เหมือน SI ตัวอย่าง ข้อที่ไม่ผ่านจะให้คนดูแทน</span>}
      </div>}
      {result.blForm && !result.blForm.known && !result.blForm.template && <div role="status"
        className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 border-b border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-900">
        <TriangleAlert size={16} aria-hidden="true" className="shrink-0 text-amber-600" />
        {result.blForm.name ? <span>
          ระบบรู้ตำแหน่งช่องของฟอร์ม {result.blForm.name} แต่ BL นี้เป็นไฟล์สแกน ตัวอ่าน (OCR) อาจอ่านผิด ค่าที่ดูผิดปกติจะอยู่ในแท็บ “ให้คนตรวจ”
        </span> : <>
          <span>ระบบยังไม่รู้จักฟอร์ม BL ของสายเรือนี้ อาจอ่านค่าผิดช่อง ค่าที่ดูผิดปกติจะอยู่ในแท็บ “ให้คนตรวจ”</span>
          {onTeachForm && <Button size="sm" variant="secondary" onPress={onTeachForm}>สอนแม่แบบสายเรือนี้</Button>}
        </>}
      </div>}
      <div className={`grid min-h-0 flex-1 ${rulesOpen ? "xl:grid-cols-[var(--list-width)_minmax(0,1fr)_minmax(0,1fr)_22rem]" : "xl:grid-cols-[var(--list-width)_minmax(0,1fr)_minmax(0,1fr)]"}`}
        style={{ "--list-width": `${this.state.listWidth}px` } as React.CSSProperties}>
        {this.renderSidebar()}
        <PdfFrame file={siFile} title="SI" badge={this.referenceName} highlights={highlightsFor("SI")}
          activeCheckId={activeCheckId} activeSource={activeSource} onHighlightSelect={this.select} />
        <PdfFrame file={blFile} title="BL" highlights={highlightsFor("BL")} editable
          activeCheckId={activeCheckId} activeSource={activeSource} onHighlightSelect={this.select} />
        {rulesOpen && rules && <aside aria-labelledby="rules-panel-title"
          className="flex min-h-0 flex-col border-t border-separator bg-surface xl:border-l xl:border-t-0">
          <div className="flex items-center justify-between gap-2 border-b border-separator px-4 py-2.5">
            <h2 id="rules-panel-title" className="text-sm font-semibold">กฎการตรวจ</h2>
            <Button size="sm" variant="ghost" isIconOnly aria-label="ปิดแผงกฎการตรวจ"
              onPress={() => this.setState({ rulesOpen: false })}><X size={16} aria-hidden="true" /></Button>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">{rules.panel}</div>
        </aside>}
      </div>
      <SiBlReadingReview result={result} isOpen={readingOpen} onOpenChange={isOpen => this.setState({ readingOpen: isOpen })} />
    </section>;
  }
}
