import type { OcrPageModel } from "./ocrPage.model";
import type { SiBlStatus } from "./siBl.model";

/**
 * A check someone reported as read wrongly ("ระบบอ่านผิด"), with both documents as the reader saw
 * them, so a developer can replay it as a test without the PDFs.
 */
export type MisreadReportInput = {
  checkId: string;
  checkLabel: string;
  status: SiBlStatus;
  /** What the SI (or rule) said, and what the reader took from the BL. */
  expected: string;
  actual: string;
  /** What the BL really says there, in the reporter's words (may be empty). */
  correctValue: string;
  comment: string;
  carrier: string | null;
  siFile: string;
  blFile: string;
  pages: { si: OcrPageModel[]; bl: OcrPageModel[] };
};

export type MisreadReportSummary = Omit<MisreadReportInput, "pages"> & {
  id: number;
  resolved: boolean;
  createdBy: string;
  createdAt: string | null;
};

export type MisreadReport = MisreadReportSummary & Pick<MisreadReportInput, "pages">;
