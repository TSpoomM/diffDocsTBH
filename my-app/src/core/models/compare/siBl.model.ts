import type { PageRect } from "./ocrPage.model";

export type SiBlStatus = "matched" | "conflict" | "missing" | "review";

export type SiBlStatusCounts = Record<SiBlStatus, number>;
export type SiSection = { id: string; label: string; page: number; x: number; y: number;
  left: number; right: number; bottom: number; contentLines: string[]; expectedLabel?: string };

export type SiBlCheck = {
  id: string;
  label: string;
  expected: string;
  actual: string;
  status: SiBlStatus;
  siPage: number;
  blPage: number | null;
  siRects?: PageRect[];
  blRects?: PageRect[];
  note?: string;
};

export type SiBlResult = {
  checks: SiBlCheck[];
  siPages: number;
  blPages: number;
  siSections?: SiSection[];
  requestedSiHeadings?: string[];
  unmatchedSiHeadings?: string[];
};
