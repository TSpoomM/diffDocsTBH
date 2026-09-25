export type WordPartModel = {
  value: string;
  changed: boolean;
};

export type DifferenceKind = "changed" | "missing" | "extra";

export type DifferenceModel = {
  page: number;
  /** 1-based line in the main document OCR text (nearest preceding line for "extra"). */
  line: number;
  kind: DifferenceKind;
  main: string;
  other: string;
  mainParts: WordPartModel[];
  otherParts: WordPartModel[];
};

export type PageResultModel = {
  page: number;
  mainConfidence: number | null;
  otherConfidence: number | null;
  differences: DifferenceModel[];
};
