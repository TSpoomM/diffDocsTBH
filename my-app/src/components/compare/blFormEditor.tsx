"use client";

import { Component, createRef, type PointerEvent as ReactPointerEvent } from "react";
import type { PDFDocumentProxy, RenderTask } from "pdfjs-dist";
import { ChevronLeft, ChevronRight, CircleCheck, TriangleAlert, X } from "lucide-react";
import type { BlFormModel, TaughtBlForm } from "@/core/models/compare/blForm.model";
import type { OcrPageModel } from "@/core/models/compare/ocrPage.model";
import type { BoxRect } from "@/core/models/compare/siBlField.model";
import { Button, Input, Spinner, TextArea, Toast } from "@/components/ui";
import { blFormApiService } from "@/core/services/client/blForm-api.service";
import { BlFieldExtractorService } from "@/core/services/compare/blFieldExtractor.service";
import { BlForms, TEACHABLE_FIELDS } from "@/core/services/compare/blForms";
import { CompareService } from "@/core/services/compare/compare.service";
import { SiBlHighlightService } from "@/core/services/compare/siBlHighlight.service";

type BlFormEditorProps = {
  /** A BL of the carrier being taught: the boxes are drawn on it. */
  file: File;
  /** Its text when already read (the results page has it); read here otherwise. */
  pages?: OcrPageModel[] | null;
  /** The saved form being changed; a new form when absent. */
  form?: BlFormModel | null;
  onSaved: (form: BlFormModel) => void;
  onCancel: () => void;
};

type Drag = { x0: number; y0: number; x1: number; y1: number };

type BlFormEditorState = {
  pages: OcrPageModel[] | null;
  status: string;
  page: number;
  totalPages: number;
  rendering: boolean;
  carrier: string;
  keywordsText: string;
  boxes: Record<string, BoxRect>;
  activeField: string;
  drag: Drag | null;
  /** What each box reads, refreshed when a box or the page changes. */
  preview: Record<string, string>;
  saving: boolean;
};

const colorOf = (id: string) => SiBlHighlightService.colorOf(TEACHABLE_FIELDS.findIndex(field => field.id === id));
const percent = (value: number) => `${(value * 100).toFixed(3)}%`;

/**
 * Teaches the reader a carrier's BL form: the person picks a field, drags a box around its value on
 * the BL, and sees right away what the box reads. Saved forms apply to every later comparison whose
 * BL carries the form's keywords.
 */
export class BlFormEditor extends Component<BlFormEditorProps, BlFormEditorState> {
  private readonly canvasRef = createRef<HTMLCanvasElement>();
  private readonly areaRef = createRef<HTMLDivElement>();
  private readonly reader = new BlFieldExtractorService();
  private document: PDFDocumentProxy | null = null;
  private renderTask: RenderTask | null = null;
  private mounted = false;

  constructor(props: BlFormEditorProps) {
    super(props);
    const form = props.form;
    this.state = {
      pages: props.pages ?? null, status: "", page: form?.page ?? 1, totalPages: 0, rendering: true,
      carrier: form?.carrier ?? "", keywordsText: form?.keywords.join("\n") ?? "",
      boxes: form ? { ...form.boxes } : {}, activeField: TEACHABLE_FIELDS[0].id, drag: null, preview: {}, saving: false,
    };
  }

  componentDidMount() {
    this.mounted = true;
    void this.open();
    if (this.state.pages) this.textReady(this.state.pages);
    else void this.readText();
  }

  componentWillUnmount() {
    this.mounted = false;
    this.renderTask?.cancel();
    void this.document?.loadingTask.destroy();
  }

  private async readText() {
    try {
      const pages = await new CompareService().readBl(this.props.file, status => this.mounted && this.setState({ status }));
      if (this.mounted) this.textReady(pages);
    } catch (error) {
      if (this.mounted) this.setState({ status: "" });
      Toast.error(error, "อ่านข้อความใน BL ไม่สำเร็จ");
    }
  }

  /** With the text read: suggest keywords for a new form, and show what the boxes read. */
  private textReady(pages: OcrPageModel[]) {
    const keywordsText = this.state.keywordsText || BlForms.suggestKeywords(pages).join("\n");
    this.setState({ pages, status: "", keywordsText }, this.updatePreview);
  }

  private async open() {
    try {
      const pdfjs = await import("pdfjs-dist");
      pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
      const document = await pdfjs.getDocument({ data: await this.props.file.arrayBuffer() }).promise;
      if (!this.mounted) return void document.loadingTask.destroy();
      this.document = document;
      this.setState({ totalPages: document.numPages, page: Math.min(this.state.page, document.numPages) }, () => void this.renderPage());
    } catch (error) {
      Toast.error(error, "เปิดไฟล์ BL ไม่สำเร็จ");
    }
  }

  private async renderPage() {
    const canvas = this.canvasRef.current;
    const area = this.areaRef.current;
    if (!this.document || !canvas || !area) return;
    this.renderTask?.cancel();
    this.setState({ rendering: true });
    try {
      const page = await this.document.getPage(this.state.page);
      const base = page.getViewport({ scale: 1 });
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      const viewport = page.getViewport({ scale: Math.max(600, area.clientWidth - 32) / base.width * ratio });
      const buffer = window.document.createElement("canvas");
      buffer.width = Math.ceil(viewport.width);
      buffer.height = Math.ceil(viewport.height);
      this.renderTask = page.render({ canvas: buffer, viewport });
      await this.renderTask.promise;
      if (!this.mounted) return;
      canvas.width = buffer.width;
      canvas.height = buffer.height;
      canvas.getContext("2d")?.drawImage(buffer, 0, 0);
      this.setState({ rendering: false });
    } catch (error) {
      if (!(error instanceof Error && error.name === "RenderingCancelledException")) Toast.error(error, "แสดงหน้า BL ไม่ได้");
    }
  }

  private goTo(page: number) {
    this.setState({ page }, () => {
      void this.renderPage();
      this.updatePreview();
    });
  }

  private draft(): TaughtBlForm {
    const { carrier, keywordsText, page, boxes } = this.state;
    return { carrier: carrier.trim(), keywords: keywordsText.split("\n").map(line => line.trim()).filter(Boolean), page, boxes };
  }

  private updatePreview = () => {
    const { pages } = this.state;
    if (pages) this.setState({ preview: this.reader.previewForm(pages, this.draft()) });
  };

  /** Where the pointer is on the page, 0-1 from the top-left. */
  private point(event: ReactPointerEvent<HTMLDivElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    const clamp = (value: number) => Math.min(1, Math.max(0, value));
    return { x: clamp((event.clientX - rect.left) / rect.width), y: clamp((event.clientY - rect.top) / rect.height) };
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
    this.setState(({ drag }) => drag ? { drag: { ...drag, x1: x, y1: y } } : null);
  };

  private endDrag = () => {
    const { drag, activeField, boxes } = this.state;
    if (!drag) return;
    const box = BlFormEditor.rect(drag);
    if (box.width < 0.008 || box.height < 0.006) return this.setState({ drag: null });
    const next = { ...boxes, [activeField]: box };
    // Straight on to the next field without a box, so a form is taught in one pass down the list.
    const following = TEACHABLE_FIELDS.find((field, index) => index > TEACHABLE_FIELDS.findIndex(f => f.id === activeField) && !next[field.id]);
    this.setState({ drag: null, boxes: next, activeField: following?.id ?? activeField }, this.updatePreview);
  };

  private static rect(drag: Drag): BoxRect {
    const round = (value: number) => Math.round(value * 10000) / 10000;
    return { x: round(Math.min(drag.x0, drag.x1)), y: round(Math.min(drag.y0, drag.y1)),
      width: round(Math.abs(drag.x1 - drag.x0)), height: round(Math.abs(drag.y1 - drag.y0)) };
  }

  private removeBox(id: string) {
    this.setState(({ boxes }) => {
      const next = { ...boxes };
      delete next[id];
      return { boxes: next, activeField: id };
    }, this.updatePreview);
  }

  private save = async () => {
    this.setState({ saving: true });
    try {
      const saved = await blFormApiService.save(this.draft(), this.props.form?.id);
      Toast.success(`บันทึกฟอร์มสายเรือ ${saved.carrier} แล้ว`);
      this.props.onSaved(saved);
    } catch (error) {
      Toast.error(error, "บันทึกฟอร์มไม่สำเร็จ");
    } finally {
      if (this.mounted) this.setState({ saving: false });
    }
  };

  private renderKeywordsState() {
    const { pages } = this.state;
    const form = this.draft();
    if (!pages || !form.keywords.length) return null;
    const fits = Boolean(BlForms.taught(pages, [{ ...form, carrier: form.carrier || "-" }]));
    return fits ? <p className="flex items-center gap-1.5 text-xs text-green-700"><CircleCheck size={14} aria-hidden="true" />BL นี้มีคำเหล่านี้ครบ</p> :
      <p className="flex items-center gap-1.5 text-xs text-amber-700"><TriangleAlert size={14} aria-hidden="true" />BL นี้ไม่มีคำบางคำ ฟอร์มจะไม่ถูกใช้กับ BL นี้</p>;
  }

  private renderFields() {
    const { activeField, boxes, preview, pages } = this.state;
    return <ol className="grid gap-1" aria-label="หัวข้อที่วาดกรอบได้">
      {TEACHABLE_FIELDS.map(field => {
        const active = field.id === activeField;
        const box = boxes[field.id];
        const read = preview[field.id];
        return <li key={field.id}>
          <div className={`flex items-start gap-2 rounded-lg border px-2.5 py-2 ${active ? "border-accent bg-accent-soft" : "border-transparent hover:bg-default"}`}>
            <button type="button" className="flex min-w-0 flex-1 items-start gap-2 text-left" aria-pressed={active}
              onClick={() => this.setState({ activeField: field.id })}>
              <span aria-hidden="true" className="mt-1 size-2.5 shrink-0 rounded-[3px]" style={{ backgroundColor: box ? colorOf(field.id) : "transparent",
                outline: `1.5px solid ${colorOf(field.id)}` }} />
              <span className="grid min-w-0 gap-0.5">
                <span className="text-sm font-medium">{field.label}</span>
                <span className={`line-clamp-2 break-words text-xs ${box && pages && !read ? "text-amber-700" : "text-muted"}`}>
                  {!box ? (active ? "ลากกรอบรอบค่าของหัวข้อนี้บน BL" : "ยังไม่วาดกรอบ") :
                    !pages ? "รออ่านข้อความ…" : read || "กรอบนี้ไม่มีข้อความ"}
                </span>
              </span>
            </button>
            {box && <Button size="sm" variant="ghost" isIconOnly aria-label={`ลบกรอบ ${field.label}`} className="-my-1"
              onPress={() => this.removeBox(field.id)}><X size={14} aria-hidden="true" /></Button>}
          </div>
        </li>;
      })}
    </ol>;
  }

  render() {
    const { page, totalPages, rendering, carrier, keywordsText, boxes, drag, activeField, saving, status } = this.state;
    const form = this.draft();
    const ready = Boolean(form.carrier && form.keywords.length && Object.keys(boxes).length);
    const activeLabel = TEACHABLE_FIELDS.find(field => field.id === activeField)?.label;
    return <div className="grid min-h-0 gap-4 lg:grid-cols-[20rem_minmax(0,1fr)]">
      <div className="grid content-start gap-4">
        <Input label="ชื่อสายเรือ" value={carrier} placeholder="เช่น HMM" onChange={(value: string) => this.setState({ carrier: value })} />
        <div className="grid gap-1.5">
          <TextArea label="คำที่มีเฉพาะในฟอร์มนี้" rows={2} value={keywordsText}
            description="ระบบใช้คำเหล่านี้รู้ว่าเป็นฟอร์มนี้ เช่น ชื่อบริษัทสายเรือที่พิมพ์บนหัว BL · หนึ่งคำต่อบรรทัด"
            onChange={value => this.setState({ keywordsText: value })} />
          {this.renderKeywordsState()}
        </div>
        <div className="grid gap-2">
          <h3 className="text-sm font-semibold">กรอบของแต่ละหัวข้อ <span className="font-normal text-muted">({Object.keys(boxes).length}/{TEACHABLE_FIELDS.length})</span></h3>
          <p className="text-xs text-muted">เลือกหัวข้อ แล้วลากกรอบรอบ <b>ค่า</b> ของหัวข้อนั้นบน BL (ไม่ต้องรวมชื่อหัวข้อ) · หัวข้อที่ไม่วาด ระบบจะหาเองจากชื่อหัวข้อ</p>
          {this.renderFields()}
        </div>
        <div className="sticky bottom-0 flex justify-end gap-2 border-t border-separator bg-surface py-3">
          <Button variant="ghost" onPress={this.props.onCancel}>ยกเลิก</Button>
          <Button variant="primary" isDisabled={!ready} isPending={saving} onPress={this.save}>บันทึกฟอร์ม</Button>
        </div>
      </div>
      <div className="grid min-h-0 content-start gap-2">
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <Button size="sm" variant="ghost" isIconOnly aria-label="หน้าก่อนหน้า" isDisabled={page <= 1} onPress={() => this.goTo(page - 1)}>
            <ChevronLeft size={16} aria-hidden="true" /></Button>
          <span className="tabular-nums">หน้า {page} / {totalPages || "…"}</span>
          <Button size="sm" variant="ghost" isIconOnly aria-label="หน้าถัดไป" isDisabled={page >= totalPages} onPress={() => this.goTo(page + 1)}>
            <ChevronRight size={16} aria-hidden="true" /></Button>
          <span className="ml-auto text-xs text-muted" aria-live="polite">
            {status || (activeLabel ? `กำลังวาด: ${activeLabel}` : "")}
          </span>
        </div>
        <div ref={this.areaRef} className="relative overflow-auto rounded-lg border border-separator bg-default p-4">
          <div className="relative mx-auto w-full max-w-[60rem] bg-white shadow-sm">
            <canvas ref={this.canvasRef} className="block h-auto w-full" aria-label={`หน้า ${page} ของ BL`} />
            {rendering && <div className="absolute inset-0 grid place-items-center bg-white/60"><Spinner size="lg" /></div>}
            <div className="absolute inset-0 cursor-crosshair touch-none select-none" role="application"
              aria-label={`ลากเพื่อวาดกรอบ ${activeLabel ?? ""}`}
              onPointerDown={this.startDrag} onPointerMove={this.moveDrag} onPointerUp={this.endDrag} onPointerCancel={() => this.setState({ drag: null })}>
              {Object.entries(boxes).map(([id, box]) => <div key={id} className="pointer-events-none absolute rounded-[2px] border-2"
                style={{ left: percent(box.x), top: percent(box.y), width: percent(box.width), height: percent(box.height),
                  borderColor: colorOf(id), backgroundColor: `${colorOf(id)}${id === activeField ? "33" : "14"}` }}>
                <span className="absolute -top-4 left-0 whitespace-nowrap rounded-sm px-1 text-[10px] font-medium leading-4 text-white"
                  style={{ backgroundColor: colorOf(id) }}>{TEACHABLE_FIELDS.find(field => field.id === id)?.label}</span>
              </div>)}
              {drag && (() => {
                const box = BlFormEditor.rect(drag);
                return <div className="pointer-events-none absolute border-2 border-dashed"
                  style={{ left: percent(box.x), top: percent(box.y), width: percent(box.width), height: percent(box.height), borderColor: colorOf(activeField) }} />;
              })()}
            </div>
          </div>
        </div>
      </div>
    </div>;
  }
}
