"use client";

import type { PDFDocumentProxy, PDFPageProxy } from "pdfjs-dist";
import type { BlTextNote } from "@/core/models/compare/blTextNote.model";
import type { PdfFrameProps, PdfFrameState, PdfHighlight, PdfNoteDrag } from "@/core/models/compare/pdfViewer.model";
import type { SiBlStatus } from "@/core/models/compare/siBl.model";
import { BlTextOverlayService } from "@/core/services/compare/blTextOverlay.service";
import { PdfDocument } from "@/core/services/compare/pdfDocument";
import { Component, createRef } from "react";
import { ChevronLeft, ChevronRight, Download, FileText, Maximize2, Minus, Plus, Type } from "lucide-react";
import { Alert, Button, Chip, Select, Separator, Spinner, Toast, ToggleButton, Toolbar, Tooltip } from "@/components/ui";

export class PdfFrame extends Component<PdfFrameProps, PdfFrameState> {
  private static readonly ZOOM_LEVELS = [50, 75, 100, 125, 150, 200, 250, 300];
  /**
   * Colour says which check a mark belongs to; the result is a badge on the value: ✕ wrong,
   * ! missing from the BL, ? for a person to look at. Matched values carry no badge. The
   * differing words of the selected check get the badge's colour as a marker.
   */
  private static readonly BADGES: Record<Exclude<SiBlStatus, "matched">, { sign: string; badge: string; mark: string; text: string }> = {
    conflict: { sign: "✕", badge: "bg-red-600", mark: "bg-red-400/50", text: "ไม่ตรงกัน" },
    missing: { sign: "!", badge: "bg-amber-500", mark: "bg-amber-300/60", text: "ไม่พบใน BL" },
    review: { sign: "?", badge: "bg-sky-600", mark: "bg-sky-300/50", text: "ให้คนตรวจ" },
  };

  /** `#2563eb` at `alpha`, for fills drawn over the page. */
  private static tint(color: string, alpha: number): string {
    const value = Number.parseInt(color.slice(1), 16);
    return `rgba(${(value >> 16) & 255}, ${(value >> 8) & 255}, ${value & 255}, ${alpha})`;
  }
  /** Every page is drawn, one under another, and read by scrolling; these are each page's canvas and frame. */
  private canvases: (HTMLCanvasElement | null)[] = [];
  private pageBoxes: (HTMLDivElement | null)[] = [];
  private readonly pageAreaRef = createRef<HTMLDivElement>();
  private readonly editorRef = createRef<HTMLTextAreaElement>();
  private drag: PdfNoteDrag | null = null;
  private loadingTask: ReturnType<typeof import("pdfjs-dist").getDocument> | null = null;
  private document: PDFDocumentProxy | null = null;
  private renderTask: ReturnType<PDFPageProxy["render"]> | null = null;
  private scrollFrame = 0;
  private resizeObserver: ResizeObserver | null = null;
  private areaWidth = 0;
  private resizeFrame = 0;
  private openId = 0;
  private renderId = 0;
  private mounted = false;

  state: PdfFrameState = {
    page: 1, totalPages: 0, zoomPercent: 100, loading: true, error: "", notes: [], adding: false,
    editingId: null, pageScales: [], exporting: false,
  };

  componentDidMount() {
    this.mounted = true;
    // Only a change of width redraws (the page is fitted to the width), once per frame: a panel opening
    // beside the PDFs must not redraw it over and over.
    this.resizeObserver = new ResizeObserver(entries => {
      const width = Math.round(entries[entries.length - 1].contentRect.width);
      if (width === this.areaWidth) return;
      this.areaWidth = width;
      if (this.resizeFrame) cancelAnimationFrame(this.resizeFrame);
      this.resizeFrame = requestAnimationFrame(() => { this.resizeFrame = 0; void this.renderPages(); });
    });
    if (this.pageAreaRef.current) this.resizeObserver.observe(this.pageAreaRef.current);
    void this.open();
  }

  componentDidUpdate(previous: PdfFrameProps) {
    if (previous.file !== this.props.file) void this.open();
    if ((previous.activeCheckId !== this.props.activeCheckId || previous.activeSource !== this.props.activeSource)
      && this.props.activeCheckId && this.props.activeSource !== this.props.title) {
      this.focusCounterpart(this.props.activeCheckId);
    }
  }

  componentWillUnmount() {
    this.mounted = false;
    this.openId++;
    this.renderId++;
    this.resizeObserver?.disconnect();
    if (this.resizeFrame) cancelAnimationFrame(this.resizeFrame);
    if (this.scrollFrame) cancelAnimationFrame(this.scrollFrame);
    this.renderTask?.cancel();
    void this.loadingTask?.destroy();
  }

  private async open() {
    const id = ++this.openId;
    const file = this.props.file;
    this.renderId++;
    this.renderTask?.cancel();
    this.renderTask = null;
    const previousTask = this.loadingTask;
    this.loadingTask = null;
    this.document = null;
    void previousTask?.destroy();
    this.setState({ page: 1, totalPages: 0, zoomPercent: 100, loading: true, error: "",
      notes: [], adding: false, editingId: null, pageScales: [] });

    try {
      const data = await file.arrayBuffer();
      if (!this.mounted || id !== this.openId) return;
      const task = await PdfDocument.open(data);
      this.loadingTask = task;
      const document = await task.promise;
      if (!this.mounted || id !== this.openId) return;
      this.document = document;
      this.setState({ totalPages: document.numPages }, () => { void this.renderPages(); });
    } catch (cause) {
      if (this.mounted && id === this.openId) {
        this.setState({ loading: false, error: "เปิด PDF ไม่ได้ (ดูสาเหตุในแจ้งเตือน)" });
        Toast.error(cause, `เปิดไฟล์ ${this.props.badge ?? this.props.title} ไม่สำเร็จ`);
      }
    }
  }

  /** Draws every page at the current width and zoom, top to bottom; the first page shows as soon as it is done. */
  private async renderPages() {
    const document = this.document;
    const area = this.pageAreaRef.current;
    if (!document || !area) return;

    const id = ++this.renderId;
    const previousTask = this.renderTask;
    previousTask?.cancel();
    this.renderTask = null;
    let current = 0;
    try {
      await previousTask?.promise.catch(() => undefined);
      const padding = parseFloat(getComputedStyle(area).paddingLeft) + parseFloat(getComputedStyle(area).paddingRight);
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      const scales: number[] = [];
      for (let number = 1; number <= document.numPages; number++) {
        current = number;
        if (!this.mounted || id !== this.renderId) return;
        const page = await document.getPage(number);
        const canvas = this.canvases[number - 1];
        if (!this.mounted || id !== this.renderId || !canvas) return;
        const base = page.getViewport({ scale: 1 });
        const displayWidth = Math.max(1, area.clientWidth - padding) * this.state.zoomPercent / 100;
        const viewport = page.getViewport({ scale: displayWidth / base.width * ratio });
        // Drawn off screen and copied over when done: resizing a canvas clears it, which showed as a blank flash.
        const buffer = window.document.createElement("canvas");
        buffer.width = Math.ceil(viewport.width);
        buffer.height = Math.ceil(viewport.height);
        const task = page.render({ canvas: buffer, viewport });
        this.renderTask = task;
        await task.promise;
        if (!this.mounted || id !== this.renderId) return;
        canvas.width = buffer.width;
        canvas.height = buffer.height;
        canvas.style.width = `${displayWidth}px`;
        canvas.style.height = `${Math.ceil(viewport.height / ratio)}px`;
        canvas.getContext("2d")?.drawImage(buffer, 0, 0);
        scales[number - 1] = displayWidth / base.width;
        // Each page's marks show once it is drawn; the selected check is scrolled to once its page is.
        this.setState({ loading: false, pageScales: [...scales] }, () => this.scrollToActiveHighlight(number));
      }
    } catch (cause) {
      if (this.mounted && id === this.renderId && !(cause instanceof Error && cause.name === "RenderingCancelledException")) {
        this.setState({ loading: false, error: "แสดงหน้านี้ไม่ได้ (ดูสาเหตุในแจ้งเตือน)" });
        Toast.error(cause, `แสดง ${this.props.badge ?? this.props.title} หน้า ${current} ไม่สำเร็จ`);
      }
    }
  }

  /** The page in view: the last one whose top has scrolled past the upper third of the pane. */
  private onScroll = () => {
    if (this.scrollFrame) return;
    this.scrollFrame = requestAnimationFrame(() => {
      this.scrollFrame = 0;
      const area = this.pageAreaRef.current;
      if (!area) return;
      const line = area.scrollTop + area.clientHeight / 3;
      let page = 1;
      this.pageBoxes.forEach((box, index) => { if (box && box.offsetTop <= line) page = index + 1; });
      if (page !== this.state.page) this.setState({ page });
    });
  };

  /** The arrows jump to the page before or after the one in view. */
  private turnPage = (direction: -1 | 1) => {
    const page = Math.max(1, Math.min(this.state.totalPages, this.state.page + direction));
    const area = this.pageAreaRef.current;
    const box = this.pageBoxes[page - 1];
    if (page === this.state.page || !area || !box) return;
    area.scrollTo({ top: box.offsetTop - 8, behavior: "smooth" });
    this.setState({ page });
  };

  private setZoom = (zoomPercent: number) => {
    if (zoomPercent === this.state.zoomPercent) return;
    this.setState({ zoomPercent, loading: true, error: "" }, () => { void this.renderPages(); });
  };

  private stepZoom = (direction: -1 | 1) => {
    const levels = PdfFrame.ZOOM_LEVELS;
    const index = levels.indexOf(this.state.zoomPercent);
    const next = Math.max(0, Math.min(levels.length - 1, index + direction));
    this.setZoom(levels[next]);
  };

  private focusCounterpart(checkId: string) {
    if (this.props.highlights.some(item => item.checkId === checkId) && this.document) this.scrollToActiveHighlight();
  }

  /** `drawnPage`: called as one page is drawn, which moves to the check only when it is on that page. */
  private scrollToActiveHighlight(drawnPage?: number) {
    const { activeCheckId, activeSource, title, highlights } = this.props;
    // A pick from the check list (no source) moves both documents; a click on one PDF moves the other.
    if (!activeCheckId || activeSource === title) return;
    const highlight = highlights.find(item => item.checkId === activeCheckId);
    const area = this.pageAreaRef.current;
    const canvas = highlight ? this.canvases[highlight.page - 1] : null;
    const box = highlight ? this.pageBoxes[highlight.page - 1] : null;
    if (!highlight || !area || !canvas || !box || (drawnPage !== undefined && highlight.page !== drawnPage)) return;
    const targetY = box.offsetTop + (highlight.rect.y + highlight.rect.height / 2) * canvas.clientHeight;
    const targetX = box.offsetLeft + (highlight.rect.x + highlight.rect.width / 2) * canvas.clientWidth;
    area.scrollTo({
      top: Math.max(0, targetY - area.clientHeight / 2),
      left: Math.max(0, targetX - area.clientWidth / 2),
      behavior: "smooth",
    });
  }

  private addNote = (event: React.MouseEvent<HTMLDivElement>, page: number) => {
    if (!this.state.adding || this.state.loading) return;
    const bounds = this.canvases[page - 1]?.getBoundingClientRect();
    if (!bounds) return;
    const scale = this.state.pageScales[page - 1] ?? 1;
    const note: BlTextNote = {
      id: crypto.randomUUID(), page, text: "",
      x: Math.max(0, Math.min(1 - Math.min(210 * scale, bounds.width) / bounds.width,
        (event.clientX - bounds.left) / bounds.width)),
      y: Math.max(0, Math.min(1 - Math.min(16 * scale, bounds.height) / bounds.height,
        (event.clientY - bounds.top) / bounds.height)),
    };
    this.setState(state => ({ notes: [...state.notes, note], editingId: note.id, adding: false }),
      () => this.editorRef.current?.focus());
  };

  private changeNote = (id: string, text: string) => {
    this.setState(state => ({ notes: state.notes.map(note => note.id === id ? { ...note, text } : note) }));
  };

  private finishEditing = () => {
    this.setState(state => ({ editingId: null, notes: state.notes.filter(note => note.text.trim()) }));
  };

  private startDrag = (event: React.PointerEvent<HTMLButtonElement>, note: BlTextNote) => {
    if (this.state.editingId) return;
    this.drag = { id: note.id, pointerId: event.pointerId, startX: event.clientX, startY: event.clientY,
      x: note.x, y: note.y, moved: false };
    event.currentTarget.setPointerCapture(event.pointerId);
    event.preventDefault();
  };

  private moveDrag = (event: React.PointerEvent<HTMLButtonElement>) => {
    const drag = this.drag;
    const page = this.state.notes.find(note => note.id === drag?.id)?.page ?? 1;
    const bounds = this.canvases[page - 1]?.getBoundingClientRect();
    if (!drag || drag.pointerId !== event.pointerId || !bounds) return;
    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;
    if (!drag.moved && Math.hypot(dx, dy) < 4) return;
    drag.moved = true;
    const noteWidth = event.currentTarget.offsetWidth;
    const noteHeight = event.currentTarget.offsetHeight;
    this.setState(state => ({ notes: state.notes.map(note => note.id === drag.id ? {
      ...note, x: Math.max(0, Math.min(1 - noteWidth / bounds.width, drag.x + dx / bounds.width)),
      y: Math.max(0, Math.min(1 - noteHeight / bounds.height, drag.y + dy / bounds.height)),
    } : note) }));
  };

  private endDrag = (event: React.PointerEvent<HTMLButtonElement>) => {
    const drag = this.drag;
    if (!drag || drag.pointerId !== event.pointerId) return;
    this.drag = null;
    if (!drag.moved) this.setState({ editingId: drag.id }, () => this.editorRef.current?.focus());
  };

  private exportBl = async () => {
    if (this.state.exporting) return;
    this.setState({ exporting: true, editingId: null });
    try {
      const bytes = await new BlTextOverlayService().export(this.props.file, this.state.notes);
      const url = URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type: "application/pdf" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = `${this.props.file.name.replace(/\.pdf$/i, "")}-annotated.pdf`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (cause) {
      if (this.mounted) Toast.error(cause, "บันทึก BL พร้อมข้อความไม่สำเร็จ");
    } finally {
      if (this.mounted) this.setState({ exporting: false });
    }
  };

  /** One page: its canvas, the marks on it, and (BL) the notes added on it. */
  private renderPage(page: number) {
    const { title, highlights, activeCheckId } = this.props;
    const { loading, adding } = this.state;
    const drawn = this.state.pageScales[page - 1] !== undefined;
    const onPage = loading || !drawn ? [] : highlights.filter(highlight => highlight.page === page);
    // Per check: its heading, one outline around its whole value, and (selected check only) the differing words.
    const withField = new Set(onPage.filter(highlight => highlight.kind === "field").map(highlight => highlight.checkId));
    const layer = (highlight: PdfHighlight) => highlight.kind === "heading" ? 0 : highlight.kind === "field" || !withField.has(highlight.checkId) ? 1 : 2;
    const shown = onPage.filter(highlight => layer(highlight) < 2 || highlight.checkId === activeCheckId)
      .sort((a, b) => layer(a) - layer(b));
    // Two checks on one spot (PENANG is both port of loading and place of receipt) get rings one inside the other.
    const ringCount = new Map<string, number>();
    const badged = new Set<string>();
    // The selected check's name once, on its first outline: a value in several boxes is still one check.
    const named = new Set<string>();
    return <div key={page} ref={element => { this.pageBoxes[page - 1] = element; }} onClick={event => this.addNote(event, page)}
      className={`relative mx-auto mb-4 w-max ${adding ? "cursor-crosshair" : ""}`}>
      <canvas ref={element => { this.canvases[page - 1] = element; }} aria-label={`${title} หน้า ${page}`}
        className="block min-h-40 min-w-40 rounded-sm bg-white shadow-md" />
      {shown.map(highlight => {
        const wholePage = highlight.rect.width > 0.9 && highlight.rect.height > 0.9;
        const active = activeCheckId === highlight.checkId;
        const dimmed = Boolean(activeCheckId && !active);
        const badge = highlight.status === "matched" ? null : PdfFrame.BADGES[highlight.status];
        const place = (pad: number) => ({ left: `calc(${highlight.rect.x * 100}% - ${pad}px)`, top: `calc(${highlight.rect.y * 100}% - ${pad}px)`,
          width: `calc(${highlight.rect.width * 100}% + ${pad * 2}px)`, height: `calc(${highlight.rect.height * 100}% + ${pad * 2}px)` });
        const select = (event: React.MouseEvent) => { event.stopPropagation(); this.props.onHighlightSelect(highlight.checkId, title); };
        const label = `${title} หน้า ${page}: ${highlight.label}${badge ? ` (${badge.text})` : ""}`;
        if (layer(highlight) === 2) {
          // The selected check's differing words, inside its outline: a marker, not another box.
          return <span key={highlight.id} aria-hidden="true" style={place(0)}
            className={`pointer-events-none absolute z-30 rounded-[2px] mix-blend-multiply ${badge?.mark ?? "bg-yellow-300/50"}`} />;
        }
        if (highlight.kind === "heading") {
          return <button key={highlight.id} type="button" aria-label={label} title={highlight.label} aria-pressed={active}
            onClick={select} style={{ ...place(1), backgroundColor: PdfFrame.tint(highlight.color, active ? 0.4 : highlight.muted ? 0.12 : 0.28) }}
            className={`absolute z-10 rounded-[3px] mix-blend-multiply transition-opacity duration-150 ${dimmed ? "opacity-30 hover:opacity-80" : ""} ${adding ? "pointer-events-none" : "cursor-pointer"}`} />;
        }
        const key = `${highlight.rect.x.toFixed(3)},${highlight.rect.y.toFixed(3)},${highlight.rect.width.toFixed(3)}`;
        const ring = ringCount.get(key) ?? 0;
        ringCount.set(key, ring + 1);
        const pad = wholePage ? 0 : 3 + ring * 4;
        const showBadge = badge && !wholePage && !badged.has(highlight.checkId);
        if (showBadge) badged.add(highlight.checkId);
        const showName = active && !named.has(highlight.checkId);
        if (showName) named.add(highlight.checkId);
        return <button key={highlight.id} type="button" aria-label={label} title={label} aria-pressed={active}
          onClick={select}
          style={{ ...place(pad), borderColor: highlight.color, borderWidth: active ? 3 : 2,
            borderStyle: highlight.muted && !active ? "dashed" : "solid",
            backgroundColor: PdfFrame.tint(highlight.color, active ? 0.12 : highlight.muted ? 0.02 : 0.06) }}
          className={`absolute rounded-md transition-[opacity,box-shadow] duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-900 ${active ? "z-20 shadow-[0_0_0_4px_rgba(255,255,255,0.9)]" : "z-10 hover:shadow-[0_0_0_3px_rgba(0,0,0,0.12)]"} ${dimmed ? "opacity-30 hover:opacity-80" : ""} ${wholePage || adding ? "pointer-events-none" : "cursor-pointer"}`}>
          {showBadge && <span aria-hidden="true"
            className={`pointer-events-none absolute -right-2.5 -top-2.5 grid size-5 place-items-center rounded-full text-[11px] font-bold leading-none text-white shadow ring-2 ring-white ${badge.badge}`}>{badge.sign}</span>}
          {showName && <span aria-hidden="true" style={{ backgroundColor: highlight.color }}
            className="pointer-events-none absolute -top-6 left-0 w-max max-w-56 truncate rounded-md px-2 py-0.5 text-xs font-semibold text-white shadow">{highlight.label}</span>}
        </button>;
      })}
      {this.props.editable && !loading && this.state.notes.filter(note => note.page === page).map(note => {
        const scale = this.state.pageScales[page - 1] ?? 1;
        const sharedStyle = {
          left: `${note.x * 100}%`, top: `${note.y * 100}%`,
          fontSize: `${12 * scale}px`, lineHeight: `${16 * scale}px`,
        };
        // Shown text hugs what was typed and wraps at the same 210pt the PDF export uses.
        const textStyle = { ...sharedStyle, width: "max-content", maxWidth: `${210 * scale}px` };
        return this.state.editingId === note.id ?
          <textarea key={note.id} ref={this.editorRef} aria-label="แก้ไขข้อความที่เพิ่มบน BL"
            value={note.text} onChange={event => this.changeNote(note.id, event.target.value)}
            onBlur={this.finishEditing} onKeyDown={event => {
              if (event.key === "Escape") this.finishEditing();
              if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) this.finishEditing();
            }}
            onClick={event => event.stopPropagation()}
            placeholder="พิมพ์ข้อความ…"
            className="absolute z-40 min-h-12 resize-y rounded border-2 border-blue-600 bg-white p-1 text-red-700 shadow"
            style={{ ...sharedStyle, width: `${210 * scale}px` }} /> :
          <button key={note.id} type="button" aria-label={`ข้อความบน BL: ${note.text}. คลิกเพื่อแก้ไข ลากเพื่อย้าย`}
            onPointerDown={event => this.startDrag(event, note)}
            onPointerMove={this.moveDrag} onPointerUp={this.endDrag} onPointerCancel={() => { this.drag = null; }}
            onClick={event => event.stopPropagation()}
            className={`absolute z-40 whitespace-pre-wrap break-all rounded-sm bg-white px-0.5 text-left text-red-700 ${adding ? "pointer-events-none" : "cursor-move"}`}
            style={{ ...textStyle, touchAction: "none" }}>{note.text}</button>;
      })}
    </div>;
  }

  render() {
    const { file, title } = this.props;
    const { page, totalPages, zoomPercent, loading, error, adding } = this.state;
    // The toolbar stays one line so both PDFs start at the same height: in a narrow pane (rules panel open)
    // the BL's extra buttons drop their words and keep their icons, and anything left over scrolls sideways.
    return <section className="@container flex min-h-[75vh] min-w-0 flex-col border-b border-separator xl:min-h-0 xl:border-b-0 xl:border-r" aria-label={`${title} PDF`}>
      <Toolbar aria-label={`${title} เครื่องมือ PDF`}
        className="flex h-11 shrink-0 flex-nowrap items-center [&>*]:shrink-0 gap-1 overflow-x-auto overflow-y-hidden whitespace-nowrap border-b border-separator bg-surface px-2 py-1">
        <Chip variant="secondary" className="mr-1 font-semibold">{this.props.badge ?? title}</Chip>
        <Button variant="ghost" size="sm" isIconOnly aria-label={`${title} หน้าก่อนหน้า`}
          isDisabled={page <= 1 || !totalPages} onPress={() => this.turnPage(-1)}><ChevronLeft size={16} aria-hidden="true" /></Button>
        <span className="text-xs tabular-nums text-muted" aria-live="polite">หน้า {page}/{totalPages || "…"}</span>
        <Button variant="ghost" size="sm" isIconOnly aria-label={`${title} หน้าถัดไป`}
          isDisabled={!totalPages || page >= totalPages} onPress={() => this.turnPage(1)}><ChevronRight size={16} aria-hidden="true" /></Button>
        <Separator orientation="vertical" className="mx-1 h-5" />
        <Button variant="ghost" size="sm" isIconOnly aria-label={`${title} ซูมออก`}
          isDisabled={zoomPercent <= PdfFrame.ZOOM_LEVELS[0] || !totalPages}
          onPress={() => this.stepZoom(-1)}><Minus size={16} aria-hidden="true" /></Button>
        <Select aria-label={`${title} ระดับการซูม`} className="w-24" isDisabled={!totalPages}
          selectedKey={String(zoomPercent)} placeholder="ซูม"
          options={PdfFrame.ZOOM_LEVELS.map(level => ({ id: String(level), label: `${level}%` }))}
          onSelectionChange={key => { if (key) this.setZoom(Number(key)); }} />
        <Button variant="ghost" size="sm" isIconOnly aria-label={`${title} ซูมเข้า`}
          isDisabled={zoomPercent >= PdfFrame.ZOOM_LEVELS[PdfFrame.ZOOM_LEVELS.length - 1] || !totalPages}
          onPress={() => this.stepZoom(1)}><Plus size={16} aria-hidden="true" /></Button>
        <Button variant="ghost" size="sm" isIconOnly aria-label={`${title} พอดีความกว้าง`}
          isDisabled={!totalPages} onPress={() => this.setZoom(100)}><Maximize2 size={14} aria-hidden="true" /></Button>
        {this.props.editable && <>
          <Separator orientation="vertical" className="mx-1 h-5" />
          <ToggleButton aria-label="เพิ่มข้อความบน BL" isSelected={adding} isDisabled={!totalPages} className="text-xs"
            onChange={selected => this.setState({ adding: selected, editingId: null })}>
            <Type size={15} aria-hidden="true" /> <span className="hidden @[38rem]:inline">เพิ่มข้อความ</span>
          </ToggleButton>
          <Button variant="ghost" size="sm" aria-label="ดาวน์โหลด BL พร้อมข้อความ" className="shrink-0 text-xs"
            isDisabled={!this.state.notes.some(note => note.text.trim()) || this.state.exporting}
            onPress={() => { void this.exportBl(); }}>
            {this.state.exporting ? <Spinner size="sm" /> : <Download size={15} aria-hidden="true" />}
            <span className="hidden @[38rem]:inline">{this.state.exporting ? "กำลังบันทึก…" : "ดาวน์โหลด"}</span>
          </Button>
        </>}
      </Toolbar>
      <div ref={this.pageAreaRef} onScroll={this.onScroll}
        className="relative min-h-0 min-w-0 flex-1 overflow-auto bg-surface-tertiary/70 px-4 pb-6 pt-3 [scrollbar-gutter:stable]">
        <Tooltip content={file.name} placement="bottom" triggerClassName="mx-auto mb-3 flex w-fit max-w-full items-center gap-1.5 rounded px-1 outline-none focus-visible:ring-2 focus-visible:ring-focus">
          <FileText size={14} aria-hidden="true" className="shrink-0 text-red-600" />
          <span className="truncate text-xs text-muted">{file.name}</span>
        </Tooltip>
        {Array.from({ length: totalPages }, (_, index) => this.renderPage(index + 1))}
        {loading && <div className="absolute inset-x-3 top-3 flex justify-center rounded-lg bg-surface/90 p-2"><Spinner label="กำลังเปิด PDF…" /></div>}
        {error && <Alert status="danger" className="absolute inset-x-3 top-3">{error}</Alert>}
        {adding && !loading && <p className="pointer-events-none sticky bottom-0 z-40 mx-auto mt-2 w-max rounded-lg bg-zinc-900/85 px-3 py-1.5 text-center text-xs text-white">คลิกตำแหน่งบน BL เพื่อเพิ่มข้อความ</p>}
      </div>
    </section>;
  }
}

