import type { SiBlResult } from "./siBl.model";
import type { SpellingWord } from "./spellingWord.model";
import type { DocumentRule, MethodOverrides } from "@/core/services/compare/documentRules";

export type ComparedNames = { main: string; other: string };

export type ComparePageState = {
  mainFile: File | null;
  otherFile: File | null;
  expectedHeadingsText: string;
  /** Extra rules offered for this comparison: the presets, then what the SI on the left suggests. */
  rules: DocumentRule[];
  /** The ticked rule ids. */
  selectedRules: string[];
  /** How single checks run, set by the person under "ตั้งค่าเพิ่มเติม" (only checks they changed). */
  methodOverrides: MethodOverrides;
  /** Wording the BL must carry, typed for this document only (one per line). */
  phrasesText: string;
  /** The SI on the left is being read for suggestions. */
  scanningSi: boolean;
  /** The rules dialog is open. */
  rulesOpen: boolean;
  /** The spelling check's shared word list, and its dialog. */
  spellingWords: SpellingWord[];
  wordsOpen: boolean;
  newWord: string;
  savingWord: boolean;
  isBusy: boolean;
  status: string;
  siBlResult: SiBlResult | null;
  /** The rarely needed "headings to look for" field is shown. */
  showAdvanced: boolean;
  comparedNames: ComparedNames;
};
