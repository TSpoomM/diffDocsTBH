import { afterEach, describe, expect, it, vi } from "vitest";
import { degrees, PDFDocument } from "pdf-lib";
import { BlTextOverlayService } from "./blTextOverlay.service";

describe("BL text overlay export", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("adds an editable note as a new PDF layer on its selected page", async () => {
    const original = await PDFDocument.create();
    original.addPage([200, 300]).drawText("Original BL text");
    const second = original.addPage([200, 300]);
    second.setCropBox(10, 20, 180, 260);
    second.setRotation(degrees(90));
    const source = await original.save();
    const fillText = vi.fn();
    const canvas = { width: 0, height: 0,
      getContext: () => ({ scale: vi.fn(), fillRect: vi.fn(), fillText,
        measureText: (text: string) => ({ width: text.length * 6 }) }),
      toDataURL: () => "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=",
    };
    vi.stubGlobal("document", { fonts: { ready: Promise.resolve() }, createElement: () => canvas });
    const file = { arrayBuffer: async () => source.buffer } as File;
    const result = await new BlTextOverlayService().export(file,
      [{ id: "note", page: 2, text: "Corrected", x: 0.25, y: 0.5 }]);
    const pdf = await PDFDocument.load(result);
    expect(pdf.getPageCount()).toBe(2);
    expect(pdf.getPage(0).node.Contents()?.toString()).toBe(original.getPage(0).node.Contents()?.toString());
    expect(pdf.getPage(1).getRotation().angle).toBe(90);
    expect(pdf.getPage(1).getCropBox()).toEqual({ x: 10, y: 20, width: 180, height: 260 });
    expect(fillText).toHaveBeenCalledWith("Corrected", 65, 90);
    expect(canvas.width).toBe(0);
  });
});
