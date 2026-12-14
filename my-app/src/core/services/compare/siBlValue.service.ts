import type { SiBlDiffPart } from "@/core/models/compare/siBl.model";
import type { FieldKind } from "@/core/models/compare/siBlField.model";

export type Token = { key: string; start: number; end: number };
export type DiffOp = { op: SiBlDiffPart["kind"]; si?: Token; bl?: Token };

const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
const MONTH = `(${MONTHS.join("|")})[A-Z]*`;
const NUMBER_WORDS: Record<string, string> = { ONE: "1", TWO: "2", THREE: "3", FOUR: "4", FIVE: "5" };
/** Cross-reference markers ("*", "**", "NP>") link notify party and contacts; they are not content. */
const MARKERS = /\bN\s*\/?\s*P\s*>|\*+/g;
const TOKEN = /\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?|[A-Z]+/g;

/** Normalizes and compares field values; never searches documents itself. */
export class SiBlValueService {
  /** Upper-case text with OCR's digit lookalikes next to digits read as digits (Al7 -> A17, ©576 -> 0576). Keeps length. */
  private static digitLookalikes(upper: string): string {
    return upper.replace(/©/g, "O").replace(/[IL](?=\d)|(?<=\d)[IL]/g, "1").replace(/O(?=\d)|(?<=\d)O/g, "0");
  }

  /**
   * Words for comparison. Letters and digits are split ("1260KGS" -> 1260, KGS) and numbers
   * are compared by value ("201,600.00" = "201600"), so spacing and number formatting don't
   * count as differences. Offsets point into the original text for highlighting.
   */
  static tokens(text: string, ignore: string[] = []): Token[] {
    // I/L and O touching a digit are read as 1 and 0 ("Al7" -> A17): in codes, lots and
    // numbers that is what they are, and OCR confuses them constantly. Lengths are kept.
    const upper = SiBlValueService.digitLookalikes(text.toUpperCase().replace(MARKERS, marker => " ".repeat(marker.length)));
    const tokens: Token[] = [];
    for (let match = TOKEN.exec(upper); match; match = TOKEN.exec(upper)) {
      const raw = match[0];
      const key = /\d/.test(raw) ? String(parseFloat(raw.replace(/,/g, ""))) : raw;
      if (!ignore.includes(key)) tokens.push({ key, start: match.index, end: match.index + raw.length });
    }
    TOKEN.lastIndex = 0;
    return tokens;
  }

  private static lcsTable(a: string[], b: string[]): number[][] {
    const table = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
    for (let i = a.length - 1; i >= 0; i--) {
      for (let j = b.length - 1; j >= 0; j--) {
        table[i][j] = a[i] === b[j] ? table[i + 1][j + 1] + 1 : Math.max(table[i + 1][j], table[i][j + 1]);
      }
    }
    return table;
  }

  /** Share of `part` words that appear, in order, in `whole`. */
  static coverage(part: string[], whole: string[]): number {
    return part.length ? SiBlValueService.lcsTable(part, whole)[0][0] / part.length : 0;
  }

  /** Word-level diff: "missing" = in SI but not BL, "extra" = in BL but not SI. */
  static diff(si: Token[], bl: Token[]): DiffOp[] {
    const table = SiBlValueService.lcsTable(si.map(token => token.key), bl.map(token => token.key));
    const ops: DiffOp[] = [];
    let i = 0;
    let j = 0;
    while (i < si.length || j < bl.length) {
      if (i < si.length && j < bl.length && si[i].key === bl[j].key) ops.push({ op: "same", si: si[i++], bl: bl[j++] });
      else if (j < bl.length && (i === si.length || table[i][j + 1] >= table[i + 1][j])) ops.push({ op: "extra", bl: bl[j++] });
      else ops.push({ op: "missing", si: si[i++] });
    }
    return SiBlValueService.mergeSpacing(ops);
  }

  static editDistance(a: string, b: string): number {
    const row = Array.from({ length: b.length + 1 }, (_, index) => index);
    for (let i = 1; i <= a.length; i++) {
      let diagonal = row[0];
      row[0] = i;
      for (let j = 1; j <= b.length; j++) {
        const above = row[j];
        row[j] = Math.min(row[j] + 1, row[j - 1] + 1, diagonal + (a[i - 1] === b[j - 1] ? 0 : 1));
        diagonal = above;
      }
    }
    return row[b.length];
  }

  /** Each stretch of ops where SI and BL disagree, as [start, end) indexes. */
  private static stretches(ops: DiffOp[]): [number, number][] {
    const found: [number, number][] = [];
    for (let start = 0; start < ops.length;) {
      if (ops[start].op === "same") { start++; continue; }
      let end = start;
      while (end < ops.length && ops[end].op !== "same") end++;
      found.push([start, end]);
      start = end;
    }
    return found;
  }

  /**
   * Stretches that differ only in where the spaces fall ("CAT LAI" / "CATLAI", "HO CHIMINH" /
   * "HO CHI MINH") become "same": the same letters in the same order are the same wording.
   */
  private static mergeSpacing(ops: DiffOp[]): DiffOp[] {
    const merged: DiffOp[] = [];
    let last = 0;
    for (const [start, end] of SiBlValueService.stretches(ops)) {
      const stretch = ops.slice(start, end);
      const si = stretch.filter(op => op.op === "missing");
      const bl = stretch.filter(op => op.op === "extra");
      if (!si.length || si.map(op => op.si!.key).join("") !== bl.map(op => op.bl!.key).join("")) continue;
      merged.push(...ops.slice(last, start), ...si.map((op, index) => ({ op: "same" as const, si: op.si, bl: bl[Math.min(index, bl.length - 1)].bl })));
      last = end;
    }
    return [...merged, ...ops.slice(last)];
  }

  /**
   * Indexes of diff ops that look like OCR misreads rather than real differences. Within each
   * stretch where SI and BL disagree, the SI words joined and the BL words joined must be one
   * character apart (two for long stretches): HAOHUA / HAQOHUA, A18 / AL18, and an "@" read as
   * a letter (IMPORT@HAOHUATIRE -> IMPORTQHAOHUATIRE). Only meaningful when the BL came from OCR;
   * the result is "check by eye", never "matched".
   */
  static ocrLookalikes(ops: DiffOp[]): Set<number> {
    const explained = new Set<number>();
    for (const [start, end] of SiBlValueService.stretches(ops)) {
      const stretch = ops.slice(start, end);
      const si = stretch.filter(op => op.op === "missing").map(op => op.si!.key).join("");
      const bl = stretch.filter(op => op.op === "extra").map(op => op.bl!.key).join("");
      const allowed = Math.min(si.length, bl.length) >= 8 ? 2 : 1;
      if (si && bl && Math.min(si.length, bl.length) >= 2 && SiBlValueService.editDistance(si, bl) <= allowed) {
        for (let index = start; index < end; index++) explained.add(index);
      }
    }
    return explained;
  }

  /** Groups diff ops into display parts, keeping each side's original spelling. */
  static parts(ops: DiffOp[], siText: string, blText: string): SiBlDiffPart[] {
    const parts: SiBlDiffPart[] = [];
    let index = 0;
    while (index < ops.length) {
      const kind = ops[index].op;
      let end = index;
      while (end + 1 < ops.length && ops[end + 1].op === kind) end++;
      const side = kind === "extra" ? "bl" : "si";
      const text = kind === "extra" ? blText : siText;
      parts.push({ kind, text: text.slice(ops[index][side]!.start, ops[end][side]!.end) });
      index = end + 1;
    }
    return parts;
  }

  static date(text: string): string | null {
    const value = text.toUpperCase().replace(/(\d)\s+(?=\d)/g, "$1");
    const iso = (year: string, month: number, day: string) =>
      month >= 1 && month <= 12 && Number(day) >= 1 && Number(day) <= 31 ?
        `${year}-${String(month).padStart(2, "0")}-${day.padStart(2, "0")}` : null;
    // ISO, as MAERSK prints it: "2026-11-30".
    let match = value.match(/\b(\d{4})-(\d{1,2})-(\d{1,2})\b/);
    if (match) return iso(match[1], Number(match[2]), match[3]);
    match = value.match(new RegExp(`(\\d{1,2})[\\s.\\-/]*${MONTH}[\\s.\\-/,]*(\\d{4})`));
    if (match) return iso(match[3], MONTHS.indexOf(match[2]) + 1, match[1]);
    match = value.match(new RegExp(`${MONTH}[\\s.\\-/]*(\\d{1,2})[\\s.,\\-/]+(\\d{4})`));
    if (match) return iso(match[3], MONTHS.indexOf(match[1]) + 1, match[2]);
    match = value.match(/(\d{1,2})[./-](\d{1,2})[./-](\d{4})/);
    return match ? iso(match[3], Number(match[2]), match[1]) : null;
  }

  /** First number followed by KG/KGS, otherwise the first number, as written ("203,360.000"). */
  static numberText(text: string): string | null {
    const pattern = /(\d{1,3}(?:[.,]\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?)(\s*KGS?\b)?/gi;
    const numbers = [...text.matchAll(pattern)];
    return (numbers.find(match => match[2]) ?? numbers[0])?.[1] ?? null;
  }

  /** First number followed by KG/KGS, otherwise the first number. */
  static number(text: string): number | null {
    const written = SiBlValueService.numberText(text);
    if (written === null) return null;
    // A number has one decimal point: before the last of several, a dot is a thousands comma read wrong by OCR
    // ("203.360.000" for 203,360.000, WANHAI's dotted scan).
    const last = written.lastIndexOf(".");
    const plain = written.indexOf(".") < last ? written.slice(0, last).replace(/\./g, "") + written.slice(last) : written;
    return parseFloat(plain.replace(/,/g, ""));
  }

  static vessel(text: string): string | null {
    const value = SiBlValueService.digitLookalikes(text.toUpperCase()).replace(/^\s*M\s*\.?\s*V\s*\.?\s+/, "")
      // "V.106W", "VOY 106W", and "V.N100" (a voyage starting with a letter, after a dot only).
      .replace(/\bV(?:OY(?:AGE)?)?\s*\.?\s*(?=\d)|\bV(?:OY(?:AGE)?)?\s*\.\s*(?=[A-Z]\d)/g, "").replace(/[^A-Z0-9]/g, "");
    return value || null;
  }

  static count(text: string): string | null {
    const value = text.toUpperCase();
    const digit = value.match(/\d+/);
    if (digit) return String(Number(digit[0]));
    const word = value.match(/\b(ONE|TWO|THREE|FOUR|FIVE)\b/);
    return word ? NUMBER_WORDS[word[1]] : null;
  }

  static choice(text: string): string | null {
    return text.toUpperCase().match(/\b(PREPAID|COLLECT)\b/)?.[1] ?? null;
  }

  /** The comparable form of a non-text value, or null when it can't be read. */
  static normalized(kind: Exclude<FieldKind, "text">, text: string): string | null {
    if (kind === "date") return SiBlValueService.date(text);
    if (kind === "vessel") return SiBlValueService.vessel(text);
    if (kind === "count") return SiBlValueService.count(text);
    if (kind === "choice") return SiBlValueService.choice(text);
    const number = SiBlValueService.number(text);
    return number === null ? null : String(number);
  }
}
