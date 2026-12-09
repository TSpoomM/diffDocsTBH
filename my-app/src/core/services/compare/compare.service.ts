import type { CompareProfile, SiAnalysis } from "@/core/models/compare/customerProfile.model";
import { SiHeadingAnalyzerService } from "./siHeadingAnalyzer.service";
import type { PageResultModel } from "@/core/models/compare/pageResult.model";
import type { SiBlResult } from "@/core/models/compare/siBl.model";
import { BlFieldExtractorService } from "./blFieldExtractor.service";

import { ComparerService } from "./comparer.service";
import { OcrService } from "./ocr.service";
import { ReportService } from "./report.service";
import { PdfTextService } from "./pdfText.service";
import { SiBlComparerService } from "./siBlComparer.service";
import { SiSectionService } from "./siSection.service";
import type { OcrPageModel } from "@/core/models/compare/ocrPage.model";

/** The text of both files of a comparison, as read from the PDFs. */
export type SiBlPages = { si: OcrPageModel[]; bl: OcrPageModel[] };

/** Runs a whole comparison: OCR both files, then diff them. */
export class CompareService {
  private readonly ocr = new OcrService();
  private readonly comparer = new ComparerService();
  private readonly reports = new ReportService();
  private readonly pdfText = new PdfTextService();
  private readonly siBlComparer = new SiBlComparerService();
  private readonly siSections = new SiSectionService();
  private readonly siHeadings = new SiHeadingAnalyzerService();

  /** Reads an SI (text layer, OCR where needed) and lists its headings, to suggest rules for this comparison. */
  async analyzeSi(file: File, onStatus: (status: string) => void): Promise<SiAnalysis> {
    try {
      onStatus("กำลังอ่าน SI…");
      const pages = await this.pdfText.read(file, async (pageNumbers) => {
        onStatus("SI เป็นไฟล์สแกน กำลังอ่านด้วย OCR…");
        await this.ocr.open();
        return this.ocr.recognizePdf(file, (progress) =>
          onStatus(`OCR หน้า ${progress.page}/${progress.totalPages}`), pageNumbers);
      });
      // A confirmed BL on the left has boxes, not SI headings: nothing to suggest.
      if (BlFieldExtractorService.looksLikeBl(pages)) return { findings: [], suggestedChecks: [], suggestedKeywords: [], scanned: false };
      return this.siHeadings.analyze(pages);
    } finally {
      await this.ocr.close();
    }
  }

  async compareSiBl(siFile: File, blFile: File, onStatus: (status: string) => void,
    requestedHeadings: string[] = [], rules?: { profile: CompareProfile; labels: string[] }): Promise<SiBlResult> {
    return this.evaluateSiBl(await this.readSiBl(siFile, blFile, onStatus), requestedHeadings, rules);
  }

  /** The slow part of a comparison: the text of both PDFs (OCR for scanned pages). Read once, checked many times. */
  async readSiBl(siFile: File, blFile: File, onStatus: (status: string) => void): Promise<SiBlPages> {
    const read = (label: string, file: File) => this.pdfText.read(file, async (pages) => {
      onStatus(`${label}: reading scanned pages with OCR`);
      await this.ocr.open();
      return this.ocr.recognizePdf(file, (progress) =>
        onStatus(`${label}: page ${progress.page}/${progress.totalPages} (${progress.status})`), pages);
    });
    try {
      onStatus("Reading SI PDF…");
      const si = await read("SI", siFile);
      onStatus("Reading BL PDF…");
      const bl = await read("BL", blFile);
      return { si, bl };
    } finally {
      await this.ocr.close();
    }
  }

  /** One BL's text (OCR for scanned pages), for teaching its form. */
  async readBl(file: File, onStatus: (status: string) => void): Promise<OcrPageModel[]> {
    try {
      onStatus("กำลังอ่าน BL…");
      return await this.pdfText.read(file, async (pages) => {
        onStatus("BL เป็นไฟล์สแกน กำลังอ่านด้วย OCR…");
        await this.ocr.open();
        return this.ocr.recognizePdf(file, (progress) => onStatus(`OCR หน้า ${progress.page}/${progress.totalPages}`), pages);
      });
    } finally {
      await this.ocr.close();
    }
  }

  /**
   * The checks on text already read: fast, so the results page reruns it each time a rule is changed.
   * The pages are copied first because the checks annotate what they read.
   */
  evaluateSiBl(pages: SiBlPages, requestedHeadings: string[] = [], rules?: { profile: CompareProfile; labels: string[] }): SiBlResult {
    const si = structuredClone(pages.si);
    const bl = structuredClone(pages.bl);
    // SI column headings only exist on an SI; a BL on the left is read box by box instead.
    const siSections = BlFieldExtractorService.looksLikeBl(si) ? [] : this.siSections.detect(si, requestedHeadings);
    const unmatchedSiHeadings = requestedHeadings.filter(expected =>
      !siSections.some(section => section.expectedLabel?.toUpperCase() === expected.toUpperCase()));
    return { ...this.siBlComparer.compare(si, bl, rules?.profile), siSections,
      requestedSiHeadings: requestedHeadings, unmatchedSiHeadings, rules: rules?.labels ?? [] };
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
