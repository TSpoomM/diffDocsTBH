"use client";

import type { PDFDocumentProxy } from "pdfjs-dist";
import type { PageResultModel } from "@/core/models/compare/pageResult.model";
import type { PdfMarkup } from "@/core/models/compare/pdfMarkup.model";
import type { PageRect } from "@/core/models/compare/ocrPage.model";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button, TextArea, Toast } from "@/components/ui";
import { drawPdfMarkup, exportMarkedPdf } from "@/core/services/compare/pdfMarkup.service";

function SourcePdfPreview({ file, pageNumber, onPageCount }: {
  file: File; pageNumber: number; onPageCount: (count: number) => void;
}) {
  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null);
  const [readyPage, setReadyPage] = useState(0);
  const [error, setError] = useState("");
  // Failures show as a toast with their cause (see Toast.error).
  useEffect(() => { if (error) Toast.error(new Error(error), "ทำรายการกับ PDF ไม่สำเร็จ"); }, [error]);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let disposed = false;
    let task: ReturnType<typeof import("pdfjs-dist").getDocument> | undefined;
    void (async () => {
      const pdfjs = await import("pdfjs-dist");
      pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
      const data = await file.arrayBuffer();
      if (disposed) return;
      task = pdfjs.getDocument({ data });
      const doc = await task.promise;
      if (!disposed) { setPdf(doc); onPageCount(doc.numPages); }
    })().catch((cause: unknown) => {
      if (!disposed) setError(cause instanceof Error ? cause.message : String(cause));
    });
    return () => { disposed = true; void task?.destroy(); };
  }, [file, onPageCount]);
  useEffect(() => {
    if (!pdf || pageNumber > pdf.numPages) return;
    let disposed = false;
    let render: ReturnType<Awaited<ReturnType<PDFDocumentProxy["getPage"]>>["render"]> | undefined;
    void (async () => {
      const page = await pdf.getPage(pageNumber);
      if (disposed || !canvasRef.current) return;
      const canvas = canvasRef.current;
      const viewport = page.getViewport({ scale: 2 });
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      render = page.render({ canvas, viewport });
      await render.promise;
      if (!disposed) setReadyPage(pageNumber);
    })().catch((cause: unknown) => {
      if (!disposed) setError(cause instanceof Error ? cause.message : String(cause));
    });
    return () => { disposed = true; render?.cancel(); };
  }, [pdf, pageNumber]);
  return <section className="min-w-0" aria-label="PDF ต้นฉบับ">
    <h3 className="mb-1 font-semibold">PDF ต้นฉบับ</h3>
    <p className="mb-2 truncate text-xs text-muted" title={file.name}>{file.name}</p>
    <div className="overflow-auto rounded border border-separator bg-gray-200 p-2">
      {pdf && pageNumber > pdf.numPages ? <p className="flex min-h-64 items-center justify-center text-sm text-gray-700">ไม่มีหน้า {pageNumber} ในไฟล์นี้</p> : <>
        <canvas ref={canvasRef} aria-label={`PDF ต้นฉบับ หน้า ${pageNumber}`} className="block h-auto w-full bg-white" />
        {readyPage !== pageNumber ? <p role="status" className="text-sm text-gray-700">กำลังแสดงหน้า PDF…</p> : null}
      </>}
    </div>
  </section>;
}

export function PdfMarkupEditor({ mainFile, file, results }: { mainFile: File; file: File; results: PageResultModel[] }) {
  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null);
  const [pageNumber, setPageNumber] = useState(1);
  const [mainPageCount, setMainPageCount] = useState(0);
  const onMainPageCount = useCallback((count: number) => setMainPageCount(count), []);
  const [ready, setReady] = useState<{ page: number; width: number; height: number } | null>(null);
  const [markups, setMarkups] = useState<PdfMarkup[]>(() => results.flatMap((result) =>
    result.differences.filter((difference) => difference.otherPageExists).map((difference, index) => ({
      id: `${result.page}-${index}`, difference,
    })),
  ));
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [placing, setPlacing] = useState(false);
  const [noteRects, setNoteRects] = useState<{ id: string; rect: PageRect }[]>([]);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const pageContainer = useRef<HTMLDivElement>(null);
  const drag = useRef<{ id: string; pointerId: number; clientX: number; clientY: number;
    x: number; y: number; width: number; height: number } | null>(null);
  const [error, setError] = useState("");
  // Failures show as a toast with their cause (see Toast.error).
  useEffect(() => { if (error) Toast.error(new Error(error), "ทำรายการกับ PDF ไม่สำเร็จ"); }, [error]);
  const [exporting, setExporting] = useState(false);
  const [status, setStatus] = useState("");
  const pageCanvas = useRef<HTMLCanvasElement>(null);
  const overlayCanvas = useRef<HTMLCanvasElement>(null);
  const currentMarkups = markups.filter((markup) => markup.difference.page === pageNumber);
  const selected = currentMarkups.find((markup) => markup.id === selectedId);

  useEffect(() => {
    let disposed = false;
    let task: ReturnType<typeof import("pdfjs-dist").getDocument> | undefined;
    void (async () => {
      const pdfjs = await import("pdfjs-dist");
      pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
      const data = await file.arrayBuffer();
      if (disposed) return;
      task = pdfjs.getDocument({ data });
      const doc = await task.promise;
      if (!disposed) setPdf(doc);
    })().catch((cause: unknown) => {
      if (!disposed) setError(cause instanceof Error ? cause.message : String(cause));
    });
    return () => { disposed = true; void task?.destroy(); };
  }, [file]);

  useEffect(() => {
    if (!pdf || pageNumber > pdf.numPages) return;
    let disposed = false;
    let render: ReturnType<Awaited<ReturnType<PDFDocumentProxy["getPage"]>>["render"]> | undefined;
    void (async () => {
      const page = await pdf.getPage(pageNumber);
      if (disposed || !pageCanvas.current) return;
      const base = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: 2 });
      const canvas = pageCanvas.current;
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      render = page.render({ canvas, viewport });
      await render.promise;
      if (!disposed) setReady({ page: pageNumber, width: base.width, height: base.height });
    })().catch((cause: unknown) => {
      if (!disposed) setError(cause instanceof Error ? cause.message : String(cause));
    });
    return () => { disposed = true; render?.cancel(); drag.current = null; };
  }, [pdf, pageNumber]);

  useEffect(() => {
    if (ready?.page !== pageNumber || !overlayCanvas.current) return;
    const frame = requestAnimationFrame(() => {
      if (overlayCanvas.current) setNoteRects(drawPdfMarkup(overlayCanvas.current, ready.width, ready.height,
        markups.filter((markup) => markup.difference.page === pageNumber)));
    });
    return () => cancelAnimationFrame(frame);
  }, [ready, pageNumber, markups]);

  const updateNote = (text: string) => {
    if (!selected) return;
    setMarkups((items) => items.map((item) => item.id === selected.id ? {
      ...item, note: { ...(item.note ?? item.difference.anchor ?? { x: 0.05, y: 0.05 }), text },
    } : item));
  };

  const download = async () => {
    setExporting(true);
    setError("");
    try {
      const bytes = await exportMarkedPdf(file, markups, setStatus);
      const url = URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type: "application/pdf" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = `${file.name.replace(/\.pdf$/i, "")}-marked.pdf`;
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally { setExporting(false); setStatus(""); }
  };

  const isReady = ready?.page === pageNumber;
  const totalPages = Math.max(mainPageCount, pdf?.numPages ?? 0);
  const moveNote = (id: string, x: number, y: number) => {
    if (exporting) return;
    setMarkups((items) => items.map((item) => item.id === id && item.note ? {
      ...item, note: { ...item.note, x, y },
    } : item));
  };
  return (
    <section className="flex flex-col gap-3 rounded-xl border border-separator bg-surface p-4" aria-label="เขียนข้อความกำกับ PDF">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-semibold">เทียบ PDF ต้นฉบับกับไฟล์ที่นำมาเทียบ</h2>
          <p className="text-sm text-muted">เลือกจุดที่ต่างเพื่อพิมพ์ข้อความ แล้วลากข้อความสีแดงบน PDF เพื่อย้ายตำแหน่งได้ทันที</p>
        </div>
        <Button onPress={download} isDisabled={!pdf || exporting} variant="primary">
          {exporting ? "กำลังบันทึก…" : "ดาวน์โหลด PDF พร้อมข้อความ"}
        </Button>
      </div>
        {status ? <p role="status" className="text-sm text-muted">{status}</p> : null}
      <div className="flex items-center gap-3">
        <Button isDisabled={!pdf || pageNumber <= 1 || exporting} onPress={() => { setPageNumber(pageNumber - 1); setPlacing(false); }}>ก่อนหน้า</Button>
        <span>หน้า {pageNumber} / {totalPages || "…"}</span>
        <Button isDisabled={!pdf || pageNumber >= totalPages || exporting} onPress={() => { setPageNumber(pageNumber + 1); setPlacing(false); }}>ถัดไป</Button>
        <span className="text-xs text-muted">เปลี่ยนหน้าพร้อมกันทั้งสองไฟล์</span>
      </div>
      <div className="grid items-start gap-4 sm:grid-cols-2">
        <SourcePdfPreview file={mainFile} pageNumber={pageNumber} onPageCount={onMainPageCount} />
        <section className="min-w-0" aria-label="PDF ที่นำมาเทียบ">
          <h3 className="mb-1 font-semibold">PDF ที่นำมาเทียบ</h3>
          <p className="mb-2 truncate text-xs text-muted" title={file.name}>{file.name}</p>
        <div className="overflow-auto rounded border border-separator bg-gray-200 p-2">
          {pdf && pageNumber > pdf.numPages ? <p className="flex min-h-64 items-center justify-center text-sm text-gray-700">ไม่มีหน้า {pageNumber} ในไฟล์นี้</p> :
          <div ref={pageContainer} className={`relative bg-white ${placing ? "cursor-crosshair" : ""}`}>
            <canvas ref={pageCanvas} aria-label={`PDF ที่นำมาเทียบ หน้า ${pageNumber}`} className="block h-auto w-full" />
            {isReady ? <>
              <canvas ref={overlayCanvas} className="pointer-events-none absolute inset-0 h-full w-full" />
              {placing && selected ? <button type="button" aria-label="คลิกเพื่อวางข้อความบน PDF"
                className="absolute inset-0 z-20 cursor-crosshair border-2 border-blue-500"
                onClick={(event) => {
                  const box = event.currentTarget.getBoundingClientRect();
                  const x = Math.max(0, Math.min(0.9, (event.clientX - box.left) / box.width));
                  const y = Math.max(0, Math.min(0.95, (event.clientY - box.top) / box.height));
                  setMarkups((items) => items.map((item) => item.id === selected.id ? {
                    ...item, note: { text: item.note?.text ?? "", x, y },
                  } : item));
                  setPlacing(false);
                }} /> : currentMarkups.flatMap((markup, index) => {
                  const rects = markup.difference.otherRects ?? [];
                  const anchor = markup.difference.anchor;
                  const targets = rects.length ? rects : anchor ? [{ ...anchor, width: 0.025, height: 0.015 }] : [];
                  return targets.map((rect, rectIndex) => <button type="button" key={`${markup.id}-${rectIndex}`}
                    aria-label={`จุดที่ต่าง ${index + 1}: ${markup.difference.other || markup.difference.main}`}
                    title={`จุดที่ต่าง ${index + 1} — คลิกเพื่อเพิ่มข้อความ`}
                    className={`absolute min-h-2 min-w-2 cursor-pointer border hover:border-blue-600 ${selectedId === markup.id ? "border-blue-600" : "border-transparent"}`}
                    style={{ left: `${rect.x * 100}%`, top: `${rect.y * 100}%`, width: `${rect.width * 100}%`, height: `${rect.height * 100}%` }}
                    onClick={() => { setSelectedId(markup.id); setPlacing(false); }} />);
                })}
              {noteRects.map(({ id, rect }) => <button type="button" key={id}
                aria-label={`ลากข้อความกำกับ: ${currentMarkups.find((markup) => markup.id === id)?.note?.text ?? ""}`}
                title="ลากเพื่อย้ายข้อความ หรือใช้ปุ่มลูกศร" disabled={exporting || placing}
                className={`absolute z-10 min-h-3 min-w-3 touch-none select-none rounded-sm border hover:border-red-500 focus-visible:outline-2 focus-visible:outline-red-500 ${selectedId === id ? "border-red-500/60" : "border-transparent"} ${draggingId === id ? "cursor-grabbing" : "cursor-grab"}`}
                style={{ left: `${rect.x * 100}%`, top: `${rect.y * 100}%`, width: `${rect.width * 100}%`, height: `${rect.height * 100}%` }}
                onPointerDown={(event) => {
                  if (event.button !== 0) return;
                  event.preventDefault();
                  setSelectedId(id);
                  event.currentTarget.focus();
                  event.currentTarget.setPointerCapture(event.pointerId);
                  drag.current = { id, pointerId: event.pointerId, clientX: event.clientX, clientY: event.clientY,
                    x: rect.x, y: rect.y, width: rect.width, height: rect.height };
                  setDraggingId(id);
                }}
                onPointerMove={(event) => {
                  const start = drag.current;
                  if (!start || start.id !== id || start.pointerId !== event.pointerId || !pageContainer.current) return;
                  const box = pageContainer.current.getBoundingClientRect();
                  moveNote(id, Math.max(0, Math.min(1 - start.width, start.x + (event.clientX - start.clientX) / box.width)),
                    Math.max(0, Math.min(1 - start.height, start.y + (event.clientY - start.clientY) / box.height)));
                }}
                onPointerUp={(event) => {
                  if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
                  drag.current = null; setDraggingId(null);
                }}
                onLostPointerCapture={() => { drag.current = null; setDraggingId(null); }}
                onPointerCancel={() => { drag.current = null; setDraggingId(null); }}
                onKeyDown={(event) => {
                  const directions: Record<string, [number, number]> = {
                    ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1],
                  };
                  const direction = directions[event.key];
                  if (!direction || !ready) return;
                  event.preventDefault();
                  const step = event.shiftKey ? 10 : 2;
                  moveNote(id, Math.max(0, Math.min(1 - rect.width, rect.x + direction[0] * step / ready.width)),
                    Math.max(0, Math.min(1 - rect.height, rect.y + direction[1] * step / ready.height)));
                }} />)}
            </> : <p role="status">กำลังแสดงหน้า PDF…</p>}
          </div>}
        </div>
        </section>
      </div>
      <div className="grid gap-4 rounded-lg border border-separator p-3 md:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-3">
          <p className="text-sm font-semibold">จุดที่ต่างในหน้านี้ ({currentMarkups.length})</p>
          <div className="flex max-h-64 flex-col gap-2 overflow-auto">
            {currentMarkups.map((markup, index) => <Button key={markup.id} variant="ghost" fullWidth
              aria-current={selectedId === markup.id || undefined}
              className={`h-auto flex-col items-start justify-start gap-0.5 whitespace-normal rounded border p-2 text-left text-sm font-normal ${selectedId === markup.id ? "border-blue-500 bg-blue-500/10" : "border-separator"}`}
              onPress={() => { setSelectedId(markup.id); setPlacing(false); }}>
              <span className="font-semibold">{index + 1}. {markup.difference.kind === "missing" ? "ข้อความขาด" : "ข้อความต่าง"}</span>
              <span className="block break-words">ไฟล์เทียบ: {markup.difference.other || "ไม่มีข้อความนี้"}</span>
              <span className="block break-words text-muted">ต้นฉบับ: {markup.difference.main || "ไม่มีข้อความนี้"}</span>
              {markup.note?.text ? <span className="block break-words text-red-600">ข้อความกำกับ: {markup.note.text}</span> : null}
            </Button>)}
          </div>
        </div>
        <div className="flex flex-col gap-3">
          {selected ? <>
            <TextArea label="ข้อความที่ต้องการให้แก้เป็น" rows={4} maxLength={2000} value={selected.note?.text ?? ""}
              isDisabled={exporting} onChange={updateNote} placeholder="เช่น ควรเป็น 1,500 บาท" />
            <Button isDisabled={exporting || !isReady} onPress={() => setPlacing(!placing)}>
              {placing ? "ยกเลิกการเลือกตำแหน่ง" : "เลือกตำแหน่งวางข้อความ"}
            </Button>
            <p className="text-xs text-muted">{placing ? "คลิกบนหน้า PDF เพื่อวางข้อความตรงตำแหน่งที่ต้องการ" : "ลากข้อความสีแดงบน PDF เพื่อย้ายตำแหน่ง หรือเลือกข้อความแล้วใช้ปุ่มลูกศร (Shift + ลูกศร เพื่อเลื่อนเร็วขึ้น)"}</p>
          </> : <p className="text-sm text-muted">เลือกไฮไลต์บน PDF หรือเลือกรายการเพื่อเพิ่มข้อความ</p>}
        </div>
      </div>
      {results.some((result) => result.otherConfidence === null) ?
        <p className="text-sm text-muted">หน้าที่ขาดทั้งหน้าในไฟล์เทียบจะแสดงในรายการด้านล่าง</p> : null}
    </section>
  );
}
