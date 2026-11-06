"use client";

import type { PDFDocumentProxy, PDFPageProxy } from "pdfjs-dist";
import type { BlTextNote } from "@/core/models/compare/blTextNote.model";
import type { PdfFrameProps, PdfFrameState, PdfNoteDrag } from "@/core/models/compare/pdfViewer.model";
import { BlTextOverlayService } from "@/core/services/compare/blTextOverlay.service";
import { SiBlHighlightService } from "@/core/services/compare/siBlHighlight.service";
import { Component, createRef } from "react";
import { ChevronLeft, ChevronRight, Download, Maximize2, Minus, Plus, Type } from "lucide-react";

export class PdfFrame extends Component<PdfFrameProps, PdfFrameState> {
  private static readonly ZOOM_LEVELS = [50, 75, 100, 125, 150, 200, 250, 300];
  private readonly canvasRef = createRef<HTMLCanvasElement>();
  private readonly pageAreaRef = createRef<HTMLDivElement>();
  private readonly editorRef = createRef<HTMLTextAreaElement>();
  private readonly highlightService = new SiBlHighlightService();
  private drag: PdfNoteDrag | null = null;
  private loadingTask: ReturnType<typeof import("pdfjs-dist").getDocument> | null = null;
  private document: PDFDocumentProxy | null = null;
  private renderTask: ReturnType<PDFPageProxy["render"]> | null = null;
  private resizeObserver: ResizeObserver | null = null;
  private openId = 0;
  private renderId = 0;
  private mounted = false;

  state: PdfFrameState = {
    page: 1, totalPages: 0, zoomPercent: 100, loading: true, error: "", notes: [], adding: false,
    editingId: null, pageScale: 1, exporting: false, exportError: "",
  };

  componentDidMount() {
    this.mounted = true;
    this.resizeObserver = new ResizeObserver(() => { void this.renderPage(); });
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
      notes: [], adding: false, editingId: null, pageScale: 1, exportError: "" });

    try {
      const pdfjs = await import("pdfjs-dist");
      if (!this.mounted || id !== this.openId) return;
      pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
      const task = pdfjs.getDocument({ data: await file.arrayBuffer() });
      this.loadingTask = task;
      const document = await task.promise;
      if (!this.mounted || id !== this.openId) return;
      this.document = document;
      this.setState({ totalPages: document.numPages }, () => { void this.renderPage(); });
    } catch (cause) {
      if (this.mounted && id === this.openId) {
        this.setState({ loading: false, error: cause instanceof Error ? cause.message : String(cause) });
      }
    }
  }

  private async renderPage() {
    const document = this.document;
    const canvas = this.canvasRef.current;
    const area = this.pageAreaRef.current;
    if (!document || !canvas || !area) return;

    const id = ++this.renderId;
    const previousTask = this.renderTask;
    previousTask?.cancel();
    this.renderTask = null;
    try {
      await previousTask?.promise.catch(() => undefined);
      if (!this.mounted || id !== this.renderId) return;
      const page = await document.getPage(this.state.page);
      if (!this.mounted || id !== this.renderId) return;
      const base = page.getViewport({ scale: 1 });
      const displayWidth = Math.max(1, area.clientWidth - 16) * this.state.zoomPercent / 100;
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      const viewport = page.getViewport({ scale: displayWidth / base.width * ratio });
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      canvas.style.width = `${displayWidth}px`;
      canvas.style.height = `${Math.ceil(viewport.height / ratio)}px`;
      const task = page.render({ canvas, viewport });
      this.renderTask = task;
      await task.promise;
      if (this.mounted && id === this.renderId) this.setState({ loading: false, pageScale: displayWidth / base.width },
        () => this.scrollToActiveHighlight());
    } catch (cause) {
      if (this.mounted && id === this.renderId && !(cause instanceof Error && cause.name === "RenderingCancelledException")) {
        this.setState({ loading: false, error: cause instanceof Error ? cause.message : String(cause) });
      }
    }
  }

  private turnPage = (direction: -1 | 1) => {
    const page = Math.max(1, Math.min(this.state.totalPages, this.state.page + direction));
    if (page === this.state.page) return;
    this.setState({ page, loading: true, error: "" }, () => {
      if (this.pageAreaRef.current) this.pageAreaRef.current.scrollTop = 0;
      void this.renderPage();
    });
  };

  private setZoom = (zoomPercent: number) => {
    if (zoomPercent === this.state.zoomPercent) return;
    this.setState({ zoomPercent, loading: true, error: "" }, () => { void this.renderPage(); });
  };

  private stepZoom = (direction: -1 | 1) => {
    const levels = PdfFrame.ZOOM_LEVELS;
    const index = levels.indexOf(this.state.zoomPercent);
    const next = Math.max(0, Math.min(levels.length - 1, index + direction));
    this.setZoom(levels[next]);
  };

  private focusCounterpart(checkId: string) {
    const highlight = this.props.highlights.find(item => item.checkId === checkId);
    if (!highlight || !this.document) return;
    if (highlight.page !== this.state.page) {
      this.setState({ page: highlight.page, loading: true, error: "" }, () => { void this.renderPage(); });
    } else {
      this.scrollToActiveHighlight();
    }
  }

  private scrollToActiveHighlight() {
    const { activeCheckId, activeSource, title, highlights } = this.props;
    if (!activeCheckId || !activeSource || activeSource === title) return;
    const highlight = highlights.find(item => item.checkId === activeCheckId && item.page === this.state.page);
    const area = this.pageAreaRef.current;
    const canvas = this.canvasRef.current;
    if (!highlight || !area || !canvas) return;
    const targetY = (highlight.rect.y + highlight.rect.height / 2) * canvas.clientHeight;
    const targetX = (highlight.rect.x + highlight.rect.width / 2) * canvas.clientWidth;
    area.scrollTo({
      top: Math.max(0, targetY - area.clientHeight / 2),
      left: Math.max(0, targetX - area.clientWidth / 2),
      behavior: "smooth",
    });
  }

  private addNote = (event: React.MouseEvent<HTMLDivElement>) => {
    if (!this.state.adding || this.state.loading) return;
    const bounds = this.canvasRef.current?.getBoundingClientRect();
    if (!bounds) return;
    const note: BlTextNote = {
      id: crypto.randomUUID(), page: this.state.page, text: "",
      x: Math.max(0, Math.min(1 - Math.min(210 * this.state.pageScale, bounds.width) / bounds.width,
        (event.clientX - bounds.left) / bounds.width)),
      y: Math.max(0, Math.min(1 - Math.min(16 * this.state.pageScale, bounds.height) / bounds.height,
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
    const bounds = this.canvasRef.current?.getBoundingClientRect();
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
    this.setState({ exporting: true, exportError: "", editingId: null });
    try {
      const bytes = await new BlTextOverlayService().export(this.props.file, this.state.notes);
      const url = URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type: "application/pdf" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = `${this.props.file.name.replace(/\.pdf$/i, "")}-annotated.pdf`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (cause) {
      if (this.mounted) this.setState({ exportError: cause instanceof Error ? cause.message : String(cause) });
    } finally {
      if (this.mounted) this.setState({ exporting: false });
    }
  };

  render() {
    const { file, title, highlights } = this.props;
    const { page, totalPages, zoomPercent, loading, error } = this.state;
    const visibleHighlights = loading ? [] : highlights.filter(highlight => highlight.page === page);
    const sectionGroups = this.highlightService.sectionGroups(visibleHighlights, this.props.sections ?? []);
    const groupedIds = new Set(sectionGroups.flatMap(group => group.highlightIds));
    return <section className="min-w-0" aria-label={`${title} PDF`}>
      <h3 className="mb-1 font-semibold">{title}</h3>
      <p className="mb-2 truncate text-xs text-muted" title={file.name}>{file.name}</p>
      <div role="toolbar" aria-label={`${title} เครื่องมือ PDF`}
        className="mb-2 flex flex-wrap items-center gap-1 rounded-md bg-zinc-800 px-2 py-1 text-white">
        <span className="mr-auto px-2 text-xs">หน้า {page} / {totalPages || "…"}</span>
        <button type="button" aria-label={`${title} ซูมออก`} title="ซูมออก"
          disabled={zoomPercent <= PdfFrame.ZOOM_LEVELS[0] || !totalPages}
          onClick={() => this.stepZoom(-1)}
          className="rounded p-1.5 hover:bg-white/15 disabled:opacity-40"><Minus size={16} aria-hidden="true" /></button>
        <select aria-label={`${title} ระดับการซูม`} value={zoomPercent}
          disabled={!totalPages} onChange={event => this.setZoom(Number(event.target.value))}
          className="rounded border border-white/30 bg-zinc-700 px-1 py-1 text-xs text-white">
          {PdfFrame.ZOOM_LEVELS.map(level => <option key={level} value={level}>{level}%</option>)}
        </select>
        <button type="button" aria-label={`${title} ซูมเข้า`} title="ซูมเข้า"
          disabled={zoomPercent >= PdfFrame.ZOOM_LEVELS[PdfFrame.ZOOM_LEVELS.length - 1] || !totalPages}
          onClick={() => this.stepZoom(1)}
          className="rounded p-1.5 hover:bg-white/15 disabled:opacity-40"><Plus size={16} aria-hidden="true" /></button>
        <button type="button" aria-label={`${title} พอดีความกว้าง`} title="พอดีความกว้าง"
          disabled={!totalPages} onClick={() => this.setZoom(100)}
          className="flex items-center gap-1 rounded px-2 py-1 text-xs hover:bg-white/15 disabled:opacity-40">
          <Maximize2 size={14} aria-hidden="true" /> พอดีกว้าง
        </button>
        {this.props.editable && <>
          <span className="mx-1 h-5 border-l border-white/30" aria-hidden="true" />
          <button type="button" aria-label="เพิ่มข้อความบน BL" title="เพิ่มข้อความบน BL"
            aria-pressed={this.state.adding} disabled={!totalPages}
            onClick={() => this.setState(state => ({ adding: !state.adding, editingId: null }))}
            className={`flex items-center gap-1 rounded px-2 py-1 text-xs hover:bg-white/15 disabled:opacity-40 ${this.state.adding ? "bg-blue-600" : ""}`}>
            <Type size={15} aria-hidden="true" /> Add Text
          </button>
          <button type="button" aria-label="ดาวน์โหลด BL พร้อมข้อความ" title="ดาวน์โหลด BL พร้อมข้อความ"
            disabled={!this.state.notes.some(note => note.text.trim()) || this.state.exporting}
            onClick={() => { void this.exportBl(); }}
            className="flex items-center gap-1 rounded px-2 py-1 text-xs hover:bg-white/15 disabled:opacity-40">
            <Download size={15} aria-hidden="true" /> {this.state.exporting ? "กำลังบันทึก…" : "ดาวน์โหลด"}
          </button>
        </>}
      </div>
      <div className="grid grid-cols-[2.25rem_minmax(0,1fr)_2.25rem] items-center gap-1 sm:grid-cols-[2.75rem_minmax(0,1fr)_2.75rem]">
        <button type="button" aria-label={`${title} หน้าก่อนหน้า`} title="หน้าก่อนหน้า"
          disabled={page <= 1 || !totalPages}
          onClick={() => this.turnPage(-1)}
          className="flex h-10 w-full items-center justify-center rounded-full bg-surface text-foreground shadow disabled:cursor-not-allowed disabled:opacity-30">
          <ChevronLeft aria-hidden="true" />
        </button>
        <div ref={this.pageAreaRef} className="relative h-[700px] max-h-[70vh] min-w-0 overflow-auto rounded-lg bg-gray-200 p-2">
          <div onClick={this.addNote}
            className={`relative mx-auto w-max ${this.state.adding ? "cursor-crosshair" : ""}`}>
            <canvas ref={this.canvasRef} aria-label={`${title} หน้า ${page}`} className="block bg-white shadow" />
            {sectionGroups.map(group => {
              const active = Boolean(this.props.activeCheckId && group.checkIds.includes(this.props.activeCheckId));
              const tone = group.status === "matched" ? "border-green-700" :
                group.status === "conflict" ? "border-red-700" :
                group.status === "missing" ? "border-amber-700" : "border-blue-700";
              return <div key={group.id} aria-hidden="true" title={group.label}
                className={`pointer-events-none absolute z-10 rounded-md border-2 ${tone} ${active ? "ring-4 ring-zinc-900/70" : ""}`}
                style={{ left: `calc(${group.rect.x * 100}% - 3px)`,
                  top: `calc(${group.rect.y * 100}% - 3px)`,
                  width: `calc(${group.rect.width * 100}% + 6px)`,
                  height: `calc(${group.rect.height * 100}% + 6px)` }} />;
            })}
            {visibleHighlights.map(highlight => {
              const wholePage = highlight.rect.width > 0.9 && highlight.rect.height > 0.9;
              const grouped = groupedIds.has(highlight.id);
              const active = this.props.activeCheckId === highlight.checkId;
              const subdued = Boolean(this.props.activeCheckId && !active);
              const stack = active ? "z-30" : grouped ? "z-20" : "z-10";
              const tone = highlight.status === "matched" ? `${grouped ? "" : "border-green-700"} bg-green-600/35` :
                highlight.status === "conflict" ? `${grouped ? "" : "border-red-700"} bg-red-600/30` :
                highlight.status === "missing" ? `${grouped ? "" : "border-amber-700"} bg-amber-500/40` :
                  wholePage ? "border-blue-700" : `${grouped ? "" : "border-blue-700"} bg-blue-500/30`;
              return <button key={highlight.id} type="button"
                aria-label={`${title} หน้า ${page}: ${highlight.label}`}
                title={`${highlight.label} · ${title} หน้า ${page}`}
                aria-pressed={active}
                onClick={event => { event.stopPropagation(); this.props.onHighlightSelect(highlight.checkId, title); }}
                className={`absolute rounded-sm ${grouped ? "" : "border-2"} ${stack} transition-[box-shadow,background-color,opacity] duration-150 hover:z-20 hover:ring-2 hover:ring-zinc-900/50 focus-visible:z-20 focus-visible:outline-2 focus-visible:outline-zinc-900 ${tone} ${active ? "ring-2 ring-zinc-900/70 shadow-[0_0_0_3px_rgba(255,255,255,0.95)]" : ""} ${subdued ? "opacity-35" : ""} ${wholePage || this.state.adding ? "pointer-events-none" : "cursor-pointer"}`}
                style={{ left: `calc(${highlight.rect.x * 100}% - ${wholePage || grouped ? 0 : 2}px)`,
                  top: `calc(${highlight.rect.y * 100}% - ${wholePage || grouped ? 0 : 2}px)`,
                  width: `calc(${highlight.rect.width * 100}% + ${wholePage || grouped ? 0 : 4}px)`,
                  height: `calc(${highlight.rect.height * 100}% + ${wholePage || grouped ? 0 : 4}px)` }}>
                {active && <span aria-hidden="true" className="pointer-events-none absolute left-0 top-full mt-1 w-max max-w-48 rounded bg-zinc-900 px-2 py-1 text-left text-xs font-semibold text-white shadow-lg">{highlight.label}</span>}
              </button>;
            })}
            {this.props.editable && !loading && this.state.notes.filter(note => note.page === page).map(note => {
              const scale = this.state.pageScale;
              const sharedStyle = {
                left: `${note.x * 100}%`, top: `${note.y * 100}%`,
                width: `${210 * scale}px`, fontSize: `${12 * scale}px`,
                lineHeight: `${16 * scale}px`,
              };
              return this.state.editingId === note.id ?
                <textarea key={note.id} ref={this.editorRef} aria-label="แก้ไขข้อความที่เพิ่มบน BL"
                  value={note.text} onChange={event => this.changeNote(note.id, event.target.value)}
                  onBlur={this.finishEditing} onKeyDown={event => {
                    if (event.key === "Escape") this.finishEditing();
                    if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) this.finishEditing();
                  }}
                  onClick={event => event.stopPropagation()}
                  placeholder="พิมพ์ข้อความ…"
                  className="absolute z-30 min-h-12 resize-y rounded border-2 border-blue-600 bg-white p-1 text-red-700 shadow"
                  style={sharedStyle} /> :
                <button key={note.id} type="button" aria-label={`ข้อความบน BL: ${note.text}. คลิกเพื่อแก้ไข ลากเพื่อย้าย`}
                  onPointerDown={event => this.startDrag(event, note)}
                  onPointerMove={this.moveDrag} onPointerUp={this.endDrag} onPointerCancel={() => { this.drag = null; }}
                  onClick={event => event.stopPropagation()}
                  className={`absolute z-20 whitespace-pre-wrap break-all rounded-sm bg-white px-0.5 text-left text-red-700 ${this.state.adding ? "pointer-events-none" : "cursor-move"}`}
                  style={{ ...sharedStyle, touchAction: "none" }}>{note.text}</button>;
            })}
          </div>
          {loading && <p role="status" className="absolute inset-x-2 top-3 rounded bg-white/90 p-2 text-center text-sm">กำลังเปิด PDF…</p>}
          {error && <p role="alert" className="absolute inset-x-2 top-3 rounded bg-white p-2 text-center text-sm text-red-700">{error}</p>}
          {this.state.adding && !loading && <p className="pointer-events-none absolute inset-x-4 bottom-4 z-30 rounded bg-zinc-900/85 p-2 text-center text-xs text-white">คลิกตำแหน่งบน BL เพื่อเพิ่มข้อความ</p>}
        </div>
        <button type="button" aria-label={`${title} หน้าถัดไป`} title="หน้าถัดไป"
          disabled={!totalPages || page >= totalPages}
          onClick={() => this.turnPage(1)}
          className="flex h-10 w-full items-center justify-center rounded-full bg-surface text-foreground shadow disabled:cursor-not-allowed disabled:opacity-30">
          <ChevronRight aria-hidden="true" />
        </button>
      </div>
      {this.state.exportError && <p role="alert" className="mt-2 text-xs text-red-700">บันทึก PDF ไม่สำเร็จ: {this.state.exportError}</p>}
    </section>;
  }
}

