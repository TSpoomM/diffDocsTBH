import type { BlFormModel } from "./blForm.model";
import type { AppliedRuleSet, RuleSetModel } from "./ruleSet.model";
import type { SiBlCheck, SiBlResult } from "./siBl.model";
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
  /** BL forms people taught, applied to every comparison. */
  blForms: BlFormModel[];
  /** Rules set once per carrier / customer, and the ones the system ticked for the files on screen. */
  ruleSets: RuleSetModel[];
  appliedSets: AppliedRuleSet[];
  /** The person changed a rule for these files: rule sets no longer override their ticks. */
  rulesTouched: boolean;
  /** Admins may save the ticks as a carrier's or customer's rule set. */
  isAdmin: boolean;
  /** Words from the SI that name the customer, offered when an admin saves a customer's rule set. */
  siKeywords: string[];
  /** The admin's "save as the customer's rules" form, while open. */
  customerDraft: { name: string; keywords: string } | null;
  savingSet: boolean;
  /** The editor that teaches the form of the BL being checked. */
  teachOpen: boolean;
  /**
   * Set when the carrier-template editor was opened from a check ("ระบบดูผิดช่อง"): the template region it
   * came from, or the name of a new region for a check the template does not cover yet.
   */
  teachFocus: { regionId?: string; label?: string } | null;
  /** The check being reported as read wrongly, and the reporter's words. */
  misread: { check: SiBlCheck; correctValue: string; comment: string; sending: boolean } | null;
  /** Something wrong on the BL the system did not flag ("ระบบไม่ได้แจ้ง"): the box, what is wrong, what is right. */
  missed: { section: string; wrong: string; correct: string; sending: boolean } | null;
  newWord: string;
  savingWord: boolean;
  isBusy: boolean;
  status: string;
  siBlResult: SiBlResult | null;
  /** The rarely needed "headings to look for" field is shown. */
  showAdvanced: boolean;
  comparedNames: ComparedNames;
};
