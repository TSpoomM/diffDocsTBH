"use client";

import { Component, createRef, type PointerEvent as ReactPointerEvent } from "react";
import type { PDFDocumentProxy, RenderTask } from "pdfjs-dist";
import { ChevronLeft, ChevronRight, Maximize2, Minus, Plus, Tag } from "lucide-react";
import type { BoxRect } from "@/core/models/compare/siBlField.model";
import { Button, Select, Spinner, Toast, ToggleButton } from "@/components/ui";
import { PdfDocument } from "@/core/services/compare/pdfDocument";

/** A box shown on the page: its number and name, colour, and whether it belongs to the region being taught. */
export type CanvasBox = { key: string; number: number; label: string; color: string; rect: BoxRect; active: boolean };

type PdfBoxCanvasProps = {
  file: File;
  /** "SI" or "BL": named on the page and in its controls. */
  name: string;
  page: number;
  onPageChange: (page: number) => void;
  /** The boxes drawn on this page. */
  boxes: CanvasBox[];
  /** What a drag covers now ("Notify party"); null when no region is chosen, and dragging does nothing. */
  drawing: string | null;
  onDraw: (rect: BoxRect) => void;
  /** Clicking a box (without dragging) chooses its region. */
  onPick?: (key: string) => void;
};

type Drag = { x0: number; y0: number; x1: number; y1: number };

/**
 * `zoom` is a percent of the panel's width, as on the compare page; `width` the page's width on screen in
 * pixels once drawn (null before), which the boxes are laid over.
 */
type PdfBoxCanvasState = { totalPages: number; rendering: boolean; drag: Drag | null; zoom: number; width: number | null;
  /** Box names shown; off, only the outlines, so nothing printed on the page is hidden. */
  labels: boolean };

/** The same steps as the compare page's PDF viewer (PdfFrame). */
const ZOOM_LEVELS = [50, 75, 100, 125, 150, 200, 250, 300];

const percent = (value: number) => `${(value * 100).toFixed(3)}%`;

/** One page of a PDF on which a person covers an area by dragging; the boxes already drawn are shown on it. */
export class PdfBoxCanvas extends Component<PdfBoxCanvasProps, PdfBoxCanvasState> {
  state: PdfBoxCanvasState = { totalPages: 0, rendering: true, drag: null, zoom: 100, width: null, labels: true };
  private readonly canvasRef = createRef<HTMLCanvasElement>();
  private readonly areaRef = createRef<HTMLDivElement>();
  private document: PDFDocumentProxy | null = null;
  private renderTask: RenderTask | null = null;
  private mounted = false;

  componentDidMount() {
    this.mounted = true;
    void this.open();
  }

  componentDidUpdate(previous: PdfBoxCanvasProps) {
    if (previous.page !== this.props.page) void this.renderPage();
  }

  componentWillUnmount() {
    this.mounted = false;
    this.renderTask?.cancel();
    void this.document?.loadingTask.destroy();
  }

  private async open() {
    try {
      const document = await (await PdfDocument.open(await this.props.file.arrayBuffer())).promise;
      if (!this.mounted) return void document.loadingTask.destroy();
      this.document = document;
      this.setState({ totalPages: document.numPages }, () => void this.renderPage());
    } catch (error) {
      Toast.error(error, `เปิดไฟล์ ${this.props.name} ไม่สำเร็จ`);
    }
  }

  private async renderPage() {
    const canvas = this.canvasRef.current;
    const area = this.areaRef.current;
    if (!this.document || !canvas || !area) return;
    this.renderTask?.cancel();
    this.setState({ rendering: true });
    try {
      const page = await this.document.getPage(Math.min(this.props.page, this.document.numPages));
      const base = page.getViewport({ scale: 1 });
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      const width = Math.max(300, area.clientWidth - 16) * this.state.zoom / 100;
      const viewport = page.getViewport({ scale: width / base.width * ratio });
      const buffer = window.document.createElement("canvas");
      buffer.width = Math.ceil(viewport.width);
      buffer.height = Math.ceil(viewport.height);
      this.renderTask = page.render({ canvas: buffer, viewport });
      await this.renderTask.promise;
      if (!this.mounted) return;
      canvas.width = buffer.width;
      canvas.height = buffer.height;
      canvas.getContext("2d")?.drawImage(buffer, 0, 0);
      // What was in the middle of the panel stays there after zooming.
      const middle = { x: (area.scrollLeft + area.clientWidth / 2) / Math.max(1, area.scrollWidth),
        y: (area.scrollTop + area.clientHeight / 2) / Math.max(1, area.scrollHeight) };
      this.setState({ rendering: false, width }, () => {
        area.scrollLeft = middle.x * area.scrollWidth - area.clientWidth / 2;
        area.scrollTop = middle.y * area.scrollHeight - area.clientHeight / 2;
      });
    } catch (error) {
      if (!(error instanceof Error && error.name === "RenderingCancelledException")) Toast.error(error, `แสดงหน้า ${this.props.name} ไม่ได้`);
    }
  }

  private setZoom = (zoom: number) => {
    if (zoom === this.state.zoom) return;
    this.setState({ zoom }, () => void this.renderPage());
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

  private startDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    const { x, y } = this.point(event);
    this.setState({ drag: { x0: x, y0: y, x1: x, y1: y } });
  };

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
      if (this.props.drawing) this.props.onDraw(box);
      return;
    }
    // A click: the box under it chooses its region.
    const hit = this.props.boxes.find(entry => drag.x0 >= entry.rect.x && drag.x0 <= entry.rect.x + entry.rect.width &&
      drag.y0 >= entry.rect.y && drag.y0 <= entry.rect.y + entry.rect.height);
    if (hit) this.props.onPick?.(hit.key);
  };

  render() {
    const { name, page, onPageChange, boxes, drawing } = this.props;
    const { totalPages, rendering, drag, zoom, width, labels } = this.state;
    const active = boxes.find(box => box.active);
    return <section aria-label={`เอกสาร ${name}`} className="grid min-w-0 content-start gap-2">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="rounded-md bg-foreground px-2 py-0.5 text-xs font-semibold text-background">{name}</span>
        <Button size="sm" variant="ghost" isIconOnly aria-label={`${name} หน้าก่อนหน้า`} isDisabled={page <= 1} onPress={() => onPageChange(page - 1)}>
          <ChevronLeft size={16} aria-hidden="true" /></Button>
        <span className="tabular-nums">หน้า {page} / {totalPages || "…"}</span>
        <Button size="sm" variant="ghost" isIconOnly aria-label={`${name} หน้าถัดไป`} isDisabled={page >= totalPages} onPress={() => onPageChange(page + 1)}>
          <ChevronRight size={16} aria-hidden="true" /></Button>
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
      <div ref={this.areaRef} className="relative max-h-[calc(100dvh-9rem)] overflow-auto rounded-lg border border-separator bg-default p-2">
        <div className="relative mx-auto bg-white shadow-sm" style={{ width: width ? `${width}px` : "100%" }}>
          <canvas ref={this.canvasRef} className="block h-auto w-full" aria-label={`หน้า ${page} ของ ${name}`} />
          {rendering && <div className="absolute inset-0 grid place-items-center bg-white/60"><Spinner size="lg" /></div>}
          <div className={`absolute inset-0 touch-none select-none ${drawing ? "cursor-crosshair" : "cursor-default"}`} role="application"
            aria-label={drawing ? `ลากเพื่อคลุม ${drawing} บน ${name}` : `${name}: เลือกกรอบก่อน`}
            onPointerDown={this.startDrag} onPointerMove={this.moveDrag} onPointerUp={this.endDrag} onPointerCancel={() => this.setState({ drag: null })}>
            {boxes.map(box => <div key={box.key} className="pointer-events-none absolute rounded-[2px]"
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
            {drag && (() => {
              const box = PdfBoxCanvas.rect(drag);
              return <div className="pointer-events-none absolute border-2 border-dashed border-foreground bg-foreground/10"
                style={{ left: percent(box.x), top: percent(box.y), width: percent(box.width), height: percent(box.height) }} />;
            })()}
          </div>
        </div>
      </div>
    </section>;
  }
}
