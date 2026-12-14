"use client";

import { Component, createRef, type PointerEvent as ReactPointerEvent } from "react";
import type { PDFDocumentProxy, RenderTask } from "pdfjs-dist";
import { ChevronLeft, ChevronRight, Maximize2, Minus, Plus, Tag } from "lucide-react";
import type { BoxRect } from "@/core/models/compare/siBlField.model";
import { Button, Select, Spinner, Toast, ToggleButton } from "@/components/ui";
import { PdfDocument } from "@/core/services/compare/pdfDocument";

/**
 * A box shown on a page: its number and name, colour, and whether it belongs to the region being taught.
 * `id` is the box's own (a region may have several); `key` its region's, which a click on it picks.
 */
export type CanvasBox = { id: string; key: string; number: number; label: string; color: string; page: number; rect: BoxRect; active: boolean };

type PdfBoxCanvasProps = {
  file: File;
  /** "SI" or "BL": named on the page and in its controls. */
  name: string;
  /** The page to bring into view (the chosen region's); scrolling reports the page in view back through onPageChange. */
  page: number;
  onPageChange: (page: number) => void;
  /** The boxes drawn, on every page. */
  boxes: CanvasBox[];
  /** What a drag covers now ("Notify party"); null when no region is chosen, and dragging does nothing. */
  drawing: string | null;
  onDraw: (rect: BoxRect, page: number) => void;
  /** Clicking a box (without dragging) chooses its region. */
  onPick?: (key: string) => void;
};

type Drag = { page: number; x0: number; y0: number; x1: number; y1: number };

/**
 * `zoom` is a percent of the panel's width, as on the compare page; `width` the pages' width on screen in
 * pixels once drawn (null before), which the boxes are laid over.
 */
type PdfBoxCanvasState = { totalPages: number; rendering: boolean; drag: Drag | null; zoom: number; width: number | null;
  /** The page in view, shown in the toolbar. */
  inView: number;
  /** Box names shown; off, only the outlines, so nothing printed on the page is hidden. */
  labels: boolean };

/** The same steps as the compare page's PDF viewer (PdfFrame). */
const ZOOM_LEVELS = [50, 75, 100, 125, 150, 200, 250, 300];

const percent = (value: number) => `${(value * 100).toFixed(3)}%`;

/** Every page of a PDF, one under another, on which a person covers an area by dragging; the boxes already drawn are shown. */
export class PdfBoxCanvas extends Component<PdfBoxCanvasProps, PdfBoxCanvasState> {
  state: PdfBoxCanvasState = { totalPages: 0, rendering: true, drag: null, zoom: 100, width: null, inView: 1, labels: true };
  private canvases: (HTMLCanvasElement | null)[] = [];
  private pageBoxes: (HTMLDivElement | null)[] = [];
  private readonly areaRef = createRef<HTMLDivElement>();
  private document: PDFDocumentProxy | null = null;
  private renderTask: RenderTask | null = null;
  private renderId = 0;
  private scrollFrame = 0;
  private mounted = false;

  componentDidMount() {
    this.mounted = true;
    void this.open();
  }

  componentDidUpdate(previous: PdfBoxCanvasProps) {
    // A page asked for from outside (a region chosen on the left), not the one scrolling just reported.
    if (previous.page !== this.props.page && this.props.page !== this.state.inView) this.scrollToPage(this.props.page);
  }

  componentWillUnmount() {
    this.mounted = false;
    this.renderId++;
    if (this.scrollFrame) cancelAnimationFrame(this.scrollFrame);
    this.renderTask?.cancel();
    void this.document?.loadingTask.destroy();
  }

  private async open() {
    try {
      const document = await (await PdfDocument.open(await this.props.file.arrayBuffer())).promise;
      if (!this.mounted) return void document.loadingTask.destroy();
      this.document = document;
      this.setState({ totalPages: document.numPages }, () => void this.renderPages(true));
    } catch (error) {
      Toast.error(error, `เปิดไฟล์ ${this.props.name} ไม่สำเร็จ`);
    }
  }

  /** Draws every page at the panel's width and zoom; `first`: on opening, the page asked for is then scrolled to. */
  private async renderPages(first = false) {
    const area = this.areaRef.current;
    if (!this.document || !area) return;
    const id = ++this.renderId;
    this.renderTask?.cancel();
    this.setState({ rendering: true });
    // What was in the middle of the panel stays there after zooming.
    const middle = { x: (area.scrollLeft + area.clientWidth / 2) / Math.max(1, area.scrollWidth),
      y: (area.scrollTop + area.clientHeight / 2) / Math.max(1, area.scrollHeight) };
    const width = Math.max(300, area.clientWidth - 16) * this.state.zoom / 100;
    try {
      for (let number = 1; number <= this.document.numPages; number++) {
        const page = await this.document.getPage(number);
        const canvas = this.canvases[number - 1];
        if (!this.mounted || id !== this.renderId || !canvas) return;
        const base = page.getViewport({ scale: 1 });
        const ratio = Math.min(window.devicePixelRatio || 1, 2);
        const viewport = page.getViewport({ scale: width / base.width * ratio });
        const buffer = window.document.createElement("canvas");
        buffer.width = Math.ceil(viewport.width);
        buffer.height = Math.ceil(viewport.height);
        this.renderTask = page.render({ canvas: buffer, viewport });
        await this.renderTask.promise;
        if (!this.mounted || id !== this.renderId) return;
        canvas.width = buffer.width;
        canvas.height = buffer.height;
        canvas.getContext("2d")?.drawImage(buffer, 0, 0);
        if (number === 1) this.setState({ width });
      }
      this.setState({ rendering: false, width }, () => {
        if (first) return this.scrollToPage(this.props.page, "instant");
        area.scrollLeft = middle.x * area.scrollWidth - area.clientWidth / 2;
        area.scrollTop = middle.y * area.scrollHeight - area.clientHeight / 2;
      });
    } catch (error) {
      if (!(error instanceof Error && error.name === "RenderingCancelledException")) Toast.error(error, `แสดงหน้า ${this.props.name} ไม่ได้`);
    }
  }

  private scrollToPage(page: number, behavior: ScrollBehavior = "smooth") {
    const area = this.areaRef.current;
    const box = this.pageBoxes[page - 1];
    if (!area || !box) return;
    area.scrollTo({ top: box.offsetTop - 8, behavior });
    this.setState({ inView: page });
  }

  /** The page in view: the last one whose top has scrolled past the upper third of the panel. */
  private onScroll = () => {
    if (this.scrollFrame) return;
    this.scrollFrame = requestAnimationFrame(() => {
      this.scrollFrame = 0;
      const area = this.areaRef.current;
      if (!area) return;
      const line = area.scrollTop + area.clientHeight / 3;
      let page = 1;
      this.pageBoxes.forEach((box, index) => { if (box && box.offsetTop <= line) page = index + 1; });
      if (page === this.state.inView) return;
      this.setState({ inView: page });
      this.props.onPageChange(page);
    });
  };

  private setZoom = (zoom: number) => {
    if (zoom === this.state.zoom) return;
    this.setState({ zoom }, () => void this.renderPages());
  };

  private stepZoom(direction: -1 | 1) {
    const index = ZOOM_LEVELS.indexOf(this.state.zoom);
    this.setZoom(ZOOM_LEVELS[Math.max(0, Math.min(ZOOM_LEVELS.length - 1, index + direction))]);
  }

  /** Where the pointer is on the page, 0-1 from the top-left. */
  private point(event: ReactPointerEvent<HTMLDivElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    const clamp = (value: number) => Math.min(1, Math.max(0, value));
    return { x: clamp((event.clientX - rect.left) / rect.width), y: clamp((event.clientY - rect.top) / rect.height) };
  }

  private static rect(drag: Drag): BoxRect {
    const round = (value: number) => Math.round(value * 10000) / 10000;
    return { x: round(Math.min(drag.x0, drag.x1)), y: round(Math.min(drag.y0, drag.y1)),
      width: round(Math.abs(drag.x1 - drag.x0)), height: round(Math.abs(drag.y1 - drag.y0)) };
  }

  private startDrag(event: ReactPointerEvent<HTMLDivElement>, page: number) {
    if (event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    const { x, y } = this.point(event);
    this.setState({ drag: { page, x0: x, y0: y, x1: x, y1: y } });
  }

  private moveDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!this.state.drag) return;
    const { x, y } = this.point(event);
    this.setState(({ drag }) => ({ drag: drag && { ...drag, x1: x, y1: y } }));
  };

  private endDrag = () => {
    const { drag } = this.state;
    this.setState({ drag: null });
    if (!drag) return;
    const box = PdfBoxCanvas.rect(drag);
    if (box.width >= 0.008 && box.height >= 0.006) {
      if (this.props.drawing) this.props.onDraw(box, drag.page);
      return;
    }
    // A click: the box under it chooses its region.
    const hit = this.props.boxes.find(entry => entry.page === drag.page && drag.x0 >= entry.rect.x && drag.x0 <= entry.rect.x + entry.rect.width &&
      drag.y0 >= entry.rect.y && drag.y0 <= entry.rect.y + entry.rect.height);
    if (hit) this.props.onPick?.(hit.key);
  };

  private renderPage(page: number) {
    const { name, boxes, drawing } = this.props;
    const { drag, labels, width } = this.state;
    return <div key={page} ref={element => { this.pageBoxes[page - 1] = element; }} className="relative mx-auto mb-3 bg-white shadow-sm"
      style={{ width: width ? `${width}px` : "100%" }}>
      <canvas ref={element => { this.canvases[page - 1] = element; }} className="block h-auto min-h-40 w-full" aria-label={`หน้า ${page} ของ ${name}`} />
      <div className={`absolute inset-0 touch-none select-none ${drawing ? "cursor-crosshair" : "cursor-default"}`} role="application"
        aria-label={drawing ? `ลากเพื่อคลุม ${drawing} บน ${name} หน้า ${page}` : `${name}: เลือกกรอบก่อน`}
        onPointerDown={event => this.startDrag(event, page)} onPointerMove={this.moveDrag} onPointerUp={this.endDrag}
        onPointerCancel={() => this.setState({ drag: null })}>
        {boxes.filter(box => box.page === page).map(box => <div key={box.id} className="pointer-events-none absolute rounded-[2px]"
          style={{ left: percent(box.rect.x), top: percent(box.rect.y), width: percent(box.rect.width), height: percent(box.rect.height),
            border: `${box.active ? 3 : 1.5}px solid ${box.color}`, backgroundColor: `${box.color}${box.active ? "40" : "14"}` }}>
          {labels && (box.active
            // The box being taught: its name, above it (inside it at the top of the page), see-through enough to read past.
            ? <span className={`absolute left-0 max-w-[16rem] truncate whitespace-nowrap rounded-sm px-1 text-[10px] font-medium leading-4 text-white opacity-90 ${
              box.rect.y < 0.02 ? "top-0" : "-top-4"}`} style={{ backgroundColor: box.color }}>{box.label}</span>
            // Every other box: only its number, a small tab at its top-left corner outside the box.
            : <span className="absolute -left-px -top-3 rounded-t-sm px-0.5 text-[9px] font-semibold leading-3 text-white opacity-85"
              style={{ backgroundColor: box.color }} title={box.label}>{box.number}</span>)}
        </div>)}
        {drag?.page === page && (() => {
          const box = PdfBoxCanvas.rect(drag);
          return <div className="pointer-events-none absolute border-2 border-dashed border-foreground bg-foreground/10"
            style={{ left: percent(box.x), top: percent(box.y), width: percent(box.width), height: percent(box.height) }} />;
        })()}
      </div>
    </div>;
  }

  render() {
    const { name, boxes, drawing } = this.props;
    const { totalPages, rendering, zoom, labels, inView } = this.state;
    const active = boxes.find(box => box.active);
    return <section aria-label={`เอกสาร ${name}`} className="grid min-w-0 content-start gap-2">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="rounded-md bg-foreground px-2 py-0.5 text-xs font-semibold text-background">{name}</span>
        <Button size="sm" variant="ghost" isIconOnly aria-label={`${name} หน้าก่อนหน้า`} isDisabled={inView <= 1}
          onPress={() => this.scrollToPage(inView - 1)}><ChevronLeft size={16} aria-hidden="true" /></Button>
        <span className="tabular-nums" aria-live="polite">หน้า {inView} / {totalPages || "…"}</span>
        <Button size="sm" variant="ghost" isIconOnly aria-label={`${name} หน้าถัดไป`} isDisabled={inView >= totalPages}
          onPress={() => this.scrollToPage(inView + 1)}><ChevronRight size={16} aria-hidden="true" /></Button>
        <span className="flex items-center">
          <Button size="sm" variant="ghost" isIconOnly aria-label={`${name} ซูมออก`} isDisabled={zoom <= ZOOM_LEVELS[0] || !totalPages}
            onPress={() => this.stepZoom(-1)}><Minus size={16} aria-hidden="true" /></Button>
          <Select aria-label={`${name} ระดับการซูม`} className="w-24" isDisabled={!totalPages} selectedKey={String(zoom)} placeholder="ซูม"
            options={ZOOM_LEVELS.map(level => ({ id: String(level), label: `${level}%` }))}
            onSelectionChange={key => { if (key) this.setZoom(Number(key)); }} />
          <Button size="sm" variant="ghost" isIconOnly aria-label={`${name} ซูมเข้า`} isDisabled={zoom >= ZOOM_LEVELS[ZOOM_LEVELS.length - 1] || !totalPages}
            onPress={() => this.stepZoom(1)}><Plus size={16} aria-hidden="true" /></Button>
          <Button size="sm" variant="ghost" isIconOnly aria-label={`${name} พอดีความกว้าง`} isDisabled={!totalPages || zoom === 100}
            onPress={() => this.setZoom(100)}><Maximize2 size={14} aria-hidden="true" /></Button>
          <ToggleButton aria-label={`${name} แสดงชื่อกรอบ`} isSelected={labels} size="sm" className="ml-1 text-xs"
            onChange={selected => this.setState({ labels: selected })}>
            <Tag size={13} aria-hidden="true" />ชื่อกรอบ</ToggleButton>
        </span>
        <span className="ml-auto truncate text-xs text-muted" aria-live="polite">
          {drawing ? `ลากคลุม: ${drawing}${active ? " (ลากใหม่เพื่อเปลี่ยน)" : ""}` : "เลือกกรอบทางซ้ายก่อน แล้วลากคลุม"}
        </span>
      </div>
      <div ref={this.areaRef} onScroll={this.onScroll}
        className="relative max-h-[calc(100dvh-9rem)] overflow-auto rounded-lg border border-separator bg-default p-2">
        {Array.from({ length: totalPages }, (_, index) => this.renderPage(index + 1))}
        {rendering && <div className="pointer-events-none sticky bottom-2 mx-auto grid w-max place-items-center rounded-lg bg-white/80 p-2"><Spinner size="lg" /></div>}
      </div>
    </section>;
  }
}
