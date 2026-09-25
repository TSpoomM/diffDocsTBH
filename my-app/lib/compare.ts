import { diffArrays, diffWords } from "diff";

export type OcrPage = {
  page: number;
  text: string;
  confidence: number;
};

export type WordPart = {
  value: string;
  changed: boolean;
};

export type Difference = {
  page: number;
  /** 1-based line in the main document's OCR text (nearest preceding line for "extra"). */
  line: number;
  kind: "changed" | "missing" | "extra";
  main: string;
  other: string;
  mainParts: WordPart[];
  otherParts: WordPart[];
};

export type PageResult = {
  page: number;
  mainConfidence: number | null;
  otherConfidence: number | null;
  differences: Difference[];
};

type Line = { text: string; line: number };

const toLines = (text: string): Line[] =>
  text
    .split(/\r?\n/)
    .map((raw, i) => ({ text: raw.replace(/\s+/g, " ").trim(), line: i + 1 }))
    .filter((l) => l.text.length > 0);

const wordParts = (main: string, other: string) => {
  const mainParts: WordPart[] = [];
  const otherParts: WordPart[] = [];

  for (const part of diffWords(main, other)) {
    if (!part.added) mainParts.push({ value: part.value, changed: !!part.removed });
    if (!part.removed) otherParts.push({ value: part.value, changed: !!part.added });
  }

  return { mainParts, otherParts };
};

const comparePage = (
  page: number,
  mainText: string,
  otherText: string,
): Difference[] => {
  const main = toLines(mainText);
  const other = toLines(otherText);
  const changes = diffArrays(
    main.map((l) => l.text),
    other.map((l) => l.text),
  );

  const diffs: Difference[] = [];
  let mainIdx = 0;
  let otherIdx = 0;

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
      diffs.push({
        page,
        line: main[mainIdx + k].line,
        kind: "changed",
        main: removed[k],
        other: added[k],
        ...wordParts(removed[k], added[k]),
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
      });
    }

    mainIdx += removed.length;
    otherIdx += added.length;
  }

  return diffs;
};

/** Compares two OCR'd documents page by page (page N against page N). */
export const compareDocuments = (
  main: OcrPage[],
  other: OcrPage[],
): PageResult[] => {
  const total = Math.max(main.length, other.length);
  const results: PageResult[] = [];

  for (let i = 0; i < total; i++) {
    results.push({
      page: i + 1,
      mainConfidence: main[i]?.confidence ?? null,
      otherConfidence: other[i]?.confidence ?? null,
      differences: comparePage(i + 1, main[i]?.text ?? "", other[i]?.text ?? ""),
    });
  }

  return results;
};

export const toMarkdownReport = (
  mainName: string,
  otherName: string,
  results: PageResult[],
): string => {
  const lines = [
    `# Comparison report`,
    ``,
    `- Main: ${mainName}`,
    `- Compared: ${otherName}`,
    ``,
  ];

  for (const r of results) {
    if (r.differences.length === 0) continue;
    lines.push(`## Page ${r.page}`, ``);
    for (const d of r.differences) {
      if (d.kind === "changed") {
        lines.push(`- Line ${d.line}: "${d.main}" -> "${d.other}"`);
      } else if (d.kind === "missing") {
        lines.push(`- Line ${d.line}: missing in compared file: "${d.main}"`);
      } else {
        lines.push(`- After line ${d.line}: extra in compared file: "${d.other}"`);
      }
    }
    lines.push(``);
  }

  return lines.join("\n");
};
