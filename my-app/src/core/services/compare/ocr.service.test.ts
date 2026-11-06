import { afterEach, describe, expect, it, vi } from "vitest";
import { OcrService } from "./ocr.service";

const { getDocument } = vi.hoisted(() => ({ getDocument: vi.fn() }));
vi.mock("pdfjs-dist", () => ({ GlobalWorkerOptions: {}, getDocument }));

describe("OcrService cleanup", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("requests word boxes and stores normalized page coordinates with text offsets", async () => {
    const canvas = { width: 0, height: 0 };
    vi.stubGlobal("document", { createElement: () => canvas });
    const bbox = { x0: 2, y0: 3, x1: 12, y1: 9 };
    const recognize = vi.fn().mockResolvedValue({ data: { text: "raw text", confidence: 92,
      blocks: [{ paragraphs: [{ lines: [{ bbox, words: [
        { text: "Total", bbox }, { text: "20", bbox: { x0: 14, y0: 3, x1: 18, y1: 9 } },
      ] }] }] }],
    } });
    getDocument.mockReturnValue({ promise: Promise.resolve({ numPages: 1, getPage: async () => ({
      getViewport: () => ({ width: 20, height: 30 }), render: () => ({ promise: Promise.resolve() }), cleanup: vi.fn(),
    }) }), destroy: vi.fn().mockResolvedValue(undefined) });
    const service = new OcrService();
    (service as unknown as { worker: object }).worker = { recognize };
    const [result] = await service.recognizePdf({ arrayBuffer: async () => new ArrayBuffer(0) } as File, () => {});
    expect(recognize).toHaveBeenCalledWith(canvas, {}, { blocks: true });
    expect(result.text).toBe("Total 20");
    expect(result.lines?.[0].words[1]).toEqual({ text: "20", start: 6, end: 8,
      rect: { x: 0.7, y: 0.1, width: 0.2, height: 0.2 } });
  });

  it("destroys the PDF task when loading fails", async () => {
    const destroy = vi.fn().mockResolvedValue(undefined);
    getDocument.mockReturnValue({ promise: Promise.reject(new Error("load failed")), destroy });
    const service = new OcrService();
    (service as unknown as { worker: object }).worker = {};
    const file = { arrayBuffer: async () => new ArrayBuffer(0) } as File;

    await expect(service.recognizePdf(file, () => {})).rejects.toThrow("load failed");
    expect(destroy).toHaveBeenCalledOnce();
  });

  it("renders only requested PDF pages and preserves their original page numbers", async () => {
    const canvas = { width: 0, height: 0 };
    vi.stubGlobal("document", { createElement: () => canvas });
    const getPage = vi.fn(async () => ({
      getViewport: () => ({ width: 20, height: 30 }),
      render: () => ({ promise: Promise.resolve() }),
      cleanup: vi.fn(),
    }));
    getDocument.mockReturnValue({ promise: Promise.resolve({ numPages: 3, getPage }),
      destroy: vi.fn().mockResolvedValue(undefined) });
    const service = new OcrService();
    (service as unknown as { worker: object }).worker = {
      recognize: vi.fn().mockResolvedValue({ data: { text: "Cargo", confidence: 90, blocks: [] } }),
    };
    const progress = vi.fn();

    const pages = await service.recognizePdf({ arrayBuffer: async () => new ArrayBuffer(0) } as File,
      progress, [2]);

    expect(getPage).toHaveBeenCalledExactlyOnceWith(2);
    expect(pages.map(page => page.page)).toEqual([2]);
    expect(progress).toHaveBeenCalledWith({ page: 2, totalPages: 3, status: "recognizing" });
  });

  it.each(["render", "recognize"])("releases page, canvas, and PDF document when %s fails", async (stage) => {
    const canvas = { width: 0, height: 0 };
    vi.stubGlobal("document", { createElement: () => canvas });
    const cleanup = vi.fn();
    const destroy = vi.fn().mockResolvedValue(undefined);
    const page = {
      getViewport: () => ({ width: 20, height: 30 }),
      render: () => ({ promise: stage === "render" ? Promise.reject(new Error("render failed")) : Promise.resolve() }),
      cleanup,
    };
    getDocument.mockReturnValue({ promise: Promise.resolve({ numPages: 1, getPage: async () => page }), destroy });
    const service = new OcrService();
    (service as unknown as { worker: { recognize: ReturnType<typeof vi.fn> } }).worker = {
      recognize: vi.fn().mockRejectedValue(new Error("recognize failed")),
    };
    const file = { arrayBuffer: async () => new ArrayBuffer(0) } as File;

    await expect(service.recognizePdf(file, () => {})).rejects.toThrow(`${stage} failed`);
    expect(canvas).toEqual({ width: 0, height: 0 });
    expect(cleanup).toHaveBeenCalledOnce();
    expect(destroy).toHaveBeenCalledOnce();
  });
});
