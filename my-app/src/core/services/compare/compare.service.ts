import type { AppliedProfile, CustomerProfile, SiAnalysis } from "@/core/models/compare/customerProfile.model";
import { SiHeadingAnalyzerService } from "./siHeadingAnalyzer.service";
import type { OcrPageModel } from "@/core/models/compare/ocrPage.model";
import type { PageResultModel } from "@/core/models/compare/pageResult.model";
import type { SiBlResult } from "@/core/models/compare/siBl.model";
import { BlFieldExtractorService } from "./blFieldExtractor.service";
import { CustomerProfileRules } from "./customerProfile.rules";

import { ComparerService } from "./comparer.service";
import { OcrService } from "./ocr.service";
import { ReportService } from "./report.service";
import { PdfTextService } from "./pdfText.service";
import { SiBlComparerService } from "./siBlComparer.service";
import { SiSectionService } from "./siSection.service";

/** Which customer check list to use: a chosen one, or detect it from the SI among `profiles`. */
export type CustomerChoice = { selected: CustomerProfile | null; profiles: CustomerProfile[]; autoDetect: boolean };

/** Runs a whole comparison: OCR both files, then diff them. */
export class CompareService {
  private readonly ocr = new OcrService();
  private readonly comparer = new ComparerService();
  private readonly reports = new ReportService();
  private readonly pdfText = new PdfTextService();
  private readonly siBlComparer = new SiBlComparerService();
  private readonly siSections = new SiSectionService();
  private readonly siHeadings = new SiHeadingAnalyzerService();

  /** Reads a sample SI (text layer, OCR where needed) and lists its headings and the checks they imply. */
  async analyzeSi(file: File, onStatus: (status: string) => void): Promise<SiAnalysis> {
    try {
      onStatus("กำลังอ่าน SI…");
      const pages = await this.pdfText.read(file, async (pageNumbers) => {
        onStatus("SI เป็นไฟล์สแกน กำลังอ่านด้วย OCR…");
        await this.ocr.open();
        return this.ocr.recognizePdf(file, (progress) =>
          onStatus(`OCR หน้า ${progress.page}/${progress.totalPages}`), pageNumbers);
      });
      return this.siHeadings.analyze(pages);
    } finally {
      await this.ocr.close();
    }
  }

  /** The selected customer profile, else one whose keywords appear in the SI, else in the BL (e.g. a carrier name). */
  private pickProfile(si: OcrPageModel[], bl: OcrPageModel[], customer: CustomerChoice):
    { profile: CustomerProfile; source: AppliedProfile["source"] } | null {
    if (customer.selected) return { profile: customer.selected, source: "selected" };
    if (!customer.autoDetect) return null;
    const text = (pages: OcrPageModel[]) => pages.map(page => page.text).join(" ");
    const detected = CustomerProfileRules.detect(customer.profiles, text(si)) ?? CustomerProfileRules.detect(customer.profiles, text(bl));
    return detected ? { profile: detected, source: "detected" } : null;
  }

  async compareSiBl(siFile: File, blFile: File, onStatus: (status: string) => void,
    requestedHeadings: string[] = [], customer: CustomerChoice = { selected: null, profiles: [], autoDetect: false }): Promise<SiBlResult> {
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
      // SI column headings only exist on an SI; a BL on the left is read box by box instead.
      const siSections = BlFieldExtractorService.looksLikeBl(si) ? [] : this.siSections.detect(si, requestedHeadings);
      const unmatchedSiHeadings = requestedHeadings.filter(expected =>
        !siSections.some(section => section.expectedLabel?.toUpperCase() === expected.toUpperCase()));
      const picked = this.pickProfile(si, bl, customer);
      return { ...this.siBlComparer.compare(si, bl, picked?.profile), siSections,
        requestedSiHeadings: requestedHeadings, unmatchedSiHeadings,
        profile: picked ? { id: picked.profile.id, name: picked.profile.name, source: picked.source } : undefined };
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
