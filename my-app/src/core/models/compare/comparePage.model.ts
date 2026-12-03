import type { CustomerProfile } from "./customerProfile.model";
import type { SiBlResult } from "./siBl.model";

export type ComparedNames = { main: string; other: string };

/** "auto": detect the customer from the SI; "all": run every check; otherwise a profile id. */
export type CustomerSelection = "auto" | "all" | `${number}`;

export type ComparePageState = {
  profiles: CustomerProfile[];
  customerSelection: CustomerSelection;
  mainFile: File | null;
  otherFile: File | null;
  expectedHeadingsText: string;
  isBusy: boolean;
  status: string;
  siBlResult: SiBlResult | null;
  /** The rarely needed "headings to look for" field is shown. */
  showAdvanced: boolean;
  comparedNames: ComparedNames;
};
