import type { SiBlResult } from "./siBl.model";

export type ComparedNames = { main: string; other: string };

export type ComparePageState = {
  mainFile: File | null;
  otherFile: File | null;
  expectedHeadingsText: string;
  isBusy: boolean;
  status: string;
  error: string;
  siBlResult: SiBlResult | null;
  isResultsOpen: boolean;
  comparedNames: ComparedNames;
};
