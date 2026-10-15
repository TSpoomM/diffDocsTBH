import type { PageResultModel } from "@/core/models/compare/pageResult.model";
import type { SiBlResult } from "@/core/models/compare/siBl.model";

import { ComparerService } from "./comparer.service";
import { OcrService } from "./ocr.service";
import { ReportService } from "./report.service";
import { PdfTextService } from "./pdfText.service";
import { SiBlComparerService } from "./siBlComparer.service";

/** Runs a whole comparison: OCR both files, then diff them. */
export class CompareService {
  private readonly ocr = new OcrService();
  private readonly comparer = new ComparerService();
  private readonly reports = new ReportService();
  private readonly pdfText = new PdfTextService();
  private readonly siBlComparer = new SiBlComparerService();

  async compareSiBl(siFile: File, blFile: File, onStatus: (status: string) => void): Promise<SiBlResult> {
    const read = (label: string, file: File) => this.pdfText.read(file, async () => {
      onStatus(`${label}: reading scanned pages with OCR`);
      await this.ocr.open();
      return this.ocr.recognizePdf(file, (progress) =>
        onStatus(`${label}: page ${progress.page}/${progress.totalPages} (${progress.status})`));
    });
    try {
      onStatus("Reading SI PDF…");
      const si = await read("SI", siFile);
      onStatus("Reading BL PDF…");
      const bl = await read("BL", blFile);
      return this.siBlComparer.compare(si, bl);
    } finally {
      await this.ocr.close();
    }
  }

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
