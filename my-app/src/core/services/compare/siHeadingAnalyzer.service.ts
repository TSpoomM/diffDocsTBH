import type { SiAnalysis, SiHeadingFinding } from "@/core/models/compare/customerProfile.model";
import type { OcrPageModel } from "@/core/models/compare/ocrPage.model";
import { COMPANY_SHIPPER, SI_BL_CHECK_OPTIONS, SI_BL_FIELDS } from "./siBlFields";
import { SiFieldExtractorService } from "./siFieldExtractor.service";
import { DocLayoutService } from "./docLayout.service";
import type { Located } from "@/core/models/compare/siBlField.model";

/**
 * Reads a sample SI for a new customer: which headings it has, what is under each, and so
 * which checks the customer needs. Headings are told from content the same way comparisons do:
 * by the heading font ("PORT OF LOADING :" in bold) on a text-layer SI, by the "TITLE :" shape
 * and the field dictionary on a scan, and by the MARKS / DESCRIPTION / WEIGHT table header.
 */
export class SiHeadingAnalyzerService {
  private readonly reader = new SiFieldExtractorService();

  private static label(checkId: string): string | null {
    return SI_BL_CHECK_OPTIONS.find(option => option.id === checkId)?.label ?? null;
  }

  /**
   * "SHANGHAI CMI RUBBER CO.,LTD" -> "SHANGHAI CMI RUBBER": the company name without its legal
   * suffix or whatever address follows it on the same line.
   */
  static keyword(line: string): string | null {
    const text = line.toUpperCase().replace(/\s+/g, " ").trim();
    const suffix = text.match(/[\s,.]*\b(CO\s*\.?\s*,?\s*LTD|COMPANY\s+LIMITED|PTE\.?\s*LTD|LIMITED|LTD|INC|CORP(ORATION)?)\b/);
    const name = (suffix?.index ? text.slice(0, suffix.index) : text).replace(/[\s,.]+$/, "");
    return name.length >= 4 && !/^TO\s+ORDER\b/.test(name) ? name : null;
  }

  analyze(pages: OcrPageModel[]): SiAnalysis {
    const doc = this.reader.read(pages);
    const scanned = pages.every(page => (page.textItems ?? []).every(item => !item.fontName));
    const findings: SiHeadingFinding[] = [];
    const found = new Set<string>();

    for (const heading of this.reader.headings(doc)) {
      const value = heading.value?.run.text.trim() ?? "";
      const checkId = heading.fieldId && value ? heading.fieldId : null;
      if (checkId) found.add(checkId);
      findings.push({ title: heading.title, value, page: heading.label.page, source: "heading", checkId,
        checkLabel: checkId ? SiHeadingAnalyzerService.label(checkId) : null,
        reason: checkId ? "เทียบกับช่องเดียวกันใน BL" : heading.fieldId ? "หัวข้อนี้ว่างใน SI ตัวอย่าง" : "ข้อมูลภายใน SI ไม่มีใน BL",
        headingRects: heading.value?.heading ?? DocLayoutService.locateAll(heading.label.run), valueRects: heading.value?.located ?? [] });
    }
    for (const section of this.reader.goods(pages, doc)) {
      found.add(section.id);
      findings.push({ title: section.label.toUpperCase(), value: section.run.text, page: section.page, source: "table",
        checkId: section.id, checkLabel: SiHeadingAnalyzerService.label(section.id), reason: "เทียบรายคำกับตารางสินค้าใน BL",
        valueRects: DocLayoutService.locateAll(section.run) });
    }

    const derived = (checkId: string, value: string, reason: string, valueRects: Located[] = []) => {
      found.add(checkId);
      findings.push({ title: SiHeadingAnalyzerService.label(checkId) ?? checkId, value, page: 1, source: "derived",
        checkId, checkLabel: SiHeadingAnalyzerService.label(checkId), reason, valueRects });
    };
    const field = (id: string) => this.reader.field(doc, SI_BL_FIELDS.find(candidate => candidate.id === id)!);
    // The shipper is the letterhead image: its area is where the default company address stands.
    derived("shipper", COMPANY_SHIPPER, "SI ไม่มีช่อง Shipper จึงเทียบกับชื่อบริษัท TBH", field("shipper")?.located);
    const packages = field("packages");
    if (packages) derived("packages", packages.run.text, "อ่านจากบรรทัดแรกของ DESCRIPTION", packages.located);
    if (found.has("loading")) derived("receipt", "เหมือน Port of loading", "SI ไม่มีช่อง Place of receipt จึงใช้ท่าต้นทาง");
    if (found.has("discharge")) derived("delivery", "เหมือน Destination", "SI ไม่มีช่อง Place of delivery จึงใช้ท่าปลายทาง");
    if (found.has("vessel") && found.has("loading")) {
      derived("onboardNotation", "SHIPPED ON BOARD BY <เรือ> AT <ท่าต้นทาง>", "ตรวจข้อความ shipped on board ใน BL ให้ตรงกับเรือและท่าใน SI");
    }
    derived("blankFields", "", "ตรวจว่าหัวข้อในตารางสินค้าของ BL มีค่าครบ");

    const firstLine = (fieldId: string) => {
      const value = this.reader.field(doc, SI_BL_FIELDS.find(field => field.id === fieldId)!);
      const first = value?.run.spans[0]?.item;
      return first ? value!.run.spans.filter(span => Math.abs(span.item.y - first.y) < 0.004).map(span => span.item.text).join(" ") : "";
    };
    const suggestedKeywords = [...new Set(["consignee", "notify"].map(firstLine)
      .map(line => SiHeadingAnalyzerService.keyword(line)).filter((keyword): keyword is string => Boolean(keyword)))];

    return {
      findings,
      suggestedChecks: SI_BL_CHECK_OPTIONS.map(option => option.id).filter(id => found.has(id)),
      suggestedKeywords,
      scanned,
    };
  }
}
