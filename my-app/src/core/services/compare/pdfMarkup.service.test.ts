import { afterEach, describe, expect, it, vi } from "vitest";
import { PDFDocument } from "pdf-lib";
import { drawPdfMarkup, exportMarkedPdf, layoutPdfNote, overlayPlacement } from "./pdfMarkup.service";

describe("PDF markup export", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("keeps note wrapping stable during movement and clamps its full bounds to the page", () => {
    const ctx = { measureText: (text: string) => ({ width: text.length * 6 }) } as unknown as CanvasRenderingContext2D;
    const text = "Correction note ".repeat(10);
    const initial = layoutPdfNote(ctx, 400, 500, { text, x: 0.1, y: 0.2 });
    const moved = layoutPdfNote(ctx, 400, 500, { text, x: 1, y: 1 });
    expect(moved.lines).toEqual(initial.lines);
    expect(moved.fontSize).toBe(initial.fontSize);
    expect(moved.rect.x + moved.rect.width).toBeCloseTo(1);
    expect(moved.rect.y + moved.rect.height).toBeCloseTo(1);
    expect(layoutPdfNote(ctx, 400, 500, { text, x: -1, y: -1 }).rect).toMatchObject({ x: 0, y: 0 });
  });

  it("shows an insertion marker when a word is missing within a changed line", () => {
    const ctx = { scale: vi.fn(), fillRect: vi.fn() };
    const canvas = { getContext: () => ctx } as unknown as HTMLCanvasElement;
    drawPdfMarkup(canvas, 200, 300, [{ id: "1-0", difference: {
      page: 1, line: 1, kind: "changed", main: "Total 10 VAT", other: "Total 10", mainParts: [], otherParts: [],
      otherRects: [], anchor: { x: 0.2, y: 0.3 },
    } }]);
    expect(ctx.fillRect).toHaveBeenCalledWith(40, 90, 10, 3);
  });

  it.each([
    [0, 10, 20, 200, 300], [90, 210, 20, 300, 200],
    [180, 210, 320, 200, 300], [270, 10, 320, 300, 200],
  ])("positions an overlay on a cropped page rotated %i degrees", (rotation, x, y, width, height) => {
    expect(overlayPlacement({ x: 10, y: 20, width: 200, height: 300 }, rotation))
      .toMatchObject({ x, y, width, height, rotate: { angle: rotation } });
  });

  it("exports an additional image layer while retaining page size, rotation, and original content", async () => {
    const original = await PDFDocument.create();
    const page = original.addPage([200, 300]);
    page.drawText("Original document");
    page.setCropBox(10, 20, 180, 260);
    page.setRotation(overlayPlacement(page.getCropBox(), 90).rotate);
    const originalBytes = await original.save();
    const context = { scale: vi.fn(), fillRect: vi.fn(), fillText: vi.fn(), measureText: () => ({ width: 10 }) };
    const canvas = { width: 0, height: 0, getContext: () => context,
      toDataURL: () => "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=" };
    vi.stubGlobal("document", { fonts: { ready: Promise.resolve() }, createElement: () => canvas });
    const file = { arrayBuffer: async () => originalBytes.buffer } as File;
    const bytes = await exportMarkedPdf(file, [{ id: "1-0", difference: {
      page: 1, line: 1, kind: "changed", main: "10", other: "20", mainParts: [], otherParts: [],
      otherRects: [{ x: 0.1, y: 0.2, width: 0.3, height: 0.05 }],
    }, note: { text: "ควรเป็น 10", x: 0.1, y: 0.3 } }], () => {});
    const exported = await PDFDocument.load(bytes);
    expect(exported.getPageCount()).toBe(1);
    expect(exported.getPage(0).getSize()).toEqual({ width: 200, height: 300 });
    expect(exported.getPage(0).getCropBox()).toEqual({ x: 10, y: 20, width: 180, height: 260 });
    expect(exported.getPage(0).getRotation().angle).toBe(90);
    expect(exported.getPage(0).node.Contents()?.toString()).not.toBe(page.node.Contents()?.toString());
    expect(context.fillText).toHaveBeenCalledWith("ควรเป็น 10", 26, 54);
    expect(canvas.width).toBe(0);
  });
});
