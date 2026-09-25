import type { PageResultModel } from "@/src/core/models/compare/pageResult.model";
import { ComparerService } from "./comparer.service";
import { OcrService } from "./ocr.service";
import { ReportService } from "./report.service";

/** Runs a whole comparison: OCR both files, then diff them. */
export class CompareService {
  private readonly ocr = new OcrService();
  private readonly comparer = new ComparerService();
  private readonly reports = new ReportService();

  async compare(
    mainFile: File,
    otherFile: File,
    onStatus: (status: string) => void,
  ): Promise<PageResultModel[]> {
    onStatus("Loading OCR engine…");

    try {
      await this.ocr.open();

      const scan = (label: string, file: File) =>
        this.ocr.recognizePdf(file, (p) =>
          onStatus(`${label}: page ${p.page}/${p.totalPages} (${p.status})`),
        );

      const main = await scan("Main file", mainFile);
      const other = await scan("Compared file", otherFile);

      return this.comparer.compare(main, other);
    } finally {
      await this.ocr.close();
    }
  }

  report(mainName: string, otherName: string, results: PageResultModel[]) {
    return this.reports.toMarkdown(mainName, otherName, results);
  }

  /** Stops any OCR in progress (e.g. when the page is left). */
  cancel() {
    return this.ocr.close();
  }
}
