import type { OcrPageModel } from "@/core/models/compare/ocrPage.model";
import type {
  DifferenceModel,
  PageResultModel,
  WordPartModel,
} from "@/core/models/compare/pageResult.model";

import { diffArrays, diffWords } from "diff";

type Line = { text: string; line: number };

/** Compares two OCR'd documents page by page (page N against page N). */
export class ComparerService {
  compare(main: OcrPageModel[], other: OcrPageModel[]): PageResultModel[] {
    const total = Math.max(main.length, other.length);
    const results: PageResultModel[] = [];

    for (let i = 0; i < total; i++) {
      results.push({
        page: i + 1,
        mainConfidence: main[i]?.confidence ?? null,
        otherConfidence: other[i]?.confidence ?? null,
        differences: this.comparePage(
          i + 1,
          main[i]?.text ?? "",
          other[i]?.text ?? "",
          other[i],
        ),
      });
    }

    return results;
  }

  private toLines(text: string): Line[] {
    return text
      .split(/\r?\n/)
      .map((raw, i) => ({ text: raw.replace(/\s+/g, " ").trim(), line: i + 1 }))
      .filter((l) => l.text.length > 0);
  }

  private wordParts(main: string, other: string) {
    const mainParts: WordPartModel[] = [];
    const otherParts: WordPartModel[] = [];

    for (const part of diffWords(main, other)) {
      if (!part.added) {
        mainParts.push({ value: part.value, changed: !!part.removed });
      }
      if (!part.removed) {
        otherParts.push({ value: part.value, changed: !!part.added });
      }
    }

    return { mainParts, otherParts };
  }

  private comparePage(
    page: number,
    mainText: string,
    otherText: string,
    otherPage?: OcrPageModel,
  ): DifferenceModel[] {
    const main = this.toLines(mainText);
    const other = this.toLines(otherText);
    const changes = diffArrays(
      main.map((l) => l.text),
      other.map((l) => l.text),
    );

    const diffs: DifferenceModel[] = [];
    let mainIdx = 0;
    let otherIdx = 0;

    const location = (index: number, parts: WordPartModel[], missing = false) => {
      const line = otherPage?.lines?.[(other[index]?.line ?? 1) - 1];
      let offset = 0;
      const ranges = parts.flatMap((part) => {
        const start = offset;
        offset += part.value.length;
        return part.changed ? [{ start, end: offset }] : [];
      });
      const otherRects = missing ? [] : (line?.words ?? [])
        .filter((word) => ranges.some((range) => word.start < range.end && word.end > range.start))
        .map((word) => word.rect);
      const rect = otherRects[0] ?? line?.rect;
      return { otherRects, otherPageExists: !!otherPage,
        anchor: rect ? { x: rect.x, y: Math.min(0.95, rect.y + rect.height + 0.008) } : { x: 0.05, y: 0.05 } };
    };

    for (let i = 0; i < changes.length; i++) {
      const change = changes[i];

      if (!change.added && !change.removed) {
        mainIdx += change.value.length;
        otherIdx += change.value.length;
        continue;
      }

      // A removed block directly followed by an added block is a replacement:
      // pair the lines up so we can point at the exact words that differ.
      const removed = change.removed ? change.value : [];
      let added = change.added ? change.value : [];

      if (change.removed && changes[i + 1]?.added) {
        added = changes[++i].value;
      }

      const paired = Math.min(removed.length, added.length);

      for (let k = 0; k < paired; k++) {
        const parts = this.wordParts(removed[k], added[k]);
        diffs.push({
          page,
          line: main[mainIdx + k].line,
          kind: "changed",
          main: removed[k],
          other: added[k],
          ...parts,
          ...location(otherIdx + k, parts.otherParts),
        });
      }
      for (let k = paired; k < removed.length; k++) {
        diffs.push({
          page,
          line: main[mainIdx + k].line,
          kind: "missing",
          main: removed[k],
          other: "",
          mainParts: [{ value: removed[k], changed: true }],
          otherParts: [],
          ...location(Math.min(otherIdx + added.length, other.length - 1), [], true),
        });
      }
      for (let k = paired; k < added.length; k++) {
        const anchor = main[Math.max(mainIdx + removed.length - 1, 0)];

        diffs.push({
          page,
          line: anchor?.line ?? 1,
          kind: "extra",
          main: "",
          other: added[k],
          mainParts: [],
          otherParts: [{ value: added[k], changed: true }],
          ...location(otherIdx + k, [{ value: added[k], changed: true }]),
        });
      }

      mainIdx += removed.length;
      otherIdx += added.length;
    }

    return diffs;
  }
}
