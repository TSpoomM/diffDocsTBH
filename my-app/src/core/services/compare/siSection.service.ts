import type { OcrPageModel } from "@/core/models/compare/ocrPage.model";
import type { SiSection } from "@/core/models/compare/siBl.model";

type Item = NonNullable<OcrPageModel["textItems"]>[number];

/** Finds column headings in SI from the text layer, with a limited OCR fallback. */
export class SiSectionService {
  private static readonly HEADING_WORDS = /\b(MARKS?|DESC(?:RIPTION)?|GOODS|WEIGHT|QTY|QUANTITY|CONTAINERS?|PACKAGES?)\b/i;

  private static labelFont(items: Item[]): string | null {
    const counts = new Map<string, number>();
    for (const item of items) {
      if (item.fontName && /:\s*$/.test(item.text.trim())) {
        counts.set(item.fontName, (counts.get(item.fontName) ?? 0) + 1);
      }
    }
    return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  }

  private static normalize(value: string): string {
    return value.toUpperCase().replace(/[^A-Z0-9]+/g, " ").trim().replace(/\s+/g, " ");
  }

  private static matchScore(expected: string, found: string): number {
    const a = this.normalize(expected);
    const b = this.normalize(found);
    if (!a || !b) return 0;
    if (a === b) return 1;
    if (a.length >= 4 && b.length >= 4 &&
      (` ${a} `.includes(` ${b} `) || ` ${b} `.includes(` ${a} `))) return 0.88;
    const expectedWords = a.split(" ");
    const foundWords = b.split(" ");
    const matched = expectedWords.filter(word => foundWords.some(candidate =>
      word === candidate || (Math.min(word.length, candidate.length) >= 4 &&
        (word.startsWith(candidate) || candidate.startsWith(word))))).length;
    if (matched === expectedWords.length && matched > 0 && a.length >= 4) return 0.76;
    const previous = Array.from({ length: b.length + 1 }, (_, index) => index);
    for (let i = 1; i <= a.length; i++) {
      let diagonal = previous[0];
      previous[0] = i;
      for (let j = 1; j <= b.length; j++) {
        const above = previous[j];
        previous[j] = Math.min(previous[j] + 1, previous[j - 1] + 1,
          diagonal + (a[i - 1] === b[j - 1] ? 0 : 1));
        diagonal = above;
      }
    }
    return 1 - previous[b.length] / Math.max(a.length, b.length);
  }

  private static headingCandidates(items: Item[], font: string | null, expected: string[]): Item[] {
    return items.filter(item => {
      const text = item.text.trim();
      if (!/^[A-Z][A-Z\s/&().-]{2,49}$/.test(text) || item.y > 0.8 || (item.width ?? 0) > 0.4) return false;
      return font ? item.fontName === font : this.HEADING_WORDS.test(text) ||
        expected.some(label => this.matchScore(label, text) >= 0.72);
    });
  }

  private static rows(items: Item[]): Item[][] {
    const rows: Item[][] = [];
    for (const item of [...items].sort((a, b) => a.y - b.y || a.x - b.x)) {
      const row = rows.find(group => Math.abs(group[0].y - item.y) < 0.006);
      if (row) row.push(item);
      else rows.push([item]);
    }
    return rows.filter(row => row.length >= 2 &&
      Math.max(...row.map(item => item.x)) - Math.min(...row.map(item => item.x)) > 0.2);
  }

  private static contentLines(items: Item[], left: number, right: number, top: number, bottom: number): string[] {
    const content = items.filter(item => item.x >= left && item.x < right &&
      item.y > top + 0.008 && item.y < bottom && /[\p{L}\p{N}]/u.test(item.text) &&
      !/^[-=\s]{20,}$/.test(item.text.trim()));
    const lines: Item[][] = [];
    for (const item of [...content].sort((a, b) => a.y - b.y || a.x - b.x)) {
      const line = lines.find(group => Math.abs(group[0].y - item.y) < 0.004);
      if (line) line.push(item);
      else lines.push([item]);
    }
    return lines.map(line => line.sort((a, b) => a.x - b.x).map(item => item.text.trim()).join(" "));
  }

  detect(pages: OcrPageModel[], expectedHeadings: string[] = []): SiSection[] {
    const detected = pages.flatMap(page => {
      const items = page.textItems ?? [];
      const font = SiSectionService.labelFont(items);
      let rows = SiSectionService.rows(SiSectionService.headingCandidates(items, font, expectedHeadings));
      if (!rows.length && font) {
        rows = SiSectionService.rows(SiSectionService.headingCandidates(items, null, expectedHeadings));
      }
      if (!rows.length && expectedHeadings.length) {
        rows = SiSectionService.headingCandidates(items, font, expectedHeadings)
          .filter(item => expectedHeadings.some(label => SiSectionService.matchScore(label, item.text) >= 0.72))
          .map(item => [item]);
      }
      const separators = items.filter(item => (item.width ?? 0) > 0.6 &&
        /^[-=\s]{20,}$/.test(item.text.trim())).map(item => item.y).sort((a, b) => a - b);
      return rows.flatMap((row, rowIndex) => {
        const ordered = [...row].sort((a, b) => a.x - b.x);
        const y = Math.min(...ordered.map(item => item.y));
        const nextRowY = rows[rowIndex + 1]?.[0].y ?? 1;
        const bottom = Math.min(nextRowY, separators.find(value => value > y + 0.05) ?? 1);
        return ordered.map((item, index) => {
          const left = index === 0 ? 0 : (ordered[index - 1].x + item.x) / 2;
          const right = index === ordered.length - 1 ? 1 : (item.x + ordered[index + 1].x) / 2;
          return {
            id: `${page.page}-${Math.round(y * 1000)}-${index}`,
            label: item.text.trim(), page: page.page, x: item.x, y,
            left, right, bottom,
            contentLines: SiSectionService.contentLines(items, left, right, y, bottom),
          };
        });
      });
    });
    if (!expectedHeadings.length) return detected;
    const selected: SiSection[] = [];
    const rowKeys = [...new Set(detected.map(section => `${section.page}-${Math.round(section.y * 1000)}`))];
    for (const key of rowKeys) {
      const row = detected.filter(section => `${section.page}-${Math.round(section.y * 1000)}` === key);
      const pairs = row.flatMap(section => expectedHeadings.map(expected => ({
        section, expected, score: SiSectionService.matchScore(expected, section.label),
      }))).filter(pair => pair.score >= 0.72).sort((a, b) => b.score - a.score);
      const usedSections = new Set<string>();
      const usedExpected = new Set<string>();
      for (const pair of pairs) {
        if (usedSections.has(pair.section.id) || usedExpected.has(pair.expected)) continue;
        selected.push({ ...pair.section, expectedLabel: pair.expected });
        usedSections.add(pair.section.id);
        usedExpected.add(pair.expected);
      }
    }
    return selected.sort((a, b) => a.page - b.page || a.y - b.y || a.x - b.x);
  }
}
