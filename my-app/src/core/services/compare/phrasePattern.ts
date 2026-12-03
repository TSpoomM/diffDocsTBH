import type { TextRun } from "@/core/models/compare/siBlField.model";
import { SiBlValueService, type Token } from "./siBlValue.service";

/**
 * Required wording with slots for what changes per order: "{เลข} DAYS FREE DEMURRAGE AND {เลข} DAYS…".
 * "{เลข}" (or "{n}") is one figure, "{ข้อความ}" (or "{text}") is one to six words. Every other word
 * must be on the BL as written, so a misspelling (DEMURAGE) still shows; the slots' values are read
 * off the BL for a person to confirm.
 */
export class PhrasePattern {
  private static readonly NUMBER = /\{\s*(?:เลข|ตัวเลข|n|number)\s*\}/gi;
  private static readonly TEXT = /\{\s*(?:ข้อความ|คำ|text)\s*\}/gi;
  /** Keys of slot tokens; real tokens are figures or A-Z, so these never clash. */
  static readonly NUMBER_KEY = "#N";
  static readonly TEXT_KEY = "#T";
  private static readonly MAX_TEXT_WORDS = 6;

  static hasSlots(phrase: string): boolean {
    PhrasePattern.NUMBER.lastIndex = 0;
    PhrasePattern.TEXT.lastIndex = 0;
    return PhrasePattern.NUMBER.test(phrase) || PhrasePattern.TEXT.test(phrase);
  }

  /** The phrase as tokens, slots included, with offsets into the phrase as typed. */
  static tokens(phrase: string): Token[] {
    const slots: Token[] = [];
    let blank = phrase;
    for (const [pattern, key] of [[PhrasePattern.NUMBER, PhrasePattern.NUMBER_KEY], [PhrasePattern.TEXT, PhrasePattern.TEXT_KEY]] as const) {
      blank = blank.replace(pattern, (slot, offset: number) => {
        slots.push({ key, start: offset, end: offset + slot.length });
        return " ".repeat(slot.length);
      });
    }
    return [...SiBlValueService.tokens(blank), ...slots].sort((a, b) => a.start - b.start);
  }

  private static isFigure(token: Token): boolean {
    return /^\d/.test(token.key);
  }

  /** Where in `tokens` (from `start`) the pattern matches, as [first, last] token index pairs per slot, or null. */
  private static matchAt(pattern: Token[], tokens: Token[], start: number): { end: number; slots: [number, number][] } | null {
    const step = (p: number, t: number, slots: [number, number][]): { end: number; slots: [number, number][] } | null => {
      if (p === pattern.length) return { end: t, slots };
      const part = pattern[p];
      if (part.key === PhrasePattern.TEXT_KEY) {
        for (let size = 1; size <= PhrasePattern.MAX_TEXT_WORDS && t + size <= tokens.length; size++) {
          const found = step(p + 1, t + size, [...slots, [t, t + size - 1]]);
          if (found) return found;
        }
        return null;
      }
      if (t >= tokens.length) return null;
      if (part.key === PhrasePattern.NUMBER_KEY) {
        return PhrasePattern.isFigure(tokens[t]) ? step(p + 1, t + 1, [...slots, [t, t]]) : null;
      }
      return tokens[t].key === part.key ? step(p + 1, t + 1, slots) : null;
    };
    return step(0, start, []);
  }

  /** The first place in `runs` where the pattern matches: the run, the matched characters and each slot's value. */
  static find(runs: TextRun[], phrase: string): { run: TextRun; from: number; to: number; values: string[] } | null {
    const pattern = PhrasePattern.tokens(phrase);
    if (!pattern.some(token => token.key !== PhrasePattern.TEXT_KEY)) return null;
    for (const run of runs) {
      const tokens = SiBlValueService.tokens(run.text);
      for (let start = 0; start < tokens.length; start++) {
        const match = PhrasePattern.matchAt(pattern, tokens, start);
        if (!match || match.end === start) continue;
        return { run, from: tokens[start].start, to: tokens[match.end - 1].end,
          values: match.slots.map(([first, last]) => run.text.slice(tokens[first].start, tokens[last].end)) };
      }
    }
    return null;
  }

  /**
   * For comparing against near misses: the BL tokens with every figure keyed as a figure slot when the
   * pattern has one (so "21" counts as written), and the pattern without its free-text slots.
   */
  static forNearMatch(phrase: string, tokens: Token[]): { wanted: Token[]; got: Token[] } {
    const pattern = PhrasePattern.tokens(phrase);
    const figures = pattern.some(token => token.key === PhrasePattern.NUMBER_KEY);
    return {
      wanted: pattern.filter(token => token.key !== PhrasePattern.TEXT_KEY),
      got: figures ? tokens.map(token => PhrasePattern.isFigure(token) ? { ...token, key: PhrasePattern.NUMBER_KEY } : token) : tokens,
    };
  }
}
